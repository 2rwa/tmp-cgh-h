// SPDX-License-Identifier: GPL-3.0-only
#import <Foundation/Foundation.h>
#import <Metal/Metal.h>
#include "fixture.hpp"
#include "mt4.hpp"
#include <complex>
#include <thread>
#include <atomic>
#include <array>
#include <iomanip>
#include <filesystem>
#include <sstream>
#include <numeric>
#include <mach/mach.h>
using Z=std::complex<double>;using FZ=std::complex<float>;using Clock=std::chrono::steady_clock;
static_assert(sizeof(Z)==16&&sizeof(FZ)==8);
struct Interval{uint64_t first,last;};
struct DeltaCell{uint64_t channel;int32_t sign;uint32_t reserved;};
static_assert(sizeof(DeltaCell)==16);
struct GeoCheck{uint64_t index;double x,y;};
struct Params{uint G,N,tiles;};
struct Eye{double ex,rr,nx,nz;};
struct Tile{double x,y,rc,gx,gy;};
constexpr double pi=MT4::pi,lambda=.000650,k=2*pi/lambda,D=300,alpha=.42261826174069944;
constexpr int N=192,M=96;
static double seconds(Clock::time_point t){return std::chrono::duration<double>(Clock::now()-t).count();}
static void require(bool b,const char* s){if(!b)throw std::runtime_error(s);}
static double norm3(double a,double b,double c){return std::sqrt(a*a+b*b+c*c);}
static Z cis(double x){return {std::cos(x),std::sin(x)};}
static double pupil(int i){return (i+.5-N/2.0)*3/N;}
static double retina(int i){return (i+.5-M/2.0)*2.4/M;}
static Eye eye(int e){double ex=e?32.5:-32.5,rr=std::hypot(ex,305.0);return {ex,rr,ex/rr,305/rr};}
static std::array<double,4> query(Eye e,int ix,int iy){double u=pupil(ix),v=pupil(iy);return {e.ex+e.nz*u,v,D-e.nx*u,norm3(e.rr,u,v)};}
static Z rs(double x,double y,const std::array<double,4>& q,double area){double r=norm3(x-q[0],y-q[1],q[2]),a=area*q[2]/(lambda*r*r),ph=k*(alpha*y+r-q[3]);return a*cis(ph)*Z(1/(k*r),-1);}
static std::array<double,4> lag(double t){return {-t*(t-1)*(t-2)/6,(t+1)*(t-1)*(t-2)/2,-(t+1)*t*(t-2)/2,(t+1)*t*(t-1)/6};}
template<class T>static void save(const std::string& p,const std::vector<T>& v){std::ofstream f(p,std::ios::binary);f.write(reinterpret_cast<const char*>(v.data()),v.size()*sizeof(T));if(!f)throw std::runtime_error("write "+p);}
static uint64_t footprint(){task_vm_info_data_t a{};mach_msg_type_number_t n=TASK_VM_INFO_COUNT;if(task_info(mach_task_self(),TASK_VM_INFO,reinterpret_cast<task_info_t>(&a),&n)==KERN_SUCCESS)return a.phys_footprint;return 0;}
static std::string readText(const std::string& p){std::ifstream f(p);if(!f)throw std::runtime_error("open "+p);std::ostringstream s;s<<f.rdbuf();return s.str();}
int main(int argc,char**argv){@autoreleasepool{try{
 require(argc==6||argc==8,"usage: aperture-render baseline geometry-check.bin out tiles-per-axis shader [delta.bin base-pupil64.bin]");bool deltaMode=argc==8;
 std::string root=argv[1],out=argv[3];int nt=std::stoi(argv[4]);require(nt==20||nt==40,"tile size");std::filesystem::create_directories(out);
 auto start=Clock::now();MT4 geo;auto checks=load<GeoCheck>(argv[2]);double geoerr=0;require(!checks.empty(),"empty geometry checks");
 for(auto c:checks){require(std::isfinite(c.x)&&std::isfinite(c.y),"nonfinite geometry reference");int j=-1;auto p=geo.point(c.index,j);geoerr=std::max(geoerr,std::hypot(p[0]-c.x,p[1]-c.y));}require(geoerr<1e-8,"geometry oracle mismatch");
 auto intervals=load<Interval>(root+"/fixture/intervals.bin");auto wave=load<uint8_t>(root+"/aperture-wave.bin");
 std::vector<uint64_t> offsets(intervals.size()+1);for(size_t i=0;i<intervals.size();i++){require(intervals[i].last>=intervals[i].first&&(!i||intervals[i-1].last<intervals[i].first),"interval order");offsets[i+1]=offsets[i]+intervals[i].last-intervals[i].first+1;}
 require(wave.size()==(offsets.back()+7)/8,"wave size");std::vector<DeltaCell> delta;if(deltaMode){delta=load<DeltaCell>(argv[6]);for(size_t i=0;i<delta.size();i++){auto c=delta[i];require(c.channel<MT4::total&&(c.sign==1||c.sign==-1)&&(!i||delta[i-1].channel<c.channel),"delta ordering/sign");auto it=std::upper_bound(intervals.begin(),intervals.end(),c.channel,[](uint64_t x,const Interval& r){return x<r.first;});require(it!=intervals.begin(),"delta outside aperture");size_t j=size_t(it-intervals.begin()-1);require(c.channel<=intervals[j].last,"delta outside aperture");uint64_t k=offsets[j]+c.channel-intervals[j].first;require(int((wave[k>>3]>>(k&7))&1)+c.sign>=0&&int((wave[k>>3]>>(k&7))&1)+c.sign<=1,"delta baseline bit");}}const double area=geo.pitch40()*MT4::T,side=5.0/nt,step=.2;const int half=int(std::ceil(k*std::sqrt(2.0)*side/(2*D*step)))+3,G=2*half+1,tiles=nt*nt;const size_t GG=size_t(G)*G,grids=2ull*tiles*GG;
 std::array<std::vector<Tile>,2> tile;for(int e=0;e<2;e++){Eye a=eye(e);for(int y=0;y<nt;y++)for(int x=0;x<nt;x++){double cx=-2.5+(x+.5)*side,cy=-2.5+(y+.5)*side,rc=norm3(a.ex-cx,cy,D);tile[e].push_back({cx,cy,rc,((a.ex-cx)*a.nz-D*a.nx)/rc,-cy/rc});}}
 constexpr int K=3;const std::array<std::array<int,2>,K> sample={{{96,96},{159,96},{51,147}}};
 std::array<std::array<std::array<double,4>,K>,2> queries;for(int e=0;e<2;e++)for(int j=0;j<K;j++)queries[e][j]=query(eye(e),sample[j][0],sample[j][1]);
 const uint workers=std::max(1u,std::min(8u,std::thread::hardware_concurrency()));
 struct Work{std::vector<Z> grid;std::array<Z,2*K> direct{};uint64_t ones=0;double maxBoundary=0;};
 std::vector<Work> work(workers);for(auto &w:work)w.grid.resize(grids);
 std::atomic<bool> bad{false};std::vector<std::thread> pool;
 for(uint worker=0;worker<workers;worker++)pool.emplace_back([&,worker]{
  auto &w=work[worker];int cursor=-1;auto deposit=[&](uint64_t c,int sign){
    w.ones++;auto p=geo.point(c,cursor);double x=p[0],y=p[1],bd=std::max(std::abs(x),std::abs(y))-2.5;w.maxBoundary=std::max(w.maxBoundary,bd);if(bd>1e-8){bad=true;return;}
    int tx=std::clamp(int((x+2.5)/side),0,nt-1),ty=std::clamp(int((y+2.5)/side),0,nt-1),t=ty*nt+tx;
    for(int e=0;e<2;e++){Eye a=eye(e);const auto &g=tile[e][t];double ro=norm3(a.ex-x,y,D),ph=k*(alpha*y+ro-a.rr),amp=area*D/(lambda*ro*ro);Z z=double(sign)*amp*cis(ph)*Z(1/(k*ro),-1);
     double fx=k*(((a.ex-x)*a.nz-D*a.nx)/ro-g.gx),fy=k*(-y/ro-g.gy);
     double u=fx/step+half,v=fy/step+half;int ix=int(std::floor(u)),iy=int(std::floor(v));if(ix<1||iy<1||ix+2>=G||iy+2>=G){bad=true;return;}auto wx=lag(u-ix),wy=lag(v-iy);
     Z* dst=w.grid.data()+(e*tiles+t)*GG;for(int j=0;j<4;j++)for(int i=0;i<4;i++)dst[(iy+j-1)*G+ix+i-1]+=z*(wx[i]*wy[j]);
     for(int j=0;j<K;j++)w.direct[e*K+j]+=double(sign)*rs(x,y,queries[e][j],area);
    }

  };if(deltaMode){for(size_t i=worker;i<delta.size();i+=workers){deposit(delta[i].channel,delta[i].sign);if(bad)return;}}
  else for(size_t s=worker;s<intervals.size();s+=workers){cursor=-1;uint64_t at=offsets[s];for(uint64_t c=intervals[s].first;c<=intervals[s].last;c++,at++){if((wave[at>>3]>>(at&7))&1)deposit(c,1);if(bad)return;}}
 });for(auto &t:pool)t.join();require(!bad,"gridding bounds");
 uint64_t ones=0;std::array<Z,2*K> direct{};double boundary=0;for(auto &w:work){ones+=w.ones;boundary=std::max(boundary,w.maxBoundary);for(int i=0;i<2*K;i++)direct[i]+=w.direct[i];}
 require(ones>0,"no marks");for(uint j=1;j<workers;j++)for(size_t i=0;i<grids;i++)work[0].grid[i]+=work[j].grid[i];
 for(uint j=1;j<workers;j++)std::vector<Z>().swap(work[j].grid);
 double gridSeconds=seconds(start);std::cout<<"APERTURE_GRID tiles="<<tiles<<" G="<<G<<" cells="<<offsets.back()<<" ones="<<ones<<" seconds="<<gridSeconds<<" footprint="<<footprint()<<std::endl;
 id<MTLDevice> d=MTLCreateSystemDefaultDevice();require(d&&d.hasUnifiedMemory&&[d.name containsString:@"Apple"],"Apple GPU");
 NSError* err=nil;MTLCompileOptions* opt=[MTLCompileOptions new];opt.fastMathEnabled=NO;auto code=readText(argv[5]);id<MTLLibrary> lib=[d newLibraryWithSource:[NSString stringWithUTF8String:code.c_str()] options:opt error:&err];if(!lib)throw std::runtime_error(err.localizedDescription.UTF8String);
 auto pipeline=[&](NSString* name){NSError* e=nil;id<MTLFunction> f=[lib newFunctionWithName:name];require(f!=nil,"function");id<MTLComputePipelineState> p=[d newComputePipelineStateWithFunction:f error:&e];if(!p)throw std::runtime_error(e.localizedDescription.UTF8String);return p;};
 auto px=pipeline(@"tileX"),py=pipeline(@"tileY");id<MTLCommandQueue> queue=[d newCommandQueue];require(queue!=nil,"queue");
 constexpr uint batch=16;auto buf=[&](size_t n){id<MTLBuffer> a=[d newBufferWithLength:n options:MTLResourceStorageModeShared];require(a!=nil,"buffer");return a;};
 auto gb=buf(batch*GG*sizeof(FZ)),fb=buf(N*G*sizeof(FZ)),tmp=buf(batch*G*N*sizeof(FZ)),ob=buf(batch*N*N*sizeof(FZ));
 auto* phase=(FZ*)fb.contents;for(int x=0;x<N;x++)for(int j=0;j<G;j++)phase[x*G+j]=FZ(cis((j-half)*step*pupil(x)));
 auto pass=[&](id<MTLCommandBuffer> cb,id<MTLComputePipelineState> p,NSArray<id<MTLBuffer>>* b,Params par,uint y){id<MTLComputeCommandEncoder> en=[cb computeCommandEncoder];[en setComputePipelineState:p];for(NSUInteger i=0;i<b.count;i++)[en setBuffer:b[i] offset:0 atIndex:i];[en setBytes:&par length:sizeof(par) atIndex:b.count];[en dispatchThreads:MTLSizeMake(N,y,par.tiles) threadsPerThreadgroup:MTLSizeMake(32,4,1)];[en endEncoding];};
 std::vector<Z> pupilField(2*N*N);double gpuMs=0;uint64_t alloc=d.currentAllocatedSize;auto evalStart=Clock::now();
 for(int e=0;e<2;e++){Eye a=eye(e);for(int t=0;t<tiles;t+=batch){@autoreleasepool{
  uint n=std::min<uint>(batch,tiles-t);if(deltaMode){bool nonzero=false;for(size_t j=0;j<n*GG;j++)if(work[0].grid[(e*tiles+t)*GG+j]!=Z(0)){nonzero=true;break;}if(!nonzero)continue;}auto* dst=(FZ*)gb.contents;for(size_t j=0;j<n*GG;j++)dst[j]=FZ(work[0].grid[(e*tiles+t)*GG+j]);
  Params p{uint(G),N,n};id<MTLCommandBuffer> cb=[queue commandBuffer];pass(cb,px,@[gb,fb,tmp],p,G);pass(cb,py,@[tmp,fb,ob],p,N);[cb commit];[cb waitUntilCompleted];if(cb.status!=MTLCommandBufferStatusCompleted)throw std::runtime_error(cb.error.localizedDescription.UTF8String);gpuMs+=1000*(cb.GPUEndTime-cb.GPUStartTime);
  const auto* src=(const FZ*)ob.contents;
  for(uint j=0;j<n;j++){const auto &g=tile[e][t+j];for(int y=0;y<N;y++)for(int x=0;x<N;x++){double u=pupil(x),v=pupil(y);if(u*u+v*v>2.25)continue;auto q=query(a,x,y);double ro=norm3(q[0]-g.x,q[1]-g.y,q[2]),ph=k*(ro-g.rc-q[3]+a.rr),amp=q[2]/D*(g.rc/ro)*(g.rc/ro);pupilField[e*N*N+y*N+x]+=Z(src[(j*N+y)*N+x])*amp*cis(ph);}}
 }}}
 const double evalSeconds=seconds(evalStart);
 std::vector<Z> deltaField;if(deltaMode){deltaField=pupilField;auto bg=load<Z>(argv[7]);require(bg.size()==pupilField.size(),"baseline pupil dimensions");for(size_t i=0;i<bg.size();i++)pupilField[i]+=bg[i];}
 // Separate Float64 eye Fourier transforms, same convention as ST01B.
 std::vector<double> images(2*M*M);std::vector<Z> retinaComplex(2*M*M);std::array<double,2> pupilEnergy{},roi{},peak{},backgroundPeak{};double maxRelative=0,error2=0,ref2=0;
 const double targets[2][3][2]={{{-.4073223434368157,-.35235954138508524},{0,.4299995774562795},{.4019023536433213,-.248336362892187}},{{-.8336478816415621,-.3522066646930214},{0,.4299995774562795},{.8232601132495895,-.24844139409783783}}};
 std::array<std::array<double,3>,2> spotPeak{};
 for(int e=0;e<2;e++){Eye a=eye(e);std::vector<Z> mat(M*N),temp(N*M);for(int x=0;x<M;x++)for(int i=0;i<N;i++)mat[x*N+i]=cis(k*retina(x)*pupil(i)/a.rr);
  for(int y=0;y<N;y++)for(int x=0;x<M;x++)for(int i=0;i<N;i++)temp[y*M+x]+=pupilField[e*N*N+y*N+i]*mat[x*N+i];
  double inside=0,total=0;for(int y=0;y<M;y++)for(int x=0;x<M;x++){Z z=0;for(int i=0;i<N;i++)z+=temp[i*M+x]*mat[y*N+i];retinaComplex[e*M*M+y*M+x]=z*std::pow(3.0/N,2);double I=std::norm(z)*std::pow(3.0/N,4);images[e*M*M+y*M+x]=I;total+=I;peak[e]=std::max(peak[e],I);bool yes=false;for(int j=0;j<3;j++)if(std::hypot(retina(x)-targets[e][j][0],retina(y)-targets[e][j][1])<=.15){yes=true;spotPeak[e][j]=std::max(spotPeak[e][j],I);}if(yes)inside+=I;else backgroundPeak[e]=std::max(backgroundPeak[e],I);}
  roi[e]=inside/total;for(int i=0;i<N*N;i++)pupilEnergy[e]+=std::norm(pupilField[e*N*N+i])*std::pow(3.0/N,2);
  for(int j=0;j<K;j++){Z v=(deltaMode?deltaField:pupilField)[e*N*N+sample[j][1]*N+sample[j][0]],r=direct[e*K+j];double err=std::abs(v-r);error2+=err*err;ref2+=std::norm(r);maxRelative=std::max(maxRelative,err/std::max(1e-30,std::abs(r)));}
 }
 require(std::isfinite(maxRelative)&&ref2>0,"optical reference");save(out+"/pupil64.bin",pupilField);save(out+"/retina64.bin",images);save(out+"/retina-complex64.bin",retinaComplex);
 std::ostringstream o;o<<std::setprecision(16)<<"{\"deltaMode\":"<<(deltaMode?"true":"false")<<",\"tilesPerAxis\":"<<nt<<",\"grid\":"<<G<<",\"pupilSamples\":"<<N<<",\"retinaSamples\":"<<M<<",\"cells\":"<<offsets.back()<<",\"ones\":"<<ones<<",\"geometryChecks\":"<<checks.size()<<",\"geometryMaxErrorMm\":"<<geoerr<<",\"boundaryMaxMm\":"<<boundary<<",\"directRelativeL2\":"<<std::sqrt(error2/ref2)<<",\"directMaxRelative\":"<<maxRelative<<",\"gridSeconds\":"<<gridSeconds<<",\"evalSeconds\":"<<evalSeconds<<",\"gpuMs\":"<<gpuMs<<",\"metalAllocatedBytes\":"<<alloc<<",\"physFootprint\":"<<footprint()<<",\"totalSeconds\":"<<seconds(start)<<",\"eyes\":[";
 for(int e=0;e<2;e++){if(e)o<<",";o<<"{\"roiFraction\":"<<roi[e]<<",\"pupilEnergy\":"<<pupilEnergy[e]<<",\"peak\":"<<peak[e]<<",\"backgroundPeak\":"<<backgroundPeak[e]<<",\"spotPeak\":["<<spotPeak[e][0]<<","<<spotPeak[e][1]<<","<<spotPeak[e][2]<<"]}";}
 o<<"],\"direct\":[";for(int e=0;e<2;e++)for(int j=0;j<K;j++){if(e||j)o<<",";Z v=(deltaMode?deltaField:pupilField)[e*N*N+sample[j][1]*N+sample[j][0]],r=direct[e*K+j];o<<"{\"eye\":"<<e<<",\"ix\":"<<sample[j][0]<<",\"iy\":"<<sample[j][1]<<",\"direct\":["<<r.real()<<","<<r.imag()<<"],\"approx\":["<<v.real()<<","<<v.imag()<<"]}";}o<<"]}";
 std::ofstream f(out+"/metrics.json");f<<o.str()<<"\n";f.close();std::cout<<"APERTURE_RESULT "<<o.str()<<std::endl;return 0;
 }catch(const std::exception&e){std::cerr<<e.what()<<"\n";return 1;}}}
