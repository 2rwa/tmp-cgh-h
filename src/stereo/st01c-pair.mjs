// SPDX-License-Identifier: GPL-3.0-only
// MT4 two-frame GPU joint-score prototype. Existing oracle from tmp-cgh pinned commit.
import {mt4Geometry} from './mt4-geometry.mjs';
import {encodeFrame,initial,patternBytes} from './oracle/efmplus-frame.mjs';
function pairFixture(m,mt4Geometry,encodeFrame,initial,patternBytes){
 const g=mt4Geometry(),R=40,theta0=g.at(g.arcAtRadius(R))[1],lam=m.lambda_nm/1e6,k=2*Math.PI/lam,alpha=Math.sin(m.incidence_deg*Math.PI/180),[cx,cy]=m.packet_centers_mm[0],tgtTheta=theta0+Math.atan2(cy,R+cx),tgtR=Math.hypot(R+cx,cy),turn=Math.round((g.at(g.arcAtRadius(tgtR))[1]-tgtTheta)/(2*Math.PI)),N=1488,C=256;
 const pupils=[];for(const ex of [-m.ipd_mm/2,m.ipd_mm/2]){let rr=Math.hypot(ex,m.distance_mm+m.focus_mm);for(const [u,v] of [[0,0],[1,0],[-.7,.8],[0,-1.43],[-1,-1],[1.43,0]])pupils.push({q:[ex+(m.distance_mm+m.focus_mm)/rr*u,v,m.distance_mm-ex/rr*u],ref:Math.hypot(rr,u,v)})}
 const K=pupils.length,fields=new Float64Array(2*C*K*2),target=new Float64Array(K*2),perTrack=new Float64Array(2*K*2),frames=[];
 for(let row=0;row<2;row++){
  const a=tgtTheta+(turn+row)*2*Math.PI,center=Math.round(g.arcAtAngle(a)/g.T-.5),frameIndex=Math.floor(center/N),start=frameIndex*N,p=initial({state:row?3:1,dsv:row?25:0,level:row?-1:1,frameIndex});
  const kernel=new Float64Array(N*K*2);
  let selected=0;for(let i=0;i<N;i++){const [x,y]=g.point(start+i,theta0,R);let reH=0,imH=0;for(let j=0;j<m.packet_centers_mm.length;j++){let [px,py]=m.packet_centers_mm[j],pt=m.points[Math.floor(j/2)],w=m.packet_width_mm;if(Math.abs(x-px)>5*w||Math.abs(y-py)>5*w)continue;let amp=Math.exp(-((x-px)**2+(y-py)**2)/w**2),ph=k*(Math.hypot(x-pt.x,y-pt.y,pt.d)-alpha*y);reH+=amp*Math.cos(ph);imH+=amp*Math.sin(ph)}
   const amp=Math.hypot(reH,imH),bit=amp>0&&reH>=amp*Math.cos(Math.asin(Math.min(1,amp)));if(bit)selected++;
   for(let j=0;j<K;j++){const {q,ref}=pupils[j],ro=Math.hypot(x-q[0],y-q[1],q[2]),ph=k*(alpha*y+ro-ref),weight=g.pitch(R)*g.T*q[2]/(lam*ro*ro),re=weight*(Math.sin(ph)+Math.cos(ph)/(k*ro)),im=weight*(-Math.cos(ph)+Math.sin(ph)/(k*ro)),idx=(i*K+j)*2;kernel[idx]=re;kernel[idx+1]=im;if(bit){target[j*2]+=re;target[j*2+1]+=im;perTrack[(row*K+j)*2]+=re;perTrack[(row*K+j)*2+1]+=im}}
  }
  frames.push({row,turn:turn+row,centerChannel:center,frameIndex,start,end:start+N-1,block:Math.floor(start/619008),entrance:p,firstXY:g.point(start,theta0,R),lastXY:g.point(start+N-1,theta0,R),targetOneCells:selected});
  for(let q=0;q<C;q++){const f=encodeFrame(p,patternBytes(q*257));for(let i=0;i<N;i++)if(f.x[i]>0)for(let j=0;j<K*2;j++)fields[(row*C+q)*K*2+j]+=kernel[i*K*2+j]}
 }
 const scale=Math.hypot(...target);if(!(scale>0))throw Error("zero target");
 for(const v of [fields,target,perTrack])for(let i=0;i<v.length;i++)v[i]/=scale;
 function score(a,b){let e=0;for(let j=0;j<K*2;j++){const d=fields[a*K*2+j]+fields[(C+b)*K*2+j]-target[j];e+=d*d}return e}
 const independently=Array.from({length:2},(_,row)=>{let best=Infinity,ix=0;for(let q=0;q<C;q++){let e=0;for(let j=0;j<K*2;j++){let d=fields[(row*C+q)*K*2+j]-perTrack[row*K*2+j];e+=d*d}if(e<best){best=e;ix=q}}return ix});
 let best=Infinity,pair=[0,0],scores=new Float64Array(C*C);for(let a=0;a<C;a++)for(let b=0;b<C;b++){let e=score(a,b);scores[a*C+b]=e;if(e<best){best=e;pair=[a,b]}}
 return {C,K,fields,target,scores,metrics:{model:"two adjacent MT4 frame intervals; 256 repeated-byte candidates per frame, exhaustive coherent pair objective, fixed provisional entrance states; no ECC/continuity",frames,pupilSamples:K,combinations:C*C,independent:{q:independently.map(x=>x.toString(16).padStart(2,"0")),loss:score(...independently)},joint:{q:pair.map(x=>x.toString(16).padStart(2,"0")),loss:best},relativeImprovement:1-best/score(...independently),targetFieldNorm:scale}}
}
export function buildFixture(m){return pairFixture(m,mt4Geometry,encodeFrame,initial,patternBytes)}

export const pairShader = `
struct PairParams { candidateCount:u32, sampleCount:u32, pairCount:u32, padValue:u32 }
@group(0) @binding(0) var<storage,read> candidateFields:array<vec2<f32>>;
@group(0) @binding(1) var<storage,read> targetField:array<vec2<f32>>;
@group(0) @binding(2) var<storage,read_write> candidateLoss:array<f32>;
@group(0) @binding(3) var<uniform> pairParams:PairParams;
@compute @workgroup_size(64)
fn evaluatePairs(@builtin(global_invocation_id) invocationId:vec3<u32>) {
 let pairId=invocationId.x;
 if(pairId>=pairParams.pairCount){return;}
 let leftId=pairId/pairParams.candidateCount;
 let rightId=pairId%pairParams.candidateCount;
 var lossSum=0.0;
 for(var sampleId=0u;sampleId<pairParams.sampleCount;sampleId+=1u){
   let fieldDelta=candidateFields[leftId*pairParams.sampleCount+sampleId]+candidateFields[(pairParams.candidateCount+rightId)*pairParams.sampleCount+sampleId]-targetField[sampleId];
   lossSum+=dot(fieldDelta,fieldDelta);
 }
 candidateLoss[pairId]=lossSum;
}
`;
export async function evaluateGPU(fixture){
 if(!globalThis.navigator?.gpu)throw Error("WebGPU unavailable");
 const adapter=await navigator.gpu.requestAdapter();if(!adapter)throw Error("adapter unavailable");
 const device=await adapter.requestDevice(),count=fixture.C**2,bytes=count*4,buffers=[];
 const make=(size,usage,data)=>{const buf=device.createBuffer({size,usage});buffers.push(buf);if(data)device.queue.writeBuffer(buf,0,data);return buf};
 try{
  if(Math.ceil(count/64)>device.limits.maxComputeWorkgroupsPerDimension)throw Error("dispatch limit");
  const f=Float32Array.from(fixture.fields),t=Float32Array.from(fixture.target);
  if(Math.max(f.byteLength,t.byteLength,bytes)>device.limits.maxStorageBufferBindingSize)throw Error("storage limit");
  device.pushErrorScope("validation");
  const mod=device.createShaderModule({code:pairShader}),info=await mod.getCompilationInfo();
  if(info.messages.some(x=>x.type==="error"))throw Error(info.messages.map(x=>x.message).join("\n"));
  const pipeline=await device.createComputePipelineAsync({layout:"auto",compute:{module:mod,entryPoint:"evaluatePairs"}});
  const fb=make(f.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST,f),tb=make(t.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST,t),ob=make(bytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),pb=make(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST,new Uint32Array([fixture.C,fixture.K,count,0])),rb=make(bytes,GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ);
  const bg=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[fb,tb,ob,pb].map((buffer,binding)=>({binding,resource:{buffer}}))});
  const enc=device.createCommandEncoder(),pass=enc.beginComputePass();pass.setPipeline(pipeline);pass.setBindGroup(0,bg);pass.dispatchWorkgroups(Math.ceil(count/64));pass.end();enc.copyBufferToBuffer(ob,0,rb,0,bytes);device.queue.submit([enc.finish()]);await device.queue.onSubmittedWorkDone();
  const err=await device.popErrorScope();if(err)throw Error(err.message);
  await rb.mapAsync(GPUMapMode.READ);const scores=new Float32Array(rb.getMappedRange()).slice();rb.unmap();
  let maxError=0,best=Infinity,ix=-1;for(let i=0;i<count;i++){if(!Number.isFinite(scores[i]))throw Error("nonfinite score");maxError=Math.max(maxError,Math.abs(scores[i]-fixture.scores[i]));if(scores[i]<best){best=scores[i];ix=i}}
  const cpuAtWinner=fixture.scores[ix],cpuBest=fixture.metrics.joint.loss;
  const maxCPU=fixture.scores.reduce((a,b)=>Math.max(a,b),0),ok=maxError<=1e-5*Math.max(1,maxCPU)&&cpuAtWinner-cpuBest<=1e-5*Math.max(1,cpuBest);
  return {ok,count,maxError,maxCPU,cpuAtWinner,cpuBest,gpuBest:best,pair:[Math.floor(ix/fixture.C),ix%fixture.C],adapterInfo:adapter.info};
 }finally{for(const b of buffers)b.destroy();device.destroy()}
}
