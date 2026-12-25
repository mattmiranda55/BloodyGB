// Games, battery saves and save states, kept in this browser's IndexedDB. If storage is blocked
// (private windows, some embedded pages) everything still works until the tab closes.
const memory = new Map();
let opening, database;
/** Each machine keeps its files apart. Call before anything else. */
export function use(name) { database = name; }
function open() {
  return opening ??= new Promise((ok) => {
    try {
      const r = indexedDB.open(database, 1);
      r.onupgradeneeded = () => r.result.createObjectStore("files");
      r.onsuccess = () => ok(r.result);
      r.onerror = r.onblocked = () => ok(null);
    } catch { ok(null); }
  });
}
async function run(mode, work) {
  const db = await open();
  if (!db) return undefined;
  return new Promise((ok, bad) => {
    const t = db.transaction("files", mode), r = work(t.objectStore("files"));
    t.oncomplete = () => ok(r.result);
    t.onerror = t.onabort = () => bad(t.error);
  });
}
export const persistent = async () => !!(await open());
export async function get(key) { return (await run("readonly", (s) => s.get(key))) ?? memory.get(key); }
export async function put(key, value) {
  if (await open()) await run("readwrite", (s) => s.put(value, key)); else memory.set(key, value);
}
export async function remove(key) { memory.delete(key); await run("readwrite", (s) => s.delete(key)); }
export async function keys() { return (await run("readonly", (s) => s.getAllKeys())) ?? [...memory.keys()]; }
