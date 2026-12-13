#import <Foundation/Foundation.h>
#import <Metal/Metal.h>
#include "fixture.hpp"
#include <sstream>
#include <algorithm>
static std::string readText(std::string p){std::ifstream f(p);if(!f)throw std::runtime_error("open "+p);std::ostringstream s;s<<f.rdbuf();return s.str();}
static void require(bool b,const char* msg){if(!b)throw std::runtime_error(msg);}
int main(int argc,char**argv){@autoreleasepool{try{
 if(argc!=3)throw std::runtime_error("usage: metal-check fixture src/metal");Fixture f(argv[1]);std::string dir=argv[2];
 id<MTLDevice> d=MTLCreateSystemDefaultDevice();require(d!=nil,"no Metal device");require(d.hasUnifiedMemory,"not unified memory");
 std::cout<<"DEVICE "<<d.name.UTF8String<<" recommendedWorkingSet="<<d.recommendedMaxWorkingSetSize<<" maxBufferLength="<<d.maxBufferLength<<"\n";
 require([d.name containsString:@"Apple"],"not Apple GPU");
 std::string code="#include <metal_stdlib>\nusing namespace metal;\n"+readText(dir+"/encoder.hpp")+"\n"+readText(dir+"/encoder.metal");
 NSError* error=nil;MTLCompileOptions* options=[MTLCompileOptions new];options.fastMathEnabled=NO;
 id<MTLLibrary> lib=[d newLibraryWithSource:[NSString stringWithUTF8String:code.c_str()] options:options error:&error];if(!lib)throw std::runtime_error(error.localizedDescription.UTF8String);
 id<MTLFunction> fun=[lib newFunctionWithName:@"encodeFrames"];require(fun!=nil,"kernel missing");
 id<MTLComputePipelineState> ps=[d newComputePipelineStateWithFunction:fun error:&error];if(!ps)throw std::runtime_error(error.localizedDescription.UTF8String);
 id<MTLBuffer> inputs=[d newBufferWithBytes:f.in.data() length:f.in.size()*sizeof(Input) options:MTLResourceStorageModeShared],table=[d newBufferWithBytes:f.table.data() length:f.table.size()*sizeof(Word) options:MTLResourceStorageModeShared],out=[d newBufferWithLength:f.expected.size()*sizeof(Output) options:MTLResourceStorageModeShared];require(inputs&&table&&out,"buffer allocation failed");
 id<MTLCommandQueue> q=[d newCommandQueue];require(q!=nil,"no command queue");uint count=uint(f.in.size());
 for(int pass=0;pass<2;pass++){id<MTLCommandBuffer> cb=[q commandBuffer];id<MTLComputeCommandEncoder> enc=[cb computeCommandEncoder];require(enc!=nil,"no encoder");[enc setComputePipelineState:ps];[enc setBuffer:inputs offset:0 atIndex:0];[enc setBuffer:table offset:0 atIndex:1];[enc setBuffer:out offset:0 atIndex:2];[enc setBytes:&count length:sizeof(count) atIndex:3];
 NSUInteger tg=std::min<NSUInteger>(128,ps.maxTotalThreadsPerThreadgroup);[enc dispatchThreads:MTLSizeMake(count,1,1) threadsPerThreadgroup:MTLSizeMake(tg,1,1)];[enc endEncoding];auto t=std::chrono::steady_clock::now();[cb commit];[cb waitUntilCompleted];if(cb.status!=MTLCommandBufferStatusCompleted)throw std::runtime_error(cb.error.localizedDescription.UTF8String);
 double ms=std::chrono::duration<double,std::milli>(std::chrono::steady_clock::now()-t).count();compare(f,(const Output*)out.contents);
 std::cout<<"NATIVE_METAL_PASS cases="<<count<<" pass="<<pass<<" gpu_ms="<<(cb.GPUEndTime-cb.GPUStartTime)*1000<<" wall_ms="<<ms<<" allocated="<<d.currentAllocatedSize<<" tg="<<tg<<"\n";}
 return 0;}catch(const std::exception&e){std::cerr<<e.what()<<"\n";return 1;}}}
