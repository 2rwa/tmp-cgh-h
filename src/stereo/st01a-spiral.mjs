// Absolute spiral sparse complex-field reference check. Units mm.
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
function spiralSample(m,R=40,cut=5){
 const p=.00074,T=2/15000,b=p/(2*Math.PI),r0=24,k=2*Math.PI/(m.lambda_nm/1e6),lambda=m.lambda_nm/1e6,D=m.distance_mm,theta0=(R-r0)/b;
 // Arc difference from any positive starting radius, stable for tiny angular offsets.
 function arc(r,t){const d=b*t,h0=Math.hypot(r,b),h=Math.hypot(r+d,b),dh=d*(2*r+d)/(h+h0);return (d*h+r*dh+b*b*Math.log1p((d+dh)/(r+h0)))/(2*b)}
 const samples=m.direct_reference.map(a=>{const ex=(a.eye===0?-1:1)*m.ipd_mm/2,rr=Math.hypot(ex,D+m.focus_mm),nx=ex/rr,nz=(D+m.focus_mm)/rr;return {eye:a.eye,u:a.u,v:a.v,q:[ex+nz*a.u,a.v,D-nx*a.u],ref:Math.hypot(rr,a.u,a.v),expected:a.rs_fine,re:0,im:0}});
 const rows=[],w=m.packet_width_mm,h=cut*w,weight=p*T,total=88900690944;
 for(let j=0;j<m.packet_centers_mm.length;j++){
   const [cx,cy]=m.packet_centers_mm[j],pt=m.points[Math.floor(j/2)],xmin=cx-h,xmax=cx+h,ymin=cy-h,ymax=cy+h;
   const corners=[xmin,xmax].flatMap(x=>[ymin,ymax].map(y=>[x,y]));
   const amin=Math.min(...corners.map(([x,y])=>Math.atan2(y,R+x))),amax=Math.max(...corners.map(([x,y])=>Math.atan2(y,R+x)));
   const rmin=Math.hypot(R+xmin,ymin<=0&&ymax>=0?0:Math.min(Math.abs(ymin),Math.abs(ymax))),rmax=Math.max(...corners.map(([x,y])=>Math.hypot(R+x,y)));
   let n=0,first=Infinity,last=-1,maxResidual=0,trackCount=0;
   for(let turn=Math.floor((rmin-R)/p)-2;turn<=Math.ceil((rmax-R)/p)+2;turn++){
     const th=theta0+2*Math.PI*turn,r=R+p*turn,s0=arc(r0,th),lo=Math.floor((s0+arc(r,amin))/T)-1,hi=Math.ceil((s0+arc(r,amax))/T)+1;
     let rowN=0;
     for(let index=lo;index<=hi;index++){
       const deltaS=(index+.5)*T-s0;
       let a=deltaS/Math.hypot(r,b);a-=(arc(r,a)-deltaS)/Math.hypot(r+b*a,b);
       const radius=r+b*a,x=(radius-R)-2*radius*Math.sin(a/2)**2,y=radius*Math.sin(a);
       if(x<xmin||x>xmax||y<ymin||y>ymax)continue;
       if(index<0||index>=total||!Number.isSafeInteger(index))throw Error("channel address out of bounds");
       rowN++;n++;first=Math.min(first,index);last=Math.max(last,index);maxResidual=Math.max(maxResidual,Math.abs(arc(r,a)-deltaS));
       const rv=Math.hypot(x-pt.x,y-pt.y,pt.d),amp=Math.exp(-((x-cx)**2+(y-cy)**2)/w**2)*weight;
       for(const s of samples){const ro=Math.hypot(x-s.q[0],y-s.q[1],s.q[2]),ph=k*(rv+ro-s.ref),a=amp*s.q[2]/(lambda*ro*ro),si=Math.sin(ph),co=Math.cos(ph);s.re+=a*(si+co/(k*ro));s.im+=a*(-co+si/(k*ro))}
     }
     if(rowN)trackCount++;
   }
   rows.push({packet:j,trackCount,cellVisits:n,firstChannel:first,lastChannel:last,firstBlock:Math.floor(first/619008),lastBlock:Math.floor(last/619008),maxLocalArcResidual_mm:maxResidual});
 }
 const comparisons=samples.map(s=>({eye:s.eye,u:s.u,v:s.v,discrete:[s.re,s.im],continuous:s.expected,relative_error:Math.hypot(s.re-s.expected[0],s.im-s.expected[1])/Math.hypot(...s.expected)}));
 return {model:"absolute fixed-pitch spiral center quadrature of six continuous complex packets; full-pitch area p*T; no gaps or finite cell form factor; sparse pupil checks only",radius_mm:R,azimuth_rad:theta0%(2*Math.PI),theta_unwrapped_rad:theta0,origin_radius_mm:r0,pitch_mm:p,T_mm:T,packet_cutoff_widths:cut,total_cell_visits:rows.reduce((a,r)=>a+r.cellVisits,0),rows,comparisons,max_relative_error:Math.max(...comparisons.map(c=>c.relative_error)),limitations:["packet contributions are summed linearly; counts include overlaps","continuous ideal reflectivity sampled at cell centers; incident carrier cancels at centers","not a full pupil reconstruction or binary/EFMPlus simulation","no finite mark width, substrate, efficiency or physical measurements"]};
}
const m=JSON.parse(readFileSync(process.argv[2]??'results/st01a/metrics.json','utf8'));const out=process.argv[3]??'results/st01a-spiral';mkdirSync(out,{recursive:true});const r=spiralSample(m);writeFileSync(out+'/metrics.json',JSON.stringify(r,null,2)+'\n');console.log(JSON.stringify(r,null,2));
