#include <metal_stdlib>
using namespace metal;
// encoder.hpp is prepended by the native harness.
kernel void encodeFrames(device const Input *inputs [[buffer(0)]],device const Word *table [[buffer(1)]],device Output *outputs [[buffer(2)]],constant uint &count [[buffer(3)]],uint i [[thread_position_in_grid]]){
 if(i<count)outputs[i]=encodeNative(inputs[i],table);
}
