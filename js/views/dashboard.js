import { el, mount, relocateSectionNav } from "../ui.js";
import { getState } from "../auth.js";
import { watchClientDatasets, getDatasetRows, getFieldStats } from "../store.js";
import { detectColumns, isShotData, prepare, summaryPlayers } from "../sg.js";
import { sgDashboard } from "../sgDashboard.js";
import { plainName, teamLabels } from "../names.js";
import { effectiveTeam } from "../preview.js";
import { loadTourPool, whenPool } from "../tourPool.js";
import { render as renderDataset } from "./dataset.js";
import { teamPlayerSearch } from "../teamPlayerSelect.js";
import { watchPlayerRounds, watchMyRounds } from "../rounds.js";
import { myRoundsTable } from "../myRoundsTable.js";
import { myEntryKey } from "./dataEntry.js";
import { enteredPlayers, ENTERED_IDX } from "../roundCalc.js";
import { hashViewOf } from "../pageUrls.js";
// (update 223) no Tour Events / Entered Rounds pills: a player's entered rounds are part of their stats, each on its own
// tour (Practice, or the tour picked when the round was set up), next to the tour data uploaded for them.

let lastSource = "tour"; // Tour | Entered Rounds | Practice, remembered while the app is open

// My Stats (Player Stats for a coach): opens the player's stats straight away, with Tour | Entered Rounds pills on top. A strokes-gained file gets the same dashboard as the
// admin's Analyze page (filters, cards, category charts, trends, rankings); any other file gets the
// plain chart and table. Players have one data file; if there are ever more, tabs let them switch.
export async function render(main, { previewClient, flash }) {
  const state = getState();
  const clientKey = previewClient ? previewClient.key : state.profile?.clientKey;
  if (!clientKey) return; // signed out or profile gone mid-navigation
  const teamRole = previewClient?.role || null; // set when a coach, caddy, ... is viewing a player

  const tabs = el("nav", { class: "subnav small", "aria-label": "Data files" });
  const box = el("div", { class: "embedded-dataset" }, el("p", { class: "empty center ta-loading" }, "Loading\u2026")); /* (update 1444) no longer held on the Loading Data screen: the page shows as it loads */
  const roundsTableBox = el("div");
  /* (update 1499) the rounds table is Player Stats' only: not under What's in the Bag or Practice & Goals */
  let picker = null;
  const syncTable = (v = hashViewOf()) => { roundsTableBox.hidden = v === "bag" || v === "practice"; if (picker) picker.hidden = v === "bag" || v === "practice"; }; /* (update 1502: and no player search there) */
  const onView = (e) => { if (!roundsTableBox.isConnected && e) { removeEventListener("ta-stats-view", onView); removeEventListener("hashchange", onHash); return; } syncTable(e?.detail?.view); };
  const onHash = () => { if (!roundsTableBox.isConnected) { removeEventListener("ta-stats-view", onView); removeEventListener("hashchange", onHash); return; } syncTable(); };
  addEventListener("ta-stats-view", onView); addEventListener("hashchange", onHash); syncTable();
  const tourBox = el("div", {}, [tabs, box, roundsTableBox]);
  const enteredBox = el("div", { class: "embedded-dataset entered-box" });
  const practiceBox = el("div", { class: "embedded-dataset practice-box" }); // (update 139: Practice)
  const enteredDashBox = el("div");
  mount(enteredBox, [enteredDashBox]);
  // Your own view (a player, or a coach on "Me"): the table of your rounds, with Delete.
  const ownView = !previewClient || previewClient.self;
  const uid = state.user.uid;
  // In the admin's preview of a player, their rounds show with Delete (acting as that player).
  const adminPreviewOfPlayer = state.isAdmin && previewClient && !previewClient.role && !previewClient.self;
  /* (update 1585) no rounds table under the stats (the admin's own page has none either: the rounds are in Results and Enter New Round) */
  const unsubTable = false && ownView
    ? watchPlayerRounds(myEntryKey(state), (rounds) => mount(roundsTableBox, myRoundsTable(rounds, { flash, canDelete: (r) => r.ownerUid === uid })))
    : false && adminPreviewOfPlayer
      ? watchPlayerRounds(clientKey, (rounds) => mount(roundsTableBox, myRoundsTable(rounds, { flash, title: `${previewClient.label}'s rounds` })))
      : () => {};

  // Tour (uploaded stats) | Entered Rounds (from Data Entry). "Me" (a coach's own) has only entered rounds.
  lastSource = "tour"; // (update 223: always; entered rounds are in it)
  let tourDashNow = null;
  const sourcePills = el("nav", { class: "subnav source-pills", "aria-label": "Data" });
  const viewHost = el("div", { class: "view-host" }); // (kept empty: Basic / Advanced was here)
  const drawSource = () => {
    tourBox.hidden = lastSource !== "tour";
    enteredBox.hidden = lastSource !== "entered";
    practiceBox.hidden = lastSource !== "practice";
    if (lastSource === "practice") loadPractice();
    mount(sourcePills, null); // (update 223: no Tour Events / Entered Rounds pills)
  };
  // lent to the stats' one row of pills; hidden while loading (so the pills don't flash outside the Filters
  // panel), shown when there's nothing to draw
  const sourceHome = el("div", { class: "pill-row source-home", hidden: true }, sourcePills);
  const showPills = () => { if (sourcePills.parentNode === sourceHome || !sourcePills.parentNode) { sourceHome.appendChild(sourcePills); sourceHome.hidden = false; } };
  // a coach with more than one player: the player search (update 158; one player: no search, it's just theirs)
  picker = null; void teamPlayerSearch; syncTable(); /* (update 1581: the player is picked in the top bar's chip) */
  const secHome = el("div", { class: "sec-home" });
  mount(main, [picker, picker ? secHome : null, sourceHome, tourBox, enteredBox, practiceBox]);
  const undoTop = picker ? relocateSectionNav(main, secHome) : () => {};
  // Nothing to show yet: the same Filters panel (with the data pills in it) and why (update 145)
  function emptyDash(box, note, { practice = false, who = false } = {}) {
    const inner = el("div");
    mount(box, inner);
    /* (update 1501) who: the bag and Practice & Goals still open (theirs, or yours) with no rounds or data yet */
    const tl = previewClient?.role ? teamLabels(effectiveTeam(getState()).teamAccess) : new Map();
    const whoTab = who ? { key: clientKey, label: tl.get(clientKey) ?? plainName(previewClient?.label || state.profile?.name || "You"), own: ownView } : null;
    return sgDashboard(inner, { me: null, field: [], idx: ENTERED_IDX, entered: true, mode: "player", teamRole, state: {}, rankings: false, practice, emptyNote: note, viewHost, lead: sourcePills, leadHome: sourceHome, whoTab, previewClient });
  }
  // Practice (update 139): the player's practice sessions, games and Course Prep rounds, on the same dashboard
  let practiceDash = null, practiceLoading = null;
  const practiceState = {};
  function loadPractice() {
    if (practiceLoading) return;
    mount(practiceBox, el("p", { class: "empty center ta-loading" }, "Loading practice\u2026"));
    practiceLoading = (async () => {
      const { practiceOwner } = await import("../practice/store.js");
      const { loadPracticeFor } = await import("../practice/toStats.js");
      const key = ownView ? practiceOwner(state) : clientKey;
      let rounds = [];
      try { rounds = await loadPracticeFor(key); } catch (err) { console.error(err); }
      const tl = previewClient?.role ? teamLabels(effectiveTeam(getState()).teamAccess) : new Map();
      const label = tl.get(clientKey) ?? plainName(previewClient?.label || state.profile?.name || "You");
      if (!rounds.length) { practiceDash = emptyDash(practiceBox, "No practice yet. Sessions, games and Course Prep rounds from Practice show up here.", { practice: true }); if (lastSource === "practice") practiceDash.update({}); return; }
      const me = { key: clientKey, label, rounds };
      const inner = el("div");
      mount(practiceBox, inner);
      practiceDash = sgDashboard(inner, { me, field: [me], idx: ENTERED_IDX, entered: true, practice: true, mode: "player", teamRole, state: practiceState, rankings: false, viewHost, lead: sourcePills, leadHome: sourceHome,
        note: "Practice: every session, game and Course Prep round, measured against the Tour baselines by distance (and lie, where it's known)." });
    })();
  }
  drawSource();

  let current = null;       // id of the file on screen
  let shownVersion = null, showGen = 0; /* (update 1428) showGen: only the latest draw goes on */  // id + upload time, so a re-upload refreshes the view
  let stopDataset = () => {};
  const dashState = {};

  const show = async (d) => {
    const version = `${d.id}|${d.uploadedAt?.toMillis?.() ?? ""}`;
    if (version === shownVersion) return;
    shownVersion = version; const tok = ++showGen, stale = () => shownVersion !== version || tok !== showGen;
    stopDataset(); stopDataset = () => {};
    const idx = detectColumns(d.columns || []);
    if (isShotData(idx)) {
      mount(box, el("p", { class: "empty center ta-loading" }, "Loading\u2026")); /* (update 1444) not held: drawn from the summary first */
      const [rows, summary] = await Promise.all([getDatasetRows(clientKey, d.id, d.chunkCount), getFieldStats(d.id).catch(() => null)]);
      if (stale()) return;
      // Names without "(ID)": a coach keeps the ID only for their own players who share a name.
      const tl = previewClient?.role ? teamLabels(effectiveTeam(getState()).teamAccess) : new Map();
      const shown = (key, name) => tl.get(key) ?? plainName(name || key.replace(/^c_/, ""));
      const field = summaryPlayers(summary).map((p) => ({ ...p, label: shown(p.key, p.name) }));
      const label = field.find((p) => p.key === clientKey)?.label || shown(clientKey, d.playerName || previewClient?.label || d.clientLabel);
      const me = { key: clientKey, label, rounds: [...prepare(rows, idx, clientKey), ...enteredRs].sort((a, b) => String(a.date).localeCompare(String(b.date))) }; // (update 223: and the entered rounds)
      // The admin looking through a player's portal can read everyone's full data: load it, so the charts by
      // lie, distance and club get their comparison dashes and Rank filter too (players only have the summary).
      const st0 = getState();
      const adminFull = st0.isAdmin && previewClient && !previewClient.self && field.length;
      // Everyone else (players, team members, and the admin on a phone): the field's per-round lie / distance
      // detail from Cloud Storage, so ranks break down by lie and distance too. Kept on the device per upload.
      /* (update 1444) the page draws straight away from the summary and the detail is put in place when it comes (as
         Leaderboards does): waiting for it first (update 1428) held My Stats on Loading Data for far too long on a phone */
      const inner = el("div");
      mount(box, inner);
      const dash = sgDashboard(inner, { me, field: field.length ? field : [{ ...me, summaryOnly: true }], idx, mode: "player", teamRole, state: dashState, updatedAt: d.uploadedAt?.toMillis?.() ?? null, viewHost, lead: sourcePills, leadHome: sourceHome });
      stopDataset = () => dash.destroy();
      tourDashNow = dash;
      if (field.length && !(adminFull && !(await import("../fieldCache.js")).isLiteDevice())) {
        (async () => {
          try { const { getFieldDetail, withSummary } = await import("../fieldStore.js");
            const res = await getFieldDetail(d.id, d.uploadedAt?.toMillis?.() ?? 0);
            if (stale() || tourDashNow !== dash || !res?.players) return;
            const players = withSummary(field, res); // (update 543: a phone's partial detail filled out from the summary)
            const full = players.map((p) => (p.key === clientKey ? { key: p.key, label, rounds: me.rounds } : { key: p.key, label: shown(p.key, p.name), rounds: p.rounds })).filter((p) => p.rounds.length);
            if (!full.some((p) => p.key === clientKey)) full.push(me);
            if (full.length >= 2) dash.update({ field: full }); }
          catch (e) { console.warn("field detail", e); }
        })();
      }
      if (adminFull) {
        const myVersion = version;
        (async () => {
          const { loadDatasetPlayers, isLiteDevice } = await import("../fieldCache.js");
          if (isLiteDevice()) return; // (phones and tablets: the summary is enough; every player's rows is too much for them)
          const { players } = await loadDatasetPlayers(d.id).catch(() => ({ players: new Map() }));
          const full = field.map((p) => {
            if (p.key === clientKey) return { key: p.key, label: p.label, rounds: me.rounds };
            const got = players.get(p.key);
            return got ? { key: p.key, label: p.label, rounds: prepare(got.rows, idx, p.key) } : null; // that player's file isn't there: leave them out
          }).filter((p) => p && p.rounds.length);
          if (shownVersion !== myVersion || full.length < 2) return;
          dash.update({ field: full });
        })();
      }
      return;
    }
    const cleanup = await renderDataset(box, { params: { id: d.id }, previewClient, flash, embedded: true, hideTitle: true });
    if (typeof cleanup === "function") stopDataset = cleanup;
  };

  /* (update 1434) the tour's players, so entered rounds' shot map ranks them as the tour's does */
  let tourPool = null;
  const pool = () => (tourPool ||= loadTourPool({ isAdmin: !!getState().isAdmin, keys: [clientKey, ...Object.keys(effectiveTeam(getState()).teamAccess || {}).sort()] }));
  const withPool = (dash) => whenPool(pool(), dash, box);

  // (update 223) the entered rounds (kept here, so the tour data's dashboard includes them)
  let enteredRs = [], lastDatasets = null;
  const showEnteredOnly = () => {
    stopDataset(); stopDataset = () => {};
    const tl = previewClient?.role ? teamLabels(effectiveTeam(getState()).teamAccess) : new Map();
    const label = tl.get(clientKey) ?? plainName(previewClient?.label || state.profile?.name || "You");
    const me = { key: clientKey, label, rounds: enteredRs };
    const inner = el("div");
    mount(box, inner);
    const dash = withPool(sgDashboard(inner, { me, field: [me], idx: ENTERED_IDX, entered: true, mode: "player", teamRole, state: dashState, rankings: false, viewHost, lead: sourcePills, leadHome: sourceHome, tourPool: pool() }));
    tourDashNow = dash; stopDataset = () => dash.destroy();
  };
  const unsub = watchClientDatasets(clientKey, (datasets) => {
    lastDatasets = datasets;
    if (!datasets.length) {
      current = null; shownVersion = null; stopDataset(); stopDataset = () => {};
      mount(tabs, null); tabs.hidden = true;
      if (enteredRs.length) { showEnteredOnly(); return; }
      /* (update 1424) someone with only their own entered rounds (a junior or college player): it fills in from their rounds */
      const ownOnly = !teamRole && /^t_/.test(String(clientKey || ""));
      const d0 = tourDashNow = emptyDash(box, teamRole ? "No data has been added for this player yet." : ownOnly ? "Your stats fill in once you enter a round (Play \u203a Enter New Round): strokes gained, scoring and every stat from your own game." : "No data has been added to your account yet. It will appear here as soon as it's uploaded.", { who: true });
      stopDataset = () => d0.destroy();
      if (lastSource === "tour") tourDashNow.update({});
      return;
    }
    datasets.sort((a, b) => (b.uploadedAt?.toMillis?.() ?? 0) - (a.uploadedAt?.toMillis?.() ?? 0));
    if (!current || !datasets.some((d) => d.id === current)) current = datasets[0].id;
    tabs.hidden = datasets.length < 2;
    const drawTabs = () => mount(tabs, datasets.length < 2 ? null : datasets.map((d) => {
      const a = el("a", { href: "#", "aria-current": d.id === current ? "page" : null }, d.name);
      a.addEventListener("click", (e) => { e.preventDefault(); current = d.id; drawTabs(); show(d); });
      return a;
    }));
    drawTabs();
    show(datasets.find((d) => d.id === current));
  });

  // Entered rounds: this player's own rounds from Data Entry. Nobody else's are shown here, so no rankings.
  let enteredDash = null;
  const enteredState = {};
  const unsubEntered = watchPlayerRounds(clientKey, (rounds) => {
    const players = enteredPlayers(rounds, () => "", { withQuick: true });
    // (update 223) into the stats: redraw them with these rounds in
    const was = enteredRs.length;
    enteredRs = players[0]?.rounds || [];
    if (lastDatasets) {
      if (!lastDatasets.length) { if (enteredRs.length) showEnteredOnly(); }
      else if (was || enteredRs.length) { const d = lastDatasets.find((x) => x.id === current); if (d) { shownVersion = null; show(d); } }
    }
    const tl = previewClient?.role ? teamLabels(effectiveTeam(getState()).teamAccess) : new Map();
    const label = tl.get(clientKey) ?? plainName(previewClient?.label || state.profile?.name || "You");
    enteredDash?.destroy(); enteredDash = null;
    if (!players.length) { enteredDash = emptyDash(enteredDashBox, "No entered rounds yet. Record one in Enter New Round and it shows up here."); if (lastSource === "entered") enteredDash.update({}); return; }
    const me = { ...players[0], label };
    const inner = el("div");
    mount(enteredDashBox, inner);
    enteredDash = withPool(sgDashboard(inner, { me, field: [me], idx: ENTERED_IDX, entered: true, mode: "player", teamRole, state: enteredState, rankings: false, viewHost, lead: sourcePills, leadHome: sourceHome, tourPool: pool() }));
  });

  return () => { removeEventListener("ta-stats-view", onView); removeEventListener("hashchange", onHash); unsub(); stopDataset(); unsubEntered(); unsubTable(); enteredDash?.destroy(); practiceDash?.destroy(); undoTop(); };
}
