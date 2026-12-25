// Every kind of instruction, one at a time: node tests/cpu.mjs
//
// expected.bin has a checksum of what each of 20,000 random instructions leaves in the registers and
// memory, taken from Mednafen (see mednafen/README.md). Bit searches are checked against the short
// model below instead, because Mednafen slips when a downward search crosses into the next word.
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { VirtualBoy } from "./vb.mjs";
import { makeCases, hash } from "./cases.mjs";

const COUNT = 20000, file = new URL("expected.bin", import.meta.url), { memory, cases } = makeCases(COUNT);

function search(io, op, mem) {
  const want = op >> 1 & 1, way = op & 1 ? -1 : 1, r = Uint32Array.from(io.subarray(0, 36));
  let at = (r[30] >>> 2) * 32 + (r[27] & 31), left = r[28], found = false;
  while (left && !(found = (mem[(at >>> 5) & 16383] >>> (at & 31) & 1) === want)) { at += way; left--; r[29]++; }
  if (found) at -= way;
  r[27] = at & 31; r[30] = (at - (at & 31)) / 8; r[28] = left; r[33] = r[33] & ~1 | (found ? 0 : 1); r[32] += 2;
  return r;
}

if (process.argv[2] === "--update") {
  const run = spawnSync(process.argv[3], { input: Buffer.concat([Buffer.from(memory.buffer), Buffer.from(cases.buffer)]), maxBuffer: 1 << 28 });
  if (run.stdout.length !== COUNT * 4) throw new Error("the reference stopped early");
  writeFileSync(file, run.stdout);
}
const packed = readFileSync(file), expected = new Uint32Array(packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.length));
const vb = new VirtualBoy(new Uint8Array(1024)), wram = vb.wram(), bad = new Map();
let failed = 0;
for (let i = 0; i < COUNT; i++) {
  const c = cases.subarray(i * 35, i * 35 + 35), op = c[34] >>> 10 & 63, sub = c[34] & 31, io = new Uint32Array(36);
  wram.set(memory); wram[(c[32] & 0xFFFF) >> 2] = c[34];
  io.set(c.subarray(0, 34)); io[34] = 0xFFF0;
  const model = op === 0x1F && sub < 4 ? hash(wram, hash(search(io, sub, wram).subarray(1))) : expected[i];
  const got = hash(wram, hash(vb.step(io).subarray(1, 36)));
  if (got !== model) { failed++; const k = op.toString(16) + (op === 0x1F ? "." + sub : op === 0x3E ? "." + (c[34] >>> 26) : ""); bad.set(k, (bad.get(k) ?? 0) + 1); }
}
console.log(`${COUNT - failed} of ${COUNT} instructions agree`, failed ? [...bad].map(([k, n]) => `${k}: ${n}`).join(", ") : "");
process.exitCode = failed ? 1 : 0;
