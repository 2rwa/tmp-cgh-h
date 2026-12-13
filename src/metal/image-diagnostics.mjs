// Report fixed-scale image metrics for verified generations, no re-normalization.
import {readFileSync,writeFileSync} from 'node:fs';
const [output,...paths]=process.argv.slice(2);if(paths.length<2)throw Error('need baseline and images');
const M=96,N=2*M*M,m=JSON.parse(readFileSync('results/st01a/metrics.json'));
function read(path){const a=readFileSync(path);if(a.length!==N*8)throw Error('image size');return Float64Array.from({length:N},(_,i)=>a.readDoubleLE(i*8))}
const scale=Math.max(...read(paths[0]));if(!(scale>0))throw Error('scale');
const reports=paths.map((path,g)=>{let a=read(path);return {imageIndex:g,path,eyes:[0,1].map(e=>{let total=0,roi=0,bg=0,peak=0,pointEnergy=[0,0,0],pointPeak=[0,0,0],wrong=0;for(let y=0;y<M;y++)for(let x=0;x<M;x++){let I=a[(e*M+y)*M+x]/scale,px=(x+.5-M/2)*2.4/M,py=(y+.5-M/2)*2.4/M;if(!Number.isFinite(I)||I<0)throw Error('intensity');total+=I;peak=Math.max(peak,I);let j=m.targets[e].findIndex(p=>Math.hypot(px-p.x,py-p.y)<=.15);if(j<0){bg+=I;if(m.targets[1-e].some((p,k)=>k!==1&&Math.hypot(px-p.x,py-p.y)<=.15))wrong+=I}else{roi+=I;pointEnergy[j]+=I;pointPeak[j]=Math.max(pointPeak[j],I)}}return {total,roi,bg,roiFraction:roi/total,peak,pointEnergy,pointPeak,wrong}})}});
const result={scale,reports};writeFileSync(output,JSON.stringify(result,null,2)+'\n');console.log('IMAGE_DIAGNOSTICS '+JSON.stringify(result));
