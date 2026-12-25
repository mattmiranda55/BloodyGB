// What every emulator core has in common: one WebAssembly instance per cartridge, whose exports all
// start with the same prefix, holding one block of memory that is the whole machine.
let module, build;

/** Compile the core. Works from any host, whatever MIME type it gives .wasm files. */
export async function loadCore(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Couldn't load the emulator core (HTTP ${r.status}).`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  build = crc32(bytes);
  module = await WebAssembly.compile(bytes);
}

let crcTable;
export function crc32(bytes) {
  crcTable ??= Uint32Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1;
    return n;
  });
  let c = -1;
  for (const b of bytes) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
  return ((c ^ -1) >>> 0).toString(16).padStart(8, "0");
}

export class Machine {
  /** `romSize` pads the game up to the size of a real cartridge chip. */
  constructor(prefix, rom, romSize, width, height, colors) {
    const e = this.e = new WebAssembly.Instance(module, {}).exports;
    e.__wasm_call_ctors?.();
    this.call = (name, ...args) => e[prefix + name](...args);
    this.width = width; this.height = height; this.colors = colors;
    this.romLen = romSize; this.size = this.call("size") >>> 0;
    this.m = this.alloc(this.size);
    this.rom = this.alloc(this.romLen);
    this.table = this.alloc(colors * 4);
    this.out = this.alloc(width * height * 4);
    this.sound = this.alloc(4096 * 4);
    this.batteryMax = 131072 + 64;
    this.scratch = this.alloc(this.batteryMax);
    this.bytes.fill(0xFF, this.rom, this.rom + this.romLen).set(rom, this.rom);
  }
  alloc(n) {
    const p = this.e.blood_alloc(n, 16) >>> 0;
    if (!p) throw new Error("Out of memory.");
    return p;
  }
  // Views are made fresh each time: they detach whenever the memory grows.
  get bytes() { return new Uint8Array(this.e.memory.buffer); }
  reset(model) {
    this.model = model;
    this.bytes.fill(0, this.m, this.m + this.size);
    this.call("reset", this.m, this.rom, this.romLen, model);
  }
  info(i) { return this.call("info", this.m, i) >>> 0; }
  frame() { this.call("frame", this.m, this.rom, this.romLen); }
  /** Interleaved stereo at 48 kHz, valid until the next call. */
  audio() {
    const n = this.call("audio", this.m, this.sound, 4096);
    return new Float32Array(this.e.memory.buffer, this.sound, n * 2);
  }
  mute(bits) { this.call("mute", this.m, bits); }
  buttons(bits, delay) { this.call("buttons", this.m, bits, delay); }
  /** `colors`: 0xAABBGGRR for each colour number the core can produce. */
  palette(colors) { new Uint32Array(this.e.memory.buffer, this.table, this.colors).set(colors); }
  pixels() {
    const n = this.width * this.height;
    this.call("pixels", this.m, this.table, this.colors, this.out, n);
    return new Uint8Array(this.e.memory.buffer, this.out, n * 4);
  }
  /** Does the cartridge keep a save? Has the game written to it since the last time we asked? */
  get batterySize() { return this.info(13); }
  get batteryChanged() { return !!this.info(14); }
  battery() {
    const n = this.call("battery_get", this.m, this.scratch, this.batteryMax);
    return this.bytes.slice(this.scratch, this.scratch + n);
  }
  setBattery(data, awaySeconds) {
    const n = Math.min(data.length, this.batteryMax);
    this.bytes.set(data.subarray(0, n), this.scratch);
    this.call("battery_set", this.m, this.scratch, n, Math.max(0, Math.min(awaySeconds, 4e7)) | 0);
  }
  save() { return this.bytes.slice(this.m, this.m + (this.call("state_size", this.m) >>> 0)); }
  load(state) { this.bytes.set(state, this.m); }
  /** States are raw memory, so they only fit the exact build that made them. */
  static get build() { return build; }
}
