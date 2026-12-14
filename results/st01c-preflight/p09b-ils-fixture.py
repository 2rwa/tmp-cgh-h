import numpy as np, random,itertools
X=list(itertools.product(range(5),repeat=6))
def fixture(seed,s):
 g=np.random.default_rng(seed)
 d=s*(g.normal(size=(6,5,10))+1j*g.normal(size=(6,5,10)))/np.sqrt(12)
 d[:,0,:]=0
 I=abs(1+d[np.arange(6),np.array(X)].sum(axis=1))**2
 D=-np.log((I[:,:6]+.01)/1.01)
 F=D.mean(axis=1)+.5*D.max(axis=1)+.125*I[:,6:8].sum(axis=1)+.05*I[:,8:].sum(axis=1)
 return dict(zip(X,F))
def run(F,seed,mode,budget=250):
 r=random.Random(seed)
 x=(0,)*6; best=x; used=1
 while used+24<=budget:
  a=min((x[:i]+(v,)+x[i+1:] for i in range(6) for v in range(5) if v!=x[i]),key=F.get)
  used+=24
  if F[a]<F[x]-1e-10:
   x=a
   if F[x]<F[best]:best=x
  elif not mode:break
  elif used<budget:
   if mode=='ils':
    y=list(best)
    for i in r.sample(range(6),r.randint(2,4)):y[i]=(y[i]+r.randint(1,4))%5
    x=tuple(y)
   else:x=tuple(r.randrange(5) for _ in range(6))
   used+=1
   if F[x]<F[best]:best=x
  else:break
 return F[best],used
for s in (.1,1):
 for p in range(6):
  F=fixture(p,s); opt=min(F.values()); base,n=run(F,0,None)
  print(s,p,round(opt,5),round(base,5),n,end=' ')
  for mode in ['ils','restart']:
   z,u=zip(*(run(F,i,mode) for i in range(32)))
   print(mode,np.round(np.percentile(z,[0,50,100]),5),sum(t<base-1e-10 for t in z),sum(t<opt+1e-10 for t in z),min(u),max(u),end=' ')
  print()
