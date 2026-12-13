// Regression against independent recording slot oracle, no full ISO allocation.
import {readFileSync} from 'node:fs';
import {slot} from '../stereo/oracle/dvd-recording.mjs';
const [path]=process.argv.slice(2),log=readFileSync(path,'utf8'),p=log.split('\n').filter(x=>x.startsWith('LIB_PLAN {')).map(x=>JSON.parse(x.slice(9)));
if(p.length!==224)throw Error('option count');
const rows=Array.from({length:56},()=>[]),payload=f=>Array.from({length:91},(_,j)=>slot((f%416)*91+j)).filter(s=>s.kind==='payload').length;
let moved=0,empty=0,maxShift=0;
for(const x of p){if(!Number.isInteger(x.row)||x.row<0||x.row>=56||x.option!==rows[x.row].length||payload(x.frame)!==x.eligible||x.eligible<=0||x.frame*1488<x.first||(x.frame+1)*1488-1>x.last||Math.floor(x.frame/416)>=x.dark)throw Error('invalid plan');if(rows[x.row].some(r=>r.frame===x.frame))throw Error('duplicate frame');if(!payload(x.nominal))empty++;let d=Math.abs(x.frame-x.nominal);moved+=d>0;maxShift=Math.max(maxShift,d);rows[x.row].push(x)}
for(let r=1;r<56;r++)if(rows[r-1][0].dark>=Math.min(...rows[r].map(x=>Math.floor(x.frame/416))))throw Error('overlapping state support');
if(empty!==14||moved!==14||maxShift!==1)throw Error('unexpected fixed fixture result '+JSON.stringify({empty,moved,maxShift}));
console.log('LIB_PLAN_ORACLE_PASS '+JSON.stringify({rows:rows.length,options:p.length,emptyNominal:empty,moved,maxShift}));
