// SPDX-License-Identifier: GPL-3.0-only
#pragma once
// R=40 mm specialization of src/stereo/mt4-geometry.mjs (Float64 table model).
// Source: d-br/apps/dvd-art-js/core.mjs @ 2e359d99462bc1330bac76e9ff4614716dce8388;
// DiscImageStudio v1.8.0 JS port. Not a calibrated physical geometry.
// Cursor is a hint; arbitrary invalid or stale cursors are recovered.
#include <array>
#include <vector>
#include <cmath>
#include <algorithm>
#include <stdexcept>
#include <cstdint>
struct MT4 {
 static constexpr double ri=24.015143514319156,ro=58.118201704080306,T=.0001333,pi=3.14159265358979323846;
 static constexpr int N=65536;static constexpr uint64_t total=2297888ull*38688;
private:
 double dr=(ro-ri)/N,b,theta0_,pitch40_;std::vector<double>A=std::vector<double>(N+1),B=std::vector<double>(N+1);
 static double shape(double x){return 1+x*(4.2513447462346762e-5+x*(-8.96041008950016e-5+x*5.4740005378760548e-5));}
 static double value(const std::vector<double>& a,double u){int i=std::min(N-1,int(u));return a[i]+(u-i)*(a[i+1]-a[i]);}
public:
 MT4(){for(int i=0;i<N;i++){double x=(i+.5)/N,v=dr/shape(x);A[i+1]=A[i]+(ri+(i+.5)*dr)*v;B[i+1]=B[i]+v;}b=A[N]/(total*T);double u=(40-ri)/dr;theta0_=value(B,u)/b;pitch40_=2*pi*b*shape(u/N);}
 double theta0() const{return theta0_;}
 double pitch40() const{return pitch40_;}
 std::array<double,2> point(uint64_t index,int& j) const{
  if(index>=total)throw std::out_of_range("channel outside MT4");
  double s=(index+.5)*T*b;
  if(j<0||j>=N||s<A[j])j=int(std::upper_bound(A.begin(),A.end(),s)-A.begin())-1;
  if(j<0||j>=N)throw std::out_of_range("MT4 interpolation cursor");
  while(j+1<N&&A[j+1]<=s)++j;
  double u=j+(s-A[j])/(A[j+1]-A[j]),r=ri+u*dr,th=value(B,u)/b-theta0_;
  double h=std::sin(th/2);return {(r-40)-2*r*h*h,r*std::sin(th)};
 }
};
