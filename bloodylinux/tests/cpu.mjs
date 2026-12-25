// The official RISC-V tests: sh tests/riscv-tests.sh, then node tests/cpu.mjs
import { readFileSync, readdirSync } from "node:fs";
import { Machine, RAM } from "../../site/bloodylinux/machine.js";

const dir = process.argv[2] ?? new URL("../build/riscv-tests/bin/", import.meta.url).pathname;
const wasm = new WebAssembly.Module(readFileSync(process.env.LINUX_WASM ?? new URL("../build/linux.wasm", import.meta.url)));
const machine = new Machine(wasm, 1);

/** Copy a program into memory; returns where it reports its result. */
function load(elf) {
  const v = new DataView(elf.buffer, elf.byteOffset, elf.length), u32 = (at) => v.getUint32(at, true), u16 = (at) => v.getUint16(at, true);
  for (let i = 0, at = u32(28); i < u16(44); i++, at += 32) if (u32(at) === 1) machine.bytes.set(elf.subarray(u32(at + 4), u32(at + 4) + u32(at + 16)), machine.ram + u32(at + 12) - RAM);
  const section = (i) => { const at = u32(32) + i * 40; return { type: u32(at + 4), off: u32(at + 16), size: u32(at + 20), link: u32(at + 24) }; };
  for (let i = 0; i < u16(48); i++) {
    const s = section(i); if (s.type !== 2) continue;
    const names = section(s.link).off;
    for (let at = s.off; at < s.off + s.size; at += 16) if (elf.toString("latin1", names + u32(at), names + u32(at) + 7) === "tohost\0") return u32(at + 4);
  }
  throw new Error("no tohost");
}
// Calling address 0, as a broken program would, must trap: it is not in memory. FENCE.I comes first, to forget
// every remembered instruction.
machine.boot(new Uint8Array(Uint32Array.of(0x0000100F, 0x00000067).buffer), { date: 0 }); machine.run(0, 65536, 3);
if (machine.info(37) !== 1 || machine.info(36) !== 0) throw new Error("jumping to 0 didn't trap");
let passed = 0, failed = 0;
for (const f of readdirSync(dir).filter((f) => f.endsWith(".elf")).sort()) {
  machine.boot(new Uint8Array(4), { date: 0 });
  const host = load(readFileSync(`${dir}/${f}`)) - RAM + machine.ram; let result = 0;
  for (let i = 0; i < 200 && !result; i++) { machine.run(0, 65536, 5000); result = new DataView(machine.e.memory.buffer).getUint32(host, true); }
  if (result === 1) passed++; else { failed++; console.log(`FAILED ${f}: ${result ? "case " + (result >>> 1) : "never finished, pc " + machine.info(32).toString(16)}`); }
}
console.log(`${passed} of ${passed + failed} RISC-V tests pass`);
process.exitCode = failed || !passed ? 1 : 0;
