// The host's side of the machine: memory, device tree, clock. Used by the page's worker and the tests.
export const RAM = 0x80000000, TICKS = 10000; // timer steps in a millisecond
export const RAN = 0, ASLEEP = 1, OFF = 2, RESTART = 3;

/** Flattened device tree: how the kernel finds out what's in the machine. */
export function deviceTree(ramSize, args, seed) {
  const strings = [], words = [], text = new TextEncoder();
  const pad = (b) => { const p = new Uint8Array(Math.ceil(b.length / 4) * 4), v = new DataView(p.buffer); p.set(b); for (let i = 0; i < p.length; i += 4) words.push(v.getUint32(i)); };
  const name = (s) => { let at = 0; for (const t of strings) { if (t === s) return at; at += t.length + 1; } strings.push(s); return at; };
  const open = (label, props, fill) => {
    words.push(1); pad(text.encode(label + "\0"));
    for (const [k, v] of Object.entries(props)) {
      const b = v instanceof Uint8Array ? v : typeof v === "string" ? text.encode(v + "\0") : typeof v[0] === "string" ? text.encode(v.join("\0") + "\0") : null;
      words.push(3, b ? b.length : v.length * 4, name(k)); if (b) pad(b); else words.push(...v);
    }
    fill?.(); words.push(2);
  };
  const CPU = 1, PLIC = 2, POWER = 3, reg = (at, size) => [0, at, 0, size];
  open("", { "#address-cells": [2], "#size-cells": [2], compatible: "bloodylinux", model: "BloodyLinux" }, () => {
    open("chosen", { bootargs: args, "stdout-path": "/soc/serial@10000000", ...(seed ? { "rng-seed": seed } : {}) });
    open("memory@80000000", { device_type: "memory", reg: reg(RAM, ramSize) });
    open("cpus", { "#address-cells": [1], "#size-cells": [0], "timebase-frequency": [TICKS * 1000] }, () => {
      open("cpu@0", { device_type: "cpu", reg: [0], status: "okay", compatible: "riscv", "riscv,isa": "rv32ima_zicntr_zicsr_zifencei", "riscv,isa-base": "rv32i", "riscv,isa-extensions": ["i", "m", "a", "zicntr", "zicsr", "zifencei"] }, () => {
        open("interrupt-controller", { "#interrupt-cells": [1], "interrupt-controller": [], compatible: "riscv,cpu-intc", phandle: [CPU] });
      });
    });
    open("soc", { "#address-cells": [2], "#size-cells": [2], compatible: "simple-bus", ranges: [] }, () => {
      open("power@100000", { compatible: ["sifive,test1", "sifive,test0", "syscon"], reg: reg(0x100000, 0x1000), phandle: [POWER] });
      open("rtc@101000", { compatible: "google,goldfish-rtc", reg: reg(0x101000, 0x1000), "interrupt-parent": [PLIC], interrupts: [11] });
      open("clint@2000000", { compatible: ["sifive,clint0", "riscv,clint0"], reg: reg(0x2000000, 0x10000), "interrupts-extended": [CPU, 3, CPU, 7] });
      open("plic@c000000", { compatible: ["sifive,plic-1.0.0", "riscv,plic0"], reg: reg(0xC000000, 0x400000), "#interrupt-cells": [1], "#address-cells": [0], "interrupt-controller": [], "interrupts-extended": [CPU, 11], "riscv,ndev": [31], phandle: [PLIC] });
      open("serial@10000000", { compatible: "ns16550a", reg: reg(0x10000000, 0x100), "clock-frequency": [3686400], "interrupt-parent": [PLIC], interrupts: [10] });
    });
    open("poweroff", { compatible: "syscon-poweroff", regmap: [POWER], offset: [0], value: [0x5555] });
    open("reboot", { compatible: "syscon-reboot", regmap: [POWER], offset: [0], value: [0x7777] });
  });
  words.push(9);
  const names = text.encode(strings.join("\0") + "\0"), HEAD = 56, out = new Uint8Array(HEAD + words.length * 4 + names.length), v = new DataView(out.buffer);
  [0xD00DFEED, out.length, HEAD, HEAD + words.length * 4, 40, 17, 16, 0, names.length, words.length * 4, 0, 0, 0, 0].forEach((w, i) => v.setUint32(i * 4, w));
  words.forEach((w, i) => v.setUint32(HEAD + i * 4, w)); out.set(names, HEAD + words.length * 4);
  return out;
}

export class Machine {
  /** @param wasm a compiled WebAssembly.Module  @param megabytes how much RAM */
  constructor(wasm, megabytes = 64) {
    this.e = new WebAssembly.Instance(wasm, {}).exports;
    this.ramSize = megabytes << 20; this.size = this.e.bl_size() >>> 0;
    this.m = this.e.blood_alloc(this.size, 16) >>> 0; this.io = this.e.blood_alloc(65536, 16) >>> 0;
    this.ram = this.e.blood_alloc(this.ramSize, 16) >>> 0;
  }
  get bytes() { return this._b?.buffer === this.e.memory.buffer ? this._b : this._b = new Uint8Array(this.e.memory.buffer); }
  /** Put a kernel in memory and switch on. */
  boot(image, { args = "console=ttyS0", date = Date.now(), seed } = {}) {
    if (image.length > this.ramSize - 65536) throw new Error("the kernel doesn't fit in memory");
    const tree = deviceTree(this.ramSize, args, seed), at = this.ramSize - 65536;
    this.bytes.fill(0, this.ram, this.ram + this.ramSize); this.bytes.fill(0, this.m, this.m + this.size);
    this.bytes.set(image, this.ram); this.bytes.set(tree, this.ram + at);
    this.e.bl_reset(this.m, RAM + at, date >>> 0, date / 2 ** 32 >>> 0);
  }
  info(i) { return this.e.bl_info(this.m, i) >>> 0; }
  pair(i) { return this.info(i) + this.info(i + 1) * 2 ** 32; }
  get instructions() { return this.pair(39); }
  /** The clock and when the timer rings, in 0.1 microseconds since switching on. */
  get time() { return this.pair(41); }
  get alarm() { return this.pair(43); }
  /** Run. `step` is how far each instruction moves the clock, in 65536ths of 0.1 microseconds. */
  run(now, step, most) { return this.e.bl_run(this.m, this.ram, this.ramSize, now >>> 0, now / 2 ** 32 >>> 0, step, most); }
  input(bytes) { this.bytes.set(bytes.subarray(0, 65536), this.io); return this.e.bl_input(this.m, this.io, Math.min(bytes.length, 65536)); }
  output() { const n = this.e.bl_output(this.m, this.io, 65536) >>> 0; return this.bytes.slice(this.io, this.io + n); }
}
