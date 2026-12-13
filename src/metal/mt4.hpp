// SPDX-License-Identifier: GPL-3.0-only
#pragma once
// Exact port of the MT4 table model; monotonically advancing interval cursor.
#include <array>
#include <vector>
#include <cmath>
#include <algorithm>
#include <stdexcept>
#include <cstdint>
struct MT4 {
 static constexpr double ri=24.015143514319156,ro=58.118201704080306,T=.0001333,pi=3.14159265358979323846;
 static constexpr int N=65536;static constexpr uint64_t total=2297888ull*38688;
 double dr=(ro-ri)/N,b,theta0,pitch40;std::vector<double>A=std::vector<double>(N+1),B=std::vector<double>(N+1);
 static double shape(double x){return 1+x*(4.2513447462346762e-5+x*(-8.96041008950016e-5+x*5.4740005378760548e-5));}
 static double value(const std::vector<double>& a,double u){int i=std::min(N-1,int(u));return a[i]+(u-i)*(a[i+1]-a[i]);}
 MT4(){for(int i=0;i<N;i++){double x=(i+.5)/N,v=dr/shape(x);A[i+1]=A[i]+(ri+(i+.5)*dr)*v;B[i+1]=B[i]+v;}b=A[N]/(total*T);double u=(40-ri)/dr;theta0=value(B,u)/b;pitch40=2*pi*b*shape(u/N);}
 std::array<double,2> point(uint64_t index,int& j) const{
  double s=(index+.5)*T*b;
  if(j<0||s<A[j])j=int(std::upper_bound(A.begin(),A.end(),s)-A.begin())-1;
  while(j+1<N&&A[j+1]<=s)++j;
  double u=j+(s-A[j])/(A[j+1]-A[j]),r=ri+u*dr,th=value(B,u)/b-theta0;
  double h=std::sin(th/2);return {(r-40)-2*r*h*h,r*std::sin(th)};
 }
};
