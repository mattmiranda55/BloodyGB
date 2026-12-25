// Boot Linux and use it: node tests/boot.mjs [kernel]
//
// The clock is counted in instructions, so every run is the same.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import assert from "node:assert/strict";
import { Machine, ASLEEP, OFF, RESTART } from "../../site/bloodylinux/machine.js";

const file = readFileSync(process.argv[2] ?? new URL("../../site/bloodylinux/linux.bin", import.meta.url)), image = file[0] === 0x1F ? gunzipSync(file) : file;
const wasm = new WebAssembly.Module(readFileSync(process.env.LINUX_WASM ?? new URL("../build/linux.wasm", import.meta.url)));
const ok = (s) => console.log("ok   " + s), DATE = Date.UTC(2026, 0, 2, 3, 4, 5);

class Session {
  constructor() { this.m = new Machine(wasm, 64); this.now = 0; this.text = ""; this.m.boot(image, { date: DATE, seed: new Uint8Array(32).fill(7) }); }
  /** Run until `done`, for at most `seconds` of the machine's time. Time asleep is skipped. */
  until(done, seconds = 20) {
    const end = this.now + seconds * 1e7;
    while (this.now < end) {
      const r = this.m.run(this.now, 655, 100000); this.text += Buffer.from(this.m.output()).toString("latin1");
      this.now = r === ASLEEP ? Math.max(this.m.time, Math.min(this.m.alarm, end)) : this.m.time;
      if (done(this.text, r)) return r;
    }
    throw new Error("waited too long. Last output:\n" + this.text.slice(-1500));
  }
  type(s) { this.text = ""; this.m.input(Buffer.from(s)); }
  /** Run a command and return what it printed. */
  sh(command, seconds) {
    this.type(command + "; echo =$?=\r"); this.until((t) => /=\d+=\r\n[^]*# $/.test(t), seconds);
    const t = this.text.replace(/\r/g, ""), m = t.match(/^[^]*?\n([^]*)=(\d+)=\n/); assert.equal(m[2], "0", `${command} failed:\n${t}`); return m[1].trimEnd();
  }
}
const prompt = (t) => /# $/.test(t);
/** The page's terminal answers `resize`; this stands in for it. */
const answer = (s) => { s.until((t) => t.includes("\x1b[6n")); s.m.input(Buffer.from("\x1b[24;80R")); };

const t0 = performance.now(), a = new Session(); answer(a); a.until(prompt);
ok(`Linux boots to a shell: ${(a.m.instructions / 1e6).toFixed(1)} million instructions, ${((performance.now() - t0) / 1000).toFixed(2)} s here`);
assert.match(a.sh("uname -srm"), /^Linux 6\.\d+\.\d+ riscv32$/); assert.match(a.sh("cat /proc/cpuinfo"), /isa\s*: rv32ima/); ok("knows what it runs on");
assert.match(a.sh("date -u '+%F %T'"), /^2026-01-02 03:04:\d\d$/); ok("the date comes from the machine's clock");
assert.equal(a.sh("stty size"), "24 80"); ok("the terminal's size is known");
assert.equal(a.sh("lua -e 'print(2^53, 1/3, 7//2, math.sin(1))'"), "9.007199254741e+15\t0.33333333333333\t3\t0.8414709848079"); ok("floating point in software");
assert.equal(a.sh("seq 1 2000 | awk '{s+=$1} END {print s}'"), "2001000"); assert.equal(a.sh("for i in 3 1 2; do echo $i; done | sort | tr '\\n' ' '"), "1 2 3"); ok("pipes and processes");
assert.equal(a.sh("echo hello > /tmp/f && gzip /tmp/f && zcat /tmp/f.gz | md5sum"), "b1946ac92492d2347c6235b4d2611184  -"); ok("files");
const ticks = () => Number(a.sh("awk '/riscv-timer|clint-timer|RISC-V/ {print $2; exit}' /proc/interrupts") || 0), before = a.m.instructions; a.sh("sleep 5", 30);
assert.ok(a.m.instructions - before < 3e7, `${a.m.instructions - before} instructions while asleep`); ok("sleeps instead of spinning"); void ticks;
a.type("cat\r"); a.until((t) => t.includes("cat\r\n")); a.m.input(Buffer.from("echoed\r")); a.until((t) => (t.match(/echoed/g) ?? []).length === 2); a.m.input(Uint8Array.of(3)); a.until(prompt); ok("Ctrl+C stops a program");
a.sh("lua mandel.lua 60", 60); a.type("lua snake.lua\r"); a.until((t) => t.includes("score 0")); a.until(() => a.m.time > 0 && /score \d+\r?\n/.test(a.text), 30); a.until(prompt); ok("the Lua programs run");

const b = new Session(), copy = (from, to) => { to.m.bytes.set(from.m.bytes.subarray(from.m.m, from.m.m + from.m.size), to.m.m); to.m.bytes.set(from.m.bytes.subarray(from.m.ram, from.m.ram + from.m.ramSize), to.m.ram); to.now = from.now; to.text = ""; };
copy(a, b); const x = a.sh("cat /proc/uptime /proc/stat | md5sum"), y = b.sh("cat /proc/uptime /proc/stat | md5sum"); assert.equal(x, y); assert.equal(a.m.instructions, b.m.instructions); ok("a saved machine continues exactly the same");

b.type("reboot\r"); b.until((_, r) => r === RESTART, 30); a.type("poweroff\r"); a.until((_, r) => r === OFF, 30); ok("restarts and powers off");
