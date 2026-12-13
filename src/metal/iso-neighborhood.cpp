#include "fixture.hpp"
#include "dvd-recording.hpp"
#include "host-image.hpp"
#include "mt4.hpp"
#include <filesystem>
#include <iomanip>
struct State{int st,d,l;uint index;};
struct Interval{uint64_t first,last;};
struct DeltaCell{uint64_t channel;int32_t sign;uint32_t reserved;};
struct Edit{uint64_t offset;uint32_t before,after;};
static_assert(sizeof(State)==16&&sizeof(Interval)==16&&sizeof(DeltaCell)==16&&sizeof(Edit)==16);
static void need(bool ok,const char* s){if(!ok)throw std::runtime_error(s);}
static bool eq(State a,State b){return a.st==b.st&&a.d==b.d&&a.l==b.l&&a.index==b.index;}
static Input in(State p,const Byte* b){Input a{};std::memcpy(a.bytes,b,91);a.st=p.st;a.d=p.d;a.l=p.l;a.index=p.index;return a;}
static State state(Output a){need(!a.status,"encoder status");return {a.st,a.d,a.l,a.index};}
static uint rng(uint &s){s^=s<<13;s^=s>>17;s^=s<<5;return s;}
template<class T>static void save(std::string p,const std::vector<T>& v){std::ofstream f(p,std::ios::binary);f.write(reinterpret_cast<const char*>(v.data()),v.size()*sizeof(T));need(bool(f),"write");}
int main(int argc,char**argv){try{
 need(argc>=3,"usage: iso-neighborhood init image | propose baseline image out count | apply image edits");
 std::string mode=argv[1];
 if(mode=="init"){need(argc==3,"init args");HostImage image(argv[2],TOTAL_HOST,true);uint seed=0x83af1d29;for(uint64_t i=0;i<TOTAL_HOST;i+=4){rng(seed);std::memcpy(image.data()+i,&seed,4);}image.flush();std::cout<<"HOST_INIT "<<TOTAL_HOST<<std::endl;return 0;}
 if(mode=="apply"){need(argc==4,"apply args");HostImage image(argv[2],TOTAL_HOST,false);auto edits=load<Edit>(argv[3]);for(auto e:edits)need(e.offset<TOTAL_HOST&&e.before<256&&e.after<256&&image.data()[e.offset]==e.before,"patch precondition");for(auto e:edits)image.data()[e.offset]=Byte(e.after);image.flush();std::cout<<"PATCH_APPLIED "<<edits.size()<<std::endl;return 0;}
 need(mode=="propose"&&argc==6,"propose args");std::string root=argv[2],out=argv[4];uint count=uint(std::stoul(argv[5]));need(count>0&&count<=128,"count");std::filesystem::create_directories(out);
 HostImage image(argv[3],TOTAL_HOST,false);auto table=load<Word>(root+"/fixture/table.bin");auto cp=load<State>(root+"/checkpoints.bin");auto intervals=load<Interval>(root+"/fixture/intervals.bin");auto wave=load<Byte>(root+"/aperture-wave.bin");need(cp.size()==TOTAL_BLOCKS+1,"checkpoints");
 std::vector<uint64_t> offsets(intervals.size()+1);for(size_t i=0;i<intervals.size();i++){need(intervals[i].first<=intervals[i].last&&(!i||intervals[i-1].last<intervals[i].first),"intervals");offsets[i+1]=offsets[i]+intervals[i].last-intervals[i].first+1;}need(wave.size()==(offsets.back()+7)/8,"wave size");
 // The two actual consecutive spiral passages nearest packet0's radial center.
 // Select the frame nearest y=-.3465 in each passage, then editable payload bytes
 // mapping to that frame. Entire optical support is evaluated, not only that frame.
 const MT4 geo;double targetX=-.9356435643564357,targetY=-.3465346534653465;
 size_t best=0;double err=1e9;for(size_t i=0;i<intervals.size();i++){auto r=intervals[i];if(r.last-r.first<30000)continue;int j=-1;auto p=geo.point((r.first+r.last)/2,j);if(std::abs(p[0]-targetX)<err){err=std::abs(p[0]-targetX);best=i;}}
 need(best+2<intervals.size(),"neighbor");std::array<size_t,2> ri={best,best+1};
 struct Row{size_t i;uint block,dark,frame;std::vector<uint> payload;};
 std::array<Row,2> rows;DvdRecording dvd;
 auto visible=[&](uint b){uint64_t a=uint64_t(b)*BLOCK_T,z=a+BLOCK_T-1;auto it=std::lower_bound(intervals.begin(),intervals.end(),a,[](Interval r,uint64_t x){return r.last<x;});return it!=intervals.end()&&it->first<=z;};
 for(uint row=0;row<2;row++){
  size_t ix=ri[row];auto r=intervals[ix];uint64_t lo=r.first,hi=r.last;while(lo<hi){uint64_t mid=(lo+hi)/2;int j=-1;if(geo.point(mid,j)[1]<targetY)lo=mid+1;else hi=mid;}
  int j=-1;auto p=geo.point(lo,j);need(std::abs(p[1]-targetY)<.01,"tangential target");uint f=uint(lo/FRAME_T),b=f/FRAMES,dark=uint(r.last/BLOCK_T)+1;
  need(dark>b&&!visible(dark)&&uint64_t(dark+1)*BLOCK_T<intervals[ix+1].first,"dark block");
  rows[row]={ix,b,dark,f,{}};for(uint j=0;j<91;j++){uint rec=(f%FRAMES)*91+j,rs=rec/182,cs=rec%182,sec=rs/13,line=rs%13;if(line==12||cs>=172)continue;int v=int(line*172+cs)-12;if(v>=0&&v<2048)rows[row].payload.push_back(sec*2048+uint(v));}
  need(!rows[row].payload.empty(),"no payload byte in frame");if(row)need(rows[0].dark<rows[1].block,"row supports overlap");
  std::cout<<"NEIGHBOR_ROW {\"row\":"<<row<<",\"interval\":"<<ix<<",\"frame\":"<<f<<",\"block\":"<<b<<",\"dark\":"<<dark<<",\"eligible\":"<<rows[row].payload.size()<<",\"x\":"<<p[0]<<",\"y\":"<<p[1]<<"}"<<std::endl;
 }
 auto record=[&](uint block,const Edit* e){const Byte* h=image.data()+uint64_t(block)*HOST;if(!e)return dvd.build(h,0x30000+16*block);std::array<Byte,HOST> copy;std::memcpy(copy.data(),h,HOST);need(e->offset/HOST==block&&copy[e->offset%HOST]==e->before,"edit record");copy[e->offset%HOST]=Byte(e->after);return dvd.build(copy.data(),0x30000+16*block);};
 auto makeEdit=[&](uint block,uint offset,uint xorv){uint64_t pos=uint64_t(block)*HOST+offset;return Edit{pos,image.data()[pos],uint(image.data()[pos]^xorv)};};
 auto replay=[&](State p,uint block,const Record& rec,std::vector<DeltaCell>* ds){
  need(p.index==block*FRAMES,"entry index");
  uint64_t start=uint64_t(block)*BLOCK_T;size_t ix=size_t(std::lower_bound(intervals.begin(),intervals.end(),start,[](Interval a,uint64_t b){return a.last<b;})-intervals.begin());
  for(uint f=0;f<FRAMES;f++){uint64_t lo=uint64_t(p.index)*FRAME_T,hi=lo+FRAME_T-1;while(ix<intervals.size()&&intervals[ix].last<lo)ix++;bool vis=ix<intervals.size()&&intervals[ix].first<=hi;
   auto a=in(p,rec.data()+f*91);auto z=vis&&ds?encodeNative(a,table.data()):advanceNative(a,table.data());p=state(z);
   if(vis&&ds)for(size_t j=ix;j<intervals.size()&&intervals[j].first<=hi;j++)for(uint64_t c=std::max(lo,intervals[j].first);c<=std::min(hi,intervals[j].last);c++){uint i=uint(c-lo),v=(z.mask[i>>5]>>(i&31))&1;uint64_t at=offsets[j]+c-intervals[j].first;int diff=int(v)-int((wave[at>>3]>>(at&7))&1);if(diff)ds->push_back({c,diff,0});}
  }return p;
 };
 // Baseline replay checks all affected optical + intervening blocks independently.
 for(auto row:rows)for(uint b=row.block;b<=row.dark;b++){std::vector<DeltaCell> ds;need(eq(replay(cp[b],b,record(b,nullptr),&ds),cp[b+1])&&ds.empty(),"baseline replay mismatch");}
 uint seed=0x13a84291,unique=0;std::vector<std::array<uint64_t,2>> seen;
 for(uint attempt=0;unique<count&&attempt<count*8;attempt++){
  std::vector<Edit> edits;std::vector<DeltaCell> ds;std::array<uint64_t,2> keys{};bool ok=true;uint tries=0;
  for(uint row=0;row<2;row++){auto r=rows[row];uint off=r.payload[rng(seed)%r.payload.size()],xorv=1+rng(seed)%255;keys[row]=(uint64_t(off)<<8)|xorv;Edit e=makeEdit(r.block,off,xorv);edits.push_back(e);
   State p=replay(cp[r.block],r.block,record(r.block,&e),&ds);for(uint b=r.block+1;b<r.dark;b++)p=replay(p,b,record(b,nullptr),&ds);
   // Control block is strictly dark, so state-only screening is exact here.
   if(!eq(replay(p,r.dark,record(r.dark,nullptr),nullptr),cp[r.dark+1])){
    bool solved=false;for(uint t=0;t<32;t++){tries++;uint o=rng(seed)%HOST,v=1+rng(seed)%255;Edit c=makeEdit(r.dark,o,v);if(eq(replay(p,r.dark,record(r.dark,&c),nullptr),cp[r.dark+1])){edits.push_back(c);solved=true;break;}}if(!solved){ok=false;break;}
   }
  }
  if(!ok||ds.empty()||std::find(seen.begin(),seen.end(),keys)!=seen.end())continue;seen.push_back(keys);need(std::is_sorted(ds.begin(),ds.end(),[](auto a,auto b){return a.channel<b.channel;}),"delta sorted");
  std::string dir=out+"/c"+std::to_string(unique);std::filesystem::create_directories(dir);save(dir+"/delta.bin",ds);save(dir+"/edits.bin",edits);
  std::ofstream m(dir+"/proposal.json");m<<"{\"id\":"<<unique<<",\"changedCells\":"<<ds.size()<<",\"controlAttempts\":"<<tries<<",\"edits\":[";for(size_t i=0;i<edits.size();i++){auto e=edits[i];if(i)m<<",";m<<"{\"offset\":"<<e.offset<<",\"before\":"<<e.before<<",\"after\":"<<e.after<<"}";}m<<"]}\n";m.close();std::cout<<"LEGAL_PROPOSAL "<<unique<<" cells="<<ds.size()<<" edits="<<edits.size()<<std::endl;unique++;
 }
 need(unique==count,"insufficient distinct candidates");std::cout<<"LEGAL_PROPOSALS_PASS "<<unique<<" resident="<<image.residentBytes()<<std::endl;return 0;
 }catch(const std::exception&e){std::cerr<<e.what()<<"\n";return 1;}}
