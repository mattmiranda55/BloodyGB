// Just enough PNG to compare screenshots: decode to 0xBBGGRR pixels, encode for looking at failures.
import { inflateSync, deflateSync } from "node:zlib";

export function decode(buf) {
  let pos = 8, w = 0, h = 0, depth = 0, type = 0, pal = null;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), name = buf.toString("latin1", pos + 4, pos + 8), d = buf.subarray(pos + 8, pos + 8 + len);
    if (name === "IHDR") { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; type = d[9]; if (d[12]) throw Error("interlaced"); }
    if (name === "PLTE") pal = d;
    if (name === "IDAT") idat.push(d);
    pos += len + 12;
  }
  const raw = inflateSync(Buffer.concat(idat)), n = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  const stride = Math.ceil((w * n * depth) / 8), bpp = Math.max(1, (n * depth) >> 3);
  const px = new Uint32Array(w * h);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], row = Uint8Array.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? row[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0, p = a + b - c;
      const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      row[i] += [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
    }
    prev = row;
    const get = (i) => (depth === 8 ? row[i] : depth === 16 ? row[i * 2] : (row[(i * depth) >> 3] >> (8 - depth - ((i * depth) & 7))) & ((1 << depth) - 1));
    for (let x = 0; x < w; x++) {
      let r, g, b;
      if (type === 3) { const i = get(x) * 3; [r, g, b] = [pal[i], pal[i + 1], pal[i + 2]]; }
      else if (type === 0 || type === 4) { r = g = b = depth < 8 ? (get(x * n) * 255) / ((1 << depth) - 1) : get(x * n); }
      else { r = get(x * n); g = get(x * n + 1); b = get(x * n + 2); }
      px[y * w + x] = r | (g << 8) | (b << 16);
    }
  }
  return { w, h, px };
}

const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
export function encode(w, h, px) {
  const raw = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.writeUIntLE(px[y * w + x] & 0xffffff, y * (w * 3 + 1) + 1 + x * 3, 3);
  const chunk = (name, d) => {
    const b = Buffer.alloc(d.length + 12);
    b.writeUInt32BE(d.length); b.write(name, 4, "latin1"); d.copy(b, 8);
    let c = ~0; for (const v of b.subarray(4, d.length + 8)) c = crcT[(c ^ v) & 255] ^ (c >>> 8);
    b.writeUInt32BE(~c >>> 0, d.length + 8); return b;
  };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", ih), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
