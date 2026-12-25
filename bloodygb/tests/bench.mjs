// Time emulated frames: node tests/bench.mjs <rom> [frames] [model]. Pressing Start and A along the
// way gets most games past their title. Run one build per process so none inherits a warm JIT.
import { readFileSync } from "node:fs";
import { GameBoy } from "./gb.mjs";

const [rom, frames = "3000", model = "0"] = process.argv.slice(2);
const gb = new GameBoy(readFileSync(rom), +model);
const play = (n) => { for (let i = 0; i < n; i++) { gb.buttons(i % 60 < 5 ? 0x80 : i % 60 > 30 && i % 60 < 35 ? 0x10 : 0); gb.frame(); } };
play(300);
const t = performance.now();
play(+frames);
const ms = performance.now() - t;
console.log(`${(+frames / 59.7275 / ms * 1000).toFixed(0)}x real time, ${(ms / +frames).toFixed(3)} ms per frame`);
