/* (update 1434) the tour's players (the newest stats file this person can see: its main tour, latest season), so the shot
   map of entered rounds ranks them as the tour's does (bars and ranks). Someone with only their own data has none. */
import { detectColumns, isShotData } from "./sg.js";

const POOLS = new Map();

export function loadTourPool({ isAdmin = false, keys = [] } = {}) {
  const id = `${isAdmin ? "admin" : ""}|${keys.filter(Boolean).join(",")}`;
  if (POOLS.has(id)) return POOLS.get(id);
  const pool = { rounds: null };
  pool.ready = (async () => {
    try {
      const store = await import("./store.js");
      const once = (sub) => new Promise((res) => { let off = null, done = false; try { off = sub((v) => { if (done) return; done = true; res(v || []); setTimeout(() => off?.(), 0); }); } catch { res([]); } });
      const pick = (list) => (list || []).filter((d) => isShotData(detectColumns(d.columns || []))).sort((a, b) => (b.uploadedAt?.toMillis?.() ?? 0) - (a.uploadedAt?.toMillis?.() ?? 0))[0] || null;
      let ds = isAdmin ? pick(await once((cb) => store.watchAdminDatasets(cb))) : null;
      for (const k of keys) { if (ds) break; if (k) ds = pick(await once((cb) => store.watchClientDatasets(k, cb))); }
      if (!ds) return pool;
      const { getFieldDetail } = await import("./fieldStore.js"), res = await getFieldDetail(ds.id, ds.uploadedAt?.toMillis?.() ?? 0, { tour: "main", newest: 1 }); /* (update 1441) just the main tour's newest season, all it uses: asked for with nothing, a computer read every tour and season of the file (hundreds of MB) and the stats page stalled */
      const ps = res?.players || [], yr = (r) => String(r.year || String(r.date || "").slice(0, 4)), n = new Map();
      for (const p of ps) for (const r of p.rounds || []) if (r.tour) n.set(r.tour, (n.get(r.tour) || 0) + 1);
      const T = [...n].sort((a, b) => b[1] - a[1])[0]?.[0]; if (!T) return pool;
      const Y = ps.flatMap((p) => (p.rounds || []).filter((r) => r.tour === T).map(yr)).sort().at(-1);
      pool.rounds = ps.map((p) => (p.rounds || []).filter((r) => r.tour === T && yr(r) === Y && r.shots?.length)).filter((rs) => rs.length >= 6);
    } catch (e) { console.warn("tour field for the entered rounds", e); }
    return pool;
  })();
  POOLS.set(id, pool);
  return pool;
}

/** Redraws `dash` once the pool has loaded (when its box is still on the page). */
export function whenPool(pool, dash, box) {
  pool.ready.then(() => { if (pool.rounds?.length && box.isConnected) try { dash.update({}); } catch { /* that view was replaced */ } });
  return dash;
}
