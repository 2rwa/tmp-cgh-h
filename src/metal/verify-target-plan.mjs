// Independent geometry + slot oracle for custom-target plan, using actual interval binary.
import {readFileSync} from 'node:fs';
import {mt4Geometry} from '../stereo/mt4-geometry.mjs';
import {slot} from '../stereo/oracle/dvd-recording.mjs';
const [root,logPath,xArg,yArg]=process.argv.slice(2),x=Number(xArg),y=Number(yArg),g=mt4Geometry(),theta=g.at(g.arcAtRadius(40))[1],B=619008;
const bytes=readFileSync(root+'/fixture/intervals.bin');if(!bytes.length||bytes.length%16)throw Error('interval bytes');
const intervals=[];for(let i=0;i<bytes.length;i+=16){const first=Number(bytes.readBigUInt64LE(i)),last=Number(bytes.readBigUInt64LE(i+8));if(!Number.isSafeInteger(first)||!Number.isSafeInteger(last)||first>last||last>=g.total||first<0||(i&&intervals.at(-1).last>=first))throw Error('interval ordering');intervals.push({first,last})}
const point=i=>g.point(i,theta,40),findY=r=>{let lo=r.first,hi=r.last;while(lo<hi){const mid=Math.floor((lo+hi)/2);if(point(mid)[1]<y)lo=mid+1;else hi=mid}return lo};
let best=-1,err=Infinity;for(let i=0;i<intervals.length;i++){const r=intervals[i];if(r.last-r.first<30000||point(r.first)[1]>y||point(r.last)[1]<y)continue;const d=Math.abs(point(findY(r))[0]-x);if(d<err){best=i;err=d}}
if(best<27||best+29>=intervals.length||err>=.01)throw Error('no central track');
const log=readFileSync(logPath,'utf8'),lines=k=>log.split('\n').filter(s=>s.startsWith(k+' {')).map(s=>JSON.parse(s.slice(k.length+1))),plans=lines('LIB_PLAN'),centers=lines('LIB_CENTER');if(plans.length!==224||centers.length!==1||centers[0].centerInterval!==best||Math.abs(centers[0].errorMm-err)>1e-8)throw Error('center/option count mismatch');
const payload=f=>Array.from({length:91},(_,j)=>slot((f%416)*91+j)).filter(s=>s.kind==='payload').length;
let lastDark=-1,prevX=null,empty=0,moved=0,maxShift=0,span=0,firstBlock=null;
for(let row=0;row<56;row++){const ix=best-27+row,r=intervals[ix],mid=findY(r),p=point(mid),f=Math.floor(mid/1488),dark=Math.floor(r.last/B)+1,chosen=[];if(prevX!==null){const dx=p[0]-prevX;if(dx<.0006||dx>.0009)throw Error('pitch');span+=dx}prevX=p[0];if(intervals.some(a=>a.first<=(dark+1)*B-1&&a.last>=dark*B)||(dark+1)*B>intervals[ix+1].first)throw Error('dark');
for(const [option,off] of [-4,-1,1,4].entries()){const nominal=f+off;empty+=!payload(nominal);let q;for(let d=0;d<=4&&q===undefined;d++)for(const z of [nominal-d,nominal+d])if(z*1488>=r.first&&(z+1)*1488-1<=r.last&&Math.floor(z/416)<dark&&!chosen.includes(z)&&payload(z)){q=z;break}
const a=plans[row*4+option];if(q===undefined||a.row!==row||a.option!==option||a.nominal!==nominal||a.frame!==q||a.eligible!==payload(q)||a.first!==r.first||a.last!==r.last||a.dark!==dark)throw Error('C++/JS plan mismatch '+row+'/'+option);
moved+=q!==nominal;maxShift=Math.max(maxShift,Math.abs(q-nominal));chosen.push(q)}
const block=Math.floor(Math.min(...chosen)/416);if(lastDark>=block)throw Error('overlap');if(firstBlock===null)firstBlock=block;lastDark=dark;}
console.log('TARGET_PLAN_ORACLE_PASS '+JSON.stringify({target:[x,y],centerInterval:best,centerErrorMm:err,rows:56,options:224,empty,moved,maxShift,radialSpanMm:span,firstBlock,lastDarkBlock:lastDark}));
