// Independently compare ALL packed aperture bits from full replay to proposed signed delta.
import {readFileSync} from 'node:fs';
const [oldRoot,newRoot,deltaPath]=process.argv.slice(2);
const a=readFileSync(oldRoot+'/aperture-wave.bin'),b=readFileSync(newRoot+'/aperture-wave.bin'),ds=readFileSync(deltaPath),ranges=readFileSync(oldRoot+'/fixture/intervals.bin');
if(a.length!==b.length||ds.length%16||!ds.length||ranges.length%16)throw Error('invalid wave/delta length');
let ix=0,off=0,lo=Number(ranges.readBigUInt64LE(0)),hi=Number(ranges.readBigUInt64LE(8)),prev=-1;
for(let i=0;i<ds.length;i+=16){const c=Number(ds.readBigUInt64LE(i)),s=ds.readInt32LE(i+8);if(c<=prev||![-1,1].includes(s))throw Error('delta ordering/sign');prev=c;
while(c>hi){off+=hi-lo+1;ix+=16;if(ix>=ranges.length)throw Error('outside');lo=Number(ranges.readBigUInt64LE(ix));hi=Number(ranges.readBigUInt64LE(ix+8))}
if(c<lo)throw Error('outside');const k=off+c-lo,old=(a[Math.floor(k/8)]>>(k%8))&1;if(old+s<0||old+s>1)throw Error('sign');a[Math.floor(k/8)]^=1<<(k%8)}
if(!a.equals(b))throw Error('full replay differs from exact proposed delta');
console.log('FULL_WAVE_DELTA_PASS',ds.length/16,'changed cells',a.length,'packed bytes');
