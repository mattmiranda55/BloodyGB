import fs from 'fs';
const e=(await WebAssembly.instantiate(fs.readFileSync(process.argv[2]),{})).instance.exports; e.__wasm_call_ctors?.();
const n=e.gb_test_size()>>>0,p=e.blood_alloc(n,16)>>>0,u=new Uint8Array(e.memory.buffer,p,n);
let bad=0,first='';
for(let a=0;a<256;a++)for(let k=0;k<16;k++){const f=k<<4;
  // Independent oracle: follows SameBoy Core/sm83_cpu.c daa(), Expat licence, (c) Lior Halphon.
  let r=a,F=f&~0x80; if(F&0x40){if(F&0x20)r=(r-6)&0xFF;if(F&0x10)r-=0x60}else{if((F&0x20)||(r&15)>9)r+=6;if((F&0x10)||r>0x9F)r+=0x60}
  if((r&0xFF)===0)F|=0x80;if((r&0x100)===0x100)F|=0x10;F&=~0x20;r&=0xFF;
  u.fill(0,0,60);u[7]=a;u[6]=f;u[52]=0x27;e[process.argv[3]](p);
  if(u[7]!==r||u[6]!==F){bad++;first||=`a=${a.toString(16)} f=${f.toString(16)} got ${u[7]},${u[6]} want ${r},${F}`}}
if(bad)process.exitCode=1;
console.log(process.argv[2],process.argv[3],'DAA inputs 4096 mismatches',bad,first);
