// Reproducible aperture intervals and independent native ECC/chain fixture.
import {writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {table,sync} from '../stereo/oracle/efmplus-frame-core.mjs';
import {encodeFrame,initial} from '../stereo/oracle/efmplus-frame.mjs';
import {buildRecording} from '../stereo/oracle/dvd-recording.mjs';
import {mt4Geometry} from '../stereo/mt4-geometry.mjs';
const out=process.argv[2];if(!out)throw Error('output');mkdirSync(out,{recursive:true});
const words=[...table,...sync.flat(2)],tb=Buffer.alloc(words.length*28);
words.forEach((w,i)=>{const j=i*28;tb.writeUInt32LE(w.bits>>>0,j);tb.writeUInt32LE(w.n,j+4);[w.st,w.flip,w.ds,w.lead,w.tail].forEach((v,k)=>tb.writeInt32LE(v,j+8+4*k))});
writeFileSync(join(out,'table.bin'),tb);
let seed=0x6f2ab891;function rnd(){seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0}
const hosts=[],records=[],checkpoints=[];let p=initial();
for(let b=0;b<32;b++){const h=Uint8Array.from({length:32768},(_,i)=>b===0?0:b===1?255:b===2?(i%2?0x55:0xaa):rnd()&255),r=buildRecording(h,0x30000+16*b);hosts.push(h);records.push(r);for(let j=0;j<416;j++){const q=encodeFrame(p,r.subarray(j*91,(j+1)*91));const z=Buffer.alloc(16);z.writeInt32LE(q.next.st,0);z.writeInt32LE(q.next.d,4);z.writeInt32LE(q.next.l,8);z.writeUInt32LE(q.next.index,12);checkpoints.push(z);p=q.next}}
writeFileSync(join(out,'test-host.bin'),Buffer.concat(hosts));writeFileSync(join(out,'test-record.bin'),Buffer.concat(records));writeFileSync(join(out,'test-state.bin'),Buffer.concat(checkpoints));
// Exact numerical aperture intervals in MT4 model; same geometry method as review.
const g=mt4Geometry(),R=40,t0=g.at(g.arcAtRadius(R))[1],xy=(t,a)=>{const [r]=g.at(g.arcAtAngle(t0+t*2*Math.PI+a));return [(r-R)-2*r*Math.sin(a/2)**2,r*Math.sin(a)]};
function bisect(fn,lo,hi,inc){for(let k=0;k<48;k++){let m=(lo+hi)/2;if((fn(m)<0)===inc)lo=m;else hi=m}return (lo+hi)/2}
const intervals=[];
for(let t=-3500;t<=3500;t++){
 const l=bisect(a=>xy(t,a)[1]+2.5,-.08,.08,true),h=bisect(a=>xy(t,a)[1]-2.5,-.08,.08,true);
 let a=l,b=h;for(let i=0;i<48;i++){let u=(2*a+b)/3,v=(a+2*b)/3;if(xy(t,u)[0]<xy(t,v)[0])a=u;else b=v}
 const peak=(a+b)/2,rs=[];
 for(const [u,v,inc] of [[l,peak,true],[peak,h,false]]){const x1=xy(t,u)[0],x2=xy(t,v)[0];if(Math.max(x1,x2)<-2.5||Math.min(x1,x2)>2.5)continue;let lo=u,hi=v;if(inc){if(x1< -2.5)lo=bisect(z=>xy(t,z)[0]+2.5,u,v,true);if(x2>2.5)hi=bisect(z=>xy(t,z)[0]-2.5,u,v,true)}else{if(x1>2.5)lo=bisect(z=>xy(t,z)[0]-2.5,u,v,false);if(x2< -2.5)hi=bisect(z=>xy(t,z)[0]+2.5,u,v,false)}if(hi>=lo){const [first,last]=g.rowRange(t0,t,lo,hi);if(last>=first)rs.push([first,last])}}
 if(rs.length===2&&rs[1][0]<=rs[0][1]+1)rs.splice(0,2,[rs[0][0],Math.max(rs[0][1],rs[1][1])]);
 for(const [first,last] of rs)intervals.push({first,last,turn:t});
}
const ib=Buffer.alloc(intervals.length*16);intervals.forEach((r,i)=>{ib.writeBigUInt64LE(BigInt(r.first),i*16);ib.writeBigUInt64LE(BigInt(r.last),i*16+8)});
writeFileSync(join(out,'intervals.bin'),ib);
const meta={radiusMm:R,theta0:t0,apertureMm:5,intervals:intervals.length,turns:new Set(intervals.map(x=>x.turn)).size,cells:intervals.reduce((n,x)=>n+x.last-x.first+1,0),firstChannel:intervals[0].first,lastChannel:intervals.at(-1).last,fixtureBlocks:32};
writeFileSync(join(out,'geometry.json'),JSON.stringify(meta,null,2)+'\n');console.log('ISO_GEOMETRY '+JSON.stringify(meta));
