// Independent two-objective verification on raw intensities, common G0 scale.
import {readFileSync,writeFileSync} from 'node:fs';
const [root,original,branch]=process.argv.slice(2),M=96,N=2*M*M;
if(!['legacy','focus'].includes(branch))throw Error('branch');
function read(p,n=N){const b=readFileSync(p);if(b.length!==n*8)throw Error('length '+p);return Float64Array.from({length:n},(_,i)=>b.readDoubleLE(i*8))}
const scale=Math.max(...read(original+'/retina64.bin')),base=read(root+'/base-render/retina64.bin'),actual=read(root+'/verified/retina64.bin'),pred=read(root+'/predicted-normalized.bin').map(v=>v*scale);
const pix=readFileSync(root+'/pixels.bin'),obj=read(root+'/objective.bin',2);if(pix.length!==16*N||!(scale>0))throw Error('pixel dimensions');
function stats(a){const core=Array(6).fill(0),pointEnergy=Array(6).fill(0),pointPeak=Array(6).fill(0),bg=[0,0],wrong=[0,0],bgPeak=[0,0],bgN=[0,0];let im=0;for(let i=0;i<N;i++){const v=a[i]/scale,e=Math.floor(i/(N/2)),r=pix.readInt32LE(i*16+8),t=pix.readDoubleLE(i*16);if(!Number.isFinite(v)||v<0)throw Error('invalid intensity');im+=(v-t)**2;if(r<0){bg[e]+=v;bgN[e]++;bgPeak[e]=Math.max(bgPeak[e],v)}else{core[r]+=v*t;pointEnergy[r]+=v;pointPeak[r]=Math.max(pointPeak[r],v)}if(pix.readInt32LE(i*16+12))wrong[e]+=v}
const E=[pointEnergy[0]+pointEnergy[1]+pointEnergy[2],pointEnergy[3]+pointEnergy[4]+pointEnergy[5]],sum=E[0]+E[1],mean=sum/6,balance=((E[0]-E[1])/obj[1])**2+pointEnergy.reduce((a,v)=>a+((v-mean)/obj[1])**2,0),eff=Math.max(0,1-sum/obj[1])**2;
return {core,pointEnergy,pointPeak,bg,bgPeak,bgMean:bg.map((v,e)=>v/bgN[e]),wrong,roiFraction:E.map((v,e)=>v/(v+bg[e])),oldLoss:im/obj[0]+.1*(bg[0]+bg[1]+wrong[0]+wrong[1])/obj[1]+.05*(balance+eff)}}
const ref=stats(base);function focus(s){const d=s.core.map((v,j)=>-Math.log((v/ref.core[j]+.01)/1.01));return d.reduce((a,b)=>a+b,0)/6+.5*Math.max(...d)+.125*(s.bg[0]/ref.bg[0]+s.bg[1]/ref.bg[1])+.05*(s.wrong[0]/ref.wrong[0]+s.wrong[1]/ref.wrong[1])}
function metrics(s){return {...s,focusLoss:focus(s),coreRatio:s.core.map((v,j)=>v/ref.core[j]),pointPeakToBgPeak:s.pointPeak.map((v,j)=>v/s.bgPeak[Math.floor(j/3)])}}
const before=metrics(ref),after=metrics(stats(actual)),predicted=metrics(stats(pred)),key=branch==='legacy'?'oldLoss':'focusLoss',gpu=JSON.parse(readFileSync(root+'/gpu-result.json'));let diff=0,n=0;for(let i=0;i<N;i++){diff+=(actual[i]-pred[i])**2;n+=actual[i]**2}
const rel=Math.sqrt(diff/n),pass=Math.abs(before[key]-gpu.initialLoss)<1e-7&&Math.abs(predicted[key]-gpu.bestExactLoss)<1e-7&&after[key]<before[key]-1e-8&&Math.abs(after[key]-predicted[key])<.002*Math.max(1,Math.abs(before[key]))&&rel<.002;
const result={branch,scale,before,predicted,after,retinaRelativeL2:rel,verified:pass,gpu};writeFileSync(root+'/objective-comparison.json',JSON.stringify(result,null,2)+'\n');console.log('OBJECTIVE_COMPARISON '+JSON.stringify(result));if(!pass)process.exitCode=4;
