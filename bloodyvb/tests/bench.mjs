// Speed: node tests/bench.mjs game.vb [frames to skip first]
import { readFileSync } from "node:fs";
import { VirtualBoy } from "./vb.mjs";
const [, , game, skip = 300] = process.argv, vb = new VirtualBoy(readFileSync(game));
for (let i = 0; i < skip; i++) vb.frame();
const rounds = [];
for (let r = 0; r < 5; r++) {
  let n = 0; const t = performance.now();
  while (performance.now() - t < 600) { vb.frame(); vb.pixels(); n++; }
  rounds.push((performance.now() - t) / n);
}
const ms = Math.min(...rounds);
console.log(`${game.split("/").pop()}: ${(20 / ms).toFixed(0)} times real time, ${ms.toFixed(2)} ms a frame`);
