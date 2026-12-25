// Random instructions to run one at a time: the same list every time for a given seed.
// Each case is 35 words: r0-r31, PC, PSW and the instruction itself. Code and data are in work RAM.
export function makeCases(count, seed = 1) {
  let s = Math.imul(seed, 2654435761) >>> 0 || 1;
  const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s >>> 0; }, pick = (a) => a[rnd() % a.length];
  const edges = [0, 1, 2, 31, 32, 0x7FFFFFFF, 0x80000000, 0xFFFFFFFF, 0xFFFF, 0x8000, 0x3F800000, 0xBF800000, 0x4F000000, 0xCF000000, 0x00800000, 0x80800000, 0x7F7FFFFF, 0x7F800000, 0x4B000001, 0x3F000000, 0x3FC00000, 0x40200000, 0x7FC00000];
  const float = () => (((r) => r === 0 ? pick(edges) : r === 1 ? (rnd() % 40 + 107) << 23 | rnd() & 0x807FFFFF : r === 2 ? (rnd() % 256) << 23 | rnd() & 0x807FFFFF : (rnd() % 30 + 120) << 23 | rnd() & 0x80000000 | (rnd() % 8) << 20)(rnd() % 4)) >>> 0;
  const ram = () => 0x05000000 | rnd() & 0xFFFF;
  const memory = new Uint32Array(16384).map(rnd), cases = new Uint32Array(35 * count);
  for (let i = 0; i < count; i++) {
    const r = cases.subarray(i * 35, i * 35 + 35);
    for (let k = 1; k < 32; k++) r[k] = rnd() % 3 ? rnd() : pick(edges);
    r[32] = 0x05000000 | rnd() & 0xFFFC;
    r[33] = rnd() & 15 | (rnd() % 4 ? 0 : 0x1000) | (rnd() % 6 ? 0 : 0x4000) | (rnd() % 4 ? 0 : rnd() & 0x3F0);
    let op = rnd() & 63, low = rnd() & 1023, second = rnd() & 0xFFFF;
    if (rnd() % 3 === 0) op = 0x3E; else if (rnd() % 5 === 0) op = 0x1F;
    // Left out: HALT, RETI, cache dumps, and saved registers the case doesn't set.
    while (op === 0x1A || op === 0x19 || op === 0x1C && (low & 31) === 24 || op === 0x1D && ((low & 31) < 4 || (low & 31) > 24)) op = rnd() & 63;
    if (op === 0x1C && (low & 31) === 5) r[low >> 5 & 31] &= 0xF53FF;
    if (op >= 0x30 && op !== 0x3E) { if (!(low & 31)) low |= 7; r[low & 31] = 0x05800000 | rnd() & 0xFFFF; }
    if (op === 0x3E) {
      const sub = pick([0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, rnd() & 63]); second = sub << 10;
      if (sub < 8 || sub === 11) {
        r[low & 31] = float(); r[low >> 5] = float();
        if (sub === 2 && rnd() & 1) r[low & 31] = rnd() >> (rnd() & 31);
        if (rnd() % 12 === 0) r[low & 31] = r[low >> 5];
      }
    }
    if (op === 0x1F) {
      low = pick([0, 1, 2, 3, 8, 9, 10, 11, 12, 13, 14, 15, 8 + (rnd() & 7), rnd() & 31]) | low & 0x3E0;
      // Source, destination and code well apart: a string that overwrites itself depends on timing.
      r[30] = 0x05004000 | rnd() & 0x1FFF; r[28] = pick([rnd() % 300, rnd() % 40, 0, 32, 64]);
      r[29] = low & 8 ? 0x05008000 | rnd() & 0x3FFF : rnd() & 0xFF; r[32] = 0x05000000 | rnd() & 0x1FFC;
    }
    r[0] = 0; r[34] = (op << 10 | low | second << 16) >>> 0;
  }
  return { memory, cases };
}
export function hash(words, h = 2166136261) { for (const w of words) h = Math.imul(h ^ w, 16777619); return h >>> 0; }
