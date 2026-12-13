#import <Foundation/Foundation.h>
#import <Metal/Metal.h>
#include "fixture.hpp"
#include <array>
#include <complex>
#include <algorithm>
#include <numeric>
#include <iomanip>
#include <sstream>
#include <cmath>
#include <mach/mach.h>
using Z=std::complex<double>;using FZ=std::complex<float>;using Clock=std::chrono::steady_clock;
struct Pixel64{double target;int roi,wrong;};
struct Pixel{float target;int roi,wrong;uint pad;};
struct Proposal{uint a,b,c,pad;};
struct Params{uint pixels,count;float invNorm,invSum;};
static_assert(sizeof(Pixel64)==16&&sizeof(Pixel)==16&&sizeof(Proposal)==16&&sizeof(FZ)==8&&sizeof(Z)==16);
static void need(bool b,const char* s){if(!b)throw std::runtime_error(s);}
static std::string readText(const std::string& p){std::ifstream f(p);need(bool(f),"shader open");std::ostringstream s;s<<f.rdbuf();return s.str();}
static uint64_t footprint(){task_vm_info_data_t x{};mach_msg_type_number_t n=TASK_VM_INFO_COUNT;return task_info(mach_task_self(),TASK_VM_INFO,reinterpret_cast<task_info_t>(&x),&n)==KERN_SUCCESS?x.phys_footprint:0;}
int main(int argc,char**argv){@autoreleasepool{try{
 need(argc==3,"usage dense-library root shader");std::string root=argv[1];constexpr uint R=56,C=4,N=18432,P=1000000,BATCH=8192;
 auto base=load<Z>(root+"/base64.bin"),fields=load<Z>(root+"/fields64.bin");auto pixels=load<Pixel64>(root+"/pixels.bin");auto obj=load<double>(root+"/objective.bin");
 need(base.size()==N&&fields.size()==R*C*N&&pixels.size()==N&&obj.size()==2&&obj[0]>0&&obj[1]>0,"dimensions");
 std::vector<Pixel> p32;for(auto p:pixels){need(p.roi>=-1&&p.roi<6&&std::isfinite(p.target),"pixel");p32.push_back({float(p.target),p.roi,p.wrong,0});}
 std::vector<FZ> b32(base.begin(),base.end()),f32(fields.begin(),fields.end());
 std::vector<std::array<uint,3>> triples;for(uint a=0;a<R;a++)for(uint b=a+1;b<R;b++)for(uint c=b+1;c<R;c++)triples.push_back({a,b,c});
 const uint domain=uint(triples.size())*C*C*C;const uint stride=104729;need(domain==1774080&&std::gcd(stride,domain)==1&&P<=domain,"permutation");
 auto proposal=[&](uint index){uint j=uint((uint64_t(index)*stride+271828)%domain),q=j%(C*C*C);auto r=triples[j/(C*C*C)];return Proposal{r[0]*C+q%C,r[1]*C+(q/C)%C,r[2]*C+q/(C*C),0};};
 auto exact=[&](const Proposal* p,std::vector<double>* image=nullptr){double im=0,bg=0,xt=0,E[6]={};if(image)image->resize(N);for(uint i=0;i<N;i++){Z z=base[i];if(p)z+=fields[size_t(p->a)*N+i]+fields[size_t(p->b)*N+i]+fields[size_t(p->c)*N+i];double I=std::norm(z),d=I-pixels[i].target;im+=d*d;if(pixels[i].roi<0)bg+=I;else E[pixels[i].roi]+=I;if(pixels[i].wrong)xt+=I;if(image)(*image)[i]=I;}double e0=E[0]+E[1]+E[2],e1=E[3]+E[4]+E[5],mean=(e0+e1)/6,b=(e0-e1)/obj[1],bal=b*b;for(double v:E){double d=(v-mean)/obj[1];bal+=d*d;}double eff=std::max(0.0,1-(e0+e1)/obj[1]);return im/obj[0]+.1*(bg+xt)/obj[1]+.05*(bal+eff*eff);};
 double initial=exact(nullptr);id<MTLDevice> d=MTLCreateSystemDefaultDevice();need(d&&d.hasUnifiedMemory&&[d.name containsString:@"Apple"],"Apple GPU");NSError* e=nil;MTLCompileOptions* o=[MTLCompileOptions new];o.fastMathEnabled=NO;auto code=readText(argv[2]);id<MTLLibrary> lib=[d newLibraryWithSource:[NSString stringWithUTF8String:code.c_str()] options:o error:&e];if(!lib)throw std::runtime_error(e.localizedDescription.UTF8String);
 id<MTLFunction> fn=[lib newFunctionWithName:@"denseScore"];need(fn!=nil,"kernel");id<MTLComputePipelineState> ps=[d newComputePipelineStateWithFunction:fn error:&e];if(!ps)throw std::runtime_error(e.localizedDescription.UTF8String);need(ps.maxTotalThreadsPerThreadgroup>=128,"threads");id<MTLCommandQueue> q=[d newCommandQueue];need(q!=nil,"queue");
 auto buf=[&](size_t n,const void* v=nullptr){id<MTLBuffer> b=v?[d newBufferWithBytes:v length:n options:MTLResourceStorageModeShared]:[d newBufferWithLength:n options:MTLResourceStorageModeShared];need(b!=nil,"allocation");return b;};
 auto bb=buf(b32.size()*8,b32.data()),fb=buf(f32.size()*8,f32.data()),pb=buf(p32.size()*16,p32.data()),ib=buf(BATCH*sizeof(Proposal)),sb=buf(BATCH*sizeof(float));
 std::vector<float> scores(P);auto start=Clock::now();double gpu=0;uint improved=0;
 for(uint at=0;at<P;at+=BATCH){@autoreleasepool{uint n=std::min(BATCH,P-at);auto* in=(Proposal*)ib.contents;for(uint j=0;j<n;j++)in[j]=proposal(at+j);Params par{N,n,float(1/obj[0]),float(1/obj[1])};id<MTLCommandBuffer> cb=[q commandBuffer];id<MTLComputeCommandEncoder> enc=[cb computeCommandEncoder];[enc setComputePipelineState:ps];[enc setBuffer:bb offset:0 atIndex:0];[enc setBuffer:fb offset:0 atIndex:1];[enc setBuffer:pb offset:0 atIndex:2];[enc setBuffer:ib offset:0 atIndex:3];[enc setBuffer:sb offset:0 atIndex:4];[enc setBytes:&par length:sizeof(par) atIndex:5];[enc dispatchThreadgroups:MTLSizeMake(n,1,1) threadsPerThreadgroup:MTLSizeMake(128,1,1)];[enc endEncoding];[cb commit];[cb waitUntilCompleted];if(cb.status!=MTLCommandBufferStatusCompleted)throw std::runtime_error(cb.error.localizedDescription.UTF8String);gpu+=1000*(cb.GPUEndTime-cb.GPUStartTime);
 const auto* s=(const float*)sb.contents;for(uint j=0;j<n;j++){need(std::isfinite(s[j]),"nonfinite");scores[at+j]=s[j];improved+=s[j]<initial;}if(at%(BATCH*16)==0||at+n==P)std::cout<<"DENSE_PROGRESS "<<at+n<<"/"<<P<<" gpu_ms="<<gpu<<std::endl;}}
 double wall=std::chrono::duration<double,std::milli>(Clock::now()-start).count();std::vector<uint> ix(P);std::iota(ix.begin(),ix.end(),0);std::partial_sort(ix.begin(),ix.begin()+64,ix.end(),[&](uint a,uint b){return scores[a]<scores[b];});
 double best=INFINITY,maxError=0;uint bestIndex=0;std::vector<uint> checks(ix.begin(),ix.begin()+64);for(uint i=0;i<64;i++)checks.push_back(uint((uint64_t(i)*15485863+424242)%P));
 for(uint j:checks){auto p=proposal(j);double v=exact(&p);maxError=std::max(maxError,std::abs(v-scores[j]));if(v<best){best=v;bestIndex=j;}}
 need(maxError<.001&&best<initial-1e-8,"score tolerance/improvement");auto bp=proposal(bestIndex);std::vector<double> pred;exact(&bp,&pred);std::ofstream f(root+"/predicted-normalized.bin",std::ios::binary);f.write((const char*)pred.data(),pred.size()*8);need(bool(f),"predicted");f.close();
 std::ostringstream s;s<<std::setprecision(17)<<"{\"rows\":"<<R<<",\"localOptions\":"<<R*C<<",\"proposalDomain\":"<<domain<<",\"uniqueProposals\":"<<P<<",\"densePixels\":"<<N<<",\"gpuImproved\":"<<improved<<",\"initialLoss\":"<<initial<<",\"bestExactLoss\":"<<best<<",\"bestGpuLoss\":"<<scores[bestIndex]<<",\"bestProposalIndex\":"<<bestIndex<<",\"bestIds\":["<<bp.a<<","<<bp.b<<","<<bp.c<<"],\"cpuChecks\":"<<checks.size()<<",\"maxScoreError\":"<<maxError<<",\"gpuMs\":"<<gpu<<",\"wallMs\":"<<wall<<",\"fieldCacheBytes\":"<<fb.length<<",\"metalAllocated\":"<<d.currentAllocatedSize<<",\"physFootprint\":"<<footprint()<<"}";
 std::ofstream out(root+"/gpu-result.json");out<<s.str()<<"\n";need(bool(out),"result");std::cout<<"P08_DENSE_RESULT "<<s.str()<<std::endl;return 0;
 }catch(const std::exception&e){std::cerr<<e.what()<<"\n";return 1;}}}
