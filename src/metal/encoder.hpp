// Shared C++17 / Metal encoder. Word table from the pinned JS oracle.
#ifndef ST01C_ENCODER_HPP
#define ST01C_ENCODER_HPP
#ifdef __METAL_VERSION__
#define DEV device
#define THR thread
#else
#include <cstdint>
using uint=uint32_t;
#define DEV
#define THR
#endif
struct Word { uint bits,n; int st,flip,ds,lead,tail; };
struct Input { uint bytes[23]; int st,d,l; uint index,tie; };
struct Output { uint mask[47]; int st,d,l,tail,sum; uint index,sync,status; };
struct Path { int st,d,l,tail,primary; uint error; };
static inline int magnitude(int a){return a<0?-a:a;}
static inline bool chooseA(Path a,Path b,uint tie){return magnitude(a.d)<magnitude(b.d)||(magnitude(a.d)==magnitude(b.d)&&tie==0);}
static inline bool legal(Path a,Word w){return a.tail+w.lead>=2&&a.tail+w.lead<=10;}
static inline Path addWord(Path p,Word w){
 p.error|=legal(p,w)?0u:1u;p.st=w.st;p.d+=p.l*w.ds;p.l*=w.flip;p.tail=w.tail;return p;
}
static inline Path startPath(Input p,Word w,int primary){return {1,p.d+p.l*w.ds,p.l*w.flip,w.tail,primary,0u};}
static inline bool branch(Path p,Word a,Word b){return (p.st==1||p.st==4)&&legal(p,a)&&legal(p,b);}
static inline uint syncCat(uint index){
 const uint cats[26]={0,5,1,5,2,5,3,5,4,5,1,6,2,6,3,6,4,6,1,7,2,7,3,7,4,7};
 return cats[index%26];
}
static inline void emitWord(THR Output &out, Word w, THR uint &pos, THR int &level){
 for(int i=int(w.n)-1;i>=0;i--){if((w.bits>>uint(i))&1u)level=-level;
 if(level>0){out.mask[pos>>5]|=1u<<(pos&31u);}
 out.sum+=level;pos++;}
}
static inline Output encodeNative(Input p, DEV const Word *table){
 Output out={};
 // Input domain: bounded DSV avoids signed integer overflow in Metal.
 if(p.st<1||p.st>4||p.d< -1000000000||p.d>1000000000||(p.l!=1&&p.l!=-1)||p.tie>1||p.index==0xffffffffu){out.status=2;return out;}
 const uint cat=syncCat(p.index),start=1376u+(p.st<=2?0u:16u)+cat,other=start+8u;
 Path a=startPath(p,table[start],1),b=startPath(p,table[other],0);
 // Each 12-bit lane contains an 11-bit codeword index and its parent path bit.
 // Backtracking preserves full symbol history without copying 91 words per branch.
 uint history[91];
 for(uint j=0;j<91u;j++){
  uint q=(p.bytes[j>>2]>>(8u*(j&3u)))&255u,base=q*4u,ia,ib,pa=0u,pb=1u;
  bool c=chooseA(a,b,p.tie);
  if(q<=87u){Path w=c?a:b;ia=base+uint(w.st-1);ib=1024u+ia;pa=pb=c?0u:1u;a=b=w;}
  else{
   bool f=branch(a,table[base],table[base+3u]),h=branch(b,table[base],table[base+3u]);
   if((f&&h)||((f||h)&&(c?f:h))){Path w=c?a:b;a=b=w;pa=pb=c?0u:1u;ia=base;ib=base+3u;}
   else{ia=base+uint(a.st-1);ib=base+uint(b.st-1);}
  }
  history[j]=(ia|(pa<<11))|((ib|(pb<<11))<<12);
  a=addWord(a,table[ia]);b=addWord(b,table[ib]);
 }
 bool c=chooseA(a,b,p.tie);Path w=c?a:b;uint lane=c?0u:1u,sw=w.primary?start:other;
 if(w.d>63||w.d< -64){
  uint alt=w.primary?other:start;Word old=table[sw],nw=table[alt];
  int oldstart=p.d+p.l*old.ds,oldlevel=p.l*old.flip,newlevel=p.l*nw.flip,d=p.d+p.l*nw.ds+(w.d-oldstart)*oldlevel*newlevel;
  if(magnitude(d)<magnitude(w.d)){w.d=d;w.l*=oldlevel*newlevel;sw=alt;}
 }
 // Reuse history storage for the selected codeword sequence.
 for(int j=90;j>=0;j--){uint h=(history[j]>>(lane*12u))&4095u;history[j]=h&2047u;lane=h>>11;}
 uint pos=0;int level=p.l;emitWord(out,table[sw],pos,level);
 for(uint j=0;j<91u;j++)emitWord(out,table[history[j]],pos,level);
 out.st=w.st;out.d=w.d;out.l=w.l;out.tail=w.tail;out.index=p.index+1;out.sync=table[sw].bits;
 out.status=w.error|a.error|b.error;if(pos!=1488u||level!=w.l||p.d+out.sum!=w.d)out.status|=4u;
 return out;
}
static inline Output advanceNative(Input p, DEV const Word *table){
 Output out={};
 // Input domain: bounded DSV avoids signed integer overflow in Metal.
 if(p.st<1||p.st>4||p.d< -1000000000||p.d>1000000000||(p.l!=1&&p.l!=-1)||p.tie>1||p.index==0xffffffffu){out.status=2;return out;}
 const uint cat=syncCat(p.index),start=1376u+(p.st<=2?0u:16u)+cat,other=start+8u;
 Path a=startPath(p,table[start],1),b=startPath(p,table[other],0);
 // Each 12-bit lane contains an 11-bit codeword index and its parent path bit.
 // Backtracking preserves full symbol history without copying 91 words per branch.

 for(uint j=0;j<91u;j++){
  uint q=(p.bytes[j>>2]>>(8u*(j&3u)))&255u,base=q*4u,ia,ib;
  bool c=chooseA(a,b,p.tie);
  if(q<=87u){Path w=c?a:b;ia=base+uint(w.st-1);ib=1024u+ia;a=b=w;}
  else{
   bool f=branch(a,table[base],table[base+3u]),h=branch(b,table[base],table[base+3u]);
   if((f&&h)||((f||h)&&(c?f:h))){Path w=c?a:b;a=b=w;ia=base;ib=base+3u;}
   else{ia=base+uint(a.st-1);ib=base+uint(b.st-1);}
  }
  a=addWord(a,table[ia]);b=addWord(b,table[ib]);
 }
 bool c=chooseA(a,b,p.tie);Path w=c?a:b;uint sw=w.primary?start:other;
 if(w.d>63||w.d< -64){
  uint alt=w.primary?other:start;Word old=table[sw],nw=table[alt];
  int oldstart=p.d+p.l*old.ds,oldlevel=p.l*old.flip,newlevel=p.l*nw.flip,d=p.d+p.l*nw.ds+(w.d-oldstart)*oldlevel*newlevel;
  if(magnitude(d)<magnitude(w.d)){w.d=d;w.l*=oldlevel*newlevel;sw=alt;}
 }
 out.st=w.st;out.d=w.d;out.l=w.l;out.tail=w.tail;out.index=p.index+1;out.sync=table[sw].bits;
 out.status=w.error|a.error|b.error;out.sum=w.d-p.d;
 return out;
}
#endif
