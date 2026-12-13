// Independent JS oracle: endpoints, random whole-disc and aperture-range points.
import {writeFileSync} from 'node:fs';
import {mt4Geometry} from '../stereo/mt4-geometry.mjs';
if(process.argv.length!==3)throw Error('usage: generate-mt4-regression output.bin');
const g=mt4Geometry(),theta=g.at(g.arcAtRadius(40))[1],indices=[0,1,2,g.total-3,g.total-2,g.total-1];
let seed=0x8173ad41;function rnd(){seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0}
function uniform(){return (rnd()*2097152+(rnd()>>>11))/9007199254740992}
for(let i=0;i<20000;i++)indices.push(Math.floor(uniform()*g.total));
for(let i=0;i<20000;i++)indices.push(26329523787+Math.floor(uniform()*(39220730494-26329523787+1)));
const out=Buffer.alloc(indices.length*24);
for(let i=0;i<indices.length;i++){const j=indices[i],[x,y]=g.point(j,theta,40);out.writeBigUInt64LE(BigInt(j),i*24);out.writeDoubleLE(x,i*24+8);out.writeDoubleLE(y,i*24+16)}
writeFileSync(process.argv[2],out);
