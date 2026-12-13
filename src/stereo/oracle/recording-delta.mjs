// Extracted from 2rwa/tmp-cgh@bbaa86e18c3b0e81d68f9b3b3d76b0e32f2a6474:src/cgh09-parity.mjs
import {ROW,COLS,SECTORS,PAYLOAD,RECORDING,recordingIndex,parity,edc} from './dvd-recording.mjs';
// XOR difference of recording bytes for sparse host edits. Scrambling and
// fixed headers cancel. The EDC is linear over GF(2), RS over GF(256).
export function recordingDelta(edits){
 const out=new Uint8Array(RECORDING),sectors=new Map(),rows=new Set(),cols=new Set();
 for(const [i,v] of edits){
  if(!Number.isInteger(i)||i<0||i>=SECTORS*PAYLOAD||!Number.isInteger(v)||v<0||v>255)throw Error('Invalid edit');
  const s=Math.floor(i/PAYLOAD),a=sectors.get(s)??new Uint8Array(2060);
  a[12+i%PAYLOAD]^=v;sectors.set(s,a);
  const r=recordingIndex(i);out[r]^=v;rows.add(Math.floor(r/ROW));cols.add(r%ROW);
 }
 for(const [s,a] of sectors){
  const d=edc(a),r=s*13+11;
  for(let j=0;j<4;j++){const c=168+j;out[r*ROW+c]=(d>>>(24-8*j))&255;cols.add(c)}
  rows.add(r);
 }
 for(const c of cols){
  const p=parity(Uint8Array.from({length:192},(_,i)=>out[(Math.floor(i/12)*13+i%12)*ROW+c]),16);
  for(let s=0;s<16;s++){const r=s*13+12;out[r*ROW+c]=p[s];rows.add(r)}
 }
 for(const r of rows)out.set(parity(out.subarray(r*ROW,r*ROW+COLS),10),r*ROW+COLS);
 return out;
}
