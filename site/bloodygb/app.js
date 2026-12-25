import { Machine as Base } from "../shared/machine.js";
import { run } from "../shared/player.js";
import { memoryView, hex } from "../shared/memory.js";

const $ = (id) => document.getElementById(id);
const rgb = (hex) => { const n = parseInt(hex, 16); return 0xFF000000 + ((n & 255) << 16) + (n & 0xFF00) + (n >> 16); };

// Lightest to darkest for the background, then for the two sets of sprite colours.
const SHADES = {
  blood: ["blood", "edece7 a3a09a 55524e 0c0c0c", "ffd9dc ff4258 a3152b 17070a", "fff3ec ff8c98 dc1f3a 17070a"],
  paper: ["black and white", "edece7 a3a09a 55524e 0c0c0c"],
  negative: ["negative", "0c0c0c 3a3835 8f8c86 edece7", "0c0c0c 5a1019 dc1f3a ff8c98"],
  pea: ["pea soup", "9bbc0f 8bac0f 306230 0f380f"],
  kawaii: ["kawaii", "fff3ec ffc4d5 d94b7a 3b2750", "fff8e2 cdb8ff 8a5bd0 3b2750", "fff8e2 9ff0d0 3f9b8a 3b2750"],
};

for (const [k, [label]] of Object.entries(SHADES)) $("shades").add(new Option(label, k));

class Machine extends Base {
  constructor(rom, model = 0) {
    if (rom.length < 0x150) throw new Error("That file is too small to be a Game Boy game.");
    // Cartridge chips come in powers of two, at least 32 KB.
    super("gb_", rom, Math.max(32768, 2 ** Math.ceil(Math.log2(rom.length))), 160, 144, 32768);
    this.reset(model);
  }
  get color() { return !!this.info(11); }
  get frames() { return this.info(15); }
  peek(a) { return this.call("peek", this.m, this.rom, this.romLen, a) & 255; }
  tiles(bank) {
    this.call("tiles", this.m, bank, this.scratch, 24576);
    return new Uint8Array(this.e.memory.buffer, this.scratch, 24576);
  }
}

function palette(gb) {
  if (!gb.color) {
    const [, bg, a = bg, b = a] = SHADES[$("shades").value];
    return Uint32Array.from([bg, a, b].flatMap((s) => s.split(" ").map(rgb)));
  }
  const t = new Uint32Array(32768), real = $("tint").value === "real", up = (c) => (c << 3) | (c >> 2);
  for (let i = 0; i < 32768; i++) {
    const r = i & 31, g = (i >> 5) & 31, b = i >> 10;
    const [R, G, B] = real
      ? [r * 26 + g * 4 + b * 2, g * 24 + b * 8, r * 6 + g * 4 + b * 22].map((v) => Math.min(960, v) * 255 / 960 | 0)
      : [up(r), up(g), up(b)];
    t[i] = 0xFF000000 + (B << 16) + (G << 8) + R;
  }
  return t;
}

let bank = 0;
const INKS = [0xFF090808, 0xFF2B1766, 0xFF3A1FDC, 0xFFE7ECED];
function drawGraphics(gb) {
  const banks = gb.color ? [gb.tiles(0).slice(), gb.tiles(1).slice()] : [gb.tiles(0).slice()];
  const c = $("tiles").getContext("2d"), im = new ImageData(128, 192), px = new Uint32Array(im.data.buffer), src = banks[bank] ?? banks[0];
  for (let i = 0; i < px.length; i++) px[i] = INKS[src[i]];
  c.putImageData(im, 0, 0);
  const tall = gb.peek(0xFF40) & 4 ? 16 : 8, sc = $("sprites").getContext("2d"), sim = new ImageData(80, 136), sp = new Uint32Array(sim.data.buffer);
  sp.fill(INKS[0]);
  for (let n = 0; n < 40; n++) {
    const o = 0xFE00 + n * 4, y0 = gb.peek(o), x0 = gb.peek(o + 1), tile = gb.peek(o + 2), f = gb.peek(o + 3);
    const shown = y0 > 0 && y0 < 160 && x0 > 0 && x0 < 168, b = banks[gb.color && f & 8 ? 1 : 0] ?? banks[0];
    const X = (n % 8) * 10 + 1, Y = (n >> 3) * 27 + 5;
    for (let y = 0; y < tall; y++) for (let x = 0; x < 8; x++) {
      const ty = f & 64 ? tall - 1 - y : y, tx = f & 32 ? 7 - x : x, t = (tall === 16 ? tile & 254 : tile) + (ty >> 3);
      const v = b[((t >> 4) * 8 + (ty & 7)) * 128 + (t & 15) * 8 + tx];
      sp[(Y + y) * 80 + X + x] = v ? (shown ? INKS[v] : 0xFF3A3835) : 0xFF141211;
    }
  }
  sc.putImageData(sim, 0, 0);
}
$("bank").onclick = () => { bank ^= 1; $("bank").textContent = `bank ${bank}`; if (globalThis.bloody?.machine) drawGraphics(bloody.machine); };

function registers(gb) {
  const v = (i) => gb.info(i), reg = (n, x, w) => `<i>${n}</i> ${hex(x, w)}`;
  const flags = [..."ZNHC"].map((c, i) => v(6) >> (7 - i) & 1 ? c : "-").join("");
  return `${reg("PC", v(9), 4)}  ${reg("SP", v(8), 4)}  ${reg("AF", v(7) << 8 | v(6), 4)}  ${reg("BC", v(0) << 8 | v(1), 4)}\n` +
    `${reg("DE", v(2) << 8 | v(3), 4)}  ${reg("HL", v(4) << 8 | v(5), 4)}  ${reg("LY", gb.peek(0xFF44), 2)}    <i>flags</i> ${flags}\n<i>speed</i> ${v(12) ? "double" : "normal"}`;
}

// Bits: right left up down A B select start.
run({
  id: "bloodygb", wasm: "gb.wasm", Machine, width: 160, height: 144, frameSeconds: 70224 / 4194304,
  files: /\.(gbc?|sgb|dmg)$/i, biggest: 8 << 20,
  settings: { look: "dots", shades: "blood", tint: "vivid" }, palette,
  demo: { name: "Tobu Tobu Girl Deluxe", url: "games/tobu-tobu-girl-deluxe.gb", ahead: 960 },
  keys: { ArrowRight: 0, ArrowLeft: 1, ArrowUp: 2, ArrowDown: 3, KeyX: 4, KeyZ: 5, ShiftLeft: 6, ShiftRight: 6, Enter: 7 },
  opposites: [3, 12],
  gamepad: { buttons: { 15: 0, 14: 1, 12: 2, 13: 3, 0: 4, 3: 4, 1: 5, 2: 5, 8: 6, 9: 7 }, axes: [[0, 0, 1], [1, 3, 2]] },
  views: () => ({ "p-tiles": drawGraphics, "p-memory": memoryView({ start: 0xC000, last: 0xFF00, digits: 4, registers }) }),
  tests: {
    names: { blargg: "Blargg", "mooneye-test-suite": "Mooneye", "mooneye-test-suite-wilbertpol": "Mooneye (Wilbert Pol)", "same-suite": "SameSuite", age: "AGE", acid2: "Acid2", mealybug: "Mealybug Tearoom", misc: "Others", rtc3test: "RTC3Test", gbmicrotest: "GBMicrotest", gambatte: "Gambatte" },
    say: (ok, all) => `Passes ${ok} of ${all} tests written to measure real Game Boys, down to a single clock tick.`,
  },
});
