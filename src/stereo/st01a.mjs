// Run: node src/stereo/st01a.mjs [output-directory]
// No dependencies beyond Node. Units mm. Continuous complex aperture only.
import {mkdirSync,writeFileSync} from 'node:fs';
function stereo(){
 const D=300, ipd=65, lam=.00065,k=2*Math.PI/lam, W=5, pupil=1.5, focus=5, alpha=25*Math.PI/180;
 const pts=[{x:-.62,y:-.35,d:3},{x:0,y:.43,d:5},{x:.62,y:-.25,d:7}];
 const eyes=[-ipd/2,ipd/2].map(ex=>{let R=Math.hypot(ex,D+focus);return {ex,R,nx:ex/R,nz:(D+focus)/R}});
 const packets=pts.flatMap(p=>eyes.map(e=>({p,cx:(D*p.x+p.d*e.ex)/(D+p.d),cy:D*p.y/(D+p.d),w:.035})));
 const add=(a,b)=>[a[0]+b[0],a[1]+b[1]], sub=(a,b)=>[a[0]-b[0],a[1]-b[1]], mul=(a,b)=>[a[0]*b[0]-a[1]*b[1],a[0]*b[1]+a[1]*b[0]], scale=(a,s)=>[a[0]*s,a[1]*s], div=(a,b)=>scale(mul(a,[b[0],-b[1]]),1/(b[0]**2+b[1]**2)), exp=a=>[Math.exp(a[0])*Math.cos(a[1]),Math.exp(a[0])*Math.sin(a[1])], sqrt=a=>{let r=Math.sqrt(Math.max(0,(Math.hypot(...a)+a[0])/2));return [r,a[1]/(2*r)]}, abs=a=>Math.hypot(...a);
 function pupilPoint(e,u,v){return [e.ex+e.nz*u,v,D-e.nx*u]}
 function path(x,y,z){let r=Math.hypot(x,y,z);return {r,gx:x/r,gy:y/r,hxx:(1-(x/r)**2)/r,hyy:(1-(y/r)**2)/r,hxy:-x*y/r**3}}
 // Reflecting aperture field: Gaussian packets times exact virtual point spherical wave.
 // Incident carrier is cancelled by exp(-ik sin(alpha)*y) in complex reflectivity.
 function holo(x,y){if(Math.abs(x)>W/2||Math.abs(y)>W/2)return [0,0];let a=[0,0];for(let b of packets){let r=Math.hypot(x-b.p.x,y-b.p.y,b.p.d);a=add(a,exp([ -((x-b.cx)**2+(y-b.cy)**2)/b.w**2, k*(r-Math.sin(alpha)*y)]))}return a}
 function fastPacket(b,q,reference){
   let v=path(b.cx-b.p.x,b.cy-b.p.y,b.p.d),o=path(b.cx-q[0],b.cy-q[1],q[2]);
   let a=[1/b.w**2,-k*(v.hxx+o.hxx)/2],c=[1/b.w**2,-k*(v.hyy+o.hyy)/2],h=[0,-k*(v.hxy+o.hxy)/2];
   let det=sub(mul(a,c),mul(h,h)),gx=k*(v.gx+o.gx),gy=k*(v.gy+o.gy);
   let quad=div(add(add(scale(c,gx*gx),scale(a,gy*gy)),scale(h,-2*gx*gy)),det);
   // determinant square root via product of eigenmode roots to maintain branch.
   let tr=(a[1]+c[1])/2,disc=Math.hypot((a[1]-c[1])/2,h[1]);
   let root=mul(sqrt([a[0],tr+disc]),sqrt([a[0],tr-disc]));
   let pref=[q[2]/(lam*o.r**2*k*o.r),-q[2]/(lam*o.r**2)];
   return mul(mul(pref,div([Math.PI,0],root)),exp(add(scale(quad,-.25),[0,k*(v.r+o.r-reference)])));
 }
 function field(e,u,v){let q=pupilPoint(e,u,v),r=Math.hypot(e.R,u,v),a=[0,0];for(let b of packets)a=add(a,fastPacket(b,q,r));return a}
 // Independent finite-aperture RS1 quadrature, per packet truncated at +/-5w;
 // Gaussian tails bounded and all rectangles inside the actual 5mm aperture.
 function direct(e,u,v,step){
   let q=pupilPoint(e,u,v),ref=Math.hypot(e.R,u,v),re=0,im=0;
   for(let b of packets){
     let n=Math.ceil(10*b.w/step),h=10*b.w/n;
     for(let iy=0;iy<n;iy++){let dy=(iy+.5)*h-5*b.w,y=b.cy+dy;
       for(let ix=0;ix<n;ix++){let dx=(ix+.5)*h-5*b.w,x=b.cx+dx;
         let rv=Math.hypot(x-b.p.x,y-b.p.y,b.p.d),ro=Math.hypot(x-q[0],y-q[1],q[2]);
         let ph=k*(rv+ro-ref),a=Math.exp(-(dx*dx+dy*dy)/b.w**2)*q[2]/(lam*ro*ro)*h*h;
         re+=a*(Math.sin(ph)+Math.cos(ph)/(k*ro));im+=a*(-Math.cos(ph)+Math.sin(ph)/(k*ro));
       }
     }
   }return [re,im]
 }
 const coords=eyes.map(e=>pts.map(p=>{let v=[e.ex-p.x,-p.y,D+p.d],r=Math.hypot(...v);return {x:-e.R*(e.nz*v[0]-e.nx*v[2])/r,y:-e.R*v[1]/r,d:p.d}}));
 const M=96, span=2.4, xy=Array.from({length:M},(_,i)=>(i+.5-M/2)*span/M);
 function render(e,N){
   let u=Array.from({length:N},(_,i)=>(i+.5-N/2)*2*pupil/N), rr=new Float64Array(N*N),ii=new Float64Array(N*N);
   for(let y=0;y<N;y++)for(let x=0;x<N;x++)if(u[x]**2+u[y]**2<=pupil**2){let a=field(e,u[x],u[y]);rr[y*N+x]=a[0];ii[y*N+x]=a[1]}
   // Fourier transform after removing spherical fixation phase (ideal eye lens).
   let cs=[],sn=[];for(let a of xy){cs.push(u.map(v=>Math.cos(k*a*v/e.R)));sn.push(u.map(v=>Math.sin(k*a*v/e.R)))}
   let tr=new Float64Array(N*M),ti=new Float64Array(N*M);
   for(let y=0;y<N;y++)for(let x=0;x<M;x++){let r=0,i=0;for(let t=0;t<N;t++){let a=rr[y*N+t],b=ii[y*N+t];r+=a*cs[x][t]-b*sn[x][t];i+=a*sn[x][t]+b*cs[x][t]}tr[y*M+x]=r;ti[y*M+x]=i}
   let out=[];for(let y=0;y<M;y++)for(let x=0;x<M;x++){let r=0,i=0;for(let t=0;t<N;t++){let a=tr[t*M+x],b=ti[t*M+x];r+=a*cs[y][t]-b*sn[y][t];i+=a*sn[y][t]+b*cs[y][t]}out.push((r*r+i*i)*(2*pupil/N)**4)}
   return out
 }
 let I=eyes.map(e=>render(e,128)),fine=eyes.map(e=>render(e,192));
 const norm=a=>Math.sqrt(a.reduce((s,x)=>s+x*x,0));
 const relative=(a,b)=>norm(a.map((v,i)=>v-b[i]))/norm(b);
 const metrics={model:"continuous complex Gaussian packets; finite-distance local quadratic RS1, circular tilted pupil and ideal fixation phase removal",lambda_nm:650,incidence_deg:25,aperture_mm:5,ipd_mm:65,distance_mm:300,pupil_mm:3,focus_mm:5,points:pts,packet_width_mm:.035,packet_centers_mm:packets.map(b=>[b.cx,b.cy]),aperture_tail_exponent_min:Math.min(...packets.map(b=>((W/2-Math.max(Math.abs(b.cx),Math.abs(b.cy)))/b.w)**2)),retina_grid:M,retina_span_mm:span,pupil_samples:[128,192],image_relative_l2:I.map((a,i)=>relative(a,fine[i])),targets:coords,peaks:[],direct_reference:[]};
 for(let j=0;j<2;j++){
   const pks=coords[j].map(p=>{let best=-1,idx=-1;for(let y=0;y<M;y++)for(let x=0;x<M;x++)if(Math.hypot(xy[x]-p.x,xy[y]-p.y)<.15&&fine[j][y*M+x]>best){best=fine[j][y*M+x];idx=y*M+x}return {x:xy[idx%M],y:xy[Math.floor(idx/M)],d:p.d,error_mm:Math.hypot(xy[idx%M]-p.x,xy[Math.floor(idx/M)]-p.y),intensity:best}});
   metrics.peaks.push(pks);
   for(let [u,v] of [[0,0],[1,0],[-.7,.8]]){let a=field(eyes[j],u,v),b=direct(eyes[j],u,v,.001),c=direct(eyes[j],u,v,.0005);metrics.direct_reference.push({eye:j,u,v,approx:a,rs_coarse:b,rs_fine:c,relative_error:abs(sub(a,c))/abs(c),quadrature_change:abs(sub(b,c))/abs(c)})}
 }
 metrics.target_disparity_mm=coords[0].map((p,i)=>p.x-coords[1][i].x);metrics.reconstructed_disparity_mm=metrics.peaks[0].map((p,i)=>p.x-metrics.peaks[1][i].x);
 // Coherent sum contains all six packets in each pupil; measure opposite-carrier contribution in the approximation.
 metrics.cross_carrier_ratio=eyes.map((e,j)=>{let a=0,b=0;for(let u of [-1,0,1])for(let v of [-1,0,1]){let q=pupilPoint(e,u,v),r=Math.hypot(e.R,u,v),own=[0,0],other=[0,0];packets.forEach((p,i)=>{if(i%2===j)own=add(own,fastPacket(p,q,r));else other=add(other,fastPacket(p,q,r))});a+=abs(other)**2;b+=abs(own)**2}return a/b});
 return {metrics,grid:{xy,images:fine},holo_sample:holo(0,0)}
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

const out=process.argv[2]??'results/st01a';mkdirSync(out,{recursive:true});const r=stereo();writeFileSync(out+'/metrics.json',JSON.stringify(r.metrics,null,2)+'\n');writeFileSync(out+'/retina.json',JSON.stringify(r.grid));for(const [name,bytes] of Object.entries(pictures(r)))writeFileSync(out+'/'+name,bytes);console.log(JSON.stringify(r.metrics,null,2));
