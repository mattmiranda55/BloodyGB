// Load the core and drive it from node.
import { readFileSync } from "node:fs";

const wasm = process.env.GB_WASM ?? new URL("../build/gb.wasm", import.meta.url).pathname;
const module = new WebAssembly.Module(readFileSync(wasm));

export const DMG = 1, CGB = 2;
export const HZ = 4194304;

export class GameBoy {
  constructor(rom, model = 0) {
    this.e = new WebAssembly.Instance(module, {}).exports;
    this.e.__wasm_call_ctors?.();
    const alloc = (n) => this.e.blood_alloc(n, 16) >>> 0;
    this.size = this.e.gb_size() >>> 0;
    this.m = alloc(this.size);
    this.romLen = rom.length;
    this.rom = alloc(rom.length);
    this.table = alloc(32768 * 4);
    this.out = alloc(23040 * 4);
    this.sound = alloc(4096 * 4);
    this.bytes.set(rom, this.rom);
    this.reset(model);
  }
  get bytes() { return new Uint8Array(this.e.memory.buffer); }
  reset(model) {
    this.bytes.fill(0, this.m, this.m + this.size);
    this.e.gb_reset(this.m, this.rom, this.romLen, model);
    const t = new Uint32Array(this.e.memory.buffer, this.table, 32768);
    const x = (c) => (c << 3) | (c >> 2);
    if (this.info(11)) for (let i = 0; i < 32768; i++) t[i] = x(i & 31) | (x((i >> 5) & 31) << 8) | (x(i >> 10) << 16);
    else for (let i = 0; i < 12; i++) t[i] = 0x10101 * (255 - 85 * (i & 3));
  }
  info(i) { return this.e.gb_info(this.m, i) >>> 0; }
  frame() { this.e.gb_frame(this.m, this.rom, this.romLen); this.e.gb_audio(this.m, this.sound, 4096); }
  /** Run until LD B,B or for this many emulated seconds. */
  run(seconds) { return this.e.gb_run_test(this.m, this.rom, this.romLen, Math.floor(seconds * HZ)); }
  peek(a) { return this.e.gb_peek(this.m, this.rom, this.romLen, a) >>> 0; }
  buttons(b, delay = 0) { this.e.gb_buttons(this.m, b, delay); }
  get regs() { return Array.from({ length: 8 }, (_, i) => this.info(i)); }
  get serial() { return String.fromCharCode(...Array.from({ length: Math.min(this.info(16), 256) }, (_, i) => this.e.gb_serial(this.m, i))); }
  /** 160 by 144 pixels as 0xBBGGRR. */
  pixels() {
    this.e.gb_pixels(this.m, this.table, 32768, this.out, 23040);
    return new Uint32Array(this.e.memory.buffer, this.out, 23040).slice();
  }
  save() { return this.bytes.slice(this.m, this.m + (this.e.gb_state_size(this.m) >>> 0)); }
  load(s) { this.bytes.set(s, this.m); }
}
