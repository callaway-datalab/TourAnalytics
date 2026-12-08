/*
 * Comparisons (update 1141): rebuilt from scratch. One screen:
 *   · Ask Cal (it fills every filter, marked ✦, all still editable), or set it yourself
 *   · A and B: who, and filters (tour, season, recent rounds or events, tournament, course, round, month, club or ball, dates)
 *   · What to compare: each part of the game on or off, its distances and lies, the traditional stats, and
 *     strokes gained per round or per shot
 * Then A against B part by part: SG, by distance, by lie and the part's stats, with a score per part.
 * Links still work: ?player=, ?tour=, ?pick=win:N / years:a,b / cond:dim:value, ?ask=… (&plan=1 from Callie), ?prods=1.
 */
import { el, mount } from "../ui.js";
import * as TP from "../tourPick.js";
import { getState } from "../auth.js";
import { effectiveTeam } from "../preview.js";
import { teamLabels, plainName } from "../names.js";
import { CATEGORIES, fmtStat, statDef, gearInfo } from "../sg.js";
import { sgRounds, stretchOf, statBlocks, products, confidence } from "../compareData.js";
import { readAsk, matchEvents } from "../compareAsk.js";

async function goOutlook(keys) {
  try { const OV = await import("./outlookView.js"); OV.wantOutlook(keys); } catch (e) { console.warn(e); }
  const a = document.querySelector('a[data-view="scout"]');
  if (a) a.click(); else location.hash = "#/dashboard?view=scout";
}

const PARTS = [["OTT", "Off the tee"], ["APP", "Approach"], ["ARG", "Around the green"], ["PUTT", "Putting"]];
const PART = Object.fromEntries(PARTS);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dk = (d) => String(d || "").slice(0, 10);
const yearOf = (rd) => String(rd.year || dk(rd.date).slice(0, 4));
const monthOf = (rd) => { const m = /^\d{4}-(\d{2})/.exec(dk(rd.date)); return m ? Number(m[1]) - 1 : null; };
const evKey = (rd) => `${rd.event}|${yearOf(rd)}`;
const rdId = (rd) => `${rd.pk || ""}|${dk(rd.date)}|${rd.event || ""}|${rd.roundNo || ""}`; /* (update 1144: whose, in a group) */
const sgN = (v, dp) => { if (v == null || !Number.isFinite(v)) return "—"; const t = Math.abs(v).toFixed(dp); return Number(t) === 0 ? t : `${v > 0 ? "+" : "−"}${t}`; }; /* (no "−0.00") */
const sg2 = (v) => sgN(v, 2);
const sg3 = (v) => sgN(v, 3);
const n0 = (v) => Math.round(v || 0).toLocaleString();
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
  const slot = (who) => ({ who, chips: [] });
  const S = {
    A: slot(start), B: slot(start), per: ls.get("ta:cmp2:per") === "shot" ? "shot" : "round",
    parts: Object.fromEntries(PARTS.map(([c]) => [c, { on: true, d: new Set(), l: new Set() }])), stats: true,
    view: "input", calText: "", calBusy: "", calErr: "", calSaid: "", calNotes: [],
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
    : { key: `grp:${ms.map((m) => m.key).sort().join("+")}`, label: ms.length <= 3 ? ms.map((m) => lastName(m.label)).join(" + ") : `${ms.slice(0, 2).map((m) => lastName(m.label)).join(", ")} + ${ms.length - 2} more`, members: ms });
  const whoName = (w) => (!w ? "?" : w.kind || w.members ? w.label : lastName(w.label));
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
  const loading = () => [S.A, S.B].some(busyOf);
  const overlap = () => { const a = new Set(membersOf(S.A.who).map((m) => m.key)); return membersOf(S.B.who).some((m) => a.has(m.key)); };
  const other = (s) => (s === S.A ? S.B : S.A);
  const sameWho = () => S.A.who && S.B.who && S.A.who.key === S.B.who.key && !S.A.who.kind;

  /* ---------------- which rounds a slot has ---------------- */
  // same kind of filter: any of them (OR); different kinds: all of them (AND)
  function baseOk(chips) {
    const by = new Map();
    for (const c of chips) if (!WINDOW_TYPES.has(c.t) && c.t !== "gear") (by.get(c.t) || by.set(c.t, []).get(c.t)).push(c.v);
    const is = (t, v, rd) => (t === "tour" ? (rd.tour || "") === v : t === "year" ? yearOf(rd) === String(v) : t === "event" || t === "xevent" ? evKey(rd) === v
      : t === "course" ? (rd.course || "") === v : t === "round" || t === "xround" ? String(rd.roundNo || "") === String(v) : t === "month" ? monthOf(rd) === Number(v)
        : t === "dates" ? (!v.from || dk(rd.date) >= v.from) && (!v.to || dk(rd.date) <= v.to) : t === "pl" ? rd.pk === v : true);
    return (rd) => {
      for (const [t, vs] of by) {
        const out = t === "xevent" || t === "xround";
        if (out ? vs.some((v) => is(t, v, rd)) : !vs.some((v) => is(t, v, rd))) return false;
      }
      return true;
    };
  }
  const gearOf = (chips) => { const g = chips.filter((c) => c.t === "gear").map((c) => c.v); return g.length ? new Set(g) : null; };
  const gearHit = (x, gs) => gs.has(x.gear) || (x.ball && gs.has(`Ball|${x.ball}`)) || (gs.brands ??= [...gs].filter((v) => v.startsWith("@b:")).map((v) => { const [tp, br] = v.slice(3).split("|"); return { t: "brand", type: tp || null, brand: br }; })).some((sp) => specHit(sp, x.gear) || (x.ball && specHit(sp, `Ball|${x.ball}`))); /* (update 1247: "@b:type|brand", a whole brand) */
  /** the SG rounds (oldest first) a slot's chips pick; skip: a chip left out (for counting the choices of one kind) */
  function roundsOf(s, skipKind = null, depth = 0) {
    const mk = `r|${s === S.A ? "A" : "B"}|${skipKind}|${depth}|${keyOf(s.who)}|${JSON.stringify(s.chips)}|${keyOf(other(s).who)}|${JSON.stringify(other(s).chips)}`;
    if (memo.has(mk)) return memo.get(mk);
    const out = roundsOf0(s, skipKind, depth); memo.set(mk, out); return out;
  }
  function roundsOf0(s, skipKind, depth) {
    const chips = s.chips.filter((c) => !skipKind || kindOf(c.t) !== skipKind);
    let rs = sgRounds(raw(s)).filter(baseOk(chips));
    if (s.who?.kind === "prod") { const hit = prodTest(s); rs = rs.map((rd) => ({ ...rd, shots: rd.shots.filter(hit) })).filter((rd) => rd.shots.length); }
    const gs = gearOf(chips);
    if (gs) rs = rs.map((rd) => ({ ...rd, shots: rd.shots.filter((x) => gearHit(x, gs)) })).filter((rd) => rd.shots.length);
    const ch = (t) => chips.find((c) => c.t === t);
    if (ch("rest") && depth < 1) { const o = other(s); if (o.who && s.who && overlap()) { const drop = new Set(roundsOf(o, null, depth + 1).map(rdId)); rs = rs.filter((rd) => !drop.has(rdId(rd))); } }
    const evOrder = () => [...new Set(rs.map(evKey))];
    if (ch("lastEv")) { const keep = new Set(evOrder().slice(-ch("lastEv").v)); rs = rs.filter((rd) => keep.has(evKey(rd))); }
    if (ch("prevEv")) { const n = ch("prevEv").v, o = evOrder(); const keep = new Set(o.slice(-2 * n, -n)); rs = rs.filter((rd) => keep.has(evKey(rd))); }
    if (ch("last")) rs = rs.slice(-ch("last").v);
    if (ch("prev")) { const n = ch("prev").v; rs = rs.slice(-2 * n, -n); }
    const tot = (rd) => rd.shots.reduce((t, x) => t + (x.sg || 0), 0);
    for (const t of ["best", "worst"]) {
      const c = ch(t); if (!c) continue;
      const n = c.v.pct ? Math.max(1, Math.round(rs.length * c.v.pct / 100)) : c.v.n;
      const keep = new Set([...rs].sort((a, b) => tot(b) - tot(a)).slice(t === "best" ? 0 : Math.max(0, rs.length - n), t === "best" ? n : rs.length).map(rdId));
      rs = rs.filter((rd) => keep.has(rdId(rd)));
    }
    if (ch("stretch")) rs = stretchOf(rs, ch("stretch").v);
    return rs;
  }
  /** the same rounds with their other stats (fairways, GIR, proximity …): every round (not only SG ones) */
  function statRoundsOf(s, sgSet) {
    const chips = s.chips;
    let all = [...raw(s)].sort((a, b) => dk(a.date).localeCompare(dk(b.date))).filter(baseOk(chips));
    if (chips.some((c) => WINDOW_TYPES.has(c.t))) { const ids = new Set(sgSet.map(rdId)), evs = new Set(sgSet.map(evKey)); all = all.filter((rd) => ids.has(rdId(rd)) || (rd.eventLevel && evs.has(evKey(rd)))); }
    const gs = gearOf(chips);
    if (gs) all = all.map((rd) => { const obs = (rd.obs || []).filter((o) => gearHit(o, gs)); return { ...rd, obs }; }).filter((rd) => rd.obs.length);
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
  const kindOf = (t) => (["last", "prev", "lastEv", "prevEv", "best", "worst", "stretch"].includes(t) ? "recent" : t === "xevent" ? "event" : t === "xround" ? "round" : t);
  function addChip(s, c) {
    const single = ["last", "prev", "lastEv", "prevEv", "best", "worst", "stretch", "rest"];
    if (kindOf(c.t) === "recent") s.chips = s.chips.filter((x) => kindOf(x.t) !== "recent");
    else if (single.includes(c.t)) s.chips = s.chips.filter((x) => x.t !== c.t);
    if (!s.chips.some((x) => x.t === c.t && JSON.stringify(x.v) === JSON.stringify(c.v))) s.chips = [...s.chips, c];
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
  async function pickWho(s, tag) {
    const o = other(s), oTag = tag === "A" ? "B" : "A";
    let mode = s.who?.kind || "people", close = () => {};
    const tabs = el("div", { class: "cx-wt", role: "group", "aria-label": `What ${tag} is` }), body = el("div", { class: "cx-fbody" });
    const setWho = async (w) => {
      close(); s.who = w; if (s === S.A && !w.kind && !w.members) ls.set("ta:cmp2:player", w.key);
      s.chips = s.chips.filter((c) => kindOk(w, kindOf(c.t)) && !["event", "course", "gear", "xevent", "pl"].includes(c.t));
      if (!overlap()) for (const x of [S.A, S.B]) x.chips = x.chips.filter((c) => c.t !== "rest"); /* (no players in common: nothing to exclude) */
      draw(); if (w.kind) await loadField(); else await Promise.all(membersOf(w).map((m) => loadKey(m.key))); withTour(s); draw();
    };
    const people = () => {
      const inp = el("input", { type: "search", class: "cx-find", placeholder: "Find a player", "aria-label": "Find a player", autocomplete: "off" });
      const list = el("div", { class: "cx-list" }), foot = el("div", { class: "cx-pfoot" });
      const picked = new Map(!s.who?.kind && membersOf(s.who).length > 1 ? membersOf(s.who).map((m) => [m.key, m]) : []);
      const drawFoot = () => mount(foot, picked.size
        ? [el("div", { class: "cx-picked" }, [el("span", { class: "cx-muted" }, "Group:"), ...[...picked.values()].map((m) => pickChip(lastName(m.label), () => { picked.delete(m.key); fill(); drawFoot(); }))]) /* (update 1246: × on each, to take one out) */,
          el("button", { type: "button", class: "cx-go", onclick: () => setWho(groupWho([...picked.values()])) }, picked.size === 1 ? `Use ${lastName([...picked.values()][0].label)}` : `Group these ${picked.size} players`)]
        : el("p", { class: "cx-muted" }, "Tap a name to pick one player, or tap + beside several to group them (their rounds pooled together)."));
      const fill = () => {
        const t = inp.value.trim().toLowerCase();
        const hits = players.filter(([, l]) => !t || String(l).toLowerCase().includes(t)).slice(0, 200);
        mount(list, hits.length ? hits.map(([k, l]) => el("div", { class: "cx-prow" }, [
          el("button", { type: "button", class: `cx-opt${!s.who?.kind && !s.who?.members && s.who?.key === k ? " on" : ""}`, onclick: () => setWho({ key: k, label: l }) }, l),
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
      const foot = el("div", { class: "cx-pfoot" }), list = el("div", { class: "cx-list" });
      let at = null; /* null: the types; { type }: its brands; { type, brand }: its models */
      let byBrand = false; /* (update 1247) the top level by brand: a whole brand, every club and ball of it */
      const use = () => { const sp = [...picked.values()]; if (!sp.length) return; const lab = sp.length <= 2 ? sp.map(specLabel).join(" + ") : `${specLabel(sp[0])} + ${sp.length - 1} more`;
        setWho({ kind: "prod", specs: sp, key: `prod:${sp.map(specKey).sort().join(",")}`, label: lab }); };
      const drawFoot = () => mount(foot, picked.size ? [el("div", { class: "cx-picked" }, [el("span", { class: "cx-muted" }, "Picked:"), ...[...picked.entries()].map(([k, sp]) => pickChip(specLabel(sp), () => { picked.delete(k); fill(); drawFoot(); }))]) /* (update 1246) */, el("button", { type: "button", class: "cx-go", onclick: use }, `Use ${picked.size === 1 ? "this" : `these ${picked.size}`}`)]
        : el("p", { class: "cx-muted" }, "Tap a type, then a brand, then models. Tap + to pick a whole type, a whole brand or a model; pick as many as you like (their shots pooled)."));
      const tick = (sp) => { const k = specKey(sp), on = picked.has(k); return el("button", { type: "button", class: `cx-tick${on ? " on" : ""}`, "aria-pressed": String(on), "aria-label": `${on ? "Take out" : "Pick"} ${specLabel(sp)}`, onclick: () => { if (on) picked.delete(k); else picked.set(k, sp); fill(); drawFoot(); } }, on ? "✓" : "+"); };
      const nTxt = (n) => `${n0(n)} shots`;
      const fill = () => {
        const rows = [];
        if (!at) {
          /* "All others of this type or brand (not in the other box)" */
          const ow = o.who;
          if (ow?.kind === "prod" && !ow.others) {
            const bases = new Map(); for (const sp of ow.specs) { const tp = sp.t === "model" ? gearInfo(sp.v).kind : sp.type, br = sp.t === "model" ? gearInfo(sp.v).brand : sp.brand; if (!tp) continue;
              bases.set(`${tp}|`, { type: tp, brand: null }); if (br && sp.t !== "type") bases.set(`${tp}|${br}`, { type: tp, brand: br }); }
            for (const x of bases.values()) { const lab = `All other ${x.brand ? `${x.brand} ` : ""}${plural(x.type).toLowerCase()} (not in ${oTag})`;
              rows.push(el("button", { type: "button", class: `cx-opt cx-oth${s.who?.others && s.who.others.type === x.type && (s.who.others.brand || null) === x.brand ? " on" : ""}`, onclick: () => setWho({ kind: "prod", others: x, specs: [], key: `oth:${x.type}|${x.brand || ""}`, label: lab }) }, [el("span", {}, lab), el("span", { class: "cx-n" }, "›")])); }
          }
          rows.push(el("div", { class: "cx-pby", role: "group", "aria-label": "List by" }, [["Type", false], ["Brand", true]].map(([l, v]) => el("button", { type: "button", class: `cx-pby-b${byBrand === v ? " on" : ""}`, "aria-pressed": String(byBrand === v), onclick: () => { byBrand = v; fill(); } }, `By ${l.toLowerCase()}`))));
          if (byBrand) {
            const brs = new Map(); for (const [, T] of cat) for (const [br, B] of T.brands) { if (br === "\u2014") continue; const e = brs.get(br) || brs.set(br, { n: 0, types: [] }).get(br); e.n += B.n; e.types.push(plural([...cat].find(([, x]) => x === T)[0]).toLowerCase()); }
            for (const [br, e] of [...brs].sort((x, y) => y[1].n - x[1].n)) { const sp = { t: "brand", type: null, brand: br }, k = specKey(sp);
              rows.push(el("div", { class: "cx-prow" }, [el("button", { type: "button", class: "cx-opt", onclick: () => { if (picked.has(k)) picked.delete(k); else picked.set(k, sp); fill(); drawFoot(); } }, [el("span", {}, [`All ${br}`, el("span", { class: "cx-psub" }, e.types.join(", "))]), el("span", { class: "cx-n" }, nTxt(e.n))]), tick(sp)])); }
          } else
          for (const [tp, T] of [...cat].sort((x, y) => y[1].n - x[1].n)) rows.push(el("div", { class: "cx-prow" }, [el("button", { type: "button", class: "cx-opt", onclick: () => { at = { type: tp }; fill(); } }, [el("span", {}, plural(tp)), el("span", { class: "cx-n" }, `${nTxt(T.n)} ›`)]), tick({ t: "type", type: tp })]));
        } else if (!at.brand) {
          rows.push(el("button", { type: "button", class: "cx-back", onclick: () => { at = null; fill(); } }, "‹ All types"));
          for (const [br, B] of [...cat.get(at.type).brands].sort((x, y) => y[1].n - x[1].n)) rows.push(el("div", { class: "cx-prow" }, [el("button", { type: "button", class: "cx-opt", onclick: () => { at = { type: at.type, brand: br }; fill(); } }, [el("span", {}, br), el("span", { class: "cx-n" }, `${nTxt(B.n)} ›`)]), tick({ t: "brand", type: at.type, brand: br })]));
        } else {
          rows.push(el("button", { type: "button", class: "cx-back", onclick: () => { at = { type: at.type }; fill(); } }, `‹ All ${plural(at.type).toLowerCase()}`));
          for (const [v, n] of [...cat.get(at.type).brands.get(at.brand).models].sort((x, y) => y[1] - x[1]).slice(0, 150)) rows.push(el("div", { class: "cx-prow" }, [el("button", { type: "button", class: "cx-opt", onclick: () => { const sp = { t: "model", v }, k = specKey(sp); if (picked.has(k)) picked.delete(k); else picked.set(k, sp); fill(); drawFoot(); } }, [el("span", {}, gModel(v) || prodTxt(v)), el("span", { class: "cx-n" }, nTxt(n))]), tick({ t: "model", v })]));
        }
        mount(list, rows.length ? rows : el("p", { class: "cx-muted" }, "No clubs or balls in the shot detail."));
      };
      fill(); drawFoot(); mount(body, [foot, list]);
    };
    const MODES = [["people", "Players"], ["top", "Top 1/5/10"], ["rest", "Everyone else"], ["prod", "Products"]];
    const show = () => { mount(tabs, MODES.map(([v, l]) => el("button", { type: "button", class: `cx-wt-b${v === mode ? " on" : ""}`, "aria-pressed": String(v === mode), onclick: () => { if (v !== mode) { mode = v; show(); } } }, l)));
      if (mode === "people") people(); else if (mode === "top") top(); else if (mode === "rest") rest(); else prods(); };
    show();
    close = await pop(`What is ${tag}?`, [tabs, body], "Players, the top players, everyone else or products");
  }
  async function addFilter(s, tag) {
    let close = () => {};
    const body = el("div", { class: "cx-fbody" });
    const rsFor = (kind) => roundsOf(s, kind);
    const count = (rs, fn) => { const m = new Map(); for (const rd of rs) { const k = fn(rd); if (k == null || k === "") continue; m.set(k, (m.get(k) || 0) + 1); } return m; };
    const opt = (label, n, chip) => el("button", { type: "button", class: "cx-opt", onclick: () => { close(); addChip(s, chip); draw(); } }, [el("span", {}, label), n != null ? el("span", { class: "cx-n" }, `${n} rds`) : null]);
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
        const m = new Map(); for (const rd of rs) if (rd.event) { const k = evKey(rd); const e = m.get(k) || m.set(k, { k, l: `${rd.event} ${yearOf(rd)}`, n: 0, d: "" }).get(k); e.n++; if (dk(rd.date) > e.d) e.d = dk(rd.date); }
        const evs = [...m.values()].sort((a, b) => b.d.localeCompare(a.d));
        const inp = el("input", { type: "search", class: "cx-find", placeholder: "Find a tournament", "aria-label": "Find a tournament" });
        const list = el("div", { class: "cx-list" });
        const fill = () => { const t = inp.value.trim().toLowerCase(); mount(list, evs.filter((e) => !t || e.l.toLowerCase().includes(t)).slice(0, 150).map((e) => opt(e.l, e.n, { t: "event", v: e.k, label: e.l }))); };
        inp.addEventListener("input", fill); fill();
        extra = [inp, list];
      } else if (kind === "course") items = [...count(rs, (rd) => rd.course)].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([v, n]) => opt(v, n, { t: "course", v, label: v }));
      else if (kind === "round") items = [...count(rs, (rd) => (rd.roundNo ? String(rd.roundNo) : null))].sort((a, b) => a[0] - b[0]).map(([v, n]) => opt(`Round ${v}`, n, { t: "round", v, label: `R${v}` }));
      else if (kind === "month") items = [...count(rs, monthOf)].sort((a, b) => a[0] - b[0]).map(([v, n]) => opt(MONTHS[v], n, { t: "month", v, label: MONTHS[v] }));
      else if (kind === "gear") { /* (update 1247) a whole brand (every club and ball of it, or one type of it) as well as one model */
        const brN = new Map(), tbN = new Map();
        for (const rd of rs) { const seenB = new Set(), seenT = new Set(); for (const x of rd.shots) for (const v of shotVals(x)) { if (!v) continue; const g = gearInfo(v); if (!g.brand || g.brand === "\u2014") continue; if (!seenB.has(g.brand)) { seenB.add(g.brand); brN.set(g.brand, (brN.get(g.brand) || 0) + 1); } const tk = `${g.kind}|${g.brand}`; if (!seenT.has(tk)) { seenT.add(tk); tbN.set(tk, (tbN.get(tk) || 0) + 1); } } }
        const brandOpts = [...brN].sort((a, b) => b[1] - a[1]).map(([br, n]) => opt(`All ${br} (every club and ball)`, n, { t: "gear", v: `@b:|${br}`, label: `All ${br}` }));
        items = [...(brandOpts.length ? [el("p", { class: "cx-psec" }, "Whole brands"), ...brandOpts] : []),
          ...products(rs).flatMap((g) => { const kinds = new Set(g.items.map((o) => gearInfo(o.value).kind)); const brs = [...tbN].filter(([k]) => kinds.has(k.split("|")[0])).sort((a, b) => b[1] - a[1]);
            return [el("p", { class: "cx-psec" }, g.group), ...(brs.length > 1 ? brs.map(([k, n]) => { const [tp, br] = k.split("|"); return opt(`All ${br} ${plural(tp).toLowerCase()}`, n, { t: "gear", v: `@b:${k}`, label: `${br} ${plural(tp).toLowerCase()}` }); }) : []),
              ...g.items.slice(0, 12).map((o) => opt(o.long || o.label, o.n, { t: "gear", v: o.value, label: o.long || o.label }))]; })];
      }
      else if (kind === "dates") {
        const a = el("input", { type: "date", class: "cx-date", "aria-label": "From" }), b = el("input", { type: "date", class: "cx-date", "aria-label": "To" });
        const go = el("button", { type: "button", class: "cx-go sm", onclick: () => { if (!a.value && !b.value) return; close(); addChip(s, { t: "dates", v: { from: a.value || null, to: b.value || null }, label: `${a.value || "start"} to ${b.value || "now"}` }); draw(); } }, "Add these dates");
        extra = [el("label", { class: "cx-dl" }, ["From ", a]), el("label", { class: "cx-dl" }, ["To ", b]), go];
      } else if (kind === "pl") {
        const m = count(rs, (rd) => rd.pk), all = [...m].map(([k, n]) => ({ k, n, l: FIELD?.names.get(k) || k })).sort((x, y) => y.n - x.n);
        const inp = el("input", { type: "search", class: "cx-find", placeholder: "Find a player", "aria-label": "Find a player" });
        const list = el("div", { class: "cx-list" });
        const fill = () => { const t = inp.value.trim().toLowerCase(); mount(list, all.filter((e) => !t || e.l.toLowerCase().includes(t)).slice(0, 150).map((e) => opt(e.l, e.n, { t: "pl", v: e.k, label: lastName(e.l) }))); };
        inp.addEventListener("input", fill); fill();
        extra = [inp, el("p", { class: "cx-muted" }, "Only these players’ shots. Pick more than one for any of them."), list];
      } else if (kind === "rest") items = [opt(`Leave out every round that\u2019s in ${tag === "A" ? "B" : "A"}`, null, { t: "rest", v: 1, label: `Excluding ${tag === "A" ? "B" : "A"}` }), el("p", { class: "cx-muted" }, `For example: A is the last 5 events, B is 2026 excluding A, so B is the rest of 2026.`)];
      mount(body, [el("button", { type: "button", class: "cx-back", onclick: () => showKinds() }, "‹ All filters"), ...(extra || (items.length ? items : [el("p", { class: "cx-muted" }, "Nothing to pick with the other filters on.")]))]);
    };
    const showKinds = () => mount(body, KINDS.filter(([k]) => (k !== "rest" || overlap()) && kindOk(s.who, k)).map(([k, l]) => el("button", { type: "button", class: "cx-opt", onclick: () => showKind(k) }, [el("span", {}, l), el("span", { class: "cx-n" }, "›")])));
    showKinds();
    close = await pop(`Add a filter to ${tag}`, body, whoName(s.who));
  }

  /* ---------------- the input screen ---------------- */
  function slotBox(s, tag) {
    const rs = roundsOf(s);
    const busy = busyOf(s);
    const whoBtn = el("button", { type: "button", class: "cx-who", onclick: () => pickWho(s, tag) }, [s.who ? whoName(s.who) : "Pick a player", el("span", { class: "cx-caret" }, " ▾")]); /* (update 1180: always: top, everyone else, products) */
    const chips = s.chips.map((c) => el("span", { class: `cx-chip${c.cal ? " bycal" : ""}` }, [c.cal ? el("span", { class: "cx-star", title: "Filled in by Cal" }, "✦ ") : null, chipText(c),
      el("button", { type: "button", class: "cx-x", "aria-label": `Remove ${chipText(c)}`, onclick: () => { s.chips = s.chips.filter((x) => x !== c); draw(); } }, "×")]));
    return el("section", { class: `cx-slot ${tag.toLowerCase()}` }, [
      el("div", { class: "cx-slot-top" }, [el("span", { class: "cx-tag" }, tag), el("span", { class: "cx-cnt" }, busy ? "loading…" : s.who?.kind && fieldWhy ? "" : s.who ? `${s.who.kind === "top" ? `${topPick(s).list.length} players · ` : ""}${n0(rs.length)} rounds · ${n0(shotCount(rs))} shots` : "")]),
      s.who?.kind && fieldWhy ? el("p", { class: "cx-note" }, fieldWhy) : null,
      s.who?.kind === "top" && topPick(s).list.length ? el("p", { class: "cx-note" }, topPick(s).list.map((p) => lastName(p.name)).join(", ")) : null,
      whoBtn,
      el("div", { class: "cx-chips" }, [...chips, s.who ? el("button", { type: "button", class: "cx-add", onclick: () => addFilter(s, tag) }, "+ filter") : null]),
    ]);
  }
  function perToggle() {
    const b = (v, l) => el("button", { type: "button", class: `cx-seg-b${S.per === v ? " on" : ""}`, "aria-pressed": String(S.per === v), onclick: () => { S.per = v; ls.set("ta:cmp2:per", v); draw(); } }, l);
    return el("div", { class: "cx-seg", role: "group", "aria-label": "Strokes gained" }, [b("round", "SG per round"), b("shot", "SG per shot")]);
  }
  function scopeBox() {
    const sets = [S.A, S.B].map((s) => roundsOf(s));
    const vals = (cat, f) => { const m = new Map(); for (const rs of sets) for (const rd of rs) for (const x of rd.shots) if (x.cat === cat) { const v = f(x); if (v) m.set(v, (m.get(v) || 0) + (x.w || 0)); } return [...m].filter(([, w]) => w >= 1).map(([v]) => v); };
    const rows = PARTS.map(([c, label]) => {
      const p = S.parts[c];
      const dists = vals(c, (x) => (distOk(x.dist) ? x.dist : null)).sort((a, b) => lead(a) - lead(b) || a.localeCompare(b));
      const lies = vals(c, (x) => (lieOk(x.lie) ? x.lie : null)).sort();
      const chipRow = (list, set, allLabel) => el("div", { class: "cx-chips" }, [
        el("button", { type: "button", class: `cx-pick${!set.size ? " on" : ""}`, onclick: () => { set.clear(); draw(); } }, allLabel),
        ...list.map((v) => el("button", { type: "button", class: `cx-pick${set.has(v) ? " on" : ""}`, "aria-pressed": String(set.has(v)), onclick: () => { if (set.has(v)) set.delete(v); else set.add(v); draw(); } }, v)),
      ]);
      const sw = el("button", { type: "button", role: "switch", class: `cx-sw${p.on ? " on" : ""}`, "aria-checked": String(p.on), "aria-label": label, onclick: () => { p.on = !p.on; if (!onParts().length) p.on = true; draw(); } }, el("span", { class: "cx-knob" }));
      return el("div", { class: `cx-part${p.on ? "" : " off"}` }, [
        el("div", { class: "cx-part-h" }, [el("span", {}, label), sw]),
        p.on && dists.length > 1 ? chipRow(dists, p.d, c === "OTT" ? "All drives" : "All distances") : null,
        p.on && lies.length > 1 ? el("div", { class: "cx-sub" }, [el("span", { class: "cx-sublab" }, "Lie"), chipRow(lies, p.l, "Any lie")]) : null,
      ]);
    });
    const stSw = el("button", { type: "button", role: "switch", class: `cx-sw${S.stats ? " on" : ""}`, "aria-checked": String(S.stats), "aria-label": "Traditional stats", onclick: () => { S.stats = !S.stats; draw(); } }, el("span", { class: "cx-knob" }));
    return [
      el("div", { class: "cx-h2" }, [el("span", {}, "What to compare"), el("span", { class: "cx-muted" }, scopeText())]),
      el("div", { class: "cx-parts" }, [...rows, el("div", { class: "cx-part" }, [el("div", { class: "cx-part-h" }, [el("span", {}, "Traditional stats"), stSw]), el("p", { class: "cx-note" }, "Fairways, greens, proximity, scrambling, putts and scoring, where the data has them.")])]),
      el("div", { class: "cx-h2" }, [el("span", {}, "Strokes gained")]),
      perToggle(),
      el("p", { class: "cx-note" }, S.per === "shot" ? "Per shot: strokes gained divided by the number of shots, so a side that hit more of those shots doesn’t look better for it." : "Per round: strokes gained divided by the number of rounds, so it shows how much each part is worth over a round."),
    ];
  }
  function calBox() {
    const inp = el("textarea", { class: "cx-ask", rows: 2, placeholder: "Ask Cal: “Burns’ approach this year vs last”", "aria-label": "Ask Cal what to compare", value: S.calText });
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
  function inputView() {
    const ready = S.A.who && S.B.who && !loading();
    const nA = roundsOf(S.A).length, nB = roundsOf(S.B).length;
    const why = !S.A.who || !S.B.who ? "Pick a player for A and B." : loading() ? "Loading rounds…" : [S.A, S.B].some((x) => x.who?.kind) && fieldWhy ? fieldWhy : !nA || !nB ? `${!nA ? "A" : "B"} has no rounds with those filters. Take a filter off.` : "";
    return el("div", { class: "cx-card" }, [
      el("p", { class: "cx-kick" }, "Compare"),
      calBox(),
      el("div", { class: "cx-or" }, el("span", {}, "or set it yourself")),
      slotBox(S.A, "A"),
      el("div", { class: "cx-vs" }, ["vs · ", el("button", { type: "button", class: "cx-swap", onclick: () => { [S.A, S.B] = [S.B, S.A]; draw(); } }, "⇅ swap")]),
      slotBox(S.B, "B"),
      ...scopeBox(),
      el("button", { type: "button", class: "cx-go", disabled: !ready || !nA || !nB, onclick: () => { S.view = "out"; draw(); scrollTo({ top: 0 }); } }, "Run the comparison"),
      why ? el("p", { class: "cx-note" }, why) : el("p", { class: "cx-note" }, "Nothing runs until you tap the button. Filters marked ✦ were filled in by Cal; tap × to take any off."),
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
    const parts = {}, per = [];
    for (const c of onParts()) parts[c] = { sg: 0, w: 0, d: new Map(), l: new Map() };
    for (const rd of rs) {
      let t = 0;
      for (const x of rd.shots) {
        if (!shotIn(x)) continue;
        const p = parts[x.cat]; const sg = x.sg || 0, w = x.w || 0;
        p.sg += sg; p.w += w; t += sg;
        if (distOk(x.dist)) { const d = p.d.get(x.dist) || p.d.set(x.dist, { sg: 0, w: 0 }).get(x.dist); d.sg += sg; d.w += w; }
        if (lieOk(x.lie)) { const d = p.l.get(x.lie) || p.l.set(x.lie, { sg: 0, w: 0 }).get(x.lie); d.sg += sg; d.w += w; }
      }
      per.push(t);
    }
    const all = Object.values(parts).reduce((a, p) => ({ sg: a.sg + p.sg, w: a.w + p.w }), { sg: 0, w: 0 });
    return { s, rs, n, parts, all, per };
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
  function chipBar(s, tag) {
    const w = s.who, items = [];
    if (w?.members?.length > 1) for (const m of w.members) items.push({ label: lastName(m.label), off: () => { s.who = groupWho(w.members.filter((x) => x !== m)); } });
    else if (w?.kind === "prod" && w.specs?.length > 1) for (const sp of w.specs) items.push({ label: specLabel(sp), off: () => { const rest = w.specs.filter((x) => x !== sp); s.who = { kind: "prod", specs: rest, key: `prod:${rest.map(specKey).sort().join(",")}`, label: specsLabel(rest) }; } });
    const whoTxt = w?.members?.length > 1 ? "Players" : w?.kind === "prod" && w.specs?.length > 1 ? "Products" : whoName(w);
    const chip = (label, off, cal) => el("span", { class: `cx-chip${cal ? " bycal" : ""}` }, [cal ? el("span", { class: "cx-star", title: "Filled in by Cal" }, "✦ ") : null, label,
      el("button", { type: "button", class: "cx-x", "aria-label": `Remove ${label}`, onclick: () => { off(); draw(); } }, "×")]);
    return el("div", { class: `cx-cb ${tag.toLowerCase()}` }, [
      el("span", { class: "cx-tag" }, tag),
      el("button", { type: "button", class: "cx-ow", "aria-label": `Change who ${tag} is`, onclick: () => pickWho(s, tag) }, [whoTxt, el("span", { class: "cx-caret" }, " ▾")]),
      ...items.map((it) => chip(it.label, it.off)),
      ...s.chips.map((c) => chip(chipText(c), () => { s.chips = s.chips.filter((x) => x !== c); }, c.cal)),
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
    return [S.A, S.B].some((s) => s.chips.some((c) => c.t === "gear")) ? "switch" : "self";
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
  function heatPanel(A, B) {
    let cells = 0, mx = S.per === "shot" ? 0.01 : 0.05;
    const rows = onParts().filter((c) => A.parts[c].w && B.parts[c].w).map((c) => {
      const pa = A.parts[c], pb = B.parts[c];
      const ds = [...new Set([...pa.d.keys(), ...pb.d.keys()])].sort((x, y) => lead(x) - lead(y) || x.localeCompare(y));
      const cs = ds.map((d) => { const oa = pa.d.get(d), ob = pb.d.get(d); const ok = (oa?.w || 0) >= MIN_W && (ob?.w || 0) >= MIN_W; const g = ok ? val(oa, A.n) - val(ob, B.n) : null; if (g != null) { cells++; mx = Math.max(mx, Math.abs(g)); } return { d, g }; });
      return { c, cs };
    }).filter((r) => r.cs.length);
    if (cells < 2) return null;
    const cell = ({ d, g }) => {
      if (g == null) return el("div", { class: "cx-hc few" }, [el("span", { class: "cx-hd" }, d), el("span", { class: "cx-hv" }, "—"), el("span", { class: "cx-hw" }, "too few")]);
      const k = Math.min(1, Math.abs(g) / mx), lvl = Math.abs(g) < (S.per === "shot" ? 0.0005 : 0.005) ? "" : g > 0 ? "a" : "b";
      return el("div", { class: `cx-hc ${lvl}${k > 0.6 ? " hot" : ""}`, style: lvl ? `--k:${Math.round(16 + k * 66)}%` : "" , title: `${d}: ${lvl ? `${lvl.toUpperCase()} by ${fmtV(Math.abs(g)).replace("+", "")}` : "level"} ${unitWord()}` }, [
        el("span", { class: "cx-hd" }, d), el("span", { class: "cx-hv" }, fmtV(Math.abs(g)).replace("+", "")), el("span", { class: "cx-hw" }, lvl ? `${lvl.toUpperCase()} wins` : "level")]);
    };
    return el("section", { class: "cx-panel cx-heat" }, [
      el("div", { class: "cx-ptop" }, [el("div", {}, [el("p", { class: "cx-eb" }, "Distance heatmap"), el("h2", { class: "cx-h" }, "Who wins at each distance")]),
        el("p", { class: "cx-muted" }, [el("span", { class: "cx-key a" }, "A"), " ", el("span", { class: "cx-key b" }, "B"), ` · gap ${unitWord()}`])]),
      el("div", { class: "cx-hrows" }, rows.map((r) => el("div", { class: "cx-hr" }, [el("p", { class: "cx-hl" }, PART[r.c]), el("div", { class: "cx-hcs" }, r.cs.map(cell))]))),
      el("p", { class: "cx-note" }, `The deeper the colour, the bigger the gap. A distance needs ${MIN_W}+ shots on both sides.`),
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
  function radarPanel(A, B, obsA, obsB) {
    loadRadarField();
    const head = el("div", { class: "cx-ptop" }, [el("div", {}, [el("p", { class: "cx-eb" }, "Profile"), el("h2", { class: "cx-h" }, "Shape of the game")])]);
    if (!RF) return rfWhy ? null : el("section", { class: "cx-panel cx-radar" }, [head, el("p", { class: "cx-muted ta-loading" }, "Ranking both against the field…")]);
    const tours = new Set([...A.rs, ...B.rs].map((rd) => rd.tour).filter(Boolean)), yrs = new Set([...A.rs, ...B.rs].map(yearOf));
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
      axes.push({ label: { OTT: "Off the tee", APP: "Approach", ARG: "Around green", PUTT: "Putting" }[c], a: val(A.parts[c], A.n), b: val(B.parts[c], B.n), field: F.map((p0) => sgOf(p0.rounds, c)), higher: true }); }
    if (!narrowed()) for (const [k, label] of [["birdiesRd", "Birdies"], ["scramble", "Scrambling"]]) {
      const higher = statDef(k)?.higher ?? true;
      axes.push({ label, a: statVal(obsA, k), b: statVal(obsB, k), field: F.map((p0) => statVal(p0.all, k)), higher });
    }
    const pct = (v, list, higher) => { const xs = list.filter((x) => x != null && Number.isFinite(x)); if (v == null || xs.length < 10) return null; let worse = 0, eq = 0; for (const x of xs) { if (Math.abs(x - v) < 1e-12) eq++; else if (higher ? x < v : x > v) worse++; } return Math.round(((worse + eq / 2) / xs.length) * 100); };
    const ax = axes.map((x) => ({ ...x, pa: pct(x.a, x.field, x.higher), pb: pct(x.b, x.field, x.higher) })).filter((x) => x.pa != null && x.pb != null);
    if (ax.length < 3) return null;
    const W = 360, H = 320, cx = W / 2, cy = H / 2, R = 112, n = ax.length;
    const ang = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
    const at = (i, f) => [cx + Math.cos(ang(i)) * R * f, cy + Math.sin(ang(i)) * R * f];
    const fr = (p0) => Math.max(0.03, p0 / 100);
    const poly = (fs) => fs.map((f, i) => at(i, f).map((z) => z.toFixed(1)).join(",")).join(" ");
    const rings = [0.25, 0.5, 0.75, 1].map((f) => `<polygon class="cx-xr${f === 0.5 ? " avg" : ""}" points="${poly(ax.map(() => f))}"/>`).join("");
    const spokes = ax.map((_, i) => { const [x, y] = at(i, 1); return `<line class="cx-xs" x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`; }).join("");
    const labels = ax.map((x, i) => { const [lx, ly] = at(i, 1.14), c = Math.cos(ang(i)); return `<text class="cx-xl" x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="${Math.abs(c) < 0.3 ? "middle" : c > 0 ? "start" : "end"}">${esc(x.label)}</text>`; }).join("");
    const ord = (k) => { const t = ["th", "st", "nd", "rd"], v = k % 100; return `${k}${t[(v - 20) % 10] || t[v] || t[0]}`; };
    const dots = (k, cls) => ax.map((x, i) => { const [px, py] = at(i, fr(x[k])); return `<circle class="${cls}" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3.5"><title>${esc(`${x.label}: ${ord(x[k])} percentile`)}</title></circle>`; }).join("");
    const box = el("div", { class: "cx-radar-svg" });
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Radar of tour percentiles, A against B">${rings}${spokes}
<polygon class="cx-xb" points="${poly(ax.map((x) => fr(x.pb)))}"/><polygon class="cx-xa" points="${poly(ax.map((x) => fr(x.pa)))}"/>${dots("pb", "cx-xbd")}${dots("pa", "cx-xad")}${labels}</svg>`;
    head.appendChild(el("p", { class: "cx-muted" }, `Percentile against ${n0(F.length)} players`));
    return el("section", { class: "cx-panel cx-radar" }, [
      head,
      el("div", { class: "cx-keyrow" }, [el("span", { class: "cx-key a" }, "A"), el("span", { class: "cx-key b" }, "B")]),
      box,
      el("div", { class: "cx-xt" }, ax.map((x) => el("div", { class: "cx-xtr" }, [el("span", {}, x.label), el("span", { class: `a${x.pa > x.pb ? " win" : ""}` }, ord(x.pa)), el("span", { class: `b${x.pb > x.pa ? " win" : ""}` }, ord(x.pb))]))),
      el("p", { class: "cx-note" }, `Each axis is a tour percentile: 100th is the best in the field, the dashed ring the middle (50th). The field: every player with 10+ rounds on the same tours and in the same seasons as the rounds compared.${S.per === "shot" ? " Strokes gained per shot." : ""}`),
    ]);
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
        const pad = Math.max(Math.abs(a - b) * 0.75, Math.abs((a + b) / 2) * 0.02, 0.01), lo = Math.min(a, b) - pad, hi = Math.max(a, b) + pad;
        const p = (v) => `${(((v - lo) / (hi - lo)) * 100).toFixed(1)}%`;
        return el("div", { class: "cx-db" }, [
          el("p", { class: "cx-dbn" }, r.label),
          el("div", { class: "cx-dbt", "aria-hidden": "true" }, [el("span", { class: "cx-dbl", style: `left:${p(Math.min(a, b))};width:${(((Math.abs(a - b)) / (hi - lo)) * 100).toFixed(1)}%` }), el("span", { class: `cx-dbd b${win === 1 ? " dim" : ""}`, style: `left:${p(b)}` }), el("span", { class: `cx-dbd a${win === -1 ? " dim" : ""}`, style: `left:${p(a)}` })]),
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
      el("button", { type: "button", class: "cx-edit", onclick: () => { S.view = "input"; draw(); scrollTo({ top: 0 }); } }, "Edit"),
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
      head, chipsRow, hero,
      race(A, B, nameA, nameB),
      el("div", { class: "cx-duo" }, [gapPanel(A, B, statBy), radarPanel(A, B, obsA, obsB)]),
      scorePanel(statBy),
      heatPanel(A, B),
      el("p", { class: "cx-note" }, `Strokes gained ${unitWord()}${S.per === "shot" ? " (strokes gained ÷ shots)" : " (strokes gained ÷ rounds)"}. Under each part: A’s / B’s shot count. Distances need ${MIN_W}+ shots on both sides. Stats follow the distance picks but not the lie picks.${S.A.who?.members || S.B.who?.members ? " A group\u2019s numbers pool every round of its players." : ""}${[S.A, S.B].map((x) => x.who?.kind === "top" ? ` ${x.who.label}: ${topPick(x).list.map((p) => lastName(p.name)).join(", ")} (each player\u2019s own average, then the average of those; their stats pooled).` : x.who?.kind === "rest" ? " Everyone else: every round of every other player in the stats file." : x.who?.kind === "prod" ? ` ${x.who.label}: every player\u2019s shots with ${x.who.others ? "those" : "that gear"}, pooled; a round counts when it has one of those shots.` : "").join("")}`),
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
    S.A = slot({ key: pa.key, label: labelOf(pa.key) }); S.B = slot({ key: pb.key, label: labelOf(pb.key) });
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

  /* ---------------- drawing ---------------- */
  function draw() {
    memo.clear();
    if (!players.length && !start) { mount(root, el("div", { class: "cx-card" }, [el("p", { class: "cx-kick" }, "Compare"), el("p", {}, "There are no players you can compare yet.")])); return; }
    { const r = document.querySelector(".rail"); root.style.setProperty("--cx-top", r && getComputedStyle(r).position === "sticky" ? `${r.offsetHeight}px` : "0px"); }
    const out = S.view === "out" && S.A.who && S.B.who && !loading();
    root.classList.toggle("wide", out); /* (update 1242: the results use the width on a computer) */
    mount(root, out ? outputView() : inputView());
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
    S.A = slot(who); S.B = slot(who);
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
