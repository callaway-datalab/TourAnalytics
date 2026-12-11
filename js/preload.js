// (update 312) Everything the pages need, loaded once while the app opens (the course photo, the ball round the cup and
// "Loading Data…"), so moving between pages afterwards doesn't wait on the network each time:
//   • the newest strokes-gained file's field summary and its lie / distance detail (Watchlist, Stats, Leaderboards, Cal)
//   • the admin: every name (users, codes, files), every entered round (kept live), and on a computer every player's rows
//   • a player: their own rows
// Each piece lands in the cache the pages already read from (store.js, fieldStore.js, fieldCache.js, rounds.js).
import { isShotData, detectColumns } from "./sg.js";

const once = (watch) => new Promise((res) => {
  let un = null, done = false;
  const fin = (v) => { if (done) return; done = true; res(v); setTimeout(() => un?.(), 0); };
  try { un = watch(fin); } catch { fin([]); }
  setTimeout(() => fin([]), 10000);
});
const newestShot = (list) => (list || []).filter((d) => isShotData(detectColumns(d.columns || [])))
  .sort((a, b) => (b.uploadedAt?.toMillis?.() ?? 0) - (a.uploadedAt?.toMillis?.() ?? 0))[0] || null;

/** Load it all. onStep(text): what's loading, for the loading screen. Never throws. */
export async function warmUp(state, onStep = () => {}, { lite = false } = {}) { // (update 1228) lite: the summary only, for a weak signal
  const { bootLog } = await import("./perf.js"); // (update 535: each step kept, to see where a phone stops)
  const track = (label, p) => { bootLog(`${label}…`); return Promise.resolve(p).then((v) => { bootLog(`${label} done${v?.players?.length != null ? ` (${v.players.length} players)` : ""}`); return v; }, (e) => { bootLog(`${label} failed: ${e?.message || e}`); throw e; }); };
  try {
    const store = await import("./store.js");
    const { getFieldDetail } = await import("./fieldStore.js");
    const jobs = [];
    let ds = null;
    if (state.isAdmin) {
      jobs.push(track("names", store.adminAllClients()));
      jobs.push(track("entered rounds", import("./rounds.js").then((m) => m.liveAllRounds())));
      ds = newestShot(await once((cb) => store.watchAdminDatasets(cb)));
    } else {
      const keys = state.isTeam ? Object.keys(state.teamAccess || {}) : [state.profile?.clientKey].filter(Boolean);
      if (keys[0]) ds = newestShot(await once((cb) => store.watchClientDatasets(keys[0], cb)));
      if (ds) {
        // a player's own rows (their Stats); everyone else's come from the field detail
        for (const k of state.isTeam || lite ? [] : keys) jobs.push(store.getDatasetMeta(k, ds.id).then((m) => store.getDatasetRows(k, ds.id, m.chunkCount)).catch(() => null));
      }
    }
    if (ds) {
      const up = ds.uploadedAt?.toMillis?.() ?? 0;
      bootLog(`file: ${ds.name || ds.id} · ${Number(ds.rowCount || 0).toLocaleString()} rows`);
      jobs.push(track("summary", store.getFieldStats(ds.id)).then((s) => { import("./tourPick.js").then((T) => T.setTourLookup(s)).catch(() => {}); return s; }).catch(() => null)); // (update 1231: each player's tours, for the top bar)
      // (update 403) the admin with a big file: the detail loads when a page needs it, so the app always opens (and Upload
      // Data, where the rankings are rebuilt, is always reachable)
      // (update 537) whether the file is big, noted for everyone (a phone then skips the lie / distance detail); the admin's
      // app still skips loading it up front, as before
      const isBig = (await import("./fieldCache.js")).setBigData(ds.rowCount), big = state.isAdmin && isBig;
      if (!big && !lite) jobs.push(track("detail", getFieldDetail(ds.id, up, { onProgress: (i, n) => { bootLog(`detail season ${i} of ${n}`); /* (update 1417) the screen stays "Loading Data…", as every other loading screen */ } })));
      // (update 403) no longer every player's full rows while the app opens: on a big file that crashed the tab (and
      // again on every reload). Pages load what they need when they're opened; a big file works as on a phone.

    }
    await Promise.allSettled(jobs);
    bootLog("loading done");
  } catch (err) { console.warn("Preload", err); }
}
