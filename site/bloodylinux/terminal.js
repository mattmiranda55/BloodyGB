// Draws the terminal that core/term.blood keeps, and turns key presses into bytes.
const WIDE = 240, text = new TextEncoder();
const ROOT = ["#4d4945", "#dc1f3a", "#8fae5d", "#d9a441", "#5f8fc9", "#b56fb0", "#58a8a4", "#c9c6bf", "#7b7671", "#ff4258", "#b4d67d", "#f5c76b", "#8ab6ee", "#dc98d6", "#82d0cb", "#ffffff"];
const colour = (n) => n < 16 ? ROOT[n] : n > 231 ? `rgb(${Array(3).fill(8 + (n - 232) * 10)})` : `rgb(${[(n - 16) / 36, (n - 16) / 6 % 6, (n - 16) % 6].map((v) => (v |= 0) ? 55 + v * 40 : 0)})`;
const KEYS = { Enter: "\r", Backspace: "\x7f", Tab: "\t", Escape: "\x1b", Delete: "\x1b[3~", Insert: "\x1b[2~", PageUp: "\x1b[5~", PageDown: "\x1b[6~" };
const ARROWS = { ArrowUp: "A", ArrowDown: "B", ArrowRight: "C", ArrowLeft: "D", Home: "H", End: "F" };

export class Terminal {
  constructor(wasm, box, { cols, rows, send }) {
    this.e = new WebAssembly.Instance(wasm, {}).exports; this.t = this.e.blood_alloc(this.e.bl_term_size() >>> 0, 16) >>> 0; this.io = this.e.blood_alloc(65536, 16) >>> 0;
    this.box = box; this.send = send; this.cols = cols; this.rows = rows; this.waiting = false; this.down = true;
    this.past = box.querySelector(".past"); this.live = box.querySelector(".live"); this.keys = box.parentElement.querySelector("textarea");
    this.reset(); this.listen();
  }
  get bytes() { return new Uint8Array(this.e.memory.buffer); }
  info(i) { return this.e.bl_term_info(this.t, i) >>> 0; }
  reset() {
    this.e.bl_term_reset(this.t, this.cols, this.rows); this.past.replaceChildren();
    this.live.replaceChildren(...Array.from({ length: this.rows }, () => document.createElement("div"))); this.cursor = null; this.draw(true);
  }
  write(bytes) {
    for (let i = 0; i < bytes.length; i += 65536) {
      const part = bytes.subarray(i, i + 65536); this.bytes.set(part, this.io); this.e.bl_term_write(this.t, this.io, part.length);
      const n = this.e.bl_term_reply(this.t, this.io, 64); if (n) this.send(this.bytes.slice(this.io, this.io + n));
    }
    if (!this.waiting) { this.waiting = true; const go = () => { if (this.waiting) { this.waiting = false; this.draw(); } }; requestAnimationFrame(go); setTimeout(go, 200); }
  }
  /** One line as spans. `cursor` is the column to mark, or -1. */
  line(div, cursor) {
    const v = new Uint32Array(this.e.memory.buffer, this.io, WIDE * 2); let end = this.cols, run = "", look = -1; const out = [];
    while (end > 0 && end - 1 !== cursor && (v[end - 1] === 32 || !v[end - 1]) && !v[WIDE + end - 1]) end--;
    const close = () => {
      if (!run) return;
      const [l, on] = [look & 0x3FFFFF, look >= 2 ** 22], s = document.createElement("span"); s.textContent = run; run = "";
      let ink = l & 511, back = l >> 9 & 511; if (l & 1 << 18 && ink > 0 && ink < 9) ink += 8;
      let a = ink ? colour(ink - 1) : "", b = back ? colour(back - 1) : ""; if (l & 1 << 21) [a, b] = [b || "var(--bg)", a || "var(--ink)"];
      if (a) s.style.color = a; if (b) s.style.background = b; if (l & 1 << 18) s.style.fontWeight = 700; if (l & 1 << 19) s.style.opacity = .6; if (l & 1 << 20) s.style.textDecoration = "underline"; if (on) s.className = "cursor";
      out.push(l || on ? s : s.textContent);
    };
    for (let x = 0; x < end; x++) { const l = v[WIDE + x] + (x === cursor ? 2 ** 22 : 0); if (l !== look) { close(); look = l; } run += String.fromCodePoint(v[x] || 32); }
    close(); div.replaceChildren(...out, "\n");
  }
  draw(all = false) {
    const fresh = this.info(5); let n = Math.min(fresh & 0x7FFFFFFF, this.info(4));
    if (fresh >>> 31) this.past.replaceChildren();
    const add = document.createDocumentFragment();
    while (n--) { if (this.e.bl_term_past(this.t, n, this.io, WIDE * 2)) { const d = document.createElement("div"); this.line(d, -1); add.append(d); } }
    this.past.append(add); while (this.past.childElementCount > 1000) this.past.firstChild.remove();
    const x = this.info(2) ? this.info(0) : -1, y = this.info(1), old = this.cursor;
    for (let r = 0; r < this.rows; r++) if (this.e.bl_term_row(this.t, r, all || r === y || r === old ? 1 : 0, this.io, WIDE * 2)) this.line(this.live.children[r], r === y ? x : -1);
    this.cursor = y; if (this.down) this.bottom();
  }
  bottom() { this.down = true; this.box.scrollTop = this.box.scrollHeight; }
  /** The text on the screen, for tests and screen readers. */
  get screen() { return this.live.textContent.replace(/\n+$/, ""); }
  type(s) { this.bottom(); this.send(text.encode(s)); }
  /** A named key, as the program expects it now. */
  key(name) { this.type(ARROWS[name] ? (this.info(3) ? "\x1bO" : "\x1b[") + ARROWS[name] : KEYS[name] ?? name); }
  listen() {
    // Stay at the bottom, unless someone has scrolled up to read. Resizing scrolls too, and doesn't count.
    let touched = -1e9; for (const e of ["wheel", "touchmove", "pointerdown", "pointermove", "keydown"]) this.box.addEventListener(e, (v) => { if (e !== "pointermove" || v.buttons) touched = performance.now(); }, { passive: true });
    this.box.addEventListener("scroll", () => {
      if (this.box.scrollHeight - this.box.scrollTop - this.box.clientHeight < 8) this.down = true;
      else if (performance.now() - touched < 1500) { this.down = false; touched = performance.now(); } else if (this.down) this.bottom();
    });
    new ResizeObserver(() => { if (this.down) this.bottom(); }).observe(this.box);
    const k = this.keys;
    k.addEventListener("keydown", (e) => {
      if (e.isComposing || e.metaKey) return;
      const c = e.key.toLowerCase();
      if (e.ctrlKey && !e.altKey) {
        // Ctrl+C copies if something is selected; Ctrl+V is left to the browser, so it pastes.
        if (c === "v" || c === "c" && !getSelection().isCollapsed || e.shiftKey && c === "c") return;
        const code = c === " " ? 0 : c.length === 1 && c >= "@" && c <= "~" ? c.toUpperCase().charCodeAt(0) & 31 : -1;
        if (code >= 0) { e.preventDefault(); this.type(String.fromCharCode(code)); } return;
      }
      if (e.key === "Tab" && e.shiftKey) return; // The way out for people who use the keyboard to move around.
      if (KEYS[e.key] || ARROWS[e.key]) { e.preventDefault(); this.key(e.key); } else if (e.altKey && e.key.length === 1) { e.preventDefault(); this.type("\x1b" + e.key); }
    });
    k.addEventListener("input", (e) => { if (e.isComposing) return; const v = k.value; k.value = ""; if (v) this.type(v.replace(/\n/g, "\r")); });
    k.addEventListener("compositionend", () => { const v = k.value; k.value = ""; if (v) this.type(v); });
    k.addEventListener("paste", (e) => { e.preventDefault(); this.type(e.clipboardData.getData("text").replace(/\r?\n/g, "\r")); });
    this.box.addEventListener("click", () => { if (getSelection().isCollapsed) k.focus({ preventScroll: true }); });
  }
}
