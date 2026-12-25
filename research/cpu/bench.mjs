// node bench.mjs [rounds]   Every sample gets its own process: V8 can tier identical modules
// differently inside one process, which showed up as a false 2x gap.
import fs from 'fs';
import {execFileSync} from 'child_process';
import {fileURLToPath} from 'url';
function loopRom(){const r=new Uint8Array(32768);
 r.set([0x21,0,0xC0,0x11,0,0xD0,0x06,0, 0x2A,0x80,0xA9,0x07,0x12,0x13,0x4F,0xCB,0x37,0xF5,0xF1,0x05,0x20,0xF2, 0xCD,0x80,0x01,0x18,0xE5],0x100);
 r.set([0xFA,0x10,0xC0,0xCE,5,0x27,0xEA,0x10,0xC0,0xCB,0x5F,0xC8,0xCB,0x3F,0xE0,0x80,0xC9],0x180);return r}
function mixRom(){ // 16 KB of random straight-line instructions, so dispatch is hard to predict
 const r=new Uint8Array(32768);let s=12345,x=()=>(s=(Math.imul(s,1103515245)+12345)>>>0)>>>16;let p=0x100;
 r.set([0x21,0,0xC1],p);p+=3;
 while(p<0x3F00){const k=x()%100;
  if(k<30){let o=0x40+x()%64;if(o===0x76||(o>=0x60&&o<0x70)||(o&7)===6&&0)o=0x78;r[p++]=o}
  else if(k<55)r[p++]=0x80+x()%64;
  else if(k<65)r[p++]=[0x04,0x05,0x0C,0x0D,0x14,0x15,0x1C,0x1D,0x3C,0x3D][x()%10];
  else if(k<72){r[p++]=[0x06,0x0E,0x16,0x1E,0x3E][x()%5];r[p++]=x()}
  else if(k<80){r[p++]=[0x20,0x28,0x30,0x38][x()%4];r[p++]=1;r[p++]=0x00}
  else if(k<88){r[p++]=0xCB;let o=x()&255;if((o&7)===4||(o&7)===5)o^=4;r[p++]=o}
  else if(k<92){r[p++]=0xF5;r[p++]=0xC1}
  else if(k<96){r[p++]=0xEA;r[p++]=x();r[p++]=0xC0+(x()&15)}
  else {r[p++]=0xFA;r[p++]=x();r[p++]=0xC0+(x()&15)}
 }
 r.set([0xC3,0,1],p);return r}

const cases=[['Blood, flat match','gb.wasm','gb_bench_flat'],['Blood, field decode','gb.wasm','gb_bench_fields'],['C twin (clang -O3)','twin.wasm','gb_bench_flat']];
if(process.argv[2]==='one'){
  const [,,,f,fn,which]=process.argv;
  const e=(await WebAssembly.instantiate(fs.readFileSync(f),{})).instance.exports;e.__wasm_call_ctors?.();
  const n=e.gb_rig_size()>>>0,p=e.blood_alloc(n,16)>>>0,q=e.blood_alloc(32768,16)>>>0;
  new Uint8Array(e.memory.buffer).set(which==='loop'?loopRom():mixRom(),q);
  const N=which==='loop'?40e6:15e6,ts=[];let h=0;
  for(let i=0;i<6;i++){const u=new Uint8Array(e.memory.buffer,p,n);u.fill(0);u[8]=0xFE;u[9]=0xFF;u[11]=1;u[28]=1;
    const t=performance.now();e[fn](p,q,32768,N);if(i>1)ts.push(performance.now()-t);
    h=0;for(const v of u)h=(Math.imul(h,31)+v)>>>0}
  ts.sort((a,b)=>a-b);console.log(JSON.stringify([(N/1048576)/(ts[1]/1e3),h]));
}else{
  const rounds=+(process.argv[2]||7),self=fileURLToPath(import.meta.url);
  for(const which of ['loop','mix']){const got=cases.map(()=>[]),states=new Set();
    for(let r=0;r<rounds;r++)cases.forEach(([,f,fn],i)=>{const [x,h]=JSON.parse(execFileSync('node',[self,'one',f,fn,which]));got[i].push(x);states.add(h)});
    if(states.size!==1)throw new Error('final machine states differ, timings are meaningless');
    cases.forEach(([l],i)=>{const g=got[i].sort((a,b)=>a-b);console.log(which.padEnd(5),l.padEnd(20),`${g[rounds>>1].toFixed(0)}x real time (min ${g[0].toFixed(0)}, max ${g.at(-1).toFixed(0)}, n=${rounds})`)})}
}
