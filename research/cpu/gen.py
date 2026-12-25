def arm(op):
    x,y,z=op>>6,(op>>3)&7,op&7; p,q=y>>1,y&1
    C="mut c, mut b, rom"
    if x==1: return "halt(mut c, mut b)" if op==0x76 else f"ld({C}, {y}, {z})"
    if x==2: return f"let v = get({C}, {z}); alu(mut c, {y}, v)"
    if x==0:
        if z==0:
            if y==0: return ""
            if y==1: return f"ldsp({C})"
            if y==2: return "c.halted = 2"
            if y==3: return f"jr({C}, true)"
            return f"let go = cond(c, {y-4}); jr({C}, go)"
        if z==1: return f"addhl(mut c, mut b, {p})" if q else f"let v = imm16({C}); set_rp(mut c, {p}, v)"
        if z==2: return (f"let at = ind(mut c, {p}); c.r[7] = b.read(rom, at)" if q else f"let at = ind(mut c, {p}); b.write(rom, at, c.r[7])")
        if z==3: return f"let v = rp(c, {p}); set_rp(mut c, {p}, v {'-' if q else '+'} 1); b.idle()"
        if z==4: return f"inc({C}, {y})"
        if z==5: return f"dec({C}, {y})"
        if z==6: return f"let v = imm({C}); put({C}, {y}, v)"
        return [f"rota(mut c, {y})"]*4+["daa(mut c)","c.r[7] = c.r[7] ^ 0xFF; c.r[6] = c.r[6] | 0x60","c.r[6] = (c.r[6] & 0x80) | 0x10","c.r[6] = (c.r[6] & 0x90) ^ 0x10"] if 0 else ([f"rota(mut c, {y})"]*4+["daa(mut c)","c.r[7] = c.r[7] ^ 0xFF; c.r[6] = c.r[6] | 0x60","c.r[6] = (c.r[6] & 0x80) | 0x10","c.r[6] = (c.r[6] & 0x90) ^ 0x10"])[y]
    if z==0:
        if y<4: return f"retc({C}, {y})"
        return {4:f"let n = imm({C}).to_u16(); b.write(rom, 0xFF00 | n, c.r[7])",5:f"c.sp = spe({C}); b.idle(); b.idle()",6:f"let n = imm({C}).to_u16(); c.r[7] = b.read(rom, 0xFF00 | n)",7:f"let v = spe({C}); set_pair(mut c, 4, v); b.idle()"}[y]
    if z==1:
        if q==0: return f"let v = pop({C}); "+("c.r[7] = (v >> 8).to_u8(); c.r[6] = v.to_u8() & 0xF0" if p==3 else f"set_pair(mut c, {p*2}, v)")
        return [f"ret({C})",f"c.ime = 1; ret({C})","c.pc = pair(c, 4)","c.sp = pair(c, 4); b.idle()"][p]
    if z==2:
        if y<4: return f"let go = cond(c, {y}); jp({C}, go)"
        return {4:"b.write(rom, 0xFF00 | c.r[1].to_u16(), c.r[7])",5:f"let t = imm16({C}); b.write(rom, t, c.r[7])",6:"c.r[7] = b.read(rom, 0xFF00 | c.r[1].to_u16())",7:f"let t = imm16({C}); c.r[7] = b.read(rom, t)"}[y]
    if z==3: return {0:f"jp({C}, true)",1:f"cb({C})",6:"c.ime = 0; c.ei = 0",7:"c.ei = 1"}.get(y,"c.locked = 1")
    if z==4: return f"let go = cond(c, {y}); call({C}, go)" if y<4 else "c.locked = 1"
    if z==5:
        if q==0: return (f"let hi = c.r[7]; let lo = c.r[6]" if p==3 else f"let hi = c.r[{p*2}]; let lo = c.r[{p*2+1}]")+f"; push({C}, hi, lo)"
        return f"call({C}, true)" if p==0 else "c.locked = 1"
    if z==6: return f"let v = imm({C}); alu(mut c, {y}, v)"
    return f"call_to({C}, {y*8})"
H="fn {n}<B: Bus>(mut c: Cpu, mut b: B, rom: [u8]) {{\n    let op = imm(mut c, mut b, rom)\n"
out="namespace gbproto\n\n@overflow(wrap)\n"+H.format(n="step_flat")+"    match op {\n"
for i in range(256): out+=f"        0x{i:02X} => {{ {arm(i)} }}\n"
out+="    }\n}\n\n@overflow(wrap)\n"+H.format(n="step_fields")
out+="""    let y = ((op >> 3) & 7).to_u64()
    let z = (op & 7).to_u64()
    if op == 0x76 { halt(mut c, mut b); return }
    if (op >> 6) == 1 { ld(mut c, mut b, rom, y, z); return }
    if (op >> 6) == 2 { let v = get(mut c, mut b, rom, z); alu(mut c, y, v); return }
    if op < 0x40 && z == 4 { inc(mut c, mut b, rom, y); return }
    if op < 0x40 && z == 5 { dec(mut c, mut b, rom, y); return }
    if op < 0x40 && z == 6 { let v = imm(mut c, mut b, rom); put(mut c, mut b, rom, y, v); return }
    if op >= 0xC0 && z == 6 { let v = imm(mut c, mut b, rom); alu(mut c, y, v); return }
    match op {
"""
for i in range(256):
    x,z=i>>6,i&7
    if x in(1,2) or (x==0 and z in(4,5,6)) or (x==3 and z==6): continue
    out+=f"        0x{i:02X} => {{ {arm(i)} }}\n"
out+="        _ => {}\n    }\n}\n"
open("core/step.blood","w").write(out)
