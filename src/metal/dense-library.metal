#include <metal_stdlib>
using namespace metal;
struct Pixel{float target;int roi;int wrong;uint pad;};
struct Proposal{uint a,b,c,pad;};
struct Params{uint pixels,count;float invNorm,invSum;};
struct Stats{float im,bg,xt;float p[6];};
kernel void denseScore(device const float2* base [[buffer(0)]],device const float2* fields [[buffer(1)]],device const Pixel* pix [[buffer(2)]],device const Proposal* proposals [[buffer(3)]],device float* scores [[buffer(4)]],constant Params &par [[buffer(5)]],uint group [[threadgroup_position_in_grid]],uint lane [[thread_index_in_threadgroup]]){
 if(group>=par.count)return;
 Proposal p=proposals[group];Stats s={};threadgroup Stats tmp[128];
 for(uint i=lane;i<par.pixels;i+=128u){
  float2 z=base[i]+fields[p.a*par.pixels+i]+fields[p.b*par.pixels+i]+fields[p.c*par.pixels+i];
  float I=dot(z,z),d=I-pix[i].target;s.im+=d*d;
  int r=pix[i].roi;if(r<0)s.bg+=I;else s.p[r]+=I;
  if(pix[i].wrong)s.xt+=I;
 }
 tmp[lane]=s;threadgroup_barrier(mem_flags::mem_threadgroup);
 for(uint n=64;n>0;n>>=1){if(lane<n){tmp[lane].im+=tmp[lane+n].im;tmp[lane].bg+=tmp[lane+n].bg;tmp[lane].xt+=tmp[lane+n].xt;for(uint j=0;j<6;j++)tmp[lane].p[j]+=tmp[lane+n].p[j];}threadgroup_barrier(mem_flags::mem_threadgroup);}
 if(lane==0){Stats t=tmp[0];float E0=t.p[0]+t.p[1]+t.p[2],E1=t.p[3]+t.p[4]+t.p[5],mean=(E0+E1)/6.0f,b=(E0-E1)*par.invSum,bal=b*b;
 for(uint j=0;j<6;j++){float d=(t.p[j]-mean)*par.invSum;bal+=d*d;}
 float eff=max(0.0f,1.0f-(E0+E1)*par.invSum);
 scores[group]=t.im*par.invNorm+.1f*(t.bg+t.xt)*par.invSum+.05f*(bal+eff*eff);}
}
