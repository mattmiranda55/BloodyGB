// Whole-machine checks that need no test ROMs beyond the bundled game.
//   node tests/state.mjs [folder of games]   also starts every game in the folder
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { GameBoy, DMG, CGB } from "./gb.mjs";

const demo = readFileSync(new URL("../../site/bloodygb/games/tobu-tobu-girl-deluxe.gb", import.meta.url));
const hash = (gb) => createHash("sha1").update(gb.save()).digest("hex");
const presses = (i) => (i % 37 < 6 ? 128 : 0) | (i % 23 < 9 ? 16 : 0) | (i % 91 < 40 ? 1 : 2);
const play = (gb, from, to) => { for (let i = from; i < to; i++) { gb.buttons(presses(i), (i * 7919) % 60000); gb.frame(); } };

for (const model of [DMG, CGB]) {
  const name = model === DMG ? "Game Boy" : "Game Boy Color";
  const a = new GameBoy(demo, model), b = new GameBoy(demo, model);
  play(a, 0, 1500); play(b, 0, 1500);
  assert.equal(hash(a), hash(b)); console.log(`ok   ${name}: two runs with the same input are identical`);

  const saved = a.save();
  play(a, 1500, 2200);
  const c = new GameBoy(demo, model); c.load(saved); play(c, 1500, 2200);
  assert.equal(hash(a), hash(c)); console.log(`ok   ${name}: a loaded state continues exactly`);

  play(b, 1500, 1600); const quiet = new GameBoy(demo, model); quiet.load(saved);
  for (let i = 1500; i < 1600; i++) { quiet.buttons(presses(i), (i * 7919) % 60000); quiet.frame(); for (let p = 0; p < 65536; p += 97) quiet.peek(p); quiet.pixels(); }
  assert.deepEqual(quiet.pixels(), b.pixels()); assert.deepEqual(quiet.regs, b.regs); console.log(`ok   ${name}: looking at memory changes nothing`);
}

if (process.argv[2]) {
  const files = readdirSync(process.argv[2], { recursive: true }).filter((f) => /\.gbc?$/i.test(f)).sort();
  let blank = [], bad = [], n = 0, odd = 0;
  for (const f of files) {
    try {
      const rom = readFileSync(`${process.argv[2]}/${f}`);
      if (rom.length < 0x150 || rom.subarray(0x134, 0x14D).reduce((s, b) => (s - b - 1) & 255, 0) !== rom[0x14D]) { odd++; continue; }
      const gb = new GameBoy(rom); n++;
      let best = 0;
      for (let i = 0; i < 900; i++) { gb.buttons(i % 60 < 5 ? 128 : i % 60 > 30 && i % 60 < 35 ? 16 : 0, i * 31 % 50000); gb.frame(); if (i % 45 === 44) best = Math.max(best, new Set(gb.pixels()).size); }
      if (best < 2) blank.push(f);
    } catch (e) { bad.push(`${f}: ${e.message}`); }
  }
  console.log(`${n} games run for 15 seconds each: ${bad.length} crashed, ${blank.length} showed nothing (${odd} skipped: not Game Boy files)`);
  if (blank.length) console.log("nothing on screen:\n  " + blank.join("\n  "));
  if (bad.length) { console.log("crashed:\n  " + bad.join("\n  ")); process.exitCode = 1; }
}
