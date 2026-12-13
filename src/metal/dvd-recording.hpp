#pragma once
// Native RS-PC recording model, port of src/stereo/oracle/dvd-recording.mjs.
#include <array>
#include <cstdint>
#include <cstring>
#include <algorithm>
#include <stdexcept>
using Byte=uint8_t;
constexpr uint32_t HOST=32768,RECORD=37856,FRAMES=416,FRAME_T=1488;
constexpr uint64_t BLOCK_T=uint64_t(FRAMES)*FRAME_T,TOTAL_BLOCKS=143618,TOTAL_HOST=TOTAL_BLOCKS*HOST;
using Record=std::array<Byte,RECORD>;
class DvdRecording{
 std::array<std::array<Byte,256>,256> mul{};
 std::array<uint32_t,256> crc{};
 std::array<std::array<Byte,17>,3> gen{};
 static Byte gf(unsigned a,unsigned b){unsigned p=0;while(b){if(b&1)p^=a;b>>=1;a<<=1;if(a&256)a^=0x11d;}return Byte(p);}
 void parity(const Byte* data,unsigned len,unsigned n,Byte* out)const{
  const auto& g=gen[n==2?0:n==10?1:2];Byte x[208]={};std::memcpy(x,data,len);
  for(unsigned i=0;i<len;i++){Byte a=x[i];if(a){const auto& row=mul[a];for(unsigned j=1;j<=n;j++)x[i+j]^=row[g[j]];}}
  std::memcpy(out,x+len,n);
 }
public:
 DvdRecording(){for(unsigned a=0;a<256;a++){for(unsigned b=0;b<256;b++)mul[a][b]=gf(a,b);uint32_t r=a<<24;for(int j=0;j<8;j++)r=(r<<1)^((r>>31)?0x80000011u:0u);crc[a]=r;}
  unsigned k=0;for(unsigned n:{2u,10u,16u}){auto &p=gen[k++];p[0]=1;Byte a=1;for(unsigned j=0;j<n;j++){for(int i=int(j);i>=0;i--)p[i+1]^=mul[p[i]][a];a=mul[a][2];}}
 }
 Record build(const Byte* host,uint32_t psn)const{
  if(psn>0xfffff0u||psn%16)throw std::runtime_error("invalid PSN");
  constexpr uint32_t presets[]={1,0x5500,2,0x2a00,4,0x5400,8,0x2800,0x10,0x5000,0x20,0x2001,0x40,0x4002,0x80,5};
  std::array<Byte,2048> mask{};uint32_t s=presets[(psn>>4)&15];for(auto &v:mask){v=Byte(s);for(int j=0;j<8;j++)s=((s<<1)|(((s>>14)^(s>>10))&1))&0x7fff;}
  std::array<std::array<Byte,182>,208> ecc{};
  for(unsigned i=0;i<16;i++){
   Byte f[2064]={};uint32_t p=psn+i;f[1]=Byte(p>>16);f[2]=Byte(p>>8);f[3]=Byte(p);parity(f,4,2,f+4);std::memcpy(f+12,host+i*2048,2048);
   uint32_t e=0;for(unsigned j=0;j<2060;j++)e=(e<<8)^crc[(e>>24)^f[j]];
   for(unsigned j=0;j<4;j++)f[2060+j]=Byte(e>>(24-8*j));
   for(unsigned j=0;j<2048;j++)f[12+j]^=mask[j];
   for(unsigned j=0;j<12;j++)std::memcpy(ecc[i*12+j].data(),f+j*172,172);
  }
  for(unsigned c=0;c<172;c++){Byte x[192],po[16];for(unsigned r=0;r<192;r++)x[r]=ecc[r][c];parity(x,192,16,po);for(unsigned r=0;r<16;r++)ecc[192+r][c]=po[r];}
  for(auto &r:ecc)parity(r.data(),172,10,r.data()+172);
  Record out{};for(unsigned i=0;i<16;i++){for(unsigned r=0;r<12;r++)std::memcpy(out.data()+(i*13+r)*182,ecc[i*12+r].data(),182);std::memcpy(out.data()+(i*13+12)*182,ecc[192+i].data(),182);}
  return out;
 }
};
