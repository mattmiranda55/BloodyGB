import { Terminal } from "./terminal.js";
import { memoryView, hex } from "../shared/memory.js";
import { tabs } from "../shared/tabs.js";
import * as store from "../shared/store.js";

const $ = (id) => document.getElementById(id), touch = matchMedia("(pointer:coarse)").matches;
const NAMES = "ra sp gp tp t0 t1 t2 s0 s1 a0 a1 a2 a3 a4 a5 a6 a7 s2 s3 s4 s5 s6 s7 s8 s9 s10 s11 t3 t4 t5 t6".split(" ");
document.documentElement.classList.toggle("touch", touch); store.use("bloodylinux");
const say = (text) => { $("toast").textContent = text; $("toast").classList.add("on"); clearTimeout(say.t); say.t = setTimeout(() => $("toast").classList.remove("on"), 2200); };
const get = async (f) => { const r = await fetch(f); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r; };
/** The kernel is stored compressed. Some web servers have already unpacked it by the time it gets here. */
async function kernel() {
  const b = new Uint8Array(await (await get("linux.bin")).arrayBuffer());
  return b[0] === 0x1F && b[1] === 0x8B ? new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()) : b;
}

let worker, terminal, status, on = false, paused = false, measuring;
const post = (m, move = []) => worker.postMessage(m, move);
const small = innerWidth < 620, cols = small ? 48 : 80, rows = small ? 24 : 28;
for (const [k, v] of [["--cols", cols], ["--w", cols * .6 / .98], ["--h", rows * 1.25]]) document.body.style.setProperty(k, v);

try {
  const [bytes, image] = await Promise.all([get("linux.wasm").then((r) => r.arrayBuffer()), kernel()]), wasm = await WebAssembly.compile(bytes);
  $("size").textContent = `${Math.round(bytes.byteLength / 1024)} KB`;
  terminal = new Terminal(wasm, $("terminal"), { cols, rows, send: (b) => { if (on && !paused) post({ type: "input", bytes: b }); } });
  worker = new Worker("worker.js", { type: "module" }); worker.onmessage = ({ data }) => heard[data.type](data); worker.onerror = (e) => fail(e.message);
  $("start").disabled = false; $("start-label").textContent = "BOOT"; $("load").disabled = !(await store.get("machine").catch(() => null));
  $("start").onclick = () => { $("start").hidden = true; if (!on) { on = true; post({ type: "load", wasm, image, megabytes: 64, args: "console=ttyS0" }); } else post({ type: "restart" }); terminal.keys.focus({ preventScroll: true }); };
} catch (e) { fail(e.message); }
function fail(why) { $("start").hidden = false; $("start").disabled = true; $("start-label").textContent = "BROKEN"; say(why); console.error(why); }

let saving;
const heard = {
  output: ({ bytes }) => terminal.write(bytes),
  boot: () => { terminal.reset(); $("start").hidden = true; pause(false); },
  off: () => { $("start").hidden = false; $("start-label").textContent = "BOOT"; },
  status: (s) => {
    status = s; $("state").textContent = paused ? "paused" : !s.running ? "off" : s.load > .02 ? "running" : "asleep";
    $("up").textContent = `${Math.floor(s.up / 60)}:${String(Math.floor(s.up % 60)).padStart(2, "0")}`;
    if (s.load > .2 && s.rate) $("rate").textContent = `${Math.round(s.rate)} million a second`; // Short naps in between make it look slow.
    $("busy").textContent = `${Math.round(Math.min(1, s.load) * 100)}% of the time`; $("ran").textContent = `${(s.instructions / 1e6).toFixed(1)} million instructions`;
    if (measuring && s.load > .9) measuring.push(s.rate);
    if (!$("p-memory").hidden) look();
  },
  saved: async ({ state }) => {
    try { await store.put("machine", { ...state, cols, screen: saving }); $("load").disabled = false; say(`Saved, ${(state.packed.byteLength / 2 ** 20).toFixed(1)} MB`); } catch (e) { say("This browser won't store that"); console.error(e); }
  },
  loaded: () => { $("start").hidden = true; pause(false); terminal.reset(); terminal.write(new TextEncoder().encode("\x1b[2mloaded\x1b[0m\r\n")); terminal.key("\x0c"); say("Loaded"); },
  memory: (m) => { page = m; draw(view); },
  broken: ({ why }) => say(why),
};

// ---- Buttons

function pause(to) { paused = to; $("pause").setAttribute("aria-pressed", paused); }
$("pause").onclick = () => { if (!on) return; pause(!paused); post({ type: "pause", on: paused }); terminal.keys.focus({ preventScroll: true }); };
$("restart").onclick = () => { if (on) post({ type: "restart" }); terminal?.keys.focus({ preventScroll: true }); };
$("save").onclick = () => { if (!on) return; saving = terminal.screen; say("Saving"); post({ type: "save" }); terminal.keys.focus({ preventScroll: true }); };
$("load").onclick = async () => {
  const state = await store.get("machine"); if (!state) return;
  if (!on) { $("start").click(); } post({ type: "load-state", state }); terminal.keys.focus({ preventScroll: true });
};
$("full").onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else $("console").requestFullscreen?.().catch(() => {}); terminal?.keys.focus({ preventScroll: true }); };
$("try").onclick = (e) => { if (e.target.tagName !== "BUTTON") return; if (!on) { say("Boot it first"); return; } terminal.type(e.target.textContent + "\r"); terminal.keys.focus({ preventScroll: true }); };

// Keys that phones don't have. Ctrl holds for one letter.
let ctrl = false; const hold = (v) => { ctrl = v; $("ctrl").setAttribute("aria-pressed", v); };
$("soft").onpointerdown = (e) => e.preventDefault();
$("soft").onclick = (e) => { const k = e.target.dataset.k; if (k) terminal.key(k); else if (e.target.id === "ctrl") hold(!ctrl); };
$("terminal").parentElement.addEventListener("input", (e) => { const v = e.target.value; if (ctrl && v) { e.stopPropagation(); e.target.value = ""; hold(false); terminal.type(String.fromCharCode(v.toUpperCase().charCodeAt(0) & 31)); } }, true);

// ---- Memory

let page = { at: 0, bytes: null }, wanted = 0x80000000;
const look = () => { if (on) post({ type: "peek", at: wanted, size: 256 }); };
const view = {
  get regs() { return status?.regs; },
  want: (a) => { if (a !== wanted) { wanted = a; look(); } },
  peek: (a) => page.bytes?.[a - page.at] ?? 0,
};
const draw = memoryView({
  start: 0x80000000, last: 0x83FFFF00, digits: 8,
  registers: (m) => {
    if (!m.regs) return "";
    const r = m.regs, cells = NAMES.map((n, i) => `<i>${n.padStart(3)}</i> ${hex(r[i + 1], 8)}`), out = [];
    for (let i = 0; i < 31; i += 4) out.push(cells.slice(i, i + 4).join(" "));
    return out.join("\n") + `\n<i> pc</i> ${hex(r[32], 8)} <i>epc</i> ${hex(r[36], 8)} <i>${r[33] === 3 ? "machine mode" : "user mode"}${r[34] ? ", asleep" : ""}</i>`;
  },
});
draw(view);
tabs(() => { if (!$("p-memory").hidden) look(); });

// ---- Lower down the page

$("bench").onclick = async () => {
  if (!on || paused) { say("Boot it first"); scrollTo({ top: 0 }); return; }
  $("bench").disabled = true; $("bench-out").textContent = "…"; measuring = [];
  terminal.type("\x03"); await new Promise((r) => setTimeout(r, 200));
  terminal.type("lua -e 'local t,s=os.time()+3,0 while os.time()<t do for i=1,9999 do s=s+i%7 end end print(s)'\r");
  await new Promise((r) => setTimeout(r, 3600));
  const best = Math.max(0, ...measuring); measuring = null; $("bench").disabled = false; $("bench-out").textContent = best ? Math.round(best) : "?";
};
get("results.json").then((r) => r.json()).then((r) => {
  $("results").innerHTML = Object.entries(r).map(([k, [a, b]]) => `<div><span>${k}</span><i style="--at:${a / b * 100}%"></i><span>${a} of ${b}</span></div>`).join("");
});
globalThis.bloodylinux = { get terminal() { return terminal; }, get status() { return status; } };
