// (update 259) Live Feed: the latest tournaments in the data, round by round, the way a live leaderboard reads them.
// One tournament of each tour up top (the newest), any earlier one a tap away; R1–R4 and the Event (each player's
// strokes gained added up over the rounds played); a leaderboard of strokes gained and stats that sorts by any
// column, with ranks, a Columns picker and Min Sample; and a card for any player.
// It reads the field summary of the newest strokes-gained file (fieldSummary.js), the same numbers as Leaderboards,
// and redraws by itself when a new file is uploaded.
// (update 264) And the PGA Tour API: each tour's current tournament as it's played (every 30 minutes, the live-feed
// function, kept in Firestore: liveData.js), with "thru N" for rounds in progress. Its tournaments come first; the
// uploaded ones are there for everything earlier (and a tournament in both shows the API's).
import { el, mount, byTour } from "../ui.js";
import { getState } from "../auth.js";
import { currentPlayer, onCurrent } from "../current.js"; // (update 1036)
import { CATEGORIES, statRounds, statAgg, statsIn, statDef, fmtStat } from "../sg.js";
import { watchNewestDataset, fieldOf } from "../fieldSummary.js";
import { watchLiveFile, liveFile } from "../liveData.js";

const SPLITS = CATEGORIES.map(([k, l]) => [k, l]); // OTT, APP, ARG, PUTT
const COLS = [["TOTAL", "Total"], ...SPLITS, ["T2G", "Tee-to-Green"]];
const ROUNDS = [["1", "R1"], ["2", "R2"], ["3", "R3"], ["4", "R4"], ["event", "Event"]];
const BASE_KEYS = COLS.map((c) => c[0]);
const MIN_N = { round: 3, event: 5 };
// which group each stat goes in, for the Columns picker (the same homes Compare uses), and the ones on by default
const GROUP = { drive: "Driving", fwy: "Driving", gir: "Approach", hitGreen: "Approach", prox: "Approach", pinHigh: "Approach - More", onLine: "Approach - More",
  ud: "Short Game", scramble: "Short Game", putts: "Putting", make: "Putting", goodLag: "Putting - More", threePutt: "Putting",
  scoring: "Scoring", par3: "Scoring - More", par4: "Scoring - More", par5: "Scoring - More", eagles: "Scoring", birdiesRd: "Scoring", parsRd: "Scoring - More",
  bogeysRd: "Scoring", dblBogeysRd: "Scoring - More", birdie: "Scoring - More", parOrBetter: "Scoring - More", bogey: "Scoring - More", owgr: "More Stats" };
const ON = new Set(["drive", "fwy", "gir", "prox", "scramble", "putts", "birdiesRd", "bogeysRd"]);
// (update 264) the API's stats that are lower-is-better, so ranks are right before stats_meta.json says so (from PGA_Live)
const LOWER_DEFAULT = new Set(["02420", "02421", "02722", "336", "337", "338", "339", "340", "431", "472", "374", "481", "375", "376", "378", "379", "380", "381", "382", "104", "119", "349", "02428", "426", "184", "520", "521", "171", "172", "173", "02414"]);
const NOTES = {
  not_yet: "Strokes gained isn\u2019t published yet. It usually appears once round 1 is done.",
  no_shotlink: "No strokes gained data for this event. Events without ShotLink don\u2019t have it.",
  fetch_failed: "The last data run couldn\u2019t reach the Tour\u2019s API. The next run retries automatically.",
};
// the same tour, whichever way it's written ("PGA TOUR", "PGA Tour", "R"; "Korn Ferry Tour", "H")
const famOf = (t) => { const x = String(t || "").toLowerCase(); return /korn|^h$/.test(x) ? "kft" : /pga|^r$/.test(x) ? "pga" : x.replace(/[^a-z0-9]/g, ""); };
const sameName = (a, b) => { const f = (x) => String(x || "").toLowerCase().replace(/^the\s+/, "").replace(/[^a-z0-9]/g, ""); const x = f(a), y = f(b); return !!x && (x === y || (Math.min(x.length, y.length) >= 8 && (x.includes(y) || y.includes(x)))); };
const entryN = (e) => { if (!e) return null; if (e.n != null) return e.n; const m = /\((?:\d+\/)?(\d+)\)\s*$/.exec(e.d || ""); return m ? +m[1] : null; };
/** (update 264) An API tournament file (PGA_Live's format) as leaderboard rows, like board() makes from the uploaded data. */
function boardFromApi(b, overrides) {
  const KEYS = { TOTAL: "total", OTT: "off_the_tee", APP: "approach", ARG: "around_the_green", PUTT: "putting", T2G: "tee_to_green" };
  const conv = (r) => {
    const o = { player_id: String(r.player_id), name: r.name, country: r.country, rounds: r.rounds, thru: r.thru, thru_round: r.thru_round, x: {} };
    for (const [k, a] of Object.entries(KEYS)) o[k] = r[a] || {};
    for (const [id, e] of Object.entries(r.x || {})) o.x[id] = { ...e, n: entryN(e) };
    return o;
  };
  const rounds = {};
  for (const [n, d] of Object.entries(b.rounds || {})) if (d?.rows?.length) rounds[n] = { round: d.round ?? Number(n), rows: d.rows.map(conv) };
  const latest = b.latest_round || Math.max(0, ...Object.keys(rounds).map(Number)) || null;
  const event = b.event?.rows?.length ? { round: latest, rows: b.event.rows.map(conv) } : { round: null, rows: [] };
  const meta = (b.stats || []).map((m) => { const o = overrides[m.id] || {}; return { id: m.id, label: o.label || m.label, group: o.group || m.group || "More Stats", tip: o.tip || m.tip || "",
    lower: o.lower !== undefined ? o.lower : !!m.lower || LOWER_DEFAULT.has(m.id), default: o.default !== undefined ? o.default : m.default !== false,
    rank: o.rank !== undefined ? o.rank : m.rank !== false, counts: o.counts !== undefined ? o.counts : !!m.counts, ratio: o.ratio !== undefined ? o.ratio : !!m.ratio }; });
  return { rounds, event, latest_round: latest, meta, warnings: b.warnings || null, fetched_at: b.fetched_at || null };
}
const ls = {
  get: (k, d = null) => { try { const v = localStorage.getItem(`lv.${k}`); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(`lv.${k}`, JSON.stringify(v)); } catch { /* private window */ } },
};
const norm = (s) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[.\-]/g, " ").trim();
const fmt = (n) => { if (n == null) return "\u2013"; const r = Math.round(n * 100) / 100; return (r > 0 ? "+" : r < 0 ? "\u2212" : "") + Math.abs(r).toFixed(2); }; // (rounds first: no "\u22120.00")
const shortName = (n) => { const w = String(n || "").trim().split(/\s+/); return w.length > 1 ? `${w[0][0]}. ${w.slice(1).join(" ")}` : n; }; // (update 283: "S. Scheffler" on phones)
const tone = (n) => (n > 0 ? "pos" : n < 0 ? "neg" : "");
const ago = (ms) => { const m = Math.max(0, Math.round((Date.now() - ms) / 60000)); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
const dayTxt = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString([], { month: "short", day: "numeric" }) : "");
const dk = (rd) => String(rd.date || "").slice(0, 10);
const yr = (rd) => String(rd.year || dk(rd).slice(0, 4));
const sgOf = (rd, cat) => rd.shots.reduce((t, s) => t + (!cat || cat === "TOTAL" || s.cat === cat || (cat === "T2G" && s.cat !== "PUTT") ? s.sg || 0 : 0), 0);

/* ---------------------------------------------------------------- the field, as tournaments */
/** Every tournament in the field: [{ id, tour, event, year, course, start, end, roundNos, players: Map(key → { name, rounds }) }], newest first. */
function tournaments(field) {
  const evs = new Map(), byName = new Map();
  const near = (a, b) => Math.abs(Date.parse(`${a}T12:00:00`) - Date.parse(`${b}T12:00:00`)) <= 10 * 864e5;
  for (const p of field) for (const rd of p.rounds) {
    if (!rd.event || rd.eventLevel || !rd.shots?.length) continue;
    const tour = rd.tour || "Tour", base = `${tour}|${rd.event}|${yr(rd)}`;
    // the same name twice in a year (two playings): a tournament is the rounds within days of each other
    const list = byName.get(base) || byName.set(base, []).get(base);
    let e = list.find((x) => !dk(rd) || near(dk(rd), x.start) || near(dk(rd), x.end));
    if (!e) { const id = list.length ? `${base}|${dk(rd)}` : base; e = { id, tour, event: rd.event, year: yr(rd), course: rd.course || null, start: dk(rd), end: dk(rd), roundNos: new Set(), players: new Map() }; list.push(e); evs.set(id, e); }
    if (dk(rd) && (!e.start || dk(rd) < e.start)) e.start = dk(rd);
    if (dk(rd) > e.end) e.end = dk(rd);
    if (rd.roundNo) e.roundNos.add(String(rd.roundNo));
    const pl = e.players.get(p.key) || e.players.set(p.key, { key: p.key, name: p.name, rounds: [] }).get(p.key);
    pl.rounds.push(rd);
  }
  return [...evs.values()].sort((a, b) => b.end.localeCompare(a.end) || b.players.size - a.players.size);
}
/** Live while it's recent and not all four rounds are in; final otherwise. (update 264: the API says which, for its own) */
function statusOf(e) {
  if (e.api) return e.api.status === "live" ? "live" : e.api.status === "final" ? "final" : "upcoming";
  const days = (Date.now() - new Date(`${e.end}T12:00:00`).getTime()) / 864e5;
  return days <= 3 && Math.max(0, ...[...e.roundNos].map(Number)) < 4 ? "live" : "final";
}
/** One tournament as leaderboard rows: { rounds: { "1": { round, rows } … }, event: { rows }, latest_round, stats: [keys] } */
function board(e) {
  const rowOf = (pl, rs, isEvent) => {
    const r = { player_id: pl.key, name: pl.name, rounds: rs.length, x: {} };
    // per round: its strokes gained; the Event: added up over the rounds played (stats are averaged, weighted by attempts)
    for (const [k] of COLS) { const v = rs.reduce((t, rd) => t + sgOf(rd, k), 0); r[k] = { [isEvent ? "event" : "round"]: v }; }
    for (const k of statsIn([rs])) {
      if (k === "sg") continue;
      const a = statAgg(statRounds(rs, k));
      if (a.value == null) continue;
      const d = statDef(k), counts = d.pct || k === "prox";
      const made = d.pct && a.w ? Math.round((a.value * a.w) / 100) : null;
      r.x[k] = { v: a.value, n: counts ? Math.round(a.w) : null, d: fmtStat(d, a.value) + (counts && a.w ? (d.pct ? ` (${made}/${Math.round(a.w)})` : ` (${Math.round(a.w)})`) : "") };
    }
    return r;
  };
  const rounds = {};
  for (const n of [...e.roundNos].sort()) {
    const rows = [...e.players.values()].map((pl) => { const rs = pl.rounds.filter((rd) => String(rd.roundNo) === n); return rs.length ? rowOf(pl, rs, false) : null; }).filter(Boolean);
    if (rows.length) rounds[n] = { round: Number(n), rows };
  }
  const event = { round: Math.max(0, ...Object.keys(rounds).map(Number)) || null, rows: [...e.players.values()].map((pl) => rowOf(pl, pl.rounds, true)) };
  const latest = Math.max(0, ...Object.keys(rounds).map(Number)) || null;
  const keys = new Set();
  for (const r of event.rows) for (const k of Object.keys(r.x)) keys.add(k);
  return { rounds, event, latest_round: latest, stats: statsIn([[...e.players.values()].flatMap((pl) => pl.rounds)]).filter((k) => keys.has(k)) };
}

export async function render(main) {
  const root = el("div", { class: "lv" });
  mount(main, root);

  // ------------------------------------------------------------------ state
  // (update 264) the API's side: its tournaments, its stat names, its players (for the search)
  let apiEvents = [], apiOverrides = {}, apiPlayers = [], uploadEvents = [], apiSeen = false, curVis = null, refreshing = "", stopEvent = null, watchedRel = null, reqId = 0;
  let field = [], tours = [], events = [], lb = null, file = null, statsMeta = [], metaById = {}, uploadedAt = null, loadErr = "", version = null;
  let visible = ls.get("cols4", null); // null = the default columns (update 284: just strokes gained; new keys, so the new defaults apply)
  let showRanks = ls.get("ranks2", true), minOn = true, wide = ls.get("wide2", false);
  let sel = { player: null, t: null, view: "latest" }, sortKey = "TOTAL", sortDir = -1;
  let colsOpen = false, pickerQ = "", q = "";
  // (update 999) the admin sees how the live-feed function's last run went (liveData/status), so a broken feed says why
  let feedStatus, stopStatus = null;
  if (getState().isAdmin) stopStatus = watchLiveFile("status", (s) => { if (!root.isConnected) { stopStatus?.(); return; } feedStatus = s; try { drawHead(); } catch { /* (not drawn yet) */ } });
  const famOpen = {}, subOpen = {};
  let ranksCache = {};

  // (update 292) favorites, matched by name (the live feed's players have the PGA Tour's ids, the Watchlist the portal's)
  // (update 556) the Event Feed's favorites are a list of their own (starred here), apart from the Watchlist
  let favAdd = new Set(ls.get("favAdd", []));
  const isFav = (name) => favAdd.has(norm(name));
  const toggleFav = (name) => { const n = norm(name); if (favAdd.has(n)) favAdd.delete(n); else favAdd.add(n); ls.set("favAdd", [...favAdd]); };
  const valKey = () => (sel.view === "event" ? "event" : "round");
  const saveVisible = () => ls.set(curVis || "cols4", visible); // (update 264: the API's stats and the uploaded ones are chosen separately)
  const allKeys = () => BASE_KEYS.concat(["RDS"], statsMeta.map((m) => `x:${m.id}`));
  const defaultKeys = () => BASE_KEYS.filter((k) => k !== "T2G"); // (update 284/293) the strokes-gained columns but Tee-to-Green; RDS and other stats from Columns
  const isOn = (key) => (visible === null ? defaultKeys().includes(key) : visible.includes(key));
  const columns = () => COLS.filter(([k]) => isOn(k)).map(([key, label]) => ({ key, label }))
    .concat(statsMeta.filter((m) => isOn(`x:${m.id}`)).map((m) => ({ key: `x:${m.id}`, label: m.label, tip: (m.tip || "") + (m.lower ? " (Lower is better.)" : ""), id: m.id, lower: m.lower })));
  const lowSample = (id, e) => { const m = metaById[id]; if (!minOn || !m || !m.counts || m.ratio || !e || e.n == null) return false; return e.n < MIN_N[valKey()]; };
  const getVal = (r, key, k) => { if (!key.startsWith("x:")) return r[key]?.[k]; const id = key.slice(2), e = r.x?.[id]; if (!e) return undefined; return lowSample(id, e) ? null : e.v; };
  const lowerOf = (key) => (key.startsWith("x:") ? !!metaById[key.slice(2)]?.lower : false);
  function ranksFor(key) {
    if (ranksCache[key]) return ranksCache[key];
    const k = valKey(), lower = lowerOf(key), items = [];
    (lb?.rows || []).forEach((r) => { const v = getVal(r, key, k); if (v != null) items.push([r.player_id, v]); });
    items.sort((a, b) => (lower ? a[1] - b[1] : b[1] - a[1]));
    const rank = {}, tally = {}; let prev, cur = 0;
    items.forEach(([pid, v], i) => { if (i === 0 || Math.abs(v - prev) > 1e-9) cur = i + 1; rank[pid] = cur; tally[cur] = (tally[cur] || 0) + 1; prev = v; });
    return (ranksCache[key] = { rank, tally, n: items.length });
  }
  const rankText = (key, pid) => { if (key.startsWith("x:") && metaById[key.slice(2)]?.rank === false) return null; const R = ranksFor(key), n = R.rank[pid]; return n == null ? null : R.tally[n] > 1 ? `T${n}` : String(n); };

  // ------------------------------------------------------------------ the page's parts (kept, and redrawn on their own)
  const head = el("div", { class: "lv-head" });
  const tourBox = el("div", { class: "lv-tours" });
  const roundBox = el("div", { class: "seg small lv-rounds", role: "group", "aria-label": "Round" });
  const searchIn = el("input", { type: "search", class: "lv-q", placeholder: "Search a player…", autocomplete: "off", autocapitalize: "words", "aria-label": "Search a player" });
  const results = el("ul", { class: "lv-results" });
  const playerBox = el("div", { class: "lv-player" });
  const toolbar = el("div", { class: "lv-tools" });
  const colPanel = el("div", { class: "lv-colpanel", hidden: true });
  const favWrap = el("div", { class: "lv-favs", hidden: true }); // (update 292)
  const boardWrap = el("div", { class: "lv-board" }, el("p", { class: "muted lv-msg ta-loading" }, "Loading…"));
  const warnBar = el("p", { class: "lv-warn", hidden: true }, "Some values on this tournament failed an automatic check. Treat the numbers with caution until the next update."); // (update 264)
  const meta = el("p", { class: "muted small lv-meta" });
  const scoreNote = el("p", { class: "muted small lv-meta lv-scorenote" }); scoreNote.hidden = true; /* (update 1026) why the scores are missing, when they are */
  const grid = el("div", { class: `lv-grid${wide ? " wide" : ""}` }, [
    el("section", { class: "panel lv-side" }, [searchIn, results, playerBox]),
    el("section", { class: "panel lv-main" }, [
      el("div", { class: "lv-main-top" }, [el("div", {}, [el("h2", {}, "Leaderboard"), meta]), toolbar]),
      colPanel, warnBar, favWrap, boardWrap,
      el("details", { class: "lv-legend" }, [el("summary", {}, "How to read this"),
        el("p", { class: "muted small" }, "Each round shows the strokes gained and stats of that round. The Event tab adds each player’s strokes gained up over the rounds they played (RDS); other stats are averaged over those rounds, weighted by attempts. The small gray number under each value is its rank (T = tied) among the players shown; for lower-is-better stats the lowest value ranks first, and the first tap on its heading sorts lowest first. A * next to a value means it comes from very few attempts (under 3 in a round, under 5 for the event): it\u2019s shown, but left out of the ranks and sorting. A tournament marked Live comes from the PGA Tour\u2019s API, updated about every 30 minutes; \u201cthru N\u201d marks per round still in progress, so its totals only cover the holes played so far (and Tee-to-Green and Total come straight from the Tour\u2019s feed, so they won\u2019t equal the sum of the parts until the round is final). A tournament stays here for a day after its final round; earlier ones are on Leaderboards. The page updates by itself.")]),
    ]),
  ]);
  // (the page is put together once the tour pills exist, below)

  // ------------------------------------------------------------------ header, tours, rounds, toolbar
  // (update 999) the live-feed function's last run, for the admin: OK, failed (and why), stuck, or not running on schedule
  function feedNote() {
    if (!getState().isAdmin || feedStatus === undefined) return null;
    const ms = (t) => (t?.toMillis ? t.toMillis() : t ? new Date(t).getTime() : null);
    const S = feedStatus, fin = ms(S?.finishedAt), start = ms(S?.startedAt), log = String(S?.log || "");
    const lastLine = log.split("\n").map((l) => l.trim()).filter((l) => /error|fail|denied|401|403|token|quota|timed out|validation/i.test(l)).slice(-1)[0] || "";
    const dow = new Date().getUTCDay(), eventDay = [0, 1, 4, 5, 6].includes(dow);
    let t, bad = true;
    if (!S) t = "Live feed: it has never run (no liveData/status in Firestore). Check that the live-feed function is deployed and the Cloud Scheduler job exists (functions/live-feed/README.md).";
    else if (S.running && start && Date.now() - start > 40 * 60000) t = `Live feed: a run started ${ago(start)} and never finished (it was probably cut off). The next scheduled run will start fresh.`;
    else if (S.running) { t = `Live feed: updating now (started ${start ? ago(start) : "just now"}).`; bad = false; }
    else if (S.ok === false) t = `Live feed: the last run failed ${fin ? ago(fin) : ""}: ${S.error || "no error saved"}.${lastLine && !String(S.error || "").includes(lastLine) ? ` Log: \u201c${lastLine.slice(0, 160)}\u201d` : ""}${/401|403|token|unauthor/i.test(`${S.error} ${lastLine}`) ? " This looks like the PGA Tour API token: check the pga-api-token secret in Secret Manager." : ""}`;
    else if (fin && Date.now() - fin > (eventDay ? 3 : 4 * 24) * 3600000) t = `Live feed: the last run was ${ago(fin)}. It should run every 30 minutes Thursday to Monday, so the Cloud Scheduler job may be paused or failing (Cloud Scheduler \u2192 live-feed).`;
    else { t = `Live feed OK: last run ${fin ? ago(fin) : "recently"}${S.seconds != null ? ` (${Math.round(S.seconds)} s)` : ""}.${/Validation failed/i.test(log) ? " The API\u2019s numbers didn\u2019t add up on the last run, so the previous copy was kept." : ""}`; bad = /Validation failed/i.test(log); }
    return el("p", { class: `lv-feed-note${bad ? " bad" : ""}` }, t);
  }
  function drawHead() {
    const st = sel.t ? statusOf(sel.t) : null;
    // (update 263) nothing in progress in the data: say how current it is, so an old tournament isn't taken for this week's
    const newest = events[0]?.end || null, days = newest ? Math.floor((Date.now() - new Date(`${newest}T12:00:00`).getTime()) / 864e5) : null;
    const stale = events.length && !events.some((e) => statusOf(e) === "live") && days >= 3
      ? el("p", { class: "lv-stale" }, apiSeen ? `Nothing is in progress right now: the newest rounds are from ${dayTxt(newest)}. The next tournament shows here from the PGA Tour\u2019s API once it starts.`
        : `The newest round in your data is from ${dayTxt(newest)} (${days} days ago), so nothing is in progress here. A tournament shows here as it\u2019s played once its rounds are in an uploaded stats file${uploadedAt ? `; the latest file was uploaded ${ago(uploadedAt)}` : ""}.`) : null;
    // (update 264) the admin can fetch from the API now, instead of waiting for the next half hour
    const url = window.PORTAL_CONFIG?.liveFeedUrl;
    const again = getState().isAdmin && url ? el("button", { type: "button", class: "btn ghost small lv-refresh", disabled: refreshing === "busy" ? true : null, title: "Fetch the PGA Tour API now" }, refreshing === "busy" ? "Refreshing\u2026" : "Refresh now") : null;
    again?.addEventListener("click", async () => {
      refreshing = "busy"; drawHead();
      try {
        const token = await getState().user?.getIdToken?.();
        const r = await fetch(url, { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {} });
        const out = await r.json().catch(() => ({}));
        refreshing = out.ok ? (out.skipped ? "An update is already running; it\u2019ll show when it finishes." : `Updated (${Math.round(out.seconds || 0)} s).`) : `Couldn\u2019t update: ${out.error || r.status}.`;
      } catch { refreshing = "Couldn\u2019t reach the live feed."; }
      drawHead(); setTimeout(() => { if (refreshing !== "busy") { refreshing = ""; drawHead(); } }, 8000);
    });
    mount(head, [
      el("div", {}, [el("p", { class: "gx-eyebrow" }, "Live"), el("h1", {}, "Event Feed")]),
      el("div", { class: "lv-head-r" }, [refreshing && refreshing !== "busy" ? el("span", { class: "muted small" }, refreshing) : null, again,
        el("span", { class: `lv-status${st === "live" ? " on" : ""}` }, [el("i", { "aria-hidden": "true" }), st === "live" ? (sel.t?.api ? "Live" : "In progress") : st === "upcoming" ? "Upcoming" : st ? "Final" : "Not live"])]),
      null, // (update 285: no "nothing in progress" note; the card says No Live Events)
      feedNote(),
    ]);
  }
  // (update 283) tour pills (PGA TOUR / Korn Ferry) on top; under them the tour's current tournaments (in progress or
  // upcoming) as cards, and every finished one in an "Archived Events" list
  const tourPills = el("nav", { class: "subnav sg-tours lv-tourpills", role: "radiogroup", "aria-label": "Tour" }); // (update 284: like the Stats page's)
  const isFinal = (e) => statusOf(e) === "final";
  const firstOf = (t) => t?.events[0] || null; // (update 301: what's on, else the one that just finished) // (update 285: nothing on: nothing picked until you choose an archived one)
  function drawTours() {
    const cur = tours.find((t) => t.tour === (sel.t?.tour || sel.tour)) || tours[0];
    mount(tourPills, tours.length > 1 ? [...tours].sort(byTour((x) => x.tour)).map((t) => {
      const on = t === cur, live = t.events.some((e) => statusOf(e) === "live");
      const a = el("a", { href: "#", role: "radio", "aria-checked": String(on), "aria-current": on ? "page" : null }, [live ? el("i", { class: "lv-dot", "aria-hidden": "true" }) : null, t.tour]);
      a.addEventListener("click", (ev) => { ev.preventDefault(); if (!on) { sel.chosen = true; showTour(t); } });
      return a;
    }) : null);
    tourPills.hidden = tours.length < 2;
    if (!cur) { mount(tourBox, null); return; }
    const card = (e) => {
      const on = sel.t?.id === e.id, st = statusOf(e), live = st === "live";
      const b = el("button", { type: "button", class: `lv-tour${on ? " on" : ""}`, "aria-pressed": String(on) }, [
        el("span", { class: "lv-tour-k" }, [live ? el("i", { class: "lv-dot", "aria-hidden": "true" }) : null, live ? (e.api ? "Live" : "In progress") : st === "upcoming" ? "Upcoming" : "Final"]),
        el("span", { class: "lv-tour-n" }, e.event), el("span", { class: "lv-tour-s muted" }, `${dayTxt(e.start)}${e.end && e.end !== e.start ? `\u2013${dayTxt(e.end)}` : ""}, ${e.year}${e.players.size ? ` \u00b7 ${e.players.size} players` : ""}`)]);
      b.addEventListener("click", () => { if (!on) pickEvent(e); });
      return b;
    };
    const current = cur.events, archived = []; // (update 301: no Archived Events)
    const showing = []; // (update 284: a finished one stays in the Archived list, picked there)
    // (update 292) Archived Events: a button that opens a list with a search box (type part of a name, a course or a year)
    const picked = sel.t && isFinal(sel.t) && archived.includes(sel.t) ? sel.t : null;
    const label = (e) => `${e.event} (${dayTxt(e.start)}, ${e.year})`;
    let arch = null;
    if (archived.length) {
      const btn = el("button", { type: "button", class: "lv-ev lv-arch-btn", "aria-haspopup": "listbox", "aria-expanded": "false" }, [el("span", {}, picked ? label(picked) : `Archived Events (${archived.length})`), el("span", { class: "lv-arch-car", "aria-hidden": "true" }, "\u25BE")]);
      const q = el("input", { type: "search", class: "lv-arch-q", placeholder: "Search archived events\u2026", autocomplete: "off", "aria-label": "Search archived events" });
      const list = el("ul", { class: "lv-arch-list", role: "listbox" });
      const pop = el("div", { class: "lv-arch-pop", hidden: true }, [q, list]);
      const fill = () => {
        const toks = norm(q.value).split(/\s+/).filter(Boolean);
        const hits = archived.filter((e) => { const hay = norm(`${e.event} ${e.course || ""} ${e.year} ${dayTxt(e.start)}`); return toks.every((t) => hay.includes(t)); });
        mount(list, hits.length ? hits.slice(0, 150).map((e) => {
          const o = el("li", { role: "option", "aria-selected": String(picked?.id === e.id), tabindex: "-1", class: picked?.id === e.id ? "on" : null }, [el("span", {}, e.event), el("small", { class: "muted" }, `${dayTxt(e.start)}, ${e.year}`)]);
          o.addEventListener("click", () => { close(); pickEvent(e); });
          return o;
        }) : el("li", { class: "muted small lv-arch-none" }, "No archived event matches."));
      };
      const close = () => { pop.hidden = true; btn.setAttribute("aria-expanded", "false"); document.removeEventListener("pointerdown", outside, true); };
      const outside = (e) => { if (!arch.contains(e.target)) close(); };
      btn.addEventListener("click", () => {
        if (!pop.hidden) { close(); return; }
        pop.hidden = false; btn.setAttribute("aria-expanded", "true"); q.value = ""; fill();
        document.addEventListener("pointerdown", outside, true);
        if (window.matchMedia("(pointer: fine)").matches) q.focus(); // (on a phone the keyboard waits for a tap in the box)
      });
      q.addEventListener("input", fill);
      q.addEventListener("keydown", (e) => { if (e.key === "Escape") { close(); btn.focus(); } if (e.key === "Enter") list.querySelector("li[role=option]")?.click(); });
      arch = el("div", { class: "lv-arch" }, [btn, pop]);
    }
    mount(tourBox, el("div", { class: "lv-tour-box" }, [
      ...current.map(card), ...showing.map(card),
      !current.length ? el("div", { class: "lv-tour lv-tour-none" }, [el("span", { class: "lv-tour-n muted" }, "No Live Events"), nextLine(cur?.tour)]) : null, // (update 285; 1000: and the next event)
      !current.length ? nextField(cur?.tour) : null, // (update 1000: and who's entered)
      arch,
    ]));
  }
  mount(root, [head, tourPills, el("div", { class: "lv-pick" }, [tourBox, roundBox]), grid]);
  function pickEvent(e) { if (!e) return; sel.t = e; sel.tour = e.tour; sel.view = "latest"; sel.chosen = true; refresh(); }
  /** (update 285) A tour: its live tournament, or nothing picked (the leaderboard waits for an archived one). */
  function showTour(t) { if (!t) return; sel.tour = t.tour; const e = firstOf(t); if (e) { pickEvent(e); return; } sel.t = null; refresh(); }
  function drawRounds(active) {
    mount(roundBox, ROUNDS.map(([v, l]) => {
      const on = v === active;
      const has = !file ? true : v === "event" ? !!file.event?.rows?.length : !!file.rounds?.[v]?.rows?.length; // (rounds not in the data yet can't be picked)
      const b = el("button", { type: "button", class: `seg-btn${on ? " on" : ""}`, "aria-pressed": String(on), disabled: file && !has ? true : null, title: file && !has ? "No data for this round yet" : "" }, l);
      b.addEventListener("click", () => { sel.view = v; sel.auto = false; refresh(); });
      return b;
    }));
  }
  function drawTools() {
    const tg = (label, on, title, click, cls = "") => { const b = el("button", { type: "button", class: `cmp-chip small lv-tg${on ? " on" : ""} ${cls}`, "aria-pressed": String(on), title }, [on ? el("span", { class: "cmp-chip-tick", "aria-hidden": "true" }, "✓") : null, label]); b.addEventListener("click", click); return b; };
    mount(toolbar, [
      tg(`Columns (${columns().length})`, colsOpen, "Choose which stats show", () => { colsOpen = !colsOpen; colPanel.hidden = !colsOpen; drawTools(); if (colsOpen) drawPicker(); }, "lv-colbtn"),
      tg("Ranks", showRanks, "Show each value’s rank under it", () => { showRanks = !showRanks; ls.set("ranks2", showRanks); drawTools(); drawBoard(); }),
      tg("Full Width", wide, "Give the leaderboard the whole width", () => { wide = !wide; ls.set("wide2", wide); grid.classList.toggle("wide", wide); drawTools(); fitTable(); }, "lv-widebtn"),
    ]);
  }

  // ------------------------------------------------------------------ the Columns picker: category > sub-category > stat
  function pickerTree() {
    const fams = [], byFam = {};
    const add = (group, key, label, def) => {
      const fam = group.split(" - ")[0];
      if (!byFam[fam]) { byFam[fam] = { name: fam, subs: [], map: {} }; fams.push(byFam[fam]); }
      const F = byFam[fam];
      if (!F.map[group]) { F.map[group] = { group, name: group === fam ? "Main" : group.slice(fam.length + 3), items: [] }; F.subs.push(F.map[group]); }
      F.map[group].items.push({ key, label, def, group });
    };
    COLS.forEach(([k, l]) => add("Strokes Gained", k, l, true));
    add("Strokes Gained", "RDS", "Rounds played (Event)", false); // (update 293: RDS is a column you can turn on)
    statsMeta.forEach((m) => add(m.group || "More Stats", `x:${m.id}`, m.label, m.default !== false));
    return fams;
  }
  const stateOf = (items) => { const n = items.filter((i) => isOn(i.key)).length; return n === 0 ? "off" : n === items.length ? "on" : "part"; };
  function setKeys(keys, on) {
    const cur = visible === null ? defaultKeys() : visible;
    visible = on ? [...new Set([...cur, ...keys])] : cur.filter((x) => !keys.includes(x));
    saveVisible(); ranksCache = {}; drawPicker(); drawTools(); drawBoard(); drawPlayer();
  }
  function drawPicker() {
    if (!colsOpen) return;
    const keepTop = colPanel.scrollTop;
    const statChip = (i) => { const on = isOn(i.key); const b = el("button", { type: "button", class: `cmp-chip small${on ? " on" : ""}`, "aria-pressed": String(on), title: `${i.label}${i.group ? `  (${i.group})` : ""}` }, [on ? el("span", { class: "cmp-chip-tick", "aria-hidden": "true" }, "✓") : null, i.label]); b.addEventListener("click", () => setKeys([i.key], !on)); return b; };
    const triChip = (text, items, title) => { const st = stateOf(items), n = items.filter((i) => isOn(i.key)).length; const b = el("button", { type: "button", class: `cmp-chip small lv-tri ${st}`, title }, [text, el("span", { class: "cmp-chip-n" }, `${n}/${items.length}`)]); b.addEventListener("click", () => setKeys(items.map((i) => i.key), st !== "on")); return b; };
    const caret = (open, title, click) => { const b = el("button", { type: "button", class: `lv-car${open ? " open" : ""}`, title, "aria-expanded": String(open) }, open ? "▾" : "▸"); b.addEventListener("click", click); return b; };
    const fams = pickerTree();
    const search = el("input", { type: "search", class: "cmp-chip-search lv-csearch", placeholder: "Find a stat…", value: pickerQ, autocomplete: "off" });
    search.addEventListener("input", () => { const pos = search.selectionStart; pickerQ = search.value; drawPicker(); const s = colPanel.querySelector(".lv-csearch"); if (s) { s.focus(); try { s.setSelectionRange(pos, pos); } catch { /* */ } } });
    const btns = [["Default", () => null], ["All", () => allKeys()], ["None", () => []]].map(([name, make]) => { const b = el("button", { type: "button", class: "btn ghost small" }, name); b.addEventListener("click", () => { visible = make(); saveVisible(); ranksCache = {}; drawPicker(); drawTools(); drawBoard(); drawPlayer(); }); return b; });
    const parts = [el("div", { class: "lv-crow" }, [search, el("span", { class: "lv-cbtns" }, btns)])];
    const qq = pickerQ.trim().toLowerCase();
    if (qq) {
      const found = fams.flatMap((F) => F.subs.flatMap((s) => s.items)).filter((i) => i.label.toLowerCase().includes(qq) || i.group.toLowerCase().includes(qq));
      parts.push(el("div", { class: "cmp-chips" }, found.length ? found.slice(0, 60).map(statChip) : el("span", { class: "muted small" }, "No stats match.")));
    } else {
      parts.push(el("p", { class: "muted small" }, "Tap a category to show or hide all of its stats; the arrow opens it to pick individual ones."));
      parts.push(el("div", { class: "cmp-chips" }, fams.map((F) => el("span", { class: "lv-fam" }, [triChip(F.name, F.subs.flatMap((s) => s.items), `Show or hide all ${F.name} stats`), caret(!!famOpen[F.name], `Choose individual ${F.name} stats`, () => { famOpen[F.name] = !famOpen[F.name]; drawPicker(); })]))));
      for (const F of fams.filter((F0) => famOpen[F0.name])) {
        parts.push(el("div", { class: "lv-cdetail" }, [
          el("p", { class: "cmp-chip-gt" }, F.name),
          el("div", { class: "cmp-chips" }, F.subs.map((S) => el("span", { class: "lv-fam" }, [triChip(S.name, S.items, `Show or hide ${S.group}`), caret(!!subOpen[S.group], "Choose individual stats", () => { subOpen[S.group] = !subOpen[S.group]; drawPicker(); })]))),
          ...F.subs.filter((S) => subOpen[S.group]).map((S) => el("div", { class: "cmp-chips lv-cstats" }, S.items.map(statChip))),
        ]));
      }
    }
    mount(colPanel, parts);
    colPanel.scrollTop = keepTop;
  }

  // ------------------------------------------------------------------ the leaderboard
  // (update 288) on a computer, the leaderboard reaches down as far as the player panel beside it (when it has the rows)
  function fitHeight() {
    boardWrap.style.maxHeight = "";
    if (window.innerWidth < 900 || wide || grid.hidden) return;
    const side = grid.querySelector(".lv-side"), main = grid.querySelector(".lv-main");
    if (!side || !main) return;
    const m = main.getBoundingClientRect(), b = boardWrap.getBoundingClientRect();
    const room = side.offsetHeight - (b.top - m.top) - (m.bottom - b.bottom);
    if (room > window.innerHeight * 0.7) boardWrap.style.maxHeight = `${Math.round(room)}px`;
  }
  function fitTable() {
    requestAnimationFrame(fitHeight);
    const table = boardWrap.querySelector("table");
    if (!table) return;
    const most = 3; // (update 288: phones shrink to fit too, so the strokes-gained columns fit without scrolling sideways)
    for (let d = 0; d <= most; d++) { boardWrap.dataset.density = String(d); if (table.scrollWidth <= boardWrap.clientWidth + 1) break; }
    favWrap.querySelector(".lv-board")?.setAttribute("data-density", boardWrap.dataset.density); // (update 292: the favorites match)
  }
  function drawMeta() {
    if (meta.isConnected && scoreNote.previousSibling !== meta) meta.after(scoreNote);
    drawScoreNote();
    if (!sel.t) { meta.textContent = ""; return; }
    const fa = sel.t.api ? (file?.fetched_at ? Date.parse(file.fetched_at) : null) : uploadedAt;
    const late = sel.t.api && statusOf(sel.t) === "live" && fa && Date.now() - fa > 90 * 60000;
    meta.textContent = [sel.t.tour, sel.t.event, sel.t.course, lb?.round ? (sel.view === "event" ? "Event total" : `Round ${lb.round}`) : null,
      fa ? `${sel.t.api ? "PGA Tour API, as of" : "Data as of"} ${new Date(fa).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} (${ago(fa)}${late ? ", may be delayed" : ""})` : null,
      navigator.onLine === false ? "offline" : null].filter(Boolean).join(" · ");
  }
  // (update 932) the actual scores beside the strokes gained: the live feed's official leaderboard (place and total to par) and
  // its scorecards (each round's strokes and to par, holes played so far while a round is on), matched by PGA Tour id or name
  let SC = { id: null, rows: new Map(), names: new Map(), cards: null, par: null, why: null };
  // (update 1026) the scores come from two files the live feed saves (separate from the strokes gained): the official leaderboard
  // (results/{tour}-{year}.json: place and total to par) and the scorecards (results/cards/{T_ID}.json: each round's strokes).
  // When either is missing the page says which, instead of leaving the Score column out with no word.
  function drawScoreNote() {
    let t = null;
    if (sel.t && SC.id && SC.why) t = SC.why;
    else if (sel.t && SC.id && SC.done && sel.view !== "event" && lb?.round && SC.rows.size && !SC.cards?.rounds?.[lb.round]) t = SC.cards ? `Round ${lb.round} scores: the live feed hasn\u2019t saved this round\u2019s scorecards yet. The Event tab has the totals to par.` : "Round scores: the live feed hasn\u2019t saved this event\u2019s scorecards (results/cards). The Event tab has the totals to par.";
    scoreNote.textContent = t ? `Scores: ${t}` : ""; scoreNote.hidden = !t;
  }
  const nmKey = (n) => String(n || "").toLowerCase().replace(/[^a-z\s]/g, "").split(/\s+/).filter(Boolean).sort().join(" ");
  function loadScores(t) { const id = t ? `${t.tour}|${t.event}|${t.year}` : null; if (SC.id === id) return; SC = { id, rows: new Map(), names: new Map(), cards: null, par: null, why: null, done: false }; if (!t) return;
    const stop = (why) => { if (SC.id !== id) return; SC.why = why; SC.done = true; drawScoreNote(); };
    (async () => { const PI = await import("../playerInsights.js"), code = PI.tourCodeOf(t.tour); if (!code) return stop(`the live feed doesn\u2019t fetch official scores for ${t.tour || "this tour"}.`);
      const got = await PI.ensureResults(code, [String(t.year)]).catch(() => null); if (SC.id !== id) return;
      const R = got?.[0];
      if (!R?.events) return stop(`the live feed hasn\u2019t saved an official leaderboard file for ${t.tour} ${t.year} (results/${code}-${t.year}.json). Check the live feed\u2019s last run (Firestore \u203a liveData \u203a status) for lines starting \u201cresults\u201d.`);
      const B = PI.officialBoard(t.event, String(t.year), code, t.end || t.start);
      if (!B) { const nm = Object.values(R.events).map((e) => e?.name).filter(Boolean), n = nm.length;
        return stop(`the official leaderboard file for ${t.year} has ${n} event${n === 1 ? "" : "s"} but not \u201c${t.event}\u201d${n ? ` (latest: ${Object.values(R.events).filter((e) => e?.name).sort((a, b) => String(b.start).localeCompare(String(a.start))).slice(0, 3).map((e) => `${e.name}, ${e.start}`).join("; ")})` : ""}. The live feed saves it once the event has started and the PGA Tour leaderboard has rows.`); }
      for (const x of B.rows) { if (x.pid) SC.rows.set(String(x.pid), x); SC.names.set(nmKey(x.name), x); }
      const C = B.tid ? await PI.loadCards(B.tid).catch(() => null) : null; if (SC.id !== id) return;
      if (C?.rounds) { SC.cards = C; SC.par = C.par?.every((v) => v > 0) ? C.par : null; }
      SC.done = true; drawBoard(); })().catch((e) => { console.warn("scores", e); stop(`couldn\u2019t load (${e?.message || e}).`); }); }
  const scoreOf = (r) => { const o = SC.rows.get(String(r.player_id)) || SC.names.get(nmKey(r.name)); const pid = o?.pid ? String(o.pid) : String(r.player_id);
    const rnd = sel.view === "event" ? null : lb?.round; let rd = null;
    if (rnd && SC.cards?.rounds?.[rnd]?.[pid]) { const h = SC.cards.rounds[rnd][pid], played = h.map((v, i) => [v, i]).filter(([v]) => v > 0);
      if (played.length) rd = { strokes: played.reduce((t, [v]) => t + v, 0), toPar: SC.par ? played.reduce((t, [v, i]) => t + v - SC.par[i], 0) : null, holes: played.length }; }
    return { pos: o?.pos || null, total: o?.total ?? null, rd }; };
  const tpTxt = (v) => (v == null ? "\u2013" : Number(v) === 0 ? "E" : Number(v) > 0 ? `+${v}` : `\u2212${-v}`);
  function drawBoard(scrollToSel) {
    drawMeta(); loadScores(sel.t);
    if (loadErr) { mount(boardWrap, el("p", { class: "lv-msg lv-err" }, loadErr)); return; }
    if (!lb || !lb.rows.length) { mount(boardWrap, el("p", { class: "muted lv-msg" }, lb?.note || "No data yet.")); return; }
    const keepTop = boardWrap.scrollTop, keepLeft = boardWrap.scrollLeft;
    const k = valKey(), cols = columns();
    if (!cols.some((c) => c.key === sortKey) && cols.length) sortKey = cols[0].key;
    const get = (r) => (sortKey === "SCORE" ? (() => { const o = scoreOf(r); return sel.view === "event" || !o.rd ? (o.total ?? null) : o.rd.toPar ?? o.rd.strokes; })() : getVal(r, sortKey, k)); // (update 932: by score too)
    const rows = [...lb.rows].sort((a, b) => { const x = get(a), y = get(b); if (x == null && y == null) return a.name.localeCompare(b.name); if (x == null) return 1; if (y == null) return -1; return (x - y) * sortDir || a.name.localeCompare(b.name); });
    const vals = rows.map(get), rankNum = [], tally = {}; // ties share a place: T3, T3, 5
    vals.forEach((v, i) => { rankNum[i] = v == null ? null : i > 0 && vals[i - 1] != null && Math.abs(vals[i - 1] - v) < 1e-9 ? rankNum[i - 1] : i + 1; if (rankNum[i] != null) tally[rankNum[i]] = (tally[rankNum[i]] || 0) + 1; });
    const place = (i) => (rankNum[i] == null ? "–" : tally[rankNum[i]] > 1 ? `T${rankNum[i]}` : String(rankNum[i]));
    const hasScore = SC.rows.size > 0 || !!SC.cards;
    const heads = () => [["#"], ["Player"], ...(hasScore ? [[sel.view === "event" ? "Score" : `R${lb?.round || ""} score`, "SCORE", sel.view === "event" ? "Total to par, with the official place (the live feed's official leaderboard)" : "The round's strokes, and to par (holes played so far while the round is on)", true]] : []), ...cols.map((c) => [c.label, c.key, c.tip, c.lower]), ...(sel.view === "event" && isOn("RDS") ? [["RDS"]] : [])].map(([label, key, tip, lower]) => {
      const on = key && key === sortKey;
      const short = { TOTAL: "Total", OTT: "OTT", APP: "APP", ARG: "ARG", PUTT: "PUTT", T2G: "T2G" }[key]; // (update 284: short headings on a phone)
      const th = el("th", { title: tip || (short ? label : null), class: key ? "lv-sort" : null, "aria-sort": on ? (sortDir < 0 ? "descending" : "ascending") : null, tabindex: key ? "0" : null }, [...(short ? [el("span", { class: "lv-h-full" }, label), el("span", { class: "lv-h-short" }, short)] : [label]), on ? el("span", { class: "lv-arrow", "aria-hidden": "true" }, sortDir < 0 ? " ▼" : " ▲") : null]);
      if (key) {
        const go = () => { if (sortKey === key) sortDir *= -1; else { sortKey = key; sortDir = lower ? 1 : -1; } drawBoard(); };
        th.addEventListener("click", go);
        th.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
      }
      return th;
    });
    // (update 561) while a round is being played: "thru N" for those on the course, "Finished" for those done with it,
    // nothing for those who haven't started (no numbers for it yet)
    const liveNow = rows.some((r) => r.thru != null);
    const hasNums = (r) => cols.some((c) => (c.id ? r.x?.[c.id]?.v != null || (r.x?.[c.id]?.d != null && r.x[c.id].d !== "\u2013") : r[c.key]?.[k] != null));
    const doneNow = (r) => liveNow && r.thru == null && (sel.view === "event" ? Number(r.rounds || 0) >= Number(lb?.round || 0) && Number(lb?.round || 0) > 0 : hasNums(r));
    const rowOf = (r, i) => {
      const cells = cols.map((c) => {
        let v, cls, title = null;
        if (c.id) {
          const e = r.x?.[c.id];
          v = e?.d ?? "–"; cls = "lv-ex";
          if (lowSample(c.id, e)) { v = `${v}*`; cls += " lv-few"; title = `Fewer than ${MIN_N[k]} attempts: not ranked or sorted`; } // (update 289: a *, explained in How to read this)
        } else { const n = r[c.key]?.[k]; v = fmt(n); cls = tone(n); }
        const rt = showRanks ? rankText(c.key, r.player_id) : null;
        return el("td", { class: cls, title }, [el("span", { class: "lv-v" }, v), rt ? el("small", { class: "lv-rk" }, rt) : null]);
      });
      const fav = isFav(r.name);
      const star = el("button", { type: "button", class: `lv-star${fav ? " on" : ""}`, "aria-pressed": String(fav), "aria-label": `${fav ? "Remove" : "Add"} ${r.name} ${fav ? "from" : "to"} favorites`, title: fav ? "Favorite (tap to remove)" : "Add to favorites" }, fav ? "\u2605" : "\u2606");
      star.addEventListener("click", (e) => { e.stopPropagation(); toggleFav(r.name); drawBoard(); });
      const so = hasScore ? scoreOf(r) : null, scoreTd = !hasScore ? null : sel.view === "event"
        ? el("td", { class: "lv-score", title: so.pos ? `Official place: ${so.pos}` : null }, [el("span", { class: "lv-v" }, tpTxt(so.total)), so.pos ? el("small", { class: "lv-rk" }, so.pos) : null])
        : el("td", { class: "lv-score" }, so.rd ? [el("span", { class: "lv-v" }, so.rd.holes === 18 ? String(so.rd.strokes) : tpTxt(so.rd.toPar)), el("small", { class: "lv-rk" }, so.rd.holes === 18 ? tpTxt(so.rd.toPar) : `thru ${so.rd.holes}`)] : el("span", { class: "lv-v" }, "\u2013"));
      const tr = el("tr", { class: sel.player?.player_id === r.player_id ? "sel" : null, dataset: { id: r.player_id } }, [el("td", { class: "lv-pos" }, place(i)), el("td", { title: r.thru != null ? `${r.name}: round ${r.thru_round || lb.round} in progress, thru ${r.thru}` : r.name }, [star, el("span", { class: "lv-nm-full" }, r.name), el("span", { class: "lv-nm-short" }, shortName(r.name)), r.thru != null ? el("small", { class: "lv-thru" }, `thru ${r.thru}`) : doneNow(r) ? el("small", { class: "lv-thru lv-done" }, "Finished") : null]), scoreTd, ...cells, sel.view === "event" && isOn("RDS") ? el("td", { class: "muted" }, String(r.rounds ?? "–")) : null]);
      tr.addEventListener("click", () => pick({ player_id: r.player_id, name: r.name }));
      return tr;
    };
    // (update 292) Favorites: the starred players' rows (update 556: not the Watchlist's), copied into a table above
    // the leaderboard, in the same order and with the same places and ranks
    const favs = rows.map((r, i) => [r, i]).filter(([r]) => isFav(r.name));
    mount(favWrap, favs.length ? [el("p", { class: "cmp-chip-gt lv-fav-h" }, `Favorites (${favs.length})`),
      el("div", { class: "lv-board lv-favboard" }, el("table", { class: "lv-table" }, [el("thead", {}, el("tr", {}, heads())), el("tbody", {}, favs.map(([r, i]) => rowOf(r, i)))]))] : null);
    favWrap.hidden = !favs.length;
    mount(boardWrap, el("table", { class: "lv-table" }, [el("thead", {}, el("tr", {}, heads())), el("tbody", {}, rows.map(rowOf))]));
    fitTable();
    boardWrap.scrollTop = keepTop; boardWrap.scrollLeft = keepLeft;
    const s = boardWrap.querySelector("tr.sel");
    if (scrollToSel && s) { const rr = s.getBoundingClientRect(), wr = boardWrap.getBoundingClientRect(); boardWrap.scrollTop += rr.top - wr.top - boardWrap.clientHeight / 2 + rr.height / 2; }
  }

  // ------------------------------------------------------------------ search and the player card
  function drawResults() {
    const toks = norm(q).split(/\s+/).filter(Boolean);
    if (!toks.length) { mount(results, null); return; }
    const inEvent = new Set(sel.t ? sel.t.players.keys() : []);
    const pool = sel.t?.api ? apiPlayers.map((p) => ({ key: String(p.player_id), name: p.name })) : field; // (update 264)
    const hits = pool.filter((p) => { const w = norm(p.name).split(" "); return toks.every((t) => w.some((x) => x.startsWith(t))); })
      .sort((a, b) => Number(inEvent.has(b.key)) - Number(inEvent.has(a.key)) || a.name.localeCompare(b.name)).slice(0, 8);
    mount(results, hits.length ? hits.map((p) => { const b = el("button", { type: "button" }, [el("span", {}, p.name), el("small", { class: "muted" }, inEvent.has(p.key) ? "in this event" : "not in this event")]); b.addEventListener("click", () => pick({ player_id: p.key, name: p.name })); return el("li", {}, b); })
      : el("li", { class: "muted small lv-none" }, "No player by that name."));
  }
  searchIn.addEventListener("input", () => { q = searchIn.value; drawResults(); });
  function pick(p) {
    sel.player = p; q = ""; searchIn.value = ""; searchIn.blur(); drawResults();
    drawBoard(true); drawPlayer();
    // (update 287) bring the top of the player's card into view, just under the pinned header (not past it)
    if (window.innerWidth < 900) requestAnimationFrame(() => {
      const rail = document.querySelector(".rail"), pinned = rail && ["sticky", "fixed"].includes(getComputedStyle(rail).position) ? Math.max(0, rail.getBoundingClientRect().bottom) : 0;
      window.scrollTo({ top: Math.max(0, window.scrollY + playerBox.getBoundingClientRect().top - pinned - 12), behavior: "smooth" });
    });
  }
  function drawPlayer() {
    if (!sel.player) { mount(playerBox, el("p", { class: "muted small lv-hint" }, "Search for a player, or tap a row on the leaderboard.")); return; }
    const row = lb ? lb.rows.find((r) => r.player_id === sel.player.player_id) : null;
    const k = valKey(), pid = sel.player.player_id;
    const toBoard = el("button", { type: "button", class: "link small lv-toboard" }, "↓ Back to leaderboard");
    toBoard.addEventListener("click", () => grid.querySelector(".lv-main").scrollIntoView({ behavior: "smooth", block: "start" }));
    const close = el("button", { type: "button", class: "gx-pop-x lv-x", "aria-label": "Close" }, "✕");
    close.addEventListener("click", () => { sel.player = null; drawPlayer(); drawBoard(); });
    const top = [el("div", { class: "lv-p-top" }, [el("div", {}, [el("h2", {}, sel.player.name),
      // (update 286) the tournament on its own line; the round (and how far through it) under it
      el("p", { class: "muted small lv-p-ev" }, sel.t?.event || ""),
      el("p", { class: "muted small lv-p-rd" }, [lb?.round ? (sel.view === "event" ? `Event total · ${row?.rounds || 0} rounds` : `Round ${lb.round}`) : null, row?.thru != null ? `thru ${row.thru}` : null].filter(Boolean).join(" · "))]), close]), toBoard];
    if (!lb) { mount(playerBox, top); return; }
    if (!row) { mount(playerBox, [...top, el("p", { class: "muted lv-msg" }, "No strokes gained for this player in this round. They may not be in the field, or haven’t played it.")]); return; }
    const t = row.TOTAL?.[k], trk = rankText("TOTAL", pid);
    // (update 389) one scale for every part of the game: the right end is the best anyone in the field has in any of them,
    // the left end the worst, so a bar's length says how near the best (or worst) it is, and compares across parts
    const vals = lb.rows.flatMap((r) => SPLITS.map(([s]) => r[s]?.[k])).filter((x) => x != null && Number.isFinite(x));
    // (update 390) zero always in the middle: the gain side runs to the best, the loss side to the worst
    const hiV = Math.max(0.01, ...vals), loV = Math.min(-0.01, ...vals);
    const parts = [...top,
      // (update 286) "Strokes Gained Total", its rank under it (Tee-to-Green is in the leaderboard's columns)
      el("div", { class: "lv-total" }, [el("strong", { class: tone(t) }, fmt(t)), el("span", { class: "muted" }, ["Strokes Gained Total", trk ? el("br") : null, trk ? `Rank ${trk} of ${ranksFor("TOTAL").n}` : null])]),
      el("div", { class: "lv-splits" }, SPLITS.map(([s, label]) => {
        const v = row[s]?.[k], r = rankText(s, pid), w = v == null ? 0 : Math.min(1, v > 0 ? v / hiV : -v / -loV) * 50;
        return el("div", { class: "lv-split" }, [
          el("div", { class: "lv-split-top" }, [el("span", {}, label), el("span", {}, [el("strong", { class: tone(v) }, fmt(v)), r ? el("small", { class: "muted" }, `rank ${r}`) : null])]),
          // (update 391) the grey rail runs only as far as this part of the game's best and worst in the field
          el("div", { class: "lv-track lv-track-fit", style: (() => { const cv = lb.rows.map((x) => x[s]?.[k]).filter((x) => x != null && Number.isFinite(x)); const ch = Math.max(0, ...cv), cl = Math.min(0, ...cv); return `--rl:${(50 - Math.min(1, -cl / -loV) * 50).toFixed(2)}%;--rr:${(50 + Math.min(1, ch / hiV) * 50).toFixed(2)}%`; })(), title: `Scale: ${fmt(loV)} (the worst in the field) on the left, ${fmt(hiV)} (the best) on the right, zero in the middle; the same for every part of the game` }, el("span", { class: v > 0 ? "pos" : "neg", style: `${v > 0 ? "left" : "right"}:50%;width:${w.toFixed(2)}%` })),
        ]);
      })),
    ];
    const extras = statsMeta.filter((m) => row.x?.[m.id] && (m.default !== false || isOn(`x:${m.id}`)));
    if (extras.length) parts.push(el("div", { class: "lv-more" }, [el("p", { class: "cmp-chip-gt" }, "Stats"), ...extras.map((m) => {
      const xr = rankText(`x:${m.id}`, pid);
      return el("div", { class: "lv-stat" }, [el("span", { title: m.tip || null }, m.label), el("span", { class: "lv-stat-v" }, [el("strong", {}, row.x[m.id].d), xr ? el("small", { class: "muted" }, `rank ${xr}`) : null])]);
    })]));
    mount(playerBox, parts);
    requestAnimationFrame(fitHeight); // (update 288)
  }

  // ------------------------------------------------------------------ loading
  async function refresh() {
    roundBox.hidden = grid.hidden = !sel.t; // (update 285: they show once a tournament is picked)
    if (!sel.t) { stopEvent?.(); stopEvent = null; watchedRel = null; file = null; lb = null; drawTours(); drawHead(); return; }
    const t = sel.t, id = ++reqId;
    drawTours(); drawHead();
    // (update 264) an API tournament: its file (and watch it, so a new half-hour update shows by itself)
    if (t.api) {
      if (watchedRel !== t.api.path) { stopEvent?.(); watchedRel = t.api.path; let first = true; stopEvent = watchLiveFile(t.api.path, (m) => { if (first) { first = false; return; } if (m && sel.t?.api?.path === t.api.path) { t.file = null; t.entry = m; refresh(); } }); }
      if (!t.file) {
        loadErr = ""; mount(boardWrap, el("p", { class: "muted lv-msg ta-loading" }, "Loading the live data\u2026"));
        try {
          const b = await liveFile(t.api.path, t.entry || null);
          if (id !== reqId) return;
          t.file = b ? boardFromApi(b, apiOverrides) : { rounds: {}, event: { rows: [] }, latest_round: null, meta: [], warnings: null };
          if (!t.file.latest_round) t.file.note = NOTES[t.api.reason] || "No strokes gained for this tournament yet.";
          t.players = new Map((t.file.event.rows.length ? t.file.event.rows : Object.values(t.file.rounds).at(-1)?.rows || []).map((r) => [r.player_id, { name: r.name }]));
          t.roundNos = new Set(Object.keys(t.file.rounds));
          drawTours();
        } catch (err) { if (id !== reqId) return; loadErr = err.message || "Couldn\u2019t load the live data."; file = null; lb = null; drawRounds(""); drawBoard(); return; }
      }
    } else { stopEvent?.(); stopEvent = null; watchedRel = null; }
    loadErr = "";
    file = t.api ? t.file : board(t);
    statsMeta = file.meta || file.stats.map((k) => { const d = statDef(k); return { id: k, label: d.label, group: GROUP[k] || "More Stats", tip: d.help || "", lower: d.higher === false, rank: d.higher != null, counts: !!(d.pct || k === "prox"), default: ON.has(k) }; });
    metaById = Object.fromEntries(statsMeta.map((m) => [m.id, m]));
    const vk = t.api ? "colsApi3" : "cols4"; if (vk !== curVis) { curVis = vk; visible = ls.get(vk, null); }
    warnBar.hidden = !(file.warnings && file.warnings.length);
    // (update 263) opening a tournament: a final one on the Event (the whole tournament), one in progress on its latest round
    let view = sel.view;
    if (view === "latest") sel.auto = true; // (picked for them: a new upload moves it on; a tab they tap stays)
    if (view === "latest") view = statusOf(t) === "final" && file.event?.rows?.length ? "event" : file.latest_round ? String(file.latest_round) : "event";
    sel.view = view;
    let d = view === "event" ? file.event : file.rounds[view];
    if (!d || !d.rows?.length) d = { round: null, rows: [], note: file.note || "No data for this round yet." };
    lb = d; ranksCache = {};
    drawRounds(view); autoPick();
    drawTools(); drawPicker(); drawBoard(); drawPlayer();
  }
  /* (update 1036) open on the header's player (the chip), or on a player looking at their own portal: once per tournament, and
     not again after it's closed there. Matched by name (accents, dots and Jr. ignored). */
  let autoFor = null;
  const lvNm = (x) => norm(String(x || "").replace(/\s*\(.*\)\s*$/, "")).replace(/\b(jr|sr|ii|iii|iv)\b/g, "").replace(/\s+/g, " ").trim();
  const wantName = () => { const c = currentPlayer(); if (c?.label) return c.label; const st = getState(); return !st.isAdmin && !st.isTeam ? st.profile?.name || st.user?.displayName || null : null; };
  function autoPick(force) {
    const id = sel.t ? `${sel.t.tour}|${sel.t.event}|${sel.t.year}` : null, nm = lvNm(wantName());
    if (!id || !nm || !lb?.rows?.length || (!force && (autoFor === id || sel.player))) return;
    const r = lb.rows.find((x) => lvNm(x.name) === nm); if (!r) return;
    autoFor = id; sel.player = { player_id: r.player_id, name: r.name };
  }
  { const off = onCurrent(() => { if (!root.isConnected) { off(); return; } const had = sel.player; sel.player = null; autoPick(true); if (!sel.player) sel.player = had; drawBoard(); drawPlayer(); }); }
  /** (update 264) The tournaments: the API's current ones, then the uploaded ones (one in both shows the API's), by tour. */
  function rebuild() {
    // (update 301) just the PGA Tour API's tournaments that are on now (or about to start), and a finished one for
    // 48 hours after its final round (update 363; it was a day); no archived (uploaded) tournaments
    const dayAfter = (e) => { const end = new Date(`${String(e.end || e.start || "").slice(0, 10)}T23:59:59`); return Number.isNaN(end.getTime()) ? false : Date.now() <= end.getTime() + 2 * 864e5; };
    events = apiEvents.filter((e) => statusOf(e) !== "final" || dayAfter(e))
      .sort((a, b) => (statusOf(a) === "live" ? 0 : 1) - (statusOf(b) === "live" ? 0 : 1) || String(b.end || b.start || "").localeCompare(String(a.end || a.start || "")));
    const byTour = new Map([["PGA TOUR", []], ["Korn Ferry Tour", []]]); // (both tours' pills always show)
    for (const e of events) { const k = famOf(e.tour) === "pga" ? "PGA TOUR" : famOf(e.tour) === "kft" ? "Korn Ferry Tour" : e.tour; e.tour = k; (byTour.get(k) || byTour.set(k, []).get(k)).push(e); }
    tours = [...byTour].map(([tour, evs]) => ({ tour, events: evs }));
    loadErr = "";
    if (!events.length) { sel.t = null; sel.tour = sel.tour || tours[0].tour; refresh(); return; }
    loadErr = "";
    // stay on the same tournament (or tour) when the data is refreshed
    const sameTour = tours.find((t) => famOf(t.tour) === famOf(sel.t?.tour || sel.tour || ""));
    // (update 284) until you pick one yourself, it opens on what's live (the PGA TOUR first), even if the uploaded
    // tournaments arrive before the API's
    const liveTour = tours.find((t) => t.events.some((e) => statusOf(e) === "live")) || tours.find((t) => t.events.length);
    const tour = !sel.chosen ? liveTour || tours[0] : sameTour || tours[0];
    const keep = !sel.chosen ? firstOf(tour) : (sel.t && events.find((e) => e.id === sel.t.id)) || firstOf(tour);
    if (sel.auto || !keep || keep.id !== sel.t?.id) sel.view = "latest"; // (update 263: keep up with a new round)
    sel.tour = tour.tour; sel.t = keep || null;
    refresh();
  }
  function useField(f) { field = f; uploadEvents = tournaments(field); rebuild(); }
  /** (update 264) The API's current tournaments (current.json), its stat names and players. */
  async function useApi(entry) {
    if (!entry) { if (apiEvents.length || !apiSeen) { apiEvents = []; apiSeen = false; rebuild(); } return; }
    try {
      const [cur, metaList, players] = await Promise.all([liveFile("current.json", entry), liveFile("stats_meta.json").catch(() => null), liveFile("players.json").catch(() => null)]);
      apiOverrides = Object.fromEntries((metaList || []).map((m) => [m.id, m]));
      apiPlayers = players || [];
      const old = new Map(apiEvents.map((e) => [e.id, e]));
      apiEvents = (cur?.tours || []).filter((x) => x.path && (x.has_data || x.status === "live")).map((x) => {
        const id = `api|${x.tour}|${x.year}-${x.t_num}`, prev = old.get(id);
        return Object.assign(prev || { id, players: new Map(), roundNos: new Set() }, { api: x, tour: x.label || x.tour, event: x.name, year: String(x.year), course: null, start: x.start, end: x.end || x.start });
      });
      apiSeen = true;
      rebuild();
    } catch (err) { console.warn("Live data:", err); }
  }

  // (update 1000) nothing on: the tour's next event from the schedule the live-feed function saves (schedule.json), so an
  // empty feed between events says when it comes back
  let sched = null;
  liveFile("schedule.json").then((x) => { sched = x; if (root.isConnected) drawTours(); }).catch(() => {});
  function nextLine(tourName) {
    const code = famOf(tourName || "PGA TOUR") === "kft" ? "H" : "R", today = new Date().toISOString().slice(0, 10);
    const nx = (sched?.tours?.[code] || []).filter((r) => r.start && r.start >= today && r.name).sort((p, q) => p.start.localeCompare(q.start))[0];
    return nx ? el("span", { class: "lv-tour-s muted" }, `Next: ${nx.name}, starts ${dayTxt(nx.start)}${nx.course ? ` \u00b7 ${nx.course}` : ""}. It shows here once it starts.`) : null;
  }
  // (update 1000) before it starts: the field (fields.json, saved by the live feed for events starting within 3 weeks)
  let fieldsF = null, fq = "";
  liveFile("fields.json").then((x) => { fieldsF = x; if (root.isConnected) drawTours(); }).catch(() => {});
  function nextField(tourName) {
    const code = famOf(tourName || "PGA TOUR") === "kft" ? "H" : "R", today = new Date().toISOString().slice(0, 10);
    const ev = Object.values(fieldsF?.tours?.[code] || {}).filter((e) => (e.end || e.start || "") >= today && e.players?.length).sort((p, q) => String(p.start).localeCompare(String(q.start)))[0];
    if (!ev) return null;
    const ppl = [...ev.players].sort((a, b) => Number(isFav(b.name)) - Number(isFav(a.name)) || String(a.name).split(" ").slice(-1)[0].localeCompare(String(b.name).split(" ").slice(-1)[0]) || a.name.localeCompare(b.name));
    const list = el("ul", { class: "lv-field-list" });
    const fill = () => {
      const toks = norm(fq).split(/\s+/).filter(Boolean);
      const hits = ppl.filter((p) => { const w = norm(p.name).split(" "); return toks.every((t) => w.some((x) => x.startsWith(t))); });
      mount(list, hits.length ? hits.map((p) => {
        const fav = isFav(p.name), star = el("button", { type: "button", class: `lv-star${fav ? " on" : ""}`, "aria-pressed": String(fav), "aria-label": `${fav ? "Remove" : "Add"} ${p.name} ${fav ? "from" : "to"} favorites` }, fav ? "\u2605" : "\u2606");
        star.addEventListener("click", () => { toggleFav(p.name); drawTours(); });
        return el("li", {}, [star, el("span", {}, p.name)]);
      }) : el("li", { class: "muted small" }, "No one by that name in the field."));
    };
    const q = el("input", { type: "search", class: "lv-field-q", placeholder: "Search the field\u2026", autocomplete: "off", "aria-label": "Search the field", value: fq });
    q.addEventListener("input", () => { fq = q.value; fill(); });
    fill();
    const favN = ppl.filter((p) => isFav(p.name)).length;
    return el("section", { class: "lv-field" }, [
      el("h3", { class: "lv-field-h" }, `The field: ${ev.name}`),
      el("p", { class: "muted small" }, `${ev.players.length} players${favN ? `, ${favN} of your favorites (listed first)` : ""}. Starts ${dayTxt(ev.start)}${ev.course ? ` \u00b7 ${ev.course}` : ""}. The leaderboard shows once round 1 starts. Tap \u2606 to add a favorite.`),
      q, list]);
  }
  drawHead(); drawTools(); drawPlayer();
  const stopApi = watchLiveFile("current.json", (m) => { if (!root.isConnected) { stopApi?.(); return; } useApi(m); }); // (update 264)
  const stop = watchNewestDataset(async (ds) => {
    if (!root.isConnected) { stop?.(); return; }
    if (!ds) { uploadEvents = []; rebuild(); return; }
    const v = `${ds.id}|${ds.uploadedAt?.toMillis?.() ?? ""}`;
    if (v === version) return;
    version = v; uploadedAt = ds.uploadedAt?.toMillis?.() ?? null; loadErr = "";
    try { const f = await fieldOf(ds); if (version !== v) return; useField(f); }
    catch (err) { console.error(err); if (!apiEvents.length) { loadErr = "Couldn\u2019t load the latest data. Try again in a moment."; drawBoard(); } }
  });
  const onResize = () => { clearTimeout(onResize.t); onResize.t = setTimeout(fitTable, 120); };
  window.addEventListener("resize", onResize);
  const stopAll = () => { clearInterval(tick); window.removeEventListener("resize", onResize); stop?.(); stopApi?.(); stopEvent?.(); };
  const tick = setInterval(() => { if (!root.isConnected) stopAll(); else drawMeta(); }, 60000);
  document.fonts?.ready?.then(fitTable);
  return stopAll;
}
