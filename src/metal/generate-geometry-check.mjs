// Independent geometry spot checks for every aperture interval.
import {readFileSync,writeFileSync} from 'node:fs';
import {mt4Geometry} from '../stereo/mt4-geometry.mjs';
if(process.argv.length!==4)throw Error('usage: generate-geometry-check intervals.bin output.bin');
const data=readFileSync(process.argv[2]),g=mt4Geometry();
if(!data.length||data.length%16)throw Error('invalid interval file size');
const t0=g.at(g.arcAtRadius(40))[1],out=Buffer.alloc(data.length/16*3*24);
let o=0,prev=-1;for(let i=0;i<data.length;i+=16){const a=Number(data.readBigUInt64LE(i)),b=Number(data.readBigUInt64LE(i+8));if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<=prev||b<a||b>=g.total)throw Error('invalid interval range/order');prev=b;for(const j of [a,Math.floor((a+b)/2),b]){const [x,y]=g.point(j,t0,40);out.writeBigUInt64LE(BigInt(j),o);out.writeDoubleLE(x,o+8);out.writeDoubleLE(y,o+16);o+=24}}
writeFileSync(process.argv[3],out);
