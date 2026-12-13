// Generate exact independent JS oracle fixtures as binary records.
// 65536 repeated two-byte patterns + 26*4*2*2*6 diverse entrance cases +
// chronological legal ECC frames. No browser.
import {writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {table,sync} from '../stereo/oracle/efmplus-frame-core.mjs';
import {encodeFrame,initial,patternBytes} from '../stereo/oracle/efmplus-frame.mjs';
import {buildRecording} from '../stereo/oracle/dvd-recording.mjs';
const out=process.argv[2]||'metal-fixture',count=Number(process.argv[3]||65536);
if(!Number.isInteger(count)||count<1||count>65536)throw Error('invalid Q count');mkdirSync(out,{recursive:true});
const words=[...table,...sync.flat(2)],tb=Buffer.alloc(words.length*28);
for(let i=0;i<words.length;i++){const w=words[i],j=i*28;tb.writeUInt32LE(w.bits>>>0,j);tb.writeUInt32LE(w.n,j+4);[w.st,w.flip,w.ds,w.lead,w.tail].forEach((v,k)=>tb.writeInt32LE(v,j+8+4*k))}
writeFileSync(join(out,'table.bin'),tb);
let seed=0x6f2ab891;function rnd(){seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return seed>>>0}
const inputs=[],outputs=[];let fallbackCases=0;
function add(p,bytes,tie){
 const a=Buffer.alloc(112),b=Buffer.alloc(220);a.set(bytes);a.writeInt32LE(p.st,92);a.writeInt32LE(p.d,96);a.writeInt32LE(p.l,100);a.writeUInt32LE(p.index,104);a.writeUInt32LE(tie,108);
 const r=encodeFrame(p,bytes,tie?'second':'first');for(let i=0;i<1488;i++)if(r.x[i]>0){const k=(i>>>5)*4; b.writeUInt32LE((b.readUInt32LE(k)|(1<<(i&31)))>>>0,k)}
 [r.next.st,r.next.d,r.next.l,r.tail,r.sum].forEach((v,j)=>b.writeInt32LE(v,188+j*4));b.writeUInt32LE(r.next.index,208);b.writeUInt32LE(r.sync>>>0,212);b.writeUInt32LE(0,216);inputs.push(a);outputs.push(b);return r.next
}
for(let q=0;q<count;q++)add(initial({state:1,dsv:0,level:1,frameIndex:20250954}),patternBytes(q),0);
for(let cat=0;cat<26;cat++)for(let st=1;st<=4;st++)for(const level of [-1,1])for(let tie=0;tie<2;tie++)for(const dsv of [-130,-64,-1,0,63,129]){
 add(initial({state:st,dsv,level,frameIndex:cat}),Uint8Array.from({length:91},()=>rnd()&255),tie);
}
for(let tie=0;tie<2;tie++){let p=initial();for(let block=0;block<3;block++){const host=Uint8Array.from({length:32768},(_,i)=>block===0?0:block===1?rnd()&255:(i%2?0x55:0xaa)),rec=buildRecording(host,0x30000+16*block);for(let j=0;j<416;j++)p=add(p,rec.subarray(j*91,(j+1)*91),tie)}}
writeFileSync(join(out,'inputs.bin'),Buffer.concat(inputs));writeFileSync(join(out,'expected.bin'),Buffer.concat(outputs));
const meta={cases:inputs.length,qCount:count,entranceCases:26*4*2*2*6,legalChronologicalFrames:2*3*416,wordCount:words.length,inputBytes:112,outputBytes:220,seed:'0x6f2ab891',reference:'efmplus-frame.mjs, both tie modes'};
writeFileSync(join(out,'meta.json'),JSON.stringify(meta,null,2)+'\n');console.log(JSON.stringify(meta));
