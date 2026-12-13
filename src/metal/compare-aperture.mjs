// CPU Float64 convergence comparison, fixed common display scale; raw images remain on runner.
import {readFileSync,writeFileSync} from 'node:fs';
const [a,b,out]=process.argv.slice(2);if(!out)throw Error('usage: coarse fine out');
function read(p){const x=readFileSync(p);if(x.length%8)throw Error('alignment');return Float64Array.from({length:x.length/8},(_,i)=>x.readDoubleLE(i*8))}
const meta=p=>JSON.parse(readFileSync(p+'/metrics.json')),A=meta(a),B=meta(b),pa=read(a+'/pupil64.bin'),pb=read(b+'/pupil64.bin'),ia=read(a+'/retina64.bin'),ib=read(b+'/retina64.bin');
function rel(x,y){if(x.length!==y.length)throw Error('length');let e=0,n=0;for(let i=0;i<x.length;i++){e+=(x[i]-y[i])**2;n+=y[i]**2}return Math.sqrt(e/n)}
const report={coarse:A,fine:B,pupilRelativeL2:rel(pa,pb),retinaRelativeL2:rel(ia,ib),model:'5mm square mask, 0/1 point-cell reflectivity, 650nm plane wave 25deg, finite-distance RS1 tile-linear pupil phase/cubic gridding, circular tilted pupil, ideal eye Fourier image. Full legitimate model-derived host baseline; not physical disc or optimized image.',goal:{directRelativeL2:.01,retinaRelativeL2:.02}};
report.pass=A.cells===B.cells&&A.ones===B.ones&&B.directRelativeL2<report.goal.directRelativeL2&&report.retinaRelativeL2<report.goal.retinaRelativeL2;
writeFileSync(out+'/convergence.json',JSON.stringify(report,null,2)+'\n');
// PGM and PPM are lossless; display normalization only, no effect on metrics.
const M=96,max=ib.reduce((a,b)=>Math.max(a,b),0),q=v=>Math.min(255,Math.round(255*Math.sqrt(Math.max(0,v/max))));
let gray=Buffer.alloc(2*M*M),rgb=Buffer.alloc(3*M*M);
for(let y=0;y<M;y++)for(let x=0;x<M;x++){let i=(M-1-y)*M+x,j=y*M+x,L=q(ib[i]),R=q(ib[M*M+i]);gray[y*2*M+x]=L;gray[y*2*M+M+x]=R;rgb[j*3]=L;rgb[j*3+1]=rgb[j*3+2]=R}
writeFileSync(out+'/stereo.pgm',Buffer.concat([Buffer.from('P5\n192 96\n255\n'),gray]));writeFileSync(out+'/anaglyph.ppm',Buffer.concat([Buffer.from('P6\n96 96\n255\n'),rgb]));
// compact 4-bit indexed PNG for repository transfer (< 30kB).
function png(w,h,depth,palette,raw){
 const u32=n=>[n>>>24,(n>>>16)&255,(n>>>8)&255,n&255];
 function crc(a){let c=0xffffffff;for(let x of a){c^=x;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0)}return (c^0xffffffff)>>>0}
 function chunk(t,d){let a=[...t].map(x=>x.charCodeAt(0)).concat(d);return [...u32(d.length),...a,...u32(crc(a))]}
 let a=1,b=0;for(let x of raw){a=(a+x)%65521;b=(b+a)%65521}
 let z=[0x78,0x01];for(let i=0;i<raw.length;i+=65535){let n=Math.min(65535,raw.length-i);z.push(i+n===raw.length?1:0,n&255,n>>>8,(~n)&255,((~n)>>>8)&255,...raw.slice(i,i+n))}z.push(...u32((b<<16)|a));
 return Buffer.from([137,80,78,71,13,10,26,10,...chunk("IHDR",[...u32(w),...u32(h),depth,3,0,0,0]),...chunk("PLTE",palette),...chunk("IDAT",z),...chunk("IEND",[])])
}
const raw=[],pal=Array.from({length:16},(_,i)=>[i*17,i*17,i*17]).flat();
for(let y=0;y<M;y++){raw.push(0);for(let x=0;x<2*M;x+=2)raw.push((gray[y*2*M+x]>>4)*16+(gray[y*2*M+x+1]>>4))}
const im=png(192,96,4,pal,raw);writeFileSync(out+'/stereo.png',im);console.log('APERTURE_CONVERGENCE '+JSON.stringify({pass:report.pass,pupilRelativeL2:report.pupilRelativeL2,retinaRelativeL2:report.retinaRelativeL2,fineDirectRelativeL2:B.directRelativeL2}));console.log('APERTURE_PNG_BASE64 '+im.toString('base64'));
if(!report.pass)process.exitCode=2;
