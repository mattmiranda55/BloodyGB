// The live memory and register view. A machine that can't answer `peek` right away gets told what to `want`.
const $ = (id) => document.getElementById(id);
export const hex = (n, w) => (n >>> 0).toString(16).toUpperCase().padStart(w, "0");

export function memoryView({ start, last, digits, registers }) {
  let at = start, before = [], beforeAt = -1, machine;
  function draw(m) {
    machine = m; m.want?.(at); $("regs").innerHTML = registers(m);
    const now = []; let out = "";
    for (let r = 0; r < 16; r++) {
      let line = "", text = "";
      for (let i = 0; i < 16; i++) {
        const k = r * 16 + i, b = m.peek(at + k), ch = b > 32 && b < 127 ? String.fromCharCode(b) : "·";
        now[k] = b;
        line += (beforeAt === at && before[k] !== b ? `<b>${hex(b, 2)}</b>` : hex(b, 2)) + (i === 7 ? "  " : " ");
        text += ch === "<" ? "&lt;" : ch === "&" ? "&amp;" : ch;
      }
      out += `<i>${hex(at + r * 16, digits)}</i>  ${line} <i>${text}</i>\n`;
    }
    $("hex").innerHTML = out; before = now; beforeAt = at;
  }
  function look(a) {
    at = Math.max(0, Math.min(last, a - a % 16));
    if (document.activeElement !== $("at")) $("at").value = hex(at, digits);
    if (machine) draw(machine);
  }
  $("regions").onclick = (e) => { const a = e.target.dataset?.at; if (a) look(parseInt(a, 16)); };
  $("at").oninput = () => { const a = parseInt($("at").value, 16); if (a >= 0) look(a); };
  $("hex").addEventListener("wheel", (e) => { e.preventDefault(); look(at + Math.sign(e.deltaY) * 32); }, { passive: false });
  $("hex").onkeydown = (e) => { const d = { ArrowUp: -16, ArrowDown: 16, PageUp: -256, PageDown: 256 }[e.key]; if (d) { e.preventDefault(); look(at + d); } };
  return draw;
}
