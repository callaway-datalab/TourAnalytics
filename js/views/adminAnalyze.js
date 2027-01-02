// Analyze → Leaderboards (#/admin/analyze) and Analyze → Player Stats (#/admin/player-stats), update 158.
//   Leaderboards: the whole field (Tour Events only); tapping a name opens that player in Player Stats.
//   Player Stats: starts with just the player search; pick a player for their stats (Tour Events,
//   Entered Rounds or Practice). Players see the same dashboard on their own My Stats page (see sgDashboard.js).
import { tieRank } from "../rankTie.js"; // (update 1398)
import { internalHash, hashViewOf } from "../pageUrls.js"; // (update 1004)
import { el, mount, num, relocateSectionNav } from "../ui.js";
import { adminAllClients, watchAdminDatasets, publishFieldStats, fieldStatsSource, getFieldStats } from "../store.js";
import { loadDatasetPlayers, loadErrorText, reloadPlayerRows, isLiteDevice, setBigData } from "../fieldCache.js";
import { publishFieldDetail, detailSource, getFieldDetail, unpauseOnce, activeTour, retryBig } from "../fieldStore.js";
import { playerPicker } from "../playerPicker.js";
import { detectColumns, isShotData, prepare, buildFieldSummary, summaryPlayers } from "../sg.js";
import { sgDashboard } from "../sgDashboard.js";
import { getAllRounds, watchPlayerRounds } from "../rounds.js";
import { myRoundsTable } from "../myRoundsTable.js";
import { getState } from "../auth.js";
import { myEntryKey, myName } from "./dataEntry.js";
import { enteredPlayers, ENTERED_IDX } from "../roundCalc.js";
import { loadTourPool, whenPool } from "../tourPool.js"; // (update 1434)

export const ENTERED_NOTE = "Entered rounds: strokes gained is measured against the scoring-average baseline by lie and distance.";

const nf1 = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
// (update 227) kept while the app is open (not just while this page is), so coming back to Analyze is instant
const ROWS = new Map(), PREPARED = new Map(), DETAIL = new Map(), DETAIL_WHY = new Map(), STAGED = new Map();
let lastDetailKey = null; // (update 538: the tour whose lie / distance detail Player Stats last asked for)
// (update 325) fewer copies kept: one prepared field on a phone, two on a computer (was four), and old loading jobs go
const keepFew = (m, n = (isLiteDevice() ? 1 : 2)) => { while (m.size > n) m.delete(m.keys().next().value); };
import("../memory.js").then((m) => m.onFree("stats", "Stats data", () => { ROWS.clear(); PREPARED.clear(); DETAIL.clear(); DETAIL_WHY.clear(); STAGED.clear(); lastDetailKey = null; })).catch(() => {}); // (update 556)
export const analyzeMemoryInfo = () => ({ rows: ROWS.size, prepared: PREPARED.size, detail: DETAIL.size, staged: STAGED.size });

export async function render(main, { flash, routeId }) {
  const board = routeId !== "admin-player-stats"; // Leaderboards (no player) or Player Stats
  const onPick = board
    ? (key) => { location.hash = `#/admin/player-stats?player=${encodeURIComponent(key)}`; }
    : (key) => pickerRef?.select?.(key);
  let player = null;               // { key, label }
  let datasets = [];
  let loadToken = 0;
  let dash = null;                 // the dashboard for the current file
  let applied = null; /* (update 1184: the detail last put into the dashboard) */
  let fieldPlayers = [];           // [{ key, label, rounds }]
  const dashState = {};
  // (update 931) Leaderboards › Historical (?view=results) on the board: every tournament, the winners, wins and top 10s;
  // with a player picked in the header, his Tournament Results instead (and the moment one is picked)
  if (board && hashViewOf() === "results") { /* (update 1004: read through the label addresses) */
    const C = await import("../current.js");
    if (C.currentPlayer()?.key) { location.replace(`${C.statsHref()}?view=results`); return; }
    dashState.view2 = "results";
    const off = C.onCurrent((p) => { if (!internalHash().includes("view=results") || !internalHash().startsWith("#/admin/analyze")) { off(); return; } if (p?.key) { off(); location.replace(`${C.statsHref()}?view=results`); } });
  }            // filters survive switching players
  const enteredState = {};
  let source = "tour";             // "tour": uploaded Tour stats; "entered": rounds from Data Entry
  const rowsCache = ROWS;          // `${datasetId}|${playerKey}` -> { label, rows }
  const preparedCache = PREPARED;  // `${datasetId}|${uploadedAt}` -> [{ key, label, rounds }]
  let displayLabels = new Map();   // player key -> name (the ID when there's no name)

  const pickerBox = el("div");
  let fileId = "";                 // the file being analyzed: the newest strokes-gained file
  const status = el("p", { class: "muted center", role: "status" });
  const portalLink = el("p", { class: "center" });
  let enteredUpdated = null;
  let pickerRef = null; // the player search (so the leaderboard can pick a player)
  let pendingNote = ""; // (said once the file that was switched to has loaded)
  // (update 951) a phone: the lie / distance detail (about 30 MB once unpacked) only on the Stats pages that use it (Player
  // Stats, Focus, the rankings); Tournament Results, Course Fit, Practice, Comparisons, the bag and Scouting do without it.
  // Loaded on top of those pages' own work it ran the phone out of memory, and iPhone reloaded the page.
  const PHONE = (() => { try { return matchMedia("(hover: none) and (pointer: coarse)").matches; } catch { return false; } })();
  const NO_DETAIL = new Set(["results", "fit", "practice", "compare", "bag", "scout", "equip"]);
  const viewNow = () => dashState.view2 || hashViewOf() || "full";
  const NEVER_DETAIL = new Set(["equip"]); // (update 1057) Equipment reads its own: Stats' copy on top of it was 60+ MB for nothing, on a computer too
  const detailHere = () => { const v = viewNow(); return !NEVER_DETAIL.has(v) && (!PHONE || !NO_DETAIL.has(v)); };
  let liteDs = null;
  { const here0 = internalHash().split("?")[0]; const onV = () => setTimeout(() => { if (internalHash().split("?")[0] !== here0) { removeEventListener("ta-stats-view", onV); return; }
      const ds = liteDs; if (!ds || !detailHere() || fileId !== ds.id || source !== "tour") { releaseHold(); return; } /* (update 1435) a tab without the detail: never left hidden */
      const tt = dashState.tour?.[0] ?? activeTour() ?? null, k = detailKeyOf(ds, tt); if (!detailCache.has(k) && detailWhy.get(k) === undefined && tt !== "Practice") applyDetail(ds, k, tt, yearsWanted()); else releaseHold(); }, 80);
    addEventListener("ta-stats-view", onV); }
  let loadNote = "";    // (players whose rows didn't load)
  // (hidden while loading, so Tour Events / Entered Rounds don't flash outside the Filters panel; shown
  // only when there's nothing to draw, so the other source can still be picked)
  const sourceHome = el("div", { class: "pill-row source-home", hidden: true });
  const showPills = () => { if (board || !player) return; if (!sourcePills.parentNode || sourcePills.parentNode === sourceHome) { sourceHome.appendChild(sourcePills); sourceHome.hidden = false; } };
  queueMicrotask(() => { if (!sourcePills.parentNode) sourceHome.appendChild(sourcePills); });
  // the player search + portal link: placed by the dashboard under its pills (above the dropdowns);
  // when there's no dashboard (nothing to show yet) it sits here
  const pickerSlot = el("div", { class: "analyze-picker" }, [pickerBox]); // (no portal link: that's on Player Access)
  // (update 1059) Equipment: no player search (it uses the main menu bar's player)
  const pickerShow = () => { pickerSlot.style.display = viewNow() === "equip" ? "none" : "";
    pickerBox.style.display = "none"; }; /* (update 1587) Rankings too: no search on the page (the portals' Rankings has none); the top bar's player is lit */ /* (update 1586) Player Stats: no search on the page (the top bar's player chip picks, as in everyone's portal) */ /* (update 1502) the bag and Practice & Goals: no player search (the menu bar's player picker is the one) */
  pickerShow(); { const here1 = internalHash().split("?")[0]; const onPV = () => { if (internalHash().split("?")[0] !== here1 && !pickerSlot.isConnected) { removeEventListener("ta-stats-view", onPV); return; } pickerShow(); setTimeout(pickerShow, 0); }; addEventListener("ta-stats-view", onPV); }
  // the Stats / Performance Reports / WITB / … row goes under the player search (it travels with it)
  const undoTop = relocateSectionNav(main, pickerSlot);
  const pickerHome = el("div", { class: "picker-home" }, pickerSlot);
  const body = el("div", { class: "sg-body" });

  // Tour | Entered Rounds
  const sourcePills = el("nav", { class: "subnav source-pills", "aria-label": "Data" });
  const viewHost = el("div", { class: "view-host" }); // (kept empty: Basic / Advanced was here)
  // what every dashboard on this page gets: Player Stats has the player search and the data pills
  // (blank: with no player on screen, show just the search; a "nothing here yet" note for a player picked is shown)
  const dashOpts = (blank = true) => (board ? { rankPage: true /* (update 1199) the new Rankings page */ } /* (update 1112: Rankings: a name no longer picks the player or opens their stats) */
    : { slot: pickerSlot, slotHome: pickerHome, lead: sourcePills, leadHome: sourceHome, onPick, blankWithoutMe: blank });
  // (update 169) no Practice pill: just Tour Events | Entered Rounds
  // (update 223) no Tour Events / Entered Rounds pills: the player's entered rounds join their tour data (each on its own tour)
  const drawSource = () => mount(sourcePills, null);
  drawSource();

  const fullNote = el("p", { class: "muted small center analyze-bg-note", role: "status" }); // (update 227)
  mount(main, board ? [status, fullNote, body] : [
    sourceHome, // the data pills sit here until the stats draw them into their one row of pills
    pickerHome,
    status,
    fullNote,
    body,
  ]);

  // Every player's rows: from memory, or the copy kept on this device, or (first time / new upload) Firestore.
  async function loadAll(ds, token) {
    const total = (ds.clientKeys || []).length;
    status.textContent = "Loading players\u2026";
    const { players, failed, error } = await loadDatasetPlayers(ds.id, { ds, onProgress: (done) => {
      if (token === loadToken) status.textContent = `Loading players\u2026 ${done} of ${total}. This is kept on this device, so the next refresh is quick.`;
    } });
    for (const [key, p] of players) if (p) rowsCache.set(`${ds.id}|${key}`, p);
    // (some players didn't load: say so, rather than leaving them out without a word)
    loadNote = failed?.length ? `Couldn\u2019t load ${failed.length} of ${total} players\u2019 rows: ${loadErrorText(error)}. They\u2019re left out for now and tried again next time you open this page.` : "";
  }

  // (update 223) the player picked: their tour rows plus the rounds entered for them
  const enteredOf = new Map(); let stopEnt = () => {}, entFor = null;
  const meBase = () => (player && fieldPlayers.find((p) => p.key === player.key)) || null;
  const meFrom = () => {
    const base = meBase(), ent = player ? enteredOf.get(player.key) || [] : [];
    if (!ent.length) return base;
    if (!base) return { key: player.key, label: displayLabels.get(player.key) || player.label, rounds: ent };
    return { ...base, rounds: [...base.rounds, ...ent].sort((a, b) => String(a.date).localeCompare(String(b.date))) };
  };
  function watchEntered(key) {
    if (entFor === key) return;
    stopEnt(); entFor = key;
    if (!key) { stopEnt = () => {}; return; }
    stopEnt = watchPlayerRounds(key, (rounds) => {
      enteredOf.set(key, enteredPlayers(rounds, () => "", { withQuick: true })[0]?.rounds || []);
      if (player?.key !== key || !dash) return;
      const me = meFrom();
      if (me && !meBase()) status.textContent = "";
      dash.update({ me });
    });
  }

  async function refresh() {
    dash?.destroy(); dash = null; sourceHome.hidden = true;
    { const ds0 = source === "tour" ? datasets.find((d) => d.id === fileId) : null; if (!(ds0 && isLiteDevice() && isShotData(detectColumns(ds0.columns || [])))) holdOff(); } /* (update 1412) only the phone's path waits on the detail */
    if (source === "entered") return refreshEntered();
    if (source === "practice") return refreshPractice();
    const ds = datasets.find((d) => d.id === fileId);
    if (!ds) { status.textContent = ""; emptyDash("Upload a data file to analyze."); return; }
    const token = ++loadToken;
    mount(body, null);
    if (isLiteDevice() && isShotData(detectColumns(ds.columns || []))) return refreshLite(ds, token);
    // (update 231) a computer, the first time this file is opened this session: the players load in stages (the
    // latest season's PGA players first, then that season's other tours, then the season before, and so on), and the
    // page shows as soon as the first stage is in, filling in quietly as the rest arrive
    {
      const idx0 = detectColumns(ds.columns || []), pk0 = `${ds.id}|${ds.uploadedAt?.toMillis?.() ?? ""}`;
      if (isShotData(idx0) && !preparedCache.has(pk0)) {
        const job = STAGED.get(pk0) || startStaged(ds, pk0, idx0);
        if (!job.firstDone) { status.textContent = "Loading\u2026"; await job.first; if (token !== loadToken) return; status.textContent = ""; }
        if (!preparedCache.has(pk0)) {
          const labelled = () => [...job.prepared.values()].map((p) => ({ ...p, label: displayLabels.get(p.key) || p.label || p.key.replace(/^c_/, "") }));
          fieldPlayers = labelled();
          const box = el("div");
          mount(body, box);
          dash = sgDashboard(box, { me: meFrom(), field: fieldPlayers, idx: idx0, mode: "admin", state: dashState, viewHost, updatedAt: ds.uploadedAt?.toMillis?.() ?? null, ...dashOpts() });
          const myDash = dash;
          job.onUpdate = () => { if (dash !== myDash || fileId !== ds.id) return; fieldPlayers = labelled(); dash.update({ field: fieldPlayers, me: meFrom() }); };
          watchCoverage(job);
          return;
        }
      }
    }
    if (!preparedCache.has(`${ds.id}|${ds.uploadedAt?.toMillis?.() ?? ""}`)) await loadAll(ds, token); // (update 227: already read this session: no need)
    if (token !== loadToken) return;
    status.textContent = [pendingNote, loadNote].filter(Boolean).join(" "); pendingNote = "";
    const idx = detectColumns(ds.columns || []);
    if (!isShotData(idx)) { renderGeneric(ds); return; }
    // reading each player's rows into rounds is done once per file (not again on every redraw)
    const pk = `${ds.id}|${ds.uploadedAt?.toMillis?.() ?? ""}`;
    if (!preparedCache.has(pk)) {
      keepFew(preparedCache);
      preparedCache.set(pk, (ds.clientKeys || []).map((key) => {
        const c = rowsCache.get(`${ds.id}|${key}`) || { label: key, rows: [] };
        return { key, label: c.label, rounds: prepare(c.rows, idx, key) };
      }).filter((p) => p.rounds.length));
    }
    fieldPlayers = preparedCache.get(pk).map((p) => ({ ...p, label: displayLabels.get(p.key) || p.label || p.key.replace(/^c_/, "") }));
    const box = el("div");
    mount(body, box);
    dash = sgDashboard(box, { me: meFrom(), field: fieldPlayers, idx, mode: "admin", state: dashState, viewHost, updatedAt: ds.uploadedAt?.toMillis?.() ?? null, ...dashOpts() });
    publishIfStale(ds);
  }

  // (update 231) staged loading. Stages: for each season (latest first), its PGA players, then its other tours'.
  function startStaged(ds, pk, idx) {
    const job = { prepared: new Map(), covered: new Set(), combos: new Set(), firstDone: false, done: false, onUpdate: null };
    let firstResolve; job.first = new Promise((res) => { firstResolve = res; });
    keepFew(STAGED); STAGED.set(pk, job);
    for (const k of [...ROWS.keys()]) if (!k.startsWith(`${ds.id}|`)) ROWS.delete(k); // (update 325: an older file's rows go)
    const finishFirst = () => { if (!job.firstDone) { job.firstDone = true; firstResolve(); } };
    (async () => {
      const keys = ds.clientKeys || [];
      // who played which season and tour (from the shared summary: a few numbers per round)
      const summary = await getFieldStats(ds.id).catch(() => null);
      const sp = summaryPlayers(summary);
      const yt = new Map(); // key → Set("year|tour")
      const tourN = new Map();
      for (const p of sp) { const s0 = new Set(); for (const rd of p.rounds) { const y = String(rd.year || String(rd.date || "").slice(0, 4)), t = rd.tour || ""; s0.add(`${y}|${t}`); job.combos.add(`${y}|${t}`); tourN.set(t, (tourN.get(t) || 0) + 1); } yt.set(p.key, s0); }
      const isPga = (t) => /pga/i.test(t) && !/champ/i.test(t);
      const years = [...new Set([...job.combos].map((c) => c.split("|")[0]))].sort().reverse();
      const tours = [...tourN.keys()].sort((a, b) => (isPga(b) - isPga(a)) || tourN.get(b) - tourN.get(a));
      const pgaT = tours.filter(isPga), otherT = tours.filter((t) => !isPga(t));
      const stages = [];
      const taken = new Set();
      for (const y of years) for (const ts of [pgaT, otherT]) {
        if (!ts.length) continue;
        const want = new Set(ts.map((t) => `${y}|${t}`));
        const ks = keys.filter((k) => [...(yt.get(k) || [])].some((c) => want.has(c)));
        stages.push({ combos: want, keys: ks });
        for (const k of ks) taken.add(k);
      }
      const order = [...new Set([...stages.flatMap((st) => st.keys), ...keys])];
      if (!stages.length) stages.push({ combos: new Set(job.combos), keys });
      // read a player's rows into rounds once they're here; a stage is ready once all its players are
      const loaded = new Set();
      let next = 0;
      const prepOne = (k) => { if (job.prepared.has(k)) return; const c = rowsCache.get(`${ds.id}|${k}`); if (!c) return; const rounds = prepare(c.rows, idx, k); if (rounds.length) job.prepared.set(k, { key: k, label: c.label, rounds }); };
      const advance = () => {
        let moved = false;
        while (next < stages.length && stages[next].keys.every((k) => loaded.has(k))) {
          for (const k of stages[next].keys) prepOne(k);
          for (const c of stages[next].combos) job.covered.add(c);
          next++; moved = true;
        }
        if (moved) { finishFirst(); job.onUpdate?.(); }
      };
      let pend = null;
      const onPlayer = (k, p) => { if (p) rowsCache.set(`${ds.id}|${k}`, p); loaded.add(k); if (!pend) pend = setTimeout(() => { pend = null; advance(); }, 120); };
      try {
        const { players, failed } = await loadDatasetPlayers(ds.id, { ds, order, onPlayer });
        if (failed?.length) job.partial = true; // (some players' rows didn't load: nothing is published from this)
        for (const [k, p] of players) { if (p) rowsCache.set(`${ds.id}|${k}`, p); loaded.add(k); }
      } catch (err) { console.warn(err); job.partial = true; for (const k of keys) loaded.add(k); }
      clearTimeout(pend);
      // everyone: every stage, then anyone left over
      for (let i = 0; i < keys.length; i++) { prepOne(keys[i]); if (i % 40 === 39) await new Promise((res) => setTimeout(res, 0)); }
      for (const c of job.combos) job.covered.add(c);
      next = stages.length;
      keepFew(preparedCache);
      preparedCache.set(pk, keys.map((k) => job.prepared.get(k)).filter(Boolean));
      job.done = true; finishFirst();
      job.onUpdate?.();
      if (!job.partial) publishIfStale(ds, [...job.prepared.values()].map((p) => ({ ...p, label: displayLabels.get(p.key) || p.label || p.key.replace(/^c_/, "") })));
    })().catch((err) => { console.warn(err); finishFirst(); });
    return job;
  }
  // (update 231) while it loads: say so only when what's on screen (a season, tour or player) isn't in yet
  let coverTimer = null;
  function watchCoverage(job) {
    clearInterval(coverTimer);
    const check = () => {
      if (job.done || !dash) { fullNote.textContent = ""; clearInterval(coverTimer); return; }
      const ys = dashState.year?.length ? dashState.year.map(String) : null, ts = dashState.tour?.length ? dashState.tour : null;
      const needed = [...job.combos].filter((c) => { const [y, t] = c.split("|"); return (!ys || ys.includes(y)) && (!ts || ts.includes(t)); });
      const missing = needed.some((c) => !job.covered.has(c)) || (player && !job.prepared.has(player.key) && !fieldPlayers.some((p) => p.key === player.key));
      fullNote.textContent = missing ? "Data is loading. Thank you for your patience." : "";
    };
    check();
    coverTimer = setInterval(check, 500);
  }
  // Phones and tablets: everyone from the shared field summary (small: a few numbers per round), and full rows
  // only for the player picked (fetched when they're picked). Loading every player's rows of a big file is more
  // than a phone's browser allows a page to hold: it stops the page and reloads it, over and over.
  async function refreshLite(ds, token) {
    liteDs = ds;
    const idx = detectColumns(ds.columns || []);
    const uploaded = ds.uploadedAt?.toMillis?.() ?? 0;
    // (update 538) the lie / distance detail of the tour on screen only (a file built by tour); the other tours' rounds
    // come from the rankings summary, by category
    const wantTour = dashState.tour?.[0] ?? activeTour() ?? null;
    // (update 566) and only the seasons on screen (the year filter; none picked: the newest two)
    const wantYears = yearsWanted();
    const dk = detailKeyOf(ds, wantTour);
    lastDetailKey = dk;
    // the whole field with lie / distance detail, once it's here (from Cloud Storage; see loadDetailLite)
    if (detailCache.has(dk)) {
      const list = await detailList(ds, idx, detailCache.get(dk));
      if (token !== loadToken) return;
      return drawLite(ds, idx, list, "");
    }
    status.textContent = "Loading players\u2026"; /* (update 1444) shown as it loads, not held */
    const summary = await getFieldStats(ds.id).catch(() => null);
    if (token !== loadToken) return;
    const pk = `lite|${ds.id}|${uploaded}`;
    if (!preparedCache.has(pk)) {
      const sp = summaryPlayers(summary).filter((p) => p.rounds.length);
      // (update 406) no rankings to read (not built yet, or being rebuilt right now): the player's own numbers, unranked,
      // not a field that grows by one with every player opened (1 of 1, then 2 of 2 …)
      if (!sp.length) {
        const full0 = player ? rowsCache.get(`${ds.id}|${player.key}`) : null;
        const own = full0 ? [{ key: player.key, label: displayLabels.get(player.key) || player.label, rounds: prepare(full0.rows, idx, player.key) }] : [];
        drawLite(ds, idx, own, "The rankings can\u2019t be read right now: they\u2019re not built yet, or a rebuild is writing them. Here are the player\u2019s own numbers; ranks appear once the rebuild on Upload Data shows Live (then reload).", false, { noRanks: true });
        return;
      }
      keepFew(preparedCache); preparedCache.set(pk, sp);
    }
    // (the player picked, with their full rows, in place of their summary line)
    const full = player ? rowsCache.get(`${ds.id}|${player.key}`) : null;
    fieldPlayers = preparedCache.get(pk).map((p) => {
      const label = displayLabels.get(p.key) || p.name || p.key.replace(/^c_/, "");
      return full && p.key === player.key ? { key: p.key, label, rounds: prepare(full.rows, idx, p.key) } : { ...p, label };
    });
    if (full && !fieldPlayers.some((p) => p.key === player.key)) fieldPlayers.push({ key: player.key, label: displayLabels.get(player.key) || player.label, rounds: prepare(full.rows, idx, player.key) });
    const ranked = fieldPlayers.some((p) => p.summaryOnly);
    const why = detailWhy.get(dk);
    const note = !ranked ? "The rankings for this file haven\u2019t been built yet: use Rebuild rankings on Upload Data (it runs in the cloud). Here you can still pick a player to see their own numbers."
      : why === undefined || why === null ? (detailHere() ? "Loading lie and distance detail\u2026" : "")
      : why === "paused" ? "Lie and distance ranks are paused: this month\u2019s budget was reached."
      // (update 969) which of the two, and where to look
      : why === "stale" ? "The lie and distance detail is older than this file (it was uploaded again after the last rebuild): press Rebuild rankings on Upload Data and wait for \u201cdetail saved\u201d."
      : why === "none" ? "No lie and distance detail is saved for this file. On Upload Data, the latest Rebuild rankings line says why (it should end \u201cdetail saved\u201d)."
      : why === "phone" || String(why).startsWith("phone:") ? (() => { // (update 537; 541: which reason)
        const r = String(why).slice(6);
        if (r === "notSplit") return "On a phone, lie and distance ranks need the rankings split by tour: redeploy the data-import function (update 538), then press Rebuild rankings on Upload Data. Until then this ranks by category.";
        if (r.startsWith("tooBig")) { const [, t, mb, how] = r.split("|"); return how === "crashed" /* (update 1410) */ ? `${t || "This tour"}\u2019s newest season (${mb} MB) ran this phone out of memory, so it ranks by category here; lie and distance ranks are on a computer.` : `${t || "This tour"}\u2019s newest season is ${mb} MB, more than a phone can hold, so it ranks by category here; lie and distance ranks are on a computer.`; }
        return "On a phone, a data file this big ranks by category only; lie and distance ranks are on a computer.";
      })()
      : "Couldn\u2019t load the lie and distance detail, so rankings don\u2019t break down by lie or distance.";
    drawLite(ds, idx, fieldPlayers, note, why === "paused");
    if (/^phone:tooBig\|.*\|crashed$/.test(String(why))) { /* (update 1699) Try again: the phone reads the season once more */
      const again = el("button", { type: "button", class: "link" }, "Try again"); again.addEventListener("click", () => { retryBig(); location.reload(); }); status.append(" ", again); }
    if (why === undefined && ranked && detailHere() && (dashState.tour?.[0] ?? activeTour()) !== "Practice") holdOn(); /* (update 1412) */
    // (update 569) asked for once the dashboard has drawn and picked its tour and seasons (its first word on the tour asks
    // for it; this is the fallback): no load of the last-used tour's detail before switching to this player's
    if (why === undefined) setTimeout(() => { if (fileId !== ds.id || source !== "tour") return; const tt = dashState.tour?.[0] ?? activeTour() ?? null, k = detailKeyOf(ds, tt); if (!detailCache.has(k) && detailWhy.get(k) === undefined && tt !== "Practice") applyDetail(ds, k, tt, yearsWanted()); else releaseHold(); }, 60);
  }

  // (update 569) the field with a loaded detail: its players (lie / distance), the rest of their rounds (other tours or
  // seasons) and everyone else from the summary, each with their name; the picked player's fetched rows added if missing
  async function detailList(ds, idx, det) {
    const dPlayers = det.players || det, dTour = det.tour ?? null;
    let base = dPlayers;
    if (det.partial) { // (update 538, 543) some tours or seasons only: the rest of each player's rounds from the summary
      const summary0 = await getFieldStats(ds.id).catch(() => null);
      const { withSummary } = await import("../fieldStore.js");
      const inDet = new Set(dPlayers.map((p) => p.key));
      base = withSummary(summaryPlayers(summary0), { players: dPlayers, partial: true, years: det.years, tour: dTour }, (p) => ({ ...p, summaryOnly: !inDet.has(p.key) && p.summaryOnly }));
    }
    const list = base.filter((p) => p.rounds.length).map((p) => ({ ...p, label: displayLabels.get(p.key) || p.name || p.key.replace(/^c_/, "") }));
    const full = player ? rowsCache.get(`${ds.id}|${player.key}`) : null;
    if (full && !list.some((p) => p.key === player.key)) list.push({ key: player.key, label: displayLabels.get(player.key) || player.label, rounds: prepare(full.rows, idx, player.key) });
    return list;
  }
  // (update 569) the detail put into the dashboard already on screen (no blank page, no redraw from scratch): it came in,
  // or the tour or seasons changed. Loaded first if it isn't here yet.
  /* (update 1412) a phone: the page held out of sight (built, so its charts measure right) with "Loading Data…" in its place
     until the lie / distance detail is in or its reason known, so it never shows half-filled; at app start the Loading Data
     screen stays up over it (router.js waits on .boot-wait) */
  /* (update 1441) a phone only (a touch screen), as 1412 meant: a computer with a big file (isLiteDevice) was held too, so the page sat
     blank for as long as the detail took; there it draws by category and the detail is put in place when it comes */
  /* (update 1444) no longer held: the page shows as it loads (ranked by category first, the lie / distance detail put in place
     when it comes) with a line saying the detail is on its way. Held out of sight, a phone sat on Loading Data far too long */
  const DETAIL_LINE = "Loading lie and distance detail\u2026";
  const holdOn = () => { if (!status.textContent || status.textContent === "Loading players\u2026") status.textContent = DETAIL_LINE; };
  const holdOff = () => { if (status.textContent === DETAIL_LINE) status.textContent = ""; };
  /* (update 1435) the page shows again unless the detail on screen is still on its way (it was left hidden, so blank, whenever
     the load it waited for was never asked for, was skipped, or failed) */
  const releaseHold = () => { const k = lastDetailKey; if (!(k && source === "tour" && detailHere() && detailWhy.get(k) === null)) holdOff(); };
  async function applyDetail(ds, dk, tour, years) {
    try { return await applyDetail0(ds, dk, tour, years); }
    finally { releaseHold(); }
  }
  async function applyDetail0(ds, dk, tour, years) {
    if (!detailHere()) return; // (update 951: a phone, on a page that doesn't use it)
    if (tour === "Practice") return; /* (update 1435) entered rounds only: not in the file (it fetched another tour's whole detail again, the page hidden till then), and no ranks there */
    lastDetailKey = dk;
    if (!detailCache.has(dk)) {
      if (detailWhy.get(dk) === null) { holdOn(); return; } // (already loading: that call puts it in) (update 1412: held till then)
      if (detailWhy.get(dk) !== undefined) return;
      holdOn(); /* (update 1412) any load of the detail (first draw, another tour or season): the page waits, never half-filled */
      await loadDetailLite(ds, dk, tour, years, true);
      if (!detailCache.has(dk)) { if (lastDetailKey === dk && fileId === ds.id && source === "tour" && detailWhy.get(dk)) refresh(); return; } // (none to use: the page redrawn once, with the reason)
    }
    if (lastDetailKey !== dk || !dash || source !== "tour" || fileId !== ds.id) return;
    const idx = detectColumns(ds.columns || []);
    /* (update 1184) the same detail already in this dashboard (asked for again under another tour or season key, but the
       same files): no second merge and redraw (each one held another copy of the field for a moment on a phone) */
    const det0 = detailCache.get(dk), pk0 = player?.key || "";
    if (applied && applied.players === (det0.players || det0) && applied.dash === dash && applied.pk === pk0 && applied.file === ds.id && applied.list === fieldPlayers) return;
    const list = await detailList(ds, idx, det0);
    if (lastDetailKey !== dk || !dash || fileId !== ds.id) return;
    fieldPlayers = list; status.textContent = "";
    const me = meFrom();
    dash.update({ field: fieldPlayers, me: me && !me.summaryOnly ? me : null });
    applied = { players: det0.players || det0, dash, pk: pk0, file: ds.id, list: fieldPlayers };
    import("../perf.js").then((m) => m.bootLog(`stats: detail put in place${performance?.memory ? ` \u00b7 ${Math.round(performance.memory.usedJSHeapSize / 1048576)} MB` : ""}`)).catch(() => {});
  }
  // (update 568) the key for the detail on screen: the file, its upload, the tour and the seasons (one place makes it)
  function yearsWanted() { if (!dashState.year?.length) return null; const ys = new Set(dashState.year.map(String)), top = [...ys].sort().at(-1); if (/^\d{4}$/.test(top)) ys.add(String(Number(top) - 1)); return [...ys].sort(); } // (update 767: and the season before the latest picked, for Focus's year-on-year by distance)
  function detailKeyOf(ds, tour) { const ys = yearsWanted(); return `detail|${ds.id}|${ds.uploadedAt?.toMillis?.() ?? 0}|${tour ?? ""}|${ys ? ys.join(",") : "newest2"}`; }
  // Phones: the field's lie / distance detail, once per upload (kept on the device after the first time).
  const detailCache = DETAIL, detailWhy = DETAIL_WHY;
  async function loadDetailLite(ds, dk, tour = null, wantYears = null, quiet = false) {
    detailWhy.set(dk, null); // (asked for: not asked again while it loads)
    let res; try { res = await getFieldDetail(ds.id, ds.uploadedAt?.toMillis?.() ?? 0, { ...(tour != null ? { tour } : {}), ...(wantYears ? { years: wantYears } : { newest: 2 }) }); }
    catch (err) { console.error(err); res = { players: null, why: "error" }; } /* (update 1435) a failed load no longer leaves it "loading" for good (the page hidden) */
    const { players, why, tour: got, reason, partial, years } = res;
    detailWhy.set(dk, why === "phone" && reason ? `phone:${reason}` : why); // (update 541: why a phone has none)
    if (players?.length) { keepFew(detailCache, 1); detailCache.set(dk, { players, tour: got ?? null, partial: !!partial || got != null, years: years || [] }); for (const k of [...preparedCache.keys()]) if (k.startsWith("lite|")) preparedCache.delete(k); }
    // (update 566) in the start-up log: the detail in, and the page redrawn with it (with the memory used, where the browser says)
    const mem = () => (performance?.memory ? ` \u00b7 ${Math.round(performance.memory.usedJSHeapSize / 1048576)} MB` : "");
    import("../perf.js").then((m) => m.bootLog(`stats: detail in (${players?.length || 0} players${players?.length ? "" : `; why: ${why || "unknown"}${reason ? ` (${reason})` : ""}`}), redrawing${mem()}`)).catch(() => {});
    if (quiet) return;
    // (update 569) put in place on the dashboard on screen; only with nothing usable (a reason to show) is the page redrawn
    if (source === "tour" && fileId === ds.id) { if (players?.length && dash) await applyDetail(ds, dk, tour, wantYears); else await Promise.resolve(refresh()).catch(() => {}); }
  }

  /* (update 1586) no one picked: the same note and button as everyone's portal */
  const pickEmpty = () => { const b = el("button", { type: "button", class: "btn" }, "Pick a player"); b.addEventListener("click", () => import("../palette.js").then((m) => m.openPalette("", { pick: true })));
    return el("div", { class: "empty center pick-empty" }, [el("p", {}, "Pick a player in the top bar to see their stats."), b]); };
  function drawLite(ds, idx, players, note, paused = false, opt = {}) {
    holdOff();
    fieldPlayers = players;
    const notes = [pendingNote, note]; pendingNote = "";
    status.textContent = notes.filter(Boolean).join(" ");
    if (paused) {
      // (the budget function switched downloads off; (update 1348) the admin can switch them on for one reload)
      const btn = el("button", { type: "button", class: "link" }, "Unpause for one reload");
      btn.addEventListener("click", async () => { btn.disabled = true; try { await unpauseOnce(); } catch (err) { console.error(err); btn.disabled = false; } });
      status.append(" ", btn);
    }
    const me = meFrom();
    if (!fieldPlayers.length) {
      mount(body, player ? el("p", { class: "empty center ta-loading" }, `Loading ${player.label}\u2026`) : pickEmpty());
      showPills();
      if (player) pickerRef?.select?.(player.key);
      return;
    }
    if (!board && !player && viewNow() === "full") { dash?.destroy?.(); dash = null; mount(body, pickEmpty()); showPills(); return; } /* (update 1586) Player Stats with no one picked: the note (it was blank) */
    const box = el("div");
    mount(body, box);
    dash = sgDashboard(box, { me: me && !me.summaryOnly ? me : null, field: fieldPlayers, idx, mode: "admin", state: dashState, viewHost, updatedAt: ds.uploadedAt?.toMillis?.() ?? null, ...dashOpts(), ...(opt.noRanks ? { rankings: false } : {}),
      // (update 538) another tour picked: its lie / distance detail loaded (once)
      onTour: (t) => { const tt0 = t ?? dashState.tour?.[0] ?? activeTour() ?? null, tt = tt0 === "__all" ? null : tt0, /* (update 679: All) */ k = detailKeyOf(ds, tt); if (lastDetailKey !== k) applyDetail(ds, k, tt, yearsWanted()); } }); // (update 568: one key; 569: put in place, not a redraw)
    // (never published from here: this field is the summary itself)
    if (player && (!me || me.summaryOnly)) pickerRef?.select?.(player.key); // fetch the picked player's full rows
  }

  // Rounds from Data Entry, every player, in the same dashboard.
  // Your own rounds table (with Delete), kept live while Entered Rounds is showing.
  const roundsTableBox = el("div");
  let stopMine = () => {};
  let firstMine = true;
  // The rounds table follows the player picked above: their entered rounds only (yours when you pick
  // yourself). In admin mode, Delete appears only on rounds you entered.
  function watchMine() {
    stopMine(); stopMine = () => {};
    firstMine = true;
    if (!player) { mount(roundsTableBox, el("p", { class: "muted center small" }, "Pick a player to see their entered rounds.")); return; }
    const uid = getState().user.uid;
    const mineKey = myEntryKey(getState());
    stopMine = watchPlayerRounds(player.key, (rounds) => {
      mount(roundsTableBox, null && myRoundsTable(rounds, { flash, canDelete: (r) => r.ownerUid === uid,
        title: player.key === mineKey ? "Your rounds" : `${player.label}'s rounds` }) || el("p", { class: "muted center small" }, `${player.label} has no entered rounds yet.`));
      if (!firstMine && source === "entered") refreshEntered(); // per round was added or deleted: redo the stats
      firstMine = false;
    });
  }

  async function refreshEntered() {
    const token = ++loadToken;
    status.textContent = "Loading entered rounds\u2026";
    const rounds = await getAllRounds().catch(() => []);
    enteredUpdated = Math.max(0, ...rounds.map((r) => r.updatedAt?.toMillis?.() ?? 0)) || null; // for "last updated"
    if (token !== loadToken) return;
    status.textContent = "";
    fieldPlayers = enteredPlayers(rounds, (r) => displayLabels.get(r.playerKey) || r.playerLabel, { withQuick: true });
    drawEntered();
  }

  // Entered Rounds shows strokes gained only for the player picked above: nothing until one is picked,
  // and a plain message when that player hasn't entered any rounds (never anyone else's numbers).
  function drawEntered() {
    dash?.destroy(); dash = null; sourceHome.hidden = true;
    const me = meFrom();
    if (!player) { emptyDash("Pick a player in the top bar to see their entered rounds."); return; }
    if (!me) { emptyDash(`${player.label} hasn't entered any rounds yet${player.key === myEntryKey(getState()) ? " \u2014 record one in Enter New Round." : "."}`); return; }
    const box = el("div");
    mount(body, box);
    const tourPool = loadTourPool({ isAdmin: true }); /* (update 1434) ranked among the tour's players, as the tour's shot map */
    dash = sgDashboard(box, { me, field: fieldPlayers, idx: ENTERED_IDX, entered: true, mode: "admin", state: enteredState, note: ENTERED_NOTE, viewHost, updatedAt: enteredUpdated, tourPool, ...dashOpts() });
    whenPool(tourPool, dash, box);
  }

  // Nothing to show yet: the same Filters panel (with Tour Events | Entered Rounds | Practice in it) and why (update 145)
  const emptyState = {};
  function emptyDash(note, { practice = false } = {}) {
    dash?.destroy(); dash = null;
    const box = el("div");
    mount(body, box);
    dash = sgDashboard(box, { me: null, field: [], idx: ENTERED_IDX, entered: true, mode: "admin", rankings: false, practice, state: emptyState, emptyNote: note, viewHost,
      ...dashOpts(!player) });
  }

  // Practice (update 139): the picked player's practice sessions, games and Course Prep rounds.
  const practiceState = {};
  async function refreshPractice() {
    dash?.destroy(); dash = null; sourceHome.hidden = true;
    if (!player) { emptyDash("Pick a player in the top bar to see their practice.", { practice: true }); return; }
    const token = ++loadToken;
    status.textContent = "Loading practice\u2026";
    const { loadPracticeFor } = await import("../practice/toStats.js");
    const st = getState();
    // (you: your own practice, kept under your account; a player: theirs, under their player key)
    const key = player.key === myEntryKey(st) ? st.user.uid : player.key;
    let rounds = [];
    try { rounds = await loadPracticeFor(key); } catch (err) { console.error(err); }
    if (token !== loadToken) return;
    status.textContent = "";
    if (!rounds.length) { emptyDash(`${player.label} hasn't logged any practice yet.`, { practice: true }); return; }
    const me = { key: player.key, label: player.label, rounds };
    const box = el("div");
    mount(body, box);
    dash = sgDashboard(box, { me, field: [me], idx: ENTERED_IDX, entered: true, practice: true, mode: "admin", rankings: false, state: practiceState, note: "Practice: sessions, games and Course Prep rounds, measured against the Tour baselines by distance (and lie, where it's known).", viewHost, ...dashOpts() });
  }

  // Keep the players' rankings (the published per-round summary) in step with this file.
  async function publishIfStale(ds, players = null) {
    if (loadNote) return; // (not while some players' rows are missing: the shared summary would leave them out)
    try {
      const uploaded = ds.uploadedAt?.toMillis?.() ?? 0;
      const src = await fieldStatsSource(ds.id);
      // (update 243) the players given (the staged loading's, for this file), else the ones on screen
      const asPublished = () => (players || fieldPlayers).map((p) => ({ key: p.key, name: p.label, rounds: p.rounds }));
      if (src === null || src < uploaded) await publishFieldStats(ds.id, buildFieldSummary(asPublished()), Date.now());
      // the per-round lie / distance detail for phones and players' portals (Cloud Storage)
      const dsrc = await detailSource(ds.id);
      if (dsrc === null || dsrc < uploaded) {
        const res = await publishFieldDetail(ds.id, asPublished(), Date.now());
        if (res?.skipped === "paused") console.info("Detail not published: downloads are paused (budget reached).");
      }
    } catch (err) { console.error("Couldn't publish rankings for players", err); }
  }

  function renderGeneric(ds) {
    const numeric = (ds.columns || []).map((c, i) => ({ ...c, i })).filter((c) => c.type === "number");
    const statSel = el("select", {}, numeric.length ? numeric.map((c) => el("option", { value: String(c.i) }, c.name)) : el("option", { value: "" }, "No number columns"));
    const tableBox = el("div");
    const drawTable = () => {
      const col = statSel.value === "" ? -1 : Number(statSel.value);
      const rows = (ds.clientKeys || []).map((key) => {
        const { label, rows: r } = rowsCache.get(`${ds.id}|${key}`) || { label: key, rows: [] };
        const vals = col < 0 ? [] : r.map((x) => x[col]).filter((v) => v !== null && v !== "" && !isNaN(Number(v))).map(Number);
        return { key, label: displayLabels.get(key) || label, value: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null, n: r.length };
      }).sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
      mount(tableBox, el("div", { class: "table-scroll rank-scroll" }, el("table", { class: "plain rankings" }, [
        el("thead", {}, el("tr", {}, [el("th", { class: "num" }, "Rank"), el("th", {}, "Player"), el("th", { class: "num" }, `Average ${statSel.selectedOptions[0]?.textContent || ""}`), el("th", { class: "num" }, "Rows")])),
        el("tbody", {}, rows.map((r, i) => el("tr", { class: r.key === player?.key ? "me" : null }, [
          el("td", { class: "num" }, r.value === null ? "\u2014" : String(tieRank(rows.map((q) => q.value), r.value, { shown: (v) => nf1.format(v) }))), el("td", {}, r.label), /* (update 1398: ties as shown) */
          el("td", { class: "num" }, r.value === null ? "\u2014" : nf1.format(r.value)), el("td", { class: "num" }, num(r.n)),
        ]))),
      ])));
    };
    statSel.addEventListener("change", drawTable);
    mount(body, [
      el("p", { class: "muted center" }, "This file isn't strokes-gained data (it needs a category column with Off-the-Tee / Approach / Around-the-Green / Putting and strokes gained, either per shot or per attempt with attempts), so here's a simple comparison instead."),
      el("section", { class: "panel sg-box full" }, [el("h3", {}, "Compare players"), el("label", { class: "inline-select" }, ["Stat", statSel]), tableBox]),
    ]);
    drawTable();
  }

  const drawPortalLink = () => mount(portalLink, null && player && !player.key.startsWith("a_")
    ? el("a", { href: `#/view-as/${encodeURIComponent(player.key)}?label=${encodeURIComponent(player.label)}` }, `See ${player.label}'s portal`)
    : null);

  const stopFiles = watchAdminDatasets((list) => {
    datasets = list; // newest first
    const sg = list.find((d) => isShotData(detectColumns(d.columns || [])));
    if (sg) setBigData(sg.rowCount); // (update 403: a big file works as on a phone)
    fileId = (sg || list[0])?.id || "";
    if (source === "tour") refresh();
  });

  const { labels, ids } = await adminAllClients();
  // "Me" first: your own entered rounds (Data Entry), alongside every player.
  const meKey = myEntryKey(getState());
  displayLabels = new Map([[meKey, myName()], ...labels]); // you, by your Profile name, at the top
  fieldPlayers = fieldPlayers.map((p) => ({ ...p, label: labels.get(p.key) || p.label }));
  const picker = pickerRef = playerPicker(displayLabels, (p) => { // (update 816: opens on the current player: see the end)
    player = p;
    watchEntered(p?.key || null); // (update 223)
    if (source === "entered") watchMine();
    drawPortalLink();
    if (source === "entered") drawEntered();
    else if (source === "practice") refreshPractice();
    else if (dash || datasets.length) {
      // A player who isn't in the file on screen: open the newest file that has them, or say why there's nothing
      // (rather than leaving the leaderboard up as if the click did nothing).
      status.textContent = "";
      if (p && (!meBase() || meBase().summaryOnly) && !(enteredOf.get(p.key) || []).length) {
        const other = meFrom() ? null : datasets.find((d) => d.id !== fileId && isShotData(detectColumns(d.columns || [])) && (d.clientKeys || []).includes(p.key));
        if (other) { fileId = other.id; pendingNote = `${p.label} is in ${other.name || "another file"}, so that file is showing.`; refresh(); return; }
        const cur = datasets.find((d) => d.id === fileId);
        const inFile = (cur?.clientKeys || []).includes(p.key);
        if (inFile) {
          // in the file but not on screen: their rows didn't load (or can't be read). Fetch them again now.
          status.textContent = `Loading ${p.label}\u2026`;
          reloadPlayerRows(cur.id, p.key).then((rows) => {
            if (player?.key !== p.key) return;
            const rounds = prepare(rows, detectColumns(cur.columns || []), p.key);
            if (!rounds.length) {
              status.textContent = rows.length ? `${p.label} has ${rows.length.toLocaleString()} rows in ${cur.name || "this file"}, but none could be read as rounds (each needs a date, a tournament, a stat and a value).`
                : `${p.label} is listed in ${cur.name || "this file"}, but no rows were stored for them. Re-upload the file to fix it.`;
              if (dash) dash.update({ me: null });
              return;
            }
            rowsCache.set(`${cur.id}|${p.key}`, { label: p.label, rows });
            const one = { key: p.key, label: displayLabels.get(p.key) || p.label, rounds };
            fieldPlayers = [...fieldPlayers.filter((q) => q.key !== p.key), one];
            for (const [k, list] of preparedCache) if (list.length) preparedCache.set(k, [...list.filter((q) => q.key !== p.key), one]);
            status.textContent = "";
            if (dash) dash.update({ field: fieldPlayers, me: one }); else refresh();
          }).catch((err) => {
            if (player?.key !== p.key) return;
            status.textContent = `Couldn\u2019t load ${p.label}\u2019s rows: ${loadErrorText(err)}. Try again in a moment.`;
            if (dash) dash.update({ me: null });
          });
          return;
        }
        status.textContent = `${p.label} has no tour data in ${cur?.name || "the uploaded file"} and no entered rounds yet. Upload a file with their rows, or enter a round for them.`;
        if (dash) dash.update({ me: null });
        return;
      }
      if (dash) dash.update({ me: meFrom() });
      else refresh(); // simple comparison: redraw with the highlight (rows are cached)
    }
  }, ids, meKey, { follow: !board }); /* (update 1595) not on Rankings: picking there opens Player Stats, so following the top bar's player took you off Rankings (it lights them instead) */ // (update 816: the current player) (update 818: not on the Leaderboards: they stay a leaderboard, the player lit)
  mount(pickerBox, picker.node);
  if (dash) dash.update({ field: fieldPlayers, me: meFrom() });
  // Player Stats starts blank: just the search (or on the player tapped on the Leaderboards)
  const wanted = new URLSearchParams(location.hash.split("?")[1] || "").get("player");
  if (!board && wanted) picker.select(wanted);

  return () => { loadToken++; clearInterval(coverTimer); dash?.destroy(); stopFiles(); stopMine(); stopEnt(); undoTop(); };
}
