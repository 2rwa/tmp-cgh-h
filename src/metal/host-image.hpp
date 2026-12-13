#pragma once
#include <sys/mman.h>
#include <sys/stat.h>
#include <fcntl.h>
#include <unistd.h>
#include <cerrno>
#include <stdexcept>
#include <string>
#include <cstdint>
#include <vector>
class HostImage {
 int fd=-1;uint8_t* p=nullptr;uint64_t size;
 public:
 HostImage(std::string path,uint64_t n,bool create):size(n){
  fd=open(path.c_str(),O_RDWR|(create?O_CREAT|O_EXCL:0),0600);if(fd<0)throw std::runtime_error("open ISO "+path);
  struct stat s{};if((create&&ftruncate(fd,off_t(n)))||fstat(fd,&s)||uint64_t(s.st_size)!=n){close(fd);throw std::runtime_error("ISO size");}
  void* x=mmap(nullptr,n,PROT_READ|PROT_WRITE,MAP_SHARED,fd,0);if(x==MAP_FAILED){close(fd);throw std::runtime_error("mmap ISO");}p=static_cast<uint8_t*>(x);
 }
 ~HostImage(){if(p)munmap(p,size);if(fd>=0)close(fd);}
 HostImage(const HostImage&)=delete;HostImage& operator=(const HostImage&)=delete;
 uint8_t* data(){return p;} const uint8_t* data()const{return p;}
 void flush(){if(msync(p,size,MS_SYNC)||fsync(fd))throw std::runtime_error("flush ISO");}
 uint64_t residentBytes()const{long page=sysconf(_SC_PAGESIZE);size_t n=(size+page-1)/page;std::vector<unsigned char> v(n);if(mincore(p,size,reinterpret_cast<
 #ifdef __APPLE__
 char*
 #else
 unsigned char*
 #endif
 >(v.data())))throw std::runtime_error("mincore");uint64_t a=0;for(auto x:v)a+=(x&1)?page:0;return a;}
};
