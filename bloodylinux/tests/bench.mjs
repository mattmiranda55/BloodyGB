// Speed: node tests/bench.mjs [kernel] [wasm]. Prints millions of instructions a second.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { Machine, ASLEEP } from "../../site/bloodylinux/machine.js";
const file = readFileSync(process.argv[2] ?? new URL("../../site/bloodylinux/linux.bin", import.meta.url)), image = file[0] === 0x1F ? gunzipSync(file) : file;
const m = new Machine(new WebAssembly.Module(readFileSync(process.argv[3] ?? new URL("../build/linux.wasm", import.meta.url))), 64);
let now = 0, text = "";
/** Run `count` instructions, or until `done`; returns the milliseconds it took. */
function run(count, done = () => false) {
  const end = m.instructions + count; let took = 0;
  while (m.instructions < end && !done(text)) { const t = performance.now(), r = m.run(now, 655, Math.min(1e6, end - m.instructions)); took += performance.now() - t; text += Buffer.from(m.output()); now = r === ASLEEP ? m.alarm : m.time; }
  return took;
}
const type = (s) => { text = ""; m.input(Buffer.from(s)); };
m.boot(image, { date: 0, seed: new Uint8Array(32) });
const boot = run(1e9, (t) => t.includes("\x1b[6n")); type("\x1b[24;80R"); run(1e8, (t) => /# $/.test(t));
console.log(`boot              ${boot.toFixed(0)} ms`);
for (const [name, command] of [["integer sums", "i=0; while i<1e9 do i=i+1 end"], ["function calls", "local function f(n) return n<2 and n or f(n-1)+f(n-2) end print(f(40))"], ["text", "local t={} for i=1,1e8 do t[i%1000]=tostring(i) end"], ["floating point", "local x=1.5 while true do x=math.sqrt(x*x+1)/1.01 end"]]) {
  type(`lua -e '${command}'\r`); run(3e7); const rounds = Array.from({ length: 6 }, () => 1e8 / run(1e8) / 1e3); type("\x03"); run(1e8, (t) => /# $/.test(t));
  console.log(`${name.padEnd(17)} ${Math.max(...rounds).toFixed(0)} million instructions a second`);
}
