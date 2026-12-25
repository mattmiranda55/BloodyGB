import fs from 'fs';
const [,, wasm, dir, part=0, parts=1]=process.argv, fn='gb_test_step'; const DIR=dir.replace(/\/?$/,'/');
const e=(await WebAssembly.instantiate(fs.readFileSync(wasm),{})).instance.exports; e.__wasm_call_ctors?.();
const n=e.gb_test_size()>>>0,p=e.blood_alloc(n,16)>>>0;
const u=new Uint8Array(e.memory.buffer,p,n), d=new DataView(e.memory.buffer,p,n);
// Cpu: r[8] sp@8 pc@10 ime@12 ei@13 mode@14 | n@16 addr@20 val@36 kind@44 mem@52
const MEM=52, R=['b','c','d','e','h','l','f','a'];
let total=0,bad=0; const badOps=new Map();
for(const [k,f] of fs.readdirSync(DIR).entries()){ if(k%parts!=part) continue;
  for(const t of JSON.parse(fs.readFileSync(DIR+f))){
    const i=t.initial,o=t.final; u.fill(0,0,MEM);
    R.forEach((k,j)=>u[j]=i[k]); d.setUint16(8,i.sp,true); d.setUint16(10,i.pc,true); u[12]=i.ime;
    for(const [a,v] of i.ram) u[MEM+a]=v;
    e[fn](p); total++;
    let why='';
    R.forEach((k,j)=>{if(u[j]!==o[k])why+=` ${k}:${u[j]}!=${o[k]}`});
    if(d.getUint16(8,true)!==o.sp)why+=' sp'; if(d.getUint16(10,true)!==o.pc)why+=' pc';
    if(u[12]!==o.ime)why+=' ime'; if((o.ei||0)!==u[13])why+=' ei';
    for(const [a,v] of o.ram) if(u[MEM+a]!==v)why+=` ram${a}`;
    if(f!=='76.json'&&f!=='10.json'){ // the suite pads HALT and STOP with two dummy cycles
      if(d.getUint32(16,true)!==t.cycles.length)why+=` cycles ${d.getUint32(16,true)}!=${t.cycles.length}`;
      t.cycles.forEach(([a,v,k],j)=>{const kk=k==='r-m'?1:k==='-wm'?2:0;
        if(u[44+j]!==kk||(kk&&(d.getUint16(20+2*j,true)!==a||u[36+j]!==v)))why+=` bus${j}`});
    }
    if(why){bad++; if(!badOps.has(f))badOps.set(f,[0,t.name+why]); badOps.get(f)[0]++;}
  }
}
if(bad)process.exitCode=1;
console.log(`SM83 part ${+part+1} of ${parts}: ${total} cases, ${bad} failed`,...[...badOps].slice(0,12));
