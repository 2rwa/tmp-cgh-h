// Reproduce the three numerical diagnostics from Muse/Gemini review.
// Usage: node src/stereo/st01c-review-diagnostics.mjs [output.json]
import {writeFileSync} from 'node:fs';
import {recordingDelta} from './oracle/recording-delta.mjs';
import {slot} from './oracle/dvd-recording.mjs';
import {encodeFrame,initial} from './oracle/efmplus-frame.mjs';
import {mt4Geometry} from './mt4-geometry.mjs';
function rng(seed){return ()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0}}
export function ecc(){
 const rnd=rng(0x7219e7ab),counts=[],frames=[],spans=[],categories={};
 for(let i=0;i<1000;i++){
  const d=recordingDelta([[rnd()%32768,1+rnd()%255]]);let n=0,first=-1,last=-1;const fs=new Set();
  for(let j=0;j<d.length;j++)if(d[j]){n++;if(first<0)first=j;last=j;fs.add(Math.floor(j/91));const k=slot(j).kind;categories[k]=(categories[k]||0)+1}
  counts.push(n);frames.push(fs.size);spans.push(Math.floor(last/91)-Math.floor(first/91)+1)
 }
 const stat=a=>{a.sort((x,y)=>x-y);return {min:a[0],p50:a[499],p95:a[949],max:a[999],mean:a.reduce((x,y)=>x+y,0)/a.length}};
 return {seed:'0x7219e7ab',trials:1000,changedBytes:stat(counts),changedFrames:stat(frames),spanFrames:stat(spans),categories};
}
export function mirrors(){
 const rnd=rng(0x7bd1781a);let mirrored=0,broken=0,firstBreak=[];
 for(let i=0;i<32;i++){
  let p=initial({state:1+rnd()%4,dsv:(rnd()%129)-64,level:1,frameIndex:rnd()%26}),q={...p,d:-p.d,l:-p.l},n=0;
  for(;n<256;n++){
   const b=Uint8Array.from({length:91},()=>rnd()&255),a=encodeFrame(p,b),c=encodeFrame(q,b);
   if(a.next.st!==c.next.st||a.next.d!==-c.next.d||a.next.l!==-c.next.l||a.x.some((v,k)=>v!==-c.x[k]))break;
   p=a.next;q=c.next
  }
  if(n===256)mirrored++;else broken++;firstBreak.push(n)
 }
 return {seed:'0x7bd1781a',trials:32,framesPerTrial:256,mirrored,broken,firstBreak,caveat:'constructed mirror entrance, not host edit probability'};
}
export function aperture(){
 const geom=mt4Geometry(),R=40,t0=geom.at(geom.arcAtRadius(R))[1],TAU=2*Math.PI;
 const coords=(turn,a)=>{const [r]=geom.at(geom.arcAtAngle(t0+turn*TAU+a));return [(r-R)-2*r*Math.sin(a/2)**2,r*Math.sin(a)]};
 const bisect=(fn,lo,hi,inc)=>{for(let k=0;k<38;k++){let mid=(lo+hi)/2;if((fn(mid)<0)===inc)lo=mid;else hi=mid}return (lo+hi)/2};
 let cells=0,turns=0,segments=0,maxS=0,maxB=0,blocks=new Set,sect=new Set,firstK=Infinity,lastK=0,maxLen=0;
 for(let t=-3500;t<=3500;t++){
  let l=bisect(a=>coords(t,a)[1]+2.5,-.08,.08,true),h=bisect(a=>coords(t,a)[1]-2.5,-.08,.08,true),a=l,b=h;
  for(let i=0;i<36;i++){let u=(2*a+b)/3,v=(a+2*b)/3;if(coords(t,u)[0]<coords(t,v)[0])a=u;else b=v}
  let peak=(a+b)/2,intervals=[];
  for(const [u,v,inc] of [[l,peak,true],[peak,h,false]]){
   const x1=coords(t,u)[0],x2=coords(t,v)[0];if(Math.max(x1,x2)<-2.5||Math.min(x1,x2)>2.5)continue;
   let low=u,high=v;
   if(inc){if(x1< -2.5)low=bisect(z=>coords(t,z)[0]+2.5,u,v,true);if(x2>2.5)high=bisect(z=>coords(t,z)[0]-2.5,u,v,true)}
   else{if(x1>2.5)low=bisect(z=>coords(t,z)[0]-2.5,u,v,false);if(x2< -2.5)high=bisect(z=>coords(t,z)[0]+2.5,u,v,false)}
   if(high>=low)intervals.push(geom.rowRange(t0,t,low,high))
  }
  if(intervals.length===2&&intervals[1][0]<=intervals[0][1]+1)intervals=[[intervals[0][0],Math.max(intervals[0][1],intervals[1][1])]];
  let rowS=new Set,rowB=new Set,rowN=0;
  for(const [lo,hi] of intervals){
   if(hi<lo)continue;segments++;rowN+=hi-lo+1;cells+=hi-lo+1;firstK=Math.min(firstK,lo);lastK=Math.max(lastK,hi);
   for(let s=Math.floor(lo/38688);s<=Math.floor(hi/38688);s++){rowS.add(s);sect.add(s)}
   for(let b=Math.floor(lo/619008);b<=Math.floor(hi/619008);b++){rowB.add(b);blocks.add(b)}
  }
  if(rowN){turns++;maxS=Math.max(maxS,rowS.size);maxB=Math.max(maxB,rowB.size);maxLen=Math.max(maxLen,rowN)}
 }
 return {radiusMm:40,apertureMm:5,turns,segments,cells,maxRowSectors:maxS,maxRowBlocks:maxB,uniqueSectors:sect.size,uniqueBlocks:blocks.size,hostSupportMiB:blocks.size/32,spanBlocks:Math.floor(lastK/619008)-Math.floor(firstK/619008)+1,spanMiB:(Math.floor(lastK/619008)-Math.floor(firstK/619008)+1)/32,maxRowLengthMm:maxLen*geom.T};
}
const report={date:'2026-12-13 JST',kind:'conversation calculations; not hardware',source:'bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474',ecc:ecc(),geometry:aperture(),mirror:mirrors()};
const json=JSON.stringify(report,null,2)+'\n';
if(process.argv[2])writeFileSync(process.argv[2],json);else process.stdout.write(json);
