// Reverse only the verified, nonoverlapping patch, after full replay.
import {readFileSync,writeFileSync} from 'node:fs';
const [input,output]=process.argv.slice(2),b=readFileSync(input);if(!b.length||b.length%16)throw Error('patch length');let prev=-1n;for(let i=0;i<b.length;i+=16){const off=b.readBigUInt64LE(i),a=b.readUInt32LE(i+8),z=b.readUInt32LE(i+12);if(off<=prev||a>255||z>255||a===z)throw Error('invalid patch');prev=off;b.writeUInt32LE(z,i+8);b.writeUInt32LE(a,i+12)}writeFileSync(output,b);
