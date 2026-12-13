// SPDX-License-Identifier: GPL-3.0-only
// Multi-row MT4 optical field and joint proposal evaluation. CPU EFMPlus oracle.
import {mt4Geometry} from './mt4-geometry.mjs';
import {encodeFrame,initial,patternBytes} from './oracle/efmplus-frame.mjs';
function makeFixture(m,mt4Geometry,encodeFrame,initial,patternBytes,rows=4,C=4096){
 const g=mt4Geometry(),R=40,theta0=g.at(g.arcAtRadius(R))[1],lam=m.lambda_nm/1e6,k=2*Math.PI/lam,alpha=Math.sin(m.incidence_deg*Math.PI/180),[cx,cy]=m.packet_centers_mm[0],tgtTheta=theta0+Math.atan2(cy,R+cx),tgtR=Math.hypot(R+cx,cy),turn=Math.round((g.at(g.arcAtRadius(tgtR))[1]-tgtTheta)/(2*Math.PI)),N=1488,W=Math.ceil(N/32); if(![256,4096,65536].includes(C)||rows<2||rows>16)throw Error('fixture dimensions');
 const pupils=[];for(const ex of [-m.ipd_mm/2,m.ipd_mm/2]){let rr=Math.hypot(ex,m.distance_mm+m.focus_mm);for(const [u,v] of [[0,0],[1,0],[-.7,.8],[0,-1.43],[-1,-1],[1.43,0]])pupils.push({q:[ex+(m.distance_mm+m.focus_mm)/rr*u,v,m.distance_mm-ex/rr*u],ref:Math.hypot(rr,u,v)})}
 const K=pupils.length,target=new Float64Array(K*2),perTrack=new Float64Array(rows*K*2),frames=[],kernels=new Float64Array(rows*N*K*2),masks=new Uint32Array(rows*W*C),qValues=Uint32Array.from({length:C},(_,i)=>C===256?i*257:Math.imul(i,40503)&65535);
 for(let row=0;row<rows;row++){
  const a=tgtTheta+(turn+row)*2*Math.PI,center=Math.round(g.arcAtAngle(a)/g.T-.5),frameIndex=Math.floor(center/N),start=frameIndex*N,p=initial({state:row?3:1,dsv:row?25:0,level:row?-1:1,frameIndex});
  const kernel=kernels.subarray(row*N*K*2,(row+1)*N*K*2);
  let selected=0;for(let i=0;i<N;i++){const [x,y]=g.point(start+i,theta0,R);let reH=0,imH=0;for(let j=0;j<m.packet_centers_mm.length;j++){let [px,py]=m.packet_centers_mm[j],pt=m.points[Math.floor(j/2)],w=m.packet_width_mm;if(Math.abs(x-px)>5*w||Math.abs(y-py)>5*w)continue;let amp=Math.exp(-((x-px)**2+(y-py)**2)/w**2),ph=k*(Math.hypot(x-pt.x,y-pt.y,pt.d)-alpha*y);reH+=amp*Math.cos(ph);imH+=amp*Math.sin(ph)}
   const amp=Math.hypot(reH,imH),bit=amp>0&&reH>=amp*Math.cos(Math.asin(Math.min(1,amp)));if(bit)selected++;
   for(let j=0;j<K;j++){const {q,ref}=pupils[j],ro=Math.hypot(x-q[0],y-q[1],q[2]),ph=k*(alpha*y+ro-ref),weight=g.pitch(R)*g.T*q[2]/(lam*ro*ro),re=weight*(Math.sin(ph)+Math.cos(ph)/(k*ro)),im=weight*(-Math.cos(ph)+Math.sin(ph)/(k*ro)),idx=(i*K+j)*2;kernel[idx]=re;kernel[idx+1]=im;if(bit){target[j*2]+=re;target[j*2+1]+=im;perTrack[(row*K+j)*2]+=re;perTrack[(row*K+j)*2+1]+=im}}
  }
  frames.push({row,turn:turn+row,centerChannel:center,frameIndex,start,end:start+N-1,block:Math.floor(start/619008),entrance:p,firstXY:g.point(start,theta0,R),lastXY:g.point(start+N-1,theta0,R),targetOneCells:selected});
  for(let q=0;q<C;q++){const f=encodeFrame(p,patternBytes(qValues[q]));for(let i=0;i<N;i++)if(f.x[i]>0)masks[(row*W+(i>>>5))*C+q]|=1<<(i&31)}
 }
 const scale=Math.hypot(...target);if(!(scale>0))throw Error("zero target");

 for(const v of [kernels,target,perTrack])for(let i=0;i<v.length;i++)v[i]/=scale;
 return {rows,C,K,N,W,kernels,masks,target,perTrack,qValues,frames,scale};
}

export function buildMulti(m,rows=4,C=4096){return makeFixture(m,mt4Geometry,encodeFrame,initial,patternBytes,rows,C)}
export function cpuField(f,row,q){
 const out=new Float64Array(f.K*2);
 for(let i=0;i<f.N;i++)if((f.masks[(row*f.W+(i>>>5))*f.C+q]>>>(i&31))&1)
  for(let j=0;j<out.length;j++)out[j]+=f.kernels[(row*f.N+i)*out.length+j];
 return out;
}
export function exactLoss(f,ids){const sum=Float64Array.from(f.target,x=>-x);ids.forEach((q,row)=>{const a=cpuField(f,row,q);for(let i=0;i<sum.length;i++)sum[i]+=a[i]});return sum.reduce((a,b)=>a+b*b,0)}
const fieldWGSL=`
struct FieldParams { rowCount:u32, candidateCount:u32, sampleCount:u32, cellCount:u32, wordCount:u32, padA:u32, padB:u32, padC:u32 }
@group(0) @binding(0) var<storage,read> channelMasks:array<u32>;
@group(0) @binding(1) var<storage,read> cellKernel:array<vec2<f32>>;
@group(0) @binding(2) var<storage,read_write> opticalFields:array<vec2<f32>>;
@group(0) @binding(3) var<uniform> fieldParams:FieldParams;
@compute @workgroup_size(64)
fn accumulateField(@builtin(global_invocation_id) invocationId:vec3<u32>){
 let candidateId=invocationId.x;
 let rowId=invocationId.y/fieldParams.sampleCount;
 let sampleId=invocationId.y%fieldParams.sampleCount;
 if(candidateId>=fieldParams.candidateCount||rowId>=fieldParams.rowCount){return;}
 var complexSum=vec2<f32>(0.0);
 for(var wordId=0u;wordId<fieldParams.wordCount;wordId+=1u){
  var bitsLeft=channelMasks[(rowId*fieldParams.wordCount+wordId)*fieldParams.candidateCount+candidateId];
  while(bitsLeft!=0u){
   let bitId=firstTrailingBit(bitsLeft);
   let cellId=wordId*32u+bitId;
   if(cellId<fieldParams.cellCount){
    complexSum+=cellKernel[(rowId*fieldParams.cellCount+cellId)*fieldParams.sampleCount+sampleId];
   }
   bitsLeft=bitsLeft&(bitsLeft-1u);
  }
 }
 opticalFields[(rowId*fieldParams.candidateCount+candidateId)*fieldParams.sampleCount+sampleId]=complexSum;
}
`;
const scoreWGSL=`
struct ScoreParams { rowCount:u32, candidateCount:u32, sampleCount:u32, proposalCount:u32 }
@group(0) @binding(0) var<storage,read> opticalFields:array<vec2<f32>>;
@group(0) @binding(1) var<storage,read> targetField:array<vec2<f32>>;
@group(0) @binding(2) var<storage,read> proposalIds:array<u32>;
@group(0) @binding(3) var<storage,read_write> proposalLoss:array<f32>;
@group(0) @binding(4) var<uniform> scoreParams:ScoreParams;
@compute @workgroup_size(64)
fn scoreJoint(@builtin(global_invocation_id) invocationId:vec3<u32>){
 let proposalId=invocationId.x;
 if(proposalId>=scoreParams.proposalCount){return;}
 var lossSum=0.0;
 for(var sampleId=0u;sampleId<scoreParams.sampleCount;sampleId+=1u){
  var fieldDelta=-targetField[sampleId];
  for(var rowId=0u;rowId<scoreParams.rowCount;rowId+=1u){
   let candidateId=proposalIds[proposalId*scoreParams.rowCount+rowId];
   fieldDelta+=opticalFields[(rowId*scoreParams.candidateCount+candidateId)*scoreParams.sampleCount+sampleId];
  }
  lossSum+=dot(fieldDelta,fieldDelta);
 }
 proposalLoss[proposalId]=lossSum;
}
`;
export async function evaluateMulti(f,stage=()=>{}){
 stage('request-adapter');const adapter=await navigator.gpu.requestAdapter();if(!adapter)throw Error('no adapter');
 stage('request-device');const device=await adapter.requestDevice(),buffers=[],R=f.rows,C=f.C,K=f.K,fieldBytes=R*C*K*8,P=Math.max(C+1,65536);
 const timing={},sizes={mask:f.masks.byteLength,kernel:f.kernels.length*4,field:fieldBytes,proposals:P*R*4};
 const make=(size,usage,data)=>{if(size>device.limits.maxBufferSize)throw Error('buffer size');const b=device.createBuffer({size,usage});buffers.push(b);if(data)device.queue.writeBuffer(b,0,data);return b};
 const storage=(size,usage,data)=>{if(size>device.limits.maxStorageBufferBindingSize)throw Error('storage size');return make(size,GPUBufferUsage.STORAGE|usage,data)};
 const pipeline=async(code,entryPoint)=>{const m=device.createShaderModule({code}),info=await m.getCompilationInfo();if(info.messages.some(x=>x.type==='error'))throw Error(info.messages.map(x=>x.message).join('\n'));return device.createComputePipelineAsync({layout:'auto',compute:{module:m,entryPoint}})};
 const bind=(p,bs)=>device.createBindGroup({layout:p.getBindGroupLayout(0),entries:bs.map((buffer,binding)=>({binding,resource:{buffer}}))});
 const submit=async(p,b,x,y,src,dst,bytes)=>{const enc=device.createCommandEncoder(),pass=enc.beginComputePass();pass.setPipeline(p);pass.setBindGroup(0,b);pass.dispatchWorkgroups(x,y);pass.end();enc.copyBufferToBuffer(src,0,dst,0,bytes);device.queue.submit([enc.finish()]);await device.queue.onSubmittedWorkDone()};
 const read=async(b,n)=>{await b.mapAsync(GPUMapMode.READ,0,n);const a=new Float32Array(b.getMappedRange(0,n)).slice();b.unmap();return a};
 let lost=null;device.lost.then(x=>{lost={reason:x.reason,message:x.message}});
 try{
  if(Math.max(Math.ceil(C/64),Math.ceil(P/64),R*K)>device.limits.maxComputeWorkgroupsPerDimension)throw Error('dispatch limits');
  device.pushErrorScope('validation');stage('compile');
  const fp=await pipeline(fieldWGSL,'accumulateField'),sp=await pipeline(scoreWGSL,'scoreJoint');
  const mb=storage(sizes.mask,GPUBufferUsage.COPY_DST,f.masks),kb=storage(sizes.kernel,GPUBufferUsage.COPY_DST,Float32Array.from(f.kernels)),fb=storage(fieldBytes,GPUBufferUsage.COPY_SRC),tb=storage(K*8,GPUBufferUsage.COPY_DST,Float32Array.from(f.target));
  const fu=make(32,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST,new Uint32Array([R,C,K,f.N,f.W,0,0,0])),fr=make(fieldBytes,GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ);
  stage('gpu-field');let t=performance.now();await submit(fp,bind(fp,[mb,kb,fb,fu]),Math.ceil(C/64),R*K,fb,fr,fieldBytes);timing.fieldSubmitWaitMs=performance.now()-t;t=performance.now();const fields=await read(fr,fieldBytes);timing.fieldReadbackMs=performance.now()-t;
  let maxFieldError=0,checked=0;const stride=Math.max(1,Math.floor(C/256));t=performance.now();
  for(let row=0;row<R;row++)for(let q=0;q<C;q+=stride){const ref=cpuField(f,row,q);for(let j=0;j<K*2;j++){let e=Math.abs(ref[j]-fields[(row*C+q)*K*2+j]);if(!Number.isFinite(e))throw Error('nonfinite field');maxFieldError=Math.max(maxFieldError,e)}checked++}
  timing.cpuFieldCheckMs=performance.now()-t;
  const independent=[];for(let row=0;row<R;row++){let best=Infinity,idx=0;for(let q=0;q<C;q++){let e=0;for(let j=0;j<K*2;j++){let d=fields[(row*C+q)*K*2+j]-f.perTrack[row*K*2+j];e+=d*d}if(e<best){best=e;idx=q}}independent.push(idx)}
  const pb=storage(sizes.proposals,GPUBufferUsage.COPY_DST),sb=storage(P*4,GPUBufferUsage.COPY_SRC),su=make(16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),sr=make(P*4,GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ),bg=bind(sp,[fb,tb,pb,sb,su]);
  let ids=independent.slice(),loss=exactLoss(f,ids),initialLoss=loss,maxScoreError=0,totalProposals=0,accepted=0,gpuWaitMs=0,gpuReadMs=0;
  const history=[],proposal=new Uint32Array(P*R);let rng=0x7219e7ab;
  const random=()=>{rng^=rng<<13;rng^=rng>>>17;rng^=rng<<5;return rng>>>0};
  async function round(kind,rows,n){
   for(let i=0;i<n;i++){proposal.set(ids,i*R);if(i===0)continue;if(kind==='single'){proposal[i*R+rows[0]]=i-1}else if(kind==='pair'){proposal[i*R+rows[0]]=random()%C;proposal[i*R+rows[1]]=random()%C}else{for(let row=0;row<R;row++)proposal[i*R+row]=random()%C}}
   device.queue.writeBuffer(pb,0,proposal,0,n*R);device.queue.writeBuffer(su,0,new Uint32Array([R,C,K,n]));
   let t=performance.now();await submit(sp,bg,Math.ceil(n/64),1,sb,sr,n*4);gpuWaitMs+=performance.now()-t;t=performance.now();const scores=await read(sr,n*4);gpuReadMs+=performance.now()-t;
   let best=Infinity,ix=0;for(let i=0;i<n;i++){if(!Number.isFinite(scores[i]))throw Error('nonfinite score');if(scores[i]<best){best=scores[i];ix=i}}
   for(const i of [0,ix,Math.floor(n/3),n-1]){const z=exactLoss(f,Array.from(proposal.subarray(i*R,(i+1)*R)));maxScoreError=Math.max(maxScoreError,Math.abs(z-scores[i]))}
   const next=Array.from(proposal.subarray(ix*R,(ix+1)*R)),nextLoss=exactLoss(f,next);
   if(nextLoss<loss){ids=next;loss=nextLoss;accepted++}
   totalProposals+=n;history.push({kind,rows,n,loss,accepted:nextLoss===loss&&ix!==0});
  }
  stage('gpu-joint');for(let sweep=0;sweep<2;sweep++){for(let row=0;row<R;row++)await round('single',[row],C+1);for(let row=0;row<R-1;row++)await round('pair',[row,row+1],P);await round('all',[],P)}
  const err=await device.popErrorScope();if(err)throw Error(err.message);if(lost)throw Error(JSON.stringify(lost));
  timing.scoreSubmitWaitMs=gpuWaitMs;timing.scoreReadbackMs=gpuReadMs;
  const info=adapter.info;return {ok:maxFieldError<2e-5&&maxScoreError<2e-4&&loss<=initialLoss,rows:R,candidatesPerRow:C,pupilSamples:K,frames:f.frames,checkedFields:checked,maxFieldError,maxScoreError,initialLoss,loss,relativeImprovement:1-loss/initialLoss,independentQ:independent.map(i=>f.qValues[i].toString(16).padStart(4,'0')),jointQ:ids.map(i=>f.qValues[i].toString(16).padStart(4,'0')),totalProposals,accepted,history,timing,sizes,adapterInfo:{vendor:info.vendor,architecture:info.architecture,device:info.device,description:info.description,isFallbackAdapter:info.isFallbackAdapter??adapter.isFallbackAdapter??null}};
 }finally{for(const b of buffers)b.destroy();device.destroy()}
}
