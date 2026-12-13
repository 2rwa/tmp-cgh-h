// P08 candidate library: normalized complex fields, full dense objective.
import {readFileSync,writeFileSync} from 'node:fs';
const [mode,root,original]=process.argv.slice(2),M=96,N=2*M*M,R=56,C=4;
function read(p,n){let b=readFileSync(p);if(b.length!==n*8)throw Error('length '+p);return Float64Array.from({length:n},(_,i)=>b.readDoubleLE(i*8))}
const base=read(root+'/base-render/retina-complex64.bin',N*2),scale=Math.max(...read(original+'/retina64.bin',N)),div=Math.sqrt(scale);
if(!(scale>0))throw Error('scale');
const m=JSON.parse(readFileSync('results/st01a/metrics.json')),pixels=Buffer.alloc(N*16),target=[];
for(let e=0;e<2;e++)for(let y=0;y<M;y++)for(let x=0;x<M;x++){const i=(e*M+y)*M+x,px=(x+.5-M/2)*2.4/M,py=(y+.5-M/2)*2.4/M,ds=m.targets[e].map(p=>Math.hypot(px-p.x,py-p.y)),T=ds.reduce((a,d)=>a+Math.exp(-d*d/(2*.035**2)),0),j=ds.findIndex(d=>d<=.15),wrong=j<0&&m.targets[1-e].some((p,k)=>k!==1&&Math.hypot(px-p.x,py-p.y)<=.15)?1:0;target.push(T);pixels.writeDoubleLE(T,i*16);pixels.writeInt32LE(j<0?-1:e*3+j,i*16+8);pixels.writeInt32LE(wrong,i*16+12)}
const norm=target.reduce((a,b)=>a+b*b,0),sum=target.reduce((a,b)=>a+b,0);
if(mode==='prepare'){
 const b=Buffer.alloc(base.length*8);for(let i=0;i<base.length;i++)b.writeDoubleLE(base[i]/div,i*8);writeFileSync(root+'/base64.bin',b);
 const f=Buffer.alloc(R*C*N*16),opts=[];
 for(let j=0;j<R*C;j++){const d=root+'/c'+j,p=JSON.parse(readFileSync(d+'/proposal.json')),a=read(d+'/retina-complex64.bin',N*2),metric=JSON.parse(readFileSync(d+'/metrics.json'));if(p.id!==j||p.row!==Math.floor(j/C)||p.option!==j%C||metric.directRelativeL2>=.01)throw Error('candidate invalid');opts.push({...p,directRelativeL2:metric.directRelativeL2});
 for(let i=0;i<a.length;i++)f.writeDoubleLE((a[i]-base[i])/div,(j*a.length+i)*8)}
 writeFileSync(root+'/fields64.bin',f);writeFileSync(root+'/pixels.bin',pixels);const constants=Buffer.alloc(16);constants.writeDoubleLE(norm,0);constants.writeDoubleLE(sum,8);writeFileSync(root+'/objective.bin',constants);writeFileSync(root+'/library.json',JSON.stringify({scale,norm,sum,options:opts},null,2)+'\n');console.log('LIB_FIELDS_PASS',opts.length,f.length);
}else if(mode==='merge'){
 const r=JSON.parse(readFileSync(root+'/gpu-result.json')),ids=r.bestIds;
 if(!Array.isArray(ids)||ids.length<1||ids.length>R||new Set(ids.map(i=>Math.floor(i/C))).size!==ids.length||ids.some(i=>!Number.isInteger(i)||i<0||i>=R*C))throw Error('invalid joint ids');
 const es=[],ds=[],opts=[];for(const id of ids){const d=root+'/c'+id;opts.push(JSON.parse(readFileSync(d+'/proposal.json')));for(const [name,arr] of [['edits',es],['delta',ds]]){const b=readFileSync(d+'/'+name+'.bin');if(b.length%16||!b.length)throw Error('invalid binary');for(let i=0;i<b.length;i+=16)arr.push(b.subarray(i,i+16))}}
 for(const arr of [es,ds]){arr.sort((a,b)=>Number(a.readBigUInt64LE(0)-b.readBigUInt64LE(0)));for(let i=1;i<arr.length;i++)if(arr[i].readBigUInt64LE(0)<=arr[i-1].readBigUInt64LE(0))throw Error('overlap');}
 writeFileSync(root+'/selected-edits.bin',Buffer.concat(es));writeFileSync(root+'/selected-delta.bin',Buffer.concat(ds));
 writeFileSync(root+'/selected.json',JSON.stringify({ids,edits:opts.flatMap(p=>p.edits),changedCells:ds.length,options:opts},null,2)+'\n');console.log('LIB_SELECTED '+JSON.stringify({ids,edits:opts.flatMap(p=>p.edits),changedCells:ds.length}));
}else if(mode==='verify'){
 const r=JSON.parse(readFileSync(root+'/gpu-result.json')),a=read(root+'/verified/retina64.bin',N),pred=read(root+'/predicted-normalized.bin',N).map(v=>v*scale),I=a.map(v=>v/scale),P=Array(6).fill(0);let im=0,bg=0,xt=0,diff=0,sq=0;
 for(let i=0;i<N;i++){const p=pixels.readInt32LE(i*16+8),w=pixels.readInt32LE(i*16+12),v=I[i];im+=(v-target[i])**2/norm;if(p<0)bg+=v/sum;else P[p]+=v;xt+=w*v/sum;diff+=(a[i]-pred[i])**2;sq+=a[i]**2}
 const E=[P[0]+P[1]+P[2],P[3]+P[4]+P[5]],mean=P.reduce((a,b)=>a+b,0)/6,balance=((E[0]-E[1])/sum)**2+P.reduce((a,p)=>a+((p-mean)/sum)**2,0),eff=Math.max(0,1-(E[0]+E[1])/sum)**2,loss=im+.1*bg+.1*xt+.05*balance+.05*eff,rel=Math.sqrt(diff/sq);
 const result={...r,verifiedLoss:loss,verifiedParts:{image:im,background:bg,crosstalk:xt,balance,efficiency:eff,pointEnergy:P,roiEnergy:E},retinaRelativeL2:rel,accepted:loss<r.initialLoss-1e-8&&rel<.002&&Math.abs(loss-r.bestExactLoss)<.002*Math.max(1,r.initialLoss)};
 writeFileSync(root+'/verified-result.json',JSON.stringify(result,null,2)+'\n');console.log('P08_VERIFIED '+JSON.stringify(result));if(!result.accepted)process.exitCode=4;
}else throw Error('mode');
