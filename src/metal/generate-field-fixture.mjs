// Native regression fixture: same absolute MT4 geometry and 12 samples as prior WebGPU,
// or a deterministic denser diagnostic pupil set. No CPU candidate encoding.
import {writeFileSync,mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {mt4Geometry} from '../stereo/mt4-geometry.mjs';
import {initial,patternBytes} from '../stereo/oracle/efmplus-frame.mjs';
import {table,sync} from '../stereo/oracle/efmplus-frame-core.mjs';
function makeFixture(m,rows,C,Krequested){
 const g=mt4Geometry(),R=40,theta0=g.at(g.arcAtRadius(R))[1],lam=m.lambda_nm/1e6,k=2*Math.PI/lam,alpha=Math.sin(m.incidence_deg*Math.PI/180),[cx,cy]=m.packet_centers_mm[0],tgtTheta=theta0+Math.atan2(cy,R+cx),tgtR=Math.hypot(R+cx,cy),turn=Math.round((g.at(g.arcAtRadius(tgtR))[1]-tgtTheta)/(2*Math.PI)),N=1488,W=Math.ceil(N/32); if(![256,4096,65536].includes(C)||rows<2||rows>16)throw Error('fixture dimensions');
 const pupils=[];for(const ex of [-m.ipd_mm/2,m.ipd_mm/2]){let rr=Math.hypot(ex,m.distance_mm+m.focus_mm);for(const [u,v] of (Krequested===12?[[0,0],[1,0],[-.7,.8],[0,-1.43],[-1,-1],[1.43,0]]:Array.from({length:Krequested/2},(_,j)=>{const r=1.49*Math.sqrt((j+.5)/(Krequested/2)),a=j*2.399963229728653;return [r*Math.cos(a),r*Math.sin(a)]})))pupils.push({q:[ex+(m.distance_mm+m.focus_mm)/rr*u,v,m.distance_mm-ex/rr*u],ref:Math.hypot(rr,u,v)})}
 const K=pupils.length,target=new Float64Array(K*2),perTrack=new Float64Array(rows*K*2),frames=[],kernels=new Float64Array(rows*N*K*2),qValues=Uint32Array.from({length:C},(_,i)=>C===256?i*257:Math.imul(i,40503)&65535);
 for(let row=0;row<rows;row++){
  const a=tgtTheta+(turn+row)*2*Math.PI,center=Math.round(g.arcAtAngle(a)/g.T-.5),frameIndex=Math.floor(center/N),start=frameIndex*N,p=initial({state:row?3:1,dsv:row?25:0,level:row?-1:1,frameIndex});
  const kernel=kernels.subarray(row*N*K*2,(row+1)*N*K*2);
  let selected=0;for(let i=0;i<N;i++){const [x,y]=g.point(start+i,theta0,R);let reH=0,imH=0;for(let j=0;j<m.packet_centers_mm.length;j++){let [px,py]=m.packet_centers_mm[j],pt=m.points[Math.floor(j/2)],w=m.packet_width_mm;if(Math.abs(x-px)>5*w||Math.abs(y-py)>5*w)continue;let amp=Math.exp(-((x-px)**2+(y-py)**2)/w**2),ph=k*(Math.hypot(x-pt.x,y-pt.y,pt.d)-alpha*y);reH+=amp*Math.cos(ph);imH+=amp*Math.sin(ph)}
   const amp=Math.hypot(reH,imH),bit=amp>0&&reH>=amp*Math.cos(Math.asin(Math.min(1,amp)));if(bit)selected++;
   for(let j=0;j<K;j++){const {q,ref}=pupils[j],ro=Math.hypot(x-q[0],y-q[1],q[2]),ph=k*(alpha*y+ro-ref),weight=g.pitch(R)*g.T*q[2]/(lam*ro*ro),re=weight*(Math.sin(ph)+Math.cos(ph)/(k*ro)),im=weight*(-Math.cos(ph)+Math.sin(ph)/(k*ro)),idx=(i*K+j)*2;kernel[idx]=re;kernel[idx+1]=im;if(bit){target[j*2]+=re;target[j*2+1]+=im;perTrack[(row*K+j)*2]+=re;perTrack[(row*K+j)*2+1]+=im}}
  }
  frames.push({row,turn:turn+row,centerChannel:center,frameIndex,start,end:start+N-1,block:Math.floor(start/619008),entrance:p,firstXY:g.point(start,theta0,R),lastXY:g.point(start+N-1,theta0,R),targetOneCells:selected});
 }
 const scale=Math.hypot(...target);if(!(scale>0))throw Error("zero target");

 for(const v of [kernels,target,perTrack])for(let i=0;i<v.length;i++)v[i]/=scale;
 return {rows,C,K,N,W,kernels,target,perTrack,qValues,frames,scale};
}


const out=process.argv[2],C=Number(process.argv[3]||65536),K=Number(process.argv[4]||12),R=4;
if(!out||![4096,65536].includes(C)||![12,32,64,256].includes(K))throw Error('bad dimensions');mkdirSync(out,{recursive:true});
const f=makeFixture(JSON.parse(readFileSync('results/st01a/metrics.json','utf8')),R,C,K),words=[...table,...sync.flat(2)],tb=Buffer.alloc(words.length*28),inputs=Buffer.alloc(R*C*112);
words.forEach((w,i)=>{const j=i*28;tb.writeUInt32LE(w.bits>>>0,j);tb.writeUInt32LE(w.n,j+4);[w.st,w.flip,w.ds,w.lead,w.tail].forEach((v,k)=>tb.writeInt32LE(v,j+8+4*k))});
for(let r=0;r<R;r++)for(let q=0;q<C;q++){const j=(r*C+q)*112,p=f.frames[r].entrance;inputs.set(patternBytes(f.qValues[q]),j);inputs.writeInt32LE(p.st,j+92);inputs.writeInt32LE(p.d,j+96);inputs.writeInt32LE(p.l,j+100);inputs.writeUInt32LE(p.index,j+104)}
for(const [name,bytes] of [['table.bin',tb],['inputs.bin',inputs],['kernel64.bin',Buffer.from(f.kernels.buffer)],['target64.bin',Buffer.from(f.target.buffer)],['track64.bin',Buffer.from(f.perTrack.buffer)],['q.bin',Buffer.from(f.qValues.buffer)]])writeFileSync(join(out,name),bytes);
writeFileSync(join(out,'meta.json'),JSON.stringify({rows:R,candidates:C,samples:K,scale:f.scale,frames:f.frames},null,2)+'\n');
