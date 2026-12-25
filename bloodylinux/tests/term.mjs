// The terminal: node tests/term.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const e = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(new URL("../build/linux.wasm", import.meta.url))), {}).exports;
const t = e.blood_alloc(e.bl_term_size() >>> 0, 16) >>> 0, io = e.blood_alloc(65536, 16) >>> 0, bytes = () => new Uint8Array(e.memory.buffer);
const reset = (cols = 20, rows = 5) => e.bl_term_reset(t, cols, rows), info = (i) => e.bl_term_info(t, i) >>> 0;
const write = (s) => { const b = typeof s === "string" ? new TextEncoder().encode(s) : s; bytes().set(b, io); e.bl_term_write(t, io, b.length); };
const words = () => new Uint32Array(e.memory.buffer, io, 480), textOf = () => String.fromCodePoint(...words().subarray(0, info(6))).trimEnd();
const row = (y) => { e.bl_term_row(t, y, 1, io, 480); return textOf(); }, look = (x, y) => { e.bl_term_row(t, y, 1, io, 480); return words()[240 + x]; };
const screen = () => Array.from({ length: info(7) }, (_, y) => row(y)), past = (n) => { e.bl_term_past(t, n, io, 480); return textOf(); };
const reply = () => Buffer.from(bytes().slice(io, io + e.bl_term_reply(t, io, 64))).toString();
let n = 0; const check = (what, input, want, got = screen) => { reset(); write(input); assert.deepEqual(got(), want, what); n++; };

check("wraps and scrolls", "1\r\n2\r\n3\r\n4\r\n" + "x".repeat(21), ["2", "3", "4", "x".repeat(20), "x"]);
assert.equal(past(0), "1"); assert.equal(info(4), 1);
check("doesn't wrap until there is something to wrap", "x".repeat(20) + "\r\ny", ["x".repeat(20), "y", "", "", ""]);
check("steps back from the last column", "x".repeat(20) + "\by", ["x".repeat(18) + "yx", "", "", "", ""]);
check("moves the cursor", "\x1b[3;5HA\x1b[A\x1b[2DB\x1b[HC\x1b[99;99HD", ["C", "   B", "    A", "", " ".repeat(19) + "D"]);
check("erases", "abcdef\x1b[3D\x1b[K\r\nghijkl\x1b[3D\x1b[1K\r\nzz\x1b[2K", ["abc", "    kl", "", "", ""]);
check("inserts and deletes", "abcdef\x1b[4D\x1b[2@\r\nabcdef\x1b[4D\x1b[2P\r\n1\r\n2\x1b[2A\x1b[L", ["ab  cdef", "", "abef", "1", "2"]);
check("scrolls part of the screen", "a\r\nb\r\nc\r\nd\r\ne\x1b[2;4r\x1b[4;1H\nX", ["a", "c", "d", "X", "e"]);
assert.equal(info(4), 0, "a part that scrolls is not history");
check("goes to the other screen and back", "shell\x1b[?1049h\x1b[Hvi\x1b[?1049l$", ["shell$", "", "", "", ""]);
check("reads UTF-8, whole and broken", Uint8Array.of(0xE2, 0x96, 0x88, 0xFF, 0xC3, 0xA9, 0x41), ["█\uFFFDéA", "", "", "", ""]);
check("ignores titles and other alphabets", "\x1b]0;title\x07a\x1b(Bb\x1b]2;t\x1b\\c", ["abc", "", "", "", ""]);
check("answers where the cursor is", "\x1b[3;7H\x1b[6n", "\x1b[3;7R", reply);
check("colours", "\x1b[1;31;44mA\x1b[0;38;5;200mB\x1b[7mC\x1b[m", [1 << 18 | 2 | 5 << 9, 201, 201 | 1 << 21, 0], () => [0, 1, 2, 3].map((x) => look(x, 0)));
check("hides the cursor and changes the arrow keys", "\x1b[?25l\x1b[?1h", [0, 1], () => [info(2), info(3)]);

let s = 1; const rnd = (n) => { s = Math.imul(s, 1103515245) + 12345 >>> 0; return (s >>> 8) % n; };
for (let i = 0; i < 400; i++) {
  reset(8 + rnd(233), 4 + rnd(97));
  write(Uint8Array.from({ length: 4000 }, () => rnd(4) ? 32 + rnd(224) : [27, 27, 91, 59, 10, 13, 9, 8][rnd(8)]));
  write(Array.from({ length: 300 }, () => `\x1b[${rnd(2) ? "?" : ""}${rnd(12000)};${rnd(300)}${String.fromCharCode(64 + rnd(63))}x`).join(""));
  assert.ok(info(0) < info(6) && info(1) < info(7));
}
console.log(`${n} terminal checks pass, and 400 rounds of random bytes do no harm`);
