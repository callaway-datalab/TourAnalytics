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
import { CATEGORIES, fmtStat, statDef } from "../sg.js";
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
  ["round", "Round"], ["month", "Month"], ["gear", "Club or ball"], ["dates", "Dates"],
];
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
  const membersOf = (w) => (!w ? [] : w.members || [w]);
  const groupWho = (ms) => (ms.length === 1 ? { key: ms[0].key, label: ms[0].label }
    : { key: `grp:${ms.map((m) => m.key).sort().join("+")}`, label: ms.length <= 3 ? ms.map((m) => lastName(m.label)).join(" + ") : `${ms.slice(0, 2).map((m) => lastName(m.label)).join(", ")} + ${ms.length - 2} more`, members: ms });
  const whoName = (w) => (!w ? "?" : w.members ? w.label : lastName(w.label));
  const pooled = new Map();
  const raw = (s) => {
    const ms = membersOf(s.who); if (!ms.length) return [];
    if (ms.length === 1) return rawBy.get(ms[0].key) || [];
    let c = pooled.get(s.who.key);
    if (!c && ms.every((m) => rawBy.has(m.key))) { c = ms.flatMap((m) => (rawBy.get(m.key) || []).map((rd) => ({ ...rd, pk: m.key }))); pooled.set(s.who.key, c); }
    return c || [];
  };
  const loading = () => [S.A, S.B].some((s) => membersOf(s.who).some((m) => !rawBy.has(m.key)));
  const overlap = () => { const a = new Set(membersOf(S.A.who).map((m) => m.key)); return membersOf(S.B.who).some((m) => a.has(m.key)); };
  const other = (s) => (s === S.A ? S.B : S.A);
  const sameWho = () => S.A.who && S.B.who && S.A.who.key === S.B.who.key;

  /* ---------------- which rounds a slot has ---------------- */
  // same kind of filter: any of them (OR); different kinds: all of them (AND)
  function baseOk(chips) {
    const by = new Map();
    for (const c of chips) if (!WINDOW_TYPES.has(c.t) && c.t !== "gear") (by.get(c.t) || by.set(c.t, []).get(c.t)).push(c.v);
    const is = (t, v, rd) => (t === "tour" ? (rd.tour || "") === v : t === "year" ? yearOf(rd) === String(v) : t === "event" || t === "xevent" ? evKey(rd) === v
      : t === "course" ? (rd.course || "") === v : t === "round" || t === "xround" ? String(rd.roundNo || "") === String(v) : t === "month" ? monthOf(rd) === Number(v)
        : t === "dates" ? (!v.from || dk(rd.date) >= v.from) && (!v.to || dk(rd.date) <= v.to) : true);
    return (rd) => {
      for (const [t, vs] of by) {
        const out = t === "xevent" || t === "xround";
        if (out ? vs.some((v) => is(t, v, rd)) : !vs.some((v) => is(t, v, rd))) return false;
      }
      return true;
    };
  }
  const gearOf = (chips) => { const g = chips.filter((c) => c.t === "gear").map((c) => c.v); return g.length ? new Set(g) : null; };
  const gearHit = (x, gs) => gs.has(x.gear) || (x.ball && gs.has(`Ball|${x.ball}`));
  /** the SG rounds (oldest first) a slot's chips pick; skip: a chip left out (for counting the choices of one kind) */
  function roundsOf(s, skipKind = null, depth = 0) {
    const chips = s.chips.filter((c) => !skipKind || kindOf(c.t) !== skipKind);
    let rs = sgRounds(raw(s)).filter(baseOk(chips));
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
  /* (update 1144) one player (tap the name), or several grouped together (tick + beside each, then "Group these"): their rounds pooled */
  async function pickWho(s, tag) {
    const inp = el("input", { type: "search", class: "cx-find", placeholder: "Find a player", "aria-label": "Find a player", autocomplete: "off" });
    const list = el("div", { class: "cx-list" }), foot = el("div", { class: "cx-pfoot" });
    const picked = new Map(membersOf(s.who).length > 1 ? membersOf(s.who).map((m) => [m.key, m]) : []);
    let close = () => {};
    const apply = async (ms) => {
      close(); const w = groupWho(ms); s.who = w; if (s === S.A && !w.members) ls.set("ta:cmp2:player", w.key);
      s.chips = s.chips.filter((c) => !["event", "course", "gear", "xevent"].includes(c.t));
      if (!overlap()) for (const x of [S.A, S.B]) x.chips = x.chips.filter((c) => c.t !== "rest"); /* (no players in common: nothing to exclude) */
      draw(); await Promise.all(ms.map((m) => loadKey(m.key))); withTour(s); draw();
    };
    const drawFoot = () => mount(foot, picked.size
      ? [el("p", { class: "cx-muted" }, `Group: ${[...picked.values()].map((m) => lastName(m.label)).join(", ")}`),
        el("button", { type: "button", class: "cx-go", onclick: () => apply([...picked.values()]) }, picked.size === 1 ? `Use ${lastName([...picked.values()][0].label)}` : `Group these ${picked.size} players`)]
      : el("p", { class: "cx-muted" }, "Tap a name to pick one player, or tap + beside several to group them (their rounds pooled together)."));
    const fill = () => {
      const t = inp.value.trim().toLowerCase();
      const hits = players.filter(([, l]) => !t || String(l).toLowerCase().includes(t)).slice(0, 200);
      mount(list, hits.length ? hits.map(([k, l]) => el("div", { class: "cx-prow" }, [
        el("button", { type: "button", class: `cx-opt${!s.who?.members && s.who?.key === k ? " on" : ""}`, onclick: () => apply([{ key: k, label: l }]) }, l),
        el("button", { type: "button", class: `cx-tick${picked.has(k) ? " on" : ""}`, "aria-pressed": String(picked.has(k)), "aria-label": `${picked.has(k) ? "Take" : "Add"} ${l} ${picked.has(k) ? "out of" : "to"} the group`,
          onclick: () => { if (picked.has(k)) picked.delete(k); else picked.set(k, { key: k, label: l }); fill(); drawFoot(); } }, picked.has(k) ? "\u2713" : "+"),
      ])) : el("p", { class: "cx-muted" }, "No player by that name."));
    };
    inp.addEventListener("input", fill); fill(); drawFoot();
    close = await pop(`Who is ${tag}?`, [inp, foot, list], "Pick a player or a group");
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
      else if (kind === "gear") items = products(rs).flatMap((g) => g.items.slice(0, 12).map((o) => opt(o.long || o.label, o.n, { t: "gear", v: o.value, label: o.long || o.label })));
      else if (kind === "dates") {
        const a = el("input", { type: "date", class: "cx-date", "aria-label": "From" }), b = el("input", { type: "date", class: "cx-date", "aria-label": "To" });
        const go = el("button", { type: "button", class: "cx-go sm", onclick: () => { if (!a.value && !b.value) return; close(); addChip(s, { t: "dates", v: { from: a.value || null, to: b.value || null }, label: `${a.value || "start"} to ${b.value || "now"}` }); draw(); } }, "Add these dates");
        extra = [el("label", { class: "cx-dl" }, ["From ", a]), el("label", { class: "cx-dl" }, ["To ", b]), go];
      } else if (kind === "rest") items = [opt(`Leave out every round that\u2019s in ${tag === "A" ? "B" : "A"}`, null, { t: "rest", v: 1, label: `Excluding ${tag === "A" ? "B" : "A"}` }), el("p", { class: "cx-muted" }, `For example: A is the last 5 events, B is 2026 excluding A, so B is the rest of 2026.`)];
      mount(body, [el("button", { type: "button", class: "cx-back", onclick: () => showKinds() }, "‹ All filters"), ...(extra || (items.length ? items : [el("p", { class: "cx-muted" }, "Nothing to pick with the other filters on.")]))]);
    };
    const showKinds = () => mount(body, KINDS.filter(([k]) => k !== "rest" || overlap()).map(([k, l]) => el("button", { type: "button", class: "cx-opt", onclick: () => showKind(k) }, [el("span", {}, l), el("span", { class: "cx-n" }, "›")])));
    showKinds();
    close = await pop(`Add a filter to ${tag}`, body, whoName(s.who));
  }

  /* ---------------- the input screen ---------------- */
  function slotBox(s, tag) {
    const rs = roundsOf(s);
    const busy = membersOf(s.who).some((m) => !rawBy.has(m.key));
    const whoBtn = el("button", { type: "button", class: "cx-who", disabled: players.length < 2, onclick: () => pickWho(s, tag) }, [s.who ? whoName(s.who) : "Pick a player", players.length > 1 ? el("span", { class: "cx-caret" }, " ▾") : null]);
    const chips = s.chips.map((c) => el("span", { class: `cx-chip${c.cal ? " bycal" : ""}` }, [c.cal ? el("span", { class: "cx-star", title: "Filled in by Cal" }, "✦ ") : null, chipText(c),
      el("button", { type: "button", class: "cx-x", "aria-label": `Remove ${chipText(c)}`, onclick: () => { s.chips = s.chips.filter((x) => x !== c); draw(); } }, "×")]));
    return el("section", { class: `cx-slot ${tag.toLowerCase()}` }, [
      el("div", { class: "cx-slot-top" }, [el("span", { class: "cx-tag" }, tag), el("span", { class: "cx-cnt" }, busy ? "loading…" : s.who ? `${n0(rs.length)} rounds · ${n0(shotCount(rs))} shots` : "")]),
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
    const why = !S.A.who || !S.B.who ? "Pick a player for A and B." : loading() ? "Loading rounds…" : !nA || !nB ? `${!nA ? "A" : "B"} has no rounds with those filters. Take a filter off.` : "";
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
  const val = (o, n) => (!o || !o.w ? null : S.per === "shot" ? o.sg / o.w : n ? o.sg / n : null);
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
    const what = narrowed() ? "in the shots compared" : "in total";
    let big = null;
    for (const c of onParts()) for (const [k, m] of [["d", "dist"], ["l", "lie"]]) for (const [d, oa] of (A.parts[c][k].size > 1 ? A.parts[c][k] : [])) { const ob = B.parts[c][k].get(d); if (!ob || oa.w < 10 || ob.w < 10) continue; const g = val(oa, A.n) - val(ob, B.n); if (!big || Math.abs(g) > Math.abs(big.g)) big = { g, c, d, m }; }
    const bigTxt = big && Math.abs(big.g) >= (S.per === "shot" ? 0.01 : 0.05) ? ` Biggest gap: ${PART[big.c].toLowerCase()} ${big.d}, ${(S.per === "shot" ? Math.abs(big.g).toFixed(3) : Math.abs(big.g).toFixed(2))} strokes ${unitWord()} to ${big.g >= 0 ? nameA : nameB}.` : "";
    if (Math.abs(gap) < (S.per === "shot" ? 0.0005 : 0.005)) return `Level ${what}: both ${fmtV(va)} strokes gained ${unitWord()}.${bigTxt}`;
    return `${who} gains ${(S.per === "shot" ? Math.abs(gap).toFixed(3) : Math.abs(gap).toFixed(2))} more strokes ${unitWord()} ${what}.${sure}${bigTxt}`;
  }
  function outputView() {
    const A = side(S.A), B = side(S.B);
    const nameA = sideName(S.A), nameB = sideName(S.B);
    const obsA = statRoundsOf(S.A, A.rs), obsB = statRoundsOf(S.B, B.rs);
    let blocks = [];
    if (S.stats) {
      const inc = narrowed() ? { cats: new Set(onParts()), dists: new Set(onParts().flatMap((c) => (S.parts[c].d.size ? [`${c}|*`, ...[...S.parts[c].d].map((d) => `${c}|${d}`)] : []))) } : null;
      try { blocks = statBlocks([obsA, obsB], inc); } catch (e) { console.warn(e); }
    }
    const statBy = new Map(blocks.map((b) => [b.cat, b]));
    const head = el("div", { class: "cx-head" }, [
      el("div", { class: "cx-head-t" }, [
        el("p", { class: "cx-names" }, [el("span", { class: "a" }, nameA), el("span", { class: "cx-vs2" }, " vs "), el("span", { class: "b" }, nameB)]),
        el("p", { class: "cx-muted" }, `${n0(A.n)} rounds · ${n0(A.all.w)} shots vs ${n0(B.n)} · ${n0(B.all.w)} · ${scopeText()}`),
      ]),
      el("button", { type: "button", class: "cx-edit", onclick: () => { S.view = "input"; draw(); scrollTo({ top: 0 }); } }, "Edit"),
    ]);
    const all = onParts().length === 4;
    const totRow = row({ label: all && !narrowed() ? "SG: Total" : "SG: shots compared", sub: unitWord(), a: val(A.all, A.n), b: val(B.all, B.n), fa: fmtV, fb: fmtV, better: true, strong: true });
    const scoring = statBy.get("ROUND");
    const trad = S.stats && scoring && !narrowed() ? el("section", { class: "cx-part-out" }, [el("div", { class: "cx-ph" }, [el("span", {}, "Scoring")]),
      ...scoring.rows.filter((r) => !r.dist).map((r) => row({ label: r.label, a: r.values[0], b: r.values[1], fa: (v) => fmtStat(r.def, v), fb: (v) => fmtStat(r.def, v), better: r.def.higher ?? null }))]) : null;
    return el("div", { class: "cx-card out" }, [
      head,
      el("div", { class: "cx-keyrow" }, [el("span", { class: "cx-key a" }, nameA), el("span", { class: "cx-key b" }, nameB), el("span", { class: "cx-grow" }), perToggle()]),
      el("p", { class: "cx-verdict" }, verdict(A, B, nameA, nameB)),
      el("div", { class: "cx-total" }, totRow),
      ...onParts().map((c) => partBlock(c, A, B, statBy)),
      trad,
      el("p", { class: "cx-note" }, `Strokes gained ${unitWord()}${S.per === "shot" ? " (strokes gained ÷ shots)" : " (strokes gained ÷ rounds)"}. Under each row: A’s / B’s shot count. Distances need 3+ shots on both sides. The score is the rows each side wins in that part. Stats follow the distance picks but not the lie picks.${S.A.who?.members || S.B.who?.members ? " A group\u2019s numbers pool every round of its players." : ""}`),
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
    if (!players.length && !start) { mount(root, el("div", { class: "cx-card" }, [el("p", { class: "cx-kick" }, "Compare"), el("p", {}, "There are no players you can compare yet.")])); return; }
    { const r = document.querySelector(".rail"); root.style.setProperty("--cx-top", r && getComputedStyle(r).position === "sticky" ? `${r.offsetHeight}px` : "0px"); }
    mount(root, S.view === "out" && S.A.who && S.B.who && !loading() ? outputView() : inputView());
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
