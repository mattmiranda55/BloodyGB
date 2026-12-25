// Load the core and drive it from node.
import { readFileSync } from "node:fs";

const wasm = process.env.VB_WASM ?? new URL("../build/vb.wasm", import.meta.url).pathname;
const module = new WebAssembly.Module(readFileSync(wasm));

/** Button bits, in the controller's own order. */
export const A = 4, B = 8, R = 16, L = 32, RUP = 64, RRIGHT = 128, RIGHT = 256, LEFT = 512, DOWN = 1024, UP = 2048, START = 4096, SELECT = 8192, RLEFT = 16384, RDOWN = 32768;

export class VirtualBoy {
  constructor(rom) {
    this.e = new WebAssembly.Instance(module, {}).exports;
    this.e.__wasm_call_ctors?.();
    const alloc = (n) => this.e.blood_alloc(n, 16) >>> 0;
    this.size = this.e.vb_size() >>> 0;
    this.m = alloc(this.size);
    const len = Math.max(1024, 2 ** Math.ceil(Math.log2(rom.length)));
    this.romLen = len / 2;
    this.rom = alloc(len);
    this.table = alloc(512 * 4);
    this.out = alloc(384 * 224 * 4);
    this.sound = alloc(4096 * 4);
    this.io = alloc(160);
    // Smaller chips repeat to fill the space, so a game's header is always at the very end.
    for (let at = 0; at < len; at += rom.length) this.bytes.set(rom.subarray(0, Math.min(rom.length, len - at)), this.rom + at);
    this.reset();
  }
  get bytes() { return new Uint8Array(this.e.memory.buffer); }
  reset() {
    this.bytes.fill(0, this.m, this.m + this.size);
    this.e.vb_reset(this.m, this.rom, this.romLen, 0);
    new Uint32Array(this.e.memory.buffer, this.table, 512).set(Array.from({ length: 512 }, (_, i) => i < 256 ? i : 0));
  }
  info(i) { return this.e.vb_info(this.m, i) >>> 0; }
  get frames() { return this.info(42); }
  frame() {
    this.e.vb_frame(this.m, this.rom, this.romLen);
    const n = this.e.vb_audio(this.m, this.sound, 4096);
    this.samples = new Float32Array(this.e.memory.buffer, this.sound, n * 2);
  }
  peek(a) { return this.e.vb_peek(this.m, this.rom, this.romLen, a) >>> 0; }
  buttons(b, delay = 0) { this.e.vb_buttons(this.m, b, delay); }
  view(v) { this.e.vb_view(this.m, v); }
  /** 384 by 224 brightnesses, 0 to 255. */
  pixels() {
    this.e.vb_pixels(this.m, this.table, 512, this.out, 384 * 224);
    return new Uint32Array(this.e.memory.buffer, this.out, 384 * 224).slice();
  }
  /** Run one instruction: `io` is 32 registers, PC, PSW; returns those plus ECR, EIPC, cycles. */
  step(io) {
    const v = new Uint32Array(this.e.memory.buffer, this.io, 40);
    v.set(io); this.e.vb_step(this.m, this.rom, this.romLen, this.io, 40);
    return new Uint32Array(this.e.memory.buffer, this.io, 37).slice();
  }
  /** Work RAM itself, for tests that fill it. Found by its shadow through `peek`. */
  wram() {
    const v = new DataView(this.e.memory.buffer), end = this.m + this.size - 4;
    for (let at = this.m; at < end; at += 4) v.setUint32(at, at, true);
    const at = [0, 1, 2, 3].reduce((n, i) => n + this.peek(0x05000000 + i) * 2 ** (8 * i), 0);
    this.reset();
    return new Uint32Array(this.e.memory.buffer, at, 16384);
  }
  save() { return this.bytes.slice(this.m, this.m + (this.e.vb_state_size(this.m) >>> 0)); }
  load(s) { this.bytes.set(s, this.m); }
}
