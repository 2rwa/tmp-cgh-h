#include <metal_stdlib>
using namespace metal;
struct Params {uint G,N,tiles;};
inline float2 cm(float2 a,float2 b){return float2(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x);}
kernel void tileX(device const float2* grid [[buffer(0)]],device const float2* phase [[buffer(1)]],device float2* tmp [[buffer(2)]],constant Params& p [[buffer(3)]],uint3 v [[thread_position_in_grid]]){
 if(v.x>=p.N||v.y>=p.G||v.z>=p.tiles)return;float2 a(0);
 for(uint i=0;i<p.G;i++)a+=cm(grid[(v.z*p.G+v.y)*p.G+i],phase[v.x*p.G+i]);
 tmp[(v.z*p.G+v.y)*p.N+v.x]=a;
}
kernel void tileY(device const float2* tmp [[buffer(0)]],device const float2* phase [[buffer(1)]],device float2* out [[buffer(2)]],constant Params& p [[buffer(3)]],uint3 v [[thread_position_in_grid]]){
 if(v.x>=p.N||v.y>=p.N||v.z>=p.tiles)return;float2 a(0);
 for(uint i=0;i<p.G;i++)a+=cm(tmp[(v.z*p.G+i)*p.N+v.x],phase[v.y*p.G+i]);
 out[(v.z*p.N+v.y)*p.N+v.x]=a;
}
