// Runs the machine away from the page, so typing and drawing never wait for it.
import { Machine, RAM, TICKS, ASLEEP, OFF, RESTART } from "./machine.js";

const SLICE = 8; // milliseconds between looks at the outside world
let machine, image, args, running = false, off = false, timer = 0, pace = 100000; // instructions in a millisecond
let zero = 0; // when the machine's clock was 0, on ours
let busy = 0, counted = 0, since = performance.now();
const soon = new MessageChannel(); let queued = false;
soon.port1.onmessage = () => { queued = false; turn(); };
const again = () => { if (!queued) { queued = true; soon.port2.postMessage(0); } };
const now = () => (performance.now() - zero) * TICKS;

function flush() { const o = machine.output(); if (o.length) postMessage({ type: "output", bytes: o }, [o.buffer]); }
function turn() {
  if (!running || off) return;
  clearTimeout(timer);
  const t = performance.now(), before = machine.instructions, end = t + SLICE;
  let r;
  do {
    r = machine.run(Math.max(0, now()), Math.max(1, Math.round(65536 * TICKS / pace)), Math.max(20000, Math.round(pace)));
    const ran = machine.instructions - before, took = performance.now() - t;
    if (ran > 50000 && took > .5) pace += (ran / took - pace) * .1;
  } while (r < ASLEEP && performance.now() < end);
  busy += performance.now() - t; counted += machine.instructions - before;
  flush();
  if (r === OFF) { off = true; postMessage({ type: "off" }); return; }
  if (r === RESTART) { start(); return; }
  if (r === ASLEEP) timer = setTimeout(turn, Math.min(1000, Math.max(0, (machine.alarm - now()) / TICKS))); else again();
}
function start() {
  off = false; zero = performance.now(); postMessage({ type: "boot" });
  machine.boot(image, { args, seed: crypto.getRandomValues(new Uint8Array(32)) }); running = true; again();
}

setInterval(() => {
  if (!machine) return;
  const t = performance.now();
  postMessage({ type: "status", running: running && !off, load: busy / (t - since), rate: busy > 2 ? counted / busy / 1000 : 0, instructions: machine.instructions, up: machine.time / TICKS / 1000,
    regs: Array.from({ length: 39 }, (_, i) => machine.info(i)) });
  busy = counted = 0; since = t;
}, 500);

const shrink = (b, how) => new Response(new Blob([b]).stream().pipeThrough(how)).arrayBuffer();
onmessage = async ({ data }) => {
  if (data.type === "load") {
    machine = new Machine(data.wasm, data.megabytes); image = data.image; args = data.args;
    if (data.saved) await load(data.saved).catch(start); else start();
  }
  if (data.type === "input" && machine) { machine.input(data.bytes); again(); }
  if (data.type === "restart") { running = false; start(); }
  if (data.type === "pause" && machine && running === data.on) {
    if (data.on) { running = false; clearTimeout(timer); zero -= performance.now(); } else { running = true; zero += performance.now(); again(); }
  }
  if (data.type === "peek" && machine) { const at = data.at - RAM; postMessage({ type: "memory", at: data.at, bytes: at >= 0 && at <= machine.ramSize - data.size ? machine.bytes.slice(machine.ram + at, machine.ram + at + data.size) : null }); }
  if (data.type === "save" && machine && !off) {
    const time = machine.time, whole = new Uint8Array(machine.size + machine.ramSize);
    whole.set(machine.bytes.subarray(machine.m, machine.m + machine.size)); whole.set(machine.bytes.subarray(machine.ram, machine.ram + machine.ramSize), machine.size);
    const packed = await shrink(whole, new CompressionStream("gzip"));
    postMessage({ type: "saved", state: { packed, time, size: machine.size, ram: machine.ramSize } }, [packed]);
  }
  if (data.type === "load-state") await load(data.state).catch((e) => postMessage({ type: "broken", why: `Can't load that: ${e.message}` }));
};
async function load(state) {
  if (state.size !== machine.size || state.ram !== machine.ramSize) throw new Error("saved by another version");
  const whole = new Uint8Array(await shrink(state.packed, new DecompressionStream("gzip")));
  machine.bytes.set(whole.subarray(0, machine.size), machine.m); machine.bytes.set(whole.subarray(machine.size), machine.ram);
  zero = performance.now() - state.time / TICKS; running = true; off = false; postMessage({ type: "loaded" }); again();
}
