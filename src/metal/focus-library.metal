#include <metal_stdlib>
using namespace metal;
struct Pixel{float target;int roi;int wrong;uint pad;};
struct Proposal{uint a,b,c,pad;};
struct Params{uint pixels,count;float invNorm,invSum;float core[6],bg[2],wrong[2];};
struct Stats{float core[6],bg[2],wrong[2];};
kernel void denseScore(device const float2* base [[buffer(0)]],device const float2* fields [[buffer(1)]],device const Pixel* pix [[buffer(2)]],device const Proposal* proposals [[buffer(3)]],device float* scores [[buffer(4)]],constant Params &par [[buffer(5)]],uint group [[threadgroup_position_in_grid]],uint lane [[thread_index_in_threadgroup]]){
 if(group>=par.count)return;Proposal p=proposals[group];Stats s={};threadgroup Stats tmp[128];
 for(uint i=lane;i<par.pixels;i+=128u){float2 z=base[i]+fields[p.a*par.pixels+i]+fields[p.b*par.pixels+i]+fields[p.c*par.pixels+i];float I=dot(z,z);uint e=i/(par.pixels/2);int r=pix[i].roi;if(r>=0)s.core[r]+=I*pix[i].target;else s.bg[e]+=I;if(pix[i].wrong)s.wrong[e]+=I;}
 tmp[lane]=s;threadgroup_barrier(mem_flags::mem_threadgroup);
 for(uint n=64;n>0;n>>=1){if(lane<n){for(uint j=0;j<6;j++)tmp[lane].core[j]+=tmp[lane+n].core[j];for(uint e=0;e<2;e++){tmp[lane].bg[e]+=tmp[lane+n].bg[e];tmp[lane].wrong[e]+=tmp[lane+n].wrong[e];}}threadgroup_barrier(mem_flags::mem_threadgroup);}
 if(lane==0){Stats t=tmp[0];float mean=0,worst=-INFINITY;for(uint j=0;j<6;j++){float d=-log((t.core[j]/par.core[j]+.01f)/1.01f);mean+=d/6;worst=max(worst,d);}scores[group]=mean+.5f*worst+.125f*(t.bg[0]/par.bg[0]+t.bg[1]/par.bg[1])+.05f*(t.wrong[0]/par.wrong[0]+t.wrong[1]/par.wrong[1]);}
}
