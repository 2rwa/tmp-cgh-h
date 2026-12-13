// ST-01B ideal binary amplitude hologram (0/1 reflectivity), units mm. Not EFMPlus.
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
function reconstruct(m,G=81,N=192){
 const p=.00074,T=2/15000,b=p/(2*Math.PI),r0=24,R=40,theta0=(R-r0)/b,lam=m.lambda_nm/1e6,k=2*Math.PI/lam,D=m.distance_mm,w=m.packet_width_mm,h=5*w,area=p*T;
 const eyes=[-m.ipd_mm/2,m.ipd_mm/2].map(ex=>{let rr=Math.hypot(ex,D+m.focus_mm);return {ex,rr,nx:ex/rr,nz:(D+m.focus_mm)/rr}});
 const pp=(e,u,v)=>[e.ex+e.nz*u,v,D-e.nx*u],ref=(e,u,v)=>Math.hypot(e.rr,u,v);
 function arc(r,t){const d=b*t,h0=Math.hypot(r,b),h=Math.hypot(r+d,b),dh=d*(2*r+d)/(h+h0);return (d*h+r*dh+b*b*Math.log1p((d+dh)/(r+h0)))/(2*b)}
 const extent=8,step=2*extent/(G-1), pupil=Array.from({length:N},(_,i)=>(i+.5-N/2)*m.pupil_mm/N), M=m.retina_grid, xy=Array.from({length:M},(_,i)=>(i+.5-M/2)*m.retina_span_mm/M);
 const checkCoords=[[0,0],[1,0],[-.7,.8],[1.43,0],[0,-1.43],[-1,-1]];
 const checks=eyes.map(e=>checkCoords.map(([u,v])=>({u,v,q:pp(e,u,v),ref:ref(e,u,v),re:0,im:0,ar:0,ai:0})));
 const sums=eyes.map(()=>({re:new Float64Array(N*N),im:new Float64Array(N*N)}));
 const freq=Array.from({length:G},(_,i)=>-extent+i*step);
 const cos=pupil.map(u=>freq.map(f=>Math.cos(f*u))),sin=pupil.map(u=>freq.map(f=>Math.sin(f*u)));
 function weights(t){return [-t*(t-1)*(t-2)/6,(t+1)*(t-1)*(t-2)/2,-(t+1)*t*(t-2)/2,(t+1)*t*(t-1)/6]}
 function deposit(g,fx,fy,re,im){
  const x=(fx+extent)/step,y=(fy+extent)/step,ix=Math.floor(x),iy=Math.floor(y);
  if(ix<1||ix+2>=G||iy<1||iy+2>=G)throw Error("frequency grid overflow");
  const wx=weights(x-ix),wy=weights(y-iy);
  for(let j=0;j<4;j++)for(let i=0;i<4;i++){let n=(iy+j-1)*G+ix+i-1,a=wx[i]*wy[j];g.re[n]+=a*re;g.im[n]+=a*im}
 }
 function evalGrid(g,u,v){
  let re=0,im=0;for(let j=0;j<G;j++)for(let i=0;i<G;i++){let a=freq[i]*u+freq[j]*v,c=Math.cos(a),s=Math.sin(a),n=j*G+i;re+=g.re[n]*c-g.im[n]*s;im+=g.re[n]*s+g.im[n]*c}return [re,im]
 }
 function phase(g,e,u,v){
  let q=pp(e,u,v),ro=Math.hypot(q[0]-g.cx,q[1]-g.cy,q[2]);
  // exact center propagation phase, relative to spherical fixation wave.
  let a=k*(ro-g.rc-ref(e,u,v)+e.rr),amp=q[2]/D*(g.rc/ro)**2;return [amp*Math.cos(a),amp*Math.sin(a)]
 }
 let visits=0,unique=0,ones=0,overlap=0;const sinAlpha=Math.sin(m.incidence_deg*Math.PI/180),counts=[];
 for(let j=0;j<m.packet_centers_mm.length;j++){
   const [cx,cy]=m.packet_centers_mm[j],pt=m.points[Math.floor(j/2)],xmin=cx-h,xmax=cx+h,ymin=cy-h,ymax=cy+h;
   const corners=[xmin,xmax].flatMap(x=>[ymin,ymax].map(y=>[x,y]));
   const amin=Math.min(...corners.map(([x,y])=>Math.atan2(y,R+x))),amax=Math.max(...corners.map(([x,y])=>Math.atan2(y,R+x)));
   const rmin=Math.hypot(R+xmin,ymin<=0&&ymax>=0?0:Math.min(Math.abs(ymin),Math.abs(ymax))),rmax=Math.max(...corners.map(([x,y])=>Math.hypot(R+x,y)));
   const grids=eyes.map(e=>{let rc=Math.hypot(e.ex-cx,cy,D);return {cx,cy,rc,gx:((e.ex-cx)*e.nz-D*e.nx)/rc,gy:-cy/rc,re:new Float64Array(G*G),im:new Float64Array(G*G)}});
   for(let turn=Math.floor((rmin-R)/p)-2;turn<=Math.ceil((rmax-R)/p)+2;turn++){
     const th=theta0+2*Math.PI*turn,r=R+p*turn,s0=arc(r0,th),lo=Math.floor((s0+arc(r,amin))/T)-1,hi=Math.ceil((s0+arc(r,amax))/T)+1;
     for(let index=lo;index<=hi;index++){
       const ds=(index+.5)*T-s0;let a=ds/Math.hypot(r,b);a-=(arc(r,a)-ds)/Math.hypot(r+b*a,b);
       const radius=r+b*a,x=(radius-R)-2*radius*Math.sin(a/2)**2,y=radius*Math.sin(a);
       if(x<xmin||x>xmax||y<ymin||y>ymax)continue;
       if(index<0||index>=88900690944||!Number.isSafeInteger(index))throw Error("channel index");visits++;
       let reH=0,imH=0,owner=-1,covered=0;
       for(let a=0;a<m.packet_centers_mm.length;a++){const [px,py]=m.packet_centers_mm[a];if(Math.abs(x-px)>h||Math.abs(y-py)>h)continue;if(owner<0)owner=a;covered++;const t=m.points[Math.floor(a/2)],ph=k*(Math.hypot(x-t.x,y-t.y,t.d)-sinAlpha*y),a0=Math.exp(-((x-px)**2+(y-py)**2)/w**2);reH+=a0*Math.cos(ph);imH+=a0*Math.sin(ph)}
       if(owner!==j)continue;unique++;if(covered>1)overlap++;
       const A=Math.hypot(reH,imH),duty=Math.asin(Math.min(1,A))/Math.PI;
       if(A===0||reH<A*Math.cos(Math.PI*duty))continue;
       ones++;counts[j]=(counts[j]??0)+1;const rv=sinAlpha*y,amp=area;
       for(let ie=0;ie<2;ie++){
         const e=eyes[ie],g=grids[ie],ro=Math.hypot(e.ex-x,y,D),ph=k*(rv+ro-e.rr),a=amp*D/(lam*ro*ro),si=Math.sin(ph),co=Math.cos(ph);
         const fx=k*(((e.ex-x)*e.nz-D*e.nx)/ro-g.gx),fy=k*(-y/ro-g.gy);
         deposit(g,fx,fy,a*(si+co/(k*ro)),a*(-co+si/(k*ro)));
         for(const s of checks[ie]){const ro=Math.hypot(x-s.q[0],y-s.q[1],s.q[2]),ph=k*(rv+ro-s.ref),a=amp*s.q[2]/(lam*ro*ro),si=Math.sin(ph),co=Math.cos(ph);s.re+=a*(si+co/(k*ro));s.im+=a*(-co+si/(k*ro))}
       }
     }
   }
   for(let ie=0;ie<2;ie++){
     const g=grids[ie],e=eyes[ie],s=sums[ie];
     // separated 2D Fourier evaluation of the gridded local direction spectrum
     const tr=new Float64Array(G*N),ti=new Float64Array(G*N);
     for(let y=0;y<G;y++)for(let x=0;x<N;x++){let re=0,im=0;for(let a=0;a<G;a++){let q=y*G+a,c=cos[x][a],v=sin[x][a];re+=g.re[q]*c-g.im[q]*v;im+=g.re[q]*v+g.im[q]*c}tr[y*N+x]=re;ti[y*N+x]=im}
     for(let y=0;y<N;y++)for(let x=0;x<N;x++){
       let u=pupil[x],v=pupil[y];if(u*u+v*v>(m.pupil_mm/2)**2)continue;
       let re=0,im=0;for(let a=0;a<G;a++){let q=a*N+x,c=cos[y][a],v=sin[y][a];re+=tr[q]*c-ti[q]*v;im+=tr[q]*v+ti[q]*c}
       const [c,d]=phase(g,e,u,v),q=y*N+x;s.re[q]+=re*c-im*d;s.im[q]+=re*d+im*c
     }
     for(const s of checks[ie]){let [re,im]=evalGrid(g,s.u,s.v),[c,d]=phase(g,e,s.u,s.v);s.ar+=re*c-im*d;s.ai+=re*d+im*c}
   }
 }
 function retina(e,s){
   const cs=xy.map(a=>pupil.map(v=>Math.cos(k*a*v/e.rr))),sn=xy.map(a=>pupil.map(v=>Math.sin(k*a*v/e.rr))),tr=new Float64Array(N*M),ti=new Float64Array(N*M);
   for(let y=0;y<N;y++)for(let x=0;x<M;x++){let r=0,i=0;for(let t=0;t<N;t++){let a=s.re[y*N+t],b=s.im[y*N+t];r+=a*cs[x][t]-b*sn[x][t];i+=a*sn[x][t]+b*cs[x][t]}tr[y*M+x]=r;ti[y*M+x]=i}
   let out=[];for(let y=0;y<M;y++)for(let x=0;x<M;x++){let r=0,i=0;for(let t=0;t<N;t++){let a=tr[t*M+x],b=ti[t*M+x];r+=a*cs[y][t]-b*sn[y][t];i+=a*sn[y][t]+b*cs[y][t]}out.push((r*r+i*i)*(m.pupil_mm/N)**4)}
   return out
 }
 const images=eyes.map((e,j)=>retina(e,sums[j])),peaks=m.targets.map((ps,j)=>ps.map(p=>{let best=-1,idx=-1;for(let y=0;y<M;y++)for(let x=0;x<M;x++)if(Math.hypot(xy[x]-p.x,xy[y]-p.y)<.15&&images[j][y*M+x]>best){best=images[j][y*M+x];idx=y*M+x}return {x:xy[idx%M],y:xy[Math.floor(idx/M)],d:p.d,error_mm:Math.hypot(xy[idx%M]-p.x,xy[Math.floor(idx/M)]-p.y),intensity:best}}));
 const comparisons=checks.flatMap((ss,eye)=>ss.map(s=>({eye,u:s.u,v:s.v,gridded:[s.ar,s.ai],direct:[s.re,s.im],relative_error:Math.hypot(s.ar-s.re,s.ai-s.im)/Math.hypot(s.re,s.im)})));
 const metrics={model:"single joint binary amplitude 0/1 spiral point-cell hologram, 25 degree plane-wave illumination; duty encoding and cubic direction gridding",unique_cells:unique,overlap_cells:overlap,one_cells:ones,ones_by_owner:counts,incidence_deg:m.incidence_deg,radius_mm:R,pitch_mm:p,T_mm:T,cell_visits:visits,grid_size:G,pupil_samples:N,retina_grid:M,retina_span_mm:m.retina_span_mm,targets:m.targets,peaks,target_disparity_mm:m.target_disparity_mm,reconstructed_disparity_mm:peaks[0].map((p,i)=>p.x-peaks[1][i].x),direct_checks:comparisons,max_relative_error:Math.max(...comparisons.map(x=>x.relative_error)),limitations:["ideal binary reflectivities 0 and 1, background state 0 on entire 5mm square; no finite mark/gap/substrate or EFMPlus","pupil phase linearized within each packet; checked at 12 locations not all points","retina peaks searched near target; not human verification"]};
 metrics.image_quality=images.map((I,j)=>{let inside=0,outside=0,maxOutside=0,peak=Math.max(...I),widths=[];
 for(let y=0;y<M;y++)for(let x=0;x<M;x++){let v=I[y*M+x];if(m.targets[j].some(p=>Math.hypot(xy[x]-p.x,xy[y]-p.y)<=.15))inside+=v;else{outside+=v;maxOutside=Math.max(maxOutside,v)}}
 for(const p of peaks[j]){let ix=Math.round(p.x/(m.retina_span_mm/M)+M/2-.5),iy=Math.round(p.y/(m.retina_span_mm/M)+M/2-.5);let wx=1,wy=1;for(let s of [-1,1]){for(let q=ix+s;q>=0&&q<M&&I[iy*M+q]>=p.intensity/2;q+=s)wx++;for(let q=iy+s;q>=0&&q<M&&I[q*M+ix]>=p.intensity/2;q+=s)wy++}widths.push([wx*m.retina_span_mm/M,wy*m.retina_span_mm/M])}
 return {roi_radius_mm:.15,roi_fraction:inside/(inside+outside),background_peak_over_max:maxOutside/peak,weakest_target_peak_over_background:Math.min(...peaks[j].map(p=>p.intensity))/maxOutside,target_peak_ratio:Math.max(...peaks[j].map(p=>p.intensity))/Math.min(...peaks[j].map(p=>p.intensity)),fwhm_grid_estimate_mm:widths,pupil_energy:sums[j].re.reduce((a,v,i)=>a+v*v+sums[j].im[i]**2,0)*(m.pupil_mm/N)**2}});
 return {metrics,grid:{xy,images}}
}

function png(w,h,depth,palette,raw){
 const u32=n=>[n>>>24,(n>>>16)&255,(n>>>8)&255,n&255];
 function crc(a){let c=0xffffffff;for(let x of a){c^=x;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0)}return (c^0xffffffff)>>>0}
 function chunk(t,d){let a=[...t].map(x=>x.charCodeAt(0)).concat(d);return [...u32(d.length),...a,...u32(crc(a))]}
 let a=1,b=0;for(let x of raw){a=(a+x)%65521;b=(b+a)%65521}
 let z=[0x78,0x01];for(let i=0;i<raw.length;i+=65535){let n=Math.min(65535,raw.length-i);z.push(i+n===raw.length?1:0,n&255,n>>>8,(~n)&255,((~n)>>>8)&255,...raw.slice(i,i+n))}z.push(...u32((b<<16)|a));
 return Uint8Array.from([137,80,78,71,13,10,26,10,...chunk("IHDR",[...u32(w),...u32(h),depth,3,0,0,0]),...chunk("PLTE",palette),...chunk("IDAT",z),...chunk("IEND",[])])
}
function pictures(r){
 const M=r.metrics.retina_grid,xy=r.grid.xy,I=r.grid.images,peak=Math.max(...I[0],...I[1]),target=r.metrics.targets.map(pp=>xy.flatMap(y=>xy.map(x=>pp.reduce((s,p)=>s+Math.exp(-((x-p.x)**2+(y-p.y)**2)/(2*.035**2)),0))));
 const q=(v,max)=>Math.min(15,Math.round(15*Math.sqrt(Math.max(0,v/max))));
 const raw=[];
 for(let row=0;row<2*M;row++){raw.push(0);let y=M-1-row%M,arr=row<M?target:I,max=row<M?1:peak;for(let e=0;e<2;e++)for(let x=0;x<M;x+=2)raw.push(q(arr[e][y*M+x],max)*16+q(arr[e][y*M+x+1],max))}
 const pal=Array.from({length:16},(_,i)=>[i*17,i*17,i*17]).flat(), cp=Array.from({length:256},(_,i)=>[(i>>4)*17,(i&15)*17,(i&15)*17]).flat(),an=[];
 for(let y=M-1;y>=0;y--){an.push(0);for(let x=0;x<M;x++)an.push(q(I[0][y*M+x],peak)*16+q(I[1][y*M+x],peak))}
 return {"stereo.png":png(2*M,2*M,4,pal,raw),"anaglyph.png":png(M,M,8,cp,an)}
}

const m=JSON.parse(readFileSync(process.argv[2]??'results/st01a/metrics.json','utf8'));const out=process.argv[3]??'results/st01b';mkdirSync(out,{recursive:true});const r=reconstruct(m);writeFileSync(out+'/metrics.json',JSON.stringify(r.metrics,null,2)+'\n');writeFileSync(out+'/retina.json',JSON.stringify(r.grid));for(const [name,bytes] of Object.entries(pictures(r)))writeFileSync(out+'/'+name,bytes);console.log(JSON.stringify(r.metrics,null,2));
