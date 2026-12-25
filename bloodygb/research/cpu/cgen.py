import re,subprocess
src=open('core/step.blood').read()
flat=src.split('fn step_flat')[1].split('@overflow(wrap)')[0]
arms=re.findall(r'(0x[0-9A-F]{2}) => \{ (.*) \}',flat)
out=[]
for op,body in arms:
    b=body.replace('mut c, mut b, rom','c, b, rom').replace('mut c, mut b','c, b').replace('mut c','c')
    b=re.sub(r'\b(cond|pair|rp)\(c',r'\1(c',b)
    b=b.replace('c.','c->').replace('b.read(rom, ','rd(b, rom, ').replace('b.write(rom, ','wr(b, rom, ').replace('b.idle()','tick(b)')
    b=re.sub(r'\.to_u(8|16)\(\)','',b)
    b=re.sub(r'let (\w+) =',lambda m:'__auto_type %s ='%m[1],b)
    b=re.sub(r'\(v >> 8\)','(u8)(v >> 8)',b).replace(', true)',', 1)')
    out.append(f'case {op}: {{ {b}; break; }}')
head=r'''
typedef unsigned char u8; typedef unsigned short u16; typedef unsigned u32; typedef unsigned long usz;
#define I static inline __attribute__((always_inline))
typedef struct { u8 r[8]; u16 sp, pc; u8 ime, ei, halted, locked; } Cpu;
typedef struct { u32 cycles, div, tima, bank, iflag; u8 vram[8192], wram[8192], hram[256]; } Board;
typedef struct { Cpu cpu; Board bus; } Rig;
typedef struct { const u8 *p; usz n; } Rom;
I void tick(Board*b){ u32 old=b->div; b->cycles++; b->div=old+4; if(old&~b->div&0x200){ if(++b->tima==256){b->tima=0;b->iflag|=4;} } }
I u8 rd(Board*b,Rom r,u16 a){ tick(b); if(a<0x4000) return a<r.n?r.p[a]:0xFF; if(a<0x8000){ usz i=(a&0x3FFF)+(usz)b->bank*0x4000; return i<r.n?r.p[i]:0xFF; } if(a<0xA000) return b->vram[a&0x1FFF]; if(a<0xC000) return 0xFF; if(a<0xFE00) return b->wram[a&0x1FFF]; return b->hram[a&0xFF]; }
I void wr(Board*b,Rom r,u16 a,u8 v){ tick(b); if(a<0x8000) b->bank=v; else if(a<0xA000) b->vram[a&0x1FFF]=v; else if(a<0xC000); else if(a<0xFE00) b->wram[a&0x1FFF]=v; else b->hram[a&0xFF]=v; }
#define P Cpu*c, Board*b, Rom rom
I u16 pair(Cpu*c,int i){return c->r[i]<<8|c->r[i+1];} I void set_pair(Cpu*c,int i,u16 v){c->r[i]=v>>8;c->r[i+1]=v;}
I u16 rp(Cpu*c,int p){return p==3?c->sp:pair(c,p*2);} I void set_rp(Cpu*c,int p,u16 v){if(p==3)c->sp=v;else set_pair(c,p*2,v);}
I u8 zf(u8 v){return v?0:0x80;}
I u8 imm(P){return rd(b,rom,c->pc++);} I u16 imm16(P){u8 lo=imm(c,b,rom);u8 hi=imm(c,b,rom);return hi<<8|lo;}
I u8 get(P,int i){return i==6?rd(b,rom,pair(c,4)):c->r[i];} I void put(P,int i,u8 v){if(i==6)wr(b,rom,pair(c,4),v);else c->r[i]=v;}
I void ld(P,int y,int z){put(c,b,rom,y,get(c,b,rom,z));}
I u8 sf(u32 a,u32 v,u32 r){return zf(r)|0x40|((a^v^r)&0x10)<<1|((r>>4)&0x10);} I void af(Cpu*c,u32 a,u32 v,u32 r){c->r[7]=r;c->r[6]=zf(r)|((a^v^r)&0x10)<<1|((r>>4)&0x10);}
I void alu(Cpu*c,int y,u8 v){u32 a=c->r[7],cy=(c->r[6]>>4)&1,r;switch(y){case 0:af(c,a,v,a+v);break;case 1:af(c,a,v,a+v+cy);break;case 2:r=a-v;c->r[6]=sf(a,v,r);c->r[7]=r;break;case 3:r=a-v-cy;c->r[6]=sf(a,v,r);c->r[7]=r;break;case 4:c->r[7]&=v;c->r[6]=zf(c->r[7])|0x20;break;case 5:c->r[7]^=v;c->r[6]=zf(c->r[7]);break;case 6:c->r[7]|=v;c->r[6]=zf(c->r[7]);break;default:r=a-v;c->r[6]=sf(a,v,r);}}
I void inc(P,int i){u8 r=get(c,b,rom,i)+1;c->r[6]=(c->r[6]&0x10)|zf(r)|((r&15)?0:0x20);put(c,b,rom,i,r);}
I void dec(P,int i){u8 r=get(c,b,rom,i)-1;c->r[6]=(c->r[6]&0x10)|0x40|zf(r)|((r&15)==15?0x20:0);put(c,b,rom,i,r);}
I u8 rot(Cpu*c,int y,u8 v){u8 cy=(c->r[6]>>4)&1,r,o;switch(y){case 0:r=v<<1|v>>7;o=v>>7;break;case 1:r=v>>1|v<<7;o=v&1;break;case 2:r=v<<1|cy;o=v>>7;break;case 3:r=v>>1|cy<<7;o=v&1;break;case 4:r=v<<1;o=v>>7;break;case 5:r=v>>1|(v&0x80);o=v&1;break;case 6:r=v<<4|v>>4;o=0;break;default:r=v>>1;o=v&1;}c->r[6]=zf(r)|o<<4;return r;}
I void rota(Cpu*c,int y){c->r[7]=rot(c,y,c->r[7]);c->r[6]&=0x10;}
static __attribute__((noinline)) void daa(Cpu*c){u8 f=c->r[6],a=c->r[7],adj=0,cy=f&0x10;if((f&0x20)||(!(f&0x40)&&(a&15)>9))adj=6;if(cy||(!(f&0x40)&&a>0x99)){adj|=0x60;cy=0x10;}u8 r=(f&0x40)?a-adj:a+adj;c->r[7]=r;c->r[6]=zf(r)|(f&0x40)|cy;}
I void addhl(Cpu*c,Board*b,int p){u32 h=pair(c,4),v=rp(c,p),r=h+v;c->r[6]=(c->r[6]&0x80)|((h^v^r)&0x1000)>>7|((r>>12)&0x10);set_pair(c,4,r);tick(b);}
I u16 spe(P){u32 e=imm(c,b,rom),s=c->sp,l=(s&0xFF)+e;c->r[6]=((s^e^l)&0x10)<<1|((l>>4)&0x10);return s+(signed char)e;}
I int cond(Cpu*c,int y){u8 f=c->r[6];return y==0?!(f&0x80):y==1?!!(f&0x80):y==2?!(f&0x10):!!(f&0x10);}
I void jr(P,int go){signed char e=imm(c,b,rom);if(go){c->pc+=e;tick(b);}} I void jp(P,int go){u16 t=imm16(c,b,rom);if(go){c->pc=t;tick(b);}}
I void push(P,u8 hi,u8 lo){tick(b);wr(b,rom,--c->sp,hi);wr(b,rom,--c->sp,lo);} I u16 pop(P){u8 lo=rd(b,rom,c->sp++);u8 hi=rd(b,rom,c->sp++);return hi<<8|lo;}
I void call_to(P,u16 t){u16 pc=c->pc;push(c,b,rom,pc>>8,pc);c->pc=t;} I void call(P,int go){u16 t=imm16(c,b,rom);if(go)call_to(c,b,rom,t);}
I void ret(P){c->pc=pop(c,b,rom);tick(b);} I void retc(P,int y){tick(b);if(cond(c,y))ret(c,b,rom);}
I u16 ind(Cpu*c,int p){u16 at=pair(c,p>1?4:p*2);if(p==2)set_pair(c,4,at+1);if(p==3)set_pair(c,4,at-1);return at;}
I void ldsp(P){u16 t=imm16(c,b,rom);wr(b,rom,t,c->sp);wr(b,rom,t+1,c->sp>>8);} I void halt(Cpu*c,Board*b){c->halted=1;}
static void cb(P){u8 op=imm(c,b,rom);int y=(op>>3)&7,z=op&7;u8 v=get(c,b,rom,z),bit=1<<y;switch(op>>6){case 0:put(c,b,rom,z,rot(c,y,v));break;case 1:c->r[6]=(c->r[6]&0x10)|0x20|zf(v&bit);break;case 2:put(c,b,rom,z,v&~bit);break;default:put(c,b,rom,z,v|bit);}}
I void step(P){u8 op=imm(c,b,rom);switch(op){
'''
tail='''}}
__attribute__((export_name("gb_bench_flat"))) void bench(Rig*t,const u8*p,usz n,u32 cycles){Rom rom={p,n};while(t->bus.cycles<cycles)step(&t->cpu,&t->bus,rom);}
__attribute__((export_name("gb_rig_size"))) u32 sz(void){return sizeof(Rig);}
static u8 heap[1<<22] __attribute__((aligned(16)));static usz top;
__attribute__((export_name("blood_alloc"))) void*al(usz n,usz a){void*r=heap+top;top+=(n+15)&~15ul;return r;}
'''
open('twin.c','w').write(head+'\n'.join(out)+tail)
