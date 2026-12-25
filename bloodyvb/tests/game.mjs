// The whole machine, using the bundled game: node tests/game.mjs [--update]
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { VirtualBoy, START, RIGHT, A } from "./vb.mjs";
import { hash } from "./cases.mjs";

const rom = readFileSync(new URL("../../site/bloodyvb/games/vuengine-platformer-demo.vb", import.meta.url));
const file = new URL("game.json", import.meta.url);
const press = { 306: START, 312: 0, 426: START, 432: 0, 546: START, 552: 0, 706: START, 712: 0, 900: START, 906: 0, 1000: START, 1006: 0, 1300: RIGHT, 1400: RIGHT | A, 1420: RIGHT };
const step = (vb) => { const f = vb.frames; if (f in press) vb.buttons(press[f]); vb.frame(); };
const picture = (vb) => hash(vb.pixels()), ok = (s) => console.log("ok   " + s);
/** Everything a player could notice, plus the processor. */
const sum = (vb) => hash([picture(vb), hash(new Uint32Array(vb.samples.slice().buffer)), ...Array.from({ length: 34 }, (_, i) => vb.info(i)), vb.info(43)]);

const vb = new VirtualBoy(rom), seen = {}; let loud = 0, state, at;
while (vb.frames < 1700) {
  step(vb);
  if (vb.frames % 100 === 0) seen[vb.frames] = sum(vb);
  for (const s of vb.samples) loud = Math.max(loud, Math.abs(s));
  if (vb.frames === 1350) { state = vb.save(); at = vb.frames; }
}
if (process.argv[2] === "--update") writeFileSync(file, JSON.stringify(seen, null, 1) + "\n");
assert.deepEqual(seen, JSON.parse(readFileSync(file, "utf8"))); ok("plays into the first level with the recorded pictures, sound and timing");
assert.ok(loud > .05 && loud <= 1, `loudest sample ${loud}`); ok("makes sound: loudest sample " + loud.toFixed(2));

const end = sum(vb), again = new VirtualBoy(rom);
again.load(state); assert.equal(again.frames, at);
while (again.frames < 1700) step(again);
assert.equal(sum(again), end); ok("a save state loaded into another machine continues the same");

vb.view(1); const right = picture(vb); vb.view(0); assert.notEqual(right, picture(vb)); ok("the two eyes see different pictures");

assert.equal(vb.e.vb_battery_get(vb.m, vb.sound, 4096), 0);
const buffer = vb.e.blood_alloc(65536, 16) >>> 0, saved = Uint8Array.from({ length: 65536 }, (_, i) => i * 31 >> 3);
vb.bytes.set(saved, buffer); vb.e.vb_battery_set(vb.m, buffer, 65536, 0); vb.bytes.fill(0, buffer, buffer + 65536);
assert.equal(vb.e.vb_battery_get(vb.m, buffer, 65536), 65536);
assert.deepEqual(vb.bytes.slice(buffer, buffer + 65536), saved); assert.equal(vb.peek(0x06001234), saved[0x1234]); ok("cartridge RAM saves and loads");

for (const size of [1024, 4096]) {
  const junk = Uint8Array.from({ length: size }, (_, i) => Math.imul(i + size, 2654435761) >>> 24), j = new VirtualBoy(junk);
  for (let i = 0; i < 100; i++) j.frame();
  assert.equal(j.frames, 100);
}
ok("random bytes instead of a game don't crash it");
