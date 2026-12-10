// (update 1349) A copy on this device of big files read from Firestore (the rankings, course maps and hole pictures), so a
// page load reads them from the device instead of downloading them again. Firestore charges for every byte sent out
// ("Internet Data Transfer Out"), and these were downloaded in full on every visit.
//   key: what it is and its version (a new upload changes the key); group: its kind, e.g. "stats|<datasetId>":
//   putDev() keeps one version a group and clears the others.
const DB = "ta-dev", ST = "kv";
let opening = null;
function open() {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("no IndexedDB"));
  return (opening ||= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(ST)) r.result.createObjectStore(ST); };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); opening = null; }; res(r.result); };
    r.onerror = () => { opening = null; rej(r.error); };
  }));
}
const tx = async (mode, fn) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction(ST, mode), q = fn(t.objectStore(ST)); t.oncomplete = () => res(q?.result); t.onerror = t.onabort = () => rej(t.error); }); };

/** The device's copy, or undefined. */
export async function getDev(key) { try { const v = await tx("readonly", (s) => s.get(key)); return v?.v; } catch { return undefined; } }
/** Keep a copy (and drop the group's other versions). Never throws: a full or missing store just means no copy. */
export async function putDev(key, group, v) {
  try {
    const keys = (await tx("readonly", (s) => s.getAllKeys())) || [];
    for (const k of keys) if (k !== key && String(k).startsWith(`${group}#`)) await tx("readwrite", (s) => s.delete(k));
    await tx("readwrite", (s) => s.put({ v, at: Date.now() }, key));
  } catch (err) { console.warn("device copy", err?.name || err); }
}
export const devKey = (group, ver) => `${group}#${ver}`;
