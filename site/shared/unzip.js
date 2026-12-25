// Just enough of the ZIP format to pull one game out of an archive.
export async function gameFromZip(bytes, wanted, biggest) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("That ZIP file is damaged.");
  let at = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0; n--) {
    if (v.getUint32(at, true) !== 0x02014b50) throw new Error("That ZIP file is damaged.");
    const method = v.getUint16(at + 10, true), packed = v.getUint32(at + 20, true), size = v.getUint32(at + 24, true);
    const nameLen = v.getUint16(at + 28, true), local = v.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen));
    if (wanted.test(name)) {
      if (size > biggest) throw new Error("The game in that ZIP file is too big.");
      const from = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const data = bytes.subarray(from, from + packed);
      if (method === 0) return { name, data: data.slice() };
      if (method !== 8) throw new Error("That ZIP file uses a compression method browsers can't read.");
      const out = new Uint8Array(size), stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      let n = 0;
      for (const r = stream.getReader(); ;) {
        const { done, value } = await r.read();
        if (done) break;
        if (n + value.length > size) throw new Error("That ZIP file is damaged.");
        out.set(value, n); n += value.length;
      }
      return { name, data: out };
    }
    at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  throw new Error("There is no game in that ZIP file.");
}
