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
struct Params{uint pixels,count;float invNorm,invSum;float core[6],bg[2],wrong[2];};
static_assert(sizeof(Pixel64)==16&&sizeof(Pixel)==16&&sizeof(Proposal)==16&&sizeof(FZ)==8&&sizeof(Z)==16);
static void need(bool b,const char* s){if(!b)throw std::runtime_error(s);}
static std::string readText(const std::string& p){std::ifstream f(p);need(bool(f),"shader open");std::ostringstream s;s<<f.rdbuf();return s.str();}
static uint64_t footprint(){task_vm_info_data_t x{};mach_msg_type_number_t n=TASK_VM_INFO_COUNT;return task_info(mach_task_self(),TASK_VM_INFO,reinterpret_cast<task_info_t>(&x),&n)==KERN_SUCCESS?x.phys_footprint:0;}
int main(int argc,char**argv){@autoreleasepool{try{
 need(argc==3,"usage focus-library root shader");std::string root=argv[1];constexpr uint R=56,C=4,N=18432,P=R*(C+1),BATCH=P, ZERO=2*R*C;
 auto base=load<Z>(root+"/base64.bin"),fields=load<Z>(root+"/fields64.bin");auto pixels=load<Pixel64>(root+"/pixels.bin");auto obj=load<double>(root+"/objective.bin");
 need(base.size()==N&&fields.size()==R*C*N&&pixels.size()==N&&obj.size()==2&&obj[0]>0&&obj[1]>0,"dimensions");
 std::vector<Pixel> p32;for(auto p:pixels){need(p.roi>=-1&&p.roi<6&&std::isfinite(p.target),"pixel");p32.push_back({float(p.target),p.roi,p.wrong,0});}
 // Positive and negative field cache, plus an exact zero option.
 std::vector<FZ> b32(base.begin(),base.end()),f32;f32.reserve((2*R*C+1)*size_t(N));
 for(auto v:fields)f32.push_back(FZ(v));for(auto v:fields)f32.push_back(FZ(-v));f32.resize((2*R*C+1)*size_t(N),FZ(0));
 // Baseline-relative Gaussian matched intensity at all six spots.
 struct FocusStats{double core[6]={},bg[2]={},wrong[2]={};};
 auto collect=[&](const std::vector<Z>& cur,int add,int remove,std::vector<double>* image=nullptr){FocusStats a;if(image)image->resize(N);for(uint i=0;i<N;i++){Z z=cur[i];if(add>=0)z+=fields[size_t(add)*N+i];if(remove>=0)z-=fields[size_t(remove)*N+i];double I=std::norm(z);uint e=i/(N/2);int r=pixels[i].roi;if(r>=0)a.core[r]+=I*pixels[i].target;else a.bg[e]+=I;if(pixels[i].wrong)a.wrong[e]+=I;if(image)(*image)[i]=I;}return a;};
 const auto ref=collect(base,-1,-1);for(double c:ref.core)need(c>0,"zero reference core");for(uint e=0;e<2;e++)need(ref.bg[e]>0&&ref.wrong[e]>0,"zero reference background");
 std::vector<Z> current=base;std::array<int,R> selected;selected.fill(-1);
 auto evaluate=[&](const std::vector<Z>& cur,int add,int remove,std::vector<double>* image=nullptr){auto a=collect(cur,add,remove,image);double mean=0,worst=-INFINITY;for(uint j=0;j<6;j++){double d=-std::log((a.core[j]/ref.core[j]+.01)/1.01);mean+=d/6;worst=std::max(worst,d);}return mean+.5*worst+.125*(a.bg[0]/ref.bg[0]+a.bg[1]/ref.bg[1])+.05*(a.wrong[0]/ref.wrong[0]+a.wrong[1]/ref.wrong[1]);};
 auto exact=[&](const Proposal*){return evaluate(base,-1,-1);};
 double initial=exact(nullptr);id<MTLDevice> d=MTLCreateSystemDefaultDevice();need(d&&d.hasUnifiedMemory&&[d.name containsString:@"Apple"],"Apple GPU");NSError* e=nil;MTLCompileOptions* o=[MTLCompileOptions new];o.fastMathEnabled=NO;auto code=readText(argv[2]);id<MTLLibrary> lib=[d newLibraryWithSource:[NSString stringWithUTF8String:code.c_str()] options:o error:&e];if(!lib)throw std::runtime_error(e.localizedDescription.UTF8String);
 id<MTLFunction> fn=[lib newFunctionWithName:@"denseScore"];need(fn!=nil,"kernel");id<MTLComputePipelineState> ps=[d newComputePipelineStateWithFunction:fn error:&e];if(!ps)throw std::runtime_error(e.localizedDescription.UTF8String);need(ps.maxTotalThreadsPerThreadgroup>=128,"threads");id<MTLCommandQueue> q=[d newCommandQueue];need(q!=nil,"queue");
 auto buf=[&](size_t n,const void* v=nullptr){id<MTLBuffer> b=v?[d newBufferWithBytes:v length:n options:MTLResourceStorageModeShared]:[d newBufferWithLength:n options:MTLResourceStorageModeShared];need(b!=nil,"allocation");return b;};
 auto bb=buf(b32.size()*8,b32.data()),fb=buf(f32.size()*8,f32.data()),pb=buf(p32.size()*16,p32.data()),ib=buf(BATCH*sizeof(Proposal)),sb=buf(BATCH*sizeof(float));
 struct Move{uint row;int next,old;};
 double loss=initial,gpu=0,maxError=0,wall=0;uint64_t evaluations=0,cpuChecks=0;uint steps=0;bool converged=false;auto start=Clock::now();
 std::ofstream trace(root+"/coordinate-trace.jsonl");need(bool(trace),"trace open");
 for(uint round=0;round<224;round++){@autoreleasepool{
  std::vector<Move> moves;auto* proposals=(Proposal*)ib.contents;
  for(uint row=0;row<R;row++)for(int j=-1;j<int(C);j++){
   int next=j<0?-1:int(row*C)+j,old=selected[row];if(next==old)continue;
   proposals[moves.size()]={next<0?ZERO:uint(next),old<0?ZERO:uint(old)+R*C,ZERO,0};
   moves.push_back({row,next,old});
  }
  const uint n=uint(moves.size());need(n==R*C,"one current option excluded per row");
  auto* cur32=(FZ*)bb.contents;for(uint i=0;i<N;i++)cur32[i]=FZ(current[i]);
  Params par{N,n,0,0,{},{},{}};for(uint j=0;j<6;j++)par.core[j]=float(ref.core[j]);for(uint e=0;e<2;e++){par.bg[e]=float(ref.bg[e]);par.wrong[e]=float(ref.wrong[e]);}id<MTLCommandBuffer> cb=[q commandBuffer];id<MTLComputeCommandEncoder> enc=[cb computeCommandEncoder];[enc setComputePipelineState:ps];[enc setBuffer:bb offset:0 atIndex:0];[enc setBuffer:fb offset:0 atIndex:1];[enc setBuffer:pb offset:0 atIndex:2];[enc setBuffer:ib offset:0 atIndex:3];[enc setBuffer:sb offset:0 atIndex:4];[enc setBytes:&par length:sizeof(par) atIndex:5];[enc dispatchThreadgroups:MTLSizeMake(n,1,1) threadsPerThreadgroup:MTLSizeMake(128,1,1)];[enc endEncoding];[cb commit];[cb waitUntilCompleted];if(cb.status!=MTLCommandBufferStatusCompleted)throw std::runtime_error(cb.error.localizedDescription.UTF8String);gpu+=1000*(cb.GPUEndTime-cb.GPUStartTime);
  const auto* scores=(const float*)sb.contents;std::vector<uint> ix(n);std::iota(ix.begin(),ix.end(),0);for(uint i=0;i<n;i++)need(std::isfinite(scores[i]),"nonfinite GPU score");std::sort(ix.begin(),ix.end(),[&](uint a,uint b){return scores[a]<scores[b]||(scores[a]==scores[b]&&a<b);});
  double best=loss;int bestMove=-1;auto verify=[&](uint i){auto m=moves[i];double v=evaluate(current,m.next,m.old);cpuChecks++;maxError=std::max(maxError,std::abs(v-scores[i]));if(v<best-1e-10){best=v;bestMove=int(i);}};
  // Exact top16 and deterministic additional sample; at a plateau exhaustively
  // certify every legal single-row change, including deletion/replacement.
  for(uint j=0;j<16;j++)verify(ix[j]);verify(ix[(round*73u+19u)%n]);if(bestMove<0)for(uint j=16;j<n;j++)verify(ix[j]);
  evaluations+=n;need(maxError<.001,"GPU score tolerance");
  if(bestMove<0){converged=true;break;}
  auto m=moves[bestMove];for(uint i=0;i<N;i++){if(m.next>=0)current[i]+=fields[size_t(m.next)*N+i];if(m.old>=0)current[i]-=fields[size_t(m.old)*N+i];}selected[m.row]=m.next;
  double checked=evaluate(current,-1,-1);need(checked<loss-1e-10&&std::abs(checked-best)<1e-9,"nonmonotone coordinate step");loss=checked;steps++;
  trace<<std::setprecision(17)<<"{\"step\":"<<steps<<",\"row\":"<<m.row<<",\"old\":"<<m.old<<",\"next\":"<<m.next<<",\"loss\":"<<loss<<"}\n";
  if(steps%8==0)std::cout<<"COORD_PROGRESS "<<steps<<" loss="<<std::setprecision(17)<<loss<<std::endl;
 }}
 trace.close();need(bool(trace),"trace write");
 std::vector<Z> rebuilt=base;std::vector<uint> ids;for(int j:selected)if(j>=0){ids.push_back(uint(j));for(uint i=0;i<N;i++)rebuilt[i]+=fields[size_t(j)*N+i];}
 std::vector<double> pred;double final=evaluate(rebuilt,-1,-1,&pred);need(!ids.empty()&&final<initial-1e-8&&std::abs(final-loss)<1e-9,"final reconstruction");
 std::ofstream f(root+"/predicted-normalized.bin",std::ios::binary);f.write((const char*)pred.data(),pred.size()*8);f.close();need(bool(f),"predicted");
 wall=std::chrono::duration<double,std::milli>(Clock::now()-start).count();
 std::ostringstream s;s<<std::setprecision(17)<<"{\"method\":\"focus-relative coordinate descent\",\"rows\":"<<R<<",\"localOptions\":"<<R*C<<",\"evaluatedMoves\":"<<evaluations<<",\"acceptedSteps\":"<<steps<<",\"selectedRows\":"<<ids.size()<<",\"coordinateConverged\":"<<(converged?"true":"false")<<",\"densePixels\":"<<N<<",\"initialLoss\":"<<initial<<",\"bestExactLoss\":"<<final<<",\"bestIds\":[";
 for(size_t i=0;i<ids.size();i++){if(i)s<<",";s<<ids[i];}s<<"],\"cpuChecks\":"<<cpuChecks<<",\"maxScoreError\":"<<maxError<<",\"gpuMs\":"<<gpu<<",\"wallMs\":"<<wall<<",\"fieldCacheBytes\":"<<fb.length<<",\"metalAllocated\":"<<d.currentAllocatedSize<<",\"physFootprint\":"<<footprint()<<"}";
 std::ofstream out(root+"/gpu-result.json");out<<s.str()<<"\n";out.close();need(bool(out),"result");std::cout<<"COORD_RESULT "<<s.str()<<std::endl;return 0;
 }catch(const std::exception&e){std::cerr<<e.what()<<"\n";return 1;}}}
