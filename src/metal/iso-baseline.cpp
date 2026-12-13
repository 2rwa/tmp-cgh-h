#include "fixture.hpp"
#include "dvd-recording.hpp"
#include "host-image.hpp"
#include <atomic>
#include <thread>
#include <iomanip>
#include <filesystem>
#ifdef __APPLE__
#include <mach/mach.h>
#endif
struct State{int st,d,l;uint index;};
struct Interval{uint64_t first,last;};
static_assert(sizeof(State)==16&&sizeof(Interval)==16);
static Input input(State p,const Byte* b){Input a{};std::memcpy(a.bytes,b,91);a.st=p.st;a.d=p.d;a.l=p.l;a.index=p.index;return a;}
static State state(Output a){if(a.status)throw std::runtime_error("native status");return {a.st,a.d,a.l,a.index};}
static bool equal(State a,State b){return a.st==b.st&&a.d==b.d&&a.l==b.l&&a.index==b.index;}
static uint64_t footprint(){
#ifdef __APPLE__
 task_vm_info_data_t x{};mach_msg_type_number_t n=TASK_VM_INFO_COUNT;if(task_info(mach_task_self(),TASK_VM_INFO,reinterpret_cast<task_info_t>(&x),&n)==KERN_SUCCESS)return x.phys_footprint;
#endif
 return 0;
}
template<class T> static void write(std::ofstream& f,const T& a){f.write(reinterpret_cast<const char*>(&a),sizeof(a));if(!f)throw std::runtime_error("write");}
int main(int argc,char**argv){try{
 if(argc<3)throw std::runtime_error("usage: iso-baseline fixture output [test|full]");std::string root=argv[1],out=argv[2],mode=argc>3?argv[3]:"test";
 auto table=load<Word>(root+"/table.bin");DvdRecording dvd;
 auto host=load<Byte>(root+"/test-host.bin"),expected=load<Byte>(root+"/test-record.bin");auto states=load<State>(root+"/test-state.bin");State p{1,0,1,0};
 for(uint b=0;b<32;b++){auto r=dvd.build(host.data()+b*HOST,0x30000+16*b);if(std::memcmp(r.data(),expected.data()+b*RECORD,RECORD))throw std::runtime_error("ECC mismatch block "+std::to_string(b));for(uint j=0;j<FRAMES;j++){auto a=input(p,r.data()+j*91);auto s=state(advanceNative(a,table.data())),w=state(encodeNative(a,table.data()));if(!equal(s,w)||!equal(s,states[b*FRAMES+j]))throw std::runtime_error("state mismatch");p=s;}}
 std::cout<<"ISO_NATIVE_ORACLE_PASS blocks=32 frames=13312 recordingBytes=1211392"<<std::endl;
 if(mode=="test")return 0;if(mode=="replay"&&argc!=5)throw std::runtime_error("replay requires image path");if(mode!="full"&&mode!="replay")throw std::runtime_error("mode");
 std::filesystem::create_directories(out);HostImage image(mode=="replay"?std::string(argv[4]):out+"/current.iso",TOTAL_HOST,mode=="full");
 // Sparse zero file is a fully defined initial raw host image. Do not pretend it
 // is an ISO9660 filesystem. Explicit deterministic nonzero data in every block.
 auto t=std::chrono::steady_clock::now();uint32_t seed=0x83af1d29;
 if(mode=="full"){for(uint64_t i=0;i<TOTAL_HOST;i+=4){seed^=seed<<13;seed^=seed>>17;seed^=seed<<5;std::memcpy(image.data()+i,&seed,4);}
 image.flush();}std::cout<<"ISO_INITIALIZED bytes="<<TOTAL_HOST<<" resident="<<image.residentBytes()<<" footprint="<<footprint()<<std::endl;
 auto intervals=load<Interval>(root+"/intervals.bin");if(intervals.empty())throw std::runtime_error("no intervals");for(size_t i=0;i<intervals.size();i++)if(intervals[i].first>intervals[i].last||(i&&intervals[i-1].last>=intervals[i].first)||intervals[i].last>=TOTAL_BLOCKS*BLOCK_T)throw std::runtime_error("interval ordering");
 std::ofstream cp(out+"/checkpoints.bin",std::ios::binary),waves(out+"/aperture-wave.bin",std::ios::binary);if(!cp||!waves)throw std::runtime_error("open output");
 p={1,0,1,0};size_t pos=0;uint64_t captured=0,ones=0,encoded=0,blockCount=0;uint8_t byte=0;unsigned bit=0;
 // One ECC block at a time; native serial EFMPlus from absolute disc frame 0.
 // Parallel ECC block generation bounded in batches; no full recording cache.
 const uint batch=128,workers=std::max(1u,std::min(8u,std::thread::hardware_concurrency()));std::vector<Record> rec(batch);
 auto begin=std::chrono::steady_clock::now();
 for(uint64_t b=0;b<TOTAL_BLOCKS;b+=batch){uint n=uint(std::min<uint64_t>(batch,TOTAL_BLOCKS-b));std::atomic<uint> next{0};std::vector<std::thread> pool;
  for(uint j=0;j<workers;j++)pool.emplace_back([&]{for(;;){uint i=next.fetch_add(1);if(i>=n)break;rec[i]=dvd.build(image.data()+(b+i)*HOST,0x30000+16*uint(b+i));}});
  for(auto &th:pool)th.join();
  for(uint j=0;j<n;j++){write(cp,p);for(uint f=0;f<FRAMES;f++){const uint64_t lo=uint64_t(p.index)*FRAME_T,hi=lo+FRAME_T-1;while(pos<intervals.size()&&intervals[pos].last<lo)pos++;
   bool visible=pos<intervals.size()&&intervals[pos].first<=hi;auto a=input(p,rec[j].data()+f*91);auto z=visible?encodeNative(a,table.data()):advanceNative(a,table.data());p=state(z);encoded++;
   if(visible){for(size_t k=pos;k<intervals.size()&&intervals[k].first<=hi;k++){uint64_t l=std::max(lo,intervals[k].first),h=std::min(hi,intervals[k].last);for(uint64_t c=l;c<=h;c++){uint i=uint(c-lo),v=(z.mask[i>>5]>>(i&31u))&1u;ones+=v;byte|=uint8_t(v<<bit);captured++;if(++bit==8){waves.put(char(byte));bit=0;byte=0;}}}}
  }blockCount++;}
  if(blockCount%8192==0||blockCount==TOTAL_BLOCKS)std::cout<<"ISO_PROGRESS blocks="<<blockCount<<" frames="<<encoded<<" captured="<<captured<<" elapsed_s="<<std::chrono::duration<double>(std::chrono::steady_clock::now()-begin).count()<<std::endl;
 }
 write(cp,p);if(bit)waves.put(char(byte));cp.close();waves.close();if(!cp||!waves)throw std::runtime_error("output close");
 uint64_t expect=0;for(auto x:intervals)expect+=x.last-x.first+1;if(captured!=expect||encoded!=TOTAL_BLOCKS*FRAMES)throw std::runtime_error("capture count");
 std::ofstream summary(out+"/baseline.json");summary<<std::setprecision(16)<<"{\"hostBytes\":"<<TOTAL_HOST<<",\"blocks\":"<<blockCount<<",\"frames\":"<<encoded<<",\"capturedCells\":"<<captured<<",\"ones\":"<<ones<<",\"checkpointBytes\":"<<(TOTAL_BLOCKS+1)*sizeof(State)<<",\"waveBytes\":"<<(captured+7)/8<<",\"residentBytes\":"<<image.residentBytes()<<",\"physFootprint\":"<<footprint()<<",\"encodeSeconds\":"<<std::chrono::duration<double>(std::chrono::steady_clock::now()-begin).count()<<",\"totalSeconds\":"<<std::chrono::duration<double>(std::chrono::steady_clock::now()-t).count()<<",\"exit\":["<<p.st<<","<<p.d<<","<<p.l<<","<<p.index<<"]}\n";summary.close();
 std::cout<<"ISO_BASELINE "<<std::ifstream(out+"/baseline.json").rdbuf()<<std::endl;return 0;
 }catch(const std::exception&e){std::cerr<<e.what()<<"\n";return 1;}}
