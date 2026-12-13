// P03 pilot: reproducible control of an actual mirror disturbance with a separate dark ECC block.
import {writeFileSync} from 'node:fs';
import {buildRecording} from './oracle/dvd-recording.mjs';
import {recordingDelta} from './oracle/recording-delta.mjs';
import {encodeFrame,initial} from './oracle/efmplus-frame.mjs';
import {frame,SECTOR} from './oracle/efmplus-frame-core.mjs';
import {mt4Geometry} from './mt4-geometry.mjs';
const cases=[
  {
    "group": 0,
    "trial": 0,
    "index": 15229,
    "xor": 50
  },
  {
    "group": 0,
    "trial": 1,
    "index": 1491,
    "xor": 202
  },
  {
    "group": 1,
    "trial": 0,
    "index": 23320,
    "xor": 158
  },
  {
    "group": 2,
    "trial": 0,
    "index": 21140,
    "xor": 178
  },
  {
    "group": 2,
    "trial": 3,
    "index": 26617,
    "xor": 50
  },
  {
    "group": 3,
    "trial": 0,
    "index": 3996,
    "xor": 231
  },
  {
    "group": 3,
    "trial": 3,
    "index": 32723,
    "xor": 85
  }
];
const start=Date.now();
function experiment(){
// Control block wholly between two illuminated passages. All edits are legal host XORs.
// No physical contribution from this block in hard 5mm mask model.
// Rebuild chosen candidate from host and compare exact complete NRZI waveform in next opening.
const N=1488,B=416,S=619008,H=32768,F=91;
const eq=(a,b)=>a.st===b.st&&a.d===b.d&&a.l===b.l&&a.index===b.index;
const mirror=(a,b)=>a.st===b.st&&a.d===-b.d&&a.l===-b.l&&a.index===b.index;
function rng(seed){return ()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0}}
function next(p,bytes){const f=frame(p,SECTOR[p.index%26],bytes,0,'first',false);return {st:f.end.st,d:f.end.d,l:f.end.l,index:p.index+1}}
const geom=mt4Geometry(),R=40,t0=geom.at(geom.arcAtRadius(R))[1];
function opening(turn){
 const theta=t0+turn*2*Math.PI,xy=a=>{const [r]=geom.at(geom.arcAtAngle(theta+a));return [(r-R)-2*r*Math.sin(a/2)**2,r*Math.sin(a)]};
 function root(y){let lo=-.08,hi=.08;for(let i=0;i<48;i++){const a=(lo+hi)/2;if(xy(a)[1]<y)lo=a;else hi=a}return (lo+hi)/2}
 const a=root(-2.5),b=root(2.5);if(Math.max(Math.abs(xy(a)[0]),Math.abs(xy(0)[0]),Math.abs(xy(b)[0]))>=2.5)throw Error('central fixture not full width');
 return geom.rowRange(t0,turn,a,b);
}
const results=[];
for(let group=0;group<4;group++){
 const turn=[-100,-1,0,100][group],open=opening(turn),nextOpen=opening(turn+1);
 const block=Math.floor((open[0]+open[1])/2/S),baseBlock=block-2,dummy=block+1;
 const dummyLo=dummy*S,dummyHi=(dummy+1)*S-1;
 if(!(open[1]<dummyLo&&dummyHi<nextOpen[0]))throw Error('control block not dark');
 const mode=['zero','random','random','alternating'][group],dataSeed=(0x7bd1781a+Math.imul(group+1,0x9e3779b9))>>>0,dr=rng(dataSeed);
 const blocks=Math.floor(nextOpen[1]/S)-baseBlock+1,payloads=[],records=[];
 for(let j=0;j<blocks;j++){const p=Uint8Array.from({length:H},(_,i)=>mode==='zero'?0:mode==='alternating'?(i%2?0x55:0xaa):dr()&255);payloads.push(p);records.push(buildRecording(p,0x30000+16*(baseBlock+j)))}
 const states=[];let p=initial({state:1,dsv:0,level:1,frameIndex:baseBlock*B});
 for(let j=0;j<blocks*B;j++){
  states.push(p);const off=j%B*F,bytes=records[Math.floor(j/B)].subarray(off,off+F),q=next(p,bytes);
  if(j%97===0&&!eq(q,encodeFrame(p,bytes).next))throw Error('state-only oracle mismatch');
  p=q
 }states.push(p);
 const d0=3*B,d1=4*B,op0=Math.floor((nextOpen[0]-baseBlock*S)/N),op1=Math.floor((nextOpen[1]-baseBlock*S)/N);
 const replay=(state,record)=>{for(let i=0;i<B;i++)state=next(state,record.subarray(i*F,(i+1)*F));return state};
 function readOpening(state,record){
  let nextDiff=0,openingState=null,exit=null;
  for(let f=d0;f<=op1;f++){
   if(f===op0)openingState=state;
   const off=f%B*F,bytes=(f<d1?record:records[Math.floor(f/B)]).subarray(off,off+F),a=encodeFrame(state,bytes);
   if(f>=op0){const b=encodeFrame(states[f],bytes);for(let i=0;i<N;i++){const k=(baseBlock*B+f)*N+i;if(k>=nextOpen[0]&&k<=nextOpen[1]&&a.x[i]!==b.x[i])nextDiff++}}
   state=a.next;if(f+1===d1)exit=state;
  }
  return {nextDiff,openingStateEqual:eq(openingState,states[op0]),exitEqual:eq(exit,states[d1])};
 }
 for(const c of cases.filter(x=>x.group===group)){
  const optical=payloads[2].slice();optical[c.index]^=c.xor;const opticalRec=buildRecording(optical,0x30000+16*block);
  const incoming=replay(states[2*B],opticalRec),unfixed=readOpening(incoming,records[3]);
  if(unfixed.nextDiff===0)throw Error('expected unresolved pilot case');
  const cr=rng((0x5f3759df+Math.imul(group+1,0x9e3779b9)+c.trial)>>>0);
  let selected=null,attempts=0;
  for(let j=0;j<32;j++){
   attempts++;const index=cr()%H,xor=1+cr()%255,delta=recordingDelta([[index,xor]]),candidate=Uint8Array.from(records[3],(v,i)=>v^delta[i]);
   let s=replay(incoming,candidate),syncBoundary=eq(s,states[d1])?d1:null;
   if(syncBoundary===null){for(let f=d1;f<op0;f++){const off=f%B*F;s=next(s,records[Math.floor(f/B)].subarray(off,off+F));if(eq(s,states[f+1])){syncBoundary=f+1;break}}}
   if(syncBoundary===null)continue;
   const host=payloads[3].slice();host[index]^=xor;const rebuilt=buildRecording(host,0x30000+16*dummy);
   if(rebuilt.some((v,i)=>v!==candidate[i]))throw Error('delta rebuild mismatch');
   const verified=readOpening(incoming,rebuilt);
   if(verified.nextDiff!==0||!verified.openingStateEqual)throw Error('control verification mismatch');
   selected={index,xor,syncBoundaryAbsolute:baseBlock*B+syncBoundary,framesBeforeNextOpening:op0-syncBoundary,exitEqual:verified.exitEqual,verifiedNextDiff:verified.nextDiff,recordingChanged:delta.reduce((a,b)=>a+(b!==0),0)};break;
  }
  results.push({...c,mode,block,dummy,open,nextOpen,dummyRange:[dummyLo,dummyHi],incoming,baseline:states[d0],incomingMirror:mirror(incoming,states[d0]),unfixedNextDiff:unfixed.nextDiff,attempts,selected});
 }
}
return {experiment:'P03 single-byte dark ECC control pilot',model:'Same P02 local synthetic baseline. Separate complete control ECC block between two passages; first passing random legal single-byte edit among 32; state-only screen from exact oracle and full ECC/NRZI verification of selected candidate. This is not same-ECC parity steering, not full disc and not optical reconstruction.',cases:results,successes:results.filter(r=>r.selected).length,trials:results.length};
}
const report=experiment();report.elapsedMs=Date.now()-start;
const json=JSON.stringify(report,null,2)+'\n';if(process.argv[2])writeFileSync(process.argv[2],json);else process.stdout.write(json);
