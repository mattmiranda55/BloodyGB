import { Machine as Base } from "../shared/machine.js";
import { run } from "../shared/player.js";
import { memoryView, hex } from "../shared/memory.js";

const $ = (id) => document.getElementById(id);

class Machine extends Base {
  constructor(rom) {
    if (rom.length < 1024) throw new Error("That file is too small to be a Virtual Boy game.");
    // Chips come in powers of two and repeat through the address space, so the start-up address,
    // which is at the very top, is always near the end of the file.
    const size = Math.max(1024, 2 ** Math.ceil(Math.log2(rom.length)));
    super("vb_", rom, size, 384, 224, 512);
    this.romLen = size / 2;   // the core counts halfwords
    this.eye = 0;
    this.reset(0);
  }
  get batterySize() { return 65536; }
  get batteryChanged() { return !!this.info(41); }
  get frames() { return this.info(42); }
  look(eye) { this.eye = eye; this.call("view", this.m, eye); }
  reset(model) { super.reset(model); this.look(this.eye); }
  load(state) { super.load(state); this.look(this.eye); }
  peek(a) { return this.call("peek", this.m, this.rom, this.romLen, a) & 255; }
  peek16(a) { return this.peek(a) | this.peek(a + 1) << 8; }
  tiles() {
    this.call("tiles", this.m, this.scratch, 131072);
    return new Uint8Array(this.e.memory.buffer, this.scratch, 131072);
  }
}

// The LEDs give off light in proportion to how long they are on; screens want that gamma-encoded.
const curve = Array.from({ length: 256 }, (_, i) => Math.round(255 * (i / 255) ** (1 / 2.2)));
const INK = { red: [1, 0, 0], white: [.93, .925, .906], amber: [1, .69, 0], green: [.2, 1, .3] };
function palette(vb) {
  const view = $("eye").value, both = view === "glasses";
  vb.look({ left: 0, right: 1, glasses: 2 }[view]);
  const ramp = ([r, g, b]) => curve.map((v) => (0xFF000000 | (v * b) << 16 | (v * g) << 8 | v * r) >>> 0);
  return Uint32Array.from([...ramp(both ? [1, 0, 0] : INK[$("ink").value]), ...ramp([0, 1, 1])]);
}

const SHADES = [0xFF090808, 0xFF000055, 0xFF0000AA, 0xFF0000FF];
function drawGraphics(vb) {
  const im = new ImageData(256, 512), px = new Uint32Array(im.data.buffer), t = vb.tiles();
  for (let i = 0; i < px.length; i++) px[i] = SHADES[t[i]];
  $("tiles").getContext("2d").putImageData(im, 0, 0);
  // Worlds are the 32 layers of the picture, drawn from 31 down until one is marked as the end.
  const s = (a, bits) => vb.peek16(a) << (32 - bits) >> (32 - bits), rows = [];
  for (let w = 31; w >= 0; w--) {
    const a = 0x3D800 + w * 32, head = vb.peek16(a);
    if (head & 0x40) break;
    if (!(head & 0xC000)) continue;
    const kind = ["flat", "wavy", "affine", "objects"][head >> 12 & 3], cell = (x, n) => String(x).padStart(n);
    rows.push(`<i>${cell(w, 2)}</i> ${kind.padEnd(7)} ` + (kind === "objects" ? "" :
      `${cell(s(a + 2, 10), 4)},${String(s(a + 6, 16)).padEnd(5)}${cell(vb.peek16(a + 14) + 1, 3)}×${String(vb.peek16(a + 16) + 1).padEnd(4)}${cell(s(a + 4, 10), 3)}`));
  }
  $("worlds").innerHTML = `<i>   kind       at       size  depth</i>\n${rows.join("\n") || "nothing being drawn"}`;
}

function registers(vb) {
  const r = (i, n) => `<i>${n.padStart(3)}</i> ${hex(vb.info(i), 8)}`, f = vb.info(33);
  const names = { 3: "sp", 4: "gp", 5: "tp", 31: "lp" };
  const lines = [];
  for (let i = 0; i < 32; i += 4) lines.push([0, 1, 2, 3].map((k) => r(i + k, names[i + k] ?? "r" + (i + k))).join(" "));
  const flags = [["Z", 0], ["S", 1], ["V", 2], ["C", 3]].map(([c, b]) => f >> b & 1 ? c : "-").join("");
  return `${lines.join("\n")}\n${r(32, "pc")} <i>psw</i> ${hex(f, 8)}  <i>flags</i> ${flags} ${["", "waiting", "stopped"][vb.info(44)]}`;
}

// Bits, as the controller sends them: 15 right pad down, 14 right pad left, 13 select, 12 start,
// 11 up, 10 down, 9 left, 8 right, 7 right pad right, 6 right pad up, 5 L, 4 R, 3 B, 2 A.
run({
  id: "bloodyvb", wasm: "vb.wasm", Machine, width: 384, height: 224, frameSeconds: .02,
  files: /\.(vb|vboy|bin)$/i, biggest: 16 << 20,
  settings: { look: "plain", eye: "left", ink: "red" }, palette,
  demo: { name: "VUEngine Platformer Demo", url: "games/vuengine-platformer-demo.vb", ahead: 1500,
    press: { 306: 4096, 312: 0, 426: 4096, 432: 0, 546: 4096, 552: 0, 706: 4096, 712: 0, 900: 4096, 906: 0, 1000: 4096, 1006: 0, 1300: 256, 1400: 0 } },
  keys: {
    ArrowRight: 8, ArrowLeft: 9, ArrowDown: 10, ArrowUp: 11, KeyI: 6, KeyL: 7, KeyJ: 14, KeyK: 15,
    KeyX: 2, KeyZ: 3, KeyA: 5, KeyS: 4, Enter: 12, ShiftLeft: 13, ShiftRight: 13,
  },
  shortcuts: { save: "Digit1", load: "Digit2" },
  opposites: [0x300, 0xC00, 0x4080, 0x8040],
  gamepad: { buttons: { 15: 8, 14: 9, 13: 10, 12: 11, 0: 2, 3: 2, 1: 3, 2: 3, 4: 5, 6: 5, 5: 4, 7: 4, 8: 13, 9: 12 }, axes: [[0, 8, 9], [1, 10, 11], [2, 7, 14], [3, 15, 6]] },
  views: () => ({ "p-tiles": drawGraphics, "p-memory": memoryView({ start: 0x05000000, last: 0x07FFFF00, digits: 8, registers }) }),
  tests: {
    names: { cpu: "Random instructions", screens: "Homebrew, both eyes" },
    say: () => "Compared with Mednafen, a well-proven emulator, instruction by instruction and dot by dot. Most of the ROMs that differ just start up at another speed.",
  },
});
