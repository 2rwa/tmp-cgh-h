import {T,SECTOR,frame} from './efmplus-frame-core.mjs';
export {T};
export const FRAME_BYTES=91,FRAME_T=1488;
export function initial({state=1,dsv=0,level=1,frameIndex=0}={}){
 if(!Number.isInteger(state)||state<1||state>4||!Number.isSafeInteger(dsv)||![1,-1].includes(level)||!Number.isSafeInteger(frameIndex)||frameIndex<0)throw Error('Invalid initial state');
 return {st:state,d:dsv,l:level,index:frameIndex};
}
export function stateKey(p){return [p.st,p.d,p.l,p.index%26].join('/')}
export function encodeFrame(p,bytes,tie='first'){
 initial({state:p.st,dsv:p.d,level:p.l,frameIndex:p.index});
 if(!['first','second'].includes(tie)||bytes.length!==91||Array.from(bytes).some(v=>!Number.isInteger(v)||v<0||v>255))throw Error('Invalid frame input');
 const f=frame(p,SECTOR[p.index%26],bytes,0,tie,false);
 const x=new Float64Array(FRAME_T);let pos=0,level=p.l,sum=0;
 for(const w of [f.sw,...f.words])for(let b=w.n-1;b>=0;b--){if((w.bits>>>b)&1)level=-level;x[pos++]=level;sum+=level}
 if(pos!==FRAME_T||level!==f.end.l||p.d+sum!==f.end.d)throw Error('Frame accounting mismatch');
 return {x,next:{st:f.end.st,d:f.end.d,l:f.end.l,index:p.index+1},sum,sync:f.sw.bits,tail:f.end.tail};
}
export function patternBytes(q){
 if(!Number.isInteger(q)||q<0||q>65535)throw Error('Invalid Q');
 return Uint8Array.from({length:91},(_,i)=>i%2?q&255:q>>8);
}
export function encodeFrames(qs,p=initial(),tie='first'){
 const x=new Float64Array(qs.length*FRAME_T),states=[p];
 for(let i=0;i<qs.length;i++){const f=encodeFrame(p,patternBytes(qs[i]),tie);x.set(f.x,i*FRAME_T);p=f.next;states.push(p)}
 return {x,states};
}
