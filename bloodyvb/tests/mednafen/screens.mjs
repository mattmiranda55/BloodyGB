// Compare pictures with Mednafen: node tests/mednafen/screens.mjs <folder of .vb files> [part of] [parts]
//
// Five moments of each game, both eyes. The two emulators don't start up at exactly the same speed, so
// the closest of our frames within 14 either side is used. Says how many dots differ at each moment.
import { readFileSync, readdirSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { VirtualBoy } from "../vb.mjs";

const [, , dir, part = 0, parts = 1] = process.argv, NEAR = 14, EVERY = 80, MOMENTS = 5, DOTS = 768 * 224;
const build = new URL("../../build/mednafen/", import.meta.url).pathname; mkdirSync(build + "out", { recursive: true });
const eyes = (vb) => {
  const o = new Uint8Array(DOTS);
  for (const e of [0, 1]) { vb.view(e); const p = vb.pixels(); for (let i = 0; i < p.length; i++) o[(i / 384 | 0) * 768 + e * 384 + i % 384] = p[i]; }
  return o;
};
/** Dots that don't fit one-to-one between our shades and theirs; the shades themselves differ by gamma. */
function differing(a, b) {
  const n = new Uint32Array(65536); let there = 0, back = 0;
  for (let i = 0; i < DOTS; i++) n[a[i] << 8 | b[i]]++;
  for (let x = 0; x < 256; x++) { let p = 0, q = 0; for (let y = 0; y < 256; y++) { p = Math.max(p, n[x << 8 | y]); q = Math.max(q, n[y << 8 | x]); } there += p; back += q; }
  return DOTS - Math.min(there, back);
}
let same = 0, games = 0;
for (const f of readdirSync(dir).filter((f) => f.endsWith(".vb")).sort().filter((_, i) => i % parts === +part)) {
  const out = `${build}out/${f}.raw`; execFileSync(build + "screens", [build + "src/mednafen_vb_libretro.so", `${dir}/${f}`, out, EVERY * MOMENTS, EVERY]);
  const theirs = readFileSync(out), vb = new VirtualBoy(readFileSync(`${dir}/${f}`)), best = Array(MOMENTS).fill(DOTS);
  for (let i = 1; i <= EVERY * MOMENTS + NEAR; i++) {
    vb.frame(); const k = Math.round(i / EVERY) - 1;
    if (k >= 0 && k < MOMENTS && Math.abs(i - (k + 1) * EVERY) <= NEAR && best[k]) best[k] = Math.min(best[k], differing(eyes(vb), theirs.subarray(k * DOTS, (k + 1) * DOTS)));
  }
  games++; if (best.every((n) => !n)) same++; else console.log(f.padEnd(44), best.join(" "));
}
console.log(`${same} of ${games} identical`);
