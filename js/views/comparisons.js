/*
 * Comparisons (update 1141): rebuilt from scratch. One screen:
 *   · Ask Cal (it fills every filter, marked ✦, all still editable), or set it yourself
 *   · A and B: who, and filters (tour, season, recent rounds or events, tournament, course, round, month, club or ball, dates)
 *   · What to compare: each part of the game on or off, its distances and lies, the traditional stats, and
 *     strokes gained per round or per shot
 * Then A against B part by part: SG, by distance, by lie and the part's stats, with a score per part.
 * Links still work: ?player=, ?tour=, ?pick=win:N / years:a,b / cond:dim:value, ?ask=… (&plan=1 from Callie), ?prods=1.
 */
import { shotMapData, smxCalc } from "../shotMap.js"; // (update 1255; 1257: and its grids for the PDF)
import { el, mount } from "../ui.js";
import { currentPlayer } from "../current.js"; // (update 1611: the header's player first in the player list)
import * as TP from "../tourPick.js";
import { getState } from "../auth.js";
import { effectiveTeam } from "../preview.js";
import { teamLabels, plainName } from "../names.js";
import { fmtStat, statDef, gearInfo } from "../sg.js";
import { sgRounds, stretchOf, statBlocks, products, confidence } from "../compareData.js";
import { readAsk, matchEvents } from "../compareAsk.js";
import { pctColor } from "../defs.js"; // (update 1248: rank colours)

async function goOutlook(keys) {
  try { const OV = await import("./outlookView.js"); OV.wantOutlook(keys); } catch (e) { console.warn(e); }
  const a = document.querySelector('a[data-view="scout"]');
  if (a) a.click(); else location.hash = "#/dashboard?view=scout";
}

const PARTS = [["OTT", "Off the tee"], ["APP", "Approach"], ["ARG", "Around the green"], ["PUTT", "Putting"]];
const PART = Object.fromEntries(PARTS);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/* (update 1276) a round's day as YYYY-MM-DD, whatever form the date came in */
const dk = (d) => { if (d == null || d === "") return ""; if (typeof d === "object" && typeof d.toDate === "function") d = d.toDate(); if (d instanceof Date) return Number.isNaN(+d) ? "" : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; const t = String(d); if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10); const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(t); if (m) { const y = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${y}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`; } const x = new Date(t); return Number.isNaN(+x) ? t.slice(0, 10) : dk(x); };
/* (update 1612) a "leave these out" range open at one end: "Not before 2/12/2026" (an end only) or "Not after 2/12/2026" (a start only) */
const mdy = (x) => { const [y, m, d] = String(x).split("-"); return `${Number(m)}/${Number(d)}/${y}`; };
const xLabel = (v) => (v.from && v.to ? `Not ${dLabel(v)}` : v.to ? `Not before ${mdy(v.to)}` : `Not after ${mdy(v.from)}`);
const dLabel = (v) => { const f = (x) => { if (!x) return null; const [y, m, dd] = x.split("-"); return `${MONTHS[Number(m) - 1]} ${Number(dd)}, ${y}`; }; const a = f(v.from), b = f(v.to); return a && b ? (a === b ? a : `${a} \u2013 ${b}`) : a ? `From ${a}` : `To ${b}`; };
const yearOf = (rd) => String(rd.year || dk(rd.date).slice(0, 4));
const monthOf = (rd) => { const m = /^\d{4}-(\d{2})/.exec(dk(rd.date)); return m ? Number(m[1]) - 1 : null; };
const evKey = (rd) => `${rd.event}|${yearOf(rd)}`;
const rdId = (rd) => `${rd.pk || ""}|${dk(rd.date)}|${rd.event || ""}|${rd.roundNo || ""}`; /* (update 1144: whose, in a group) */
const sgN = (v, dp) => { if (v == null || !Number.isFinite(v)) return "—"; const t = Math.abs(v).toFixed(dp); return Number(t) === 0 ? t : `${v > 0 ? "+" : "−"}${t}`; }; /* (no "−0.00") */
const sg2 = (v) => sgN(v, 2);
const sg3 = (v) => sgN(v, 3);
const n0 = (v) => Math.round(v || 0).toLocaleString();
/* (update 1275) players by their full name everywhere here */
const fullName = (s) => plainName(String(s || "")).trim() || String(s || "");
const lastName = (s) => { const w = plainName(String(s || "")).trim().split(/\s+/).filter((x) => !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(x)); return w.length ? w[w.length - 1] : String(s || ""); };
const lieOk = (l) => l && !/^(none|null|na|n\/a)$/i.test(l);
const distOk = (d) => d && !/^(none|null|na|n\/a)$/i.test(d);
const lead = (s) => { const m = /(\d+(?:\.\d+)?)/.exec(String(s)); const v = m ? Number(m[1]) : 9999; return /^</.test(String(s).trim()) ? v - 0.5 : /^>/.test(String(s).trim()) ? v + 0.5 : v; };
const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* */ } } };

/* the kinds of filter, in the order "+ filter" offers them */
const KINDS = [
  ["rest", "Exclude the other group"], /* (update 1144: first, so it's easy to find) */
  ["tour", "Tour"], ["year", "Season"], ["recent", "Recent form"], ["event", "Tournament"], ["course", "Course"],
  ["round", "Round"], ["month", "Month"], ["gear", "Club or ball"], ["dates", "Dates"], ["pl", "Players"],
];
/* (update 1180) a box can hold players, the top 1/5/10 (their average), everyone else, or products (every player's shots) */
const FIELD_KINDS = new Set(["tour", "year", "event", "course", "round", "month", "dates"]);
const kindOk = (w, k) => (!w?.kind ? k !== "pl" : FIELD_KINDS.has(k) || (k === "pl" && w.kind === "prod"));
const phone = () => { try { return matchMedia("(hover: none) and (pointer: coarse)").matches; } catch { return false; } };
const plural = (t) => (/s$/i.test(t) ? t : /y$/i.test(t) ? `${t}s` : /h$/i.test(t) ? `${t}es` : `${t}s`);
const gBrand = (v) => gearInfo(v).brand || "\u2014", gModel = (v) => gearInfo(v).model || "";
const prodTxt = (v) => `${gBrand(v)} ${gModel(v)}`.trim();
const specLabel = (x) => (x.t === "type" ? `All ${plural(x.type).toLowerCase()}` : x.t === "brand" ? (x.type ? `${x.brand} ${plural(x.type).toLowerCase()}` : `All ${x.brand}`) : prodTxt(x.v));
const specKey = (x) => (x.t === "model" ? `m|${x.v}` : `${x.t}|${x.type}|${x.brand || ""}`);
const specHit = (x, v) => { if (!v) return false; if (x.t === "model") return v === x.v; const g = gearInfo(v); return (x.type == null || g.kind === x.type) && (x.t === "type" || g.brand === x.brand); }; /* (update 1247: a brand with no type: every club and ball of it) */
const shotVals = (x) => [x.gear, x.ball ? `Ball|${x.ball}` : null];
const WINDOW_TYPES = new Set(["last", "prev", "lastEv", "prevEv", "best", "worst", "stretch", "rest"]);

export async function render(main) {
  const state = getState();
  const team = effectiveTeam(state);
  let players = [];
  if (state.isAdmin && !team.preview) { try { players = [...(await (await import("../store.js")).adminAllClients()).labels].map(([k, l]) => [k, plainName(l)]); } catch { players = []; } }
  else if (team.isTeam) players = [...teamLabels(team.teamAccess)];
  const self = !state.isAdmin && !team.isTeam && state.profile?.clientKey ? [state.profile.clientKey, state.profile.name || "Me"] : null;
  if (self && !players.some(([k]) => k === self[0])) players.unshift(self);
  players.sort((a, b) => String(a[1]).localeCompare(String(b[1])));
  const labelOf = (k) => players.find(([x]) => x === k)?.[1] || k;

  const q = new URLSearchParams(location.hash.split("?")[1] || "");
  let start = null;
  const wanted = q.get("player");
  if (self) start = { key: self[0], label: self[1] };
  else if (wanted && players.some(([k]) => k === wanted)) start = { key: wanted, label: labelOf(wanted) };
  else if (players.length === 1) start = { key: players[0][0], label: players[0][1] };
  else { try { const c = (await import("../current.js")).autoPlayer(); if (c && players.some(([k]) => k === c.key)) start = { key: c.key, label: labelOf(c.key) }; } catch { /* none */ } }
  if (!start) { const k = ls.get("ta:cmp2:player"); if (k && players.some(([x]) => x === k)) start = { key: k, label: labelOf(k) }; }

  /* ---------------- state ---------------- */
  let sid = 0;
  const slot = (who) => ({ id: ++sid, who, chips: [] }); /* (update 1248: an id, for the battle royale's extra boxes) */
  const S = {
    A: slot(start), B: slot(start), per: ls.get("ta:cmp2:per") === "shot" ? "shot" : "round",
    parts: Object.fromEntries(PARTS.map(([c]) => [c, { on: true, d: new Set(), l: new Set() }])), stats: true,
    view: "input", calText: "",
    /* (update 1248) what is compared (players, a player against themself, products), head to head or a battle royale of 3–8,
       products from every player or one player's own bag, and the battle royale's boxes after A and B */
    mode: "self", fmt: "royale", /* (update 1326) always the battle royale layout, starting with two boxes */ prodBy: "field", more: [], fineOpen: false, royPart: null, calBusy: "", calErr: "", calSaid: "", calNotes: [],
  };
  const rawBy = new Map(); // player key → their rounds (null while loading)
  const waiting = new Map();
  async function loadKey(k) {
    if (!k || rawBy.has(k)) return;
    if (waiting.has(k)) return waiting.get(k);
    const p = (async () => {
      let rs = [];
      try { const { loadSource } = await import("../reportGen.js"); const res = await loadSource("tour", k, labelOf(k), { detail: false }); rs = res?.me?.rounds || []; } catch (e) { console.warn(e); }
      rawBy.set(k, rs); waiting.delete(k);
    })();
    waiting.set(k, p);
    return p;
  }
  /* (update 1144) a side can be a group of players: who = { key, label, members: [{ key, label }] }, their rounds pooled (each tagged pk) */
  const membersOf = (w) => (!w || w.kind ? [] : w.members || [w]); /* (update 1180: top, everyone else and products have no members) */
  const groupWho = (ms) => (ms.length === 1 ? { key: ms[0].key, label: ms[0].label }
    : { key: `grp:${ms.map((m) => m.key).sort().join("+")}`, label: ms.length <= 3 ? ms.map((m) => fullName(m.label)).join(" + ") : `${ms.slice(0, 2).map((m) => fullName(m.label)).join(", ")} + ${ms.length - 2} more`, members: ms });
  const whoName = (w) => (!w ? "?" : w.kind || w.members ? w.label : fullName(w.label));
  const pooled = new Map();
  /* (update 1180) every player's rounds (the newest stats file's shot detail), for Top N, Everyone else and products */
  let FIELD = null, fieldWhy = "", fieldP = null;
  async function loadField() {
    if (FIELD || fieldWhy) return; if (fieldP) return fieldP;
    fieldP = (async () => {
      try {
        const { watchNewestDataset } = await import("../fieldSummary.js");
        const ds = await new Promise((res) => { let done = false, stop = () => {}; stop = watchNewestDataset((d) => { if (done) return; done = true; setTimeout(() => stop(), 0); res(d); }); });
        if (!ds) { fieldWhy = "No stats file yet."; return; }
        const FS = await import("../fieldStore.js"), at = ds.uploadedAt?.toMillis?.() ?? 0;
        const tours = (await FS.detailTours(ds.id))?.tours || [], t0 = TP.getTour();
        const T = t0 && t0 !== TP.ALL_TOURS && tours.includes(t0) ? t0 : tours.length > 1 && phone() ? tours[0] : tours.length > 1 ? "all" : undefined;
        const res = await FS.getFieldDetail(ds.id, at, { ...(T !== undefined ? { tour: T } : {}), newest: phone() ? 1 : 3 });
        if (!res?.players?.length) { fieldWhy = res?.why === "phone" ? "Every player\u2019s shots are too big for this phone. Use a computer for Top, Everyone else and Products." : "The stats file has no shot detail for every player yet."; return; }
        const names = new Map(), all = [];
        for (const p0 of res.players) { names.set(p0.key, plainName(p0.name || p0.key)); for (const rd of p0.rounds) all.push({ ...rd, pk: p0.key }); }
        FIELD = { all, names };
      } catch (e) { console.warn(e); fieldWhy = "Couldn\u2019t read every player\u2019s shots just now."; }
    })();
    return fieldP;
  }
  const memo = new Map(); /* worked-out rounds, cleared each draw (the whole field is big) */
  const keyOf = (w) => (w ? w.key : "");
  const nameKey = (t) => plainName(String(t || "")).toLowerCase().replace(/[^a-z]/g, "");
  /** the top n players by SG: Total per round with this box's filters; 10+ rounds (4+ when too few have 10) */
  function topPick(s) {
    const mk = `top|${s.who.n}|${JSON.stringify(s.chips)}`; if (memo.has(mk)) return memo.get(mk);
    const by = new Map();
    if (FIELD) for (const rd of sgRounds(FIELD.all).filter(baseOk(s.chips))) (by.get(rd.pk) || by.set(rd.pk, []).get(rd.pk)).push(rd);
    const tot = (rd) => rd.shots.reduce((t, x) => t + (x.sg || 0), 0);
    let minR = 10, c = [...by].filter(([, rs]) => rs.length >= minR);
    if (c.length < s.who.n) { minR = 4; c = [...by].filter(([, rs]) => rs.length >= minR); }
    const out = { minR, list: c.map(([k, rs]) => ({ key: k, name: FIELD.names.get(k) || k, rs, avg: rs.reduce((t, rd) => t + tot(rd), 0) / rs.length })).sort((a, b) => b.avg - a.avg).slice(0, s.who.n) };
    memo.set(mk, out); return out;
  }
  /** who "Everyone else" leaves out: the other box's players (or its top N) */
  function restOut(s) {
    const o = other(s), keys = new Set(), names = new Set();
    if (o.who?.kind === "top") for (const p of topPick(o).list) keys.add(p.key);
    else if (!o.who?.kind) for (const m of membersOf(o.who)) { keys.add(m.key); names.add(nameKey(m.label)); }
    if (FIELD && names.size) for (const [k, n] of FIELD.names) if (names.has(nameKey(n))) keys.add(k);
    return keys;
  }
  /** a product box's test for one shot (its own picks, or "all others of this type/brand" not in the other box) */
  function prodTest(s) {
    const w = s.who;
    if (!w.others) return (x) => shotVals(x).some((v) => w.specs.some((sp) => specHit(sp, v)));
    const ow = other(s).who, theirs = ow?.kind === "prod" && !ow.others ? ow.specs : [];
    const base = w.others.brand ? { t: "brand", type: w.others.type, brand: w.others.brand } : { t: "type", type: w.others.type };
    return (x) => shotVals(x).some((v) => specHit(base, v) && !theirs.some((sp) => specHit(sp, v)));
  }
  const raw = (s) => {
    if (s.who?.kind) {
      if (!FIELD) return [];
      if (s.who.kind === "top") return topPick(s).list.flatMap((p) => p.rs);
      if (s.who.kind === "rest") { const out = restOut(s), mk = `rest|${[...out].sort().join(",")}`; if (!pooled.has(mk)) pooled.set(mk, out.size ? FIELD.all.filter((rd) => !out.has(rd.pk)) : FIELD.all); return pooled.get(mk); }
      return FIELD.all;
    }
    const ms = membersOf(s.who); if (!ms.length) return [];
    if (ms.length === 1) return rawBy.get(ms[0].key) || [];
    let c = pooled.get(s.who.key);
    if (!c && ms.every((m) => rawBy.has(m.key))) { c = ms.flatMap((m) => (rawBy.get(m.key) || []).map((rd) => ({ ...rd, pk: m.key }))); pooled.set(s.who.key, c); }
    return c || [];
  };
  const busyOf = (s) => (s.who?.kind ? !FIELD && !fieldWhy : membersOf(s.who).some((m) => !rawBy.has(m.key)));
  const TAGS = "ABCDEFGH";
  const slotsAll = () => [S.A, S.B, ...S.more];
  const tagOf = (s) => TAGS[slotsAll().indexOf(s)] || "?";
  const slotCol = (s) => `var(--cx-c${Math.max(0, slotsAll().indexOf(s))})`;
  const oneWho = () => S.mode === "self" || (S.mode === "prod" && S.prodBy === "player"); /* one player for every box: the boxes differ by their filters */
  const loading = () => slotsAll().some(busyOf);
  const overlap = () => { const a = new Set(membersOf(S.A.who).map((m) => m.key)); return membersOf(S.B.who).some((m) => a.has(m.key)); };
  const other = (s) => (s === S.A ? S.B : S.A);
  const sameWho = () => S.A.who && S.B.who && S.A.who.key === S.B.who.key && !S.A.who.kind;

  /* ---------------- which rounds a slot has ---------------- */
  // same kind of filter: any of them (OR); different kinds: all of them (AND)
  function baseOk(chips) {
    const by = new Map();
    for (const c of chips) if (!WINDOW_TYPES.has(c.t) && c.t !== "gear") { const k = c.out ? `!${c.t}` : c.t; (by.get(k) || by.set(k, []).get(k)).push(c.v); } /* (update 1613: "!" a filter leaving them out) */
    const is = (t, v, rd) => (t === "tour" ? (rd.tour || "") === v : t === "year" ? yearOf(rd) === String(v) : t === "event" || t === "xevent" ? (String(v).startsWith("n:") ? rd.event === v.slice(2) /* (update 1610: a tournament by name, every year) */ : evKey(rd) === v)
      : t === "course" ? (rd.course || "") === v : t === "round" || t === "xround" ? String(rd.roundNo || "") === String(v) : t === "month" ? monthOf(rd) === Number(v)
        : t === "dates" || t === "xdates" ? (!v.from || dk(rd.date) >= v.from) && (!v.to || dk(rd.date) <= v.to) : t === "pl" ? rd.pk === v : true);
    return (rd) => {
      for (const [k, vs] of by) {
        const t = k.replace(/^!/, ""), out = k[0] === "!" || t === "xevent" || t === "xround" || t === "xdates";
        if (out ? vs.some((v) => is(t, v, rd)) : !vs.some((v) => is(t, v, rd))) return false;
      }
      return true;
    };
  }
  const gearOf = (chips, out = false) => { const g = chips.filter((c) => c.t === "gear" && !!c.out === out).map((c) => c.v); return g.length ? new Set(g) : null; }; /* (update 1613) out: the clubs or balls left out */
  const gearHit = (x, gs) => gs.has(x.gear) || (x.ball && gs.has(`Ball|${x.ball}`)) || (gs.brands ??= [...gs].filter((v) => v.startsWith("@b:")).map((v) => { const [tp, br] = v.slice(3).split("|"); return { t: "brand", type: tp || null, brand: br }; })).some((sp) => specHit(sp, x.gear) || (x.ball && specHit(sp, `Ball|${x.ball}`))); /* (update 1247: "@b:type|brand", a whole brand) */
  /** the SG rounds (oldest first) a slot's chips pick; skip: a chip left out (for counting the choices of one kind) */
  function roundsOf(s, skipKind = null, depth = 0) {
    const mk = `r|${s.id}|${skipKind}|${depth}|${keyOf(s.who)}|${JSON.stringify(s.chips)}|${keyOf(other(s).who)}|${JSON.stringify(other(s).chips)}`;
    if (memo.has(mk)) return memo.get(mk);
    const out = roundsOf0(s, skipKind, depth); memo.set(mk, out); return out;
  }
  function roundsOf0(s, skipKind, depth) {
    const chips = s.chips.filter((c) => !skipKind || kindOf(c.t) !== skipKind);
    let rs = sgRounds(raw(s)).filter(baseOk(chips));
    if (s.who?.kind === "prod") { const hit = prodTest(s); rs = rs.map((rd) => ({ ...rd, shots: rd.shots.filter(hit) })).filter((rd) => rd.shots.length); }
    const gs = gearOf(chips), gx = gearOf(chips, true);
    if (gs) rs = rs.map((rd) => ({ ...rd, shots: rd.shots.filter((x) => gearHit(x, gs)) })).filter((rd) => rd.shots.length);
    if (gx) rs = rs.map((rd) => ({ ...rd, shots: rd.shots.filter((x) => !gearHit(x, gx)) })).filter((rd) => rd.shots.length);
    /* (update 1613) the windows: kept ones narrow the rounds; one left out takes its rounds away (worked out on the rounds so far) */
    const chAll = (t) => chips.filter((c) => c.t === t);
    const ch = (t) => chips.find((c) => c.t === t);
    if (ch("rest") && depth < 1) { const o = other(s); if (o.who && s.who && overlap()) { const drop = new Set(roundsOf(o, null, depth + 1).map(rdId)); rs = rs.filter((rd) => !drop.has(rdId(rd))); } }
    const evOrder = () => [...new Set(rs.map(evKey))], tot = (rd) => rd.shots.reduce((t, x) => t + (x.sg || 0), 0);
    const win = (c) => { const t = c.t;
      if (t === "lastEv") { const keep = new Set(evOrder().slice(-c.v)); return rs.filter((rd) => keep.has(evKey(rd))); }
      if (t === "prevEv") { const n = c.v, o = evOrder(), keep = new Set(o.slice(-2 * n, -n)); return rs.filter((rd) => keep.has(evKey(rd))); }
      if (t === "last") return rs.slice(-c.v);
      if (t === "prev") return rs.slice(-2 * c.v, -c.v);
      if (t === "best" || t === "worst") { const n = c.v.pct ? Math.max(1, Math.round(rs.length * c.v.pct / 100)) : c.v.n;
        const keep = new Set([...rs].sort((a, b) => tot(b) - tot(a)).slice(t === "best" ? 0 : Math.max(0, rs.length - n), t === "best" ? n : rs.length).map(rdId)); return rs.filter((rd) => keep.has(rdId(rd))); }
      if (t === "stretch") return stretchOf(rs, c.v);
      return rs; };
    for (const t of ["lastEv", "prevEv", "last", "prev", "best", "worst", "stretch"]) for (const c of chAll(t)) {
      const w = win(c); if (!c.out) rs = w; else { const drop = new Set(w.map(rdId)); rs = rs.filter((rd) => !drop.has(rdId(rd))); } }
    return rs;
  }
  /** the same rounds with their other stats (fairways, GIR, proximity …): every round (not only SG ones) */
  function statRoundsOf(s, sgSet) {
    const chips = s.chips;
    let all = [...raw(s)].sort((a, b) => dk(a.date).localeCompare(dk(b.date))).filter(baseOk(chips));
    if (chips.some((c) => WINDOW_TYPES.has(c.t))) { const ids = new Set(sgSet.map(rdId)), evs = new Set(sgSet.map(evKey)); all = all.filter((rd) => ids.has(rdId(rd)) || (rd.eventLevel && evs.has(evKey(rd)))); }
    const gs = gearOf(chips), gx = gearOf(chips, true);
    if (gs) all = all.map((rd) => { const obs = (rd.obs || []).filter((o) => gearHit(o, gs)); return { ...rd, obs }; }).filter((rd) => rd.obs.length);
    if (gx) all = all.map((rd) => { const obs = (rd.obs || []).filter((o) => !gearHit(o, gx)); return { ...rd, obs }; }).filter((rd) => rd.obs.length);
    if (s.who?.kind === "prod") { const hit = prodTest(s); all = all.map((rd) => ({ ...rd, obs: (rd.obs || []).filter(hit) })).filter((rd) => rd.obs.length); }
    return all;
  }

  /* ---------------- what to compare ---------------- */
  const shotIn = (x) => { const p = S.parts[x.cat]; return !!p && p.on && (!p.d.size || p.d.has(x.dist)) && (!p.l.size || p.l.has(x.lie)); };
  const narrowed = () => PARTS.some(([c]) => !S.parts[c].on || S.parts[c].d.size || S.parts[c].l.size);
  const onParts = () => PARTS.filter(([c]) => S.parts[c].on).map(([c]) => c);
  function scopeText() {
    if (!narrowed()) return "everything";
    return onParts().map((c) => { const p = S.parts[c]; const bits = [...p.d, ...p.l]; return `${PART[c].toLowerCase()}${bits.length ? ` (${bits.join(", ")})` : ""}`; }).join(" + ") || "nothing";
  }
  const shotCount = (rs) => { let w = 0; for (const rd of rs) for (const x of rd.shots) if (shotIn(x)) w += x.w || 0; return w; };

  /* ---------------- names ---------------- */
  const chipText = (c) => c.label;
  /* (update 1610) a filter's chip: tap its name to change it */
  const editBtn = (c, fn) => el("button", { type: "button", class: "cx-chip-t", title: "Tap to change", "aria-label": `Change ${chipText(c)}`, onclick: fn }, chipText(c));
  function sideName(s) {
    const o = other(s), who = whoName(s.who);
    const mine = s.chips.filter((c) => c.t !== "tour").map(chipText), theirs = o.chips.filter((c) => c.t !== "tour").map(chipText);
    const differ = mine.join("|") !== theirs.join("|");
    if (!sameWho()) return differ && mine.length ? `${who} · ${mine.join(", ")}` : who;
    return mine.length ? mine.join(", ") : "All rounds";
  }

  const root = el("div", { class: "td bc cx" });
  mount(main, root);
  { const offT = TP.onTour(() => { if (!root.isConnected) { offT(); return; } draw(); }); }

  /* ---------------- chips ---------------- */
  const kindOf = (t) => (["last", "prev", "lastEv", "prevEv", "best", "worst", "stretch"].includes(t) ? "recent" : t === "xevent" ? "event" : t === "xround" ? "round" : t === "xdates" ? "dates" : t);
  function addChip(s, c) {
    const single = ["last", "prev", "lastEv", "prevEv", "best", "worst", "stretch", "rest"];
    /* (update 1613) out: a filter that leaves those rounds (or shots) out; one recent-form window kept and one left out at most */
    const same = (x) => !!x.out === !!c.out;
    if (kindOf(c.t) === "recent") s.chips = s.chips.filter((x) => !(kindOf(x.t) === "recent" && same(x)));
    else if (single.includes(c.t)) s.chips = s.chips.filter((x) => x.t !== c.t);
    /* (update 1343) a filter put on every box takes the place of the same filter in each box (it then shows once, above them) */
    if (c.all) s.chips = s.chips.filter((x) => !(x.t === c.t && same(x) && JSON.stringify(x.v) === JSON.stringify(c.v)));
    if (!s.chips.some((x) => x.t === c.t && same(x) && JSON.stringify(x.v) === JSON.stringify(c.v))) s.chips = [...s.chips, c];
    const order = KINDS.map(([k]) => k);
    s.chips.sort((a, b) => order.indexOf(kindOf(a.t)) - order.indexOf(kindOf(b.t)));
  }
  const defaultTour = (k) => { const t = TP.getTour(); if (!t || t === TP.ALL_TOURS) return null; return sgRounds(rawBy.get(k) || []).some((rd) => rd.tour === t) ? t : null; };
  function seasons(k) { return [...new Set(sgRounds(rawBy.get(k) || []).map(yearOf))].sort().reverse(); }
  function withTour(s) { if (!s.who || s.chips.some((c) => c.t === "tour")) return; const t0 = TP.getTour(), t = t0 && t0 !== TP.ALL_TOURS && sgRounds(raw(s)).some((rd) => rd.tour === t0) ? t0 : null; void defaultTour; if (t) addChip(s, { t: "tour", v: t, label: TP.tourLabel(t) }); }

  /* ---------------- pop-ups ---------------- */
  async function pop(title, body, kick = "") { const { popup } = await import("./insightPages.js"); return popup(title, body, kick); }
  /* (update 1144) one player (tap the name), or several grouped together (tick + beside each, then "Group these"): their rounds pooled.
     (update 1180) or the top 1/5/10 (the average of their averages), everyone else, or products (every player's shots) */
  /* (update 1246) a picked player or product in the pop-up's footer, with × to take it out */
  const pickChip = (label, off) => el("span", { class: "cx-pchip" }, [label, el("button", { type: "button", class: "cx-px", "aria-label": `Take ${label} out`, onclick: off }, "×")]);
  async function pickWho(s, tag, only = null) {
    const o = other(s), oTag = tag === "A" ? "B" : "A";
    /* (update 1248) the tabs the comparison allows: players (or the top, everyone else), products, or one player */
    const allow = only || (S.mode === "pvp" ? ["people", "top", "rest"] : S.mode === "prod" ? ["prod"] : ["people"]);
    let mode = allow.includes(s.who?.kind || "people") ? s.who?.kind || "people" : allow[0], close = () => {};
    const tabs = el("div", { class: "cx-wt", role: "group", "aria-label": `What ${tag} is` }), body = el("div", { class: "cx-fbody" });
    const setWho = async (w) => {
      close(); if (s === S.A && !w.kind && !w.members) ls.set("ta:cmp2:player", w.key);
      for (const x of oneWho() && !w.kind ? slotsAll() : [s]) { x.who = w; x.chips = x.chips.filter((c) => kindOk(w, kindOf(c.t)) && !["event", "course", "xevent", "pl"].includes(c.t) && (c.t !== "gear" || oneWho())); } /* (update 1248: one player: every box) */
      if (!overlap()) for (const x of [S.A, S.B]) x.chips = x.chips.filter((c) => c.t !== "rest"); /* (no players in common: nothing to exclude) */
      draw(); if (w.kind) await loadField(); else await Promise.all(membersOf(w).map((m) => loadKey(m.key))); withTour(s); draw();
    };
    const people = () => {
      const inp = el("input", { type: "search", class: "cx-find", placeholder: "Find a player", "aria-label": "Find a player", autocomplete: "off" });
      const list = el("div", { class: "cx-list" }), foot = el("div", { class: "cx-pfoot" });
      const picked = new Map(!s.who?.kind && membersOf(s.who).length > 1 ? membersOf(s.who).map((m) => [m.key, m]) : []);
      const drawFoot = () => mount(foot, picked.size
        ? [el("div", { class: "cx-picked" }, [el("span", { class: "cx-muted" }, "Group:"), ...[...picked.values()].map((m) => pickChip(fullName(m.label), () => { picked.delete(m.key); fill(); drawFoot(); }))]) /* (update 1246: × on each, to take one out) */,
          el("button", { type: "button", class: "cx-go", onclick: () => setWho(groupWho([...picked.values()])) }, picked.size === 1 ? `Use ${fullName([...picked.values()][0].label)}` : `Group these ${picked.size} players`)]
        : el("p", { class: "cx-muted" }, "Tap a name to pick one player, or tap + beside several to group them (their rounds pooled together)."));
      const fill = () => {
        const t = inp.value.trim().toLowerCase();
        /* (update 1611) the player picked in the header first */
        const hk = currentPlayer()?.key, hits0 = players.filter(([, l]) => !t || String(l).toLowerCase().includes(t)), pin = hits0.find(([k]) => k === hk);
        const hits = (pin ? [pin, ...hits0.filter((x) => x !== pin)] : hits0).slice(0, 200);
        mount(list, hits.length ? hits.map(([k, l]) => el("div", { class: `cx-prow${k === hk ? " pinned" : ""}` }, [
          el("button", { type: "button", class: `cx-opt${!s.who?.kind && !s.who?.members && s.who?.key === k ? " on" : ""}`, onclick: () => setWho({ key: k, label: l }) }, k === hk ? [el("span", {}, l), el("span", { class: "cx-n" }, "Picked at the top")] : l),
          el("button", { type: "button", class: `cx-tick${picked.has(k) ? " on" : ""}`, "aria-pressed": String(picked.has(k)), "aria-label": `${picked.has(k) ? "Take" : "Add"} ${l} ${picked.has(k) ? "out of" : "to"} the group`,
            onclick: () => { if (picked.has(k)) picked.delete(k); else picked.set(k, { key: k, label: l }); fill(); drawFoot(); } }, picked.has(k) ? "✓" : "+"),
        ])) : el("p", { class: "cx-muted" }, players.length ? "No player by that name." : "No players you can pick. Use Top, Everyone else or Products."));
      };
      inp.addEventListener("input", fill); fill(); drawFoot();
      mount(body, [inp, foot, list]);
    };
    const top = () => mount(body, [
      ...[1, 5, 10].map((n) => el("button", { type: "button", class: `cx-opt${s.who?.kind === "top" && s.who.n === n ? " on" : ""}`, onclick: () => setWho({ kind: "top", n, key: `top:${n}`, label: n === 1 ? "Top 1" : `Top ${n} avg` }) }, [el("span", {}, n === 1 ? "The top player" : `The top ${n} players`), el("span", { class: "cx-n" }, "›")])),
      el("p", { class: "cx-muted" }, "Ranked by SG: Total per round with this box’s filters (season, tour and so on), among players with 10 or more rounds there (4 or more when too few have 10). Each player’s own average, then the average of those, so each player counts the same."),
    ]);
    const rest = () => mount(body, [
      el("button", { type: "button", class: `cx-opt${s.who?.kind === "rest" ? " on" : ""}`, onclick: () => setWho({ kind: "rest", key: "rest", label: "Everyone else" }) }, [el("span", {}, "Everyone else"), el("span", { class: "cx-n" }, "›")]),
      el("p", { class: "cx-muted" }, o.who && !o.who.kind ? `Every player in the stats file except ${whoName(o.who)} (${oTag}), every round pooled.` : o.who?.kind === "top" ? `Every player in the stats file except ${oTag}’s top players, every round pooled.` : "Every player in the stats file, every round pooled."),
    ]);
    const prods = async () => {
      if (!FIELD && !fieldWhy) { mount(body, el("p", { class: "cx-muted ta-loading" }, "Loading every player’s shots…")); await loadField(); if (mode !== "prod") return; }
      if (!FIELD) { mount(body, el("p", { class: "cx-muted" }, fieldWhy)); return; }
      const cmk = "catalog"; let cat = memo.get(cmk) || pooled.get(cmk);
      if (!cat) { cat = new Map(); /* type → { n, brands: brand → { n, models: value → n } } */
        for (const rd of sgRounds(FIELD.all)) for (const x of rd.shots) for (const v of shotVals(x)) { if (!v) continue; const g = gearInfo(v); if (!g.kind) continue;
          const T = cat.get(g.kind) || cat.set(g.kind, { n: 0, brands: new Map() }).get(g.kind), Bn = g.brand || "—", B = T.brands.get(Bn) || T.brands.set(Bn, { n: 0, models: new Map() }).get(Bn);
          T.n++; B.n++; B.models.set(v, (B.models.get(v) || 0) + 1); }
        pooled.set(cmk, cat); }
      const picked = new Map(s.who?.kind === "prod" && !s.who.others ? s.who.specs.map((x) => [specKey(x), x]) : []);
      /* (update 1249) the picker, redone in two clear steps: 1 the type (always on show, so it's plain you're in Drivers),
         2 its brands, each a tick box for the whole brand that opens to tick single models; a search; the picks at the foot */
      const typeOf = (sp) => (sp.t === "model" ? gearInfo(sp.v).kind : sp.type);
      const brandOf = (sp) => (sp.t === "model" ? gearInfo(sp.v).brand || "—" : sp.brand);
      let type = [...picked.values()].map(typeOf).find(Boolean) || null;
      if (!type) { const sp0 = o.who?.kind === "prod" && o.who.specs?.[0]; const tp0 = sp0 ? typeOf(sp0) : o.who?.others?.type || null; if (tp0 && cat.has(tp0)) type = tp0; }
      if (!type && cat.size === 1) type = [...cat.keys()][0];
      const openB = new Set(), nTxt = (n) => `${n0(n)} shots`;
      let q = "";
      const word = () => plural(type || "product").toLowerCase();
      const use = () => { const sp = [...picked.values()]; if (!sp.length) return; setWho({ kind: "prod", specs: sp, key: `prod:${sp.map(specKey).sort().join(",")}`, label: specsLabel(sp) }); };
      const typeRow = el("div", { class: "cx-pt" }), main = el("div", { class: "cx-pmain" }), foot = el("div", { class: "cx-pfoot2" });
      const box = (on, dis = false) => el("span", { class: `cx-cbx${on ? " on" : ""}${dis ? " dis" : ""}`, "aria-hidden": "true" }, on ? "✓" : "");
      const toggle = (sp) => {
        const k = specKey(sp);
        if (picked.has(k)) picked.delete(k);
        else {
          if (sp.t === "type") picked.clear(); /* the whole type: nothing else needed */
          else { picked.delete(specKey({ t: "type", type })); if (sp.t === "brand") for (const [k2, x] of [...picked]) if (x.t === "model" && brandOf(x) === sp.brand) picked.delete(k2); }
          picked.set(k, sp);
        }
        drawMain(); drawFoot();
      };
      const drawTypes = () => mount(typeRow, [el("p", { class: "cx-pstep" }, [el("b", {}, "1"), " Type"]),
        el("div", { class: "cx-ptypes" }, [...cat].sort((x, y) => y[1].n - x[1].n).map(([tp, T]) => el("button", { type: "button", class: `cx-ptype${tp === type ? " on" : ""}`, "aria-pressed": String(tp === type),
          onclick: () => { if (tp === type) return; type = tp; picked.clear(); openB.clear(); q = ""; drawTypes(); drawMain(); drawFoot(); } }, [el("span", {}, plural(tp)), el("small", {}, n0(T.n))])))]);
      function drawMain() {
        if (!type) { mount(main, el("p", { class: "cx-muted cx-pempty" }, "Pick a type of club or ball above.")); return; }
        const T = cat.get(type), allT = picked.has(specKey({ t: "type", type }));
        const rows = [];
        /* the whole type, and (head to head) all the others of it not in the other box */
        rows.push(el("button", { type: "button", role: "checkbox", "aria-checked": String(allT), class: `cx-prw top${allT ? " on" : ""}`, onclick: () => toggle({ t: "type", type }) }, [box(allT), el("span", { class: "cx-prn" }, `All ${word()}`), el("span", { class: "cx-n" }, nTxt(T.n))]));
        const ow = o.who;
        if (slotsAll().length === 2 && ow?.kind === "prod" && !ow.others && ow.specs.some((sp) => typeOf(sp) === type)) {
          const bases = [{ type, brand: null }, ...[...new Set(ow.specs.filter((sp) => typeOf(sp) === type && sp.t !== "type").map(brandOf))].map((br) => ({ type, brand: br }))];
          for (const x of bases) { const lab = `All other ${x.brand ? `${x.brand} ` : ""}${word()} (not in ${oTag})`;
            rows.push(el("button", { type: "button", class: "cx-prw top oth", onclick: () => setWho({ kind: "prod", others: x, specs: [], key: `oth:${x.type}|${x.brand || ""}`, label: lab }) }, [el("span", { class: "cx-cbx ar", "aria-hidden": "true" }, "→"), el("span", { class: "cx-prn" }, lab)])); }
        }
        rows.push(el("p", { class: "cx-phint" }, "Tick a whole brand, or open it to tick single models."));
        const t = q.trim().toLowerCase();
        for (const [br, B] of [...T.brands].sort((x, y) => y[1].n - x[1].n)) {
          const models = [...B.models].sort((x, y) => y[1] - x[1]);
          const hitB = !t || br.toLowerCase().includes(t), mHits = t && !hitB ? models.filter(([v]) => prodTxt(v).toLowerCase().includes(t)) : models;
          if (!hitB && !mHits.length) continue;
          const spB = { t: "brand", type, brand: br }, onB = picked.has(specKey(spB)) || allT, open = openB.has(br) || (t && !hitB);
          const nPick = models.filter(([v]) => picked.has(specKey({ t: "model", v }))).length;
          rows.push(el("div", { class: `cx-pbr${open ? " open" : ""}` }, [
            el("button", { type: "button", role: "checkbox", "aria-checked": String(onB), disabled: allT, class: `cx-prw${onB ? " on" : ""}`, onclick: () => toggle(spB) }, [box(onB, allT), el("span", { class: "cx-prn" }, [`All ${br} ${word()}`, nPick ? el("small", {}, ` · ${nPick} model${nPick > 1 ? "s" : ""} picked`) : null]), el("span", { class: "cx-n" }, nTxt(B.n))]),
            el("button", { type: "button", class: "cx-pmod", "aria-expanded": String(!!open), onclick: () => { if (openB.has(br)) openB.delete(br); else openB.add(br); drawMain(); } }, [`${models.length} model${models.length > 1 ? "s" : ""}`, el("span", { "aria-hidden": "true" }, open ? " ▴" : " ▾")]),
            open ? el("div", { class: "cx-pms" }, mHits.slice(0, 150).map(([v, n]) => { const sp = { t: "model", v }, on = picked.has(specKey(sp)) || onB;
              return el("button", { type: "button", role: "checkbox", "aria-checked": String(on), disabled: onB, class: `cx-prw m${on ? " on" : ""}`, onclick: () => toggle(sp) }, [box(on, onB), el("span", { class: "cx-prn" }, gModel(v) || prodTxt(v)), el("span", { class: "cx-n" }, nTxt(n))]); })) : null,
          ]));
        }
        mount(main, [el("p", { class: "cx-pstep" }, [el("b", {}, "2"), ` Pick ${word()} for ${tag}`]), inp, ...rows]);
      }
      const inp = el("input", { type: "search", class: "cx-find", placeholder: "Find a brand or model", "aria-label": "Find a brand or model", autocomplete: "off" });
      inp.addEventListener("input", () => { q = inp.value; drawMain(); inp.focus(); });
      const drawFoot = () => mount(foot, picked.size
        ? [el("div", { class: "cx-picked" }, [...picked.entries()].map(([k, sp]) => pickChip(specLabel(sp), () => { picked.delete(k); drawMain(); drawFoot(); }))),
          el("button", { type: "button", class: "cx-go", onclick: use }, picked.size === 1 ? `Use ${specLabel([...picked.values()][0])}` : `Use these ${picked.size} (their shots pooled)`)]
        : el("p", { class: "cx-muted" }, type ? `Nothing picked yet. Tick a brand or a model.` : ""));
      drawTypes(); drawMain(); drawFoot(); mount(body, [typeRow, main, foot]);
    };
    const MODES = [["people", "Players"], ["top", "Top 1/5/10"], ["rest", "Everyone else"], ["prod", "Products"]].filter(([v]) => allow.includes(v));
    const show = () => { mount(tabs, MODES.map(([v, l]) => el("button", { type: "button", class: `cx-wt-b${v === mode ? " on" : ""}`, "aria-pressed": String(v === mode), onclick: () => { if (v !== mode) { mode = v; show(); } } }, l)));
      if (mode === "people") people(); else if (mode === "top") top(); else if (mode === "rest") rest(); else prods(); };
    show();
    close = await pop(only ? "Whose rounds?" : MODES.length === 1 && MODES[0][0] === "prod" ? `Pick products for ${tag}` : `What is ${tag}?`, MODES.length > 1 ? [tabs, body] : [body], allow.includes("prod") ? "Products · every player\u2019s shots with them" : MODES.length > 1 ? "Players, the top players or everyone else" : "A player");
  }
  /* (update 1327) all = true: a filter for every box at once (s is then the first box with a pick, for the choices offered) */
  /* (update 1610) editing: a filter already on (its chip tapped): the list opens on its kind and what's picked takes its place */
  async function addFilter(s, tag, startKind = null, all = false, editing = null) {
    let close = () => {};
    const drop = () => { if (!editing) return; if (all) { for (const x of slotsAll()) x.chips = x.chips.filter((y) => !(y.all && ckey(y) === ckey(editing))); } else s.chips = s.chips.filter((x) => x !== editing); };
    const put = (chip) => { drop(); if (all) { for (const x of slotsAll()) addChip(x, { ...chip, all: true }); } else addChip(s, chip); };
    const body = el("div", { class: "cx-fbody" });
    const rsFor = (kind) => (all ? slotsAll().filter((x) => x.who).flatMap((x) => roundsOf(x, kind)) : roundsOf(s, kind));
    const count = (rs, fn) => { const m = new Map(); for (const rd of rs) { const k = fn(rd); if (k == null || k === "") continue; m.set(k, (m.get(k) || 0) + 1); } return m; };
    /* (update 1613) every kind (not "Exclude the other group"): Include these, or Leave these out (the chip then reads "Not …") */
    let incl = editing ? !(editing.out || /^x/.test(editing.t)) : true;
    const asPicked = (chip) => (incl || chip.t === "rest" ? chip : { ...chip, out: true, label: `Not ${chip.label}` });
    const inclRow = (onChange = null, inLabel = "Include these") => { const row = el("div", { class: "cx-seg cx-dmode", role: "group", "aria-label": "Include or leave out" });
      const paint = () => mount(row, [[true, inLabel], [false, "Leave these out"]].map(([v, l]) => el("button", { type: "button", class: `cx-seg-b${incl === v ? " on" : ""}`, "aria-pressed": String(incl === v), onclick: () => { incl = v; paint(); onChange?.(); } }, l)));
      paint(); return row; };
    const opt = (label, n, chip) => el("button", { type: "button", class: "cx-opt", onclick: () => { close(); put(asPicked(chip)); draw(); } }, [el("span", {}, label), n != null ? el("span", { class: "cx-n" }, `${n} rds`) : null]);
    const showKind = (kind) => {
      const rs = rsFor(kind);
      let items = [];
      let extra = null;
      if (kind === "tour") items = [...count(rs, (rd) => rd.tour)].sort((a, b) => b[1] - a[1]).map(([v, n]) => opt(TP.tourLabel(v), n, { t: "tour", v, label: TP.tourLabel(v) }));
      else if (kind === "year") items = [...count(rs, yearOf)].sort((a, b) => b[0].localeCompare(a[0])).map(([v, n]) => opt(v, n, { t: "year", v, label: v }));
      else if (kind === "recent") {
        const evs = new Set(rs.map(evKey)).size;
        items = [
          ...[5, 10, 20, 40].filter((n) => n < rs.length).map((n) => opt(`Last ${n} rounds`, n, { t: "last", v: n, label: `Last ${n} rds` })),
          ...[5, 10, 20].filter((n) => 2 * n <= rs.length).map((n) => opt(`The ${n} rounds before the last ${n}`, n, { t: "prev", v: n, label: `${n} rds before` })),
          ...[3, 5, 10].filter((n) => n < evs).map((n) => opt(`Last ${n} events`, null, { t: "lastEv", v: n, label: `Last ${n} events` })),
          ...[3, 5, 10].filter((n) => 2 * n <= evs).map((n) => opt(`The ${n} events before the last ${n}`, null, { t: "prevEv", v: n, label: `${n} events before` })),
          ...[25, 50].map((p) => opt(`Best ${p}% of rounds (by SG: Total)`, Math.max(1, Math.round(rs.length * p / 100)), { t: "best", v: { pct: p }, label: `Best ${p}%` })),
          ...[25, 50].map((p) => opt(`Worst ${p}% of rounds`, Math.max(1, Math.round(rs.length * p / 100)), { t: "worst", v: { pct: p }, label: `Worst ${p}%` })),
        ];
      } else if (kind === "event") {
        /* (update 1610) a tournament by its name, every year it was played (add a Season filter for one year) */
        const m = new Map(); for (const rd of rs) if (rd.event) { const k = `n:${rd.event}`; const e = m.get(k) || m.set(k, { k, l: rd.event, n: 0, d: "" }).get(k); e.n++; if (dk(rd.date) > e.d) e.d = dk(rd.date); }
        const evs = [...m.values()].sort((a, b) => b.d.localeCompare(a.d));
        const inp = el("input", { type: "search", class: "cx-find", placeholder: "Find a tournament", "aria-label": "Find a tournament" });
        const list = el("div", { class: "cx-list" });
        const fill = () => { const t = inp.value.trim().toLowerCase(); mount(list, evs.filter((e) => !t || e.l.toLowerCase().includes(t)).slice(0, 150).map((e) => opt(e.l, e.n, { t: "event", v: e.k, label: e.l }))); };
        inp.addEventListener("input", fill); fill();
        extra = [inp, list];
      } else if (kind === "course") items = [...count(rs, (rd) => rd.course)].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([v, n]) => opt(v, n, { t: "course", v, label: v }));
      else if (kind === "round") items = [...count(rs, (rd) => (rd.roundNo ? String(rd.roundNo) : null))].sort((a, b) => a[0] - b[0]).map(([v, n]) => opt(`Round ${v}`, n, { t: "round", v, label: `R${v}` }));
      else if (kind === "month") items = [...count(rs, monthOf)].sort((a, b) => a[0] - b[0]).map(([v, n]) => opt(MONTHS[v], n, { t: "month", v, label: MONTHS[v] }));
      else if (kind === "gear") { /* (update 1247/1248) a whole brand within one type (all Odyssey putters) as well as one model */
        const brN = new Map(), tbN = new Map();
        for (const rd of rs) { const seenB = new Set(), seenT = new Set(); for (const x of rd.shots) for (const v of shotVals(x)) { if (!v) continue; const g = gearInfo(v); if (!g.brand || g.brand === "\u2014") continue; if (!seenB.has(g.brand)) { seenB.add(g.brand); brN.set(g.brand, (brN.get(g.brand) || 0) + 1); } const tk = `${g.kind}|${g.brand}`; if (!seenT.has(tk)) { seenT.add(tk); tbN.set(tk, (tbN.get(tk) || 0) + 1); } } }
        void brN;
        items = [
          ...products(rs).flatMap((g) => { const kinds = new Set(g.items.map((o) => gearInfo(o.value).kind)); const brs = [...tbN].filter(([k]) => kinds.has(k.split("|")[0])).sort((a, b) => b[1] - a[1]);
            return [el("p", { class: "cx-psec" }, g.group), ...(brs.length >= 1 ? brs.map(([k, n]) => { const [tp, br] = k.split("|"); return opt(`All ${br} ${plural(tp).toLowerCase()}`, n, { t: "gear", v: `@b:${k}`, label: `${br} ${plural(tp).toLowerCase()}` }); }) : []),
              ...g.items.slice(0, 12).map((o) => opt(o.long || o.label, o.n, { t: "gear", v: o.value, label: o.long || o.label }))]; })];
      }
      else if (kind === "dates") {
        /* (update 1276) date ranges to keep or to leave out: quick ranges, or any From / To (both the same day for one day); add as many as wanted */
        const ds = rs.map((rd) => dk(rd.date)).filter(Boolean).sort(), first = ds[0] || "", last = ds.at(-1) || "";
        const ed = editing && (editing.t === "dates" || editing.t === "xdates") ? editing : null;
        let mode = incl ? "keep" : "out"; /* (update 1613: the shared Include / Leave out) */
        const a = el("input", { type: "date", class: "cx-date", "aria-label": "From", min: first || null, max: last || null, value: ed?.v?.from || "" }), b = el("input", { type: "date", class: "cx-date", "aria-label": "To", min: first || null, max: last || null, value: ed?.v?.to || "" });
        const add = (from, to) => { if (!from && !to) return; if (from && to && from > to) [from, to] = [to, from]; const v = { from: from || null, to: to || null }; close(); put(mode === "keep" ? { t: "dates", v, label: dLabel(v) } : { t: "xdates", v, label: xLabel(v) }); draw(); };
        const iso = (dt) => dk(dt), ago = (n) => { const d = new Date(last ? `${last}T12:00:00` : Date.now()); d.setDate(d.getDate() - n); return iso(d); };
        const go = el("button", { type: "button", class: "cx-go sm", onclick: () => { if (!a.value && !b.value) { a.focus(); return; } add(a.value, b.value || null); } }, mode === "keep" ? "Add these dates" : "Leave these dates out");
        const modeRow = inclRow(() => { mode = incl ? "keep" : "out"; go.textContent = mode === "keep" ? "Add these dates" : "Leave these dates out"; }, "Include these dates");
        const quick = last ? el("div", { class: "cx-dquick" }, [["Last 30 days", 30], ["Last 90 days", 90], ["Last 6 months", 182], ["Last 12 months", 365]].map(([l, n]) => el("button", { type: "button", class: "cx-dq", onclick: () => add(ago(n), last) }, l))) : null;
        extra = [modeRow, quick, el("p", { class: "cx-muted" }, first ? `Their rounds here run ${dLabel({ from: first, to: last })}. Add more than one range to keep (or leave out) several; for one day, pick it for both.` : "No rounds with dates here yet."),
          el("label", { class: "cx-dl" }, ["From", a]), el("label", { class: "cx-dl" }, ["To", b]), go];
      } else if (kind === "pl") {
        const m = count(rs, (rd) => rd.pk), all = [...m].map(([k, n]) => ({ k, n, l: FIELD?.names.get(k) || k })).sort((x, y) => y.n - x.n);
        const inp = el("input", { type: "search", class: "cx-find", placeholder: "Find a player", "aria-label": "Find a player" });
        const list = el("div", { class: "cx-list" });
        const fill = () => { const t = inp.value.trim().toLowerCase(); mount(list, all.filter((e) => !t || e.l.toLowerCase().includes(t)).slice(0, 150).map((e) => opt(e.l, e.n, { t: "pl", v: e.k, label: fullName(e.l) }))); };
        inp.addEventListener("input", fill); fill();
        extra = [inp, el("p", { class: "cx-muted" }, "Only these players’ shots (or, left out, everyone else’s). Pick more than one for any of them."), list];
      } else if (kind === "rest") items = [opt(`Leave out every round that\u2019s in ${tag === "A" ? "B" : "A"}`, null, { t: "rest", v: 1, label: `Excluding ${tag === "A" ? "B" : "A"}` }), el("p", { class: "cx-muted" }, `For example: A is the last 5 events, B is 2026 excluding A, so B is the rest of 2026.`)];
      mount(body, [el("button", { type: "button", class: "cx-back", onclick: () => showKinds() }, "‹ All filters"), kind === "rest" || kind === "dates" ? null : inclRow(), ...(extra || (items.length ? items : [el("p", { class: "cx-muted" }, "Nothing to pick with the other filters on.")]))]);
    };
    const showKinds = () => mount(body, KINDS.filter(([k]) => (k !== "rest" || (!all && slotsAll().length === 2 && overlap())) && (all ? slotsAll().filter((x) => x.who).every((x) => kindOk(x.who, k)) && k !== "pl" : kindOk(s.who, k))).map(([k, l]) => el("button", { type: "button", class: "cx-opt", onclick: () => showKind(k) }, [el("span", {}, l), el("span", { class: "cx-n" }, "›")])));
    if (startKind) showKind(startKind); else showKinds();
    close = await pop(editing ? `Change ${all ? "the filter on every box" : `${tag}\u2019s filter`}: ${chipText(editing)}` : all ? "Add a filter to every box" : startKind === "gear" ? `Which product for ${tag}?` : `Add a filter to ${tag}`, body, all ? `${slotsAll().length} boxes` : whoName(s.who));
  }

  /* ---------------- the input screen ---------------- */
  /* (update 1327) filters on every box: kept on each box (marked all), shown once here */
  const ckey = (c) => `${c.t}|${JSON.stringify(c.v)}`;
  function sharedChips() { const seen = new Set(), out = []; for (const c of S.A.chips) if (c.all && !seen.has(ckey(c))) { seen.add(ckey(c)); out.push(c); } return out; }
  function sharedBar() {
    const src = slotsAll().find((x) => x.who) || S.A, sh = sharedChips();
    return el("div", { class: "cx-every" }, [
      el("span", { class: "cx-every-l" }, "Every box"),
      el("div", { class: "cx-chips" }, [
        ...sh.map((c) => el("span", { class: "cx-chip all" }, [editBtn(c, () => addFilter(src, "every box", kindOf(c.t), true, c)), el("button", { type: "button", class: "cx-x", "aria-label": `Remove ${chipText(c)} from every box`, onclick: () => { for (const x of slotsAll()) x.chips = x.chips.filter((y) => !(y.all && ckey(y) === ckey(c))); draw(); } }, "×")])),
        el("button", { type: "button", class: "cx-add", disabled: !slotsAll().some((x) => x.who), title: slotsAll().some((x) => x.who) ? null : "Pick who or what is in the boxes first", onclick: () => addFilter(src, "every box", null, true) }, sh.length ? "+ filter" : "+ filter for every box")]),
      sh.length ? null : el("span", { class: "cx-every-h" }, "e.g. one time period for everyone")]);
  }
  function slotBox(s, tag) {
    const rs = roundsOf(s);
    const busy = busyOf(s);
    const one = oneWho(), prodPl = S.mode === "prod" && S.prodBy === "player";
    /* (update 1248) the box's main pick: a player (player vs player), products (from every player), a product from one player's
       bag, or nothing (player vs self: the player is picked once, above, and the boxes differ by their filters) */
    const whoBtn = prodPl ? el("button", { type: "button", class: "cx-who", onclick: () => addFilter(s, tag, "gear") }, [s.chips.some((c) => c.t === "gear" && !c.out) ? "Another product" : "Pick a product", el("span", { class: "cx-caret" }, " ▾")])
      : one ? null
        : el("button", { type: "button", class: "cx-who", onclick: () => pickWho(s, tag) }, [s.who ? whoName(s.who) : S.mode === "prod" ? "Pick products" : "Pick a player", el("span", { class: "cx-caret" }, " ▾")]);
    const many = slotsAll().length > 1;
    const chips = s.chips.filter((c) => !c.all).map((c) => el("span", { class: `cx-chip${c.cal ? " bycal" : ""}` }, [c.cal ? el("span", { class: "cx-star", title: "Filled in by Cal" }, "✦ ") : null, editBtn(c, () => addFilter(s, tag, kindOf(c.t), false, c)),
      /* (update 1327) copy this filter to every box (it then shows once, above the boxes) */
      many && c.t !== "rest" ? el("button", { type: "button", class: "cx-all1", title: "Apply to every box", "aria-label": `Apply ${chipText(c)} to every box`, onclick: () => { s.chips = s.chips.filter((x) => x !== c); for (const x of slotsAll()) addChip(x, { ...c, cal: false, all: true }); draw(); } }, "⇉ all") : null,
      el("button", { type: "button", class: "cx-x", "aria-label": `Remove ${chipText(c)}`, onclick: () => { s.chips = s.chips.filter((x) => x !== c); draw(); } }, "×")]));
    const extra = S.more.includes(s);
    return el("section", { class: `cx-slot ${tag === "A" ? "a" : tag === "B" ? "b" : "n"}`, style: `--sc:${slotCol(s)}` }, [
      el("div", { class: "cx-slot-top" }, [el("span", { class: "cx-tag" }, tag), el("span", { class: "cx-cnt" }, busy ? "loading…" : s.who?.kind && fieldWhy ? "" : s.who ? `${s.who.kind === "top" ? `${topPick(s).list.length} players · ` : ""}${n0(rs.length)} rounds · ${n0(shotCount(rs))} shots` : ""),
        extra ? el("button", { type: "button", class: "cx-rm", "aria-label": `Take box ${tag} out`, onclick: () => { S.more = S.more.filter((x) => x !== s); draw(); } }, "×") : null]),
      s.who?.kind && fieldWhy ? el("p", { class: "cx-note" }, fieldWhy) : null,
      s.who?.kind === "top" && topPick(s).list.length ? el("p", { class: "cx-note" }, topPick(s).list.map((p) => fullName(p.name)).join(", ")) : null,
      whoBtn,
      el("div", { class: "cx-chips" }, [...chips, s.who ? el("button", { type: "button", class: "cx-add", onclick: () => addFilter(s, tag) }, "+ filter") : null]),
    ]);
  }
  function perToggle() {
    const b = (v, l) => el("button", { type: "button", class: `cx-seg-b${S.per === v ? " on" : ""}`, "aria-pressed": String(S.per === v), onclick: () => { S.per = v; ls.set("ta:cmp2:per", v); draw(); } }, l);
    return el("div", { class: "cx-seg", role: "group", "aria-label": "Strokes gained" }, [b("round", "SG per round"), b("shot", "SG per shot")]);
  }
  /* (update 1326) the stats to compare: a pill for each part of the game (on / off), the strokes gained unit beside them,
     and the distances and lies behind "Fine-tune" */
  function scopeBox() {
    const sets = slotsAll().map((s) => roundsOf(s));
    const vals = (cat, f) => { const m = new Map(); for (const rs of sets) for (const rd of rs) for (const x of rd.shots) if (x.cat === cat) { const v = f(x); if (v) m.set(v, (m.get(v) || 0) + (x.w || 0)); } return [...m].filter(([, w]) => w >= 1).map(([v]) => v); };
    const chipRow = (list, set, allLabel) => el("div", { class: "cx-chips" }, [
      el("button", { type: "button", class: `cx-pick${!set.size ? " on" : ""}`, onclick: () => { set.clear(); draw(); } }, allLabel),
      ...list.map((v) => el("button", { type: "button", class: `cx-pick${set.has(v) ? " on" : ""}`, "aria-pressed": String(set.has(v)), onclick: () => { if (set.has(v)) set.delete(v); else set.add(v); draw(); } }, v)),
    ]);
    const pill = (on, label, fn) => el("button", { type: "button", class: `cx-tpill${on ? " on" : ""}`, "aria-pressed": String(on), onclick: fn }, [el("span", { class: "cx-tick", "aria-hidden": "true" }, on ? "\u2713" : "+"), label]);
    const pills = el("div", { class: "cx-tpills" }, [
      ...PARTS.map(([c, label]) => { const p = S.parts[c]; return pill(p.on, label, () => { p.on = !p.on; if (!onParts().length) p.on = true; draw(); }); }),
      pill(S.stats, "Traditional stats", () => { S.stats = !S.stats; draw(); })]);
    const fine = PARTS.filter(([c]) => S.parts[c].on).map(([c, label]) => {
      const p = S.parts[c];
      const dists = vals(c, (x) => (distOk(x.dist) ? x.dist : null)).sort((a2, b2) => lead(a2) - lead(b2) || a2.localeCompare(b2));
      const lies = vals(c, (x) => (lieOk(x.lie) ? x.lie : null)).sort();
      if (dists.length < 2 && lies.length < 2) return null;
      return el("div", { class: "cx-part" }, [el("div", { class: "cx-part-h" }, [el("span", {}, label)]),
        dists.length > 1 ? chipRow(dists, p.d, c === "OTT" ? "All drives" : "All distances") : null,
        lies.length > 1 ? el("div", { class: "cx-sub" }, [el("span", { class: "cx-sublab" }, "Lie"), chipRow(lies, p.l, "Any lie")]) : null]);
    }).filter(Boolean);
    const nFine = PARTS.reduce((t, [c]) => t + (S.parts[c].on ? S.parts[c].d.size + S.parts[c].l.size : 0), 0);
    const fineBtn = fine.length ? el("button", { type: "button", class: "cx-fine", "aria-expanded": String(!!S.fineOpen), onclick: () => { S.fineOpen = !S.fineOpen; draw(); } },
      [S.fineOpen ? "Hide distances & lies" : "Fine-tune distances & lies", nFine ? el("span", { class: "cx-fine-n" }, String(nFine)) : null, el("span", { class: "cx-caret" }, S.fineOpen ? " \u25b4" : " \u25be")]) : null;
    return [pills,
      el("div", { class: "cx-scope-row" }, [perToggle(), fineBtn]),
      S.fineOpen && fine.length ? el("div", { class: "cx-parts" }, fine) : null,
      el("p", { class: "cx-note" }, [el("b", {}, narrowed() ? `Comparing ${scopeText()}. ` : "Comparing everything. "), S.per === "shot" ? "Per shot: so a side that hit more of those shots doesn\u2019t look better for it." : "Per round: how much each part is worth over a round.", S.stats ? " Traditional stats: fairways, greens, proximity, scrambling, putts and scoring, where the data has them." : ""]),
    ];
  }
  function calBox() {
    const inp = el("textarea", { class: "cx-ask", rows: 2, placeholder: "e.g. “Burns’ approach this year vs last”", "aria-label": "Ask Cal what to compare", value: S.calText });
    inp.addEventListener("input", () => { S.calText = inp.value; });
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); askCal(inp.value); } });
    const go = el("button", { type: "button", class: "cx-ask-go", "aria-label": "Ask Cal", disabled: !!S.calBusy, onclick: () => askCal(inp.value) }, "✦");
    return el("div", { class: "cx-calbox" }, [
      el("div", { class: "cx-askrow" }, [inp, go]),
      S.calBusy ? el("p", { class: "cx-muted ta-loading" }, S.calBusy) : null,
      S.calErr ? el("p", { class: "cx-err", role: "alert" }, S.calErr) : null,
      S.calSaid ? el("p", { class: "cx-said" }, [el("span", { class: "cx-star" }, "✦ "), S.calSaid]) : null,
      ...S.calNotes.map((t) => el("p", { class: "cx-note" }, t)),
    ]);
  }
  /* (update 1248) what is compared, and how: player vs player, player vs self or product vs product; head to head or a battle royale */
  const thePlayer = () => slotsAll().concat(S.more).map((x) => x.who).find((w) => w && !w.kind && !w.members) || start;
  const keepChips = (x, ts) => x.chips.filter((c) => ts.includes(c.t));
  function selfSeasons(list, P) {
    const ys = P ? seasons(P.key) : [];
    list.forEach((x, i) => { x.chips = keepChips(x, ["tour"]); if (ys[i]) addChip(x, { t: "year", v: ys[i], label: ys[i] }); else if (i === 1) addChip(x, { t: "prev", v: 10, label: "10 rds before" }); });
  }
  function setMode(m) {
    if (m === S.mode) return;
    const P = thePlayer(), all = [S.A, S.B, ...S.more];
    S.mode = m; S.view = "input";
    if (m === "self") { for (const x of all) x.who = P; selfSeasons(all, P); }
    else if (m === "pvp") { const base = keepChips(S.A, ["tour", "year"]).filter((c, i, a) => c.t !== "year" || a.findIndex((y) => y.t === "year") === i);
      all.forEach((x, i) => { x.who = i === 0 ? P : x.who && !x.who.kind && x.who.key !== P?.key ? x.who : null; x.chips = base.map((c) => ({ ...c })); }); }
    else { S.prodBy = "field"; S.per = "shot"; /* (update 1250: products: per shot, so how often it is used doesn't count) */ const base = keepChips(S.A, ["tour"]); for (const x of all) { x.who = null; x.chips = base.map((c) => ({ ...c })); } }
    if (P && m !== "prod") loadKey(P.key).then(() => { if (m === "self" && S.mode === "self") selfSeasons(all, P); draw(); });
    draw();
  }
  function setProdBy(v) {
    if (v === S.prodBy) return;
    S.prodBy = v; const P = thePlayer();
    for (const x of [S.A, S.B, ...S.more]) { x.who = v === "player" ? P : null; x.chips = keepChips(x, ["tour", "year"]); }
    if (v === "player" && P) loadKey(P.key).then(draw);
    draw();
  }
  function addBox() {
    if (slotsAll().length >= 8) return;
    /* (update 1326) "Everyone else" and "excluding A" only make sense with two boxes */
    if (slotsAll().length === 2) { for (const y of slotsAll()) y.chips = y.chips.filter((c) => c.t !== "rest"); for (const y of slotsAll()) if (y.who?.others) y.who = null; }
    const x = slot(oneWho() ? S.A.who : null);
    if (S.mode === "self") { const used = new Set(slotsAll().flatMap((y) => y.chips.filter((c) => c.t === "year").map((c) => c.v))); const y = (S.A.who ? seasons(S.A.who.key) : []).find((v) => !used.has(v)); x.chips = keepChips(S.A, ["tour"]).map((c) => ({ ...c })); if (y) addChip(x, { t: "year", v: y, label: y }); }
    else x.chips = keepChips(S.A, S.mode === "prod" && S.prodBy === "player" ? ["tour", "year"] : ["tour", "year"]).map((c) => ({ ...c }));
    for (const c of sharedChips()) addChip(x, { ...c });
    S.more.push(x);
  }
  function modeBar() {
    const seg = (list, cur, fn, lab) => el("div", { class: "cx-seg cx-mode", role: "group", "aria-label": lab }, list.map(([v, l]) => el("button", { type: "button", class: `cx-seg-b${cur === v ? " on" : ""}`, "aria-pressed": String(cur === v), onclick: () => fn(v) }, l)));
    return el("div", { class: "cx-modes" }, [
      seg([["self", "Player vs self"], ["pvp", "Player vs player"], ["prod", "Product vs product"]] /* (update 1343: Player vs self first) */, S.mode, setMode, "What to compare"),
    ]);
  }
  function oneBox() {
    /* player vs self, or one player's own products: the player, picked once for every box */
    const prod = S.mode === "prod";
    return el("div", { class: "cx-one" }, [
      prod ? el("div", { class: "cx-seg", role: "group", "aria-label": "Whose shots" }, [["field", "Every player’s shots"], ["player", "One player’s bag"]].map(([v, l]) => el("button", { type: "button", class: `cx-seg-b${S.prodBy === v ? " on" : ""}`, "aria-pressed": String(S.prodBy === v), onclick: () => setProdBy(v) }, l))) : null,
      oneWho() ? el("button", { type: "button", class: "cx-who cx-onewho", onclick: () => pickWho(S.A, "the player", ["people"]) }, [S.A.who ? whoName(S.A.who) : "Pick a player", el("span", { class: "cx-caret" }, " ▾")]) : null,
    ]);
  }
  function inputView() {
    const list = slotsAll(), royale = true; /* (update 1326: no head to head) */
    const ready = list.every((x) => x.who) && !loading();
    const ns = list.map((x) => roundsOf(x).length);
    const noProd = S.mode === "prod" && S.prodBy === "player" && list.some((x) => !x.chips.some((c) => c.t === "gear" && !c.out));
    const empty = list.findIndex((x, i) => !ns[i]);
    const why = list.some((x) => !x.who) ? (S.mode === "prod" ? `Pick products for every box.` : oneWho() ? "Pick a player." : `Pick a player for every box.`)
      : loading() ? "Loading rounds…" : list.some((x) => x.who?.kind) && fieldWhy ? fieldWhy : noProd ? "Pick a product for every box." : empty >= 0 ? `${TAGS[empty]} has no rounds with those filters. Take a filter off.` : "";
    /* (update 1326) a cleaner page: three numbered steps, the line-up in a grid, and the run button in a bar that stays in view */
    const step = (n, title, aside, kids) => el("section", { class: "cx-step" }, [
      el("div", { class: "cx-step-h" }, [el("span", { class: "cx-step-n" }, String(n)), el("h3", { class: "cx-step-t" }, title), aside ? el("span", { class: "cx-step-a" }, aside) : null]),
      el("div", { class: "cx-step-b" }, kids)]);
    const boxes = list.map((x, i) => slotBox(x, TAGS[i]));
    if (list.length < 8) boxes.push(el("button", { type: "button", class: "cx-addbox", onclick: () => { addBox(); draw(); } }, [el("span", { class: "cx-addbox-p" }, "+"), `Add ${TAGS[list.length]}`]));
    return el("div", { class: "cx-card cx-card2 cx-v2" }, [
      el("div", { class: "cx-intro" }, [el("p", { class: "cx-kick" }, "Compare"), el("h2", { class: "cx-intro-t" }, "Line them up, see who wins"),
        el("p", { class: "cx-intro-s" }, "Players, seasons or products, ranked against each other on strokes gained.")]),
      el("div", { class: "cx-calwrap" }, [el("span", { class: "cx-cal-l" }, [el("span", { class: "cx-star" }, "\u2726 "), "Ask Cal"]), calBox()]),
      step(1, "What are you comparing?", null, [modeBar(), oneBox()]),
      step(2, "The line-up", `${list.length} of 8`, [sharedBar(), el("div", { class: "cx-boxes roy cx-grid" }, boxes)]),
      step(3, "What to compare", null, scopeBox()),
      el("div", { class: "cx-runbar" }, [
        el("p", { class: `cx-run-why${why ? " warn" : ""}` }, why || `${list.length} ${S.mode === "prod" ? "boxes" : "boxes"} ready. Tap \u00d7 on a box to take it out.`),
        el("button", { type: "button", class: "cx-go", disabled: !ready || !!why, onclick: () => { S.view = "out"; draw(); scrollTo({ top: 0 }); } }, `Compare ${list.length}`)]),
    ]);
  }

  /* ---------------- the numbers ---------------- */
  function side(s) {
    const rs = roundsOf(s);
    if (s.who?.kind !== "top") return core(s, rs);
    /* (update 1180) Top N: each player's own numbers, then the average of those (each player counts the same) */
    const by = new Map(); for (const rd of rs) (by.get(rd.pk) || by.set(rd.pk, []).get(rd.pk)).push(rd);
    const each = [...by.values()].map((prs) => core(s, prs)), out = core(s, rs), k = each.length;
    const avg = (o, get) => { if (!o || !k) return; let r0 = 0, sh = 0, ns = 0; for (const e of each) { const x = get(e); if (x && e.n) r0 += x.sg / e.n; if (x && x.w) { sh += x.sg / x.w; ns++; } } o.ar = r0 / k; o.as = ns ? sh / ns : null; };
    avg(out.all, (e) => e.all);
    for (const c of Object.keys(out.parts)) { const P = out.parts[c]; avg(P, (e) => e.parts[c]);
      for (const m of ["d", "l"]) for (const [key, o] of P[m]) avg(o, (e) => e.parts[c][m].get(key)); }
    return out;
  }
  function core(s, rs) {
    const n = rs.length;
    const parts = {}, per = [], perW = []; /* (update 1611) perW: each round's shots, for the per-shot bars */
    for (const c of onParts()) parts[c] = { sg: 0, w: 0, d: new Map(), l: new Map() };
    for (const rd of rs) {
      let t = 0, tw = 0;
      for (const x of rd.shots) {
        if (!shotIn(x)) continue;
        const p = parts[x.cat]; const sg = x.sg || 0, w = x.w || 0;
        p.sg += sg; p.w += w; t += sg; tw += w;
        if (distOk(x.dist)) { const d = p.d.get(x.dist) || p.d.set(x.dist, { sg: 0, w: 0 }).get(x.dist); d.sg += sg; d.w += w; }
        if (lieOk(x.lie)) { const d = p.l.get(x.lie) || p.l.set(x.lie, { sg: 0, w: 0 }).get(x.lie); d.sg += sg; d.w += w; }
      }
      per.push(t); perW.push(tw);
    }
    const all = Object.values(parts).reduce((a, p) => ({ sg: a.sg + p.sg, w: a.w + p.w }), { sg: 0, w: 0 });
    return { s, rs, n, parts, all, per, perW };
  }
  const val = (o, n) => (!o || !o.w ? null : o.ar !== undefined ? (S.per === "shot" ? o.as : o.ar) : S.per === "shot" ? o.sg / o.w : n ? o.sg / n : null);
  const unitWord = () => (S.per === "shot" ? "per shot" : "per round");
  const fmtV = (v) => (S.per === "shot" ? sg3(v) : sg2(v));

  /* a row: A's value, the label, B's value; the better one bright, with an arrow its way */
  function row({ label, sub = "", a, b, fa, fb, better, strong = false, extraA = "", extraB = "" }) {
    const ra = fa(a), rb = fb(b);
    let win = 0;
    if (a != null && b != null && better != null && ra !== rb) win = (better ? a > b : a < b) ? 1 : -1;
    const cell = (txt, ex, w, cls) => el("div", { class: `cx-v ${cls}${w ? " win" : ""}` }, [w && cls === "a" ? el("span", { class: "cx-arw", "aria-hidden": "true" }, "◀ ") : null, el("span", {}, txt), w && cls === "b" ? el("span", { class: "cx-arw", "aria-hidden": "true" }, " ▶") : null, ex ? el("span", { class: "cx-ex" }, ex) : null]);
    const node = el("div", { class: `cx-row${strong ? " strong" : ""}` }, [cell(ra, extraA, win === 1, "a"), el("div", { class: "cx-lab" }, [el("span", {}, label), sub ? el("span", { class: "cx-lsub" }, sub) : null]), cell(rb, extraB, win === -1, "b")]);
    node._win = win;
    return node;
  }
  const MIN_W = 3;
  function partBlock(c, A, B, statBy) {
    const pa = A.parts[c], pb = B.parts[c];
    const rows = [];
    rows.push(row({ label: `SG ${unitWord()}`, sub: `${n0(pa.w)} / ${n0(pb.w)} ${c === "PUTT" ? "putts" : "shots"}`, a: val(pa, A.n), b: val(pb, B.n), fa: fmtV, fb: fmtV, better: true, strong: true }));
    const make = new Map();
    for (const r of statBy.get(c)?.rows || []) if (r.key === "make" && r.dist) make.set(r.dist, r);
    const keyed = (m1, m2, sort) => [...new Set([...m1.keys(), ...m2.keys()])].sort(sort);
    const dists = keyed(pa.d, pb.d, (x, y) => lead(x) - lead(y) || x.localeCompare(y)).filter((d) => (pa.d.get(d)?.w || 0) >= MIN_W && (pb.d.get(d)?.w || 0) >= MIN_W);
    const lies = keyed(pa.l, pb.l, (x, y) => x.localeCompare(y)).filter((d) => (pa.l.get(d)?.w || 0) >= MIN_W && (pb.l.get(d)?.w || 0) >= MIN_W);
    const pcs = (r, i) => (r && r.values[i] != null ? `made ${fmtStat(r.def, r.values[i])}` : "");
    const word = c === "PUTT" ? "putts" : "shots";
    if (dists.length > 1 || (dists.length === 1 && S.parts[c].d.size)) {
      rows.push(el("p", { class: "cx-sec" }, `By distance · SG ${unitWord()}`));
      for (const d of dists) rows.push(row({ label: d, sub: `${n0(pa.d.get(d).w)} / ${n0(pb.d.get(d).w)} ${word}`, a: val(pa.d.get(d), A.n), b: val(pb.d.get(d), B.n), fa: fmtV, fb: fmtV, better: true, extraA: c === "PUTT" ? pcs(make.get(d), 0) : "", extraB: c === "PUTT" ? pcs(make.get(d), 1) : "" }));
    }
    if (lies.length > 1 || (lies.length === 1 && S.parts[c].l.size)) {
      rows.push(el("p", { class: "cx-sec" }, `By lie · SG ${unitWord()}`));
      for (const d of lies) rows.push(row({ label: d, sub: `${n0(pa.l.get(d).w)} / ${n0(pb.l.get(d).w)} ${word}`, a: val(pa.l.get(d), A.n), b: val(pb.l.get(d), B.n), fa: fmtV, fb: fmtV, better: true }));
    }
    const st = (statBy.get(c)?.rows || []).filter((r) => !r.dist && r.values.some((v) => v != null));
    if (S.stats && st.length) {
      rows.push(el("p", { class: "cx-sec" }, "Stats"));
      for (const r of st) rows.push(row({ label: r.label, a: r.values[0], b: r.values[1], fa: (v) => fmtStat(r.def, v), fb: (v) => fmtStat(r.def, v), better: r.def.higher ?? null }));
    }
    const wa = rows.filter((r) => r._win === 1).length, wb = rows.filter((r) => r._win === -1).length;
    return el("section", { class: "cx-part-out" }, [
      el("div", { class: "cx-ph" }, [el("span", {}, PART[c]), el("span", { class: "cx-score", title: "Rows won: A – B" }, [el("span", { class: "a" }, String(wa)), "–", el("span", { class: "b" }, String(wb))])]),
      ...rows,
    ]);
  }
  function verdict(A, B, nameA, nameB) {
    const va = val(A.all, A.n), vb = val(B.all, B.n);
    if (va == null || vb == null) return "Not enough shots on both sides to compare.";
    const gap = va - vb, who = gap >= 0 ? nameA : nameB;
    const conf = confidence(A.per, B.per);
    const sure = conf.word === "too few rounds" ? " Too few rounds to be sure." : conf.word === "clear" ? " That gap is clear." : conf.word === "likely" ? " That gap is likely real." : conf.word === "possible" ? " That gap might be real." : " Too close to call.";
    const what = narrowed() || [S.A, S.B].some((x) => x.who?.kind === "prod") ? "in the shots compared" : "in total";
    let big = null;
    for (const c of onParts()) for (const [k, m] of [["d", "dist"], ["l", "lie"]]) for (const [d, oa] of (A.parts[c][k].size > 1 ? A.parts[c][k] : [])) { const ob = B.parts[c][k].get(d); if (!ob || oa.w < 10 || ob.w < 10) continue; const g = val(oa, A.n) - val(ob, B.n); if (!big || Math.abs(g) > Math.abs(big.g)) big = { g, c, d, m }; }
    const bigTxt = big && Math.abs(big.g) >= (S.per === "shot" ? 0.01 : 0.05) ? ` Biggest gap: ${PART[big.c].toLowerCase()} ${big.d}, ${(S.per === "shot" ? Math.abs(big.g).toFixed(3) : Math.abs(big.g).toFixed(2))} strokes ${unitWord()} to ${big.g >= 0 ? nameA : nameB}.` : "";
    if (Math.abs(gap) < (S.per === "shot" ? 0.0005 : 0.005)) return `Level ${what}: both ${fmtV(va)} strokes gained ${unitWord()}.${bigTxt}`;
    return `${who} gains ${(S.per === "shot" ? Math.abs(gap).toFixed(3) : Math.abs(gap).toFixed(2))} more strokes ${unitWord()} ${what}.${sure}${bigTxt}`;
  }
  /* (update 1242) the results, redesigned: each side's filters as chips that come off in place, a hero with both numbers,
     the verdict and how sure it is, the Season Race (only when there's one timeline to draw: player vs player by date,
     player vs self by round number, a club or ball switch as one rolling timeline), where the gap comes from (bars that
     grow from a zero line, so a side losing strokes grows left), who wins at each distance, and the scoring stats */
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const MON = (d) => { const x = new Date(d); return Number.isFinite(x.getTime()) ? `${MONTHS[x.getUTCMonth()]} ${String(x.getUTCFullYear())}` : ""; };
  const specsLabel = (sp) => (sp.length <= 2 ? sp.map(specLabel).join(" + ") : `${specLabel(sp[0])} + ${sp.length - 1} more`);
  function chipBar(s, tag, col = null) {
    const w = s.who, items = [];
    if (w?.members?.length > 1) for (const m of w.members) items.push({ label: fullName(m.label), off: () => { s.who = groupWho(w.members.filter((x) => x !== m)); } });
    else if (w?.kind === "prod" && w.specs?.length > 1) for (const sp of w.specs) items.push({ label: specLabel(sp), off: () => { const rest = w.specs.filter((x) => x !== sp); s.who = { kind: "prod", specs: rest, key: `prod:${rest.map(specKey).sort().join(",")}`, label: specsLabel(rest) }; } });
    const whoTxt = w?.members?.length > 1 ? "Players" : w?.kind === "prod" && w.specs?.length > 1 ? "Products" : whoName(w);
    const chip = (label, off, cal, name = label) => el("span", { class: `cx-chip${cal ? " bycal" : ""}` }, [cal ? el("span", { class: "cx-star", title: "Filled in by Cal" }, "✦ ") : null, label,
      el("button", { type: "button", class: "cx-x", "aria-label": `Remove ${name}`, onclick: () => { off(); draw(); } }, "×")]);
    return el("div", { class: `cx-cb ${col ? "a" : tag.toLowerCase()}`, style: col ? `--cx-a:${col}` : null }, [
      el("span", { class: "cx-tag" }, tag),
      oneWho() ? null : el("button", { type: "button", class: "cx-ow", "aria-label": `Change who ${tag} is`, onclick: () => pickWho(s, tag) }, [whoTxt, el("span", { class: "cx-caret" }, " ▾")]), /* (update 1248: one player for every box: said once, in the header) */
      ...items.map((it) => chip(it.label, it.off)),
      ...s.chips.map((c) => chip(c.all ? chipText(c) : editBtn(c, () => addFilter(s, tag, kindOf(c.t), false, c)), () => { s.chips = s.chips.filter((x) => x !== c); }, c.cal, chipText(c))),
      el("button", { type: "button", class: "cx-add", onclick: () => addFilter(s, tag) }, "+ Add"),
    ]);
  }
  function confMeter(A, B) {
    const c = confidence(A.per, B.per);
    const lv = { clear: 4, likely: 3, possible: 2, "too close to call": 1 }[c.word] || 0;
    const word = { clear: "Clear gap", likely: "Likely real", possible: "Might be real", "too close to call": "Too close to call" }[c.word] || "Too few rounds";
    return el("div", { class: `cx-conf l${lv}`, title: "How likely the gap is real, from the spread of the rounds on each side" }, [
      el("span", { class: "cx-conf-k" }, "Confidence"),
      el("span", { class: "cx-conf-s", "aria-hidden": "true" }, [1, 2, 3, 4].map((i) => el("span", { class: i <= lv ? "on" : "" }))),
      el("span", { class: "cx-conf-w" }, word),
    ]);
  }
  /* which Season Race, if any: only plain players (not groups, the top N, everyone else or products across the tour) have one timeline */
  function raceKind() {
    const a = S.A.who, b = S.B.who;
    if (!a || !b || a.kind || b.kind || a.members || b.members) return null;
    if (a.key !== b.key) return "players";
    return [S.A, S.B].some((s) => s.chips.some((c) => c.t === "gear" && !c.out)) ? "switch" : "self";
  }
  function niceTicks(lo, hi, n = 4) {
    const raw0 = (hi - lo) / n || 1, mag = 10 ** Math.floor(Math.log10(raw0)), st = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= raw0) || raw0;
    const out = [], top = Math.ceil(hi / st - 1e-9) * st; for (let v = Math.floor(lo / st + 1e-9) * st; v <= top + st * 1e-6; v += st) out.push(Number(v.toFixed(6)));
    return { ticks: out, lo: out[0], hi: out[out.length - 1], st };
  }
  function race(A, B, nameA, nameB) {
    const kind = raceKind();
    if (!kind) return null;
    const pts = (X) => X.rs.map((rd, i) => ({ t: Date.parse(dk(rd.date)), v: X.per[i] })).filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v));
    let pa = pts(A), pb = pts(B);
    if (pa.length < 2 || pb.length < 2) return null;
    let la, lb, kick, title, unit, foot, mark = null, xIsDate = true;
    const cum = (p, byIdx) => { let s = 0; return p.map((q, i) => ({ x: byIdx ? i + 1 : q.t, y: (s += q.v) })); };
    if (kind === "players") {
      la = cum(pa); lb = cum(pb);
      kick = "The season race"; title = "Strokes gained, added up round by round"; unit = "Same calendar";
      const ea = la[la.length - 1].y, eb = lb[lb.length - 1].y;
      foot = `Both on the same dates, so the gap between the lines is the lead. At the end: ${nameA} ${sg2(ea).replace("—", "0")}, ${nameB} ${sg2(eb).replace("—", "0")}.`;
    } else if (kind === "self") {
      la = cum(pa, true); lb = cum(pb, true); xIsDate = false;
      kick = "Pace against pace"; title = "Strokes gained, added up, round by round"; unit = "By round number";
      const k = Math.min(la.length, lb.length), g = la[k - 1].y - lb[k - 1].y;
      foot = `Lined up by round number, not date: round ${k} of A against round ${k} of B. Dashed: B. After ${k} rounds ${g >= 0 ? nameA : nameB} is ${Math.abs(g).toFixed(1)} strokes ahead.`;
    } else {
      const k = Math.max(3, Math.min(12, Math.round(Math.min(pa.length, pb.length) / 2)));
      if (pa.length < k || pb.length < k) return null;
      const roll = (p) => p.map((q, i) => { const lo = Math.max(0, i - k + 1); let s = 0; for (let j = lo; j <= i; j++) s += p[j].v; return { x: q.t, y: s / (i - lo + 1) }; }).slice(2); /* (from the 3rd round: the first few average what there is) */
      la = roll(pa); lb = roll(pb);
      kick = "Before and after"; title = `Rolling ${k}-round average, by which side the round is on`; unit = "One timeline";
      const aS = pa[0].t, aE = pa[pa.length - 1].t, bS = pb[0].t, bE = pb[pb.length - 1].t;
      if (aE <= bS) mark = { x: bS, t: `Switched · ${MON(bS)}` }; else if (bE <= aS) mark = { x: aS, t: `Switched · ${MON(aS)}` };
      foot = `Each line is the average of that side’s last ${k} rounds, on the dates they were played.`;
    }
    const W = 1000, H = 300, X0 = 54, X1 = W - 70, Y0 = 18, Y1 = H - 40;
    const all = [...la, ...lb];
    const xlo = Math.min(...all.map((p) => p.x)), xhi = Math.max(...all.map((p) => p.x));
    const yr = niceTicks(Math.min(0, ...all.map((p) => p.y)), Math.max(0, ...all.map((p) => p.y)));
    const X = (x) => X0 + (xhi > xlo ? ((x - xlo) / (xhi - xlo)) * (X1 - X0) : (X1 - X0) / 2);
    const Y = (y) => Y1 - ((y - yr.lo) / (yr.hi - yr.lo || 1)) * (Y1 - Y0);
    const dp = yr.st < 0.1 ? 2 : yr.st < 1 ? 1 : 0;
    const yl = (v) => (Math.abs(v) < 1e-9 ? "0" : `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(dp)}`);
    const el2 = (v) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(yr.st < 1 ? 2 : 1)}`;
    const line = (L) => L.map((p) => `${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(" ");
    const xt = [0, 0.25, 0.5, 0.75, 1].map((f) => xlo + f * (xhi - xlo));
    const xtl = (v) => (xIsDate ? MON(v) : `Round ${Math.round(v)}`);
    const endA = la[la.length - 1], endB = lb[lb.length - 1];
    let ya = Y(endA.y), yb = Y(endB.y); if (Math.abs(ya - yb) < 16 && Math.abs(X(endA.x) - X(endB.x)) < 60) { const m = (ya + yb) / 2; if (ya <= yb) { ya = m - 8; yb = m + 8; } else { ya = m + 8; yb = m - 8; } }
    const svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">
<g class="cx-rg">${yr.ticks.map((v) => `<line x1="${X0}" x2="${X1}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"${Math.abs(v) < 1e-9 ? ' class="z"' : ""}/>`).join("")}</g>
<g class="cx-rt" text-anchor="end">${yr.ticks.map((v) => `<text x="${X0 - 8}" y="${(Y(v) + 4).toFixed(1)}">${yl(v)}</text>`).join("")}</g>
<g class="cx-rt">${xt.map((v, i) => `<text x="${X(v).toFixed(1)}" y="${H - 14}" text-anchor="${i === 0 ? "start" : i === 4 ? "end" : "middle"}">${esc(xtl(v))}</text>`).join("")}</g>
${mark ? `<line class="cx-rm" x1="${X(mark.x).toFixed(1)}" x2="${X(mark.x).toFixed(1)}" y1="${Y0}" y2="${Y1}"/><text class="cx-rmt" x="${(X(mark.x) + 6).toFixed(1)}" y="${Y0 + 12}">${esc(mark.t)}</text>` : ""}
<polyline class="cx-rb${kind === "self" ? " dash" : ""}" points="${line(lb)}"/>
<polyline class="cx-ra" points="${line(la)}"/>
<circle class="cx-rbd" cx="${X(endB.x).toFixed(1)}" cy="${Y(endB.y).toFixed(1)}" r="4.5"/><circle class="cx-rad" cx="${X(endA.x).toFixed(1)}" cy="${Y(endA.y).toFixed(1)}" r="4.5"/>
<text class="cx-rbt" x="${(X(endB.x) + 9).toFixed(1)}" y="${(yb + 4).toFixed(1)}">${esc(el2(endB.y))}</text><text class="cx-rat" x="${(X(endA.x) + 9).toFixed(1)}" y="${(ya + 4).toFixed(1)}">${esc(el2(endA.y))}</text>
</svg>`;
    const box = el("div", { class: "cx-race-svg" }); box.innerHTML = svg;
    return el("section", { class: "cx-panel cx-race" }, [
      el("div", { class: "cx-ptop" }, [el("div", {}, [el("p", { class: "cx-eb" }, kick), el("h2", { class: "cx-h" }, title)]), el("p", { class: "cx-muted" }, `${unit} · SG per round${narrowed() ? ", shots compared" : ""}`)]),
      el("div", { class: "cx-keyrow" }, [el("span", { class: "cx-key a" }, nameA), el("span", { class: `cx-key b${kind === "self" ? " dash" : ""}` }, nameB)]),
      box,
      el("p", { class: "cx-note" }, foot),
    ]);
  }
  /* bars from a zero line in the middle: gains grow right, losses grow left; square at 0, round at the far end */
  function zbar(v, mx, cls, op) {
    if (v == null) return null;
    const w = Math.min(50, (Math.abs(v) / mx) * 50);
    return el("span", { class: `cx-zb ${cls}${v < 0 ? " neg" : ""}`, style: `left:${v >= 0 ? 50 : 50 - w}%;width:${w}%;opacity:${op}` });
  }
  function gapPanel(A, B, statBy) {
    const parts = onParts().filter((c) => A.parts[c].w || B.parts[c].w);
    let rows = null, kick = "By part of the game";
    if (parts.length === 1) {
      const c = parts[0], pa = A.parts[c], pb = B.parts[c];
      const ds = [...new Set([...pa.d.keys(), ...pb.d.keys()])].sort((x, y) => lead(x) - lead(y) || x.localeCompare(y)).filter((d) => (pa.d.get(d)?.w || 0) >= MIN_W && (pb.d.get(d)?.w || 0) >= MIN_W);
      if (ds.length >= 2) { rows = ds.map((d) => ({ label: d, a: val(pa.d.get(d), A.n), b: val(pb.d.get(d), B.n), sub: `${n0(pa.d.get(d).w)} / ${n0(pb.d.get(d).w)} ${c === "PUTT" ? "putts" : "shots"}` })); kick = `${PART[c]} by distance`; }
    }
    if (!rows) rows = parts.map((c) => ({ c, label: PART[c], a: val(A.parts[c], A.n), b: val(B.parts[c], B.n), sub: `${n0(A.parts[c].w)} / ${n0(B.parts[c].w)} ${c === "PUTT" ? "putts" : "shots"}` }));
    const mx = Math.max(1e-6, ...rows.flatMap((r) => [Math.abs(r.a || 0), Math.abs(r.b || 0)])) * 1.12;
    let wa = 0, wb = 0;
    const open = S.open || (S.open = new Set());
    const list = rows.map((r) => {
      const ok = r.a != null && r.b != null && fmtV(r.a) !== fmtV(r.b), aw = ok && r.a > r.b, bw = ok && r.b > r.a;
      if (aw) wa++; if (bw) wb++;
      const gapTxt = !ok ? (r.a != null && r.b != null ? "Level" : "—") : `${aw ? "A" : "B"} by ${S.per === "shot" ? Math.abs(r.a - r.b).toFixed(3) : Math.abs(r.a - r.b).toFixed(2)}`;
      const isOpen = r.c && open.has(r.c);
      const head = el(r.c ? "button" : "div", { class: `cx-gr${r.c ? " tap" : ""}`, ...(r.c ? { type: "button", "aria-expanded": String(!!isOpen), onclick: () => { if (open.has(r.c)) open.delete(r.c); else open.add(r.c); draw(); } } : {}) }, [
        el("span", { class: "cx-gl" }, [el("span", { class: "cx-gn" }, [r.label, r.c ? el("span", { class: "cx-chev", "aria-hidden": "true" }, isOpen ? " ▴" : " ▾") : null]), el("span", { class: `cx-gg${aw ? " a" : bw ? " b" : ""}` }, gapTxt), el("span", { class: "cx-gs" }, r.sub)]),
        el("span", { class: "cx-trk", "aria-hidden": "true" }, [el("span", { class: "cx-z" }), zbar(r.a, mx, "a", bw ? 0.4 : 1), zbar(r.b, mx, "b", aw ? 0.4 : 1)]),
        el("span", { class: "cx-gv" }, [el("span", { class: `a${r.a != null && r.a < 0 ? " neg" : ""}${bw ? " dim" : ""}` }, `A ${fmtV(r.a)}`), el("span", { class: `b${r.b != null && r.b < 0 ? " neg" : ""}${aw ? " dim" : ""}` }, `B ${fmtV(r.b)}`)]),
      ]);
      return el("div", { class: "cx-gwrap" }, [head, isOpen ? el("div", { class: "cx-gdet" }, partBlock(r.c, A, B, statBy)) : null]);
    });
    return el("section", { class: "cx-panel cx-gap" }, [
      el("div", { class: "cx-ptop" }, [el("div", {}, [el("p", { class: "cx-eb" }, kick), el("h2", { class: "cx-h" }, "Where the gap comes from")]),
        el("p", { class: "cx-muted" }, ["Won ", el("b", { class: "cx-ca" }, String(wa)), " – ", el("b", { class: "cx-cb2" }, String(wb))])]),
      el("div", { class: "cx-glist" }, list),
      el("div", { class: "cx-gax", "aria-hidden": "true" }, [el("span", {}, "◀ loses strokes"), el("span", {}, "0"), el("span", {}, "gains strokes ▶")]),
      el("p", { class: "cx-note" }, `Strokes gained ${unitWord()}. ${rows.some((r) => r.c) ? "Tap a part for its distances, lies and stats." : ""}`),
    ]);
  }
  /* (update 1254) who wins at each distance, redrawn: a slim row a distance, a bar from the middle toward the side that's better
     there (A's colour to the left, B's to the right; the longer, the bigger the gap), the gap at the end; tap a row for both
     sides' numbers from there */
  function heatPanel(A, B, obsA = [], obsB = []) {
    /* (update 1276) the shot map's picks here: a part of the game (or all), then its stat and lie */
    const M = smxCalc, sidesM = [{ rounds: [...A.rs.map((rd) => ({ shots: rd.shots })), ...obsA.map((rd) => ({ obs: rd.obs }))] }, { rounds: [...B.rs.map((rd) => ({ shots: rd.shots })), ...obsB.map((rd) => ({ obs: rd.obs }))] }];
    const hParts = onParts().filter((c) => A.parts[c].w && B.parts[c].w);
    if (S.hPart !== "all" && !hParts.includes(S.hPart)) S.hPart = "all";
    const hp = S.hPart || "all";
    const stats = hp === "all" ? [] : M.statsFor(sidesM, hp);
    if (!stats.includes(S.hStat)) S.hStat = stats.includes(S.per === "shot" ? M.SG : M.SGR) ? (S.per === "shot" ? M.SG : M.SGR) : stats[0] || null;
    const hs = hp === "all" ? null : S.hStat, ax = hs ? M.axes(sidesM, hp, hs) : { ds: [], ls: [] };
    const lies = hs && ax.ls.length ? (M.ONE_LIE.has(hp) ? ax.ls : ["*", ...ax.ls]) : [];
    if (!lies.includes(S.hLie)) S.hLie = lies[0] || "*";
    const hl = lies.length ? S.hLie : "*";
    /* the plain strokes-gained view (as before) unless a stat other than the page's own SG unit, or a lie, is picked */
    const own = hp === "all" || ((hs === (S.per === "shot" ? M.SG : M.SGR)) && hl === "*");
    const picks = el("div", { class: "cx-hpicks" }, [
      el("div", { class: "cx-seg cx-hseg", role: "group", "aria-label": "Part of the game" }, [["all", "All"], ...hParts.map((c) => [c, PART[c]])].map(([v, l]) => el("button", { type: "button", class: `cx-seg-b${hp === v ? " on" : ""}`, "aria-pressed": String(hp === v), onclick: () => { S.hPart = v; draw(); } }, l))),
      stats.length ? el("div", { class: "cx-hpills", role: "group", "aria-label": "Stat" }, stats.map((k) => el("button", { type: "button", class: `cx-hpill${k === hs ? " on" : ""}`, "aria-pressed": String(k === hs), onclick: () => { S.hStat = k; draw(); } }, M.short(k)))) : null,
      lies.length > 1 ? el("div", { class: "cx-hpills lie", role: "group", "aria-label": "Lie" }, lies.map((l) => el("button", { type: "button", class: `cx-hpill${l === hl ? " on" : ""}`, "aria-pressed": String(l === hl), onclick: () => { S.hLie = l; draw(); } }, l === "*" ? "All lies" : l))) : null]);
    let cells = 0, mx = S.per === "shot" ? 0.01 : 0.05;
    const tiny = S.per === "shot" ? 0.0005 : 0.005;
    if (!own) return statHeat();
    /* a stat (or a lie) the plain view doesn't have: each distance, both sides from the shot map's numbers; the bar to the better side */
    function statHeat() {
      const def = M.defOf(hs), up = def.higher === false ? -1 : 1, nmA = sideName(S.A), nmB = sideName(S.B);
      const cs = ax.ds.map((d) => { const a = M.cellOf(sidesM[0], hp, hs, d, hl), b = M.cellOf(sidesM[1], hp, hs, d, hl); const ok = a && b && a.w >= M.MIN && b.w >= M.MIN && def.higher != null; const g = ok ? (a.v - b.v) * up : null; if (g != null) { cells++; mx = Math.max(mx, Math.abs(g)); } return { d, a, b, g }; });
      if (!cs.length) return el("section", { class: "cx-panel cx-heat2" }, [el("div", { class: "cx-ptop" }, [el("div", {}, [el("p", { class: "cx-eb" }, "Distance by distance"), el("h2", { class: "cx-h" }, "Who wins at each distance")])]), picks, el("p", { class: "cx-muted" }, "This stat isn\u2019t split by distance in this data.")]);
      const eps = Math.max(1e-9, mx * 0.002);
      const gapTxt = (o) => M.fmtOf(hs, Math.abs(o.a.v - o.b.v)).replace(/^[+\u2212-]/, "");
      const one = (o) => { const lvl = o.g == null ? "few" : Math.abs(o.g) < eps ? "lvl" : o.g > 0 ? "a" : "b", k = o.g == null ? 0 : Math.min(1, Math.abs(o.g) / (mx || 1));
        const b = el("button", { type: "button", class: `cx-hrow ${lvl}`, "aria-label": `${o.d}: ${nmA} ${o.a ? M.fmtOf(hs, o.a.v) : "no shots"}, ${nmB} ${o.b ? M.fmtOf(hs, o.b.v) : "no shots"}` }, [
          el("span", { class: "cx-hd" }, o.d.replace("-", "\u2013")),
          el("span", { class: "cx-htrk", "aria-hidden": "true" }, [el("i", { class: "z" }), lvl === "a" || lvl === "b" ? el("i", { class: `bar ${lvl}`, style: `width:${Math.max(2, k * 50).toFixed(1)}%` }) : null]),
          el("span", { class: "cx-hg" }, lvl === "few" ? (def.higher == null && o.a && o.b ? `${M.fmtOf(hs, o.a.v)} / ${M.fmtOf(hs, o.b.v)}` : "too few") : lvl === "lvl" ? "level" : [el("b", {}, lvl.toUpperCase()), ` ${gapTxt(o)}`])]);
        b.addEventListener("click", () => pop(`${PART[hp]} \u00b7 ${o.d}${hl === "*" ? "" : ` \u00b7 ${hl}`}`, el("div", { class: "td cx cx-hpop" }, [
          el("table", { class: "cx-hp-t" }, [el("thead", {}, el("tr", {}, [el("th", {}, ""), el("th", { class: "a" }, [el("span", { class: "cx-btag", style: "--c:var(--cx-a)" }, "A"), " ", nmA]), el("th", { class: "b" }, [el("span", { class: "cx-btag", style: "--c:var(--cx-bb)" }, "B"), " ", nmB])])),
            el("tbody", {}, M.statsFor(sidesM, hp).map((k) => { const a = M.cellOf(sidesM[0], hp, k, o.d, hl), bb = M.cellOf(sidesM[1], hp, k, o.d, hl), dd = M.defOf(k);
              let w = null; if (a && bb && a.w >= M.MIN && bb.w >= M.MIN && dd.higher != null && Math.abs(a.v - bb.v) > 1e-9) w = (a.v > bb.v) === (dd.higher !== false) ? "a" : "b";
              return a || bb ? el("tr", {}, [el("th", {}, dd.label === "SG a shot" ? "Strokes gained a shot" : dd.label), el("td", { class: `a${w === "a" ? " win" : ""}` }, a ? `${M.fmtOf(k, a.v)} (${Math.round(a.w)})` : "\u2014"), el("td", { class: `b${w === "b" ? " win" : ""}` }, bb ? `${M.fmtOf(k, bb.v)} (${Math.round(bb.w)})` : "\u2014")]) : null; }))]),
          el("p", { class: "cx-note" }, `Every stat from ${o.d}${hl === "*" ? "" : `, ${hl.toLowerCase()}`}; shots or attempts in brackets. The better side needs ${M.MIN}+ on both sides.`)]), "Who wins here"));
        return b; };
      const wa2 = cs.filter((o) => o.g != null && o.g >= eps).length, wb2 = cs.filter((o) => o.g != null && o.g <= -eps).length;
      return el("section", { class: "cx-panel cx-heat2" }, [
        el("div", { class: "cx-ptop" }, [el("div", {}, [el("p", { class: "cx-eb" }, "Distance by distance"), el("h2", { class: "cx-h" }, "Who wins at each distance")]),
          el("p", { class: "cx-muted" }, ["Won ", el("b", { class: "cx-ca" }, String(wa2)), " \u2013 ", el("b", { class: "cx-cb2" }, String(wb2))])]),
        picks,
        el("div", { class: "cx-hkey", "aria-hidden": "true" }, [el("span"), el("span", { class: "cx-hk" }, [el("span", { class: "a" }, "\u25c0 A better"), el("span", { class: "b" }, "B better \u25b6")]), el("span")]),
        el("div", { class: "cx-hpart" }, cs.map(one)),
        el("p", { class: "cx-note" }, `${def.label === "SG a shot" ? "Strokes gained a shot" : def.label}${hl === "*" ? "" : `, from the ${hl.toLowerCase()}`}. The bar points to the better side from that distance${def.higher === false ? " (lower is better)" : ""}; the longer it is, the bigger the gap. Each side needs ${M.MIN}+ shots. Tap a distance for every stat from there.`)]);
    }
    const rows = hParts.filter((c) => hp === "all" || c === hp).map((c) => {
      const pa = A.parts[c], pb = B.parts[c];
      const ds = [...new Set([...pa.d.keys(), ...pb.d.keys()])].sort((x, y) => lead(x) - lead(y) || x.localeCompare(y));
      const cs = ds.map((d) => { const oa = pa.d.get(d), ob = pb.d.get(d); const ok = (oa?.w || 0) >= MIN_W && (ob?.w || 0) >= MIN_W; const g = ok ? val(oa, A.n) - val(ob, B.n) : null; if (g != null) { cells++; mx = Math.max(mx, Math.abs(g)); } return { c, d, g, oa, ob }; });
      return { c, cs };
    }).filter((r) => r.cs.length);
    if (cells < 2 && hp === "all") return null;
    const nameA = sideName(S.A), nameB = sideName(S.B);
    const detail = ({ c, d, g, oa, ob }) => {
      const unit = c === "PUTT" ? "putts" : "shots";
      const line = (lbl, fa, fb, better = null) => el("tr", {}, [el("th", {}, lbl), el("td", { class: `a${better === "a" ? " win" : ""}` }, fa), el("td", { class: `b${better === "b" ? " win" : ""}` }, fb)]);
      const rA = oa?.w && A.n ? oa.sg / A.n : null, rB = ob?.w && B.n ? ob.sg / B.n : null, sA = oa?.w ? oa.sg / oa.w : null, sB = ob?.w ? ob.sg / ob.w : null;
      const bt = (x, y) => (x == null || y == null || Math.abs(x - y) < 1e-9 ? null : x > y ? "a" : "b");
      const fpr = A.n && B.n ? [(oa?.w || 0) / A.n, (ob?.w || 0) / B.n] : null;
      const w = g == null ? null : g > 0 ? "a" : "b", who = w === "a" ? nameA : nameB;
      const say = g == null ? `Not enough ${unit} to compare: each side needs ${MIN_W}+ from here.`
        : Math.abs(g) < tiny ? "Level from here." : `${who} is better from here by ${fmtV(Math.abs(g)).replace("+", "")} strokes ${unitWord()}${S.per === "round" ? `, about ${(Math.abs(g) * 4).toFixed(2)} over a four-round week` : ""}.`;
      const why = sA != null && sB != null && fpr ? (Math.sign(sA - sB) !== Math.sign(rA - rB) && Math.abs(rA - rB) > 1e-6
        ? `Per ${unit === "putts" ? "putt" : "shot"}, ${sA > sB ? nameA : nameB} is better; the round numbers differ because ${fpr[0] > fpr[1] ? nameA : nameB} plays more ${unit} from here (${fpr[0].toFixed(1)} against ${fpr[1].toFixed(1)} a round).`
        : `${unit[0].toUpperCase()}${unit.slice(1)} from here a round: ${fpr[0].toFixed(1)} for ${nameA}, ${fpr[1].toFixed(1)} for ${nameB}.`) : "";
      pop(`${PART[c]} · ${d}`, el("div", { class: "td cx cx-hpop" }, [
        el("p", { class: `cx-hp-say ${w || ""}` }, say),
        el("table", { class: "cx-hp-t" }, [el("thead", {}, el("tr", {}, [el("th", {}, ""), el("th", { class: "a" }, [el("span", { class: "cx-btag", style: "--c:var(--cx-a)" }, "A"), " ", nameA]), el("th", { class: "b" }, [el("span", { class: "cx-btag", style: "--c:var(--cx-bb)" }, "B"), " ", nameB])])),
          el("tbody", {}, [
            line("Strokes gained a round", sg2(rA), sg2(rB), bt(rA, rB)),
            line(`Strokes gained a ${unit === "putts" ? "putt" : "shot"}`, sg3(sA), sg3(sB), bt(sA, sB)),
            line(`${unit[0].toUpperCase()}${unit.slice(1)}`, n0(oa?.w || 0), n0(ob?.w || 0)),
            fpr ? line(`${unit[0].toUpperCase()}${unit.slice(1)} a round`, fpr[0].toFixed(1), fpr[1].toFixed(1)) : null,
            line("Rounds", n0(A.n), n0(B.n))])]),
        why ? el("p", { class: "cx-note" }, why) : null,
        el("p", { class: "cx-note" }, `Strokes gained against the tour baseline from ${d}${c === "PUTT" ? "" : ` (${PART[c].toLowerCase()})`}. The comparison above uses strokes gained ${unitWord()}.`)]), "Who wins here");
    };
    const rowEl = (o) => {
      const { d, g } = o, lvl = g == null ? "few" : Math.abs(g) < tiny ? "lvl" : g > 0 ? "a" : "b", k = g == null ? 0 : Math.min(1, Math.abs(g) / mx);
      const b = el("button", { type: "button", class: `cx-hrow ${lvl}`, "aria-label": `${d}: ${lvl === "few" ? "too few shots" : lvl === "lvl" ? "level" : `${lvl.toUpperCase()} better by ${fmtV(Math.abs(g)).replace("+", "")}`}` }, [
        el("span", { class: "cx-hd" }, d.replace("-", "–")),
        el("span", { class: "cx-htrk", "aria-hidden": "true" }, [el("i", { class: "z" }), lvl === "a" || lvl === "b" ? el("i", { class: `bar ${lvl}`, style: `width:${Math.max(2, k * 50).toFixed(1)}%` }) : null]),
        el("span", { class: "cx-hg" }, lvl === "few" ? "too few" : lvl === "lvl" ? "level" : [el("b", {}, lvl.toUpperCase()), ` +${fmtV(Math.abs(g)).replace("+", "")}`])]);
      b.addEventListener("click", () => detail(o)); return b; };
    const wa = rows.reduce((t, r) => t + r.cs.filter((o) => o.g != null && o.g >= tiny).length, 0), wb = rows.reduce((t, r) => t + r.cs.filter((o) => o.g != null && o.g <= -tiny).length, 0);
    return el("section", { class: "cx-panel cx-heat2" }, [
      el("div", { class: "cx-ptop" }, [el("div", {}, [el("p", { class: "cx-eb" }, "Distance by distance"), el("h2", { class: "cx-h" }, "Who wins at each distance")]),
        el("p", { class: "cx-muted" }, ["Won ", el("b", { class: "cx-ca" }, String(wa)), " – ", el("b", { class: "cx-cb2" }, String(wb))])]),
      picks,
      el("div", { class: "cx-hkey", "aria-hidden": "true" }, [el("span"), el("span", { class: "cx-hk" }, [el("span", { class: "a" }, "◀ A better"), el("span", { class: "b" }, "B better ▶")]), el("span")]),
      ...rows.map((r) => el("div", { class: "cx-hpart" }, [hp === "all" ? el("p", { class: "cx-hl" }, PART[r.c]) : null, ...r.cs.map(rowEl)])),
      el("p", { class: "cx-note" }, `The bar points to the side that's better from that distance, by strokes gained ${unitWord()}; the longer it is, the bigger the gap (the longest bar is the biggest gap here). Tap a distance for both sides' numbers. Each side needs ${MIN_W}+ shots from a distance.`),
    ]);
  }
  /* (update 1242) the shape of the game: a radar of tour percentiles (0 = worst in the field, 100 = best), so every axis has
     the same scale. The field is every player in the newest stats file with 10+ rounds on the same tours and in the same
     seasons as the rounds compared; strokes gained by part, then birdies and scrambling */
  let RF = null, rfWhy = "", rfP = null;
  function loadRadarField() {
    if (RF || rfWhy || rfP) return;
    rfP = (async () => {
      try { const FS = await import("../fieldSummary.js"); const r = await FS.currentField(); if (r?.field?.length) RF = r.field; else rfWhy = "No stats file yet."; }
      catch (e) { console.warn(e); rfWhy = "Couldn’t read the field just now."; }
      if (root.isConnected && S.view === "out") draw();
    })();
  }
  const rfMemo = new Map();
  const statVal = (rs, k) => { let t = 0, w = 0, t0 = 0, w0 = 0; for (const rd of rs) for (const o of rd.obs || []) { if (o.k !== k || o.dist || o.lie || !Number.isFinite(o.v)) continue; const ww = o.w || 1; t += o.v * ww; w += ww; if (!o.cat) { t0 += o.v * ww; w0 += ww; } } return w0 ? t0 / w0 : w ? t / w : null; };
  /* E: [{ X (a side's numbers), obs (its stat rounds), col (its colour), tag }] — two for head to head, up to 8 in a battle royale */
  function radarPanel(E) {
    loadRadarField();
    const head = el("div", { class: "cx-ptop" }, [el("div", {}, [el("p", { class: "cx-eb" }, "Profile"), el("h2", { class: "cx-h" }, "Shape of the game")])]);
    if (!RF) return rfWhy ? null : el("section", { class: "cx-panel cx-radar" }, [head, el("p", { class: "cx-muted ta-loading" }, "Ranking against the field…")]);
    const tours = new Set(E.flatMap((e) => e.X.rs.map((rd) => rd.tour)).filter(Boolean)), yrs = new Set(E.flatMap((e) => e.X.rs.map(yearOf)));
    const fk = `${[...tours].sort()}|${[...yrs].sort()}`;
    let F = rfMemo.get(fk);
    if (!F) {
      F = RF.map((p0) => ({ key: p0.key, rounds: sgRounds(p0.rounds).filter((rd) => (!tours.size || tours.has(rd.tour)) && yrs.has(yearOf(rd))), all: p0.rounds.filter((rd) => (!tours.size || tours.has(rd.tour)) && yrs.has(yearOf(rd))) }))
        .filter((p0) => p0.rounds.length >= 10);
      rfMemo.set(fk, F);
    }
    if (F.length < 10) return null;
    const sgOf = (rs, c) => { let sg = 0, w = 0; for (const rd of rs) for (const x of rd.shots) if (x.cat === c) { sg += x.sg || 0; w += x.w || 0; } return !w ? null : S.per === "shot" ? sg / w : sg / rs.length; };
    const axes = [];
    for (const c of onParts()) { if (S.parts[c].d.size || S.parts[c].l.size) continue; /* (the field has no distances or lies) */
      axes.push({ label: { OTT: "Off the tee", APP: "Approach", ARG: "Around green", PUTT: "Putting" }[c], vs: E.map((e) => val(e.X.parts[c], e.X.n)), field: F.map((p0) => sgOf(p0.rounds, c)), higher: true }); }
    if (!narrowed()) for (const [k, label] of [["birdiesRd", "Birdies"], ["scramble", "Scrambling"]]) {
      axes.push({ label, vs: E.map((e) => statVal(e.obs, k)), field: F.map((p0) => statVal(p0.all, k)), higher: statDef(k)?.higher ?? true });
    }
    const pct = (v, list, higher) => { const xs = list.filter((x) => x != null && Number.isFinite(x)); if (v == null || xs.length < 10) return null; let worse = 0, eq = 0; for (const x of xs) { if (Math.abs(x - v) < 1e-12) eq++; else if (higher ? x < v : x > v) worse++; } return Math.round(((worse + eq / 2) / xs.length) * 100); };
    const ax = axes.map((x) => ({ ...x, ps: x.vs.map((v) => pct(v, x.field, x.higher)) })).filter((x) => x.ps.every((q) => q != null));
    if (ax.length < 3) return null;
    const W = 360, H = 320, cx = W / 2, cy = H / 2, R = 112, n = ax.length, many = E.length > 2;
    const ang = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
    const at = (i, f) => [cx + Math.cos(ang(i)) * R * f, cy + Math.sin(ang(i)) * R * f];
    const fr = (p0) => Math.max(0.03, p0 / 100);
    const poly = (fs) => fs.map((f, i) => at(i, f).map((z) => z.toFixed(1)).join(",")).join(" ");
    const rings = [0.25, 0.5, 0.75, 1].map((f) => `<polygon class="cx-xr${f === 0.5 ? " avg" : ""}" points="${poly(ax.map(() => f))}"/>`).join("");
    const spokes = ax.map((_, i) => { const [x, y] = at(i, 1); return `<line class="cx-xs" x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`; }).join("");
    const labels = ax.map((x, i) => { const [lx, ly] = at(i, 1.14), c = Math.cos(ang(i)); return `<text class="cx-xl" x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="${Math.abs(c) < 0.3 ? "middle" : c > 0 ? "start" : "end"}">${esc(x.label)}</text>`; }).join("");
    const ord = (k) => { const t = ["th", "st", "nd", "rd"], v = k % 100; return `${k}${t[(v - 20) % 10] || t[v] || t[0]}`; };
    const shapes = E.map((e, j) => `<g class="cx-xp" style="--c:${e.col}"><polygon class="cx-xpp${many ? " many" : ""}" points="${poly(ax.map((x) => fr(x.ps[j])))}"/>${ax.map((x, i) => { const [px, py] = at(i, fr(x.ps[j])); return `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3.5"><title>${esc(`${e.tag} · ${x.label}: ${ord(x.ps[j])} percentile`)}</title></circle>`; }).join("")}</g>`).reverse().join("");
    const box = el("div", { class: "cx-radar-svg" });
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Radar of tour percentiles">${rings}${spokes}${shapes}${labels}</svg>`;
    head.appendChild(el("p", { class: "cx-muted" }, `Percentile against ${n0(F.length)} players`));
    const best = (x) => Math.max(...x.ps);
    return el("section", { class: "cx-panel cx-radar" }, [
      head,
      el("div", { class: "cx-keyrow" }, E.map((e) => el("span", { class: "cx-key", style: `--c:${e.col}` }, e.tag))),
      box,
      el("div", { class: "cx-xt", style: `--n:${E.length}` }, [el("div", { class: "cx-xtr h" }, [el("span", {}, ""), ...E.map((e) => el("span", { style: `color:${e.col}` }, e.tag))]),
        ...ax.map((x) => el("div", { class: "cx-xtr" }, [el("span", {}, x.label), ...x.ps.map((q, j) => el("span", { class: q === best(x) ? "win" : "", style: q === best(x) ? `color:${E[j].col}` : "" }, ord(q)))]))]),
      el("p", { class: "cx-note" }, `Each axis is a tour percentile: 100th is the best in the field, the dashed ring the middle (50th). The field: every player with 10+ rounds on the same tours and in the same seasons as the rounds compared.${S.per === "shot" ? " Strokes gained per shot." : ""}`),
    ]);
  }
  function cardScale(label, a, b) {
    const L = String(label || "").toLowerCase();
    const R = /par 3/.test(L) ? [2.8, 3.3] : /par 4/.test(L) ? [3.8, 4.3] : /par 5/.test(L) ? [4.3, 5] : /scoring/.test(L) ? [66, 76] : /eagle/.test(L) ? [0, 0.4]
      : /double|other|worse/.test(L) ? [0, 1] : /bogey/.test(L) ? [1, 4] : /birdie/.test(L) ? [2, 6] : /par/.test(L) ? [9, 14] : null;
    let lo, hi;
    if (R) [lo, hi] = R;
    else { const m = Math.max(Math.abs(a), Math.abs(b), 0.1), st = 10 ** Math.floor(Math.log10(m)); lo = Math.floor(Math.min(a, b, 0) / st) * st; hi = Math.ceil(Math.max(a, b) / st) * st; if (hi <= lo) hi = lo + st; }
    const span = hi - lo; while (Math.min(a, b) < lo) lo -= span / 2; while (Math.max(a, b) > hi) hi += span / 2; /* (still widened if a value falls outside) */
    return [lo, hi];
  }
  function scorePanel(statBy) {
    const sc = statBy.get("ROUND");
    if (!S.stats || !sc || narrowed()) return null;
    const rs = sc.rows.filter((r) => !r.dist && r.values[0] != null && r.values[1] != null);
    if (!rs.length) return null;
    return el("section", { class: "cx-panel cx-score2" }, [
      el("div", { class: "cx-ptop" }, [el("div", {}, [el("p", { class: "cx-eb" }, "Scoring"), el("h2", { class: "cx-h" }, "The card")])]),
      el("div", { class: "cx-dbs" }, rs.map((r) => {
        const a = r.values[0], b = r.values[1], hi0 = r.def.higher;
        const fa = fmtStat(r.def, a), fb = fmtStat(r.def, b);
        const win = fa === fb || hi0 == null ? 0 : (hi0 ? a > b : a < b) ? 1 : -1;
        /* (update 1276) a fixed scale for each stat (the usual tour range), so a small gap looks small; labelled under the line */
        const [lo, hi] = cardScale(r.label, a, b), p = (v) => `${(((v - lo) / (hi - lo)) * 100).toFixed(1)}%`, dp = hi - lo >= 2 ? 0 : hi - lo >= 0.5 ? 1 : 2;
        return el("div", { class: "cx-db" }, [
          el("p", { class: "cx-dbn" }, r.label),
          el("div", { class: "cx-dbt", "aria-hidden": "true" }, [el("span", { class: "cx-dbl", style: `left:${p(Math.min(a, b))};width:${(((Math.abs(a - b)) / (hi - lo)) * 100).toFixed(1)}%` }), el("span", { class: `cx-dbd b${win === 1 ? " dim" : ""}`, style: `left:${p(b)}` }), el("span", { class: `cx-dbd a${win === -1 ? " dim" : ""}`, style: `left:${p(a)}` })]),
          el("div", { class: "cx-dbx", "aria-hidden": "true" }, [lo, (lo + hi) / 2, hi].map((v) => el("span", {}, v.toFixed(dp)))),
          el("div", { class: "cx-dbv" }, [el("span", { class: `a${win === 1 ? " win" : ""}` }, fa), el("span", { class: "cx-dbh" }, hi0 === false ? "lower is better" : hi0 ? "higher is better" : ""), el("span", { class: `b${win === -1 ? " win" : ""}` }, fb)]),
        ]);
      })),
    ]);
  }
  function outputView() {
    const A = side(S.A), B = side(S.B);
    const nameA = sideName(S.A), nameB = sideName(S.B);
    const head = el("div", { class: "cx-head" }, [
      el("div", { class: "cx-head-t" }, [
        el("p", { class: "cx-eb" }, "Comparisons"),
        el("p", { class: "cx-names" }, [el("span", { class: "a" }, nameA), el("span", { class: "cx-vs2" }, " vs "), el("span", { class: "b" }, nameB)]),
      ]),
      el("div", { class: "cx-hbtns" }, [pdfBtn(() => reportData([{ X: A, name: nameA, hex: PDF_COL[0], tag: "A", obs: statRoundsOf(S.A, A.rs) }, { X: B, name: nameB, hex: PDF_COL[1], tag: "B", obs: statRoundsOf(S.B, B.rs) }], verdict(A, B, nameA, nameB), blocks)), el("button", { type: "button", class: "cx-edit", onclick: () => { S.view = "input"; draw(); scrollTo({ top: 0 }); } }, "Edit")]),
    ]);
    const chipsRow = el("section", { class: "cx-panel cx-chipbar" }, [chipBar(S.A, "A"), el("span", { class: "cx-cvs" }, "vs"), chipBar(S.B, "B")]);
    if (!A.n || !B.n || (!A.all.w && !B.all.w)) {
      return el("div", { class: "cx-out" }, [head, chipsRow, el("section", { class: "cx-panel" }, [el("p", {}, `${!A.n ? "A" : !B.n ? "B" : "Neither side"} has no rounds with those filters. Take a filter off above, or tap Edit.`)])]);
    }
    const obsA = statRoundsOf(S.A, A.rs), obsB = statRoundsOf(S.B, B.rs);
    let blocks = [];
    if (S.stats) {
      const inc = narrowed() ? { cats: new Set(onParts()), dists: new Set(onParts().flatMap((c) => (S.parts[c].d.size ? [`${c}|*`, ...[...S.parts[c].d].map((d) => `${c}|${d}`)] : []))) } : null;
      try { blocks = statBlocks([obsA, obsB], inc); } catch (e) { console.warn(e); }
    }
    const statBy = new Map(blocks.map((b) => [b.cat, b]));
    const totLabel = onParts().length === 4 && !narrowed() && ![S.A, S.B].some((x) => x.who?.kind === "prod") ? "SG: Total" : "SG: shots compared";
    const va = val(A.all, A.n), vb = val(B.all, B.n);
    const hero = el("section", { class: "cx-panel cx-hero" }, [
      el("div", { class: "cx-hgrid" }, [
        el("div", { class: "cx-hs a" }, [el("p", { class: "cx-hn" }, nameA), el("p", { class: `cx-big${va != null && vb != null && va < vb ? " dim" : ""}` }, fmtV(va)), el("p", { class: "cx-muted" }, `${totLabel} ${unitWord()} · ${n0(A.n)} rounds · ${n0(A.all.w)} shots`)]),
        el("p", { class: "cx-vsc", "aria-hidden": "true" }, "VS"),
        el("div", { class: "cx-hs b" }, [el("p", { class: "cx-hn" }, nameB), el("p", { class: `cx-big${va != null && vb != null && vb < va ? " dim" : ""}` }, fmtV(vb)), el("p", { class: "cx-muted" }, `${totLabel} ${unitWord()} · ${n0(B.n)} rounds · ${n0(B.all.w)} shots`)]),
      ]),
      el("div", { class: "cx-vrow" }, [el("p", { class: "cx-verdict" }, verdict(A, B, nameA, nameB)), confMeter(A, B)]),
      el("div", { class: "cx-hfoot" }, [el("span", { class: "cx-muted" }, `Comparing ${scopeText()}`), perToggle()]),
    ]);
    return el("div", { class: "cx-out" }, [
      head, legend([{ tag: "A", name: nameA, col: "var(--cx-a)" }, { tag: "B", name: nameB, col: "var(--cx-bb)" }]), chipsRow, hero,
      race(A, B, nameA, nameB),
      el("div", { class: "cx-duo" }, [gapPanel(A, B, statBy), radarPanel([{ X: A, obs: obsA, col: "var(--cx-a)", tag: "A" }, { X: B, obs: obsB, col: "var(--cx-bb)", tag: "B" }])]),
      scorePanel(statBy),
      heatPanel(A, B, obsA, obsB),
      /* (update 1276: no shot map; Distance by distance has its part, stat and lie picks) */
      el("p", { class: "cx-note" }, `Strokes gained ${unitWord()}${S.per === "shot" ? " (strokes gained ÷ shots)" : " (strokes gained ÷ rounds)"}. Under each part: A’s / B’s shot count. Distances need ${MIN_W}+ shots on both sides. Stats follow the distance picks but not the lie picks.${S.A.who?.members || S.B.who?.members ? " A group\u2019s numbers pool every round of its players." : ""}${[S.A, S.B].map((x) => x.who?.kind === "top" ? ` ${x.who.label}: ${topPick(x).list.map((p) => fullName(p.name)).join(", ")} (each player\u2019s own average, then the average of those; their stats pooled).` : x.who?.kind === "rest" ? " Everyone else: every round of every other player in the stats file." : x.who?.kind === "prod" ? ` ${x.who.label}: every player\u2019s shots with ${x.who.others ? "those" : "that gear"}, pooled; a round counts when it has one of those shots.` : "").join("")}`),
    ]);
  }

  /* ---------------- (update 1250) the PDF report: head to head and battle royale ---------------- */
  const PDF_COL = ["#f0a64a", "#5fb2f2", "#b48cff", "#3fd0c9", "#ff7eb6", "#e0bd2f", "#7fbf4f", "#8e8e93"];
  function reportData(E, verdictText, blocks) {
    const perRd = (o, n) => (!o || !o.w ? null : o.ar !== undefined ? o.ar : n ? o.sg / n : null);
    const perSh = (o) => (!o || !o.w ? null : o.as !== undefined ? o.as : o.sg / o.w);
    const q = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * p, lo = Math.floor(i); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo); };
    const sd = (a) => { if (a.length < 2) return null; const m = a.reduce((t, v) => t + v, 0) / a.length; return Math.sqrt(a.reduce((t, v) => t + (v - m) ** 2, 0) / (a.length - 1)); };
    const parts = onParts().filter((c) => E.some((e) => e.X.parts[c]?.w));
    const sels = E.map((e) => {
      const rd = e.X.per.filter(Number.isFinite), sg = { TOTAL: perRd(e.X.all, e.X.n) };
      for (const c of parts) sg[c] = perRd(e.X.parts[c], e.X.n);
      return { name: e.name, color: e.hex, n: e.X.n, few: e.X.n < 5, sg, rounds: rd, best: rd.length ? Math.max(...rd) : null, worst: rd.length ? Math.min(...rd) : null,
        median: q(rd, 0.5), q1: q(rd, 0.25), q3: q(rd, 0.75), sd: sd(rd), gaining: rd.length ? rd.filter((v) => v > 0).length / rd.length : null };
    });
    const ranked = [...sels].sort((a, b) => (b.sg.TOTAL ?? -99) - (a.sg.TOTAL ?? -99));
    const top = ranked[0], second = ranked[1], ti = sels.indexOf(top), si = sels.indexOf(second);
    const cf = second ? confidence(E[ti].X.per, E[si].X.per).word : null;
    const sure = cf && { word: { clear: "Clear lead", likely: "Likely real", possible: "Might be real", "too close to call": "Too close to call", "too few rounds": "Too few rounds" }[cf], tone: cf === "clear" || cf === "likely" ? "up" : cf === "too few rounds" ? "warn" : "" };
    const hl = [], ll = [];
    if (sels.length > 1 && parts.length > 1) for (const c of parts) {
      const r = sels.filter((s) => s.sg[c] != null).sort((a, b) => b.sg[c] - a.sg[c]);
      if (r.length < 2) continue;
      const b = r[0], w = r[r.length - 1];
      hl.push(`**${b.name}** is best ${PART[c].toLowerCase() === "off the tee" ? "off the tee" : `on ${PART[c].toLowerCase()}`}: ${sg2(b.sg[c])} strokes per round, ${(b.sg[c] - r[1].sg[c]).toFixed(2)} better than ${r[1].name}.`);
      ll.push(`**${w.name}** trails ${PART[c].toLowerCase() === "off the tee" ? "off the tee" : `on ${PART[c].toLowerCase()}`}: ${sg2(w.sg[c])} strokes per round, ${(b.sg[c] - w.sg[c]).toFixed(2)} behind ${b.name}.`);
    }
    const steady = [...sels].filter((s) => s.sd != null).sort((a, b) => a.sd - b.sd);
    if (steady.length > 1) hl.push(`**${steady[0].name}** is the most consistent: rounds swing ±${steady[0].sd.toFixed(1)} strokes, against ±${steady.at(-1).sd.toFixed(1)} for ${steady.at(-1).name}.`);
    const tones = (vals, higher) => { const ok = vals.map((v, i) => [v, i]).filter(([v]) => v != null); if (ok.length < 2 || higher == null) return vals.map(() => "");
      const s = [...ok].sort((a, b) => (higher ? b[0] - a[0] : a[0] - b[0])); if (s[0][0] === s.at(-1)[0]) return vals.map(() => "");
      return vals.map((_, i) => (i === s[0][1] ? "up" : i === s.at(-1)[1] ? "down" : "")); };
    const rows = [{ group: "Strokes gained" }];
    const sgRow = (label, get, f, sub = false) => { const v = E.map(get); rows.push({ label, sub, cells: v.map(f), tones: tones(v, true) }); };
    sgRow(parts.length === 4 && S.mode !== "prod" ? "SG: Total per round" : "SG per round (shots compared)", (e) => perRd(e.X.all, e.X.n), sg2);
    sgRow("SG per shot", (e) => perSh(e.X.all), sg3);
    if (parts.length > 1) for (const c of parts) sgRow(PART[c], (e) => perRd(e.X.parts[c], e.X.n), sg2, true);
    rows.push({ label: "Rounds", sub: true, cells: E.map((e) => n0(e.X.n)) }, { label: "Shots", sub: true, cells: E.map((e) => n0(e.X.all.w)) });
    if (S.stats) for (const b of blocks) {
      const rs = b.rows.filter((r) => !r.dist && r.values.filter((v) => v != null).length >= 2);
      if (!rs.length) continue;
      rows.push({ group: b.label });
      for (const r of rs) rows.push({ label: r.label, cells: r.values.map((v) => (v == null ? "—" : fmtStat(r.def, v))), tones: tones(r.values, r.def.higher ?? null) });
    }
    const names = E.map((e) => e.name);
    return {
      title: E.length === 2 ? `${names[0]} vs ${names[1]}` : `Battle royale: ${E.length} ${S.mode === "prod" ? "products" : S.mode === "self" ? "versions" : "players"}`,
      subtitle: `${E.length > 2 ? `${names.join(" · ")}. ` : ""}Comparing ${scopeText()}.`,
      summary: null, fallback: null, highlights: hl.slice(0, 5), lowlights: ll.slice(0, 4), sure,
      sels, cats: parts.length > 1 ? parts.map((c) => [c, PART[c]]) : [], verdict: verdictText ? { lines: [verdictText] } : null,
      cols: E.map((e) => ({ name: e.name, n: e.X.n, few: e.X.n < 5, color: e.hex })), rows, usage: null, notes: [],
      /* (update 1257) the shot map's grids */
      shotMap: (() => { try { return { tags: E.map((e, i) => e.tag || TAGS[i]), grids: shotMapData(E.map((e) => ({ name: e.name, rounds: [...e.X.rs.map((rd) => ({ shots: rd.shots })), ...(e.obs || []).map((rd) => ({ obs: rd.obs }))] }))) }; } catch (er) { console.warn(er); return null; } })(),
    };
  }
  function pdfBtn(get) {
    const b = el("button", { type: "button", class: "cx-edit cx-pdf", onclick: async () => {
      const t0 = b.textContent; b.disabled = true; b.textContent = "Making PDF…";
      try {
        const { buildComparePdf } = await import("../compareReport.js");
        const r = get(), bytes = buildComparePdf(r);
        const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
        const a = el("a", { href: url, download: `${r.title.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 80) || "comparison"}.pdf` });
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
      } catch (er) { console.error(er); alert("Couldn't make the PDF. Try again."); }
      b.disabled = false; b.textContent = t0;
    } }, "PDF report");
    return b;
  }

  /* ---------------- (update 1248) the battle royale: 3–8 boxes ranked against each other ---------------- */
  function royName(s) {
    const list = slotsAll(), cs = (x) => x.chips.filter((c) => c.t !== "tour").map(chipText).join(", ");
    const sameC = list.every((x) => cs(x) === cs(list[0])), sameW = list.every((x) => keyOf(x.who) === keyOf(list[0].who));
    return [sameW ? "" : whoName(s.who), sameC ? "" : cs(s)].filter(Boolean).join(" · ") || whoName(s.who);
  }
  const rankCol = (r, m) => pctColor(m > 1 ? 100 * (1 - r / (m - 1)) : 100);
  /* a column of values, coloured by rank (best green, worst red, as the rank colours on Player Stats) */
  function rankCells(vals, higher = true) {
    const ok = vals.map((v, i) => [v, i]).filter(([v]) => v != null && Number.isFinite(v)).sort((a, b) => (higher ? b[0] - a[0] : a[0] - b[0]));
    const out = vals.map(() => null); ok.forEach(([, i], r) => { out[i] = { r, col: rankCol(r, ok.length) }; });
    return out;
  }
  function raceN(E) {
    const ws = E.map((e) => e.s.who);
    if (!ws.every((w) => w && !w.kind && !w.members)) return null;
    const one = ws.every((w) => w.key === ws[0].key), gear = E.some((e) => e.s.chips.some((c) => c.t === "gear" && !c.out));
    const kind = !one ? "players" : gear ? "switch" : "self";
    const pts = (X) => X.rs.map((rd, i) => ({ t: Date.parse(dk(rd.date)), v: X.per[i] })).filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v));
    const P = E.map((e) => pts(e.X));
    if (P.some((p) => p.length < 2)) return null;
    let L, kick, title, unit, foot, xIsDate = true;
    if (kind === "players") { L = P.map((p) => { let s0 = 0; return p.map((q) => ({ x: q.t, y: (s0 += q.v) })); }); kick = "The season race"; title = "Strokes gained, added up round by round"; unit = "Same calendar"; foot = "Everyone on the same dates: the highest line at the end gained the most."; }
    else if (kind === "self") { L = P.map((p) => { let s0 = 0; return p.map((q, i) => ({ x: i + 1, y: (s0 += q.v) })); }); xIsDate = false; kick = "Pace against pace"; title = "Strokes gained, added up, round by round"; unit = "By round number"; foot = "Lined up by round number, not date: round 20 of each against round 20 of the others."; }
    else { const k = Math.max(3, Math.min(12, Math.round(Math.min(...P.map((p) => p.length)) / 2)));
      /* (update 1254) lined up by rounds played on each product (its 1st round, its 2nd …), not the date */
      L = P.map((p) => p.map((q, i) => { const lo = Math.max(0, i - k + 1); let s0 = 0; for (let j = lo; j <= i; j++) s0 += p[j].v; return { x: i + 1, y: s0 / (i - lo + 1) }; }).slice(2)); if (L.some((l) => l.length < 2)) return null; xIsDate = false;
      kick = "Product by product"; title = `Rolling ${k}-round average, by rounds played on each product`; unit = "By round number"; foot = `Lined up by rounds played, not date: each line is that product’s average over its last ${k} rounds (fewer at its start), round 20 on one against round 20 on the others.`; }
    const W = 1000, H = 300, X0 = 54, X1 = W - 70, Y0 = 18, Y1 = H - 40, all = L.flat();
    const xlo = Math.min(...all.map((p) => p.x)), xhi = Math.max(...all.map((p) => p.x));
    const yr = niceTicks(Math.min(0, ...all.map((p) => p.y)), Math.max(0, ...all.map((p) => p.y)));
    const X = (x) => X0 + (xhi > xlo ? ((x - xlo) / (xhi - xlo)) * (X1 - X0) : (X1 - X0) / 2), Y = (y) => Y1 - ((y - yr.lo) / (yr.hi - yr.lo || 1)) * (Y1 - Y0);
    const dp = yr.st < 0.1 ? 2 : yr.st < 1 ? 1 : 0, yl = (v) => (Math.abs(v) < 1e-9 ? "0" : `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(dp)}`), el2 = (v) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(yr.st < 1 ? 2 : 1)}`;
    const xt = [0, 0.25, 0.5, 0.75, 1].map((f) => xlo + f * (xhi - xlo)), xtl = (v) => (xIsDate ? MON(v) : `Round ${Math.round(v)}`);
    const ends = L.map((l, j) => ({ j, x: X(l[l.length - 1].x), y: Y(l[l.length - 1].y), v: l[l.length - 1].y })).sort((a, b) => a.y - b.y);
    ends.forEach((e, i) => { e.ly = i ? Math.max(e.y, ends[i - 1].ly + 15) : e.y; }); /* (labels kept 15 apart) */
    const svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">
<g class="cx-rg">${yr.ticks.map((v) => `<line x1="${X0}" x2="${X1}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"${Math.abs(v) < 1e-9 ? ' class="z"' : ""}/>`).join("")}</g>
<g class="cx-rt" text-anchor="end">${yr.ticks.map((v) => `<text x="${X0 - 8}" y="${(Y(v) + 4).toFixed(1)}">${yl(v)}</text>`).join("")}</g>
<g class="cx-rt">${xt.map((v, i) => `<text x="${X(v).toFixed(1)}" y="${H - 14}" text-anchor="${i === 0 ? "start" : i === 4 ? "end" : "middle"}">${esc(xtl(v))}</text>`).join("")}</g>
${L.map((l, j) => `<polyline class="cx-rn" style="stroke:${E[j].col}" points="${l.map((p) => `${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(" ")}"/>`).reverse().join("")}
${ends.map((e) => `<circle cx="${e.x.toFixed(1)}" cy="${e.y.toFixed(1)}" r="4.5" style="fill:${E[e.j].col}"/><text class="cx-rnt" x="${(e.x + 9).toFixed(1)}" y="${(e.ly + 4).toFixed(1)}" style="fill:${E[e.j].col}">${esc(`${E[e.j].tag} ${el2(e.v)}`)}</text>`).join("")}
</svg>`;
    const box = el("div", { class: "cx-race-svg" }); box.innerHTML = svg;
    return el("section", { class: "cx-panel cx-race" }, [
      el("div", { class: "cx-ptop" }, [el("div", {}, [el("p", { class: "cx-eb" }, kick), el("h2", { class: "cx-h" }, title)]), el("p", { class: "cx-muted" }, `${unit} · SG per round${narrowed() ? ", shots compared" : ""}`)]),
      el("div", { class: "cx-keyrow" }, E.map((e) => el("span", { class: "cx-key", style: `--c:${e.col}` }, `${e.tag} · ${e.name}`))),
      box, el("p", { class: "cx-note" }, foot),
    ]);
  }
  /* (update 1250) products from every player: month by month (strokes gained per shot each month), and who uses each */
  /* (update 1611) date by date: a bar for each date each box has rounds on (its strokes gained there, in the unit picked; a
     box with several rounds on one date, e.g. the top players, their average), the boxes side by side in their colours.
     (update 1612) drawn to the panel's width, never scrolled sideways: when a bar a date would be too thin, a bar a week,
     else a bar a month. Hover or tap a bar for its dates, tournaments and value */
  function datesN(E) {
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
    const wk = (d) => { const t = new Date(`${d}T12:00:00`); t.setDate(t.getDate() - ((t.getDay() + 6) % 7)); return dk(t); };
    const KEY = { day: (d) => d, week: wk, month: (d) => d.slice(0, 7) };
    const group = (unit) => { const by = E.map((e) => { const m = new Map(); e.X.rs.forEach((rd, i) => { const d = dk(rd.date); if (!d) return; const k = KEY[unit](d);
      const o = m.get(k) || m.set(k, { sg: 0, w: 0, n: 0, ev: new Set(), a: d, b: d }).get(k); o.sg += e.X.per[i] || 0; o.w += e.X.perW[i] || 0; o.n++; if (rd.event) o.ev.add(rd.event); if (d < o.a) o.a = d; if (d > o.b) o.b = d; }); return m; });
      return { unit, by, keys: [...new Set(by.flatMap((m) => [...m.keys()]))].sort() }; };
    const day = group("day"); if (day.keys.length < 2) return null;
    const v = (o) => (!o ? null : S.per === "shot" ? (o.w ? o.sg / o.w : null) : o.sg / o.n);
    const k = E.length, H = 210, top = 12, bot = 26, L = 34;
    const svgFor = (W) => {
      const minG = k * 2 + 1; /* the thinnest a date's bars may be: 2 px each box */
      let G = day; for (const u of ["week", "month"]) { if ((W - L) / G.keys.length >= minG) break; G = group(u); }
      const vals = G.keys.map((x) => G.by.map((m) => v(m.get(x)))), all = vals.flat().filter((x) => x != null); if (!all.length) return { svg: "", unit: G.unit };
      const hi = Math.max(1e-6, ...all.map(Math.abs)), gw = (W - L) / G.keys.length, pad = Math.min(4, gw * 0.18), bw = Math.max(1, (gw - pad) / k), mid = top + (H - top - bot) / 2, sc = (H - top - bot) / 2 / hi;
      let out = `<line x1="${L - 4}" x2="${W}" y1="${mid}" y2="${mid}" class="cx-dz"/><text x="${L - 7}" y="${top + 4}" class="cx-dax" text-anchor="end">${esc(fmtV(hi))}</text><text x="${L - 7}" y="${mid + 4}" class="cx-dax" text-anchor="end">0</text><text x="${L - 7}" y="${H - bot + 4}" class="cx-dax" text-anchor="end">${esc(fmtV(-hi))}</text>`;
      /* month marks, as many as fit (one in every 2, 3 … when tight) */
      const mk = []; let lastM = ""; G.keys.forEach((x, j) => { const m = (G.unit === "month" ? x : G.by.map((b) => b.get(x)).find(Boolean).a).slice(0, 7); if (m !== lastM) { lastM = m; mk.push([j, m]); } });
      let lastX = -1e9; /* (update 1614) a label only where it clears the one before (dates bunch up, so months sit unevenly) */
      mk.forEach(([j, m]) => { const x0 = L + j * gw; out += `<line x1="${x0}" x2="${x0}" y1="${top}" y2="${H - bot}" class="cx-dm"/>`; if (x0 - lastX >= 48 && x0 + 38 <= W && (lastX = x0)) out += `<text x="${x0 + 2}" y="${H - 8}" class="cx-dax">${MONTHS[Number(m.slice(5, 7)) - 1] || ""} ${m.slice(2, 4)}</text>`; });
      G.keys.forEach((x, j) => { const x0 = L + j * gw + pad / 2; vals[j].forEach((y, i) => { if (y == null) return; const h = Math.max(1, Math.abs(y) * sc), o = G.by[i].get(x), when = o.a === o.b ? dLabel({ from: o.a, to: o.a }) : dLabel({ from: o.a, to: o.b });
        out += `<rect x="${(x0 + i * bw).toFixed(1)}" y="${(y >= 0 ? mid - h : mid).toFixed(1)}" width="${Math.max(0.8, bw - (bw > 3 ? 1 : 0)).toFixed(1)}" height="${h.toFixed(1)}" style="fill:${E[i].col}"><title>${esc(`${E[i].tag} · ${when}${o.ev.size ? ` · ${[...o.ev].join(", ")}` : ""}${o.n > 1 ? ` · ${o.n} rounds` : ""}: ${fmtV(y)}`)}</title></rect>`; }); });
      return { svg: `<svg class="cx-dsvg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Strokes gained ${unitWord()} by ${G.unit === "day" ? "date" : G.unit}">${out}</svg>`, unit: G.unit };
    };
    const box = el("div", { class: "cx-dbox" }), h2 = el("h2", { class: "cx-h" }, `Strokes gained ${unitWord()} on each date`), note = el("p", { class: "cx-note" });
    let lastW = 0;
    const paint = () => { const W = Math.floor(box.clientWidth); if (!W || W === lastW) return; lastW = W; const r = svgFor(W); box.innerHTML = r.svg;
      const per = r.unit === "day" ? "date" : r.unit; h2.textContent = `Strokes gained ${unitWord()} ${r.unit === "day" ? "on each date" : `each ${per}`}`;
      note.textContent = `A bar for each ${per} in the comparison${r.unit === "day" ? "" : ` (too many dates for a bar each at this width; ${r.unit === "week" ? "a week" : "a month"} is its rounds together)`}, ${E.map((e) => e.tag).join(", ")} side by side in their colours: above the line strokes gained, below lost. Hover or tap a bar for its dates and tournaments.`; };
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => { if (box.isConnected) paint(); }).observe(box);
    requestAnimationFrame(paint);
    return el("section", { class: "cx-panel cx-dates" }, [el("div", { class: "cx-ptop" }, [el("div", {}, [el("p", { class: "cx-eb" }, "Date by date"), h2])]), box, note]);
  }
  function monthsN(E) {
    if (!E.every((e) => e.s.who?.kind === "prod")) return null;
    const M = E.map((e) => { const m = new Map(); for (const rd of e.X.rs) { const k = dk(rd.date).slice(0, 7); if (k.length < 7) continue; const o = m.get(k) || m.set(k, { sg: 0, w: 0 }).get(k); for (const x of rd.shots) { o.sg += x.sg || 0; o.w += x.w || 0; } } return m; });
    const keys = [...new Set(M.flatMap((m) => [...m.keys()]))].sort();
    if (keys.length < 2) return null;
    const MINS = 30, L = M.map((m) => keys.map((k, i) => { const o = m.get(k); return o && o.w >= MINS ? { i, y: o.sg / o.w } : null; }).filter(Boolean));
    if (L.filter((l) => l.length >= 2).length < 2) return null;
    const W = 1000, H = 300, X0 = 54, X1 = W - 70, Y0 = 18, Y1 = H - 40, ys = L.flat().map((p) => p.y);
    const yr = niceTicks(Math.min(0, ...ys), Math.max(0, ...ys));
    const X = (i) => X0 + (keys.length > 1 ? (i / (keys.length - 1)) * (X1 - X0) : 0), Y = (y) => Y1 - ((y - yr.lo) / (yr.hi - yr.lo || 1)) * (Y1 - Y0);
    const yl = (v) => (Math.abs(v) < 1e-9 ? "0" : `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(yr.st < 0.01 ? 3 : 2)}`);
    const step = Math.max(1, Math.ceil(keys.length / 6));
    const svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Strokes gained per shot, month by month">
<g class="cx-rg">${yr.ticks.map((v) => `<line x1="${X0}" x2="${X1}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"${Math.abs(v) < 1e-9 ? ' class="z"' : ""}/>`).join("")}</g>
<g class="cx-rt" text-anchor="end">${yr.ticks.map((v) => `<text x="${X0 - 8}" y="${(Y(v) + 4).toFixed(1)}">${yl(v)}</text>`).join("")}</g>
<g class="cx-rt" text-anchor="middle">${keys.map((k, i) => (i % step ? "" : `<text x="${X(i).toFixed(1)}" y="${H - 14}">${esc(MON(`${k}-15`))}</text>`)).join("")}</g>
${L.map((l, j) => `<g style="--c:${E[j].col}"><polyline class="cx-rn" style="stroke:${E[j].col}" points="${l.map((p) => `${X(p.i).toFixed(1)},${Y(p.y).toFixed(1)}`).join(" ")}"/>${l.map((p) => `<circle cx="${X(p.i).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="4" style="fill:${E[j].col}"><title>${esc(`${E[j].tag} · ${MON(`${keys[p.i]}-15`)}: ${sg3(p.y)} per shot`)}</title></circle>`).join("")}</g>`).reverse().join("")}
</svg>`;
    const box = el("div", { class: "cx-race-svg" }); box.innerHTML = svg;
    return el("section", { class: "cx-panel cx-race" }, [
      el("div", { class: "cx-ptop" }, [el("div", {}, [el("p", { class: "cx-eb" }, "Month by month"), el("h2", { class: "cx-h" }, "Strokes gained per shot, each month")]), el("p", { class: "cx-muted" }, `Months with ${MINS}+ shots`)]),
      el("div", { class: "cx-keyrow" }, E.map((e) => el("span", { class: "cx-key", style: `--c:${e.col}` }, `${e.tag} · ${e.name}`))),
      box, el("p", { class: "cx-note" }, "Every player’s shots with each product, month by month: a line that holds up month after month is more to trust than one good month."),
    ]);
  }
  function usersN(E) {
    if (!E.every((e) => e.s.who?.kind === "prod")) return null;
    const MINP = 40;
    const rows = E.map((e) => { const by = new Map(); for (const rd of e.X.rs) { const o = by.get(rd.pk) || by.set(rd.pk, { sg: 0, w: 0 }).get(rd.pk); for (const x of rd.shots) { o.sg += x.sg || 0; o.w += x.w || 0; } }
      const ps = [...by].filter(([, o]) => o.w >= MINP).map(([k, o]) => ({ k, v: o.sg / o.w, w: o.w })).sort((a, b) => b.v - a.v);
      const pos = ps.filter((p) => p.v > 0).length;
      return { e, n: by.size, ps, pos }; });
    if (!rows.some((r) => r.n)) return null;
    const nm = (k) => fullName(FIELD?.names.get(k) || k);
    return el("section", { class: "cx-panel cx-users" }, [
      el("div", { class: "cx-ptop" }, [el("div", {}, [el("p", { class: "cx-eb" }, "Who uses them"), el("h2", { class: "cx-h" }, "Players, and who it works for")]), el("p", { class: "cx-muted" }, `Players with ${MINP}+ shots`)]),
      el("div", { class: "cx-ulist" }, rows.map((r) => el("div", { class: "cx-urow", style: `--c:${r.e.col}` }, [
        el("p", { class: "cx-un" }, [el("span", { class: "cx-btag" }, r.e.tag), " ", r.e.name]),
        el("p", { class: "cx-us" }, [el("b", {}, n0(r.n)), ` player${r.n === 1 ? "" : "s"}`, r.ps.length ? [" · ", el("b", {}, `${Math.round((100 * r.pos) / r.ps.length)}%`), " of them gain strokes with it"] : null]),
        r.ps.length ? el("p", { class: "cx-ub" }, ["Best with it: ", ...r.ps.slice(0, 3).flatMap((p, i) => [i ? ", " : "", el("span", {}, `${nm(p.k)} ${sg3(p.v)}`)])]) : null,
      ]))),
      el("p", { class: "cx-note" }, "Best with it: strokes gained per shot with that product, among players who hit it enough to count."),
    ]);
  }
  function royaleView() {
    const list = slotsAll();
    const E = list.map((s, i) => { const X = side(s); return { s, i, tag: TAGS[i], col: `var(--cx-c${i})`, X, name: royName(s), v: val(X.all, X.n) }; });
    const head = el("div", { class: "cx-head" }, [
      el("div", { class: "cx-head-t" }, [el("p", { class: "cx-eb" }, `Battle royale · ${{ pvp: "player vs player", self: "player vs self", prod: "product vs product" }[S.mode]}${oneWho() && S.A.who ? ` · ${whoName(S.A.who)}` : ""}`),
        el("p", { class: "cx-names" }, E.map((e, i) => [i ? el("span", { class: "cx-vs2" }, " · ") : null, el("span", { style: `color:${e.col}` }, e.name)]))]),
      el("div", { class: "cx-hbtns" }, [pdfBtn(() => reportData(R.map((e) => ({ ...e, hex: PDF_COL[e.i] })), verdict, blocks)), el("button", { type: "button", class: "cx-edit", onclick: () => { S.view = "input"; draw(); scrollTo({ top: 0 }); } }, "Edit")]),
    ]);
    const chipsBox = el("section", { class: "cx-panel cx-chipbar roy" }, E.map((e) => chipBar(e.s, e.tag, e.col)));
    const bad = E.filter((e) => !e.X.n || !e.X.all.w);
    if (bad.length) return el("div", { class: "cx-out" }, [head, chipsBox, el("section", { class: "cx-panel" }, el("p", {}, `${bad.map((e) => e.tag).join(", ")} ${bad.length > 1 ? "have" : "has"} no rounds with those filters. Take a filter off above, or tap Edit.`))]);
    const R = [...E].sort((a, b) => (b.v ?? -1e9) - (a.v ?? -1e9)), top = R[0], second = R[1];
    let blocks = [];
    if (S.stats) {
      const inc = narrowed() ? { cats: new Set(onParts()), dists: new Set(onParts().flatMap((c) => (S.parts[c].d.size ? [`${c}|*`, ...[...S.parts[c].d].map((d) => `${c}|${d}`)] : []))) } : null;
      try { blocks = statBlocks(E.map((e) => (e.obs = statRoundsOf(e.s, e.X.rs))), inc); } catch (er) { console.warn(er); }
    } else for (const e of E) e.obs = statRoundsOf(e.s, e.X.rs);
    const statBy = new Map(blocks.map((b) => [b.cat, b]));
    const totLabel = onParts().length === 4 && !narrowed() && S.mode !== "prod" ? "SG: Total" : "SG: shots compared";
    const conf = (e) => (e === top ? null : confidence(top.X.per, e.X.per).word);
    const cw = { clear: "clear", likely: "likely real", possible: "might be real", "too close to call": "too close", "too few rounds": "too few rounds" };
    const g12 = top.v - second.v;
    const verdict = `${top.name} wins: ${fmtV(top.v)} strokes gained ${unitWord()}, ${S.per === "shot" ? g12.toFixed(3) : g12.toFixed(2)} ahead of ${second.name}. ${{ clear: "That lead is clear.", likely: "That lead is likely real.", possible: "That lead might be real.", "too close to call": "Too close to call over second.", "too few rounds": "Too few rounds to be sure." }[conf(second)] || ""}`;
    const mx = Math.max(1e-6, ...E.map((e) => Math.abs(e.v || 0))) * 1.12;
    const board = el("section", { class: "cx-panel cx-board" }, [
      el("div", { class: "cx-ptop" }, [el("div", {}, [el("p", { class: "cx-eb" }, "Leaderboard"), el("h2", { class: "cx-h" }, `${totLabel} ${unitWord()}`)]), perToggle()]),
      el("p", { class: "cx-bverd" }, verdict),
      el("div", { class: "cx-blist" }, R.map((e, r) => el("div", { class: `cx-brow${r === 0 ? " lead" : ""}`, style: `--c:${e.col}` }, [
        el("span", { class: "cx-brk" }, String(r + 1)),
        el("span", { class: "cx-bnm" }, [el("span", { class: "cx-btag" }, e.tag), el("span", { class: "cx-bn" }, e.name), el("span", { class: "cx-bs" }, `${n0(e.X.n)} rounds · ${n0(e.X.all.w)} ${S.mode === "prod" ? "shots" : "shots"}`)]),
        el("span", { class: "cx-trk", "aria-hidden": "true" }, [el("span", { class: "cx-z" }), e.v == null ? null : el("span", { class: `cx-zb one${e.v < 0 ? " neg" : ""}`, style: `left:${e.v >= 0 ? 50 : 50 - Math.min(50, (Math.abs(e.v) / mx) * 50)}%;width:${Math.min(50, (Math.abs(e.v) / mx) * 50)}%;background:${e.col}` })]),
        el("span", { class: `cx-bv${e.v != null && e.v < 0 ? " neg" : ""}` }, fmtV(e.v)),
        el("span", { class: "cx-bg" }, r === 0 ? "Leader" : [`${S.per === "shot" ? (top.v - e.v).toFixed(3) : (top.v - e.v).toFixed(2)} back`, el("span", { class: "cx-bc" }, cw[conf(e)] || "")]),
      ]))),
    ]);
    /* by part (or, with one part, by its distances): each column coloured by rank */
    const parts = onParts().filter((c) => E.some((e) => e.X.parts[c].w));
    let cols;
    if (parts.length === 1) { const c = parts[0]; const ds = [...new Set(E.flatMap((e) => [...e.X.parts[c].d.keys()]))].sort((x, y) => lead(x) - lead(y) || x.localeCompare(y));
      cols = ds.map((d) => ({ label: d, vals: E.map((e) => { const o = e.X.parts[c].d.get(d); return o && o.w >= MIN_W ? val(o, e.X.n) : null; }) })).filter((c0) => c0.vals.filter((v) => v != null).length >= 2); }
    else cols = parts.map((c) => ({ label: PART[c], vals: E.map((e) => val(e.X.parts[c], e.X.n)) }));
    const grid = (title, kick, colsIn, rowsOrder0, fmt = fmtV, higher = () => true) => {
      const rowsOrder = [...rowsOrder0].sort((a, b) => a.i - b.i); /* (update 1254) the columns A, B, C … as the key at the top */
      const ranks = colsIn.map((c0, k) => rankCells(c0.vals, higher(k)));
      return el("section", { class: "cx-panel cx-grid" }, [
        el("div", { class: "cx-ptop" }, [el("div", {}, [el("p", { class: "cx-eb" }, kick), el("h2", { class: "cx-h" }, title)])]),
        /* (update 1254) turned round: a column for each side (its letter, the key pinned at the top says who), a row for each
           distance, part or stat; each row coloured by rank */
        el("div", { class: "cx-gscroll" }, el("table", { class: "cx-gt cx-gt-t" }, [
          el("thead", {}, el("tr", {}, [el("th", {}, ""), ...rowsOrder.map((e) => el("th", { style: `--c:${e.col}`, title: e.name }, el("span", { class: "cx-btag" }, e.tag)))])),
          el("tbody", {}, colsIn.map((c0, k) => el("tr", {}, [el("th", {}, c0.label),
            ...rowsOrder.map((e) => { const v = c0.vals[e.i], rk = ranks[k][e.i]; return el("td", { class: rk && rk.r === 0 ? "best" : "", style: rk ? `--rc:${rk.col}` : "" }, v == null ? "—" : fmt(v, k)); })]))),
        ])),
      ]);
    };
    const partGrid = cols.length >= 2 ? grid(parts.length === 1 ? `${PART[parts[0]]} by distance` : "Part by part", "Where it’s won", cols, R) : null;
    /* by distance for each part (pick a part) */
    /* (update 1614) one panel, part by part: Strokes gained by distance, or The numbers (that part's own stats), picked with a
       second row of buttons under the parts; a part shows when it has either */
    const distCols = (c) => { const ds = [...new Set(E.flatMap((e) => [...e.X.parts[c].d.keys()]))].sort((x, y) => lead(x) - lead(y) || x.localeCompare(y));
      const dc = ds.map((d) => ({ label: d, vals: E.map((e) => { const o = e.X.parts[c].d.get(d); return o && o.w >= MIN_W ? val(o, e.X.n) : null; }) })).filter((c0) => c0.vals.filter((v) => v != null).length >= 2);
      return parts.length > 1 && dc.length >= 2 ? dc : null; };
    const statRows = (c) => { const b = statBy.get(c); const rows = S.stats && b ? b.rows.filter((r) => !r.dist && r.def.higher != null && r.values.filter((v) => v != null).length >= 2) : []; return rows.length ? rows : null; };
    const dParts = parts.filter((c) => distCols(c) || statRows(c));
    if (!dParts.includes(S.royPart)) S.royPart = dParts[0] || null;
    let distGrid = null;
    if (S.royPart) { const c = S.royPart, dc = distCols(c), rows = statRows(c);
      if (!S.royView || (S.royView === "sg" && !dc) || (S.royView === "stats" && !rows)) S.royView = dc ? "sg" : "stats";
      distGrid = S.royView === "sg" ? grid(`${PART[c]} by distance`, "Part by part", dc, R)
        : grid(`${PART[c]} stats`, "Part by part", rows.map((r) => ({ label: r.label, vals: r.values })), R, (v, k) => fmtStat(rows[k].def, v), (k) => rows[k].def.higher !== false);
      const seg = (opts, cur, set, lab, cls) => el("div", { class: `cx-seg ${cls}`, role: "group", "aria-label": lab }, opts.map(([v, l, off]) => el("button", { type: "button", class: `cx-seg-b${v === cur ? " on" : ""}`, "aria-pressed": String(v === cur), disabled: !!off, title: off || null, onclick: () => { set(v); draw(); } }, l)));
      distGrid.querySelector(".cx-ptop").append(
        dParts.length > 1 ? seg(dParts.map((c0) => [c0, PART[c0]]), c, (v) => { S.royPart = v; }, "Part of the game", "cx-dpick") : null,
        seg([["sg", "Strokes gained by distance", dc ? null : "Not enough shots at two or more distances"], ["stats", "The numbers", rows ? null : S.stats ? "No stats for this part" : "Turn on Traditional stats above"]], S.royView, (v) => { S.royView = v; }, "What to show", "cx-dpick cx-dview")); }
    /* the card */
    const sc = statBy.get("ROUND"), srows = S.stats && sc && !narrowed() ? sc.rows.filter((r) => !r.dist && r.values.filter((v) => v != null).length >= 2) : [];
    const card = srows.length ? grid("The card", "Scoring", srows.map((r) => ({ label: r.label, vals: r.values, def: r.def })), R, (v, k) => fmtStat(srows[k].def, v), (k) => srows[k].def.higher !== false) : null;
    if (card) for (const [k, r] of srows.entries()) if (r.def.higher == null) card.querySelectorAll("tbody tr")[k]?.querySelectorAll("td").forEach((td) => { td.style.removeProperty("--rc"); td.classList.remove("best"); });
    return el("div", { class: "cx-out" }, [
      head, legend(E), chipsBox, board,
      datesN(E), /* (update 1611) */
      raceN(E) || monthsN(E),
      el("div", { class: "cx-duo" }, [partGrid, radarPanel(E)]),
      usersN(E),
      distGrid, card,
      el("p", { class: "cx-note" }, `Strokes gained ${unitWord()}${S.per === "shot" ? " (strokes gained ÷ shots)" : " (strokes gained ÷ rounds)"}. Each row is coloured by rank: green the best, red the worst. Distances need ${MIN_W}+ shots. "Back" is the gap to the leader, with how sure that gap is.`),
    ]);
  }

  /* ---------------- Ask Cal ---------------- */
  async function aiRead(text) {
    const url = window.PORTAL_CONFIG?.insightsUrl;
    if (!url) return null;
    try {
      const token = await getState().user?.getIdToken?.();
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ ask: { text, today: new Date().toISOString().slice(0, 10) } }) });
      if (!res.ok) return null;
      const out = await res.json();
      return out?.plan && typeof out.plan === "object" && Array.isArray(out.plan.groups) ? out.plan : null;
    } catch { return null; }
  }
  // the AI's plan, checked: only the shapes the page knows
  function cleanPlan(p) {
    const int = (v, hi = 999) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 1 && n <= hi ? n : null; };
    const str = (v, n = 80) => (typeof v === "string" ? v.trim().slice(0, n) : "");
    const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : null);
    const list = (v) => (Array.isArray(v) ? v : []);
    const groups = list(p.groups).slice(0, 2).map((g0) => {
      const r = g0?.rounds && typeof g0.rounds === "object" ? g0.rounds : {};
      const ch = [];
      for (const y of [...new Set(list(r.years).map(String).filter((y) => /^20\d\d$/.test(y)))].sort().reverse()) ch.push({ t: "year", v: y, label: y });
      if (day(r.from) || day(r.to)) ch.push({ t: "dates", v: { from: day(r.from), to: day(r.to) }, label: `${day(r.from) || "start"} to ${day(r.to) || "now"}` });
      if (int(r.last)) ch.push({ t: "last", v: int(r.last), label: `Last ${int(r.last)} rds` });
      else if (int(r.before_last)) ch.push({ t: "prev", v: int(r.before_last), label: `${int(r.before_last)} rds before` });
      else if (int(r.last_events)) ch.push({ t: "lastEv", v: int(r.last_events), label: `Last ${int(r.last_events)} events` });
      else if (int(r.before_last_events)) ch.push({ t: "prevEv", v: int(r.before_last_events), label: `${int(r.before_last_events)} events before` });
      else if (int(r.best)) ch.push({ t: "best", v: { n: int(r.best) }, label: `Best ${int(r.best)} rds` });
      else if (int(r.worst)) ch.push({ t: "worst", v: { n: int(r.worst) }, label: `Worst ${int(r.worst)} rds` });
      else if (int(r.best_pct, 99)) ch.push({ t: "best", v: { pct: int(r.best_pct, 99) }, label: `Best ${int(r.best_pct, 99)}%` });
      else if (int(r.worst_pct, 99)) ch.push({ t: "worst", v: { pct: int(r.worst_pct, 99) }, label: `Worst ${int(r.worst_pct, 99)}%` });
      else if (int(r.best_stretch)) ch.push({ t: "stretch", v: { n: int(r.best_stretch) }, label: `Best ${int(r.best_stretch)} in a row` });
      else if (int(r.worst_stretch)) ch.push({ t: "stretch", v: { n: int(r.worst_stretch), worst: true }, label: `Worst ${int(r.worst_stretch)} in a row` });
      if (Number.isInteger(Number(r.except_group))) ch.push({ t: "rest", v: 1, label: "Everything else" });
      return { label: str(g0?.label, 40), chips: ch, gear: str(g0?.gear) };
    });
    return {
      players: list(p.players).map((x) => str(x)).filter(Boolean).slice(0, 2),
      parts: list(p.parts).filter((c) => PART[c]),
      excl: list(p.exclude?.events).map((x) => str(x)).filter(Boolean),
      exclRounds: list(p.exclude?.rounds).map((n) => int(n, 4)).filter(Boolean).map(String),
      groups, unsupported: str(p.unsupported, 300) || null, outlook: p.outlook === true,
    };
  }
  // a plain reading when the AI isn't there: names, seasons, recent rounds and the part of the game
  function localPlan(text) {
    const ask = readAsk(text, { players, maxYear: new Date().getFullYear() });
    const ys = [...new Set((ask.years || []).map(String))].sort().reverse();
    const groups = ys.length >= 2 ? ys.slice(0, 2).map((y) => ({ chips: [{ t: "year", v: y, label: y }] }))
      : ys.length === 1 ? [{ chips: [{ t: "year", v: ys[0], label: ys[0] }] }]
        : ask.last ? [{ chips: [{ t: "last", v: ask.last, label: `Last ${ask.last} rds` }] }, { chips: [{ t: "prev", v: ask.last, label: `${ask.last} rds before` }] }] : [];
    return { found: ask.players || [], parts: (ask.cats || []).filter((c) => PART[c]), excl: ask.excl || [], exclRounds: ask.exclRounds || [], groups, unsupported: null };
  }
  async function askCal(text, preset = null) {
    text = String(text || "").trim();
    if (!text && !preset) return;
    S.calText = text; S.calErr = ""; S.calSaid = ""; S.calNotes = []; S.calBusy = "Cal is reading that…"; draw();
    const ai = preset || await aiRead(text);
    let plan, found = [], missing = [];
    if (ai) {
      plan = cleanPlan(ai);
      for (const nm of plan.players) { const hit = readAsk(nm, { players, maxYear: new Date().getFullYear() }).players?.[0]; if (hit) { if (!found.some((p) => p.key === hit.key)) found.push(hit); } else missing.push(nm); }
    } else { plan = localPlan(text); found = plan.found; }
    { const t = text.toLowerCase(), at = (p) => { const i = t.indexOf(lastName(p.label).toLowerCase()); return i < 0 ? 1e9 : i; }; found = [...found].sort((a, b) => at(a) - at(b)); } /* in the order they were named */
    if (missing.length) S.calNotes.push(`Couldn’t find ${missing.join(", ")} in the players you can see.`);
    if (!found.length) { const cur = S.A.who || start; if (cur) found = [cur]; }
    if (!found.length) { S.calBusy = ""; S.calErr = "Which player? Name one."; draw(); return; }
    if (plan.outlook && window.__taScout) { S.calBusy = ""; draw(); goOutlook(found.map((p) => p.key)); return; }
    const pa = found[0], pb = found[1] || found[0];
    S.calBusy = "Loading rounds…"; draw();
    await Promise.all([loadKey(pa.key), loadKey(pb.key)]);
    S.A = slot({ key: pa.key, label: labelOf(pa.key) }); S.B = slot({ key: pb.key, label: labelOf(pb.key) }); S.more = []; S.mode = pa.key !== pb.key ? "pvp" : "self"; /* (update 1248) */
    const g = plan.groups;
    const ga = g[0]?.chips || [], gb = g[1]?.chips || (found[1] ? ga : []);
    const cal = (c) => ({ ...c, cal: true });
    for (const c of ga) addChip(S.A, cal(c));
    for (const c of gb) addChip(S.B, cal(c));
    if (!found[1] && !g[1] && ga.length && !ga.some((c) => c.t === "rest")) addChip(S.B, cal({ t: "rest", v: 1, label: "Excluding A" }));
    // clubs and balls Cal named: matched to the products in the rounds
    for (const [i, s] of [[0, S.A], [1, S.B]]) {
      const want = String(g[i]?.gear || "").toLowerCase(); if (!want) continue;
      const items = products(sgRounds(raw(s))).flatMap((x) => x.items);
      const words = want.split(/\s+/).filter((w) => w.length > 1);
      const hits = items.filter((o) => words.every((w) => `${o.long} ${o.value}`.toLowerCase().includes(w)));
      if (hits.length) for (const o of hits.slice(0, 3)) addChip(s, cal({ t: "gear", v: o.value, label: o.long || o.label }));
      else S.calNotes.push(`No shots with “${g[i].gear}” for ${i ? "B" : "A"}.`);
    }
    // what to leave out
    for (const s of [S.A, S.B]) {
      const evs = new Map(); for (const rd of sgRounds(raw(s))) if (rd.event) evs.set(evKey(rd), { k: evKey(rd), event: rd.event, year: yearOf(rd) });
      try { for (const [k, l] of matchEvents(plan.excl || [], [...evs.values()])) addChip(s, cal({ t: "xevent", v: k, label: `Not ${l}` })); } catch { /* none */ }
      for (const n of plan.exclRounds || []) addChip(s, cal({ t: "xround", v: n, label: `Not R${n}` }));
      withTour(s);
    }
    for (const [c] of PARTS) { const p = S.parts[c]; p.d.clear(); p.l.clear(); p.on = !plan.parts.length || plan.parts.includes(c); }
    S.calBusy = "";
    if (!g.length && !found[1]) { S.calNotes.push(plan.unsupported ? `I can’t do all of that yet: ${plan.unsupported}` : "I couldn’t tell what to compare, so A and B are the same. Add filters below."); }
    else if (plan.unsupported) S.calNotes.push(`Not done: ${plan.unsupported}`);
    S.calSaid = `I read that as ${sideName(S.A)} vs ${sideName(S.B)}, ${scopeText()}. Check the filters, then run it.`;
    draw();
  }

  /* (update 1254) the key pinned at the top of the results sits just under whatever bar stays at the top of the screen (the
     site's top bar on a phone, the rail on a computer): found by looking at what's at the top of the screen */
  function setTop() { let b = 0; const seen = new Set();
    for (const y of [2, 20, 40, 64]) for (const x0 of document.elementsFromPoint(innerWidth / 2, y)) { let n = x0;
      while (n && n !== document.body && n !== document.documentElement) { if (seen.has(n)) break; seen.add(n); const p = getComputedStyle(n).position;
        if ((p === "fixed" || p === "sticky") && !root.contains(n) && !n.classList?.contains("cx-lgfix")) { const r = n.getBoundingClientRect(); if (r.top < 80 && r.height < 200) b = Math.max(b, r.bottom); break; }
        n = n.parentElement; } }
    /* (update 1338) the site's top bar itself (sticky under the phone's status bar): where it sits once it's stuck */
    const rail = document.querySelector(".rail"); if (rail && !root.contains(rail)) { const cs = getComputedStyle(rail);
      if (cs.position === "fixed" || cs.position === "sticky") { const r = rail.getBoundingClientRect(), stuck = cs.position === "sticky" ? Math.max(r.top, parseFloat(cs.top) || 0) : r.top; if (r.height < 200) b = Math.max(b, stuck + r.height); } }
    const v = `${Math.max(0, Math.round(b))}px`; if (root.style.getPropertyValue("--cx-top") !== v) root.style.setProperty("--cx-top", v); }
  addEventListener("resize", () => { if (root.isConnected) setTop(); });
  /* (update 1338) and again on scrolling (the bar can settle after the page draws) */
  let topRaf = 0; addEventListener("scroll", () => { if (!root.isConnected || topRaf) return; topRaf = requestAnimationFrame(() => { topRaf = 0; setTop(); }); }, { passive: true });
  /* (update 1254) the key: each side's letter and name, one line, pinned at the top so A and B are always in sight */
  function legend(E) {
    const box = el("div", { class: "cx-legend", role: "button", tabindex: "0", "aria-label": "Who is who: tap for the full names" }, E.map((e) => el("span", { class: "cx-lg", style: `--c:${e.col}`, title: e.name }, [el("b", {}, e.tag), el("span", {}, e.name)])));
    const open = () => pop("Who is who", el("div", { class: "td cx" }, el("div", { class: "cx-out cx-lgpop" }, E.map((e) => el("p", { class: "cx-lg", style: `--c:${e.col}` }, [el("b", {}, e.tag), el("span", {}, e.name)])))), "Key");
    box.addEventListener("click", open); box.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); open(); } });
    /* (update 1338) a copy fixed to the top of the screen, shown only when the key itself has scrolled away (where the page
       around it stops it staying pinned): so A, B... are always in sight while the results are on screen */
    const copy = box.cloneNode(true); copy.removeAttribute("tabindex"); copy.setAttribute("aria-hidden", "true"); copy.addEventListener("click", open);
    const fl = el("div", { class: "td cx cx-lgfix", hidden: true }, copy); document.body.appendChild(fl);
    const place = () => { if (!box.isConnected) { fl.remove(); removeEventListener("scroll", onS); removeEventListener("resize", onS); return; }
      const top = parseFloat(root.style.getPropertyValue("--cx-top")) || 0, r = box.getBoundingClientRect(), out = box.closest(".cx-out")?.getBoundingClientRect();
      const show = r.top < top - 2 && !!out && out.bottom > top + r.height + 40;
      fl.hidden = !show; if (show) { fl.style.top = `${top}px`; fl.style.left = `${Math.round(r.left)}px`; fl.style.width = `${Math.round(r.width)}px`; } };
    let raf = 0; const onS = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; place(); }); };
    addEventListener("scroll", onS, { passive: true }); addEventListener("resize", onS); requestAnimationFrame(place);
    return box;
  }
  /* ---------------- drawing ---------------- */
  function draw() {
    memo.clear();
    if (!players.length && !start) { mount(root, el("div", { class: "cx-card" }, [el("p", { class: "cx-kick" }, "Compare"), el("p", {}, "There are no players you can compare yet.")])); return; }
    setTop(); requestAnimationFrame(setTop);
    const out = S.view === "out" && slotsAll().every((x) => x.who) && !loading();
    root.classList.toggle("wide", true); /* (update 1276) the input screen uses the width too: two columns */ /* (update 1242: the results use the width on a computer) */
    mount(root, out ? royaleView() : inputView());
  }

  /* ---------------- starting points ---------------- */
  async function startDefault() {
    if (!start) { draw(); return; }
    draw(); await loadKey(start.key);
    const ys = seasons(start.key);
    if (!S.A.chips.length && !S.B.chips.length) {
      if (ys[0]) addChip(S.A, { t: "year", v: ys[0], label: ys[0] });
      if (ys[1]) addChip(S.B, { t: "year", v: ys[1], label: ys[1] });
      else addChip(S.B, { t: "prev", v: 10, label: "10 rds before" });
    }
    const t = q.get("tour");
    for (const s of [S.A, S.B]) { if (t && t !== TP.ALL_TOURS) addChip(s, { t: "tour", v: t, label: TP.tourLabel(t) }); else withTour(s); }
    draw();
  }
  async function applyPick(p) {
    if (!start) { draw(); return; }
    await loadKey(start.key);
    const win = /^win:(\d+)$/.exec(p), ys = /^years:(.+)$/.exec(p), cond = /^cond:(\w+):(.*)$/.exec(p);
    if (win) { const n = Number(win[1]); addChip(S.A, { t: "last", v: n, label: `Last ${n} rds` }); addChip(S.B, { t: "prev", v: n, label: `${n} rds before` }); }
    else if (ys) { const v = ys[1].split(",").sort().reverse(); if (v[0]) addChip(S.A, { t: "year", v: v[0], label: v[0] }); if (v[1]) addChip(S.B, { t: "year", v: v[1], label: v[1] }); }
    else if (cond) {
      const [, d, v] = cond;
      const c = d === "round" ? { t: "round", v, label: `R${v}` } : d === "course" ? { t: "course", v, label: v } : d === "month" ? { t: "month", v: Number(v), label: MONTHS[Number(v)] || v } : d === "year" ? { t: "year", v, label: v } : d === "tour" ? { t: "tour", v, label: TP.tourLabel(v) } : null;
      if (c) addChip(S.A, c);
      else if (d === "event") { for (const rd of sgRounds(raw(S.A))) if (rd.event === v) addChip(S.A, { t: "event", v: evKey(rd), label: `${rd.event} ${yearOf(rd)}` }); }
      addChip(S.B, { t: "rest", v: 1, label: "Excluding A" });
    }
    for (const s of [S.A, S.B]) withTour(s);
    S.view = "out"; draw();
  }
  async function applyProducts(pp) {
    const want = pp.player && players.find(([k]) => k === pp.player);
    const who = want ? { key: want[0], label: want[1] } : start;
    if (!who) { draw(); return; }
    S.A = slot(who); S.B = slot(who); S.mode = "prod"; S.prodBy = "player"; S.more = []; /* (update 1248) */
    await loadKey(who.key);
    const when = pp.from || pp.to ? { t: "dates", v: { from: pp.from ? String(pp.from).slice(0, 10) : null, to: pp.to ? String(pp.to).slice(0, 10) : null }, label: `${pp.from ? String(pp.from).slice(0, 10) : "start"} to ${pp.to ? String(pp.to).slice(0, 10) : "now"}` } : null;
    (pp.items || []).slice(0, 2).forEach((x, i) => { const s = i ? S.B : S.A; addChip(s, { t: "gear", v: x.value, label: x.name || x.value }); if (when) addChip(s, when); });
    const cats = (pp.cats || []).filter((c) => PART[c]);
    if (cats.length) for (const [c] of PARTS) S.parts[c].on = cats.includes(c);
    S.view = (pp.items || []).length >= 2 ? "out" : "input"; draw();
  }

  const askParam = q.get("ask");
  let preset = null;
  if (askParam && q.get("plan")) { try { preset = JSON.parse(sessionStorage.getItem("callie.plan") || "null"); sessionStorage.removeItem("callie.plan"); } catch { preset = null; } }
  let prodPreset = null;
  if (q.get("prods")) { try { prodPreset = JSON.parse(sessionStorage.getItem("ta.cmpProducts") || "null"); sessionStorage.removeItem("ta.cmpProducts"); } catch { prodPreset = null; } }
  if (askParam) { draw(); await askCal(askParam, preset && Array.isArray(preset.groups) ? preset : null); if (!S.calErr && S.A.who && S.B.who && roundsOf(S.A).length && roundsOf(S.B).length) { S.view = "out"; draw(); } }
  else if (prodPreset && Array.isArray(prodPreset.items)) applyProducts(prodPreset);
  else if (q.get("pick")) applyPick(q.get("pick"));
  else startDefault();
  return () => {};
}
