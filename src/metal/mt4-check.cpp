#include "fixture.hpp"
#include "mt4.hpp"
#include <limits>
#include <iomanip>
struct Check{uint64_t index;double x,y;};
static void check(bool b,const char* s){if(!b)throw std::runtime_error(s);}
int main(int argc,char**argv){try{
 if(argc!=2)throw std::runtime_error("usage: mt4-check fixture");
 const MT4 g;auto points=load<Check>(argv[1]);check(points.size()==40006,"fixture count");
 double err=0;int cursor=-1;
 for(auto p:points){int fresh=-1;auto a=g.point(p.index,cursor),b=g.point(p.index,fresh);check(a==b,"stale cursor differs");err=std::max(err,std::hypot(a[0]-p.x,a[1]-p.y));}
 check(err<1e-8,"JS coordinate mismatch");
 unsigned recovered=0,rejected=0;for(uint64_t i:{uint64_t(0),MT4::total/2,MT4::total-1}){
  int j=-1;auto expected=g.point(i,j);
  for(int bad:{std::numeric_limits<int>::min(),-1,MT4::N,MT4::N+1,std::numeric_limits<int>::max()}){check(g.point(i,bad)==expected,"invalid cursor recovery");check(bad>=0&&bad<MT4::N,"cursor still invalid");recovered++;}
 }
 for(uint64_t i:{MT4::total,MT4::total+1,std::numeric_limits<uint64_t>::max()})for(int j:{-1,0,MT4::N,std::numeric_limits<int>::max()}){try{g.point(i,j);}catch(const std::out_of_range&){rejected++;continue;}throw std::runtime_error("invalid index accepted");}
 std::sort(points.begin(),points.end(),[](auto a,auto b){return a.index<b.index;});cursor=-1;
 for(auto p:points){int j=-1;check(g.point(p.index,cursor)==g.point(p.index,j),"sorted cursor differs");}
 std::cout<<std::setprecision(17)<<"MT4_PASS points="<<points.size()<<" maxErrorMm="<<err<<" recovered="<<recovered<<" rejected="<<rejected<<" sorted="<<points.size()<<"\n";return 0;
 }catch(const std::exception&e){std::cerr<<e.what()<<"\n";return 1;}}
