// SPDX-License-Identifier: GPL-3.0-only
// MT4 geometry model based on d-br/apps/dvd-art-js/core.mjs @ 2e359d99462bc1330bac76e9ff4614716dce8388;
// DiscImageStudio v1.8.0 JS port / tmp-cgh rad01/mt4-geometry.mjs. Same 65536 interval approximation.
export function mt4Geometry(){
 const ri=24.015143514319156,ro=58.118201704080306,total=2297888*38688,T=.0001333,N=65536,dr=(ro-ri)/N,c=[4.2513447462346762e-5,-8.96041008950016e-5,5.4740005378760548e-5],A=new Float64Array(N+1),B=new Float64Array(N+1);
 const shape=x=>1+x*(c[0]+x*(c[1]+x*c[2]));
 for(let i=0;i<N;i++){const x=(i+.5)/N,v=dr/shape(x);A[i+1]=A[i]+(ri+(i+.5)*dr)*v;B[i+1]=B[i]+v}
 const b=A[N]/(total*T),length=total*T;
 function interp(a,t){if(t<0||t>a[N])throw Error("coordinate outside MT4");let lo=0,hi=N;while(hi-lo>1){const mid=(hi+lo)>>1;if(a[mid]<=t)lo=mid;else hi=mid}return lo+(t-a[lo])/(a[lo+1]-a[lo])}
 function value(a,u){const i=Math.min(N-1,Math.floor(u));return a[i]+(u-i)*(a[i+1]-a[i])}
 function at(s){const u=interp(A,s*b);return [ri+u*dr,value(B,u)/b]}
 function arcAtAngle(theta){return value(A,interp(B,theta*b))/b}
 function arcAtRadius(r){if(r<ri||r>ro)throw Error("radius outside MT4");return value(A,(r-ri)/dr)/b}
 function pitch(r){return 2*Math.PI*b*shape((r-ri)/(ro-ri))}
 function point(index,theta0,R){if(!Number.isSafeInteger(index)||index<0||index>=total)throw Error("channel outside MT4");const [r,theta]=at((index+.5)*T),a=theta-theta0;return [(r-R)-2*r*Math.sin(a/2)**2,r*Math.sin(a)]}
 function rowRange(theta0,turn,amin,amax){const theta=theta0+turn*2*Math.PI;return [Math.ceil(arcAtAngle(theta+amin)/T-.5),Math.floor(arcAtAngle(theta+amax)/T-.5)]}
 return {ri,ro,total,T,length,pitch,at,arcAtAngle,arcAtRadius,point,rowRange}
}
