// SPDX-License-Identifier: GPL-3.0-only
// P04 pilot: actual legal host edits, full finite pupil / retinal loss and adjoint.
// Local two-frame illumination mask, not full 5mm aperture. CPU oracle, no browser.
import {buildRecording,slot} from './oracle/dvd-recording.mjs';
import {recordingDelta} from './oracle/recording-delta.mjs';
import {encodeFrame,initial} from './oracle/efmplus-frame.mjs';
import {frame,SECTOR} from './oracle/efmplus-frame-core.mjs';
import {mt4Geometry} from './mt4-geometry.mjs';
const NCHAN=1488,B=416,S=619008,F=91,H=32768;
function rng(seed){return ()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0}}
const eq=(a,b)=>a.st===b.st&&a.d===b.d&&a.l===b.l&&a.index===b.index;
function advance(p,bytes){const f=frame(p,SECTOR[p.index%26],bytes,0,'first',false);return {st:f.end.st,d:f.end.d,l:f.end.l,index:p.index+1}}
function opening(g,t0,R,turn){
 const theta=t0+turn*2*Math.PI,xy=a=>{const [r]=g.at(g.arcAtAngle(theta+a));return [(r-R)-2*r*Math.sin(a/2)**2,r*Math.sin(a)]};
 function root(y){let lo=-.08,hi=.08;for(let i=0;i<48;i++){const a=(lo+hi)/2;if(xy(a)[1]<y)lo=a;else hi=a}return (lo+hi)/2}
 const a=root(-2.5),b=root(2.5);if(Math.max(Math.abs(xy(a)[0]),Math.abs(xy(0)[0]),Math.abs(xy(b)[0]))>=2.5)throw Error('central fixture not full width');
 return g.rowRange(t0,turn,a,b);
}
export function legalFixture(m){
 const g=mt4Geometry(),R=40,t0=g.at(g.arcAtRadius(R))[1],[cx,cy]=m.packet_centers_mm[0],theta=t0+Math.atan2(cy,R+cx),radius=Math.hypot(R+cx,cy),turn=Math.round((g.at(g.arcAtRadius(radius))[1]-theta)/(2*Math.PI));
 const rows=Array.from({length:2},(_,j)=>{
  const t=turn+j,a=theta+t*2*Math.PI,center=Math.round(g.arcAtAngle(a)/g.T-.5),f=Math.floor(center/NCHAN),block=Math.floor(f/B),op=opening(g,t0,R,t),np=opening(g,t0,R,t+1);
  const dark=Math.ceil((op[1]+1)/S);if(dark<=block||(dark+1)*S-1>=np[0])throw Error('no separate dark ECC');
  if(f*NCHAN<op[0]||(f+1)*NCHAN-1>op[1])throw Error('frame outside opening');
  return {turn:t,f,block,op,np,dark};
 });
 const base=rows[0].block-2,end=Math.floor(rows[1].np[1]/S)+1,prng=rng(0x4a6e2b19),payload=[],records=[];
 for(let block=base;block<end;block++){const p=Uint8Array.from({length:H},()=>prng()&255);payload.push(p);records.push(buildRecording(p,0x30000+16*block))}
 const state=[],wave=[],byFrame=new Map(rows.map((r,i)=>[r.f,i]));let p=initial({state:1,dsv:0,level:1,frameIndex:base*B});
 const bytes=(f,recs=records)=>recs[Math.floor(f/B)-base].subarray(f%B*F,(f%B+1)*F);
 for(let f=base*B;f<end*B;f++){state.push(p);if(byFrame.has(f)){const a=encodeFrame(p,bytes(f));wave[byFrame.get(f)]=a.x;p=a.next}else p=advance(p,bytes(f))}state.push(p);
 const points=rows.flatMap(r=>Array.from({length:NCHAN},(_,i)=>g.point(r.f*NCHAN+i,t0,R)));
 const w=Float64Array.from(wave.flatMap(a=>Array.from(a,x=>(x+1)/2)));
 function candidate(row,index,xor,controlSeed){
  const r=rows[row],block=r.block,dark=r.dark,rec=records[block-base],changed=recordingDelta([[index,xor]]),updated=Uint8Array.from(rec,(v,i)=>v^changed[i]);
  // Exact full ECC reconstruction is the authority for optical host changes.
  const host=payload[block-base].slice();host[index]^=xor;const rebuilt=buildRecording(host,0x30000+16*block);
  if(rebuilt.some((v,i)=>v!==updated[i]))throw Error('optical ECC delta mismatch');
  let p=state[block*B-base*B],newWave=null;
  for(let f=block*B;f<dark*B;f++){const b=f<(block+1)*B?rebuilt.subarray(f%B*F,(f%B+1)*F):bytes(f);if(f===r.f){const a=encodeFrame(p,b);newWave=a.x;p=a.next}else p=advance(p,b)}
  if(!newWave)throw Error('no observed wave');
  const entry=Math.floor(r.np[0]/NCHAN),ref=state[entry-base*B],dr=rng(controlSeed),darkRec=records[dark-base];
  function replay(control){let z=p;for(let f=dark*B;f<entry;f++)z=advance(z,f<(dark+1)*B?control.subarray(f%B*F,(f%B+1)*F):bytes(f));return z}
  let selected=null,attempts=0;
  if(!eq(replay(darkRec),ref)){
   for(let t=0;t<32;t++){attempts++;const ix=dr()%H,d=1+dr()%255,delta=recordingDelta([[ix,d]]),candidate=Uint8Array.from(darkRec,(v,i)=>v^delta[i]);
    if(!eq(replay(candidate),ref))continue;
    const h=payload[dark-base].slice();h[ix]^=d;const check=buildRecording(h,0x30000+16*dark);
    if(check.some((v,i)=>v!==candidate[i])||!eq(replay(check),ref))throw Error('control verification mismatch');
    selected={block:dark,index:ix,xor:d};break
   }
   if(!selected)return null;
  }
  const dw=new Float64Array(w.length);for(let i=0;i<NCHAN;i++)dw[row*NCHAN+i]=(newWave[i]+1)/2-w[row*NCHAN+i];
  return {row,block,index,xor,control:selected,controlAttempts:attempts,nextEntranceExact:true,changedCells:dw.reduce((a,b)=>a+(b!==0),0),dw};
 }
 const eligible=rows.map(r=>Array.from({length:F},(_,i)=>slot(r.f%B*F+i)).filter(s=>s.kind==='payload').map(s=>s.index));
 // Reconstruct an already independently verified edit's illuminated wave, using
 // exact recording delta and chronological replay only up to the observed frame.
 function knownWave(c){
  const row=c.row,r=rows[row],rec=records[r.block-base],d=recordingDelta([[c.index,c.xor]]),u=Uint8Array.from(rec,(v,i)=>v^d[i]);let p=state[r.block*B-base*B],a;
  for(let f=r.block*B;f<=r.f;f++){const b=u.subarray(f%B*F,(f%B+1)*F);if(f===r.f)a=encodeFrame(p,b);else p=advance(p,b)}
  const dw=new Float64Array(w.length);for(let i=0;i<NCHAN;i++)dw[row*NCHAN+i]=(a.x[i]+1)/2-w[row*NCHAN+i];
  if(dw.reduce((a,b)=>a+(b!==0),0)!==c.changedCells)throw Error('known candidate waveform count mismatch');
  return dw
 }
 return {rows,base,points,w,candidate,knownWave,eligible,area:g.pitch(R)*g.T};
}
function complex(n){return {re:new Float64Array(n),im:new Float64Array(n)}}
function matrix(out,inV,phase){const c=new Float64Array(out.length*inV.length),s=new Float64Array(c.length);for(let i=0;i<out.length;i++)for(let j=0;j<inV.length;j++){const a=phase(out[i],inV[j]),k=i*inV.length+j;c[k]=Math.cos(a);s[k]=Math.sin(a)}return {c,s,n:inV.length,m:out.length}}
function transpose(m){const c=new Float64Array(m.c.length),s=new Float64Array(c.length);for(let i=0;i<m.m;i++)for(let j=0;j<m.n;j++){c[j*m.m+i]=m.c[i*m.n+j];s[j*m.m+i]=-m.s[i*m.n+j]}return {c,s,n:m.m,m:m.n}}
function transform(a,X,Y){
 const temp=complex(Y.n*X.m),out=complex(Y.m*X.m);
 for(let y=0;y<Y.n;y++)for(let x=0;x<X.m;x++){let re=0,im=0;for(let j=0;j<X.n;j++){const i=y*X.n+j,k=x*X.n+j;re+=a.re[i]*X.c[k]-a.im[i]*X.s[k];im+=a.re[i]*X.s[k]+a.im[i]*X.c[k]}temp.re[y*X.m+x]=re;temp.im[y*X.m+x]=im}
 for(let y=0;y<Y.m;y++)for(let x=0;x<X.m;x++){let re=0,im=0;for(let j=0;j<Y.n;j++){const i=j*X.m+x,k=y*Y.n+j;re+=temp.re[i]*Y.c[k]-temp.im[i]*Y.s[k];im+=temp.re[i]*Y.s[k]+temp.im[i]*Y.c[k]}out.re[y*X.m+x]=re;out.im[y*X.m+x]=im}
 return out
}
const weights=t=>[-t*(t-1)*(t-2)/6,(t+1)*(t-1)*(t-2)/2,-(t+1)*t*(t-2)/2,(t+1)*t*(t-1)/6];
export function opticalOperator(m,f,N=192,step=.2){
 const M=96,k=2*Math.PI/(m.lambda_nm/1e6),lam=m.lambda_nm/1e6,D=m.distance_mm,alpha=Math.sin(m.incidence_deg*Math.PI/180),P=f.points.length;
 const pup=Array.from({length:N},(_,i)=>(i+.5-N/2)*m.pupil_mm/N),xy=Array.from({length:M},(_,i)=>(i+.5-M/2)*m.retina_span_mm/M),dp=m.pupil_mm/N;
 const cx=f.points.reduce((a,p)=>a+p[0],0)/P,cy=f.points.reduce((a,p)=>a+p[1],0)/P;
 const eyes=[-m.ipd_mm/2,m.ipd_mm/2].map(ex=>{
  const rr=Math.hypot(ex,D+m.focus_mm),nx=ex/rr,nz=(D+m.focus_mm)/rr,rc=Math.hypot(ex-cx,cy,D),gx=((ex-cx)*nz-D*nx)/rc,gy=-cy/rc;
  const data=f.points.map(([x,y])=>{const ro=Math.hypot(ex-x,y,D),ph=k*(alpha*y+ro-rr),a=f.area*D/(lam*ro*ro);return {fx:k*(((ex-x)*nz-D*nx)/ro-gx),fy:k*(-y/ro-gy),re:a*(Math.sin(ph)+Math.cos(ph)/(k*ro)),im:a*(-Math.cos(ph)+Math.sin(ph)/(k*ro))}});
  const range=key=>{const min=Math.floor(Math.min(...data.map(z=>z[key]))/step)*step-2*step,max=Math.ceil(Math.max(...data.map(z=>z[key]))/step)*step+2*step;return Array.from({length:Math.round((max-min)/step)+1},(_,i)=>min+i*step)};
  const fx=range('fx'),fy=range('fy'),G=fx.length*fy.length,idx=new Uint32Array(P*16),wr=new Float64Array(P*16),wi=new Float64Array(P*16);
  for(let j=0;j<P;j++){const a=data[j],u=(a.fx-fx[0])/step,v=(a.fy-fy[0])/step,i=Math.floor(u),l=Math.floor(v),wx=weights(u-i),wy=weights(v-l);if(i<1||i+2>=fx.length||l<1||l+2>=fy.length)throw Error('grid');for(let y=0;y<4;y++)for(let x=0;x<4;x++){const z=j*16+y*4+x,b=wx[x]*wy[y];idx[z]=(l+y-1)*fx.length+i+x-1;wr[z]=b*a.re;wi[z]=b*a.im}}
  const X=matrix(pup,fx,(a,b)=>a*b),Y=matrix(pup,fy,(a,b)=>a*b),A=matrix(xy,pup,(a,b)=>k*a*b/rr),Xt=transpose(X),Yt=transpose(Y),At=transpose(A),phase=complex(N*N);
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){const u=pup[x],v=pup[y];if(u*u+v*v>(m.pupil_mm/2)**2)continue;const q=[ex+nz*u,v,D-nx*u],ro=Math.hypot(q[0]-cx,q[1]-cy,q[2]),ph=k*(ro-rc-Math.hypot(rr,u,v)+rr),a=q[2]/D*(rc/ro)**2;phase.re[y*N+x]=a*Math.cos(ph);phase.im[y*N+x]=a*Math.sin(ph)}
  function pupil(w){const z=complex(G);for(let i=0;i<P;i++)if(w[i])for(let j=0;j<16;j++){const q=i*16+j,b=idx[q];z.re[b]+=w[i]*wr[q];z.im[b]+=w[i]*wi[q]}const a=transform(z,X,Y);for(let i=0;i<a.re.length;i++){const re=a.re[i],im=a.im[i];a.re[i]=re*phase.re[i]-im*phase.im[i];a.im[i]=re*phase.im[i]+im*phase.re[i]}return a}
  function image(w){const a=transform(pupil(w),A,A);for(let i=0;i<a.re.length;i++){a.re[i]*=dp*dp;a.im[i]*=dp*dp}return a}
  function adjoint(v){const a=transform(v,At,At);for(let i=0;i<a.re.length;i++){const re=a.re[i]*dp*dp,im=a.im[i]*dp*dp;a.re[i]=re*phase.re[i]+im*phase.im[i];a.im[i]=-re*phase.im[i]+im*phase.re[i]}const z=transform(a,Xt,Yt),out=new Float64Array(P);for(let i=0;i<P;i++)for(let j=0;j<16;j++){const q=i*16+j,b=idx[q];out[i]+=z.re[b]*wr[q]+z.im[b]*wi[q]}return out}
  function direct(w,ix,iy){const u=pup[ix],v=pup[iy],q=[ex+nz*u,v,D-nx*u],ref=Math.hypot(rr,u,v);let re=0,im=0;for(let i=0;i<P;i++)if(w[i]){const [x,y]=f.points[i],ro=Math.hypot(x-q[0],y-q[1],q[2]),ph=k*(alpha*y+ro-ref),a=w[i]*f.area*q[2]/(lam*ro*ro);re+=a*(Math.sin(ph)+Math.cos(ph)/(k*ro));im+=a*(-Math.cos(ph)+Math.sin(ph)/(k*ro))}return [re,im]}
  return {image,adjoint,pupil,direct,fx:fx.length,fy:fy.length}
 });
 return {eyes,xy,N,M,pup,image:w=>eyes.map(e=>e.image(w))};
}
function intens(v,scale){return Float64Array.from(v.re,(x,i)=>(x*x+v.im[i]*v.im[i])/scale)}
// Frozen objective: common scale = baseline peak, desired 3 Gaussian spots with peak 1.
// Image loss normalized by fixed target squared norm; bg, wrong-eye, balance and
// efficiency penalties have fixed weights. This is a diagnostic local aperture,
// not a claim that the three target spots can be formed by two frames.
export function objective(m,op,baseline){
 const {M,xy}=op,scale=Math.max(...baseline.flatMap(v=>Array.from(v.re,(x,i)=>x*x+v.im[i]*v.im[i])));if(!(scale>0))throw Error('zero scale');
 const targets=m.targets.map(ps=>Float64Array.from({length:M*M},(_,i)=>ps.reduce((a,p)=>a+Math.exp(-((xy[i%M]-p.x)**2+(xy[Math.floor(i/M)]-p.y)**2)/(2*.035**2)),0)));
 const norm=targets.reduce((a,t)=>a+t.reduce((b,v)=>b+v*v,0),0),roi=m.targets.map(ps=>ps.map(p=>Uint8Array.from({length:M*M},(_,i)=>Math.hypot(xy[i%M]-p.x,xy[Math.floor(i/M)]-p.y)<=.15?1:0)));
 const bg=roi.map(rs=>Uint8Array.from({length:M*M},(_,i)=>rs.some(r=>r[i])?0:1)),wrong=m.targets.map((ps,e)=>Uint8Array.from({length:M*M},(_,i)=>bg[e][i]&&m.targets[1-e].some((p,j)=>j!==1&&Math.hypot(xy[i%M]-p.x,xy[Math.floor(i/M)]-p.y)<=.15)?1:0));
 const targetSum=targets.reduce((a,t)=>a+t.reduce((b,v)=>b+v,0),0),weights={image:1,background:.1,crosstalk:.1,balance:.05,efficiency:.05};
 function lossI(I,weighted=null){
  const d=I.map(a=>new Float64Array(a.length));let image=0,background=0,crosstalk=0,efficiency=0,balance=0;
  const E=[0,0],point=Array.from({length:6},()=>0);
  for(let e=0;e<2;e++)for(let i=0;i<I[e].length;i++){const q=I[e][i],r=q-targets[e][i],a=weighted?weighted[e][i]:1;image+=a*r*r/norm;background+=a*bg[e][i]*q/targetSum;crosstalk+=a*wrong[e][i]*q/targetSum;d[e][i]=a*(2*r/norm+weights.background*bg[e][i]/targetSum+weights.crosstalk*wrong[e][i]/targetSum);for(let j=0;j<3;j++)if(roi[e][j][i]){point[e*3+j]+=a*q;E[e]+=a*q}}
  const b=(E[0]-E[1])/targetSum;balance+=b*b;
  const mean=point.reduce((a,b)=>a+b,0)/6;for(const q of point)balance+=((q-mean)/targetSum)**2;
  const shortage=Math.max(0,1-(E[0]+E[1])/targetSum);efficiency=shortage*shortage;
  for(let e=0;e<2;e++)for(let i=0;i<I[e].length;i++)for(let j=0;j<3;j++)if(roi[e][j][i])d[e][i]+=(weighted?weighted[e][i]:1)*(weights.balance*(2*b*(e===0?1:-1)/targetSum+2*(point[e*3+j]-mean)/(targetSum*targetSum))-weights.efficiency*2*shortage/targetSum);
  const value=image+weights.background*background+weights.crosstalk*crosstalk+weights.balance*balance+weights.efficiency*efficiency;
  const parts={image,background,crosstalk,balance,efficiency,roiEnergy:E,pointEnergy:point};
  return {value,parts,I,d}
 }
 function loss(v,grad=false){const I=v.map(a=>intens(a,scale)),a=lossI(I),{value,parts,d}=a;if(!grad)return {value,parts,I};
  const g=v.map((a,e)=>({re:Float64Array.from(a.re,(x,i)=>2*d[e][i]*x/scale),im:Float64Array.from(a.im,(x,i)=>2*d[e][i]*x/scale)}));
  return {value,parts,I,g}
 }
 return {loss,lossI,scale,targets,weights,targetSum,roi,bg,wrong}
}
function rank(a){const ix=a.map((_,i)=>i).sort((i,j)=>a[i]-a[j]),r=new Float64Array(a.length);for(let i=0;i<ix.length;){let j=i+1;while(j<ix.length&&a[ix[j]]===a[ix[i]])j++;for(let k=i;k<j;k++)r[ix[k]]=(i+j-1)/2;i=j}return r}
function pearson(a,b){const ma=a.reduce((s,v)=>s+v,0)/a.length,mb=b.reduce((s,v)=>s+v,0)/b.length;let ab=0,aa=0,bb=0;for(let i=0;i<a.length;i++){const x=a[i]-ma,y=b[i]-mb;ab+=x*y;aa+=x*x;bb+=y*y}return aa&&bb?ab/Math.sqrt(aa*bb):null}
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
function add(v,d,t=1){return v.map((a,e)=>({re:Float64Array.from(a.re,(x,i)=>x+t*d[e].re[i]),im:Float64Array.from(a.im,(x,i)=>x+t*d[e].im[i])}))}
export function run(m,count=16,N=192,progress=()=>{}){
 const f=legalFixture(m),op=opticalOperator(m,f,N),base=op.image(f.w),obj=objective(m,op,base),initial=obj.loss(base,true),g=op.eyes.map((e,j)=>e.adjoint(initial.g[j])).reduce((a,b)=>Float64Array.from(a,(x,i)=>x+b[i]));
 const random=rng(0x13a84291),rows=[],seen=new Set,attempts=0;let best=null,bestImage=initial.I,bestWave=f.w,finiteDiff=null,adjointCheck=null,attempt=0;
 while(rows.length<count&&attempt<count*4){
  const row=attempt%2,pool=f.eligible[row],index=pool[random()%pool.length],xor=1+random()%255,key=[row,index,xor].join('/');attempt++;if(seen.has(key))continue;seen.add(key);
  const c=f.candidate(row,index,xor,random());if(!c)continue;
  const delta=op.image(c.dw),linear=dot(g,c.dw),exact=obj.loss(add(base,delta)),actual=exact.value-initial.value;
  // Compare the adjoint dot product with direct image-space inner product.
  if(!adjointCheck){const imageDot=initial.g.reduce((a,z,e)=>a+dot(z.re,delta[e].re)+dot(z.im,delta[e].im),0);adjointCheck={cellDot:linear,imageDot,absError:Math.abs(linear-imageDot)};const h=1e-4,fd=(obj.loss(add(base,delta,h)).value-obj.loss(add(base,delta,-h)).value)/(2*h);finiteDiff={analytic:linear,finiteDifference:fd,absError:Math.abs(linear-fd)}}
  const {dw,...rest}=c;const record={...rest,linear,actual,loss:exact.value};rows.push(record);
  if(!best||record.loss<best.loss){best=record;bestImage=exact.I;bestWave=Float64Array.from(f.w,(x,i)=>x+dw[i])}progress({completed:rows.length,attempt,loss:exact.value})
 }
 if(rows.length!==count)throw Error('insufficient legal candidates');
 const sort=(k)=>rows.slice().sort((a,b)=>a[k]-b[k]),top=Math.min(4,rows.length),bestIds=new Set(sort('actual').slice(0,top)),topCapture=sort('linear').slice(0,top).filter(x=>bestIds.has(x)).length;
 const directChecks=[];for(const [name,w] of [['baseline',f.w],['best',bestWave]])for(let e=0;e<2;e++){const p=op.eyes[e].pupil(w),coords=[[.5,.5],[.75,.5],[.25,.5],[.5,.75],[.35,.3],[.65,.65]];let s=0,d=0;for(const [x,y] of coords){const ix=Math.floor(x*N),iy=Math.floor(y*N),i=iy*N+ix,[re,im]=op.eyes[e].direct(w,ix,iy);s+=(p.re[i]-re)**2+(p.im[i]-im)**2;d+=re*re+im*im}directChecks.push({name,eye:e,relativeL2:Math.sqrt(s/d)})}
 const metrics={model:'P04 two adjacent legal frame intervals, hard local illumination mask, full circular pupil and 96x96 retina; exact host/ECC/state-controlled candidate waveforms; local phase gridding approximate optics; not whole 5mm aperture or actual disc prefix',N,M:op.M,rows:f.rows,baseBlock:f.base,eligible:f.eligible.map(a=>a.length),candidateCount:rows.length,attempts:attempt,scale:obj.scale,weights:obj.weights,targetSum:obj.targetSum,initialLoss:initial.value,initialParts:initial.parts,best,bestLoss:best.loss,improvements:rows.filter(r=>r.actual<0).length,spearman:pearson(rank(rows.map(r=>r.linear)),rank(rows.map(r=>r.actual))),signAgreement:rows.filter(r=>Math.sign(r.linear)===Math.sign(r.actual)).length/rows.length,topK:top,topCapture,adjointCheck,finiteDiff,directChecks,controlUsed:rows.filter(r=>r.control).length,grid:op.eyes.map(e=>[e.fx,e.fy]),candidates:rows};
 return {metrics,images:{xy:op.xy,baseline:initial.I.map(a=>Array.from(a)),best:bestImage.map(a=>Array.from(a)),target:obj.targets.map(a=>Array.from(a))}}
}

export function compareScores(m,previous,N=192){
 const f=legalFixture(m),op=opticalOperator(m,f,N),base=op.image(f.w),obj=objective(m,op,base),initial=obj.loss(base,true),I0=initial.I,derivative=obj.lossI(I0).d;
 if(Math.abs(initial.value-previous.initialLoss)>1e-10)throw Error('baseline changed');
 const mask=Array.from({length:2},(_,e)=>new Float64Array(op.M*op.M));
 // Exact intensity on dense union of target and wrong-eye ROIs; each remaining
 // 4x4 background block represented by one deterministic point weighted by count.
 // No change to pupil samples; retained retinal points only. This pilot still
 // computes the full image first; not a speed benchmark.
 for(let e=0;e<2;e++)for(let y=0;y<op.M;y+=4)for(let x=0;x<op.M;x+=4){
  const bg=[];for(let j=y;j<Math.min(y+4,op.M);j++)for(let i=x;i<Math.min(x+4,op.M);i++){const z=j*op.M+i;if(!obj.bg[e][z]||obj.wrong[e][z])mask[e][z]=1;else bg.push(z)}
  if(bg.length)mask[e][bg[Math.floor(bg.length/2)]]=bg.length
 }
 const sampledBase=obj.lossI(I0,mask).value,rows=[];
 for(const c of previous.candidates){
  const dw=f.knownWave(c),d=op.image(dw),lin=base.map((v,e)=>Float64Array.from(v.re,(x,i)=>2*(x*d[e].re[i]+v.im[i]*d[e].im[i])/obj.scale)),q=d.map(v=>Float64Array.from(v.re,(x,i)=>(x*x+v.im[i]*v.im[i])/obj.scale));
  const A=I0.map((v,e)=>Float64Array.from(v,(x,i)=>x+lin[e][i])),I=I0.map((v,e)=>Float64Array.from(v,(x,i)=>x+lin[e][i]+q[e][i]));
  const actual=obj.lossI(I).value-initial.value,linear=derivative.reduce((a,v,e)=>a+dot(v,lin[e]),0);
  if(Math.abs(actual-c.actual)>1e-10||Math.abs(linear-c.linear)>1e-10)throw Error('candidate replay mismatch');
  const second=obj.lossI(A).value-initial.value+derivative.reduce((a,v,e)=>a+dot(v,q[e]),0);
  const intensityAware=obj.lossI(I,mask).value-sampledBase;
  rows.push({row:c.row,index:c.index,xor:c.xor,changedCells:c.changedCells,linear,second,intensityAware,actual});
 }
 const assess=key=>{const top=Math.min(4,rows.length),sorted=k=>rows.slice().sort((a,b)=>a[k]-b[k]),best=new Set(sorted('actual').slice(0,top));return {spearman:pearson(rank(rows.map(r=>r[key])),rank(rows.map(r=>r.actual))),signAgreement:rows.filter(r=>Math.sign(r[key])===Math.sign(r.actual)).length/rows.length,topK:top,topCapture:sorted(key).slice(0,top).filter(x=>best.has(x)).length,rmse:Math.sqrt(rows.reduce((a,r)=>a+(r[key]-r.actual)**2,0)/rows.length)}};
 return {model:'P04 correction pilot, same 16 independently verified legal edits and full pupil. Exact discrete intensity, sparse retinal objective versus dense; no GPU timing, no holdout. Second score is second-order Taylor away from efficiency hinge, with exact hinge on linear-intensity path.',source:'p04-pilot16.json',sampledRetinaPixels:mask.map(a=>a.filter(x=>x>0).length),denseRetinaPixels:op.M*op.M,baseline:initial.value,sampledBase,scores:{linear:assess('linear'),second:assess('second'),intensityAware:assess('intensityAware')},rows};
}
