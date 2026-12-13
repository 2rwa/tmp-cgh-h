// After encoder.hpp / encoder.metal. Shared native frame outputs -> optical fields.
struct FieldParams {uint rows,candidates,samples,proposals;};
static inline float2 fieldFor(device const Output &w,device const float2 *kernel,uint row,uint sample,uint K){
 float2 a(0.0f);
 for(uint word=0;word<47;word++){uint b=w.mask[word];while(b){uint i=word*32+ctz(b);if(i<1488)a+=kernel[(row*1488+i)*K+sample];b&=b-1u;}}
 return a;
}
kernel void accumulateFields(device const Output* waves [[buffer(0)]],device const float2* coeff [[buffer(1)]],device float2* fields [[buffer(2)]],constant FieldParams& p [[buffer(3)]],uint2 i [[thread_position_in_grid]]){
 if(i.x>=p.rows*p.candidates||i.y>=p.samples)return;
 fields[i.x*p.samples+i.y]=fieldFor(waves[i.x],coeff,i.x/p.candidates,i.y,p.samples);
}
kernel void scoreCached(device const float2* fields [[buffer(0)]],device const float2* target [[buffer(1)]],device const uint* ids [[buffer(2)]],device float* scores [[buffer(3)]],constant FieldParams& p [[buffer(4)]],uint i [[thread_position_in_grid]]){
 if(i>=p.proposals)return;float loss=0;
 for(uint k=0;k<p.samples;k++){float2 a=-target[k];for(uint row=0;row<p.rows;row++)a+=fields[(row*p.candidates+ids[i*p.rows+row])*p.samples+k];loss+=dot(a,a);}
 scores[i]=loss;
}
kernel void scoreDirectParts(device const Output* waves [[buffer(0)]],device const float2* coeff [[buffer(1)]],device const float2* target [[buffer(2)]],device const uint* ids [[buffer(3)]],device float* parts [[buffer(4)]],constant FieldParams& p [[buffer(5)]],uint2 i [[thread_position_in_grid]]){
 if(i.x>=p.proposals||i.y>=p.samples)return;float2 a=-target[i.y];for(uint row=0;row<p.rows;row++)a+=fieldFor(waves[row*p.candidates+ids[i.x*p.rows+row]],coeff,row,i.y,p.samples);parts[i.x*p.samples+i.y]=dot(a,a);
}
kernel void sumParts(device const float* parts [[buffer(0)]],device float* scores [[buffer(1)]],constant FieldParams& p [[buffer(2)]],uint i [[thread_position_in_grid]]){if(i>=p.proposals)return;float a=0;for(uint k=0;k<p.samples;k++)a+=parts[i*p.samples+k];scores[i]=a;}
