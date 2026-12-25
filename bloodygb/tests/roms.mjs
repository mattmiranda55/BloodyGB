// Run the public test ROM collections (https://github.com/c-sp/game-boy-test-roms, v7.0).
//
//   node tests/roms.mjs <roms dir> [filter] [--list] [--shots dir] [--update]
//
// Every suite's result is compared with tests/known-failures.txt: a new failure fails the run.
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from "node:fs";
import { join, basename, dirname } from "node:path";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { availableParallelism } from "node:os";
import { GameBoy, DMG, CGB } from "./gb.mjs";
import { decode, encode } from "./png.mjs";

const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? walk(join(d, f.name)) : [join(d, f.name)]));
const isRom = (f) => /\.gbc?$/.test(f);

function plan(root) {
  const jobs = [];
  const files = (s) => (existsSync(join(root, s)) ? walk(join(root, s)).sort() : []);
  const add = (suite, file, model, how) => jobs.push({ suite, file, model, name: `${suite} ${model === CGB ? "cgb" : "dmg"} ${file.slice(join(root, "/").length).replace(/^[^/]*\//, "")}`, ...how });
  const shot = (suite, file, model, png, sec, extra) => { if (existsSync(png)) add(suite, file, model, { kind: "shot", png, sec, ...extra }); };

  // Blargg: a screenshot after a fixed time.
  const B = join(root, "blargg/");
  const blargg = [
    ["cpu_instrs/cpu_instrs.gb", "-dmg-cgb", 55], ["instr_timing/instr_timing.gb", "-dmg-cgb", 1], ["mem_timing/mem_timing.gb", "-dmg-cgb", 3],
    ["mem_timing-2/mem_timing.gb", "-dmg-cgb", 4], ["halt_bug.gb", "-dmg-cgb", 2], ["dmg_sound/dmg_sound.gb", "-dmg", 36],
    ["cgb_sound/cgb_sound.gb", "-cgb", 37], ["interrupt_time/interrupt_time.gb", "", 2], ["oam_bug/oam_bug.gb", "", 21],
  ];
  for (const [f, tag, sec] of blargg) for (const [m, t] of [[DMG, "dmg"], [CGB, "cgb"]]) {
    if (tag && !tag.includes(t)) continue;
    shot("blargg", B + f, m, B + f.replace(".gb", (tag || "-" + t) + ".png"), sec);
  }

  // Mooneye: registers hold Fibonacci numbers at LD B,B. The name's suffix says which consoles pass.
  for (const suite of ["mooneye-test-suite", "mooneye-test-suite-wilbertpol"]) for (const f of files(suite).filter(isRom)) {
    if (/\/(utils|madness)\/|sgb|-A\.|-S\.|dmg0|cgb0|-mgb\./.test(f)) continue;
    if (f.includes("manual-only")) { for (const [m, t] of [[DMG, "dmg"], [CGB, "cgb"]]) shot(suite, f, m, f.replace(".gb", `-${t}.png`), 1); continue; }
    const tag = basename(f).match(/-([A-Za-z]+)\.gb$/)?.[1] ?? "";
    const cgb = /^C$|cgb/.test(tag) || f.includes("/misc/") || !/^(dmg|GS|G$|mgb|S$)/.test(tag), dmg = !f.includes("/misc/") && (tag === "" || /^(dmg|G)/.test(tag) || !/^C$|cgb/.test(tag));
    if (dmg) add(suite, f, DMG, { kind: "fib", sec: 120 });
    if (cgb) add(suite, f, CGB, { kind: "fib", sec: 120 });
  }

  for (const f of files("same-suite").filter(isRom)) if (!f.includes("/sgb/")) add("same-suite", f, CGB, { kind: "fib", sec: 60 });
  for (const f of files("age-test-roms").filter(isRom)) {
    const stem = f.replace(/\.gb$/, "");
    const pngs = files("age-test-roms").filter((p) => p.startsWith(stem + "-") && p.endsWith(".png"));
    if (pngs.length) { for (const p of pngs) { const t = p.slice(stem.length); if (/^-(dmgC|(cgb|ncm)\w*)\.png$/.test(t) && (t.includes("dmgC") || t.includes("C"))) shot("age", f, t.includes("dmgC") ? DMG : CGB, p, 5, { stop: true }); } continue; }
    if (/dmgC/.test(f)) add("age", f, DMG, { kind: "fib", sec: 60 });
    if (/(cgb|ncm)\w*C/.test(f)) add("age", f, CGB, { kind: "fib", sec: 60 });
  }

  // Pixel tests.
  const R = (p) => join(root, p);
  shot("acid2", R("dmg-acid2/dmg-acid2.gb"), DMG, R("dmg-acid2/dmg-acid2-dmg.png"), 5, { stop: true });
  shot("acid2", R("dmg-acid2/dmg-acid2.gb"), CGB, R("dmg-acid2/dmg-acid2-cgb.png"), 5, { stop: true });
  shot("acid2", R("cgb-acid2/cgb-acid2.gbc"), CGB, R("cgb-acid2/cgb-acid2.png"), 5, { stop: true });
  shot("acid2", R("cgb-acid-hell/cgb-acid-hell.gbc"), CGB, R("cgb-acid-hell/cgb-acid-hell.png"), 5, { stop: true });
  for (const f of files("mealybug-tearoom-tests").filter(isRom)) {
    if (f.includes("/ppu/")) { shot("mealybug", f, DMG, f.replace(".gb", "_dmg_blob.png"), 5, { stop: true }); shot("mealybug", f, CGB, f.replace(".gb", "_cgb_c.png"), 5, { stop: true }); }
    else add("mealybug", f, CGB, { kind: "fib", sec: 60 });
  }
  for (const f of files("scribbltests").filter(isRom)) for (const [m, t] of [[DMG, "dmg"], [CGB, "cgb"]]) {
    const png = files("scribbltests").find((p) => dirname(p) === dirname(f) && p.endsWith(".png") && p.includes(t) && (f.includes("auto") || !f.includes("statcount")));
    if (png) shot("misc", f, m, png, f.includes("auto") ? 4.5 : 0.5);
  }
  for (const f of files("turtle-tests").filter(isRom)) shot("misc", f, DMG, f.replace(".gb", ".png"), 0.5);
  for (const [m, t] of [[DMG, "dmg"], [CGB, "cgb"]]) {
    if (m === CGB) shot("misc", R("bully/bully.gb"), m, R("bully/bully.png"), 0.5);
    shot("misc", R("strikethrough/strikethrough.gb"), m, R(`strikethrough/strikethrough-${t}.png`), 0.5);
    shot("misc", R("little-things-gb/firstwhite.gb"), m, R("little-things-gb/firstwhite-dmg-cgb.png"), 0.5);
    shot("misc", R("little-things-gb/tellinglys.gb"), m, R(`little-things-gb/tellinglys-${t}.png`), 6, { press: [1, 2, 4, 8, 16, 32, 64, 128] });
    shot("misc", R("mbc3-tester/mbc3-tester.gb"), m, R(`mbc3-tester/mbc3-tester-${t}.png`), 0.8);
    const D = 8, A = 16;
    for (const [n, press, sec] of [["basic-tests", [A], 14], ["range-tests", [D, A], 9], ["sub-second-writes", [D, D, A], 27]])
      shot("rtc3test", R("rtc3test/rtc3test.gb"), m, R(`rtc3test/rtc3test-${n}-${t}.png`), sec, { press, tag: n });
  }

  for (const f of files("gbmicrotest").filter(isRom)) add("gbmicrotest", f, DMG, { kind: "micro" });
  for (const f of files("gambatte").filter(isRom)) {
    const n = basename(f).replace(/\.gbc?$/, "");
    for (const [m, t] of [[DMG, "dmg08"], [CGB, "cgb04c"]]) {
      const out = n.match(new RegExp(`${t}(?:_[a-z]+\\d+[a-z]?)*?_out(audio)?([0-9A-Fa-f]+)`));
      const png = [f.replace(/\.gbc?$/, `_${t}.png`), f.replace(/\.gbc?$/, "_dmg08_cgb04c.png")].find(existsSync);
      if (out) add("gambatte", f, m, { kind: out[1] ? "audio" : "hex", want: out[2] });
      else if (png) add("gambatte", f, m, { kind: "shot", png, frames: 15, gamb: true });
    }
  }
  return jobs;
}

// The digits Gambatte's tests draw, 8 rows each.
const FONT = ["007F41414141417F", "0008080808080808", "007F01017F40407F", "007F01013F01017F", "004141417F010101", "007F40407E01017E", "007F40407F41417F", "007F010204081010",
  "003E41413E41413E", "007F41417F01017F", "000822417F414141", "007E41417E41417E", "003E41404040413E", "007E41414141417E", "007F40407F40407F", "007F40407F404040"];

function run(j) {
  const gb = new GameBoy(readFileSync(j.file), j.model);
  if (j.kind === "fib") {
    if (!gb.run(j.sec)) return "timeout";
    const r = gb.regs;
    return [3, 5, 8, 13, 21, 34].every((v, i) => r[i] === v) ? "" : `registers ${r.slice(0, 6)}`;
  }
  if (j.kind === "micro") {
    for (let i = 0; i < 2; i++) gb.frame();
    if (gb.peek(0xff82) === 0) for (let i = 0; i < 40; i++) gb.frame();
    return gb.peek(0xff82) === 1 ? "" : `got ${gb.peek(0xff80)} want ${gb.peek(0xff81)}`;
  }
  if (j.kind === "audio") {
    let max = 0;
    for (let i = 0; i < 15; i++) {
      gb.e.gb_frame(gb.m, gb.rom, gb.romLen);
      const n = gb.e.gb_audio(gb.m, gb.sound, 4096), s = new Float32Array(gb.e.memory.buffer, gb.sound, n * 2);
      if (i === 14) for (let k = 2; k < n * 2; k++) max = Math.max(max, Math.abs(s[k] - s[k - 2]));
    }
    return max > 0.003 === (j.want === "1") ? "" : `step ${max.toFixed(4)}`;
  }
  if (j.kind === "hex") {
    for (let i = 0; i < 15; i++) gb.frame();
    const px = gb.pixels();
    let got = "";
    for (let d = 0; d < j.want.length; d++) {
      let s = "";
      for (let y = 0; y < 8; y++) { let v = 0; for (let x = 0; x < 8; x++) v = (v << 1) | ((px[y * 160 + d * 8 + x] & 0xf8f8f8) === 0xf8f8f8 ? 0 : 1); s += v.toString(16).padStart(2, "0").toUpperCase(); }
      const i = FONT.indexOf(s);
      got += i < 0 ? "?" : i.toString(16).toUpperCase();
    }
    return got === j.want.toUpperCase() ? "" : `got ${got}`;
  }
  // Screenshot
  if (j.press) {
    for (let i = 0; i < 60; i++) gb.frame();
    let t = 1; for (const b of j.press) { gb.buttons(b, (t = (t * 48271) % 70001)); for (let i = 0; i < 6; i++) gb.frame(); gb.buttons(0); for (let i = 0; i < 6; i++) gb.frame(); }
  }
  if (j.stop) { if (!gb.run(j.sec)) return "timeout"; }
  else { const n = j.frames ?? Math.ceil(j.sec * 59.73); for (let i = 0; i < n; i++) gb.frame(); }
  const want = decode(readFileSync(j.png));
  let got = gb.pixels();
  if (j.gamb && j.model === CGB) got = got.map((v) => { const r = (v >> 3) & 31, g = (v >> 11) & 31, b = (v >> 19) & 31; return ((r * 13 + g * 2 + b) >> 1) | (((g * 3 + b) * 2) << 8) | (((r * 3 + g * 2 + b * 11) >> 1) << 16); });
  let bad = 0;
  for (let i = 0; i < 23040; i++) if (got[i] !== want.px[i]) bad++;
  if (bad && workerData.shots) {
    const both = new Uint32Array(328 * 144);
    for (let y = 0; y < 144; y++) for (let x = 0; x < 160; x++) { both[y * 328 + x] = got[y * 160 + x]; both[y * 328 + 168 + x] = want.px[y * 160 + x]; }
    writeFileSync(join(workerData.shots, j.name.replace(/[^\w.-]+/g, "_") + ".png"), encode(328, 144, both));
  }
  return bad ? `${bad} pixels differ` : "";
}

if (!isMainThread) {
  parentPort.on("message", (j) => { let r; try { r = run(j); } catch (e) { r = "crash: " + e.message; } parentPort.postMessage(r); });
} else {
  const args = process.argv.slice(2), opt = (n) => { const i = args.indexOf(n); return i < 0 ? null : args[i + 1]; };
  const root = args[0], filter = args[1] && !args[1].startsWith("--") ? new RegExp(args[1]) : null, shots = opt("--shots");
  if (!root || !existsSync(root)) { console.error("usage: node tests/roms.mjs <roms dir> [filter] [--list] [--shots dir] [--update]"); process.exit(2); }
  if (shots) mkdirSync(shots, { recursive: true });
  const jobs = plan(root).map((j) => ({ ...j, name: j.tag ? `${j.name} ${j.tag}` : j.kind === "shot" && j.suite === "age" ? `${j.name} ${basename(j.png)}` : j.name })).filter((j) => !filter || filter.test(j.name));
  const t0 = Date.now(), res = new Array(jobs.length);
  // Longest first keeps the workers evenly busy.
  const order = jobs.map((_, i) => i).sort((a, b) => (jobs[b].sec ?? 0.25) - (jobs[a].sec ?? 0.25));
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), 8) }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { shots } });
    let cur;
    const next = () => { if (cur !== undefined) { /* result stored */ } cur = order.shift(); if (cur === undefined) { w.terminate(); done(); } else w.postMessage(jobs[cur]); };
    w.on("message", (r) => { res[cur] = r; next(); });
    w.on("error", fail);
    next();
  })));
  const bySuite = {};
  jobs.forEach((j, i) => { const s = (bySuite[j.suite] ??= [0, 0]); s[1]++; if (!res[i]) s[0]++; });
  if (args.includes("--list")) jobs.forEach((j, i) => { if (res[i]) console.log(`${j.name}: ${res[i]}`); });
  for (const [s, [p, n]] of Object.entries(bySuite)) console.log(`${s.padEnd(32)} ${String(p).padStart(5)} / ${n}`);
  console.log(`${jobs.length} tests in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const file = new URL("./known-failures.txt", import.meta.url), failed = jobs.filter((_, i) => res[i]).map((j) => j.name);
  if (args.includes("--update")) {
    if (filter) { console.error("--update needs a full run, without a filter"); process.exit(2); }
    writeFileSync(file, failed.sort().join("\n") + "\n");
    writeFileSync(new URL("../../site/bloodygb/results.json", import.meta.url), JSON.stringify(bySuite) + "\n");
  }
  else {
    const known = new Set(existsSync(file) ? readFileSync(file, "utf8").split("\n") : []);
    const fresh = failed.filter((n) => !known.has(n)), fixed = jobs.filter((j, i) => !res[i] && known.has(j.name));
    if (fixed.length) console.log(`${fixed.length} known failures now pass; run with --update`);
    if (known.size && fresh.length) { console.log("NEW FAILURES:\n" + fresh.join("\n")); process.exit(1); }
  }
}
