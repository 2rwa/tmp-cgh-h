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
 bool plan=mode=="plan";bool custom=plan?argc==5:argc==9;need((plan&&(argc==3||custom))||(mode=="library"&&(argc==6||custom)),"plan/library args");std::string root=argv[2],out=plan?"":argv[4];if(!plan){need(std::stoul(argv[5])==4,"four options per row");std::filesystem::create_directories(out);}
 auto intervals=load<Interval>(root+"/fixture/intervals.bin");
 std::vector<uint64_t> offsets(intervals.size()+1);for(size_t i=0;i<intervals.size();i++){need(intervals[i].first<=intervals[i].last&&(!i||intervals[i-1].last<intervals[i].first),"intervals");offsets[i+1]=offsets[i]+intervals[i].last-intervals[i].first+1;}
 // 56 consecutive physical passages near packet 0, four tangential frames each.
 const MT4 geo;const double targetX=custom?std::stod(argv[plan?3:6]):-0.9356435643564357,targetY=custom?std::stod(argv[plan?4:7]):-0.3465346534653465;need(std::isfinite(targetX)&&std::isfinite(targetY)&&std::abs(targetX)<2&&std::abs(targetY)<1.5,"target outside supported interior");constexpr uint R=56,C=4;
 auto atY=[&](Interval r){uint64_t lo=r.first,hi=r.last;while(lo<hi){uint64_t mid=(lo+hi)/2;int j=-1;if(geo.point(mid,j)[1]<targetY)lo=mid+1;else hi=mid;}return lo;};
 size_t best=0;double err=1e9;for(size_t i=0;i<intervals.size();i++){auto r=intervals[i];if(r.last-r.first<30000)continue;int j=-1;if(custom){auto a=geo.point(r.first,j),b=geo.point(r.last,j);if(a[1]>targetY||b[1]<targetY)continue;}auto p=geo.point(custom?atY(r):(r.first+r.last)/2,j);if(std::abs(p[0]-targetX)<err){err=std::abs(p[0]-targetX);best=i;}}
 need(err<.01,"no nearby central track");
 need(best>=27&&best+29<intervals.size(),"neighbor");DvdRecording dvd;
 auto visible=[&](uint b){uint64_t a=uint64_t(b)*BLOCK_T,z=a+BLOCK_T-1;auto it=std::lower_bound(intervals.begin(),intervals.end(),a,[](Interval r,uint64_t x){return r.last<x;});return it!=intervals.end()&&it->first<=z;};
 struct Row{size_t interval;uint frame,dark;double x,y;std::array<uint,C> chosen;};
 auto payloadFor=[](uint f){std::vector<uint> payload;for(uint j=0;j<91;j++){uint rec=(f%FRAMES)*91+j,rs=rec/182,cs=rec%182,sec=rs/13,line=rs%13;if(line==12||cs>=172)continue;int v=int(line*172+cs)-12;if(v>=0&&v<2048)payload.push_back(sec*2048+uint(v));}return payload;};
 const int tangential[C]={-4,-1,1,4};uint moved=0,maxShift=0;
 std::vector<Row> rows;uint lastDark=0;
 for(uint row=0;row<R;row++){size_t ix=best-27+row;auto r=intervals[ix];need(r.last-r.first>30000,"short interval");uint64_t lo=r.first,hi=r.last;while(lo<hi){uint64_t mid=(lo+hi)/2;int j=-1;if(geo.point(mid,j)[1]<targetY)lo=mid+1;else hi=mid;}
  int j=-1;auto p=geo.point(lo,j);need(std::abs(p[1]-targetY)<.01,"tangential target");uint f=uint(lo/FRAME_T),dark=uint(r.last/BLOCK_T)+1;
  std::array<uint,C> chosen{};for(uint option=0;option<C;option++){
   int nominal=int(f)+tangential[option];bool found=false;
   for(int d=0;d<=4&&!found;d++)for(int q:{nominal-d,nominal+d}){
    if(q<0||uint64_t(q)*FRAME_T<r.first||uint64_t(q+1)*FRAME_T-1>r.last||uint(q)/FRAMES>=dark||std::find(chosen.begin(),chosen.begin()+option,uint(q))!=chosen.begin()+option)continue;
    auto payload=payloadFor(uint(q));if(payload.empty())continue;
    chosen[option]=uint(q);moved+=d!=0;maxShift=std::max(maxShift,uint(d));found=true;
    std::cout<<"LIB_PLAN {\"row\":"<<row<<",\"option\":"<<option<<",\"nominal\":"<<nominal<<",\"frame\":"<<q<<",\"eligible\":"<<payload.size()<<",\"first\":"<<r.first<<",\"last\":"<<r.last<<",\"dark\":"<<dark<<"}"<<std::endl;break;
   }need(found,"no nearby editable frame");
  }
  auto range=std::minmax_element(chosen.begin(),chosen.end());
  need(dark>*range.second/FRAMES&&!visible(dark)&&uint64_t(dark+1)*BLOCK_T<=intervals[ix+1].first,"dark block");
  if(row){need(lastDark<*range.first/FRAMES,"overlapping legal supports");double dx=p[0]-rows.back().x;need(dx>0.0006&&dx<0.0009,"not consecutive physical turns");}
  lastDark=dark;rows.push_back({ix,f,dark,p[0],p[1],chosen});
  std::cout<<"LIB_ROW {\"row\":"<<row<<",\"interval\":"<<ix<<",\"frame\":"<<f<<",\"dark\":"<<dark<<",\"x\":"<<p[0]<<",\"y\":"<<p[1]<<"}"<<std::endl;
 }
 std::cout<<std::setprecision(17)<<"LIB_CENTER {\"targetX\":"<<targetX<<",\"targetY\":"<<targetY<<",\"centerInterval\":"<<best<<",\"errorMm\":"<<err<<"}"<<std::endl;
 std::cout<<"LIB_PLAN_PASS options="<<R*C<<" moved="<<moved<<" maxShift="<<maxShift<<std::endl;
 if(plan)return 0;
 HostImage image(argv[3],TOTAL_HOST,false);auto table=load<Word>(root+"/fixture/table.bin");auto cp=load<State>(root+"/checkpoints.bin");auto wave=load<Byte>(root+"/aperture-wave.bin");need(cp.size()==TOTAL_BLOCKS+1,"checkpoints");need(wave.size()==(offsets.back()+7)/8,"wave size");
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
 uint seed=0x3bd712a9;if(custom){auto v=std::stoull(argv[8]);need(v>0&&v<=0xffffffffull,"invalid random seed");seed=uint(v);}uint total=0;uint64_t cells=0;uint controls=0;
 for(uint row=0;row<R;row++){auto r=rows[row];std::vector<uint64_t> used;
  for(uint option=0;option<C;option++){uint f=r.chosen[option],block=f/FRAMES;
   auto payload=payloadFor(f);need(!payload.empty(),"planned payload frame");
   for(uint b=block;b<=r.dark;b++){std::vector<DeltaCell> ds;need(eq(replay(cp[b],b,record(b,nullptr),&ds),cp[b+1])&&ds.empty(),"baseline replay mismatch");}
   bool found=false;
   for(uint attempt=0;attempt<64&&!found;attempt++){
    std::vector<Edit> edits;std::vector<DeltaCell> ds;uint off=payload[rng(seed)%payload.size()],xorv=1+rng(seed)%255;uint64_t key=(uint64_t(block)*HOST+off)*256+xorv;if(std::find(used.begin(),used.end(),key)!=used.end())continue;
    Edit e=makeEdit(block,off,xorv);edits.push_back(e);State p=replay(cp[block],block,record(block,&e),&ds);for(uint b=block+1;b<r.dark;b++)p=replay(p,b,record(b,nullptr),&ds);
    bool solved=eq(replay(p,r.dark,record(r.dark,nullptr),nullptr),cp[r.dark+1]);uint tries=0;
    if(!solved){for(uint t=0;t<32;t++){tries++;uint o=rng(seed)%HOST,v=1+rng(seed)%255;Edit c=makeEdit(r.dark,o,v);if(eq(replay(p,r.dark,record(r.dark,&c),nullptr),cp[r.dark+1])){edits.push_back(c);solved=true;break;}}}
    if(!solved||ds.empty())continue;used.push_back(key);need(std::is_sorted(ds.begin(),ds.end(),[](auto a,auto b){return a.channel<b.channel;}),"delta sorted");
    uint id=row*C+option;std::string dir=out+"/c"+std::to_string(id);std::filesystem::create_directories(dir);save(dir+"/delta.bin",ds);save(dir+"/edits.bin",edits);
    std::ofstream m(dir+"/proposal.json");m<<"{\"id\":"<<id<<",\"row\":"<<row<<",\"option\":"<<option<<",\"frame\":"<<f<<",\"block\":"<<block<<",\"dark\":"<<r.dark<<",\"changedCells\":"<<ds.size()<<",\"controlAttempts\":"<<tries<<",\"edits\":[";for(size_t i=0;i<edits.size();i++){auto e=edits[i];if(i)m<<",";m<<"{\"offset\":"<<e.offset<<",\"before\":"<<e.before<<",\"after\":"<<e.after<<"}";}m<<"]}\n";m.close();cells+=ds.size();controls+=edits.size()-1;total++;found=true;
   }
   need(found,"no valid local option");
  }
  std::cout<<"LIB_PROGRESS row="<<row<<" options="<<total<<" cells="<<cells<<std::endl;
 }
 std::cout<<"LIBRARY_PASS options="<<total<<" rows="<<R<<" changedCells="<<cells<<" controls="<<controls<<" resident="<<image.residentBytes()<<std::endl;return 0;
 }catch(const std::exception&e){std::cerr<<e.what()<<"\n";return 1;}}
