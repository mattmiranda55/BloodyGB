// Everything around an emulator core: the loop, sound, input, saves, rewinding and the page's tools.
// A page supplies `config`: see site/bloodygb/app.js.
import { loadCore, crc32, Machine } from "./machine.js";
import { Screen } from "./screen.js";
import { gameFromZip } from "./unzip.js";
import * as store from "./store.js";

export async function run(config) {
store.use(config.id);
const $ = (id) => document.getElementById(id);
// ---- Settings

const settings = { volume: 60, ...config.settings };
try { Object.assign(settings, JSON.parse(localStorage.getItem(config.id) ?? "{}")); } catch { /* storage is blocked */ }
function remember() { try { localStorage.setItem(config.id, JSON.stringify(settings)); } catch { /* same */ } }

for (const k of Object.keys(config.settings)) {
  $(k).value = settings[k];
  if ($(k).selectedIndex < 0) $(k).selectedIndex = 0;
  $(k).onchange = () => { settings[k] = $(k).value; remember(); applyLook(); };
}

let machine = null, game = null;            // the running machine, and { id, name, data }
let playing = false, paused = false, hold = { fast: false, rewind: false }, fastOn = false, muted = 0;
const screen = new Screen($("screen"), config.width, config.height);

function applyLook() {
  screen.dots = $("look").value === "dots"; screen.ghost = $("look").value === "lcd";
  if (machine) { machine.palette(config.palette(machine)); screen.show(machine.pixels()); } else screen.draw();
}

let toastTimer;
function toast(text, ms = 1800) {
  $("toast").textContent = text; $("toast").classList.add("on");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $("toast").classList.remove("on"), ms);
}
const fail = (e) => { console.error(e); toast(e?.message || String(e), 6000); };

// ---- Sound: each frame's samples are queued right after the last on the audio clock.

let ctx, gain, queued = 0;
function wakeSound() {
  try {
    if (!ctx) {
      ctx = new (window.AudioContext ?? window.webkitAudioContext)({ sampleRate: 48000, latencyHint: "interactive" });
      gain = ctx.createGain(); gain.connect(ctx.destination); setVolume();
    }
    if (ctx.state !== "running") ctx.resume().catch(() => {});
  } catch (e) { console.warn("No sound:", e); }
}
function setVolume() { if (gain) gain.gain.value = (settings.volume / 100) ** 2; }
$("volume").value = settings.volume;
$("volume").oninput = () => { settings.volume = +$("volume").value; setVolume(); remember(); };

function queueSound() {
  const s = machine.audio(), n = s.length / 2;
  if (!n || ctx?.state !== "running") return;
  const b = ctx.createBuffer(2, n, 48000), l = b.getChannelData(0), r = b.getChannelData(1);
  for (let i = 0; i < n; i++) { l[i] = s[i * 2]; r[i] = s[i * 2 + 1]; }
  if (queued < ctx.currentTime + .004) queued = ctx.currentTime + .03;
  const src = ctx.createBufferSource();
  src.buffer = b; src.connect(gain); src.start(queued);
  queued += n / 48000;
}

// ---- The main loop. Sound sets the pace, so it never crackles; without sound, the clock does.

const past = []; let pastBytes = 0, sincePast = 0;   // snapshots for rewinding
function keepPast() {
  if (++sincePast < 6) return;
  sincePast = 0;
  const s = machine.save(); past.push(s); pastBytes += s.length;
  while (pastBytes > 60e6) pastBytes -= past.shift().length;
}
function forgetPast() { past.length = 0; pastBytes = 0; }

let lastTs = 0, owed = 0, heard = 0, heardAt = 0, tick = 0;
function oneFrame() { machine.frame(); keepPast(); }
function loop(ts) {
  requestAnimationFrame(loop);
  const dt = Math.min(ts - lastTs, 100); lastTs = ts; tick++;
  pollGamepad();
  if (!machine || !playing) return;
  if (!paused) try {
    if (hold.rewind) {
      if (tick % 2 === 0 && past.length) { const s = past.pop(); pastBytes -= s.length; machine.load(s); machine.mute(muted); screen.show(machine.pixels()); }
      owed = 0;
    } else if (hold.fast || fastOn) {
      const end = performance.now() + 11;
      do { oneFrame(); machine.audio(); } while (performance.now() < end);
      screen.show(machine.pixels());
    } else {
      // A context can say it runs while its clock stands still (no output device).
      if (ctx && ctx.currentTime !== heard) { heard = ctx.currentTime; heardAt = ts; }
      let ran = 0;
      if (ctx?.state === "running" && ts - heardAt < 250) {
        while ((queued < ctx.currentTime + .055 || ran === 0 && queued < ctx.currentTime + .045) && ran < 5) { oneFrame(); queueSound(); ran++; }
        owed = 0;
      } else {
        for (owed += dt; owed >= 1000 * config.frameSeconds && ran < 5; owed -= 1000 * config.frameSeconds) { oneFrame(); queueSound(); ran++; }
      }
      if (ran) screen.show(machine.pixels());
    }
    if (tick % 60 === 0) saveBattery().catch(fail);
  } catch (e) { crashed(e); }
  if (tick % 6 === 0) watch();
}
function crashed(e) {
  playing = false; label("CRASHED");
  fail(new Error("The emulator hit a bug and stopped: " + (e?.message ?? e)));
}

// ---- Starting games

function label(text, ready = false) { $("start-label").textContent = text; $("start").disabled = !ready; $("start").hidden = false; }

async function insert(name, data, { start = true, model = 0 } = {}) {
  await saveBattery(true).catch(fail);
  const next = new config.Machine(data, model), id = crc32(data);
  machine = next; game = { id, name, data };
  if ($("model")) $("model").value = String(model);
  muted = 0; for (const b of $("channels")?.children ?? []) b.setAttribute("aria-pressed", "true");
  forgetPast(); hold.fast = hold.rewind = false; setFast(false); setPaused(false);
  await restoreBattery();
  if (machine !== next) return;
  $("name").textContent = name;
  applyLook();
  if (start) { playing = true; $("start").hidden = true; wakeSound(); $("screen").focus?.(); }
  watch(true); showSlots().catch(fail);
}
async function openFile(file) {
  try {
    if (file.size > 32 << 20) throw new Error("That file is too big to be a game for this machine.");
    let data = new Uint8Array(await file.arrayBuffer()), name = file.name;
    if (data[0] === 0x50 && data[1] === 0x4B && data[2] === 3) ({ name, data } = await gameFromZip(data, config.files, config.biggest));
    name = name.split("/").pop().replace(config.files, "");
    await insert(name, data);
    toast(name);
    await store.put("game:" + game.id, { id: game.id, name, data, at: Date.now() });
    await showShelf();
  } catch (e) { fail(e); }
}
async function restart(model) {
  if (!machine) return;
  await saveBattery(true).catch(fail);
  machine.reset(model); machine.mute(muted); await restoreBattery(); forgetPast(); applyLook(); setPaused(false);
}
if ($("model")) $("model").onchange = () => { restart(+$("model").value).catch(fail); $("model").blur(); };
$("reset").onclick = () => { restart(machine?.model ?? 0).catch(fail); toast("Reset"); };
$("open").onclick = () => $("file").click();
$("file").onchange = () => { const f = $("file").files[0]; $("file").value = ""; if (f) openFile(f); };
$("start").onclick = () => {
  if (!machine) return;
  machine.reset(machine.model); restoreBattery().then(applyLook).catch(fail);
  forgetPast(); playing = true; $("start").hidden = true; wakeSound();
};

let dragging = 0;
addEventListener("dragenter", (e) => { e.preventDefault(); dragging++; $("drop").hidden = false; });
addEventListener("dragleave", () => { if (--dragging <= 0) { dragging = 0; $("drop").hidden = true; } });
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => {
  e.preventDefault(); dragging = 0; $("drop").hidden = true;
  const f = e.dataTransfer?.files[0];
  if (f) /\.(sav|srm|ram)$/i.test(f.name) ? importSave(f) : openFile(f);
});

async function showShelf() {
  const list = [];
  for (const k of await store.keys()) if (String(k).startsWith("game:")) { const g = await store.get(k); if (g) list.push(g); }
  list.sort((a, b) => b.at - a.at);
  $("shelf").replaceChildren(...list.slice(0, 12).map((g) => {
    const li = document.createElement("li"), play = document.createElement("button"), drop = document.createElement("button");
    play.type = drop.type = "button"; play.textContent = g.name; drop.textContent = "forget"; drop.ariaLabel = `forget ${g.name}`;
    play.onclick = async () => { try { await insert(g.name, g.data); await store.put("game:" + g.id, { ...g, at: Date.now() }); } catch (e) { fail(e); } };
    drop.onclick = async () => { await store.remove("game:" + g.id).catch(fail); showShelf().catch(fail); toast("Forgotten. Its saves are kept."); };
    li.append(play, drop); return li;
  }));
  $("shelf-box").hidden = !list.length;
}

// ---- Saves

async function saveBattery(force = false) {
  if (!machine?.batterySize || !game || !playing || (!machine.batteryChanged && !(force && game.unsaved))) return;
  const g = game; g.unsaved = true;
  await store.put("battery:" + g.id, { data: machine.battery(), at: Date.now() });
  g.unsaved = false; showBattery();
}
async function restoreBattery() {
  const g = game, s = await store.get("battery:" + g.id).catch(() => null);
  if (s && game === g && machine.batterySize) machine.setBattery(s.data, (Date.now() - s.at) / 1000);
  g.savedAt = s?.at; showBattery();
}
function showBattery() {
  const has = !!machine?.batterySize;
  $("battery").textContent = has ? "This game saves to its cartridge. That is kept in this browser automatically." : "This game has no battery save. Use save states instead.";
  $("sav-out").disabled = $("sav-in").disabled = !has;
}
function download(name, blob) {
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
$("sav-out").onclick = () => { if (machine?.batterySize) download(game.name + ".sav", new Blob([machine.battery()])); };
$("sav-in").onclick = () => $("sav-file").click();
$("sav-file").onchange = () => { const f = $("sav-file").files[0]; $("sav-file").value = ""; if (f) importSave(f); };
async function importSave(file) {
  try {
    if (!machine?.batterySize) throw new Error("This game has no battery save.");
    const data = new Uint8Array(await file.arrayBuffer());
    if (data.length < machine.batterySize) throw new Error("That save file is too small for this game.");
    await store.put("battery:" + game.id, { data, at: Date.now() });
    // Start again from the new save, without writing the old one back first.
    void machine.batteryChanged; game.unsaved = false; machine.reset(machine.model); machine.mute(muted); await restoreBattery(); forgetPast(); applyLook();
    toast("Save loaded, game restarted");
  } catch (e) { fail(e); }
}
$("shot").onclick = () => $("screen").toBlob((b) => b && download((game?.name ?? "screen") + ".png", b));

const SLOTS = 4, slotKey = (i) => `state:${game.id}:${i}`;
async function saveState(i) {
  if (!machine || !playing) return;
  await store.put(slotKey(i), { build: Machine.build, model: machine.model, data: machine.save(), image: screen.last.slice(), at: Date.now() });
  toast(`Saved to slot ${i + 1}`); await showSlots();
}
async function loadState(i) {
  if (!machine) return;
  const g = game, s = await store.get(slotKey(i));
  if (game !== g) return;
  if (!s) return toast(`Slot ${i + 1} is empty`);
  if (s.build !== Machine.build) return toast("That state was made by an older version of the emulator and no longer fits.", 5000);
  machine.load(s.data); machine.model = s.model; if ($("model")) $("model").value = String(s.model);
  machine.mute(muted); setButtons(true); applyLook(); game.unsaved = true;
  playing = true; $("start").hidden = true; wakeSound(); toast(`Loaded slot ${i + 1}`);
}
async function showSlots() {
  const g = game, cards = [];
  for (let i = 0; i < SLOTS; i++) {
    const s = await store.get(slotKey(i)), d = document.createElement("div"), c = document.createElement("canvas");
    d.className = "slot"; c.width = config.width; c.height = config.height;
    if (s) c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(s.image), config.width, config.height), 0, 0);
    const p = document.createElement("p"), save = document.createElement("button"), load = document.createElement("button"), t = document.createElement("time");
    save.type = load.type = "button"; save.textContent = "save"; load.textContent = "load"; load.disabled = !s;
    save.ariaLabel = `save to slot ${i + 1}`; load.ariaLabel = `load slot ${i + 1}`;
    save.onclick = () => saveState(i).catch(fail); load.onclick = () => loadState(i).catch(fail);
    t.textContent = s ? new Date(s.at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "empty";
    p.append(save, load, t); d.append(c, p); cards.push(d);
  }
  if (game === g) $("slots").replaceChildren(...cards);
}

// ---- Buttons, as bits in whatever order the core wants

const down = { keys: 0, touch: 0, pad: 0 }; let sent = 0;
function setButtons(always = false) {
  let b = down.keys | down.touch | down.pad;
  // A real D-pad can't press both ways at once, and some games break if it does.
  for (const both of config.opposites) if ((b & both) === both) b &= ~both;
  if (!machine || (b === sent && !always)) return;
  sent = b; machine.buttons(b, Math.random() * 16384 | 0);
}
function setPaused(on) { paused = on; $("pause").setAttribute("aria-pressed", on); }
function setFast(on) { fastOn = on; $("fast").setAttribute("aria-pressed", on); }
const togglePause = () => { if (machine && playing) { setPaused(!paused); toast(paused ? "Paused" : "Playing", 700); } };
$("pause").onclick = togglePause;
$("fast").onclick = () => setFast(!fastOn);
$("full").onclick = async () => {
  const box = document.querySelector(".console");
  try { document.fullscreenElement ? await document.exitFullscreen() : await box.requestFullscreen(); }
  catch { toast("This browser doesn't allow full screen here"); }
};

const { save, load } = { save: "KeyS", load: "KeyL", ...config.shortcuts };
const shortcuts = {
  [save]: () => saveState(0).catch(fail), [load]: () => loadState(0).catch(fail),
  KeyP: togglePause, KeyF: () => $("full").click(),
};
const typing = (e) => e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.("select, input:not([type=range])");
addEventListener("keydown", (e) => {
  if (typing(e) || !playing) return;
  const onButton = e.target.closest?.("button, a, [role=tab], input");
  if (onButton && (e.code === "Enter" || e.code === "Space" || (e.code.startsWith("Arrow") && e.target.closest("[role=tab], input")))) return;
  if (e.target.id === "hex" && e.code.startsWith("Arrow")) return;
  if (e.code in config.keys) { down.keys |= 1 << config.keys[e.code]; setButtons(); e.preventDefault(); wakeSound(); return; }
  if (e.code === "Space") hold.fast = true;
  else if (e.code === "Backspace") hold.rewind = true;
  else if (!(e.code in shortcuts)) return;
  else if (!e.repeat) shortcuts[e.code]();
  e.preventDefault();
});
addEventListener("keyup", (e) => {
  if (e.code in config.keys) { down.keys &= ~(1 << config.keys[e.code]); setButtons(); }
  if (e.code === "Space") hold.fast = false;
  if (e.code === "Backspace") hold.rewind = false;
});
function letGo() { down.keys = down.touch = 0; hold.fast = hold.rewind = false; setButtons(); }
addEventListener("blur", letGo);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { letGo(); saveBattery().catch(fail); ctx?.suspend(); } else if (playing) wakeSound();
});
addEventListener("pagehide", () => { saveBattery().catch(() => {}); });
// After a click on a control, keys should go back to the game.
document.querySelector(".bar").addEventListener("pointerup", () => setTimeout(() => document.activeElement?.blur(), 0));

// Show the touch buttons on touch screens, and on anything else as soon as it is touched.
const touchy = () => document.documentElement.classList.add("touch");
if (matchMedia("(pointer:coarse)").matches) touchy();
else addEventListener("pointerdown", (e) => { if (e.pointerType === "touch") touchy(); });
const fingers = new Map();
function touch(e) {
  e.preventDefault();
  if (e.type === "pointerup" || e.type === "pointercancel") fingers.delete(e.pointerId);
  else if (e.type === "pointerdown" || fingers.has(e.pointerId)) {
    if (e.type === "pointerdown") { wakeSound(); try { $("pad").setPointerCapture(e.pointerId); } catch { /* already gone */ } }
    let bits = 0;
    const pad = [...$("pad").querySelectorAll(".dpad")].find((d) => {
      const r = d.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2, far = Math.hypot(x, y);
      if (far >= r.width * .85) return false;
      const [right, left, up, below] = d.dataset.bits.split(","), a = Math.abs(x), b = Math.abs(y);
      if (far > r.width * .08) { if (a > b * .45) bits |= 1 << (x > 0 ? right : left); if (b > a * .45) bits |= 1 << (y > 0 ? below : up); }
      return true;
    });
    if (!pad) for (const el of $("pad").querySelectorAll("[data-b]")) {
      const q = el.getBoundingClientRect();
      if (e.clientX > q.left - 12 && e.clientX < q.right + 12 && e.clientY > q.top - 12 && e.clientY < q.bottom + 12) bits |= 1 << el.dataset.b;
    }
    fingers.set(e.pointerId, bits);
  } else return;
  down.touch = 0; for (const b of fingers.values()) down.touch |= b;
  for (const el of $("pad").querySelectorAll("[data-b]")) el.classList.toggle("on", !!(down.touch >> el.dataset.b & 1));
  setButtons();
}
for (const t of ["pointerdown", "pointermove", "pointerup", "pointercancel"]) $("pad").addEventListener(t, touch);
$("pad").addEventListener("contextmenu", (e) => e.preventDefault());

function pollGamepad() {
  let b = 0;
  for (const p of navigator.getGamepads?.() ?? []) {
    if (!p?.connected) continue;
    for (const [i, bit] of Object.entries(config.gamepad.buttons)) if (p.buttons[i]?.pressed) b |= 1 << bit;
    for (const [i, plus, minus] of config.gamepad.axes) { if (p.axes[i] > .5) b |= 1 << plus; if (p.axes[i] < -.5) b |= 1 << minus; }
  }
  if (b !== down.pad) { down.pad = b; setButtons(); }
}

// ---- Tabs and the live views

const tabs = [...document.querySelectorAll("[role=tab]")];
function choose(tab) {
  for (const t of tabs) {
    const on = t === tab;
    t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1; $(t.getAttribute("aria-controls")).hidden = !on;
  }
  watch(true);
}
for (const [i, t] of tabs.entries()) {
  t.onclick = () => choose(t);
  t.onkeydown = (e) => {
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault(); const n = tabs.at(to % tabs.length); choose(n); n.focus();
  };
}

const views = config.views?.() ?? {};
function watch() {
  if (machine) for (const [id, draw] of Object.entries(views)) if (!$(id).hidden) draw(machine);
}
if ($("channels")) $("channels").onclick = (e) => {
  const i = [...$("channels").children].indexOf(e.target); if (i < 0) return;
  muted ^= 1 << i; machine?.mute(muted); e.target.setAttribute("aria-pressed", !(muted >> i & 1));
};

// ---- Lower down the page

async function showResults() {
  const r = await (await fetch("results.json")).json(), sum = [0, 0];
  $("results").replaceChildren(...Object.entries(r).map(([k, [ok, n]]) => {
    sum[0] += ok; sum[1] += n;
    const d = document.createElement("div"), a = document.createElement("span"), i = document.createElement("i"), b = document.createElement("span");
    a.textContent = config.tests.names[k] ?? k; i.style.setProperty("--at", `${ok / n * 100}%`); b.textContent = `${ok} of ${n}`;
    d.append(a, i, b); return d;
  }));
  $("total").textContent = config.tests.say(...sum.map((n) => n.toLocaleString("en")));
}
$("bench").onclick = async () => {
  if (!game) return;
  const was = paused; setPaused(true); $("bench").disabled = true; $("bench-out").textContent = "…";
  await new Promise((r) => setTimeout(r, 60));
  try {
    const m = new config.Machine(game.data, machine.model); m.palette(config.palette(m));
    for (let i = 0; i < 240; i++) { m.frame(); m.audio(); }
    let best = 0;
    for (let round = 0; round < 4; round++) {
      let n = 0; const t = performance.now();
      while (performance.now() - t < 300) { for (let i = 0; i < 20; i++) { m.frame(); m.audio(); m.pixels(); } n += 20; }
      best = Math.max(best, n * config.frameSeconds / ((performance.now() - t) / 1000));
      await new Promise((r) => setTimeout(r));
    }
    $("bench-out").textContent = `${Math.round(best)}×`;
    $("bench-note").textContent = `real time, on one CPU core: ${(1000 * config.frameSeconds / best).toFixed(2)} ms for each frame of ${game.name}`;
  } catch (e) { fail(e); $("bench-out").textContent = "?"; }
  $("bench").disabled = false; setPaused(was);
};

// ---- Go

globalThis.bloody = { get machine() { return machine; } };   // for tests, and the curious
showResults().catch(() => { $("tests").hidden = true; });
try {
  const size = fetch(config.wasm, { method: "HEAD" }).then((r) => +r.headers.get("content-length")).catch(() => 0);
  await loadCore(config.wasm);
  size.then((n) => { if (n > 1000 && $("size")) $("size").textContent = `${Math.round(n / 1000)} KB`; });
  const r = await fetch(config.demo.url);
  if (!r.ok) throw new Error(`Couldn't load the bundled game (HTTP ${r.status}). You can still open your own.`);
  await insert(config.demo.name, new Uint8Array(await r.arrayBuffer()), { start: false });
  // Run ahead quietly so there is a picture behind the button.
  for (let i = 0; i < config.demo.ahead; i++) { if (i in (config.demo.press ?? {})) machine.buttons(config.demo.press[i], 0); machine.frame(); machine.audio(); }
  applyLook(); label("PLAY", true);
} catch (e) { label("OPEN A GAME"); $("start").disabled = false; $("start").onclick = () => $("file").click(); fail(e); }
showShelf().catch(fail);
if (!(await store.persistent())) toast("This browser blocks storage, so saves last only until you close the tab.", 6000);
requestAnimationFrame(loop);
}
