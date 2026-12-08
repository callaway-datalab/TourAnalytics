/**
 * (update 1252) The field's strokes gained by distance, small enough to keep on a phone.
 * The full shot detail is about 31 MB unpacked, too much for Home to hold on a phone, so the distance ranges had no ranks
 * there. This keeps only what the ranks need: for each player, this season on one tour, their rounds and the strokes gained
 * (and shots) from each part of the game and distance; and the same for each event they played. It's built once from the
 * detail, saved on the device (IndexedDB) and used from then on, so a phone loads the big file at most once a data upload.
 *
 * lite = { players: Map(key -> { n, s: { "CAT|dist": [sg, shots] }, e: { "event|year": [rounds, { "CAT|dist": sg }] } }) }
 */
const DB = "ta-distlite", ST = "boards";

/** players: [{ key, rounds }]; keep(r): the rounds that count (the season, the tour, not event-level); evKey(r): "event|year" */
export function buildLite(players, keep, evKey) {
  const out = new Map();
  for (const p of players) {
    const rs = (p.rounds || []).filter(keep); if (!rs.length) continue;
    const s = {}, e = {};
    for (const r of rs) {
      const ek = evKey(r), ev = e[ek] || (e[ek] = [0, {}]); ev[0]++;
      for (const x of r.shots || []) {
        if (!x.dist || !x.cat) continue;
        const q = `${x.cat}|${x.dist}`, a = s[q] || (s[q] = [0, 0]);
        a[0] += x.sg || 0; a[1] += x.w || 1; ev[1][q] = (ev[1][q] || 0) + (x.sg || 0);
      }
    }
    // (rounded: the saved copy stays small)
    for (const q in s) s[q] = [Math.round(s[q][0] * 1000) / 1000, Math.round(s[q][1] * 10) / 10];
    for (const ek in e) for (const q in e[ek][1]) e[ek][1][q] = Math.round(e[ek][1][q] * 1000) / 1000;
    out.set(p.key, { n: rs.length, s, e });
  }
  return { players: out };
}

function open() {
  return new Promise((res, rej) => {
    if (typeof indexedDB === "undefined") return rej(new Error("no IndexedDB"));
    const q = indexedDB.open(DB, 1);
    q.onupgradeneeded = () => { if (!q.result.objectStoreNames.contains(ST)) q.result.createObjectStore(ST); };
    q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
  });
}

/** the saved copy for key ("dataset|upload|tour|season"), or null */
export async function liteGet(key) {
  try {
    const db = await open();
    const v = await new Promise((res) => { const r = db.transaction(ST).objectStore(ST).get(key); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); });
    db.close();
    return v ? { players: new Map(v) } : null;
  } catch { return null; }
}

/** save it (the same data set's older copies go) */
export async function litePut(key, lite) {
  try {
    const db = await open(), id = key.split("|")[0];
    await new Promise((res) => {
      const tx = db.transaction(ST, "readwrite"), st = tx.objectStore(ST), all = st.getAllKeys();
      all.onsuccess = () => {
        const [, up] = key.split("|");
        for (const k of all.result) { const [kid, kup] = String(k).split("|"); if (kid === id && kup !== up) st.delete(k); }
        st.put([...lite.players], key);
      };
      tx.oncomplete = tx.onerror = tx.onabort = () => res();
    });
    db.close();
  } catch { /* (not saved: built again next time) */ }
}
