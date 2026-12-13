#pragma once
#include "encoder.hpp"
#include <fstream>
#include <vector>
#include <string>
#include <stdexcept>
#include <iostream>
#include <chrono>
#include <cstring>
static_assert(sizeof(Word)==28&&sizeof(Input)==112&&sizeof(Output)==220,"binary ABI");
template<class T> std::vector<T> load(const std::string& path){
 std::ifstream f(path,std::ios::binary|std::ios::ate);if(!f)throw std::runtime_error("open "+path);auto n=f.tellg();if(n<=0||n%sizeof(T))throw std::runtime_error("size "+path);
 std::vector<T> a(size_t(n)/sizeof(T));f.seekg(0);if(!f.read(reinterpret_cast<char*>(a.data()),n))throw std::runtime_error("read "+path);return a;
}
struct Fixture{std::vector<Word> table;std::vector<Input> in;std::vector<Output> expected;
 explicit Fixture(std::string root):table(load<Word>(root+"/table.bin")),in(load<Input>(root+"/inputs.bin")),expected(load<Output>(root+"/expected.bin")){if(table.size()!=1408||in.size()!=expected.size())throw std::runtime_error("fixture mismatch");}
};
inline void compare(const Fixture& f,const Output* out){for(size_t i=0;i<f.in.size();i++){if(std::memcmp(out+i,&f.expected[i],sizeof(Output))){std::cerr<<"MISMATCH case "<<i<<" input "<<f.in[i].st<<"/"<<f.in[i].d<<"/"<<f.in[i].l<<"/"<<f.in[i].index<<" status "<<out[i].status<<"\n";for(int j=0;j<47;j++)if(out[i].mask[j]!=f.expected[i].mask[j]){std::cerr<<"wave word "<<j<<" got "<<out[i].mask[j]<<" expected "<<f.expected[i].mask[j]<<"\n";break;}throw std::runtime_error("bit-exact mismatch");}}}
