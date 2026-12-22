// (update 258) Callie: the portal's assistant (the robot in the header). Ask anything about a player's data.
// (update 259) Callie doesn't have the AI write answers any more. The AI service only READS the question into a plan
// (who, what, which period, how to split it, a ranking across the field, or a comparison), on the small model (a few
// hundredths of a cent a question); when it's not there or out of budget, the same is read here, for free. The
// portal then works out the answer from the data itself and shows the findings: a sentence or two and a table.
//   intent "player":  one to three players' numbers, by season, event, round, part of the game, distance, lie or club
//   intent "field":   who leads (or trails) a tour in strokes gained or a stat, over a period, with enough rounds
//   intent "compare": set up in Compare (the plan goes with it, so there's no second AI call)
import { tieAt } from "./rankTie.js"; // (update 1398: one tie rule for every rank)
import { el, mount, analystAllowed, siteLinks, statsViewHref, learnedHeadings, goToSection } from "./ui.js";
import { getState } from "./auth.js";
import { effectiveTeam } from "./preview.js";
import { teamLabels, plainName } from "./names.js";
import { readAsk, productGroups, matchEvents } from "./compareAsk.js";
import { isStrategyQ, isPinReply, isStratReply, clearStratAsk, resetStrategy, answerStrategy, readCard, spoken, STRAT_Q } from "./calRead.js"; // (update 589) Cal's Read: the hole strategy
import { CATEGORIES, statRounds, statAgg, statDef, fmtStat, distLead } from "./sg.js";

/* (update 1398) a place in a best-first list with ties as shown: from the top, or (order "worst") from the bottom */
const placeIn = (all, at, shown, worst = false) => (at < 0 ? null : worst ? tieAt([...all].reverse(), all.length - 1 - at, (x) => x.v, shown) : tieAt(all, at, (x) => x.v, shown));

// (update 313) a player, or a caddie / coach with just one player: the greeting talks about "your data"
const oneData = () => { const st = getState(); return !st.isAdmin && (!st.isTeam || Object.keys(st.teamAccess || {}).length === 1); };

const MAX_PLAYERS = 3;
const chat = []; // [{ who: "me" | "callie", text, table?, note?, err? }] (kept while the portal is open)
let editing = -1; // (update 599) the index in chat of the question being edited (-1: none)
let pending = null; // (update 261) Callie asked which range: { plan, ps, missing, options }
let lastPlayers = [], busy = false, panel = null, playersP = null, exList = [];
// (update 956) Cal the caddie (caddie.js): the round in progress run by talking; answers said out loud when you used your voice
let askVoice = false, onCourse = null;
const quickW = (p) => Promise.race([Promise.resolve(p).catch((e) => console.warn("caddie save", e)), new Promise((r) => setTimeout(r, 1500))]); // (no signal: saved on the phone, sent later)
function caddieDeps() {
  return {
    getRound: async () => (await currentRound().catch(() => null))?.cur || null,
    listRounds: async () => { const { getState } = await import("./auth.js"), st = getState(); const { myEntryKey } = await import("./views/dataEntry.js"), { watchMyRounds } = await import("./rounds.js");
      return new Promise((res) => { let un = null, done = false; const end = (l) => { if (done) return; done = true; try { un?.(); } catch { /* */ } res(l || []); }; un = watchMyRounds(st, myEntryKey(st), (l) => { if (l.length) end(l); }); setTimeout(() => end([]), 4000); }); },
    getBag: async () => { const { getState } = await import("./auth.js"), st = getState(), B = await import("./bag.js"); const clubs = await B.getBag(await B.myBagUid(st).catch(() => st.user?.uid)).catch(() => []); return (clubs || []).map((c) => ({ id: c.id || null, label: B.clubLabel(c), model: B.clubMake(c), cat: c.cat, type: c.type, yards: Number(c.yards) || null })).filter((c) => c.label); },
    saveHole: async (pk, id, n, st) => { const m = await import("./rounds.js"); await quickW(m.saveHole(pk, id, n, st)); },
    saveQuickHole: async (pk, id, n, q) => { const m = await import("./rounds.js"); await quickW(m.saveQuickHole(pk, id, n, q)); },
    updateRound: async (pk, id, f) => { const m = await import("./rounds.js"); await quickW(m.updateRound(pk, id, f)); },
    // (update 957) the round page on screen: what's typed there saved first; then it shows the hole Cal changed (the save
    // itself comes back from the database and redraws the card at once)
    beforeSave: async () => { const P = window.__calRoundPage; if (P && window.__calShotPage === P.tok) await P.flush().catch(() => {}); },
    // (update 1319) not on that round's page: it opens, on that hole (Data Entry reads cal.hole when it opens)
    show: async (r, n) => { const P = window.__calRoundPage; if (P && window.__calShotPage === P.tok && P.id === r.id) { P.show(n); return; }
      if (!r?.id || !n) return;
      try { sessionStorage.setItem("cal.hole", JSON.stringify({ round: r.id, n, at: Date.now() })); } catch { /* */ }
      let pk = r.playerKey; if (!pk) { try { const { getState } = await import("./auth.js"), { myEntryKey } = await import("./views/dataEntry.js"); pk = myEntryKey(getState()); } catch { return; } }
      const href = `#/entry/${encodeURIComponent(pk)}/${r.id}`; if (location.hash !== href) location.hash = href; },
  };
}
async function caddieTry(q, hole = null, shotsOnly = false) {
  try { const C = await import("./caddie.js"); const r = await C.caddieAnswer(q, { ...caddieDeps(), hole, shotsOnly }); /* (update 1448) hole: the round page's mic, the hole on screen */ if (r) { try { localStorage.setItem("ta.calUsed", "true"); } catch { /* */ } } return r; } catch (e) { console.warn("caddie", e); return null; } // (update 957: used once: no more nudges)
}
async function say(text) { if (!text) return; try { (await import("./caddie.js")).speak(text); } catch { /* */ } }
const roundsCache = new Map(); // player key → their rounds (full detail)

/* ---------------------------------------------------------------- what can be asked about */
const SG_METRICS = { sg_total: [null, "SG: Total"], sg_ott: ["OTT", "SG: Off-the-Tee"], sg_app: ["APP", "SG: Approach"], sg_arg: ["ARG", "SG: Around-the-Green"], sg_putt: ["PUTT", "SG: Putting"], sg_t2g: ["T2G", "SG: Tee-to-Green"] };
const STAT_KEYS = ["scoring", "par3", "par4", "par5", "eagles", "birdiesRd", "parsRd", "bogeysRd", "dblBogeysRd", "birdie", "parOrBetter", "bogey", "gir", "scramble", "putts", "fwy", "drive", "ballSpeed", "hitGreen", "pinHigh", "onLine", "prox", "ud", "make", "goodLag", "threePutt"];
const metricOf = (key) => {
  if (SG_METRICS[key]) { const [cat, label] = SG_METRICS[key]; return { key, sg: true, cat, label, higher: true }; }
  if (STAT_KEYS.includes(key)) { const d = statDef(key); return { key, sg: false, label: d.label, higher: d.higher, def: d }; }
  return null;
};
const PART_OF = { OTT: "sg_ott", APP: "sg_app", ARG: "sg_arg", PUTT: "sg_putt" };
const BREAKDOWNS = ["season", "event", "round", "category", "distance", "lie", "club", "ball"];

function playersYouCanSee() {
  return (playersP ||= (async () => {
    const state = getState(), team = effectiveTeam(state), pc = window.__previewClient;
    if (pc?.key) return [[pc.key, plainName(pc.label || pc.key)]];
    if (state.isAdmin && !team.preview) {
      try { return [...(await (await import("./store.js")).adminAllClients()).labels].map(([k, l]) => [k, plainName(l)]); } catch { return []; }
    }
    if (team.isTeam) return [...teamLabels(team.teamAccess)];
    return state.profile?.clientKey ? [[state.profile.clientKey, state.profile.name || "Me"]] : [];
  })());
}
function roundsOf(key, label) {
  if (!roundsCache.has(key)) {
    roundsCache.set(key, (async () => {
      const { loadSource } = await import("./reportGen.js");
      const res = await loadSource("tour", key, label, { detail: false });
      return res?.me?.rounds || [];
    })().catch(() => []));
  }
  return roundsCache.get(key);
}

/* ---------------------------------------------------------------- reading a question here (free; also the fallback) */
const PRONOUN = /\b(he|his|him|she|her|they|their|them)\b/i;
function readLocal(question, list) {
  const t = question.toLowerCase();
  const players = readAsk(question, { players: list }).players.map((p) => p.label);
  const ra = readAsk(question, { players: [], maxYear: new Date().getFullYear() });
  const has = (re) => re.test(t);
  let metric = null;
  for (const [re, k] of [[/\bputt(s|ing|er)?\b|\bon the greens?\b/, "sg_putt"], [/\bapproach|iron play|irons?\b/, "sg_app"], [/\baround[- ]the[- ]green|short game|chipping|pitching|bunker/, "sg_arg"],
    [/\btee[- ]to[- ]green|ball[- ]?strik/, "sg_t2g"], [/\boff[- ]the[- ]tee|\bdriving\b(?! distance)|\bdriver\b|tee shots?/, "sg_ott"]]) if (has(re)) { metric = k; break; }
  for (const [re, k] of [[/ball ?speed|swing speed|\bspeed\b/, "ballSpeed"], [/driving distance|longest|how far|distance off the tee/, "drive"], [/fairways?( hit)?|driving accuracy|most accurate/, "fwy"], [/greens in regulation|\bgir\b/, "gir"],
    [/proximity|closest to the (hole|pin)/, "prox"], [/scrambl/, "scramble"], [/up[- ]and[- ]down/, "ud"], [/3[- ]putt|three[- ]putt/, "threePutt"], [/putts per round|putts per round|fewest putts/, "putts"],
    [/birdies?/, "birdiesRd"], [/bogeys? (avoid|free)|bogey avoidance/, "bogey"], [/double bogey/, "dblBogeysRd"], [/\bbogeys?\b/, "bogeysRd"], [/eagles?/, "eagles"], [/scoring average|scoring avg|lowest scor/, "scoring"]])
    if (has(re)) { metric = k; break; }
  if (!metric && has(/\b(overall|best player|total|strokes gained)\b/)) metric = "sg_total";
  const breakdown = has(/\b(where|which part|what part)\b.*\b(lose|gain|lost|gained|strength|weak)|\bby category|parts? of (his|her|their|the) game\b/) ? "category"
    : has(/\bby distance|\bfrom \d+|\bdistances?\b|\byards?\b|\bfeet\b|\bft\b/) ? "distance" : has(/\bby lie|\blies?\b|\brough\b|\bfairway lie|\bsand\b/) ? "lie"
    : has(/\bballs?\b(?! ?speed)/) && has(/\b(which|what|best|worked|model|brand)\b/) ? "ball"
    : has(/\b(models?|brands?|clubs?|equipment|gear|heads?|shafts?|which (driver|putter|irons?|wedges?|woods?|hybrids?)|what (driver|putter|irons?|wedges?|woods?|hybrids?)|(driver|putter|iron|wedge|wood|hybrid)s? (worked|works|was|is|did|does|performed|best))\b/) ? "club"
    : has(/\b(tournament|event)s?\b/) ? "event" : has(/\brounds?\b/) && has(/\b(best|worst|lowest|highest)\b/) && !ra.last ? "round"
    : has(/\b(year by year|by season|each season|every season|by year|each year)\b/) ? "season" : null;
  // (update 260) a distance or a lie to narrow to: "inside 10 ft", "from 150-200 yards", "outside 20 feet", "from the rough"
  const U = "(ft|feet|foot|'|yds?|yards?)";
  const unitOf = (u) => (/^(ft|feet|foot|')$/.test(u) ? "ft" : "yds");
  let distance = null;
  const rg = new RegExp(`\\b(?:from\\s+|between\\s+)?(\\d+)\\s*(?:-|to|and)\\s*(\\d+)\\s*${U}`).exec(t);
  const mx = new RegExp(`\\b(?:inside|within|under|less than|shorter than|closer than|in)\\s+(\\d+)\\s*${U}`).exec(t);
  const mn = new RegExp(`\\b(?:outside|over|beyond|more than|longer than|further than|from beyond|past)\\s+(\\d+)\\s*${U}`).exec(t);
  if (rg) distance = { min: Number(rg[1]), max: Number(rg[2]), unit: unitOf(rg[3]) };
  else if (mx) distance = { min: null, max: Number(mx[1]), unit: unitOf(mx[2]) };
  else if (mn) distance = { min: Number(mn[1]), max: null, unit: unitOf(mn[2]) };
  const lm = /\b(?:from|out of|in|off) the (rough|fairway|sand|bunker|fringe|first cut|primary rough|intermediate rough|recovery|tee)\b/.exec(t);
  const lie = lm ? lm[1] : null;
  const part0 = distance || lie ? (metric && SG_METRICS[metric]?.[0] && !["T2G"].includes(SG_METRICS[metric][0]) ? SG_METRICS[metric][0] : has(/putt/) ? "PUTT" : has(/chip|around|short game/) ? "ARG" : has(/driv|off the tee/) ? "OTT" : distance?.unit === "ft" ? "PUTT" : "APP") : breakdown === "distance" || breakdown === "lie" || breakdown === "club" ? (metric && SG_METRICS[metric]?.[0] && SG_METRICS[metric][0] !== "T2G" ? SG_METRICS[metric][0] : has(/putt/) ? "PUTT" : has(/chip|around/) ? "ARG" : has(/driv|tee/) ? "OTT" : "APP") : null;
  const clubPart = { Driver: "OTT", Putter: "PUTT", Wedge: null, Hybrid: null, "Fairway Wood": null, Iron: null };
  const kindN = has(/\bdrivers?\b/) ? "Driver" : has(/\bputters?\b/) ? "Putter" : null;
  const part = breakdown === "club" && kindN ? clubPart[kindN] : part0;
  const period = {};
  if (ra.since) period.from = ra.since.from; else if (ra.years.length) period.years = ra.years;
  if (ra.last) period[ra.last.unit === "events" ? "last_events" : "last"] = ra.last.n;
  else if (has(/\b(lately|recently|recent form|current form)\b/)) period.last = 20;
  const compare = has(/\b(vs\.?|versus|compare[ds]?|comparing|compared|against)\b/) && !has(/\bagainst the (field|tour)\b/);
  const field = !players.length && !(PRONOUN.test(t) && lastPlayers.length) && (has(/\b(who|whose|which players?|tour|field|rank|ranks|ranked|ranking|leaders?|leads?|top \d+|everyone|anyone)\b/) || list.length > 1);
  const lim = /\btop (\d+)\b|\b(\d+) (best|worst)\b/.exec(t);
  // (update 388) which kind of club, when one is named ("what driver worked best"): its shots only, split by model
  const club = has(/\bdrivers?\b/) ? "Driver" : has(/\bputters?\b/) ? "Putter" : has(/\bwedges?\b/) ? "Wedge" : has(/\bhybrids?\b/) ? "Hybrid" : has(/\b(fairway )?woods?\b/) ? "Fairway Wood" : has(/\birons?\b/) ? "Iron" : null;
  return {
    club: breakdown === "club" ? club : null,
    intent: compare ? "compare" : field ? "field" : "player",
    players, tour: has(/korn ferry/) ? "Korn Ferry Tour" : has(/\bpga\b/) ? "PGA TOUR" : null,
    metric, period, breakdown: (distance && breakdown === "distance") || (lie && breakdown === "lie") ? null : breakdown, part, distance, lie, order: has(/\b(worst|lowest|least|bottom|weakest)\b/) && !has(/lowest scor|fewest putts/) ? "worst" : "best",
    limit: lim ? Number(lim[1] || lim[2]) : null, compare: null, unsupported: null, local: true,
  };
}
/** The AI's plan (or null when it isn't there / out of budget / unreadable). */
async function aiPlan(question, me = null) {
  const url = window.PORTAL_CONFIG?.insightsUrl;
  if (!url) return null;
  try {
    const token = await getState().user?.getIdToken?.();
    const history = chat.filter((m) => m.who === "me").slice(-3).map((m) => m.text);
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ callie: { question, history, today: new Date().toISOString().slice(0, 10), ...(me ? { me } : {}) } }) }); // (update 314: me: whose data "I / my" means)
    if (!res.ok) return null;
    const out = await res.json();
    return out?.plan && typeof out.plan === "object" ? out.plan : null;
  } catch { return null; }
}
/** A plan, checked: only what the portal can do. */
function cleanPlan(p, local) {
  const int = (v, hi = 200) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 1 && n <= hi ? n : null; };
  const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : null);
  const pr = p.period && typeof p.period === "object" ? p.period : {};
  const period = {};
  const ys = (Array.isArray(pr.years) ? pr.years : []).map(String).filter((y) => /^20\d\d$/.test(y)); if (ys.length) period.years = ys;
  if (day(pr.from)) period.from = day(pr.from); if (day(pr.to)) period.to = day(pr.to);
  if (int(pr.last, 500)) period.last = int(pr.last, 500); if (int(pr.last_events, 100)) period.last_events = int(pr.last_events, 100);
  return {
    intent: ["player", "field", "compare", "unsupported"].includes(p.intent) ? p.intent : local.intent,
    players: (Array.isArray(p.players) ? p.players : []).filter((x) => typeof x === "string" && x.trim()).slice(0, 4),
    tour: typeof p.tour === "string" && p.tour.trim() ? p.tour.trim() : null,
    metric: metricOf(p.metric) ? p.metric : null,
    period, breakdown: BREAKDOWNS.includes(p.breakdown) ? p.breakdown : null,
    part: ["OTT", "APP", "ARG", "PUTT"].includes(p.part) ? p.part : null,
    distance: (() => { const d = p.distance; if (!d || typeof d !== "object") return null; const n = (v) => (v == null || v === "" ? null : Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null); const o = { min: n(d.min), max: n(d.max), unit: /y/i.test(String(d.unit || "")) ? "yds" : "ft" }; return o.min == null && o.max == null ? null : o; })(),
    lie: typeof p.lie === "string" && p.lie.trim() ? p.lie.trim().slice(0, 40) : null,
    order: p.order === "worst" ? "worst" : "best", limit: int(p.limit, 25), min_rounds: int(p.min_rounds, 200),
    compare: p.compare && typeof p.compare === "object" && Array.isArray(p.compare.groups) && p.compare.groups.length ? p.compare : null,
    unsupported: typeof p.unsupported === "string" && p.unsupported.trim() ? p.unsupported.trim().slice(0, 300) : null,
  };
}

/* ---------------------------------------------------------------- the maths (the portal's own numbers) */
const dk = (rd) => String(rd.date || "").slice(0, 10);
const yr = (rd) => String(rd.year || dk(rd).slice(0, 4));
const evOf = (rd) => `${rd.event}|${yr(rd)}`;
const sgOf = (rd, cat) => rd.shots.reduce((t, s) => t + (!cat || s.cat === cat || (cat === "T2G" && s.cat !== "PUTT") ? s.sg || 0 : 0), 0);
const sgRds = (rs) => rs.filter((rd) => rd.shots?.length && !rd.eventLevel).sort((a, b) => dk(a).localeCompare(dk(b)) || String(a.roundNo || "").localeCompare(String(b.roundNo || "")));
const isoBack = (months) => { const d = new Date(); d.setMonth(d.getMonth() - months); return d.toISOString().slice(0, 10); };
const dateTxt = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" }) : "");
const sq = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const tourIs = (rdTour, want) => { if (!want) return true; const a = sq(rdTour), b = sq(want); return !!a && (a.includes(b) || b.includes(a) || (b.includes("korn") ? a.includes("korn") : b.includes("pga") ? a.includes("pga") && !a.includes("korn") : false)); };

/** The rounds a period means, and how to say it. defMonths: the default when none is given (null = all). */
function inPeriod(rs, period, defMonths) {
  let out = sgRds(rs), label;
  const p = period || {};
  if (p.years?.length) { out = out.filter((rd) => p.years.includes(yr(rd))); label = p.years.length === 1 ? `in ${p.years[0]}` : `in ${p.years[0]}–${p.years.at(-1)}`; }
  if (p.from || p.to) { out = out.filter((rd) => (!p.from || dk(rd) >= p.from) && (!p.to || dk(rd) <= p.to)); label = `${p.from ? `since ${dateTxt(p.from)}` : ""}${p.to ? ` to ${dateTxt(p.to)}` : ""}`.trim(); }
  if (!label && !p.last && !p.last_events && defMonths) { const from = isoBack(defMonths); out = out.filter((rd) => dk(rd) >= from); label = `over the past ${defMonths} months`; }
  if (p.last) { out = out.slice(-p.last); label = `over the last ${p.last} rounds${label ? ` (${label})` : ""}`; }
  if (p.last_events) { const evs = [...new Set(out.map(evOf))].slice(-p.last_events); out = out.filter((rd) => evs.includes(evOf(rd))); label = `over the last ${p.last_events} events`; }
  return { rounds: out, label: label || "across all their data" };
}
/* (update 260) Narrowing to a distance and/or a lie. The data's distance buckets ("<5 ft", "5-10 ft", "150-200 yds",
   "30+ ft") are read as ranges; a question's range takes every bucket that lies inside it ("inside 10 ft" = "<5 ft" + "5-10 ft"). */
function bucketRange(label) {
  const t = String(label || "").toLowerCase().replace(/\s+/g, "");
  const unit = /ft|feet|'/.test(t) ? "ft" : /yd|yard/.test(t) ? "yds" : null;
  if (!unit) return null;
  const n = [...t.matchAll(/\d+(?:\.\d+)?/g)].map((x) => Number(x[0])), k = unit === "yds" ? 3 : 1;
  if (!n.length) return null;
  if (/^(<|under|inside|lessthan)/.test(t)) return { lo: 0, hi: n[0] * k };
  if (/^(>|over|outside)/.test(t) || /\+/.test(t)) return { lo: n[0] * k, hi: Infinity };
  return n.length >= 2 ? { lo: n[0] * k, hi: n[1] * k } : null;
}
/** What to narrow shots to: { test(shot), label, part } (null = nothing to narrow); { err } when nothing in the data fits. */
function narrowFor(plan, m, rounds) {
  if (!plan.distance && !plan.lie) return null;
  const part = plan.part || (m.sg && m.cat && m.cat !== "T2G" ? m.cat : plan.distance?.unit === "ft" ? "PUTT" : "APP");
  const partName = CATEGORIES.find(([c]) => c === part)?.[1] || "";
  const seen = new Map(), lies = new Set();
  for (const rd of rounds) for (const s of rd.shots) if (s.cat === part) { if (s.dist) seen.set(s.dist, bucketRange(s.dist)); if (s.lie) lies.add(s.lie); }
  let dists = null, distTxt = "", range = "";
  if (plan.distance) {
    // (update 261) the bands that fit the question exactly; when they don't, ask which way to go (the bands inside
    // the range, or the ones that reach past it), and say the range the data really covers, not just the one asked for
    const u = plan.distance.unit, k = u === "yds" ? 3 : 1, lo = (plan.distance.min ?? 0) * k, hi = plan.distance.max == null ? Infinity : plan.distance.max * k;
    const near = (a, b) => (a === Infinity || b === Infinity ? a === b : Math.abs(a - b) < 1e-6);
    const bands = [...seen].filter(([, r]) => r).map(([d, r]) => ({ d, ...r })).sort((a, b) => a.lo - b.lo || a.hi - b.hi);
    const want = rangeTxt(lo, hi, u, k);
    const inside = bands.filter((x) => x.lo >= lo - 1e-6 && x.hi <= hi + 1e-6);
    const touch = bands.filter((x) => x.hi > lo + 1e-6 && x.lo < hi - 1e-6);
    const spanOf = (list) => ({ lo: Math.min(...list.map((x) => x.lo)), hi: Math.max(...list.map((x) => x.hi)) });
    const joined = (list) => list.every((x, i) => !i || near(x.lo, list[i - 1].hi));
    const exact = inside.length && joined(inside) && near(spanOf(inside).lo, lo) && near(spanOf(inside).hi, hi);
    if (!exact) {
      // (update 262) the choices: every run of bands in a row that reaches into the range, the closest first, by how far
      // each end is from the question's ("155-175": 160-180 is 5 + 5 off, 140-180 is 15 + 5, 140-160 is 15 + 15)
      const off = (a, b) => (a === Infinity && b === Infinity ? 0 : a === Infinity || b === Infinity ? 1e6 : Math.abs(a - b));
      const runs = [];
      for (let i = 0; i < bands.length; i++) for (let j = i; j < bands.length; j++) {
        const list = bands.slice(i, j + 1);
        if (!joined(list)) break;
        const sp = spanOf(list);
        if (!(sp.hi > lo + 1e-6 && sp.lo < hi - 1e-6)) continue; // (has to reach into the range)
        runs.push({ list, sp, score: off(sp.lo, lo) + off(sp.hi, hi) });
      }
      runs.sort((a, b) => a.score - b.score || (a.sp.hi - a.sp.lo) - (b.sp.hi - b.sp.lo));
      const opts = [];
      for (const r of runs) {
        if (opts.length === 2 || (opts.length && r.score > Math.max(runs[0].score * 3, runs[0].score + 3 * k))) break; // (a second choice only when it's nearly as close)
        const label = rangeTxt(r.sp.lo, r.sp.hi, u, k);
        if (opts.some((o) => o.label === label)) continue;
        opts.push({ label, bands: r.list.map((x) => x.d), distance: { min: r.sp.lo ? r.sp.lo / k : null, max: r.sp.hi === Infinity ? null : r.sp.hi / k, unit: u } });
      }
      void inside; void touch;
      if (!opts.length) return { err: `There\u2019s no ${partName.toLowerCase()} distance band ${want} in the data${bands.length ? `: it has ${bands.map((x) => x.d).join(", ")}` : " (it needs shot-level detail)"}.` };
      // where the bands don't line up with the question ("don't split at 150")
      const at = [lo > 0 && !bands.some((x) => near(x.lo, lo)) ? lo / k : null, hi !== Infinity && !bands.some((x) => near(x.hi, hi)) ? hi / k : null].filter((x) => x != null);
      const why = `Your data\u2019s ${partName.toLowerCase()} bands ${at.length ? `don\u2019t split at ${at.join(" or ")} ${u}` : `don\u2019t cover ${want} exactly`}`;
      const text = opts.length > 1 ? `${why}. Would you like to look at **${opts[0].label}** or **${opts[1].label}**?` : `${why}. The closest is **${opts[0].label}**. Would you like to look at that?`;
      return { ask: { text, note: `Its bands: ${bands.map((x) => x.d).join(", ")}.`, options: opts } };
    }
    const list = inside.map((x) => x.d);
    dists = new Set(list);
    range = want;
    distTxt = `${/^\d/.test(want) ? "from " : ""}${want}${list.length > 1 ? ` (${list.join(" + ")})` : !want.endsWith(list[0]) && list[0] !== want ? ` (${list[0]})` : ""}`;
  }
  let lieSet = null;
  if (plan.lie) {
    const w = sq(plan.lie).replace(/^the/, "").replace(/bunker/, "sand");
    lieSet = new Set([...lies].filter((l) => { const x = sq(l).replace(/bunker/, "sand"); return x.includes(w) || w.includes(x); }));
    if (!lieSet.size) return { err: `There\u2019s no \u201c${plan.lie}\u201d lie for ${partName.toLowerCase()} in the data${lies.size ? `: it has ${[...lies].join(", ")}` : ""}.` };
  }
  const test = (s) => s.cat === part && (!dists || dists.has(s.dist)) && (!lieSet || lieSet.has(s.lie));
  const lieTxt = lieSet ? `from the ${[...lieSet].join(" / ").toLowerCase()}` : "";
  return { test, part, partName, label: [distTxt, lieTxt].filter(Boolean).join(" "), short: [range, lieTxt].filter(Boolean).join(", ") };
}
/** (update 261) A range in the question's unit: "inside 10 ft", "160-200 yds", "20+ ft". (lo, hi in feet; k: feet per unit) */
function rangeTxt(lo, hi, u, k) {
  const f = (x) => String(Math.round((x / k) * 10) / 10);
  return lo <= 1e-6 ? (hi === Infinity ? `any distance` : `inside ${f(hi)} ${u}`) : hi === Infinity ? `${f(lo)}+ ${u}` : `${f(lo)}-${f(hi)} ${u}`;
}
/** A metric over some rounds: { v, n (rounds), w (attempts / shots), per (SG a shot, narrowed) } */
function valueOf(rs, m, nar = null) {
  if (m.sg) {
    const r = rs.filter((rd) => rd.shots.length);
    if (!nar) return { v: r.length ? r.reduce((t, rd) => t + sgOf(rd, m.cat), 0) / r.length : null, n: r.length };
    let sg = 0, w = 0;
    for (const rd of r) for (const sh of rd.shots) if (nar.test(sh)) { sg += sh.sg || 0; w += sh.w || 1; }
    return { v: r.length && w ? sg / r.length : null, n: r.length, w: Math.round(w), per: w ? sg / w : null };
  }
  if (!nar) { const a = statAgg(statRounds(rs, m.key)); return { v: a.value, n: a.rounds, w: a.w }; }
  const rs2 = rs.map((rd) => ({ ...rd, obs: (rd.obs || []).filter((o) => o.k === m.key && nar.test(o)) }));
  const a = statAgg(statRounds(rs2, m.key), true);
  return { v: a.value, n: a.rounds, w: a.w };
}
const fmtM = (m, v) => { if (v == null) return "\u2014"; if (!m.sg) return fmtStat(m.def, v); const r = Math.round(v * 100) / 100; return `${r > 0 ? "+" : r < 0 ? "\u2212" : ""}${Math.abs(r).toFixed(2)}`; };
const better = (m, order) => { const hi = m.higher !== false; return order === "worst" ? !hi : hi; }; // true: sort highest first
const ordinal = (n) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`; };
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** Every player in the field with a value for a metric over a period on a tour, best first (by the metric's direction). */
async function fieldTable(plan, m) {
  const { currentField, currentFieldDetail } = await import("./fieldSummary.js");
  // (update 260) narrowed to a distance or a lie: the field's shot detail (the summary only has each part of the game)
  const narrowed = !!(plan.distance || plan.lie);
  const cur = narrowed ? await currentFieldDetail() : await currentField();
  if (narrowed && !cur?.field) return { err: { nofile: "There\u2019s no field data to rank yet (it comes with an uploaded stats file).", paused: "The field\u2019s shot detail is switched off right now (the monthly storage budget was reached), so I can\u2019t rank by distance or lie until it\u2019s back on.", stale: "The field\u2019s shot detail is from an older upload. It\u2019s rebuilt when an admin uses Rebuild rankings on Upload Data; then I can rank by distance or lie." }[cur?.why] || "The field\u2019s shot detail (distances and lies) hasn\u2019t been built yet. It\u2019s built when an admin uses Rebuild rankings on Upload Data; then I can rank by distance or lie." };
  if (!cur?.field?.length) return { err: "There’s no field data to rank yet (it comes with an uploaded stats file)." };
  const nar = narrowed ? narrowFor(plan, m, cur.field.slice(0, 200).flatMap((p) => p.rounds.slice(-60))) : null;
  if (nar?.err) return { err: nar.err };
  if (nar?.ask) return { ask: nar.ask }; // (update 261)
  // the tour: as asked, else the one with the most rounds
  const count = new Map();
  for (const p of cur.field) for (const rd of p.rounds) if (rd.tour) count.set(rd.tour, (count.get(rd.tour) || 0) + 1);
  const tours = [...count].sort((a, b) => b[1] - a[1]).map(([t]) => t);
  const tour = plan.tour ? tours.find((t) => tourIs(t, plan.tour)) || null : tours[0] || null;
  if (plan.tour && !tour) return { err: `There’s no ${plan.tour} data in the latest file${tours.length ? ` (it has ${tours.join(" and ")})` : ""}.` };
  let label = "";
  const rows = [];
  for (const p of cur.field) {
    const mine = p.rounds.filter((rd) => !tour || tourIs(rd.tour, tour));
    const per = inPeriod(mine, plan.period, 12);
    label = per.label;
    if (!per.rounds.length) continue;
    const x = valueOf(per.rounds, m, nar);
    if (x.v == null) continue;
    rows.push({ key: p.key, name: p.name, ...x });
  }
  if (!rows.length) return { err: `No one has ${m.label} ${label} on ${tour || "the tour"} in the data.` };
  // enough rounds to count: as asked, else 40% of what the busiest players played (8 to 30)
  const ns = rows.map((r) => r.n).sort((a, b) => a - b), p90 = ns[Math.floor(ns.length * 0.9)] || ns.at(-1);
  const minR = plan.min_rounds || Math.max(plan.period?.last ? Math.min(plan.period.last, 8) : 8, Math.min(30, Math.round(p90 * 0.4)));
  const hiFirst = better(m, plan.order);
  const all = rows.filter((r) => r.n >= minR).sort((a, b) => (hiFirst ? b.v - a.v : a.v - b.v));
  return { all, rows, minR, tour, label, nar, uploadedAt: cur.uploadedAt };
}

/* ---------------------------------------------------------------- the answers */
async function answerField(plan) {
  const m = metricOf(plan.metric || "sg_total");
  const f = await fieldTable(plan, m);
  if (f.err) return { text: f.err };
  if (f.ask) return { ask: f.ask };
  const { all, minR, tour, label, nar } = f;
  if (nar) return answerFieldNarrowed(plan, m, f);
  if (!all.length) return { text: `No one has ${minR}+ rounds ${label}${tour ? ` on ${tour}` : ""}, so there’s no fair ranking. Try a longer period.` };
  const n = Math.min(plan.limit || 10, 25), top = all.slice(0, n), lead = top[0];
  const word = plan.order === "worst" ? (m.higher === false ? "the highest" : "the lowest") : m.higher === false ? "the lowest" : m.higher == null ? "the most" : "the best";
  const lines = [`**${lead.name}** has ${word} ${m.label} ${tour ? `on ${tour} ` : ""}${label}: **${fmtM(m, lead.v)}**${m.sg ? " per round" : ""} over ${plural(lead.n, "round")}.`];
  if (top.length > 1) lines.push(`Then ${top.slice(1, 4).map((r) => `${r.name} ${fmtM(m, r.v)}`).join(", ")}.`);
  // where the players they named stand
  const named = plan.players.map((nm) => { const k = sq(nm); return f.rows.find((r) => sq(r.name) === k || sq(r.name).endsWith(k)); }).filter(Boolean);
  for (const r of named) { // (placed best-first, whichever way the list runs)
    const at = all.findIndex((x) => x.key === r.key), place = placeIn(all, at, (v) => fmtM(m, v), plan.order === "worst");
    lines.push(at >= 0 ? `${r.name}: ${fmtM(m, r.v)} (${plural(r.n, "round")}), ranks ${ordinal(place)} of ${all.length}.` : `${r.name}: ${fmtM(m, r.v)} over ${plural(r.n, "round")}, under the ${minR}-round minimum, so not ranked.`);
  }
  return {
    text: lines.join("\n\n"),
    table: { head: ["#", "Player", m.label, "Rounds"], num: [0, 2, 3], rows: top.map((r, i) => [String(placeIn(all, all.indexOf(r), (v) => fmtM(m, v), plan.order === "worst") ?? i + 1), r.name, fmtM(m, r.v), String(r.n)]), mark: new Set(named.map((r) => top.findIndex((x) => x.key === r.key)).filter((i) => i >= 0)) },
    note: `Players with ${minR}+ rounds ${label}${tour ? ` on ${tour}` : ""} (${all.length} qualify). ${m.sg ? "Strokes gained per round." : m.def?.help || ""}`,
  };
}

/** (update 260) A ranking narrowed to a distance / lie: strokes gained per round from those shots, and a shot. */
function answerFieldNarrowed(plan, m, f) {
  const { all, minR, tour, label, nar } = f;
  if (!all.length) return { text: `No one has ${minR}+ rounds ${label}${tour ? ` on ${tour}` : ""}, so there\u2019s no fair ranking. Try a longer period.` };
  const n = Math.min(plan.limit || 10, 25), top = all.slice(0, n), lead = top[0];
  const what = m.sg ? `${nar.partName} ${nar.label}` : `${m.label} ${nar.label}`;
  const f3 = (v) => (v == null ? "\u2014" : `${v >= 0 ? "+" : "\u2212"}${Math.abs(v).toFixed(3)}`);
  const shotWord = nar.part === "PUTT" ? "putt" : "shot";
  const best = plan.order === "worst" ? "the least" : "the most";
  const lines = [m.sg
    ? `**${lead.name}** gains ${best} on ${what.toLowerCase().replace(/^putting/, "putts")} ${tour ? `on ${tour} ` : ""}${label}: **${fmtM(m, lead.v)}** per round (${f3(lead.per)} a ${shotWord} over ${lead.w} ${shotWord}s, ${plural(lead.n, "round")}).`
    : `**${lead.name}** has ${plan.order === "worst" ? "the lowest" : "the best"} ${what} ${tour ? `on ${tour} ` : ""}${label}: **${fmtM(m, lead.v)}** (${Math.round(lead.w)} attempts).`];
  if (top.length > 1) lines.push(`Then ${top.slice(1, 4).map((r) => `${r.name} ${fmtM(m, r.v)}`).join(", ")}.`);
  const named = plan.players.map((nm) => { const k = sq(nm); return f.rows.find((r) => sq(r.name) === k || sq(r.name).endsWith(k)); }).filter(Boolean);
  for (const r of named) { const at = all.findIndex((x) => x.key === r.key), place = placeIn(all, at, (v) => fmtM(m, v), plan.order === "worst"); lines.push(at >= 0 ? `${r.name}: ${fmtM(m, r.v)}, ranks ${ordinal(place)} of ${all.length}.` : `${r.name}: ${fmtM(m, r.v)} over ${plural(r.n, "round")}, under the ${minR}-round minimum, so not ranked.`); }
  return {
    text: lines.join("\n\n"),
    table: m.sg ? { head: ["#", "Player", `SG per round, ${nar.short}`, `SG a ${shotWord}`, `${shotWord[0].toUpperCase()}${shotWord.slice(1)}s`, "Rounds"], num: [0, 2, 3, 4, 5], rows: top.map((r, i) => [String(placeIn(all, all.indexOf(r), (v) => fmtM(m, v), plan.order === "worst") ?? i + 1), r.name, fmtM(m, r.v), f3(r.per), String(r.w), String(r.n)]), mark: new Set(named.map((r) => top.findIndex((x) => x.key === r.key)).filter((i) => i >= 0)) }
      : { head: ["#", "Player", `${m.label}, ${nar.short}`, "Attempts", "Rounds"], num: [0, 2, 3, 4], rows: top.map((r, i) => [String(placeIn(all, all.indexOf(r), (v) => fmtM(m, v), plan.order === "worst") ?? i + 1), r.name, fmtM(m, r.v), String(Math.round(r.w || 0)), String(r.n)]) },
    note: `${nar.partName} shots ${nar.label}, ${label}${tour ? ` on ${tour}` : ""}: players with ${minR}+ rounds (${all.length} qualify). SG per round: those shots\u2019 strokes gained, spread over every round played.`,
  };
}

async function answerPlayer(plan, ps) {
  const out = [];
  const datas = await Promise.all(ps.map(async (p) => ({ p, rounds: await roundsOf(p.key, p.label) })));
  const withData = datas.filter((d) => sgRds(d.rounds).length);
  if (!withData.length) return [{ cant: true, text: `I couldn’t find any strokes-gained rounds for ${ps.map((p) => p.label).join(" or ")}.` }];
  const bd = plan.breakdown || (!plan.metric && !plan.distance && !plan.lie ? "category" : null);
  // several players, one number or the parts of the game: one table, a row each
  if (withData.length > 1 && (!bd || bd === "category")) {
    const ms = bd === "category" ? ["sg_total", "sg_ott", "sg_app", "sg_arg", "sg_putt"].map(metricOf) : [metricOf(plan.metric)];
    let label = "";
    let narErr = null, narLabel = "", narAsk = null;
    const rows = withData.map(({ p, rounds }) => { const per = inPeriod(rounds, plan.period, 12); label = per.label;
      return { name: p.label, n: per.rounds.length, vals: ms.map((m) => { const nar = narrowFor(plan, m, per.rounds); if (nar?.err) { narErr = nar.err; return null; } if (nar?.ask) { narAsk = nar.ask; return null; } if (nar) narLabel = ` ${nar.label}`; return valueOf(per.rounds, m, nar).v; }) }; });
    if (rows.every((r) => !r.n)) return [{ text: `None of them have rounds ${label}.` }];
    if (narAsk) return [{ ask: narAsk }];
    if (narErr && rows.every((r) => r.vals.every((v) => v == null))) return [{ text: narErr }];
    if (narLabel) label = `${label}, ${narLabel.trim()}`;
    const m0 = ms[0], hiFirst = better(m0, "best");
    const lead = [...rows].filter((r) => r.vals[0] != null).sort((a, b) => (hiFirst ? b.vals[0] - a.vals[0] : a.vals[0] - b.vals[0]))[0];
    out.push({ text: lead ? `${label.charAt(0).toUpperCase()}${label.slice(1)}, **${lead.name}** leads on ${m0.label}: **${fmtM(m0, lead.vals[0])}**.` : "None of them have those numbers.",
      table: { head: ["Player", ...ms.map((m) => m.label.replace(/^SG: /, "")), "Rounds"], num: ms.map((_, i) => i + 1).concat(ms.length + 1), rows: [...rows.map((r) => [r.name, ...r.vals.map((v, i) => fmtM(ms[i], v)), String(r.n)]),
        ...(rows.length === 2 && ms.some((m, i) => rows[0].vals[i] != null && rows[1].vals[i] != null) ? [["Difference", ...ms.map((m, i) => (rows[0].vals[i] != null && rows[1].vals[i] != null ? (m.sg ? fmtM(m, rows[0].vals[i] - rows[1].vals[i]) : `${rows[0].vals[i] - rows[1].vals[i] >= 0 ? "+" : "\u2212"}${fmtStat(m.def, Math.abs(rows[0].vals[i] - rows[1].vals[i]))}`) : "\u2014")), ""]] : [])], diff: rows.length === 2 ? 2 : null } });
    return out;
  }
  for (const { p, rounds } of withData) out.push(await onePlayer(plan, p, rounds, bd));
  return out;
}

async function onePlayer(plan, p, rounds, bd) {
  const name = p.label, m = metricOf(plan.metric || (plan.part ? PART_OF[plan.part] : "sg_total"));
  const per = inPeriod(rounds, plan.period, bd === "season" ? null : 12);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  if (!per.rounds.length) return { text: `${name} has no rounds ${per.label}.` };
  // (update 260) narrowed to a distance / lie ("inside 10 ft"): every number below counts only those shots
  const nar = narrowFor(plan, m, per.rounds);
  if (nar?.err) return { text: nar.err };
  if (nar?.ask) return { ask: nar.ask }; // (update 261)
  if (nar && (bd === "distance" || bd === "lie" || bd === "category")) bd = null;
  const narTxt = nar ? ` ${nar.label}` : "";
  const few = (n) => (n < 10 ? ` That’s only ${plural(n, "round")}, so treat it as a hint.` : "");
  if (bd === "category") {
    const cats = CATEGORIES.map(([c, l]) => ({ l, v: per.rounds.reduce((t, rd) => t + sgOf(rd, c), 0) / per.rounds.length, car: sgRds(rounds).reduce((t, rd) => t + sgOf(rd, c), 0) / sgRds(rounds).length }));
    const s = [...cats].sort((a, b) => b.v - a.v), tot = cats.reduce((t, c) => t + c.v, 0);
    return { text: `${cap(per.label)}, ${name} gains the most on **${s[0].l}** (**${fmtM(m, s[0].v)}** per round) and ${s.at(-1).v < 0 ? "loses the most" : "gains the least"} on **${s.at(-1).l}** (${fmtM(m, s.at(-1).v)}). Total ${fmtM(m, tot)} per round over ${plural(per.rounds.length, "round")}.${few(per.rounds.length)}`,
      table: { head: ["Part of the game", per.label.replace(/^over the |^in /, ""), "All their data"], num: [1, 2], rows: s.map((c) => [c.l, fmtM(m, c.v), fmtM(m, c.car)]) } };
  }
  if (bd === "season") {
    const ys = [...new Set(per.rounds.map(yr))].sort().reverse();
    const rows = ys.map((y) => { const x = valueOf(per.rounds.filter((rd) => yr(rd) === y), m, nar); return { y, ...x }; }).filter((r) => r.v != null);
    const best = [...rows].sort((a, b) => (better(m, "best") ? b.v - a.v : a.v - b.v))[0];
    return { text: best ? `${name}’s best season for ${m.label}${narTxt} is **${best.y}**: **${fmtM(m, best.v)}** over ${plural(best.n, "round")}.` : `${name} has no ${m.label} by season.`,
      table: { head: ["Season", m.label, "Rounds"], num: [1, 2], rows: rows.map((r) => [r.y, fmtM(m, r.v), String(r.n)]) } };
  }
  if (bd === "event" || bd === "round") {
    const groups = new Map();
    for (const rd of per.rounds) { const k = bd === "event" ? evOf(rd) : rd; (groups.get(k) || groups.set(k, []).get(k)).push(rd); }
    const rows = [...groups.values()].map((rs) => ({ rs, ...valueOf(rs, m, nar) })).filter((r) => r.v != null && (bd === "round" || r.n >= 2 || groups.size < 4));
    const hiFirst = better(m, plan.order);
    rows.sort((a, b) => (hiFirst ? b.v - a.v : a.v - b.v));
    const top = rows.slice(0, Math.min(plan.limit || 8, 25));
    if (!top.length) return { text: `${name} has no ${m.label} ${per.label}.` };
    const r0 = top[0].rs[0], what = bd === "event" ? `${r0.event} (${yr(r0)})` : `${r0.event} R${r0.roundNo || "?"}, ${dateTxt(dk(r0))}`;
    return { text: `${name}’s ${plan.order === "worst" ? "worst" : "best"} ${bd} for ${m.label}${narTxt} ${per.label} was **${what}**: **${fmtM(m, top[0].v)}**${m.sg ? " per round" : ""}${bd === "event" ? ` over ${plural(top[0].n, "round")}` : ""}.`,
      table: bd === "event" ? { head: ["Tournament", "Dates", m.label + (m.sg ? " / rd" : ""), "Rounds"], num: [2, 3], rows: top.map((r) => [`${r.rs[0].event} ${yr(r.rs[0])}`, `${dateTxt(dk(r.rs[0]))}`, fmtM(m, r.v), String(r.n)]) }
        : { head: ["Date", "Tournament", "Round", m.label], num: [2, 3], rows: top.map((r) => [dateTxt(dk(r.rs[0])), r.rs[0].event, String(r.rs[0].roundNo || "–"), fmtM(m, r.v)]) } };
  }
  if (bd === "distance" || bd === "lie" || bd === "club" || bd === "ball") {
    const kindOnly = bd === "club" ? plan.club || null : null; // (update 388: "Driver": tee shots with a driver)
    const part = kindOnly ? plan.part || null : plan.part || (m.sg && m.cat && m.cat !== "T2G" ? m.cat : bd === "ball" ? null : "APP");
    const partName = kindOnly ? `${kindOnly} shots` : part ? CATEGORIES.find(([c]) => c === part)?.[1] : "all shots";
    const keyOf = { distance: (s) => s.dist, lie: (s) => s.lie, club: (s) => (s.gear ? String(s.gear).split("|").pop() : null), ball: (s) => s.ball || null }[bd];
    const g = new Map();
    for (const rd of per.rounds) for (const s of rd.shots) {
      if (part && s.cat !== part) continue;
      if (kindOnly && !(String(s.gear || "").split("|")[0] === kindOnly || (!s.gear && s.clubCat === kindOnly))) continue;
      const k = keyOf(s);
      if (k == null || k === "" || /^(none|null|na)$/i.test(String(k))) continue;
      const x = g.get(k) || g.set(k, { sg: 0, w: 0, rds: new Set() }).get(k);
      x.sg += s.sg || 0; x.w += s.w || 1; x.rds.add(rd);
    }
    let rows = [...g].map(([k, x]) => ({ k: String(k), per: x.sg / x.w, w: Math.round(x.w), rds: x.rds.size, perRd: x.sg / per.rounds.length })).filter((r) => r.w >= 5);
    if (!rows.length) return { cant: true, compare: true, text: `There\u2019s no ${kindOnly ? `${kindOnly.toLowerCase()} model` : bd} detail for ${name}\u2019s ${partName.toLowerCase()} ${per.label}, so I can\u2019t say which one worked best. (It needs the club model on each shot in the uploaded file.)` };
    const s = [...rows].filter((r) => r.w >= 15).sort((a, b) => b.per - a.per);
    if (bd === "distance") rows.sort((a, b) => distLead(a.k) - distLead(b.k) || a.k.localeCompare(b.k)); else rows.sort((a, b) => b.w - a.w);
    const f3 = (v) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(3)}`;
    const head = { distance: "Distance", lie: "Lie", club: "Club", ball: "Ball" }[bd];
    if (kindOnly) { // (update 388) "what driver worked best": each model of that club, strokes gained a shot with it
      const kl = kindOnly.toLowerCase();
      return { text: s.length > 1 ? `${cap(per.label)}, ${name}\u2019s best ${kl} was the **${s[0].k}**: **${f3(s[0].per)}** a shot over ${s[0].w} shots. The weakest was the **${s.at(-1).k}** (${f3(s.at(-1).per)} a shot over ${s.at(-1).w}).`
        : s.length === 1 ? `${cap(per.label)}, ${name} used ${rows.length > 1 ? "mostly " : ""}the **${s[0].k}** ${kl}: **${f3(s[0].per)}** a shot over ${s[0].w} shots.${rows.length > 1 ? " The others have too few shots to compare." : " There\u2019s no other model to compare it with."}`
          : `${cap(per.label)}, here\u2019s ${name}\u2019s ${kl} by model. None has many shots yet, so treat it as a hint.`,
        table: { head: [kindOnly, "SG a shot", "Shots", "SG per round"], num: [1, 2, 3], rows: rows.map((r) => [r.k, f3(r.per), String(r.w), fmtM({ sg: true }, r.perRd)]) },
        note: `Shots hit with a ${kl} ${per.label} (${plural(per.rounds.length, "round")}), by the model in the file. SG per round: what those shots add up to, spread over every round.` };
    }
    return { text: s.length === 1 ? `${cap(per.label)}, ${name}\u2019s ${partName.toLowerCase()} ${bd === "distance" ? "from" : "with"} **${s[0].k}**: **${f3(s[0].per)}** a shot over ${s[0].w} shots.` : s.length ? `${cap(per.label)}, ${name}’s ${partName.toLowerCase()} is best ${bd === "distance" ? "from" : "with"} **${s[0].k}** (**${f3(s[0].per)}** a shot) and ${s.at(-1).per < 0 ? "loses the most" : "weakest"} ${bd === "distance" ? "from" : "with"} **${s.at(-1).k}** (${f3(s.at(-1).per)} a shot).` : `${cap(per.label)}, here’s ${name}’s ${partName.toLowerCase()} by ${bd}. None has many shots yet, so treat it as a hint.`,
      table: { head: [head, "SG a shot", "Shots", "SG per round"], num: [1, 2, 3], rows: rows.map((r) => [r.k, f3(r.per), String(r.w), fmtM({ sg: true }, r.perRd)]) },
      note: `${partName} shots ${per.label} (${plural(per.rounds.length, "round")}). SG per round: what those shots add up to, spread over every round.` };
  }
  // one number: the period, their whole data, and where they rank in the field over the same period (on one tour, the
  // one asked about or the one they played most, so their number is the same one the ranking uses)
  const tourCount = new Map(); for (const rd of per.rounds) if (rd.tour) tourCount.set(rd.tour, (tourCount.get(rd.tour) || 0) + 1);
  const mainTour = plan.tour ? [...tourCount.keys()].find((t) => tourIs(t, plan.tour)) || plan.tour : [...tourCount].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  const onTour = (rs) => (mainTour ? rs.filter((rd) => tourIs(rd.tour, mainTour)) : rs);
  const per2 = inPeriod(onTour(rounds), plan.period, 12);
  if (per2.rounds.length) per.rounds = per2.rounds;
  const x = valueOf(per.rounds, m, nar), car = valueOf(sgRds(onTour(rounds)), m, nar);
  const what = nar && m.sg ? `${nar.partName}${narTxt}` : `${m.label}${narTxt}`;
  const perShot = nar && m.sg && x.per != null ? ` (${x.per >= 0 ? "+" : "\u2212"}${Math.abs(x.per).toFixed(3)} a ${nar.part === "PUTT" ? "putt" : "shot"} over ${x.w})` : "";
  const lines = [`${cap(per.label)}${mainTour && tourCount.size > 1 ? ` on ${mainTour}` : ""}, ${name}\u2019s ${what} is **${fmtM(m, x.v)}**${m.sg ? " per round" : ""}${perShot} over ${plural(x.n, "round")}${x.w && !m.sg && (m.def?.pct || m.key === "prox") ? ` (${Math.round(x.w)} attempts)` : ""}. Across all their data: ${fmtM(m, car.v)}.${few(x.n)}`];
  let table = null;
  try {
    const f = await fieldTable({ ...plan, tour: mainTour, order: "best", players: [] }, m);
    const at = f.all ? f.all.findIndex((r) => r.key === p.key) : -1;
    if (at >= 0) lines.push(`That ranks **${ordinal(placeIn(f.all, at, (v) => fmtM(m, v)))} of ${f.all.length}** on ${f.tour || "the tour"} ${f.label} (players with ${f.minR}+ rounds).`);
    if (f.all?.length) { const top = f.all.slice(0, 5); table = { head: ["#", "Player", nar ? `${what} / rd` : m.label, "Rounds"], num: [0, 2, 3], rows: [...top.map((r, i) => [String(placeIn(f.all, f.all.indexOf(r), (v) => fmtM(m, v)) ?? i + 1), r.name, fmtM(m, r.v), String(r.n)]), ...(at >= 5 ? [[String(placeIn(f.all, at, (v) => fmtM(m, v))), f.all[at].name, fmtM(m, f.all[at].v), String(f.all[at].n)]] : [])], mark: new Set([at < 5 ? at : 5]) }; }
  } catch { /* the field isn't there: just their numbers */ }
  return { text: lines.join("\n\n"), table };
}

/* ---------------------------------------------------------------- (update 264) comparisons, answered here */
// A Compare plan (the AI's, or one read here) worked out with Compare's own maths, for a short answer in the chat; the
// full comparison is a tap away ("Open in Compare"). Everyone in the data (the whole field pooled) stays in Compare.
const SGCOLS = [["TOTAL", "Total"], ["OTT", "OTT"], ["APP", "APP"], ["ARG", "ARG"], ["PUTT", "PUTT"]];
function compareFilters(cp) {
  const int = (v, hi = 999) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 1 && n <= hi ? n : null; };
  const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : null);
  const parts = (Array.isArray(cp.parts) ? cp.parts : []).filter((c) => ["OTT", "APP", "ARG", "PUTT"].includes(c));
  const groups = (Array.isArray(cp.groups) ? cp.groups : []).slice(0, 8).map((g, i) => {
    const r = g?.rounds && typeof g.rounds === "object" ? g.rounds : {}, f = {};
    const ys = (Array.isArray(r.years) ? r.years : []).map(String).filter((y) => /^20\d\d$/.test(y)); if (ys.length) f.years = ys;
    if (day(r.from)) f.from = day(r.from); if (day(r.to)) f.to = day(r.to);
    for (const [k, to] of [["last", "last"], ["before_last", "prev"], ["last_events", "lastEv"], ["before_last_events", "prevEv"], ["best", "top"], ["worst", "bottom"]]) if (int(r[k])) f[to] = int(r[k]);
    if (int(r.best_pct, 99)) f.topPct = int(r.best_pct, 99); if (int(r.worst_pct, 99)) f.bottomPct = int(r.worst_pct, 99);
    if (int(r.best_stretch)) f.stretch = { n: int(r.best_stretch), ...(parts.length === 1 ? { cat: parts[0] } : {}) };
    else if (int(r.worst_stretch)) f.stretch = { n: int(r.worst_stretch), worst: true, ...(parts.length === 1 ? { cat: parts[0] } : {}) };
    const ex = Number(r.except_group);
    return { label: String(g?.label || `Group ${i + 1}`).slice(0, 40), f, gear: typeof g?.gear === "string" ? g.gear.trim() : "", except: Number.isInteger(ex) && ex !== i ? ex : null };
  });
  groups.forEach((g, i) => { if (g.except != null && groups[g.except]) groups[i].f = { ...g.f, except: { ...groups[g.except].f, except: null } }; });
  return { groups, parts, each: cp.each === true };
}
/** A plan read here, for the plain shapes (seasons, recent form, a stretch, the past N months); null for anything else. */
function localCompare(question, list) {
  const a = readAsk(question, { players: list, maxYear: new Date().getFullYear() });
  if (a.kinds.length || a.everyone) return null; // (clubs, balls and the whole field: Compare reads those itself)
  const g = (label, rounds) => ({ label, rounds });
  let groups = null;
  if (a.stretch) groups = [g(`${a.stretch.worst ? "Worst" : "Best"} ${a.stretch.n}-round stretch`, { ...(a.since ? { from: a.since.from } : {}), [a.stretch.worst ? "worst_stretch" : "best_stretch"]: a.stretch.n }), a.last ? g(`Last ${a.last.n} rounds`, { last: a.last.n }) : g("Every round", a.since ? { from: a.since.from } : {})];
  else if (a.years.length >= 2) groups = a.years.slice().reverse().slice(0, 4).map((y) => g(y, { years: [y] }));
  else if (a.last) groups = a.last.unit === "events" ? [g(`Last ${a.last.n} events`, { last_events: a.last.n }), g(`The ${a.last.n} events before`, { before_last_events: a.last.n })] : [g(`Last ${a.last.n} rounds`, { last: a.last.n }), g(`The ${a.last.n} rounds before`, { before_last: a.last.n })];
  else if (a.since) { const from = new Date(a.since.from), days = Math.round((Date.now() - from) / 864e5), before = new Date(from.getTime() - days * 864e5).toISOString().slice(0, 10), to0 = new Date(from.getTime() - 864e5).toISOString().slice(0, 10); groups = [g(a.since.label.replace(/^the p/, "P"), { from: a.since.from }), g("The same stretch before", { from: before, to: to0 })]; }
  if (!groups) return null;
  return { players: a.players.map((p) => p.label), everyone: false, parts: a.cats, exclude: { events: a.excl, rounds: a.exclRounds }, groups, each: false };
}
async function answerCompare(cp, question, list) {
  if (cp.everyone) return null;
  const match = (nm) => readAsk(nm, { players: list }).players[0] || null;
  let ps = [...new Map((cp.players || []).map(match).filter(Boolean).map((p) => [p.key, p])).values()];
  if (!ps.length && PRONOUN.test(question) && lastPlayers.length) ps = lastPlayers;
  if (!ps.length && list.length === 1) ps = [{ key: list[0][0], label: list[0][1] }];
  if (!ps.length) return null;
  ps = ps.slice(0, 3); lastPlayers = ps;
  const { roundsFor, includeShots, summarize, products } = await import("./compareData.js");
  const { gearInfo } = await import("./sg.js");
  const plan = compareFilters(cp);
  if (!plan.groups.length) return null;
  const cats = plan.parts.length ? new Set(plan.parts) : null;
  const rows = [], skipped = [];
  for (const p of ps) {
    let rounds = await roundsOf(p.key, p.label);
    // what to leave out
    const evs = new Map(); for (const rd of rounds) if (rd.event) { const k = `${rd.event}|${yr(rd)}`; if (!evs.has(k)) evs.set(k, { k, event: rd.event, year: yr(rd) }); }
    const out = matchEvents(cp.exclude?.events || [], [...evs.values()]), outR = new Set((cp.exclude?.rounds || []).map(String));
    if (out.size || outR.size) rounds = rounds.filter((rd) => !out.has(`${rd.event}|${yr(rd)}`) && !outR.has(String(rd.roundNo || "")));
    // the groups: clubs and balls matched to this player's (as Compare does), the rest as they are
    const gearIdx = plan.groups.map((g, i) => (g.gear ? i : -1)).filter((i) => i >= 0);
    const byIdx = new Map();
    if (gearIdx.length) {
      const catalog = products(rounds).map((k) => ({ ...k, items: k.items.map((o) => ({ ...o, ...gearInfo(o.value) })) }));
      const sides = gearIdx.map((i) => plan.groups[i].gear.toLowerCase());
      for (const x of productGroups({ text: sides.join(" vs "), sides, together: !(plan.each && sides.length === 1), years: [] }, catalog)) { const i = gearIdx[x.side ?? 0]; (byIdx.get(i) || byIdx.set(i, []).get(i)).push(x); }
    }
    plan.groups.forEach((g, i) => {
      const list0 = g.gear ? (byIdx.get(i) || []).map((x) => ({ label: (byIdx.get(i).length > 1 ? x.name.replace(/ \u00b7 .*$/, "") : g.label), f: { ...x.f, ...g.f } })) : [{ label: g.label, f: g.f }];
      if (g.gear && !list0.length) { skipped.push(`${g.label} (no \u201c${g.gear}\u201d in ${p.label}\u2019s rounds)`); return; }
      for (const x of list0) {
        let rs = roundsFor(rounds, x.f);
        if (cats) rs = includeShots(rs, { cats });
        const s = summarize(rs);
        if (!s.n) { skipped.push(`${ps.length > 1 ? `${p.label} \u00b7 ` : ""}${x.label} (no rounds)`); continue; }
        const used = new Set(rs.flatMap((rd) => rd.shots.map((sh) => sh.cat))); // (the parts of the game these rounds have shots in: a driver's are all off the tee)
        rows.push({ label: ps.length > 1 ? `${p.label} \u00b7 ${x.label}` : x.label, s, used, stretch: !!x.f.stretch });
      }
    });
  }
  if (!rows.length) return { text: `None of that had any rounds${skipped.length ? `: ${skipped.join(", ")}` : ""}.` };
  const partsTxt = plan.parts.length ? `${plan.parts.map((c) => CATEGORIES.find(([k]) => k === c)?.[1]).join(" + ")} only: ` : "";
  const f2 = (v) => fmtM({ sg: true }, v);
  const mid = (t) => String(t).replace(/^(The|Every|All) /, (w) => w.toLowerCase()).replace(/^(Last|Best|Worst|Most) /, (w) => `the ${w.toLowerCase()}`); // ("against +0.80 for the 12 rounds before")
  const lines = [];
  if (rows.length === 1) lines.push(`${partsTxt}**${rows[0].label}**: **${f2(rows[0].s.sg.TOTAL)}** strokes gained per round over ${plural(rows[0].s.n, "round")}. There\u2019s nothing to compare it with${skipped.length ? ` (${skipped.join(", ")})` : ""}.`);
  else {
    const o = [...rows].sort((a, b) => b.s.sg.TOTAL - a.s.sg.TOTAL), a = o[0], b = o[1], d = a.s.sg.TOTAL - b.s.sg.TOTAL;
    lines.push(`${partsTxt}**${a.label}** comes out ahead: **${f2(a.s.sg.TOTAL)}** per round over ${plural(a.s.n, "round")}, against ${f2(b.s.sg.TOTAL)} for ${mid(b.label)} (${plural(b.s.n, "round")}), **${Math.abs(d).toFixed(2)}** per round apart.${o.length > 2 ? ` Then ${o.slice(2).map((x) => `${x.label} ${f2(x.s.sg.TOTAL)}`).join(", ")}.` : ""}`);
    const used = new Set(rows.flatMap((r) => [...r.used]));
    const catsShown = SGCOLS.slice(1).filter(([k]) => (!cats || cats.has(k)) && used.has(k));
    if (catsShown.length > 1) { const ds = catsShown.map(([k]) => ({ l: CATEGORIES.find(([c]) => c === k)?.[1] || k, d: (a.s.sg[k] ?? 0) - (b.s.sg[k] ?? 0) })).sort((x, y) => Math.abs(y.d) - Math.abs(x.d)); lines.push(`The biggest difference is **${ds[0].l}** (${f2(ds[0].d)} per round${ds[0].d >= 0 ? ` for ${a.label}` : ` against ${a.label}`}).`); }
    // a run of rounds in a row: when it was
    for (const r of rows.filter((x) => x.stretch && x.s.from)) lines.push(`${r.label}: ${dateTxt(dk({ date: r.s.from }))} to ${dateTxt(dk({ date: r.s.to }))}.`);
    if (a.s.n < 10 || b.s.n < 10) lines.push("Few rounds on one side, so treat it as a hint.");
    if (skipped.length) lines.push(`(Not in this: ${skipped.join(", ")}.)`);
  }
  // the columns: the parts of the game that were used (and Total only when there's more than one of them)
  const usedAll = new Set(rows.flatMap((r) => [...r.used]));
  const partCols = SGCOLS.slice(1).filter(([k]) => (!cats || cats.has(k)) && usedAll.has(k));
  const cols = partCols.length > 1 ? [SGCOLS[0], ...partCols] : partCols.length ? partCols : [SGCOLS[0]];
  // (update 362) two of them: a Difference row underneath (the first less the second)
  // (only for exactly two, both with rounds, and only when they share a number to take one from the other)
  const diffOk = rows.length === 2 && rows.every((r) => r.s.n > 0) && cols.some(([k]) => rows[0].s.sg[k] != null && rows[1].s.sg[k] != null);
  const diffRow = diffOk ? [["Difference", ...cols.map(([k]) => f2((rows[0].s.sg[k] ?? 0) - (rows[1].s.sg[k] ?? 0))), ""]] : [];
  return { text: lines.join("\n\n"), table: { head: ["", ...cols.map(([, l]) => l), "Rounds"], num: cols.map((_, i) => i + 1).concat(cols.length + 1), rows: [...rows.map((r) => [r.label, ...cols.map(([k]) => f2(r.s.sg[k])), String(r.s.n)]), ...diffRow], diff: diffRow.length ? rows.length : null } };
}

/* ---------------------------------------------------------------- asking */
/** (update 261) Work out a plan's answer and show it; when Callie needs to ask which range first, ask and wait. */
async function respond(plan, ps, missing = []) {
  const answers = plan.intent === "field" ? [await answerField(plan)] : await answerPlayer(plan, ps);
  const q = answers.find((a) => a.ask);
  if (q) { pending = { plan, ps, missing, options: q.ask.options }; chat.push({ who: "callie", text: q.ask.text, note: q.ask.note, choices: q.ask.options }); busy = false; draw(); return; }
  pending = null;
  answers.forEach((a, i) => {
    const extra = i === answers.length - 1 ? [missing.length ? `(Couldn\u2019t find ${missing.join(", ")}.)` : null, plan.unsupported ? `(Not in this answer: ${plan.unsupported})` : null] : [];
    // (update 324) part of the question left out ("Not in this answer"): offer to forward it to an analyst too
    const partial = i === answers.length - 1 && !!(plan.unsupported || missing.length);
    chat.push({ who: "callie", ...a, ...(partial ? { cant: true } : {}), text: [a.text, ...extra].filter(Boolean).join("\n\n") });
  });
  busy = false; draw();
}
/** (update 261) The answer to Callie's question ("160-200 yds"): a tap on a choice, or typed ("the first", "160", "140-200"). */
function pickedOption(text) {
  if (!pending) return null;
  const t = text.toLowerCase(), opts = pending.options;
  if (/\b(first|former|1st|option 1)\b/.test(t)) return opts[0];
  if (/\b(second|latter|2nd|option 2)\b/.test(t) && opts[1]) return opts[1];
  if (/^\s*(yes|yeah|yep|sure|ok|okay|that|do that|please)\b/.test(t) && opts.length === 1) return opts[0];
  const nums = (x) => (x.match(/\d+(?:\.\d+)?/g) || []).map(Number);
  const tn = nums(t);
  if (!tn.length || tn.length > 2 || t.length > 40) return null;
  const hit = opts.filter((o) => { const on = nums(o.label); return tn.every((n) => on.includes(n)); });
  return hit.length === 1 ? hit[0] : null;
}
async function choose(opt, typed = null) {
  const p = pending;
  if (!p || busy) return;
  chat.push({ who: "me", text: typed || opt.label });
  for (const m of chat) delete m.choices; // (the question is answered)
  busy = true; draw();
  try { await respond({ ...p.plan, distance: opt.distance }, p.ps, p.missing); }
  catch (err) { console.error(err); pending = null; chat.push({ who: "callie", text: "Something went wrong working that out. Try asking another way.", err: true }); busy = false; draw(); }
}

/* (update 326) your past questions, newest first (this device), to ask again */
const histKey = () => `cal.history.${getState().user?.uid || "anon"}`;
function history() { try { const a = JSON.parse(localStorage.getItem(histKey()) || "[]"); return Array.isArray(a) ? a.filter((x) => typeof x === "string") : []; } catch { return []; } }
function remember(q) {
  const t = String(q || "").trim();
  if (!t || t.length < 4 || /^\s*(yes|yeah|yep|sure|ok|okay|either|both|no)\b/i.test(t)) return;
  const a = [t, ...history().filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 30);
  try { localStorage.setItem(histKey(), JSON.stringify(a)); } catch { /* */ }
}
let showHist = false;
// (update 396) forecast questions, and the answer: each player's next three seasons, best first, with the write-up
const FORECAST_Q = /\b(next|coming|upcoming|following)\s+(\d+|one|two|three|four|five|few|couple( of)?)?\s*(years?|seasons?)\b|\bforecast|\bprojections?\b|\bproject(ed)?\b(?! to)|\bin the future\b|\bfuture\b|\boutlook\b|\bpredict|\bgoing to (be|do|play|rank)\b|\bwill (he|she|they|\w+) (be|do|play|rank)\b|\bby 20\d\d\b/i;
async function answerForecast(ps, question, local) {
  const [{ currentField }, FC] = await Promise.all([import("./fieldSummary.js"), import("./forecastClient.js")]); // (update 403: off the page)
  const cf = await currentField().catch(() => null);
  if (!cf?.field?.length) return { cant: true, text: "The forecast needs the field\u2019s rankings, which aren\u2019t built yet. Rebuild them on Upload Data (it runs in the cloud), then ask again." };
  const tour = local?.tour || null;
  const { fcs, story, info: model } = await FC.runForecast(cf.field, { tour, players: ps.map((p) => ({ key: p.key, label: p.label })) });
  const ok = fcs.filter(Boolean), missing = ps.filter((p, i) => !fcs[i]).map((p) => p.label);
  if (!ok.length) return { cant: true, text: `There aren\u2019t enough rounds on ${model.target || "the tour"} to forecast ${missing.join(", ")}.` };
  const f2 = (v) => `${v >= 0 ? "+" : "\u2212"}${Math.abs(v).toFixed(2)}`;
  const order = [...ok].sort((a, b) => b.years.reduce((t, y) => t + y.total, 0) - a.years.reduce((t, y) => t + y.total, 0));
  const yrs = ok[0].years.map((y) => y.year);
  const lead = order.length > 1 ? `Over ${yrs[0]}\u2013${yrs.at(-1)}, best first: ${order.map((f, i) => `**${i + 1}. ${f.name}**`).join(", ")}.` : `${order[0].name}\u2019s next three seasons:`;
  const e1 = model.err[0];
  const note = [`Strokes gained per round on ${model.target || "the tour"}, forecast from this site\u2019s data: every round credited for its field, then each player's talent as baseball's projection systems and Data Golf work it out (a weighted average of their rounds, regressed toward the average once by as much as the data says)${model.ageOk ? ", plus the typical change for their age" : ""}.`,
    e1 ? `On past seasons, one season ahead, it was off by about ${e1.mae.toFixed(2)} per round on average for players with 20+ rounds${e1.bt ? ` (their latest season alone: ${e1.bt.last.toFixed(2)})` : ""}.` : "", !model.ageOk ? "No birth dates in the data yet, so age isn\u2019t in it." : "",
    missing.length ? `Not enough rounds to forecast ${missing.join(", ")}.` : ""].filter(Boolean).join(" ");
  const plan = { outlook: true, players: ok.map((f) => f.name.toLowerCase()), everyone: false, parts: [], exclude: { events: [], rounds: [] }, each: false, unsupported: null, groups: [{ label: String(model.lastYear), rounds: { years: [String(model.lastYear)] } }] };
  return {
    text: [lead, ...story].join("\n\n"),
    table: { head: ["Player", "Age", ...yrs.map((y) => `${y} (rank)`)], num: [1, 2, 3, 4], rows: order.map((f) => [f.name, f.age != null ? String(Math.floor(f.age)) : "\u2014", ...f.years.map((y) => `${f2(y.total)} (~${ordinal(y.rank)})`)]) },
    note,
    go: { href: `#/comparisons?ask=${encodeURIComponent(question)}&plan=1`, label: "See the Future Outlook in Scouting \u2192", plan },
  };
}
const ps0 = (plan, local) => (plan.players?.length || local.players?.length) > 0;
async function ask(question, opts = {}) {
  /* (update 1476) a question asked, and its topic, for the admin's Usage */
  { const t = String(question || "").toLowerCase(), topic = /\b(driver|putter|wedge|iron|irons|shaft|ball|club|clubs|bag|hybrid|wood|loft|equipment)\b/.test(t) ? "gear" : /\b(vs|versus|compare|compared|than|better|worse)\b/.test(t) ? "compare"
      : /\b(course|hole|holes|strategy|tee shot|layup|green|fairway)\b/.test(t) ? "course" : /\b(what is|what's|what does|explain|mean|means|how is|how do)\b/.test(t) ? "explain" : /\b(round|today|yesterday|week|event|tournament|score|shot)\b/.test(t) ? "round" : "other";
    import("./usage.js").then((u) => { u.trackEvent("cal_ask"); u.trackEvent(`calt_${topic}`); }).catch(() => {}); }
  askVoice = !!opts.voice;
  // (update 956) the caddie first: scores, shots, the round, your history, a club, the hole
  { const cd = await caddieTry(question);
    if (cd?.hush) { (await import("./caddie.js")).hush(); return; }
    if (cd) { remember(question); chat.push({ who: "me", text: question });
      if (cd.delegate === "strategy") { busy = true; draw(); const res = await answerStrategy(cd.q).catch(() => ({ text: "I couldn\u2019t work out the strategy for that hole just now." })); busy = false; chat.push({ who: "callie", q: question, ...res, strat: true }); draw(); if (askVoice) say(res.text); return; }
      const { toast: _t, asking: _a, ...m } = cd; void _t; void _a; chat.push({ who: "callie", q: question, ...m, strat: true }); draw(); if (askVoice) say(cd.text); return; } }
  if (!pending) remember(question);
  const picked = pickedOption(question);
  if (picked) return choose(picked, question);
  // (update 262) "yes" / "either" when there are two choices: ask again which one (not a new question)
  if (pending && /^\s*(yes|yeah|yep|sure|ok|okay|either|both|whichever|any|either one|that one)\b[\s.!?]*$/i.test(question)) {
    if (/^\s*(either|whichever|any|either one)\b/i.test(question)) return choose(pending.options[0], question);
    chat.push({ who: "me", text: question });
    for (const m of chat) delete m.choices;
    chat.push({ who: "callie", text: `Which one: **${pending.options.map((o) => o.label).join("** or **")}**?`, choices: pending.options });
    draw(); return;
  }
  if (pending) { pending = null; for (const m of chat) delete m.choices; }
  chat.push({ who: "me", text: question });
  busy = true; draw();
  const reply = (o) => { chat.push({ who: "callie", q: question, ...o }); busy = false; draw(); if (askVoice && o?.text) say(o.text); };
  try {
    const list = await playersYouCanSee();
    // (update 589) "the hole strategy on hole 2 at Torrey Pines South into a back left pin": Cal's Read
    // (update 630) "Hole 1" straight after Cal asked which hole: the same question, carried on
    // (update 685) "take me to my current round", "what hole am I on": the round in progress
    { const ra = await roundAnswer(question).catch(() => null);
      if (ra) { const { auto, href, ...msg } = ra; reply({ ...msg, strat: true }); if (auto && href) setTimeout(() => goShot(href), 700); return; } }
    // (update 644) "I just hit a 5 iron to the green, 25 ft left": the next shot in your round in progress
    { const shot = await shotFromTalk(question).catch(() => null);
      if (shot) { const { href, ...msg } = shot; reply({ ...msg, strat: true }); if (href) setTimeout(() => goShot(href), 700); return; } }
    // (update 873) "where / how do I find a player's peak?": where on the site it is (the closest places, how to get there),
    // even when there's no exact page for it, and an offer to look again
    { const g = await guideAnswer(question).catch((e) => { console.warn("guide", e); return null; }); if (g) return reply({ ...g, strat: true }); }
    // (update 643) "start a new round", "take me to practice": the page, opened for them
    { const nav = isStrategyQ(question) || isPinReply(question) || isStratReply(question) ? null : navAnswer(question);
      // (update 685) Enter New Round, not asked for a new one: the round in progress, when there is one
      if (nav?.go?.href === "#/entry" && !/\b(new|start|begin|another)\b/i.test(question)) { const r = await currentRound().catch(() => null);
        if (r) { nav.go = { href: r.href, label: "Open the round \u2192", nav: true }; nav.text = nav.auto ? `Opening your round${r.cur.course ? ` at **${r.cur.course}**` : ""}.` : `Your round in progress${r.cur.course ? ` at **${r.cur.course}**` : ""} is on **Enter New Round** (under **Play**).`; } }
      // (update 955) "start a round at Torrey Pines North using my saved scorecard": the new round's page, with what was said
      // filled in there (the course from the saved scorecards, tees, date, 9 holes)
      if (nav?.go?.href === "#/entry" && /\b(new|start|begin|another)\b/i.test(question)) { const pf = roundPrefill(question);
        nav.go = { href: "#/entry/new", label: "Open the new round \u2192", nav: true };
        if (pf) { try { sessionStorage.setItem("cal.round", JSON.stringify({ ...pf, at: Date.now() })); } catch { /* */ }
          nav.text = `Starting a new round${pf.course ? ` at **${pf.course.replace(/\b\w/g, (m) => m.toUpperCase())}**` : ""}: I\u2019ll fill in ${[pf.course ? (pf.saved ? "the course from your saved scorecard" : "the course") : null, pf.tees ? `the ${pf.tees} tees` : null, pf.date ? "the date" : null, pf.holes === 9 ? "9 holes" : null].filter(Boolean).join(", ") || "what I can"}. Check it before you start.`; }
        else nav.text = "Starting a new round on **Enter New Round** (under **Play**)."; }
      if (nav) { const { auto, ...msg } = nav; reply({ ...msg, strat: true }); if (auto && msg.go) setTimeout(() => { closeCallie(); location.hash = msg.go.href; }, 700); return; } }
    if (isStrategyQ(question) || isPinReply(question) || isStratReply(question)) return reply({ ...(await answerStrategy(question)), strat: true }); // (update 600: strat: no Compare link)
    clearStratAsk();
    const local = readLocal(question, list);
    // (update 396) "how will they rank over the next 3 years", "forecast", "next season": the forecaster
    if (FORECAST_Q.test(question)) {
      let fps = readAsk(question, { players: list }).players.map((p) => ({ key: p.key, label: p.label }));
      if (!fps.length && PRONOUN.test(question) && lastPlayers.length) fps = lastPlayers;
      if (!fps.length && list.length === 1) fps = [{ key: list[0][0], label: list[0][1] }];
      if (fps.length) { lastPlayers = fps.slice(0, 8); return reply(await answerForecast(fps.slice(0, 8), question, local)); }
    }
    // (update 314) a player's portal (one player you can see): "I", "me", "my" are them
    const me = list.length === 1 ? list[0][1] : null;
    const ai = await aiPlan(question, me);
    const plan = ai ? cleanPlan(ai, local) : local;
    // ... and the AI's "no player was named" isn't a gap when the player is already known
    const aboutName = (t) => /\b(player|name|whose|who)\b/i.test(t || "");
    if (me && plan.unsupported && aboutName(plan.unsupported)) {
      if (plan.intent === "unsupported") plan.intent = local.intent === "field" ? "field" : local.intent === "compare" ? "compare" : "player";
      plan.unsupported = null;
    }
    if (ai && !plan.metric && local.metric && plan.intent !== "compare") plan.metric = local.metric;
    // (update 388) a question about equipment ("what driver worked best") is answered by club model, whatever the AI read
    if (local.breakdown === "club" || local.breakdown === "ball") {
      if (plan.intent === "unsupported") { plan.intent = "player"; plan.unsupported = null; }
      plan.breakdown = local.breakdown; plan.club = local.club; plan.part = local.part ?? (local.club ? null : plan.part);
      if (plan.intent === "field" && ps0(plan, local)) plan.intent = "player";
      if (plan.metric && local.club) plan.metric = null;
    } else if (ai && !plan.breakdown && local.breakdown) plan.breakdown = local.breakdown;
    // players: the names the plan gives, matched to the players you can see
    const match = (nm) => readAsk(nm, { players: list }).players[0] || null;
    let ps = [...new Map(plan.players.map(match).filter(Boolean).map((p) => [p.key, p])).values()];
    const missing = plan.players.filter((nm) => !match(nm));
    if (plan.intent === "compare") {
      // (update 264) worked out here, in short, with the full comparison a tap away
      const cp = plan.compare || localCompare(question, list);
      const href = `#/comparisons?ask=${encodeURIComponent(question)}${cp ? "&plan=1" : ""}`;
      const a = cp ? await answerCompare(cp, question, list).catch((err) => { console.error(err); return null; }) : null;
      if (a) return reply({ ...a, go: { href, label: "Open in Compare for more details \u2192", plan: cp } });
      return reply({ text: cp?.everyone ? "That one pools everyone in the data, so it\u2019s best seen in **Compare**." : "That\u2019s a comparison I\u2019ll leave to **Compare**.", go: { href, label: "Open it in Compare \u2192", plan: cp } });
    }
    // (update 598) a hole strategy question Cal's own check missed (misheard by voice, worded another way): Cal's Read
    if (plan.intent === "unsupported" && (STRAT_Q.test(spoken(question)) || /\b(strateg\w*|pin)\b/i.test(question)) && /\d|\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen)\b/i.test(question)) {
      const sa = await answerStrategy(question).catch(() => null);
      if (sa && !(sa.cant && /^Which course\?/.test(sa.text))) return reply({ ...sa, strat: true });
    }
    if (plan.intent === "unsupported") return reply({ cant: true, text: plan.unsupported ? `I can\u2019t work that out from the data: ${plan.unsupported}` : "I can\u2019t work that out from the data. Ask about strokes gained or a stat for a player, a tournament or a period, or who leads the tour in something." });
    if (plan.intent !== "field") {
      if (!ps.length && PRONOUN.test(question) && lastPlayers.length) ps = lastPlayers;
      if (!ps.length && list.length === 1) ps = [{ key: list[0][0], label: list[0][1] }];
      if (!ps.length) return reply({ cant: !!missing.length, text: missing.length ? `I couldn\u2019t find ${missing.join(", ")} among the players you can see.` : "Which player? Put their name in the question, or ask who leads the tour in something." });
      ps = ps.slice(0, MAX_PLAYERS); lastPlayers = ps;
    }
    await respond(plan, ps, missing);
  } catch (err) {
    console.error(err);
    reply({ text: "Something went wrong working that out. Try asking another way.", err: true, cant: true });
  }
}

/* ---------------------------------------------------------------- the panel */
// **bold** and paragraphs, built as elements (never as HTML)
const rich = (text) => String(text).split(/\n\s*\n/).map((para) => el("p", {}, para.split(/\*\*/).map((p, i) => (i % 2 ? el("strong", {}, p) : p))));
function tableOf(t) {
  return el("div", { class: "cal-tw" }, el("table", { class: "cal-table" }, [
    el("thead", {}, el("tr", {}, t.head.map((h, i) => el("th", { class: t.num?.includes(i) ? "num" : null }, h)))),
    el("tbody", {}, t.rows.map((r, ri) => el("tr", { class: ri === t.diff ? "cal-diff" : t.mark?.has(ri) ? "on" : null }, r.map((c, i) => el("td", { class: t.num?.includes(i) ? "num" : null }, c))))),
  ]));
}
// (update 292) the examples name whoever leads the PGA TOUR in SG: Total this season (the latest season in the data,
// among players with enough rounds), worked out once a visit
let leaderP = null;
function tourLeader() {
  if (!leaderP) leaderP = (async () => {
    const { currentField } = await import("./fieldSummary.js");
    const { defaultMinRounds } = await import("./sg.js");
    const cur = await currentField();
    const yr = (rd) => String(rd.year || String(rd.date || "").slice(0, 4));
    const pga = (rd) => /^(pga( tour)?|r)$/i.test(String(rd.tour || "").trim());
    const rows = (cur?.field || []).map((p) => ({ name: p.label || p.name, rs: (p.rounds || []).filter((rd) => !rd.eventLevel && rd.shots?.length && pga(rd)) }));
    const latest = rows.flatMap((r) => r.rs.map(yr)).sort().pop();
    const inYr = rows.map((r) => ({ name: r.name, rs: r.rs.filter((rd) => yr(rd) === latest) })).filter((r) => r.rs.length);
    const minR = defaultMinRounds(Math.max(0, ...inYr.map((r) => r.rs.length)));
    const best = inYr.filter((r) => r.rs.length >= minR).map((r) => ({ name: r.name, v: r.rs.reduce((t, rd) => t + rd.shots.reduce((u, x) => u + (x.sg || 0), 0), 0) / r.rs.length })).sort((a, b) => b.v - a.v)[0];
    return best?.name || null;
  })().catch(() => null);
  return leaderP;
}
function examples(list, leader = null) {
  // (update 679) just three: a hole strategy, the Tour's best putter, a season comparison
  const n = list.length === 1 ? list[0][1] : leader || list[0]?.[1] || "Scottie Scheffler";
  const last = list.length > 1 ? "Scheffler" : n.split(" ").pop(); void last;
  return ["How should I play hole 2 at Torrey Pines South, into a back left pin?", "Who's the best putter on Tour?", list.length > 1 ? "Compare Scheffler 2026 vs 2025" : "Compare my 2026 vs 2025"];
}
let helloFolded = false, helloOpen = false; // (update 925)
function draw() {
  if (!panel) return;
  const log = panel.querySelector(".cal-log"), input = panel.querySelector(".cal-in"), send = panel.querySelector(".cal-send");
  const hb = panel.querySelector(".cal-hist-btn"); if (hb) hb.textContent = showHist ? "Back" : "History";
  const items = [];
  // (update 326) History: your past questions; tap one to ask it again
  if (showHist) {
    const h = history();
    const clear = el("button", { type: "button", class: "link small" }, "Clear history");
    clear.addEventListener("click", () => { try { localStorage.removeItem(histKey()); } catch { /* */ } draw(); });
    items.push(el("div", { class: "cal-hist" }, [
      el("p", { class: "cal-hist-t" }, "Your past questions"),
      h.length ? el("ul", {}, h.map((q) => { const b = el("button", { type: "button", class: "cal-hist-q" }, q); b.addEventListener("click", () => { if (busy) return; showHist = false; ask(q); }); return el("li", {}, b); }))
        : el("p", { class: "muted small" }, "Nothing yet. Questions you ask show up here."),
      h.length ? clear : null,
    ]));
    mount(log, items);
    return;
  }
  if (!chat.length) {
    // (update 925) the full hello; once you tap into the box it folds to two lines, with "Show full message" to open it again
    const body = onCourse ? `You\u2019re playing${onCourse.course ? ` ${onCourse.course}` : ""}, so I\u2019m your caddie. Tell me your score (\u201cbogey\u201d) or a shot (\u201c7 iron to the green, 20 feet\u201d) and I\u2019ll fill in your card. Ask me for a club, the play on a hole, or what you did here last time. You can also hold the Cal button and talk without opening this.` : oneData() ? "You can ask me anything about your data. For example, you could ask about your stats over a specific stretch of time, where you rank on tour in a certain category, or how two products compare." : "You can ask me anything about the data. For example, you could ask about a player’s stats over a specific stretch of time, who leads the tour in a certain category, or how two products compare.";
    const more = el("button", { type: "button", class: "link small cal-hello-more" }, "Show full message"); more.addEventListener("click", () => { helloOpen = true; draw(); });
    const fold = helloFolded && !helloOpen;
    items.push(el("div", { class: `cal-msg callie cal-hello${fold ? " folded" : ""}` }, fold ? [el("p", { class: "cal-hello-clip" }, `Hi, I’m Cal. ${body} What would you like to know first?`), more]
      : [el("p", {}, "Hi, I’m Cal,"), el("p", {}, body), el("p", {}, "What would you like to know first?"), el("p", { class: "muted small" }, "Every number I show is worked out from the data available on this site.")])); // (update 290)
    items.push(el("div", { class: "cal-ex" }, exList.map((t) => { const b = el("button", { type: "button", class: "cmp-chip small" }, t); b.addEventListener("click", () => { if (!busy) ask(t); }); return b; })));
  }
  for (const m of chat) {
    // (update 599) your questions can be edited: Edit turns it into a box; Ask again drops it and everything after it, and
    // asks the edited question in its place
    if (m.who === "me") {
      const i = chat.indexOf(m);
      if (i === editing) {
        const ta = el("textarea", { class: "cal-edit-in", rows: 2, "aria-label": "Edit your question" });
        ta.value = m.text;
        const save = el("button", { type: "button", class: "btn small cal-edit-go" }, "Ask again"), cancel = el("button", { type: "button", class: "link small" }, "Cancel");
        const go = () => { const t = ta.value.trim(); if (!t || busy) return; editing = -1; chat.splice(i); pending = null; ask(t); };
        save.addEventListener("click", go);
        cancel.addEventListener("click", () => { editing = -1; draw(); });
        ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); go(); } else if (e.key === "Escape") { e.stopPropagation(); editing = -1; draw(); } });
        items.push(el("div", { class: "cal-msg me cal-editing" }, [ta, el("div", { class: "cal-edit-row" }, [cancel, save])]));
        const fit = () => { ta.style.height = "auto"; ta.style.height = `${Math.min(ta.scrollHeight + 2, 240)}px`; }; // (grows to fit the question)
        ta.addEventListener("input", fit);
        requestAnimationFrame(() => { fit(); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); });
        continue;
      }
      const ed = busy ? null : el("button", { type: "button", class: "cal-edit", "aria-label": "Edit this question", title: "Edit this question" }, "Edit");
      ed?.addEventListener("click", () => { editing = i; draw(); });
      items.push(el("div", { class: "cal-me-wrap" }, [el("div", { class: "cal-msg me" }, el("p", {}, m.text)), ed]));
      continue;
    }
    const go = m.go ? el("a", { class: "link small cal-go", href: m.go.href }, m.go.label) : null;
    // (update 873) the guide's places: each opens its page at that part (and closes Cal)
    const guide = m.guide?.length ? el("div", { class: "cal-guide" }, m.guide.map((g) => { const a = el("a", { class: "link small cal-go", href: g.href }, g.label);
      a.addEventListener("click", (e) => { e.preventDefault(); closeCallie(); goToSection(g.href, g.head, g.view, g.sel); }); return a; })) : null;
    // (update 304) a question Cal couldn't answer: hand it to a person (Chat, with Callaway Analyst, the message written)
    const st0 = getState(), staffer = st0.isAdmin || st0.profile?.kind === "analyst";
    const askQ = m.q || [...chat].slice(0, chat.indexOf(m)).reverse().find((x) => x.who === "me")?.text || "";
    const fwd = m.cant && askQ && !staffer && analystAllowed() ? el("div", { class: "cal-fwd" }, [el("a", { class: "link small cal-go", href: "#/questions" }, "Forward this question to a human analyst?"),
      el("p", { class: "muted small cal-fwd-note" }, "Opens Chat with a draft to Callaway Analyst. Nothing is sent until you press Send there.")]) : null;
    // (update 388) every answer: if it isn't what was asked, try Compare (and, for players and coaches, a human analyst)
    const cmpHref = askQ ? `#/comparisons?ask=${encodeURIComponent(askQ)}` : null;
    const notIt = !m.go && !m.choices?.length && askQ && !m.err && !m.strat ? (() => {
      const a = el("a", { class: "link small cal-go", href: cmpHref }, m.cant ? "Try it in Compare \u2192" : "Open in Compare \u2192");
      const h = !staffer && analystAllowed() && !fwd ? el("a", { class: "link small cal-go", href: "#/questions" }, "Ask a human analyst") : null;
      h?.addEventListener("click", () => { try { sessionStorage.setItem("chat.prefill", `Question for an analyst: ${askQ}`); } catch { /* */ } closeCallie(); });
      return el("p", { class: "cal-notit muted small" }, [m.cant ? "" : "Not what you asked? ", a, h ? " \u00b7 " : null, h]);
    })() : null;
    fwd?.querySelector("a").addEventListener("click", () => { try { sessionStorage.setItem("chat.prefill", `Question for an analyst (Cal couldn\u2019t answer it): ${askQ}`); } catch { /* */ } closeCallie(); });
    if (go && m.go.open) go.addEventListener("click", (e) => { e.preventDefault(); try { sessionStorage.setItem("cal.open", JSON.stringify(m.go.open)); } catch { /* */ } closeCallie(); location.hash = `#/course-prep?cal=${Date.now()}`; }); // (update 589: that hole and pin on Strategy Maps)
    if (go && m.go.nav) go.addEventListener("click", () => closeCallie()); // (update 643)
    if (go && m.go.plan) go.addEventListener("click", () => { try { sessionStorage.setItem("callie.plan", JSON.stringify(m.go.plan)); } catch { /* */ } }); // (update 264: Compare opens with this plan, no second AI call)
    const choices = m.choices?.length ? el("div", { class: "cal-choices" }, m.choices.map((o) => { const b = el("button", { type: "button", class: "cmp-chip small cal-choice", title: o.bands.join(" + ") }, [o.label, o.bands.join(" + ") !== o.label ? el("span", { class: "cmp-chip-n" }, o.bands.join(" + ")) : null]); b.addEventListener("click", () => choose(o)); return b; })) : null;
    items.push(el("div", { class: `cal-msg callie${m.err ? " err" : ""}${m.table || m.read ? " wide" : ""}` }, [...rich(m.text), guide, choices, m.read ? readCard(m.read, m.read.where, { compact: true }) : null, m.table ? tableOf(m.table) : null, m.note ? el("p", { class: "muted small cal-based" }, m.note) : null, go, fwd, notIt]));
  }
  if (busy) items.push(el("div", { class: "cal-msg callie cal-typing", "aria-label": "Cal is working it out" }, [el("i"), el("i"), el("i")]));
  mount(log, items);
  if (editing >= 0) log.querySelector(".cal-editing")?.scrollIntoView({ block: "nearest" }); // (update 599: the one being edited stays in view)
  else log.scrollTop = log.scrollHeight;
  input.disabled = busy; send.disabled = busy;
  if (!busy && editing < 0) input.focus();
}
export async function openCallie() {
  /* (update 1069) no longer wakes the microphone on opening (on iPhone that showed it listening after a plain tap) */
  import("./caddie.js").catch(() => {}); // (update 956: loaded, and so kept on the phone for the course with no signal)
  if (!panel) {
    const input = el("textarea", { class: "cal-in", rows: 2, placeholder: "Ask Cal…", "aria-label": "Your question" });
    const send = el("button", { type: "button", class: "btn cal-send", "aria-label": "Send" }, "Ask");
    // (update 593) ask with your voice: the browser's own speech to text (the same red microphone as Enter New Round).
    // (update 611) it keeps listening (through pauses: a session the browser ends is started again) until you tap Ask,
    // and what it hears shows in the box as you say it; a tap on the microphone stops without asking (to edit first).
    // No microphone support (Firefox, some in-app browsers): no button.
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const listenMod = await import("./listen.js"); // (update 645)
    const PH = "Ask Cal\u2026";
    let rec = null, listening = false, committed = "", voiceUsed = false; // (update 956: said, not typed: Cal answers out loud)
    const mic = SR ? el("button", { type: "button", class: "cal-mic", "aria-label": "Ask with your voice", title: "Ask with your voice" }) : null;
    if (mic) mic.innerHTML = '<svg viewBox="0 0 40 40" width="22" height="22"><circle cx="20" cy="20" r="20" fill="#e5252a"/><rect x="15.5" y="7.5" width="9" height="16" rx="4.5" fill="#fff"/><path d="M12 19.5a8 8 0 0 0 16 0" fill="none" stroke="#fff" stroke-width="2"/><line x1="20" y1="27.5" x2="20" y2="31.5" stroke="#fff" stroke-width="2"/><line x1="15.5" y1="32" x2="24.5" y2="32" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>';
    // (update 645) the shared listener (listen.js): a session the browser ends is started again at once, and words not yet
    // final when it ends are kept (iPhone lost them, and often stopped hearing while the microphone still showed on)
    let L = null;
    const stopListening = () => {
      listening = false; const l = L; L = null;
      const ended = l ? l.stop() : null;
      if (l) ended.then((t) => { if (t) { input.value = t; committed = t; } else if (!input.value.trim()) input.placeholder = `Nothing heard (${listenMod.whyNothing()})`; }); // (update 651: why)
      mic?.classList.remove("on", "starting"); mic?.setAttribute("aria-pressed", "false"); panel?.querySelector(".cal-foot")?.classList.remove("rec");
      if (input.placeholder.startsWith("Listening") || input.placeholder.startsWith("Starting")) input.placeholder = PH;
      if (l && listenMod.isIOS()) { input.placeholder = "Getting your words\u2026"; const prog = (e) => { if (e.detail?.pct != null && input.placeholder.startsWith("Getting")) input.placeholder = `Getting the speech model (first time only): ${e.detail.pct}%`; };
        window.addEventListener("voice-model", prog); ended?.then?.(() => { window.removeEventListener("voice-model", prog); if (input.placeholder.startsWith("Getting")) input.placeholder = PH; }); } // (update 1313, 1314)
    };
    const startSession = () => {
      const { listener } = listenMod;
      L = listener({
        onText: (t) => { if (!listening) return; input.value = t; input.scrollTop = input.scrollHeight; if (t) voiceUsed = true; },
        onBlocked: () => { stopListening(); input.placeholder = "Microphone blocked: allow it for this site in the browser\u2019s settings"; },
        // (update 1308) the button lights up and says Listening only once the phone says the microphone is on; cut off: said
        onLive: () => { if (!listening) return; mic?.classList.add("on"); panel?.querySelector(".cal-foot")?.classList.add("rec"); if (!input.value.trim()) input.placeholder = "Listening\u2026 tap Ask when you\u2019re done"; },
        onCut: (why) => { if (!listening) return; listening = false; L = null; mic?.classList.remove("on", "starting"); mic?.setAttribute("aria-pressed", "false"); panel?.querySelector(".cal-foot")?.classList.remove("rec"); input.placeholder = `The microphone was cut off (${why}). Tap the mic to try again`; },
        // (update 646) iPhone: a pause ends the listening (a restart wouldn't hear): what you said stays, ready to send
        onPause: (t) => { if (!listening) return; listening = false; L = null; if (t) { input.value = t; committed = t; voiceUsed = true; } else setTimeout(() => { if (!input.value.trim()) input.placeholder = `Nothing heard (${listenMod.whyNothing()})`; }, 0);
          mic?.classList.remove("on", "starting"); mic?.setAttribute("aria-pressed", "false"); panel?.querySelector(".cal-foot")?.classList.remove("rec");
          input.placeholder = PH; if (t) input.setAttribute("data-hint", "Tap Ask to send, or the mic to say more"); },
      });
      L.start(committed);
    };
    const go = async () => { if (listening) { listening = false; const l = L; L = null; stopListening(); if (l) { const t2 = await l.stop(); if (t2) input.value = t2; } } const t = input.value.trim(); if (!t || busy) return; input.value = ""; committed = ""; const v = voiceUsed; voiceUsed = false; ask(t, { voice: v }); };
    send.addEventListener("click", go);
    const foldHello = () => { if (!helloFolded && !chat.length) { helloFolded = true; helloOpen = false; draw(); } }; input.addEventListener("pointerdown", foldHello); input.addEventListener("keydown", foldHello); /* (update 925: tapping in, or typing, folds the hello; the box's own focus on opening doesn't) */
    if (matchMedia("(max-width: 640px)").matches) { input.rows = 1; const grow = () => { input.style.height = "auto"; input.style.height = `${Math.min(input.scrollHeight + 2, 96)}px`; }; input.addEventListener("input", grow); } /* (update 924) */
    input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); go(); } });
    mic?.addEventListener("click", () => {
      if (listening) { stopListening(); input.focus(); return; }
      if (busy) return;
      committed = input.value.trim(); listening = true;
      try { startSession(); } catch (err) { console.error(err); listening = false; return; }
      mic.classList.add("starting"); mic.setAttribute("aria-pressed", "true"); // (update 1308: "on" once it's really listening)
      if (listening && !mic.classList.contains("on")) input.placeholder = "Starting the microphone\u2026";
    });
    const close = el("button", { type: "button", class: "gx-pop-x", "aria-label": "Close Cal" }, "✕");
    close.addEventListener("click", closeCallie);
    const histBtn = el("button", { type: "button", class: "link small cal-hist-btn" }, "History");
    histBtn.addEventListener("click", () => { showHist = !showHist; histBtn.textContent = showHist ? "Back" : "History"; draw(); });
    const fresh = el("button", { type: "button", class: "link small" }, "New chat");
    fresh.addEventListener("click", () => { showHist = false; histBtn.textContent = "History"; chat.length = 0; lastPlayers = []; pending = null; resetStrategy(); busy = false; editing = -1; helloFolded = false; helloOpen = false; draw(); });
    panel = el("div", { class: "cal-wrap", hidden: true }, [
      el("div", { class: "cal-back" }),
      el("section", { class: "cal", role: "dialog", "aria-modal": "true", "aria-label": "Cal, your data assistant" }, [
        el("header", { class: "cal-head" }, [el("span", { class: "cal-ava cal-ava-walk", "aria-hidden": "true" }) /* (update 661: Cal in full, walking with his bag) */, el("div", {}, [el("strong", {}, "Cal"), el("span", { class: "muted small" }, "Your AI Caddie")]), histBtn, fresh, close]),
        el("div", { class: "cal-log", "aria-live": "polite" }),
        el("div", { class: "cal-foot" }, [input, mic, send]),
      ]),
    ]);
    panel.querySelector(".cal-back").addEventListener("click", closeCallie);
    panel.addEventListener("keydown", (e) => { if (e.key === "Escape") closeCallie(); });
    document.body.appendChild(panel);
  }
  panel.hidden = false;
  document.documentElement.classList.add("cal-open");
  fitToKeyboard();
  const seen = await playersYouCanSee();
  exList = examples(seen, seen.length > 1 ? await tourLeader() : null);
  draw();
  // (update 957) on the course: Cal says it's your caddie, with caddie examples
  currentRound().then((rr) => { onCourse = rr?.cur || null; if (onCourse) { exList = ["I made a 5", "What club from 150?", "How did I play this hole last time?", "Read me my card"]; draw(); } }).catch(() => {});
}
/* (update 644) a shot said to Cal ("I just hit a 5 iron to the green with 25 ft left"): added to your round in progress,
   as the next shot on the hole you're on. The round page does the adding (the same as its own Voice input). */
const SHOT_TALK = /\b(i|just|then)\s+(just\s+)?(hit|holed|made|missed|chipped|pitched|putted|drove|teed off|laid up|punched|bladed|topped|sank|duffed|lagged|tapped in)\b|^\s*(hit|holed|made|missed|chipped|putted|sank|drove)\b|\b(\d{1,2}|a|my)\s?-?(iron|wood|hybrid|wedge|i)\b.{0,40}\b(to|into|on|in|onto|over|short of)\s+(the\s+)?(green|fairway|rough|bunker|sand|trap|water|trees|fringe|hole)\b|\bdriver\b.{0,30}\b(fairway|rough|bunker|trees|water)\b/i;
export async function shotFromTalk(text) {
  // (update 1309) what was misheard ("I missed the butt by 3 feet") is fixed before deciding it's a shot
  const { parseShots, golfFix } = await import("./voiceShots.js");
  text = golfFix(text);
  if (!SHOT_TALK.test(text) || /\?\s*$/.test(text) || /^\s*(how|what|who|which|when|where|why|is|are|does|do|did|can|should)\b/i.test(text)) return null;
  const r = parseShots(text, { bag: [] });
  if (!r.shots.length || !r.shots.some((x) => x.endLie)) return null;
  const { getState } = await import("./auth.js"), st = getState();
  const { myEntryKey } = await import("./views/dataEntry.js"), { watchMyRounds } = await import("./rounds.js");
  const list = await new Promise((res) => { let un = null, done = false; const end = (l) => { if (done) return; done = true; try { un?.(); } catch { /* */ } res(l); };
    un = watchMyRounds(st, myEntryKey(st), (l) => { if (l.length) end(l); }); setTimeout(() => end([]), 4000); });
  const cur = list.find((rd) => rd.status !== "complete" && (!rd.ownerUid || rd.ownerUid === st.user?.uid));
  if (!cur) return { text: "You don\u2019t have a round in progress to add that to. Start one on **Enter New Round**.", go: { href: "#/entry/new", label: "Start a round \u2192", nav: true } };
  if (cur.mode === "quick") return { text: `Your round${cur.course ? ` at **${cur.course}**` : ""} is a scores-only round, so there are no shots to add to.` };
  const href = `#/entry/${encodeURIComponent(cur.playerKey || myEntryKey(st))}/${cur.id}`;
  try { sessionStorage.setItem("cal.shot", JSON.stringify({ text, round: cur.id, at: Date.now() })); } catch { /* */ }
  return { text: `Adding that to your round${cur.course ? ` at **${cur.course}**` : ""}.`, go: { href, label: "Open the round \u2192", nav: true }, href };
}
/* (update 685) the round in progress: "take me to my current round", "look up my round", "what hole am I on" */
const CUR_ROUND = /\b(current|my|today'?s|ongoing|live|open)\s+(round|scorecard|card)\b|\bround\s+(i'?m|i am)\s+(currently\s+)?(playing|on|in)\b|\b(what|which)\s+hole\s+(am\s+i|i'?m)\s+(currently\s+)?on\b|\bwhere\s+am\s+i\b.{0,20}\bround\b/i;
// (update 942) the natural ways of asking about your own round in progress: "what hole am I currently playing", "which hole are
// we on", "what's my score so far", "how am I doing today", "what hole is next", "where am I on the course"
const CUR_ROUND2 = /\b(what|which)\s+hole\b.{0,25}\b(am\s+i|i'?m|are\s+we|we'?re|is\s+(this|it|next)|next)\b|\b(what|which)\s+hole\s+(is\s+)?(next|now)\b|\bwhat'?s?\s+(is\s+)?my\s+(score|total)\b.{0,20}(so\s+far|today|now|round)?|\bhow\s+am\s+i\s+(doing|playing|scoring)\b.{0,20}\b(today|so\s+far|this\s+round|now)\b|\bwhere\s+am\s+i\b.{0,25}\b(course|round|hole)\b|\b(my|this)\s+(current\s+)?hole\b|\bhole\s+(am\s+i|i'?m)\s+(currently\s+)?(on|playing|at)\b/i;
async function currentRound() {
  const { getState } = await import("./auth.js"), st = getState();
  const { myEntryKey } = await import("./views/dataEntry.js"), { watchMyRounds } = await import("./rounds.js");
  const list = await new Promise((res) => { let un = null, done = false; const end = (l) => { if (done) return; done = true; try { un?.(); } catch { /* */ } res(l); };
    un = watchMyRounds(st, myEntryKey(st), (l) => { if (l.length) end(l); }); setTimeout(() => end([]), 4000); });
  const mine = (rd) => rd.status !== "complete" && (!rd.ownerUid || rd.ownerUid === st.user?.uid);
  const P = window.__calRoundPage, onPage = P && window.__calShotPage === P.tok ? list.find((rd) => rd.id === P.id && mine(rd)) : null; /* (update 1446) the round open on screen first */
  const cur = onPage || list.find(mine);
  return cur ? { cur, href: `#/entry/${encodeURIComponent(cur.playerKey || myEntryKey(st))}/${cur.id}` } : null;
}
async function roundAnswer(q) {
  if (!CUR_ROUND.test(q) && !CUR_ROUND2.test(q)) return null;
  const r = await currentRound().catch(() => null);
  if (!r) return { text: "You don\u2019t have a round in progress. Start one on **Enter New Round**.", go: { href: "#/entry/new", label: "Start a round \u2192", nav: true } };
  let hole = null, done = 0, strokes = 0, par = 0;
  try { const { roundHoleScore } = await import("./roundCalc.js"), { curHole } = await import("./caddie.js"); const hs = r.cur.holes || []; hole = hs.some((hh) => !roundHoleScore(r.cur, hh).done) ? curHole(r.cur) : null; /* (update 1446) the same hole Cal saves shots to */
    for (const hh of hs) { const sc = roundHoleScore(r.cur, hh); if (sc.done) { done++; strokes += sc.strokes; par += Number(hh.par) || 0; } } } catch { /* */ }
  // (update 942) and the score so far
  const tp = par ? strokes - par : null, tpTxt = tp == null ? "" : tp === 0 ? "even par" : tp > 0 ? `${tp} over par` : `${-tp} under par`;
  const score = done ? ` You\u2019ve finished ${done} hole${done === 1 ? "" : "s"}: ${strokes} strokes${tpTxt ? `, ${tpTxt}` : ""}.` : "";
  const where = `${r.cur.course ? ` at **${r.cur.course}**` : ""}${hole ? `, on hole **${hole}**` : ""}`;
  const ask = /^\s*(what|which|where|how)\b/i.test(q);
  return { text: ask ? `You\u2019re playing your round${where}.${score}` : `Opening your round${where}.`, go: { href: r.href, label: "Open the round \u2192", nav: true }, auto: !ask, href: r.href };
}

/** (update 644) hold the header's Cal: what was said, asked (or a shot, added) without opening Cal first */
export async function askHeld(text, { hole = null, shotsOnly = false } = {}) { /* (update 1448) hole: from the round page's mic */
  const t = String(text || "").trim(); if (!t) return;
  /* (update 1451) the round page's red mic: always the hole's data, answered in the small pop-up, never Cal's chat or a question */
  if (shotsOnly) {
    const C = await import("./caddie.js");
    const cd = await caddieTry(t, hole, true);
    let msg = cd?.text;
    if (cd?.delegate === "strategy") msg = (await answerStrategy(cd.q).catch(() => null))?.text || "I couldn’t work out the strategy for that hole just now."; // (update 1452)
    msg ||= `I couldn’t add that to the hole. Try like “driver to the fairway, 150 left”.`;
    C.toast(msg, Math.max(4500, Math.min(15000, msg.length * 60))); C.speak(msg); chat.push({ who: "me", text: t }, { who: "callie", text: msg, strat: true }); /* (a longer answer stays up longer) */
    return;
  }
  // (update 956) the caddie: a score, a shot, a hole change … saved straight into the round, a small pop-up saying what was done
  // (and said out loud), without opening Cal; anything else Cal answers opens Cal, also said out loud
  { const cd = await caddieTry(t, hole);
    if (cd?.hush) { (await import("./caddie.js")).hush(); return; }
    if (cd && cd.toast) { const C = await import("./caddie.js"); C.toast(cd.text); C.speak(cd.text); chat.push({ who: "me", text: t }, { who: "callie", text: cd.text, strat: true }); return; }
    if (cd) { await openCallie(); chat.push({ who: "me", text: t });
      if (cd.delegate === "strategy") { const res = await answerStrategy(cd.q).catch(() => ({ text: "I couldn\u2019t work out the strategy for that hole just now." })); chat.push({ who: "callie", q: t, ...res, strat: true }); draw(); say(res.text); return; }
      const { toast: _t, asking: _a, ...m } = cd; void _t; void _a; chat.push({ who: "callie", q: t, ...m, strat: true }); draw(); say(cd.text); return; } }
  const ra = await roundAnswer(t).catch(() => null); // (update 685)
  if (ra?.auto && ra.href) { goShot(ra.href); return; }
  const shot = ra ? null : await shotFromTalk(t).catch((err) => { console.error(err); return null; });
  if (shot?.href) { goShot(shot.href); return; }
  await openCallie(); askVoice = true;
  if (ra || shot) { const { auto, href, ...m } = ra || shot; void auto; void href; chat.push({ who: "me", text: t }, { who: "callie", ...m, strat: true }); draw(); return; }
  ask(t, { voice: true });
}
function goShot(href) {
  closeCallie();
  if (location.hash === href) window.dispatchEvent(new Event("cal-shot")); else location.hash = href;
}

/* (update 643) Cal as a guide round the site: "start a new round", "take me to practice", "where are my goals?" */
const PAGES = [
  ["Enter New Round", /\b(enter|start|add|log|record|input|put in|submit|new|track|play)\b.{0,25}\b(round|scores?|scorecard)\b|\bscorecard\b|\bnew round\b/i],
  ["Course Prep", /\bcourse prep\b|\bstrategy maps?\b|\bcourse (maps?|reports?)\b|\byardage book\b|\bprep(are)? for (a |the )?(course|tournament|event)\b/i],
  ["Practice", /\bpractic(e|ing)\b|\bdrills?\b|\brange session\b/i],
  ["Goals", /\bgoals?\b/i],
  ["Stats", /\bstats? (page|tab)\b|\bdashboard\b|\bplayer stats\b|^\s*(my |the )?stats\s*[.!?]*\s*$/i],
  ["Compare", /\bcompare (page|tab|tool)\b|\bcomparisons?\b|^\s*(open|go to|take me to|show me)\s+(the\s+)?compare\b/i],
  ["Leaderboards", /\bleaderboards?\b|\brankings? (page|tab)\b/i],
  ["Event Feed", /\bevent feed\b|\blive (feed|scores?|scoring|leaderboard)\b/i],
  ["Home", /\bhome( ?page| screen)?\b/i],
  ["WITB", /\bwitb\b|\bwhat'?s in (the|my|his|her|their) bag\b|\b(my|the) bag\b|\bequipment\b/i],
  ["Chat", /\b(chat|messages?|inbox)\b|\b(talk|write|message) (to )?(an )?analysts?\b/i],
  ["Profile", /\b(my )?(profile|account|settings)\b/i],
  ["User Access", /\buser access\b|\b(add|invite|manage) (a |new )?(users?|clients?)\b/i],
  ["Upload Data", /\bupload( data)?\b|\bimport data\b|\brebuild (maps|rankings)\b/i],
];
const NAV_GO = /\b(take me|bring me|go(ing)? (to|back)|navigate|open|show me|get me to|jump to|switch to|let me|i want to|i'?d like to|i need to|start|enter|add|log|record)\b/i;
const NAV_ASK = /^\s*(where|how|what|which|can|is|are|do)\b/i;
// (update 873) Cal's guide to the site (siteGuide.js), plus the headings seen on pages since (learned as they open)
async function guideAnswer(q) {
  const G = await import("./siteGuide.js"); if (!G.GUIDE_Q.test(q)) return null;
  const st = getState(), admin = !!st.isAdmin;
  const learned = (() => { try { return learnedHeadings().slice(0, 300).map((x) => ({ name: x.text, where: x.page, href: x.href, view: x.view, head: x.text, what: "", keys: x.text })); } catch { return []; } })();
  const hits = G.matchFeatures(q, learned), best = hits[0]?.score || 0;
  const pickF = []; for (const h of hits) { if (pickF.length >= 3 || h.score < Math.max(2, best - 3)) break; if (!pickF.some((x) => x.name === h.f.name)) pickF.push(h.f); }
  const hrefOf = (f) => (f.view ? statsViewHref(f.view) : admin && f.adminHref ? f.adminHref : f.href);
  const open = pickF.filter((f) => hrefOf(f));
  if (!open.length) {
    const pages = siteLinks().slice(0, 12).map((p) => p.label).join(", ");
    return { text: `I couldn’t place that on the site. The pages are: ${pages}. Tell me a bit more about what you want to see (a player, a stat, a course) and I’ll point you to it, or ask me the question itself and I’ll try to answer it.` };
  }
  const [a, ...rest] = open, line = (f) => `${String(f.where).endsWith(f.name) ? `**${f.where}**` : `**${f.name}** on **${f.where}**`}${f.what ? `: ${f.what}` : ""}`;
  const text = [`The best place for that: ${line(a)}.`, rest.length ? `Also worth a look: ${rest.map(line).join("; ")}.` : "", "Let me know if that’s not what you’re looking for and I’ll find something closer."].filter(Boolean).join("\n\n");
  return { text, guide: open.map((f) => ({ label: `Open ${f.name} →`, href: hrefOf(f), view: f.view || null, sel: f.sel || null, head: f.head || f.name })) };
}
// (update 955) what a "start a round" request says about the round: the course (after "at" / "on"), the tees, the day,
// 9 holes, and whether to use the saved scorecard
function roundPrefill(q) {
  const t = String(q || "").replace(/[.!?]+\s*$/, ""), out = {};
  const tail = "(?=\\s+(?:using|with|from|off|on|playing|today|yesterday|this|tomorrow|the\\s+\\w+\\s+tees|\\w+\\s+tees|tees|for\\s+9|9\\s+holes|nine|18|and)\\b|,|$)";
  const CRS = (pre) => t.match(new RegExp(`\\b${pre}\\s+(?:the\\s+)?([a-z0-9'&.\\- ]+?)${tail}`, "i")), m = CRS("at") || CRS("on");
  if (m && !/^(the\s+)?(\d+|nine|9|18|today|yesterday|my|a|an)\b/i.test(m[1].trim())) out.course = m[1].trim();
  const tm = t.match(/\b(?:from|off|play(?:ing)?)?\s*(?:the\s+)?([a-z]+(?:\s[a-z]+)?)\s+tees\b/i); if (tm && !/^(the|my|saved)$/i.test(tm[1])) out.tees = tm[1].replace(/^(the|from|off)\s+/i, "").trim();
  const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  if (/\byesterday\b/i.test(t)) { const d = new Date(); d.setDate(d.getDate() - 1); out.date = iso(d); } else if (/\btoday\b/i.test(t)) out.date = iso(new Date());
  if (/\b(9|nine)\s*(-\s*)?holes?\b|\bfront nine\b|\bback nine\b/i.test(t)) out.holes = 9;
  if (/\bsaved\b|\bmy (score)?card\b/i.test(t)) out.saved = true;
  return Object.keys(out).length ? out : null;
}
function navAnswer(q) {
  const t = String(q || "").trim(), words = t.split(/\s+/).length;
  const hit = PAGES.find(([, re]) => re.test(t));
  if (!hit || !(NAV_GO.test(t) || NAV_ASK.test(t) || words <= 4)) return null;
  const page = siteLinks().find((p) => p.label === hit[0]);
  if (!page) return { text: `**${hit[0]}** isn\u2019t open to you in this portal.` };
  const where = page.section ? ` (under **${page.section}**)` : "";
  const ask = NAV_ASK.test(t) && !/\b(take me|bring me|go to|open)\b/i.test(t);
  return { text: ask ? `That\u2019s **${page.label}**${where}.` : `Taking you to **${page.label}**${where}.`, go: { href: page.href, label: `Open ${page.label} \u2192`, nav: true }, auto: !ask };
}
// (update 924) a phone's keyboard: the panel sits just above it, never taller than the space left (the bottom bar hides meanwhile)
let vvOn = false;
function fitToKeyboard() {
  const vv = window.visualViewport; if (!vv || vvOn) return; vvOn = true;
  const fit = () => { if (!panel || panel.hidden) return; const box = panel.querySelector(".cal"), H = document.documentElement;
    const kb = window.innerHeight - vv.height > 120 && matchMedia("(max-width: 640px)").matches; H.classList.toggle("kb-open", kb);
    const set = (k, v) => (v ? box.style.setProperty(k, v, "important") : box.style.removeProperty(k)); // (the phone CSS sets these with !important)
    if (!kb) { set("top", ""); set("bottom", ""); set("max-height", ""); return; }
    set("max-height", `${vv.height - 16}px`); set("top", "auto"); set("bottom", `${Math.max(8, window.innerHeight - (vv.offsetTop + vv.height) + 8)}px`); }; // (anchored above the keyboard, whatever its height)
  vv.addEventListener("resize", fit); vv.addEventListener("scroll", fit);
  document.addEventListener("focusin", () => setTimeout(fit, 60)); document.addEventListener("focusout", () => setTimeout(fit, 120));
  new MutationObserver(() => requestAnimationFrame(fit)).observe(panel, { childList: true, subtree: true });
}
export function closeCallie() {
  if (!panel) return;
  document.documentElement.classList.remove("kb-open");
  try { panel.querySelector(".cal-mic.on")?.click(); } catch { /* */ } // (update 593: closing stops listening)
  panel.hidden = true;
  document.documentElement.classList.remove("cal-open");
  document.querySelector(".callie-link")?.focus();
}
window.addEventListener("hashchange", () => { if (panel && !panel.hidden && /#\/comparisons\?ask=/.test(location.hash)) closeCallie(); });
