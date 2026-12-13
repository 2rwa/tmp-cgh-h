// DVD data-frame / RS-PC model. Geometry and arithmetic cross-checked
// independently against pinned DiscImageStudio v1.6.0 in CI.
export const SECTORS=16,PAYLOAD=2048,COLS=172,ROW=182,ROWS=208,RECORDING=ROWS*ROW;
const presets=[1,0x5500,2,0x2a00,4,0x5400,8,0x2800,0x10,0x5000,0x20,0x2001,0x40,0x4002,0x80,5];
export function mask(psn){
 if(!Number.isInteger(psn)||psn<0||psn>0xffffff)throw Error('Invalid PSN');
 let s=presets[(psn>>>4)&15];return Uint8Array.from({length:PAYLOAD},()=>{const q=s&255;for(let j=0;j<8;j++)s=((s<<1)|(((s>>>14)^(s>>>10))&1))&0x7fff;return q});
}
export function gf(a,b){let p=0;while(b){if(b&1)p^=a;b>>>=1;a<<=1;if(a&256)a^=0x11d}return p}
const gen=new Map();
function generator(n){if(!gen.has(n)){let p=[1],a=1;for(let j=0;j<n;j++){const q=Array(p.length+1).fill(0);for(let i=0;i<p.length;i++){q[i]^=p[i];q[i+1]^=gf(p[i],a)}p=q;a=gf(a,2)}gen.set(n,p)}return gen.get(n)}
// Polynomial long division, independent of upstream shift-register code.
export function parity(data,n){const g=generator(n),x=new Uint8Array(data.length+n);x.set(data);for(let i=0;i<data.length;i++){const a=x[i];if(a)for(let j=0;j<g.length;j++)x[i+j]^=gf(a,g[j])}return x.slice(data.length)}
export function syndromes(code,n){let a=1;const result=[];for(let j=0;j<n;j++){let s=0;for(const v of code)s=gf(s,a)^v;result.push(s);a=gf(a,2)}return result}
export function edc(data){let r=0;for(const v of data){r^=v<<24;for(let i=0;i<8;i++)r=((r<<1)^((r>>>31)?0x80000011:0))>>>0}return r}
export function recordingIndex(i){
 if(!Number.isInteger(i)||i<0||i>=SECTORS*PAYLOAD)throw Error('Invalid payload index');
 const sector=Math.floor(i/PAYLOAD),d=12+i%PAYLOAD;
 return (sector*13+Math.floor(d/COLS))*ROW+d%COLS;
}
export function slot(i){
 if(!Number.isInteger(i)||i<0||i>=RECORDING)throw Error('Invalid recording index');
 const row=Math.floor(i/ROW),col=i%ROW,sector=Math.floor(row/13),r=row%13,d=r*COLS+col;
 if(col>=COLS)return {kind:'PI'};
 if(r===12)return {kind:'PO'};
 if(d<4)return {kind:'ID'};
 if(d<6)return {kind:'IED'};
 if(d<12)return {kind:'RSV'};
 if(d>=2060)return {kind:'EDC'};
 return {kind:'payload',index:sector*PAYLOAD+d-12};
}
export function buildRecording(payload,psn=0x30000){
 if(payload.length!==SECTORS*PAYLOAD||!Number.isInteger(psn)||psn<0||psn>0xfffff0||psn%16)throw Error('Invalid ECC block');
 // PSN is aligned: all sixteen sectors share one scrambler preset.
 const ecc=Array.from({length:ROWS},()=>new Uint8Array(ROW)),m=mask(psn);
 for(let s=0;s<SECTORS;s++){
  const f=new Uint8Array(2064),p=psn+s;f.set([0,p>>>16,(p>>>8)&255,p&255]);f.set(parity(f.slice(0,4),2),4);
  f.set(payload.slice(s*PAYLOAD,(s+1)*PAYLOAD),12);const e=edc(f.slice(0,2060));new DataView(f.buffer).setUint32(2060,e,false);
  for(let i=0;i<PAYLOAD;i++)f[i+12]^=m[i];
  for(let r=0;r<12;r++)ecc[s*12+r].set(f.slice(r*COLS,(r+1)*COLS));
 }
 for(let c=0;c<COLS;c++){const po=parity(Uint8Array.from(ecc.slice(0,192),r=>r[c]),16);for(let r=0;r<16;r++)ecc[192+r][c]=po[r]}
 for(const r of ecc)r.set(parity(r.slice(0,COLS),10),COLS);
 const out=new Uint8Array(RECORDING);for(let s=0;s<SECTORS;s++){for(let r=0;r<12;r++)out.set(ecc[s*12+r],(s*13+r)*ROW);out.set(ecc[192+s],(s*13+12)*ROW)}
 return out;
}
// Preserve every requested user-owned byte exactly. Derived bytes are not
// variables of this inverse map; unrequested user bytes retain background.
export function fitRecording(target,{offset=0,psn=0x30000,background=new Uint8Array(SECTORS*PAYLOAD)}={}){
 if(!Number.isInteger(offset)||offset<0||offset+target.length>RECORDING||background.length!==SECTORS*PAYLOAD)throw Error('Invalid target range');
 const payload=Uint8Array.from(background),m=mask(psn);
 for(let j=0;j<target.length;j++){const k=slot(offset+j);if(k.kind==='payload')payload[k.index]=target[j]^m[k.index%PAYLOAD]}
 const recording=buildRecording(payload,psn),counts={};
 for(let j=0;j<target.length;j++){const {kind}=slot(offset+j),c=counts[kind]??={total:0,mismatch:0};c.total++;if(recording[offset+j]!==target[j])c.mismatch++}
 if(counts.payload?.mismatch)throw Error('Payload reconstruction mismatch');
 return {payload,recording,counts};
}
