// P02 exact CPU oracle: legal host edits, chronological suffix replay.
// No browser/GPU required for reference diagnostics. Native Metal will be checked against this.
import {writeFileSync,appendFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {performance} from 'node:perf_hooks';
import {buildRecording,slot,RECORDING} from './oracle/dvd-recording.mjs';
import {recordingDelta} from './oracle/recording-delta.mjs';
import {encodeFrame,initial} from './oracle/efmplus-frame.mjs';
import {mt4Geometry} from './mt4-geometry.mjs';
const out=resolve(process.argv[2]||'results/st01c-preflight/p02-local');
const count=Number(process.argv[3]||1000),cap=Number(process.argv[4]||4096);
if(!Number.isSafeInteger(count)||count<4||count%4||!Number.isSafeInteger(cap)||cap<1500)throw Error('trials multiple of four; suffix cap >=1500');
mkdirSync(out,{recursive:true});
const raw=join(out,'trials.jsonl');writeFileSync(raw,'');
const N=1488,B=416,S=619008,H=32768,F=91;
const geom=mt4Geometry(),R=40,theta0=geom.at(geom.arcAtRadius(R))[1];
const eq=(a,b)=>a.st===b.st&&a.d===b.d&&a.l===b.l&&a.index===b.index;
const mirror=(a,b)=>a.st===b.st&&a.d===-b.d&&a.l===-b.l&&a.index===b.index;
function rng(seed){return ()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0}}
function opening(turn){
 const theta=theta0+turn*2*Math.PI;
 const xy=a=>{const [r]=geom.at(geom.arcAtAngle(theta+a));return [(r-R)-2*r*Math.sin(a/2)**2,r*Math.sin(a)]};
 function root(y){let lo=-.08,hi=.08;for(let i=0;i<48;i++){const a=(lo+hi)/2;if(xy(a)[1]<y)lo=a;else hi=a}return (lo+hi)/2}
 const a=root(-2.5),b=root(2.5);if(Math.max(Math.abs(xy(a)[0]),Math.abs(xy(0)[0]),Math.abs(xy(b)[0]))>=2.5)throw Error('central fixture not full width');
 return geom.rowRange(theta0,turn,a,b);
}
const quant=(a)=>{if(!a.length)return null;const s=a.slice().sort((x,y)=>x-y),n=s.length;return {n,min:s[0],p50:s[Math.ceil(n*.5)-1],p95:s[Math.ceil(n*.95)-1],max:s[n-1],mean:s.reduce((a,b)=>a+b,0)/n}};
const rows=[],t0=performance.now(),configs=[];
for(let group=0;group<4;group++){
 const turn=[-100,-1,0,100][group],open=opening(turn),nextOpen=opening(turn+1),block=Math.floor(((open[0]+open[1])/2)/S),baseBlock=block-2,blocks=3+Math.ceil((cap+B)/B)+2,frames=blocks*B;
 const dataSeed=(0x7bd1781a+Math.imul(group+1,0x9e3779b9))>>>0,editSeed=(0x7219e7ab+Math.imul(group,0x6d2b79f5))>>>0,dataRng=rng(dataSeed),editRng=rng(editSeed);
 const mode=['zero','random','random','alternating'][group],payloads=[],records=[];
 for(let j=0;j<blocks;j++){
  const p=Uint8Array.from({length:H},(_,i)=>mode==='zero'?0:mode==='alternating'?(i%2?0x55:0xaa):dataRng()&255);
  payloads.push(p);records.push(buildRecording(p,0x30000+16*(baseBlock+j)));
 }
 const states=[],wave=new Int8Array(frames*N);
 // Local synthetic entry two blocks before target, then exact prefix replay.
 // This is not the actual block-0-to-R40 entry of a full ISO.
 let state=initial({state:1,dsv:0,level:1,frameIndex:baseBlock*B});
 for(let f=0;f<frames;f++){states.push(state);const off=(f%B)*F,r=encodeFrame(state,records[Math.floor(f/B)].subarray(off,off+F));wave.set(r.x,f*N);state=r.next}states.push(state);
 const nextLo=nextOpen[0]-baseBlock*S,nextHi=nextOpen[1]-baseBlock*S,nextEntryFrame=Math.floor(nextLo/N);
 configs.push({group,mode,turn,open,nextOpen,block,baseBlock,blocks,dataSeed,editSeed,entrance:states[2*B],nextEntryFrameAbsolute:nextEntryFrame+baseBlock*B});
 for(let n=0;n<count/4;n++){
  const start=performance.now(),index=editRng()%H,xor=1+editRng()%255,edits=[[index,xor]],d=recordingDelta(edits),p=payloads[2].slice();p[index]^=xor;
  const rec=buildRecording(p,0x30000+16*block),old=records[2];let nb=0,first=-1,last=-1;const changed=new Set;
  for(let i=0;i<RECORDING;i++){if((old[i]^rec[i])!==d[i])throw Error('ECC delta mismatch');if(d[i]){if(first<0)first=i;last=i;nb++;changed.add(Math.floor(i/F))}}
  if(first<0||nb>265)throw Error('invalid ECC support');
  const firstF=2*B+Math.floor(first/F),lastF=2*B+Math.floor(last/F),stop=Math.min(frames-1,lastF+cap),eccMs=performance.now()-start;
  let s=states[firstF],diff=0,firstDiff=-1,lastDiff=-1,firstMirror=null,mirrorAfterLast=null,sync=null,nextEntry=null,nextDiff=0,processed=0,endBoundary=firstF;
  const replayStart=performance.now();
  for(let f=firstF;f<=stop;f++){
   if(f===nextEntryFrame)nextEntry=eq(s,states[f])?'equal':mirror(s,states[f])?'mirror':'different';
   const off=f%B*F,bytes=(Math.floor(f/B)===2?rec:records[Math.floor(f/B)]).subarray(off,off+F);
   const r=encodeFrame(s,bytes);
   for(let i=0;i<N;i++)if(r.x[i]!==wave[f*N+i]){const z=f*N+i;diff++;if(firstDiff<0)firstDiff=z;lastDiff=z;if(z>=nextLo&&z<=nextHi)nextDiff++}
   s=r.next;processed++;endBoundary=f+1;
   if(mirror(s,states[f+1])){if(firstMirror===null)firstMirror=f+1-firstF;if(f>=lastF&&mirrorAfterLast===null)mirrorAfterLast=f-lastF}
   if(f>=lastF&&eq(s,states[f+1])){sync=f-lastF;if(nextEntry===null&&f+1<=nextEntryFrame)nextEntry='equal';break}
  }
  const nextKnown=sync!==null||endBoundary*N>nextHi;
  const replayMs=performance.now()-replayStart;
  const row={group,mode,trial:n,index,xor,changedBytes:nb,changedFrames:changed.size,recordingSpanFrames:lastF-firstF+1,firstChangedFrame:firstF+baseBlock*B,lastChangedFrame:lastF+baseBlock*B,processedFrames:processed,Ldiff:diff,Lspan:firstDiff<0?0:lastDiff-firstDiff+1,Lsync:sync,censored:sync===null,suffixFramesObserved:Math.max(0,endBoundary-lastF-1),firstMirrorBoundaryFromStart:firstMirror,firstMirrorAfterLast:mirrorAfterLast,endMirror:mirror(s,states[endBoundary]),nextEntry,nextOpenDiff:nextKnown?nextDiff:null,eccMs,replayMs,totalMs:performance.now()-start};
  rows.push(row);appendFileSync(raw,JSON.stringify(row)+'\n');
  if((n+1)%25===0||n+1===count/4)console.log('P02_PROGRESS',JSON.stringify({group,completed:rows.length,total:count,elapsedMs:performance.now()-t0}));
 }
}
function summarize(rs){
 const syn=rs.filter(x=>!x.censored);
 return {trials:rs.length,changedBytes:quant(rs.map(x=>x.changedBytes)),changedFrames:quant(rs.map(x=>x.changedFrames)),recordingSpanFrames:quant(rs.map(x=>x.recordingSpanFrames)),processedFrames:quant(rs.map(x=>x.processedFrames)),LdiffObserved:quant(rs.map(x=>x.Ldiff)),LspanObserved:quant(rs.map(x=>x.Lspan)),LsyncCompleteOnly:quant(syn.map(x=>x.Lsync)),censored:rs.length-syn.length,mirrorAfterLast:rs.filter(x=>x.firstMirrorAfterLast!==null).length,endMirror:rs.filter(x=>x.endMirror).length,moreThan1267:rs.filter(x=>x.censored||x.Lsync>1267).length,nextEntryDifferent:rs.filter(x=>x.nextEntry==='different').length,nextEntryMirror:rs.filter(x=>x.nextEntry==='mirror').length,nextEntryUnknown:rs.filter(x=>x.nextEntry===null).length,nextOpeningChanged:rs.filter(x=>x.nextOpenDiff!==null&&x.nextOpenDiff>0).length,nextOpeningUnknown:rs.filter(x=>x.nextOpenDiff===null).length,eccMs:quant(rs.map(x=>x.eccMs)),replayMs:quant(rs.map(x=>x.replayMs)),totalMs:quant(rs.map(x=>x.totalMs))};
}
const summary={experiment:'P02 legal host single-byte XOR edit / CPU exact oracle',caveat:'Local synthetic entry two blocks before target; exact chronological local prefix, not whole disc prefix. Mixed initial payload types. No optical score; observed Ldiff/Lspan are lower bounds for censored trials. Complete-only sync quantiles exclude censored; report censor count separately.',seedConfigs:configs,trials:count,suffixCapFrames:cap,all:summarize(rows),byGroup:configs.map(c=>({group:c.group,mode:c.mode,...summarize(rows.filter(r=>r.group===c.group))})),elapsedMs:performance.now()-t0};
writeFileSync(join(out,'summary.json'),JSON.stringify(summary,null,2)+'\n');
console.log('P02_SUMMARY '+JSON.stringify(summary));
