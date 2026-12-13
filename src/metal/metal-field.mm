#import <Foundation/Foundation.h>
#import <Metal/Metal.h>
#include "fixture.hpp"
#include <algorithm>
#include <cmath>
#include <sstream>
#include <array>
#include <iomanip>
#include <numeric>
struct FieldParams{uint rows,candidates,samples,proposals;};
using Clock=std::chrono::steady_clock;
static void require(bool b,const char* s){if(!b)throw std::runtime_error(s);}
static std::string str(std::string path){std::ifstream f(path);if(!f)throw std::runtime_error(path);std::ostringstream s;s<<f.rdbuf();return s.str();}
static uint rng(uint &x){x^=x<<13;x^=x>>17;x^=x<<5;return x;}
struct Timing{double gpu,wall;};
int main(int argc,char**argv){@autoreleasepool{try{
 require(argc==5,"usage: metal-field fixture src/metal C K");
 std::string root=argv[1],dir=argv[2];const uint R=4,C=uint(std::stoul(argv[3])),K=uint(std::stoul(argv[4])),P=std::max(C+1u,65536u);
 require((C==4096||C==65536)&&(K==12||K==32||K==64||K==256),"dimensions");
 auto table=load<Word>(root+"/table.bin");auto inputs=load<Input>(root+"/inputs.bin");
 auto kernel=load<double>(root+"/kernel64.bin"),target=load<double>(root+"/target64.bin"),per=load<double>(root+"/track64.bin");auto qs=load<uint>(root+"/q.bin");
 require(table.size()==1408&&inputs.size()==R*C&&kernel.size()==R*1488*K*2&&target.size()==K*2&&per.size()==R*K*2&&qs.size()==C,"fixture size");
 id<MTLDevice> d=MTLCreateSystemDefaultDevice();require(d&&d.hasUnifiedMemory&&[d.name containsString:@"Apple"],"Apple GPU required");
 std::string code="#include <metal_stdlib>\nusing namespace metal;\n"+str(dir+"/encoder.hpp")+"\n"+str(dir+"/encoder.metal")+"\n"+str(dir+"/optical-field.metal");
 NSError* er=nil;MTLCompileOptions* opts=[MTLCompileOptions new];opts.fastMathEnabled=NO;id<MTLLibrary> lib=[d newLibraryWithSource:[NSString stringWithUTF8String:code.c_str()] options:opts error:&er];if(!lib)throw std::runtime_error(er.localizedDescription.UTF8String);
 auto pipeline=[&](NSString* n){id<MTLFunction> f=[lib newFunctionWithName:n];require(f!=nil,"missing function");NSError* e=nil;id<MTLComputePipelineState> p=[d newComputePipelineStateWithFunction:f error:&e];if(!p)throw std::runtime_error(e.localizedDescription.UTF8String);return p;};
 auto ep=pipeline(@"encodeFrames"),fp=pipeline(@"accumulateFields"),sp=pipeline(@"scoreCached"),dp=pipeline(@"scoreDirectParts"),rp=pipeline(@"sumParts");
 id<MTLCommandQueue> queue=[d newCommandQueue];require(queue!=nil,"queue");
 auto buf=[&](size_t n,const void* data=nullptr){require(n<=d.maxBufferLength,"buffer length");id<MTLBuffer> b=data?[d newBufferWithBytes:data length:n options:MTLResourceStorageModeShared]:[d newBufferWithLength:n options:MTLResourceStorageModeShared];require(b!=nil,"allocation");return b;};
 std::vector<float> k32(kernel.begin(),kernel.end()),t32(target.begin(),target.end());
 auto ib=buf(inputs.size()*sizeof(Input),inputs.data()),tb=buf(table.size()*sizeof(Word),table.data()),wb=buf(inputs.size()*sizeof(Output)),kb=buf(k32.size()*4,k32.data()),targetb=buf(t32.size()*4,t32.data()),fb=buf(size_t(R)*C*K*8),pb=buf(size_t(P)*R*4),sb=buf(size_t(P)*4),parts=buf(size_t(4096)*K*4);
 auto pass=[&](id<MTLCommandBuffer> cb,id<MTLComputePipelineState> p,NSArray<id<MTLBuffer>>* bs,const void* param,size_t size,uint x,uint y){id<MTLComputeCommandEncoder> e=[cb computeCommandEncoder];[e setComputePipelineState:p];for(NSUInteger i=0;i<bs.count;i++)[e setBuffer:bs[i] offset:0 atIndex:i];[e setBytes:param length:size atIndex:bs.count];NSUInteger tg=std::min<NSUInteger>(128,p.maxTotalThreadsPerThreadgroup);[e dispatchThreads:MTLSizeMake(x,y,1) threadsPerThreadgroup:MTLSizeMake(tg,1,1)];[e endEncoding];};
 auto finish=[&](id<MTLCommandBuffer> cb){auto start=Clock::now();[cb commit];[cb waitUntilCompleted];if(cb.status!=MTLCommandBufferStatusCompleted)throw std::runtime_error(cb.error.localizedDescription.UTF8String);return Timing{1000*(cb.GPUEndTime-cb.GPUStartTime),std::chrono::duration<double,std::milli>(Clock::now()-start).count()};};
 uint count=R*C;FieldParams params{R,C,K,0};
 // Two consecutive GPU passes; no waveform readback between them.
 auto cb=[queue commandBuffer];pass(cb,ep,@[ib,tb,wb],&count,sizeof(count),count,1);auto et=finish(cb);
 cb=[queue commandBuffer];pass(cb,fp,@[wb,kb,fb],&params,sizeof(params),count,K);auto ft=finish(cb);
 const auto* waves=(const Output*)wb.contents;const auto* fields=(const float*)fb.contents;
 auto exactField=[&](uint row,uint q){auto w=encodeNative(inputs[row*C+q],table.data());require(w.status==0,"CPU encoder status");std::vector<double> a(K*2);for(uint i=0;i<1488;i++)if((w.mask[i>>5]>>(i&31u))&1u)for(uint j=0;j<K*2;j++)a[j]+=kernel[(row*1488+i)*K*2+j];return a;};
 auto exactLoss=[&](const std::array<uint,4>& ids){std::vector<double> a(target.size());for(size_t j=0;j<a.size();j++)a[j]=-target[j];for(uint r=0;r<R;r++){auto f=exactField(r,ids[r]);for(size_t j=0;j<a.size();j++)a[j]+=f[j];}return std::inner_product(a.begin(),a.end(),a.begin(),0.0);};
 double maxField=0,maxScore=0;uint checked=0;for(uint r=0;r<R;r++)for(uint q=0;q<C;q+=C/256){auto ref=encodeNative(inputs[r*C+q],table.data());require(!memcmp(&ref,waves+r*C+q,sizeof(Output)),"wave mismatch");auto a=exactField(r,q);for(uint j=0;j<K*2;j++){double v=fields[(r*C+q)*K*2+j];require(std::isfinite(v),"nonfinite field");maxField=std::max(maxField,std::abs(v-a[j]));}checked++;}
 std::array<uint,4> ids{};for(uint r=0;r<R;r++){double best=INFINITY;for(uint q=0;q<C;q++){double v=0;for(uint j=0;j<K*2;j++){double a=fields[(r*C+q)*K*2+j]-per[r*K*2+j];v+=a*a;}if(v<best){best=v;ids[r]=q;}}}
 double loss=exactLoss(ids),initial=loss,scoreGpu=0,scoreWall=0;auto initialIds=ids;uint random=0x7219e7ab;uint64_t total=0;uint accepted=0;
 auto* proposals=(uint*)pb.contents;auto* scores=(float*)sb.contents;
 auto getIds=[&](uint i){std::array<uint,4> a{};std::copy_n(proposals+i*R,R,a.begin());return a;};
 auto score=[&](uint n){params.proposals=n;auto c=[queue commandBuffer];pass(c,sp,@[fb,targetb,pb,sb],&params,sizeof(params),n,1);return finish(c);};
 for(uint sweep=0;sweep<2;sweep++)for(uint round=0;round<8;round++){
  uint n=round<4?C+1:P;for(uint i=0;i<n;i++){auto a=ids;if(i){if(round<4)a[round]=i-1;else if(round<7){a[round-4]=rng(random)%C;a[round-3]=rng(random)%C;}else for(auto &j:a)j=rng(random)%C;}std::copy(a.begin(),a.end(),proposals+i*R);}
  auto t=score(n);scoreGpu+=t.gpu;scoreWall+=t.wall;uint best=0;for(uint i=0;i<n;i++){require(std::isfinite(scores[i]),"nonfinite loss");if(scores[i]<scores[best])best=i;}
  for(uint i:{0u,best,n/3,n-1})maxScore=std::max(maxScore,std::abs(exactLoss(getIds(i))-scores[i]));
  auto next=getIds(best);double v=exactLoss(next);if(v<loss){ids=next;loss=v;accepted++;}total+=n;
 }
 require(maxField<2e-5&&maxScore<2e-4&&loss<=initial,"reference tolerance");
 // Same proposal batch, same waveforms, three repeated passes for each path.
 // The cache construction cost is separately measured; direct uses only batch
 // score scratch, not a per-candidate field cache. No encoding cost included.
 const uint bench=4096;for(uint i=0;i<bench;i++)for(uint r=0;r<R;r++)proposals[i*R+r]=rng(random)%C;params.proposals=bench;
 double cached=0,direct=0,directErr=0;std::vector<float> ref(bench);
 for(uint j=0;j<3;j++){auto t=score(bench);cached+=t.gpu;std::copy_n(scores,bench,ref.begin());
  auto c=[queue commandBuffer];pass(c,dp,@[wb,kb,targetb,pb,parts],&params,sizeof(params),bench,K);pass(c,rp,@[parts,sb],&params,sizeof(params),bench,1);auto u=finish(c);direct+=u.gpu;
  for(uint i=0;i<bench;i++){require(std::isfinite(scores[i]),"direct score nonfinite");directErr=std::max(directErr,std::abs(double(scores[i])-ref[i]));}
 }
 require(directErr<2e-4,"direct/cache mismatch");
 std::cout<<std::setprecision(16)<<"P06_RESULT {\"rows\":"<<R<<",\"candidates\":"<<C<<",\"samples\":"<<K<<",\"checkedFields\":"<<checked<<",\"maxFieldError\":"<<maxField<<",\"maxScoreError\":"<<maxScore<<",\"initialLoss\":"<<initial<<",\"loss\":"<<loss<<",\"totalProposals\":"<<total<<",\"accepted\":"<<accepted<<",\"encodeGpuMs\":"<<et.gpu<<",\"encodeWallMs\":"<<et.wall<<",\"fieldGpuMs\":"<<ft.gpu<<",\"fieldWallMs\":"<<ft.wall<<",\"jointGpuMs\":"<<scoreGpu<<",\"jointWallMs\":"<<scoreWall<<",\"benchmarkProposals\":"<<bench<<",\"cachedScoreGpuMsMean\":"<<cached/3<<",\"directScoreGpuMsMean\":"<<direct/3<<",\"directCacheMaxError\":"<<directErr<<",\"fieldCacheBytes\":"<<fb.length<<",\"allocated\":"<<d.currentAllocatedSize<<",\"initialQ\":[";
 for(uint i=0;i<R;i++)std::cout<<(i?",":"")<<qs[initialIds[i]];std::cout<<"],\"jointQ\":[";for(uint i=0;i<R;i++)std::cout<<(i?",":"")<<qs[ids[i]];std::cout<<"]}"<<std::endl;
 return 0;
 }catch(const std::exception&e){std::cerr<<e.what()<<"\n";return 1;}}}
