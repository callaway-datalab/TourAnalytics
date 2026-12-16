// (update 817) Course Fit, one player: every tournament on their main tour ranked by how well their game suits it, and why.
// (update 819) Room to gain: strokes gained exists because players differ, so a part of the game where the field spreads out
// more at a tournament (hard greens, long approaches into firm greens …) has more strokes there for a good player to gain,
// and one where everyone does about the same (easy greens, short putts left by easy approaches) has fewer. For each part:
// how far that week's field spread in it (the standard deviation of player-weeks, strokes gained per round, within each year)
// against the tour's usual spread; small samples pulled toward usual (a tournament with few player-weeks says less). A
// player's edge there in each part = their season in it × (room − 1): a good putter's edge shrinks where putting spreads
// less, but never turns into a loss. Fit vs a normal week: those added up. Their own record there beside it.
// It's Stats' Course Fit tab; the old #/course-fit address opens Stats on it.
import { el, mount } from "../ui.js";
const theE = (n) => (/^the\s/i.test(String(n || "")) ? n : `the ${n}`); // (update 820: "The American Express", not "the The …")
import * as PI from "../playerInsights.js";
import { card, samp, sg2, cls } from "./insightPages.js";
import { openStatsTab, lastName } from "../current.js";
import { fitShotsBlock } from "./fitShotsView.js"; // (update 862)
import { courseKey } from "../sg.js"; // (update 1139)

export function render() { location.hash = "#/course-prep?tab=edge"; } /* (update 1214: Course Edge is in Course Prep now) */

const tot = (r) => (r.shots || []).reduce((t, s) => t + (s.sg || 0), 0);
const { evName, eventRoom } = PI; // (update 820: shared with Recommended Practice)

/* (update 1216) the Course Edges rows for one player, without drawing (Course Insights' player card uses the same History and Edge vs field) */
const EDGE_CACHE = new Map();
export function edgeRowsFor(key, name) { if (!EDGE_CACHE.has(key)) EDGE_CACHE.set(key, fitTab(el("div"), key, name, { dataOnly: true }).catch((e) => { console.warn("edge rows", e); EDGE_CACHE.delete(key); return null; })); return EDGE_CACHE.get(key); }
/* (update 1488) one course's row (Course History, Edge vs field) for one player: the same match everywhere (Course Insights'
   player card, Course History's tiles): the same course name first, else the closest that contains the other */
export async function courseRowFor(key, name, courseName) {
  const rows = await edgeRowsFor(key, name), k = courseKey(courseName), named = (rows || []).filter((r) => !r.noCourse);
  return named.find((x) => x.key === k) || named.filter((x) => x.key.length >= 5 && k.length >= 5 && (x.key.includes(k) || k.includes(x.key))).sort((x, y) => Math.abs(x.key.length - k.length) - Math.abs(y.key.length - k.length))[0] || null;
}
export async function fitTab(box, key, name, { dataOnly = false } = {}) {
  mount(box, el("div", { class: "ip ip-embed" }, el("p", { class: "muted ip-wait" }, `Ranking every course for ${name}…`)));
  const wrap = box.firstChild, st = window.__authState || {}, last = lastName(name), self = PI.isSelfKey(key); // (update 834: your own: "you", "your")
  const poss = self ? "your" : `${last}\u2019${/s$/i.test(last) ? "" : "s"}`, Poss = self ? "Your" : poss; // (update 838: "Burns’", not "Burns’s")
  const [{ field }, rounds] = await Promise.all([PI.loadField(st).catch(() => ({ field: [] })), PI.loadShots(key, name)]);
  const fp = field.find((p) => p.key === key), base = rounds.length ? rounds : fp?.rounds || [];
  if (!base.length) { mount(wrap, el("p", { class: "muted" }, `No rounds on record for ${name}.`)); return; }
  const tour = [...new Set(base.map((r) => r.tour).filter(Boolean))].sort((a, b) => base.filter((r) => r.tour === b).length - base.filter((r) => r.tour === a).length)[0] || null;
  const year = [...new Set(base.filter((r) => !tour || r.tour === tour).map(PI.yrOf))].sort().at(-1);
  const P = PI.profile(base, { year, tour, field, key }), season = PI.CATS.reduce((t, c) => t + (P.cat[c] || 0), 0);
  // (update 952) by course: each course once (its own field spread, the player's history there, every tournament held there),
  // the tournaments under it; a tournament whose course the stats file doesn't name stays a row of its own
  const { evs: D, mid } = eventRoom(field, tour, { by: "course" });
  const evList = (d) => (d.events || []).map((e) => e.name), evLine = (d) => (d.noCourse ? "" : (d.events || []).map((e) => `${e.name} (${e.yrs.length > 1 ? `${e.yrs[0]}-${e.yrs.at(-1).slice(2)}` : e.yrs[0]})`).join(" \u00b7 "));
  // (update 824) the official results (each year in the stats file) and who's entered in the coming events, when the live feed has them
  const code = PI.tourCodeOf(tour); await Promise.all([PI.ensureFields().catch(() => null), code ? PI.ensureResults(code, [...new Set(D.flatMap((d) => d.yrs))]).catch(() => null) : null]);
  const enteredIn = code ? (PI.fieldEventsSync(name, code) || []) : [], entered = (n) => enteredIn.find((e) => PI.matchEventName(e.name, [n]));
  if (!D.length) { mount(wrap, el("p", { class: "muted" }, `Not enough of the ${tour || "tour"}'s courses in the stats file to rank yet.`)); return; }
  // (update 862) the shot files: a tournament whose course has shot data adds what the player's misses (off the tee, the
  // approach) and blow-ups are worth there; each capped at ±0.75 a round so one course's quirks can't swamp the rest
  let metas = [], prof = null, usual = null, FS = null;
  try { const [{ listHeatCourses }, M] = await Promise.all([import("../courseHeat.js"), import("../courseFitShots.js")]); FS = M; metas = (await listHeatCourses()).filter(M.hasFit); if (metas.length) { prof = M.missProfile(key, metas); usual = M.usualExposure(metas); } } catch (e) { console.warn("course fit shots", e); }
  const cap = (v) => Math.max(-0.75, Math.min(0.75, v || 0));
  const shotFor = (n) => { if (!FS || !prof) return null; const m = FS.metaForEvent(metas, n, PI.matchEventName); if (!m) return null; const mf = FS.missFit(prof, m.fit, usual); mf.tee = cap(mf.tee); mf.app = cap(mf.app); mf.blow = cap(mf.blow); mf.total = mf.tee + mf.app + mf.blow; return { meta: m, mf }; };
  // their own record at each tournament (every year, their own file or the stats file)
  const mine = (fp?.rounds || base).filter((r) => !tour || r.tour === tour);
  // (update 950) course history: how they've actually played there against their own usual in those same years (the rest
  // of that season's rounds), in total and in each part of the game; blended with the game fit by rounds played there:
  // history counts for half once there are KH rounds of it (a week or two there is mostly luck; ten years of it isn't)
  const KH = 8 /* (update 1198: history counts half at 8 rounds there, was 32) */, RSD = 2.8, inC = (r, c) => (r.shots || []).reduce((t, s) => t + (s.cat === c ? s.sg || 0 : 0), 0);
  const usualOf = (rs0) => { const U0 = new Map(); for (const r of rs0) { if (r.eventLevel) continue; const y = PI.yrOf(r), o = U0.get(y) || U0.set(y, { n: 0, s: 0, c: Object.fromEntries(PI.CATS.map((c) => [c, 0])) }).get(y); o.n++; o.s += tot(r); for (const c of PI.CATS) o.c[c] += inC(r, c); } return U0; }, U = usualOf(mine); /* (update 1133: any player's, for the field's edges) */
  const histOf = (here, UU = U) => { const by = new Map(); for (const r of here) { if (r.eventLevel) continue; const y = PI.yrOf(r); (by.get(y) || by.set(y, []).get(y)).push(r); }
    let n = 0, s = 0, raw = 0; const cs = Object.fromEntries(PI.CATS.map((c) => [c, 0])), yrs = [];
    for (const [y, hs] of by) { const u = UU.get(y), rest = u ? u.n - hs.length : 0; if (rest < 8) continue; // (their usual that year: 8 or more other rounds)
      yrs.push(y); for (const r of hs) { n++; raw += tot(r); s += tot(r) - (u.s - hs.reduce((t, q) => t + tot(q), 0)) / rest; for (const c of PI.CATS) cs[c] += inC(r, c) - (u.c[c] - hs.reduce((t, q) => t + inC(q, c), 0)) / rest; } }
    return n ? { n, resid: s / n, here: raw / n /* (update 1488) their strokes gained a round in those rounds; here − resid = their usual */, cat: Object.fromEntries(PI.CATS.map((c) => [c, cs[c] / n])), yrs: yrs.sort() } : null; };
  const rows = D.map((d) => { const here = mine.filter((r) => PI.courseGroupOf(r) === d.key);
    const parts = PI.CATS.map((c) => ({ c, room: d.room[c], me: P.cat[c] || 0, edge: (P.cat[c] || 0) * (d.room[c] - 1) }));
    const eff0 = parts.reduce((t, x) => t + x.edge, 0), sh = evList(d).map(shotFor).find(Boolean) || null, eff = eff0 + (sh ? sh.mf.total : 0);
    const hist = histOf(here), adj = hist ? (KH * eff + hist.n * hist.resid) / (KH + hist.n) : eff;
    return { ...d, fit: season + adj, eff, adj, hist, eff0, sh, here: here.length, hereSg: here.length ? here.reduce((t, r) => t + tot(r), 0) / here.length : null, parts }; }).sort((a, b) => b.adj - a.adj);
  // (update 1133) the field's edge: an edge only counts if it beats the edges of the players there. Each course's expected
  // field: the entry list once it's posted (30 or more), else who played there the last year it was held. Each of them gets
  // the same game edge (their season in each part × how much more it counts there) and history blend; the field's edge is
  // their average, and the edge vs the field is the player's overall edge minus it. (Their misses on the shot-data courses
  // aren't counted: only the player's own shot file has them.)
  const others = new Map(); // key → { cat, by: course group → rounds, U }
  for (const p of field) { if (p.key === key) continue; const rs0 = p.rounds.filter((r) => !tour || r.tour === tour), sea = rs0.filter((r) => PI.yrOf(r) === String(year) && !r.eventLevel); if (sea.length < 8) continue;
    const by = new Map(); for (const r of rs0) { const g = PI.courseGroupOf(r); (by.get(g) || by.set(g, []).get(g)).push(r); }
    others.set(p.key, { cat: Object.fromEntries(PI.CATS.map((c) => [c, sea.reduce((t, r) => t + inC(r, c), 0) / sea.length])), by, U: usualOf(rs0) }); }
  const keyOfName = new Map(field.map((p) => [PI.nameKey(p.name), p.key]));
  const fieldOf = (d) => { let posted = null; if (code) for (const n of evList(d)) { const e = PI.fieldListedSync(n, code); if ((e?.players || []).length >= 30) { posted = e; break; } }
    if (posted) return { keys: posted.players.map((x) => keyOfName.get(PI.nameKey(x.name))).filter((k0) => k0 && others.has(k0)), src: "the entry list" };
    const ly = [...(d.yrs || [])].sort().at(-1); return { keys: [...others].filter(([, o]) => (o.by.get(d.key) || []).some((r) => PI.yrOf(r) === ly)).map(([k0]) => k0), src: `the ${ly} field` }; };
  for (const r of rows) { const F0 = fieldOf(r), es = F0.keys.map((k0) => { const o = others.get(k0), eff1 = PI.CATS.reduce((t, c) => t + o.cat[c] * (r.room[c] - 1), 0), h = histOf(o.by.get(r.key) || [], o.U); return h ? (KH * eff1 + h.n * h.resid) / (KH + h.n) : eff1; });
    r.fe = es.length >= 10 ? { avg: es.reduce((t, v) => t + v, 0) / es.length, n: es.length, src: F0.src } : null; r.vs = r.adj - (r.fe ? r.fe.avg : 0); }
  rows.sort((a, b) => b.vs - a.vs);
  if (dataOnly) return rows;
  // (update 1133) the schedule (this year and next, from the live feed): each tournament matched to its course's row
  const today = new Date().toISOString().slice(0, 10), SCH = code ? await PI.loadSchedule() : null;
  /* (update 1139) by the course the schedule names for that year (tournaments move: The Genesis at Riviera, The Sentry at
     Torrey Pines), not by the tournament's name: the same course name first, else the closest that contains the other (Torrey
     Pines South, not North). The tournament's name only when the schedule names no course, or for a row the stats file never
     named a course for; a named course with no row of its own: no edge on record, rather than another course's */
  const rowFor = (e) => { const k = e.course ? courseKey(e.course) : "";
    if (k) { const named = rows.filter((r) => !r.noCourse), hit = named.find((r) => r.key === k) || named.filter((r) => r.key.length >= 5 && k.length >= 5 && (r.key.includes(k) || k.includes(r.key))).sort((x, y) => Math.abs(x.key.length - k.length) - Math.abs(y.key.length - k.length))[0];
      return hit || rows.find((r) => r.noCourse && PI.matchEventName(e.name, evList(r))) || null; }
    return rows.find((r) => PI.matchEventName(e.name, evList(r))) || null; };
  const sched = (SCH?.tours?.[code] || []).filter((e) => e.start && e.name).map((e) => ({ name: e.name, course: e.course || null, year: e.year ?? null, start: String(e.start).slice(0, 10), end: String(e.end || e.start).slice(0, 10), row: rowFor(e) })).sort((a, b) => a.start.localeCompare(b.start));
  const xx = (v) => `${v.toFixed(2)}×`, part = (c) => PI.CATN[c].toLowerCase();
  const why = (r) => { const most = [...r.parts].sort((a, b) => b.room - a.room)[0], least = [...r.parts].sort((a, b) => a.room - b.room)[0], big = [...r.parts].sort((a, b) => Math.abs(b.edge) - Math.abs(a.edge))[0];
    const edgeTxt = Math.abs(big.edge) < 0.01 ? `${Poss} game is worth about the same here as in a normal week.`
      : big.me >= 0 ? `${Poss} ${part(big.c)}, a strength (${sg2(big.me)} per round in a normal week), is worth ${Math.abs(big.edge).toFixed(2)} ${big.edge >= 0 ? "more" : "less"} here.`
      : `${Poss} ${part(big.c)}, a weakness (${sg2(big.me)} per round in a normal week), costs ${Math.abs(big.edge).toFixed(2)} ${big.edge < 0 ? "more" : "less"} here.`;
    return `Here, ${part(most.c)} matters most (${xx(most.room)} as much as in a normal week) and ${part(least.c)} least (${xx(least.room)}). ${edgeTxt}`; }; // (update 838: plain words)
  const max = Math.max(0.01, ...rows.map((r) => Math.abs(r.adj)));
  // (update 950) why history and the game fit disagree: the part of the game where they've played most differently there
  // from what the fit expects, and whether that's more than luck over that many rounds (a round's strokes gained swings
  // about ±${RSD} on its own, so N rounds' average about ±RSD/√N)
  const Who = self ? "You" : last, them = self ? "you" : last, their = self ? "your" : poss; // (update 958: the name, not they / their)
  const histWhy = (r) => { const h = r.hist;
    if (!h) return `${self ? "You haven't" : `${last} hasn't`} played it enough on record to judge (a year there needs 8 other rounds that season to compare with): the overall edge is the game edge.`;
    const pred = Object.fromEntries(r.parts.map((x) => [x.c, x.edge + (r.sh ? (x.c === "OTT" ? r.sh.mf.tee : x.c === "APP" ? r.sh.mf.app : 0) : 0)]));
    const gap = h.resid - r.eff, se = RSD / Math.sqrt(h.n), big = [...PI.CATS].sort((a, b) => Math.abs(h.cat[b] - pred[b]) - Math.abs(h.cat[a] - pred[a]))[0];
    const yrs = h.yrs.length > 1 ? `${h.yrs[0]}-${h.yrs.at(-1).slice(2)}` : h.yrs[0];
    const lines = [`${Who} ${self ? "have" : "has"} played ${h.n} rounds there (${yrs}): ${sg2(h.resid)} a round against ${their} usual those years. The game edge expected ${sg2(r.eff)}.`];
    if (Math.abs(gap) < 0.15) lines.push("History agrees with the game edge.");
    else { lines.push(`${gap > 0 ? "Better" : "Worse"} than the game edge expects by ${Math.abs(gap).toFixed(2)} a round, mostly ${PI.CATN[big].toLowerCase()}: ${sg2(h.cat[big])} a round there against ${their} usual, where the game edge expected ${sg2(pred[big])}.`);
      lines.push(Math.abs(gap) <= 1.5 * se ? `Over ${h.n} rounds, luck alone moves an average by about ±${se.toFixed(2)} a round, so this may just be luck.` : `That's more than luck alone explains over ${h.n} rounds (about ±${se.toFixed(2)}): something about the place suits ${them} ${gap > 0 ? "better" : "less"} than ${their} stats say.`); }
    lines.push(`Overall edge ${sg2(r.adj)}: history counts for ${Math.round((100 * h.n) / (KH + h.n))}% (${h.n} rounds; it counts for half at ${KH}).`);
    return lines.join(" "); };
  // (update 820) opened: why, the parts, and their own weeks there (every year in the stats file), side by side
  // the official finish when the results are in; else their place by strokes gained among the file's players (marked ≈)
  // (update 834) two columns: the official finish (Won, T5, Missed cut …) where the results are in (else their place by
  // strokes gained among those who played every round, marked ≈), and their rank that week by strokes gained per round
  // among everyone there, whatever rounds they played
  const fin = (h, evName) => { const o = code ? PI.officialSync(evName, h.yr, name, code) : null; if (o?.pos) { h.official = true; return PI.posText(o.pos); }
    return h.cut ? "Missed cut" : h.pos == null ? "\u2014" : `\u2248${h.tied ? "T" : ""}${h.pos}`; };
  const sgRk = (h) => (h.sgPos ? `${h.sgTied ? "T" : ""}${h.sgPos} of ${h.of}` : "\u2014");
  // (update 959) plain and short: the edge, then at most three one-line reasons
  const PLAIN = { OTT: "Driving", APP: "Approach play", ARG: "Short game", PUTT: "Putting" }, whoS = self ? "you" : last, possS = self ? "your" : poss;
  const bigPart = (r) => [...r.parts].sort((a, b) => Math.abs(b.edge) - Math.abs(a.edge))[0];
  const luckOf = (h, eff) => h.n < 16 || Math.abs(h.resid - eff) <= 1.5 * (2.8 / Math.sqrt(h.n));
  // the causes, biggest first: the part of the game that counts most here, the usual misses (shot data), history
  const causes = (r) => { const b = bigPart(r), out = [];
    out.push({ v: b.edge, full: Math.abs(b.edge) < 0.03 ? `${self ? "Your" : possS} game is worth about the same here as anywhere.` : `${PLAIN[b.c]} counts ${b.room >= 1 ? `${xx(b.room)} as much` : `less (${xx(b.room)})`} here, and it\u2019s ${possS} ${b.me >= 0 ? "strength" : "weakness"} (${sg2(b.me)} per round normally).` /* (update 1195: their normal number, not the edge) */, short: `${PLAIN[b.c].toLowerCase()} ${b.edge >= 0 ? "helps" : "hurts"} (${sg2(b.edge)})` });
    if (r.sh && Math.abs(r.sh.mf.total) >= 0.03) { const w = r.sh.mf.holes.find((x) => x.cost > 0.03); out.push({ v: r.sh.mf.total, full: `${self ? "Your" : possS} usual misses ${r.sh.mf.total >= 0 ? "suit" : "don\u2019t suit"} this course (${sg2(r.sh.mf.total)})${w ? `; watch No. ${w.h}` : ""}.`, short: `${self ? "your" : "usual"} misses ${r.sh.mf.total >= 0 ? "suit it" : "hurt"} (${sg2(r.sh.mf.total)})` }); }
    if (r.hist) out.push({ v: r.adj - r.eff, hist: true, full: `${r.hist.n} rounds here: ${sg2(r.hist.resid)} a round vs ${possS} usual.`, short: `${r.hist.resid >= 0 ? "plays well" : "struggles"} here (${sg2(r.hist.resid)}, ${r.hist.n} rds)` });
    return out.sort((a, b) => Math.abs(b.v) - Math.abs(a.v)); };
  const quickLines = (r) => { const c = causes(r).map((x) => x.full); if (!r.hist) c.push("No rounds here yet."); const out = c.slice(0, 3);
    out.unshift(r.fe ? `Overall edge ${sg2(r.adj)}; the expected field (${r.fe.src}, ${r.fe.n} players) averages ${sg2(r.fe.avg)} here${Math.abs(r.fe.avg) >= 0.03 ? `, so ${r.fe.avg > 0 ? "it suits them too" : "it suits them less"}` : ""}.` : `Overall edge ${sg2(r.adj)}; not enough of the field on record to compare.`); return out; }; /* (update 1133) */
  const quick = (r) => el("div", { class: "cf-quick" }, [el("p", { class: "cf-q-h" }, ["Edge vs the field ", el("b", { class: cls(r.vs) }, sg2(r.vs)), " strokes a round"]), el("ul", { class: "cf-q-l" }, quickLines(r).map((t) => el("li", {}, t)))]);
  const reason = (r) => (causes(r).find((x) => Math.sign(x.v) === Math.sign(r.adj)) || causes(r)[0]).short;
  // (update 960) the details: how the edge adds up, line by line (a receipt), then the player's years there. Nothing else.
  const detail = (r) => { const H = PI.courseHistory(field, key, r.key, tour), who = self ? "You" : last, whoP = self ? "your" : poss;
    const row = (label, v, note, cls0 = "") => el("tr", { class: cls0 }, [el("td", {}, label), el("td", { class: `num strong ${cls(v)}` }, sg2(v)), el("td", { class: "cf-r-note" }, note)]);
    const parts = [...r.parts].sort((a, b) => Math.abs(b.edge) - Math.abs(a.edge));
    const w = r.hist ? r.hist.n / (KH + r.hist.n) : 0, wHole = r.sh ? r.sh.mf.holes.find((x) => x.cost > 0.03) : null;
    const rec = el("table", { class: "cf-rec" }, el("tbody", {}, [
      ...parts.map((x) => row(PLAIN[x.c], x.edge, `${sg2(x.me)} normally \u00d7 ${Math.abs(x.room - 1).toFixed(2)} ${x.room >= 1 ? "more" : "less"} here`)),
      r.sh ? row("Usual misses", r.sh.mf.total, `where ${who === "You" ? "you" : who} usually miss${who === "You" ? "" : "es"}, on this course${wHole ? `; watch No. ${wHole.h}` : ""}`) : null,
      row("= Game edge", r.eff, "", "cf-rec-sub"),
      r.hist ? row("History here", r.hist.resid, `${r.hist.n} rounds here, vs ${whoP} usual`) : el("tr", {}, [el("td", {}, "History here"), el("td", { class: "num muted" }, "\u2014"), el("td", { class: "cf-r-note" }, "no rounds here yet")]),
      row("= Overall edge", r.adj, r.hist ? `${sg2(r.eff)} + ${Math.round(w * 100)}% of the way to ${sg2(r.hist.resid)}: ${r.hist.n} ${r.hist.n === 1 ? "round" : "rounds"} here \u00f7 (${r.hist.n} + ${KH}). History counts half at ${KH} rounds here` : "the game edge, as there\u2019s no history", "cf-rec-sub"),
      r.fe ? row("\u2212 The field\u2019s edge", -r.fe.avg, `the average overall edge here of ${r.fe.src} (${r.fe.n} players with enough rounds)`) : el("tr", {}, [el("td", {}, "\u2212 The field\u2019s edge"), el("td", { class: "num muted" }, "\u2014"), el("td", { class: "cf-r-note" }, "not enough of the field on record")]),
      row("= Edge vs the field", r.vs, "", "cf-rec-tot"), /* (update 1133) */
    ]));
    const yrs = H.length ? el("table", { class: "ip-t cf-yrs" }, [el("thead", {}, el("tr", {}, ["Year", "Tournament", "Finish", "vs usual"].map((h, i) => el("th", { class: i >= 2 ? "num" : null }, h)))),
      el("tbody", {}, H.map((h) => el("tr", {}, [el("td", {}, h.yr), el("td", {}, h.ev || "\u2014"), el("td", { class: "num strong" }, fin(h, h.ev)), (() => { const u = U.get(h.yr), rest = u ? u.n - h.rounds : 0, v = rest >= 8 && !h.eventLevel ? h.sg - (u.s - h.sg * h.rounds) / rest : null; return el("td", { class: `num ${v == null ? "muted" : cls(v)}` }, v == null ? "\u2014" : sg2(v)); })()])))]) : null;
    return el("div", { class: "cf-det" }, [quick(r), el("details", { class: "cf-more" }, [el("summary", {}, "Show the details"),
      el("p", { class: "cf-sub" }, `How we got ${sg2(r.adj)}`),
      el("p", { class: "muted small cf-rec-how" }, `Each part of the game: ${whoP} normal number \u00d7 how much more (or less) it counts here than in a normal week. Add them up for the game edge, then move it toward how ${who === "You" ? "you\u2019ve" : `${who} has`} actually played here. Strokes a round, against the field.`),
      rec,
      r.small ? el("p", { class: "muted small" }, `Small field here (about ${Math.round(r.perYr)} players a year): a rough guide.`) : null,
      yrs ? el("p", { class: "cf-sub" }, `${who} here, year by year`) : null, yrs,
      /* (update 1195: no note under the year-by-year table) */])]); };

  const lead = (r) => { const big = [...r.parts].sort((a, b) => Math.abs(b.edge) - Math.abs(a.edge))[0];
    // (update 862) the shot data's part, when it's the bigger: their misses (or blow-ups) there
    if (r.sh && Math.abs(r.sh.mf.total) > Math.abs(big.edge)) { const m = r.sh.mf, k = [["tee", "misses off the tee"], ["app", "approach misses"], ["blow", "blow-ups"]].sort((a, b) => Math.abs(m[b[0]]) - Math.abs(m[a[0]]))[0];
      return `${self ? "your" : poss} ${k[1]} ${m[k[0]] >= 0 ? "suit" : "hurt"} ${self ? "you" : "them"} there (${sg2(m[k[0]])} a round)${m.holes[0]?.cost > 0.05 && m[k[0]] < 0 ? `, most on No. ${m.holes[0].h}` : ""}`; }
    return PI.fitWords(big, self ? "your" : `${last}’s`.replace(/s’s$/, "s’"), self ? "" : last); }; // (update 838: plain words)
  // (update 886) what adds up to the fit: each part of the game's share (their number × how much more or less it matters there), and the misses
  const parts = (r) => { const xs = r.parts.filter((x) => Math.abs(x.edge) >= 0.005).sort((a, b) => b.edge - a.edge).map((x) => `${PI.CATN[x.c].toLowerCase()} ${sg2(x.edge)} (${sg2(x.me)} × ${(x.room - 1 >= 0 ? "+" : "−") + Math.abs(x.room - 1).toFixed(2)})`);
    if (r.sh && Math.abs(r.sh.mf.total) >= 0.005) xs.push(`misses ${sg2(r.sh.mf.total)}`); return xs.length ? ` · adds up from: ${xs.join(", ")}` : ""; };
  const fold = (sec) => { const kick = sec.querySelector(".ip-kick"), d = el("details", { class: "cf-fold" }, [el("summary", {}, [kick])]); sec.insertBefore(d, sec.firstChild); while (d.nextSibling) d.append(d.nextSibling); return sec; };
  // (update 1133) the page, drawn again on each change: the year (the schedule's tournaments that year, with their dates) and
  // the order (edge or date), the two charts, the table, and the schedule builder
  const LS = `ta.cfSched|${key}`, ld = () => { try { return JSON.parse(localStorage.getItem(LS) || "null") || {}; } catch { return {}; } };
  const sv = (o) => { try { localStorage.setItem(LS, JSON.stringify(o)); } catch { /* */ } };
  const saved = ld(), yrsS = [...new Set(sched.map((e) => e.start.slice(0, 4)))].sort();
  const firstUp = sched.find((e) => e.end >= today);
  /* (update 1271) two options only: this season's courses (the year of the next event on the schedule) or every course */
  const curYr = PI.currentSeason(sched, today) || (firstUp ? firstUp.start.slice(0, 4) : yrsS.at(-1) || null); /* (update 1272) the season under way, as Stats */
  const ST = { yr: saved.yr === "all" || !curYr ? "all" : curYr, sort: ["date", "eff", "hist", "vs"].includes(saved.sort) ? saved.sort : "vs", dir: saved.dir === 1 || saved.dir === -1 ? saved.dir : null, /* (update 1194: a column, tapped in the table head) */ n: saved.n || 20, k: saved.k || 3, lock: saved.lock || {}, plan: null };
  const keep = () => sv({ yr: ST.yr, sort: ST.sort, dir: ST.dir, n: ST.n, k: ST.k, lock: ST.lock });
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], md = (d) => `${MON[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`;
  const evId = (e) => `${e.start}|${e.name}`;
  // the rows on show: a year: each tournament on that year's schedule, at its course that year; all years: every course, dated by its next (else latest) week
  const shown = () => { if (ST.yr === "all") { return rows.map((r) => { const es = sched.filter((e) => e.row === r), nx = es.find((e) => e.end >= today) || es.at(-1); return { r, e: nx || null }; }); }
    const out = []; for (const e of sched) { if (!e.start.startsWith(ST.yr) || !e.row) continue; out.push({ r: e.row, e }); } return out; }; /* (update 1139: every tournament that year, so a course hosting two shows twice) */
  /* (update 1194) sorted by the column tapped: the date (Course) earliest first, the numbers biggest first; a second tap turns it round */
  const dirOf = () => ST.dir || (ST.sort === "date" ? 1 : -1);
  const ordered = () => { const xs = shown(), d = dirOf(), dk = (o) => (o.e ? (ST.yr === "all" ? o.e.start.slice(5) : o.e.start) : null);
    if (ST.sort === "date") return xs.sort((a, b) => { const x = dk(a), y = dk(b); return x == null ? (y == null ? 0 : 1) : y == null ? -1 : d * x.localeCompare(y); });
    const v = (o) => (ST.sort === "eff" ? o.r.eff : ST.sort === "hist" ? o.r.hist?.resid : o.r.vs);
    return xs.sort((a, b) => { const x = v(a), y = v(b); return x == null ? (y == null ? 0 : 1) : y == null ? -1 : d * (x - y); }); };
  // the weeks the builder can pick: the chosen year's tournaments not yet finished (all years: every one to come)
  const pool = () => sched.filter((e) => e.end >= today && (ST.yr === "all" || e.start.startsWith(ST.yr)));
  const valOf = (e) => (e.row ? e.row.vs : 0);
  // (update 1133) the schedule: the most edge, in total, from the number of events asked for, never more weeks in a row than
  // asked; must-plays always in, skips never; one event a week (a week: Monday to Sunday of its start)
  const weekNo = (d) => { const t = Date.parse(`${d}T12:00:00Z`); return Math.floor((t / 864e5 + 3) / 7); };
  const build = () => { const P0 = pool().filter((e) => ST.lock[evId(e)] !== "skip"), W = new Map(); for (const e of P0) { const w = weekNo(e.start); (W.get(w) || W.set(w, []).get(w)).push(e); }
    const weeks = [...W].sort((a, b) => a[0] - b[0]), N = Math.max(1, Math.min(60, Number(ST.n) || 1)), K = Math.max(1, Math.min(52, Number(ST.k) || 1)), warn = [];
    let dp = new Map([["0|0", { v: 0, picks: [] }]]), prevW = null;
    for (const [w, es] of weeks) { const must = es.filter((e) => ST.lock[evId(e)] === "must"); if (must.length > 1) warn.push(`Two must-plays the week of ${md(must[0].start)}: only ${must[0].name} kept.`);
      const opts = must.length ? [must[0]] : es, gap = prevW == null || w - prevW > 1, nx = new Map();
      const put = (c, r, v, picks) => { const k0 = `${c}|${r}`, o = nx.get(k0); if (!o || v > o.v + 1e-12) nx.set(k0, { v, picks }); };
      for (const [k0, st] of dp) { const [c, r0] = k0.split("|").map(Number), r = gap ? 0 : r0;
        if (!must.length) put(c, 0, st.v, st.picks);
        if (c < N && r < K) for (const e of opts) put(c + 1, r + 1, st.v + valOf(e), [...st.picks, e]); }
      dp = nx; prevW = w; }
    let best = null; for (const [k0, st] of dp) { const c = Number(k0.split("|")[0]); if (!best || c > best.c || (c === best.c && st.v > best.v)) best = { c, ...st }; }
    if (!best || !best.picks.length) return { picks: [], warn: [...warn, "No schedule fits: too many must-plays in a row for the weeks in a row allowed?"] };
    if (best.c < N) warn.push(`Only ${best.c} events fit (the weeks left${K < 52 ? ` and ${K} in a row at most` : ""}${Object.values(ST.lock).includes("must") ? ", with the must-plays" : ""}).`);
    return { picks: best.picks, total: best.v, warn }; };
  // (update 1133) chart 1: the edge vs the field, week by week (the chosen year's schedule); the builder's picks in gold
  const NS = "http://www.w3.org/2000/svg", sv0 = (t, a, txt) => { const n = document.createElementNS(NS, t); for (const [k0, v] of Object.entries(a)) if (v != null) n.setAttribute(k0, v); if (txt != null) n.textContent = txt; return n; };
  const weekChart = () => { const es = sched.filter((e) => (ST.yr === "all" ? e.end >= today : e.start.startsWith(ST.yr))); if (es.length < 3) return null;
    const W = 360, H = 200, L = 32, Rr = 4, T = 10, B = 26, iw = W - L - Rr, ih = H - T - B, bw = iw / es.length, picked = new Set((ST.plan?.picks || []).map(evId));
    const vmax = Math.max(0.2, ...es.map((e) => Math.abs(valOf(e)))), y = (v) => T + ih / 2 - (v / vmax) * (ih / 2), svg = sv0("svg", { viewBox: `0 0 ${W} ${H}`, class: "cf-wk", role: "img", "aria-label": "Edge vs the field, week by week" });
    for (const v of [vmax, vmax / 2, 0, -vmax / 2, -vmax]) { svg.append(sv0("line", { x1: L, x2: W - Rr, y1: y(v), y2: y(v), class: v === 0 ? "cf-wk-0" : "cf-wk-g" }), sv0("text", { x: L - 4, y: y(v) + 3, class: "cf-wk-ax", "text-anchor": "end" }, v === 0 ? "0" : sg2(v))); }
    let lastM = null; es.forEach((e, i) => { const x = L + i * bw, v = valOf(e), on = picked.has(evId(e)), lk = ST.lock[evId(e)];
      const h = Math.abs(y(v) - y(0)), g = sv0("g", {}); g.append(sv0("title", {}, `${e.name} · ${md(e.start)} · ${e.row ? `${sg2(v)} vs the field` : "no edge on record"}`));
      g.append(e.row ? sv0("rect", { x: x + bw * 0.14, width: Math.max(1.5, bw * 0.72), y: v >= 0 ? y(v) : y(0), height: Math.max(1, h), rx: 1.5, class: `cf-wk-b ${v >= 0 ? "pos" : "neg"}${on ? " on" : ""}${lk === "skip" ? " skip" : ""}` }) : sv0("rect", { x: x + bw * 0.3, width: Math.max(1, bw * 0.4), y: y(0) - 1, height: 2, class: "cf-wk-na" }));
      if (on) g.append(sv0("circle", { cx: x + bw / 2, cy: v >= 0 ? y(v) - 7 : y(v) + 7, r: Math.min(4, bw * 0.3 + 1), class: "cf-wk-pk" }));
      svg.append(g); const m = e.start.slice(5, 7); if (m !== lastM) { lastM = m; svg.append(sv0("line", { x1: x, x2: x, y1: T, y2: H - B + 4, class: "cf-wk-m" }), sv0("text", { x: x + 2, y: H - B + 16, class: "cf-wk-ax" }, MON[Number(m) - 1])); } });
    /* (update 1144) tap a bar for its details; hold and slide a finger along the chart and they follow it */
    const tip = el("div", { class: "cf-tip", hidden: true, role: "status" }), bars = [...svg.querySelectorAll(":scope > g")];
    let hot = -1, down = false;
    const show = (i) => { if (i === hot) return; hot = i; bars.forEach((g, j) => g.classList.toggle("hot", j === i)); const e = es[i]; if (!e) { tip.hidden = true; return; }
      const r = e.row, v = valOf(e);
      mount(tip, [el("p", { class: "cf-tip-h" }, e.name), el("p", { class: "cf-tip-s" }, `${md(e.start)}${ST.yr === "all" ? `, ${e.start.slice(0, 4)}` : ""}${r?.name || e.course ? ` \u00b7 ${r?.name || e.course}` : ""}`),
        r ? el("div", { class: "cf-tip-g" }, [el("span", {}, "Edge vs field"), el("b", { class: cls(v) }, sg2(v)), el("span", {}, "Game edge"), el("b", { class: cls(r.eff) }, sg2(r.eff)),
          el("span", {}, "History here"), el("b", { class: r.hist ? cls(r.hist.resid) : "muted" }, r.hist ? `${sg2(r.hist.resid)} (${r.hist.n} rds)` : "\u2014")]) : el("p", { class: "cf-tip-s" }, "No edge on record at this course."),
        el("p", { class: "cf-tip-u" }, "Strokes gained per round")]);
      tip.hidden = false; tip.style.left = `${Math.max(0, Math.min(100, ((L + (i + 0.5) * bw) / W) * 100)).toFixed(1)}%`; tip.classList.toggle("r", i > es.length * 0.55); tip.classList.toggle("l", i < es.length * 0.45); };
    const at = (ev) => { const b0 = svg.getBoundingClientRect(); const vx = ((ev.clientX - b0.left) / b0.width) * W; return Math.max(0, Math.min(es.length - 1, Math.floor((vx - L) / bw))); };
    svg.addEventListener("pointerdown", (ev) => { down = true; hot = -1; show(at(ev)); try { svg.setPointerCapture(ev.pointerId); } catch { /* */ } });
    svg.addEventListener("pointermove", (ev) => { if (down || ev.pointerType === "mouse") show(at(ev)); });
    const up = () => { down = false; }; svg.addEventListener("pointerup", up); svg.addEventListener("pointercancel", up);
    svg.addEventListener("pointerleave", (ev) => { if (ev.pointerType === "mouse" && !down) { hot = -1; bars.forEach((g) => g.classList.remove("hot")); tip.hidden = true; } });
    const off = (ev) => { if (!wrap.isConnected) { document.removeEventListener("pointerdown", off, true); return; } if (!wrap.contains(ev.target)) { hot = -1; bars.forEach((g) => g.classList.remove("hot")); tip.hidden = true; } };
    document.addEventListener("pointerdown", off, true);
    const wrap = el("div", { class: "cf-wkwrap" }, [svg, tip]);
    return el("div", { class: "cf-chart" }, [el("p", { class: "cf-ch-h" }, ST.yr === "all" ? "Edge vs the field, week by week (the weeks to come)" : `Edge vs the field, week by week, ${ST.yr}`), wrap,
      el("p", { class: "muted small cf-ch-n" }, ST.plan?.picks?.length ? "Green: an edge · red: the field gains more · gold dot: in the schedule built below · a dash: no edge on record there. Tap or drag along the chart for each week." : "Green: an edge · red: the field gains more there · a dash: no edge on record. Tap or drag along the chart for each week.")]); };
  // chart 2: game edge (across) against history there (up), each course a dot coloured by its edge vs the field
  // the table
  /* (update 1190) the edge vs the field on a colour scale: red (the most lost) through orange and yellow (none) to green (the
     biggest edge), as the rank bar on Player Stats */
  const vsCol = (v, max) => { const light = document.documentElement.dataset.theme === "light";
    const Z = light ? [[200, 30, 30], [235, 110, 10], [190, 150, 0], [110, 170, 20], [20, 150, 60]] : [[235, 55, 50], [255, 140, 30], [255, 205, 20], [165, 220, 50], [48, 209, 88]];
    const t = Math.max(0, Math.min(1, (v / (max || 1) + 1) / 2)) * 4, i = Math.min(3, Math.floor(t)), f = t - i;
    return `rgb(${Z[i].map((c, j) => Math.round(c + (Z[i + 1][j] - c) * f)).join(",")})`; };
  const tableEl = () => { const xs = ordered(), max = Math.max(0.01, ...xs.map((o) => Math.abs(o.r.vs)));
    return el("div", { class: "ip-tw" }, el("table", { class: "ip-t cf-t" }, [
      el("thead", {}, el("tr", {}, ["#", "Course", "Game edge", "History", "Edge vs field", ""].map((h, i) => { const sk = [null, "date", "eff", "hist", "vs", null][i], on = sk && ST.sort === sk;
        const th = el("th", { class: [i >= 2 && i <= 4 ? "num" : "", sk ? "cf-sort" : "", on ? "on" : ""].filter(Boolean).join(" ") || null, title: ["", "Tap to sort by date", "What their game gains on the field here, against a normal week", "How they've actually played there against their usual those years (rounds there)", "Their overall edge (game and history) minus the expected field's: an edge only counts if it beats everyone else's", ""][i] || null, "aria-sort": on ? (dirOf() === 1 ? "ascending" : "descending") : null },
          sk ? el("button", { type: "button", class: "cf-sort-b" }, [h, el("span", { class: "cf-sort-a", "aria-hidden": "true" }, on ? (dirOf() === 1 ? " \u25b2" : " \u25bc") : "")]) : h);
        if (sk) th.querySelector("button").addEventListener("click", () => { if (ST.sort === sk) ST.dir = -dirOf(); else { ST.sort = sk; ST.dir = null; } keep(); draw(); }); return th; }))),
      el("tbody", {}, xs.flatMap(({ r, e }, i) => { const open = el("tr", { class: "cf-open", hidden: true }, el("td", { colspan: "6" }, null));
        const tr = el("tr", { class: "cf-tr", tabindex: "0", role: "button", "aria-expanded": "false" }, [el("td", { class: "ip-rk" }, String(i + 1)), el("td", {}, [el("span", { class: "cf-caret", "aria-hidden": "true" }, "▸"), r.name, e ? el("small", { class: "cf-date" }, `${md(e.start)}${ST.yr === "all" ? `, ${e.start.slice(0, 4)}` : ""} · ${e.name}`) : null, evLine(r) && !e ? el("small", { class: "cf-evs" }, evLine(r)) : null, r.small ? el("span", { class: "cf-tag", title: "Small field: a rough guide" }, "small field") : null, r.sh ? el("span", { class: "cf-tag cf-sh", title: "Includes the shot data: misses and blow-up holes" }, "shot data") : null, (() => { const en = (e ? [e.name] : evList(r)).map(entered).find(Boolean); /* (update 1139: that week's tournament) */ return en ? el("span", { class: "cf-tag cf-in", title: `${name} is in the field${en.start ? ` (${en.start})` : ""}` }, "✓ entered") : null; })()]),
          el("td", { class: `num ${cls(r.eff)}` }, sg2(r.eff)),
          el("td", { class: `num ${r.hist ? cls(r.hist.resid) : "muted"}` }, r.hist ? [sg2(r.hist.resid), el("small", { class: "cf-rds" }, `${r.hist.n} rds`)] : "—"),
          el("td", { class: "num strong cf-vs", style: `color:${vsCol(r.vs, max)}` }, sg2(r.vs)), /* (update 1190: a colour scale, red to green) */
          el("td", { class: "cf-bart" }, el("span", { class: "cf-mid" }, el("i", { class: r.vs >= 0 ? "pos" : "neg", style: `width:${Math.round((Math.abs(r.vs) / max) * 50)}%` })))]);
        const toggle = () => { const on = open.hidden; if (on && !open.firstChild.firstChild) open.firstChild.append(detail(r)); open.hidden = !on; tr.classList.toggle("on", on); tr.setAttribute("aria-expanded", String(on)); };
        tr.addEventListener("click", toggle); tr.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); toggle(); } });
        return [tr, open]; }))])); };
  // the controls: the year and the order
  /* (update 1144) the segmented filters used on the other pages (Equipment, Home's tours) */
  const pills = (opts, cur, set, label = "") => el("div", { class: "seg small eq-seg cf-seg", role: "group", "aria-label": label }, opts.map(([v, l]) => { const b = el("button", { type: "button", class: `seg-btn${v === cur ? " on" : ""}`, "aria-pressed": v === cur ? "true" : "false" }, l); b.addEventListener("click", () => { if (v === cur) return; set(v); keep(); draw(); }); return b; }));
  const controls = () => el("div", { class: "cf-ctl cf-ctl2" }, [
    curYr ? pills([[curYr, `${curYr} Courses`], ["all", "All Courses"]], ST.yr, (v) => { ST.yr = v; ST.plan = null; }, "Courses") : null]); /* (update 1194: no By edge / By date: tap a column head in the table) */
  // (update 1133) the schedule builder: how many events and how many weeks in a row at most; each week to come can be a must-play or a skip
  const builder = () => { if (!sched.length) return null; const es = pool();
    const num = (lbl, v, min, mx, set) => { const i0 = el("input", { type: "number", inputmode: "numeric", min: String(min), max: String(mx), value: String(v), class: "cf-num" }); i0.addEventListener("change", () => { const n0 = Math.round(Number(i0.value)); if (Number.isFinite(n0)) { set(Math.max(min, Math.min(mx, n0))); keep(); } }); return el("label", { class: "cf-numl" }, [el("span", {}, lbl), i0]); };
    const go = el("button", { type: "button", class: "btn primary cf-go" }, "Build my schedule"); go.addEventListener("click", () => { ST.plan = build(); draw(); setTimeout(() => { try { document.querySelector(".cf-plan")?.scrollIntoView({ behavior: "smooth", block: "start" }); } catch { /* */ } }, 60); });
    const picked = new Set((ST.plan?.picks || []).map(evId)), STATE = { must: "Must play", skip: "Skip" };
    const list = el("ul", { class: "cf-bl" }, es.map((e) => { const id = evId(e), lk = ST.lock[id] || "", b = el("button", { type: "button", class: `cf-lk ${lk}`, title: "Tap: must play, then skip, then back to the builder's choice" }, STATE[lk] || "Auto");
      b.addEventListener("click", (ev) => { ev.stopPropagation(); const nx = lk === "" ? "must" : lk === "must" ? "skip" : ""; if (nx) ST.lock[id] = nx; else delete ST.lock[id]; keep(); if (ST.plan) ST.plan = build(); draw(); });
      return el("li", { class: `cf-bi${picked.has(id) ? " on" : ""}${lk === "skip" ? " skip" : ""}` }, [el("span", { class: "cf-bi-d" }, md(e.start)), el("span", { class: "cf-bi-n" }, [e.name, picked.has(id) ? el("b", { class: "cf-bi-ok" }, " ✓") : null]), el("span", { class: `cf-bi-v ${e.row ? cls(valOf(e)) : "muted"}` }, e.row ? sg2(valOf(e)) : "—"), b]); }));
    const plan = ST.plan ? el("div", { class: "cf-plan" }, ST.plan.picks.length ? [el("p", { class: "cf-plan-h" }, [`${ST.plan.picks.length} events · average edge vs the field `, el("b", { class: cls(ST.plan.total / ST.plan.picks.length) }, sg2(ST.plan.total / ST.plan.picks.length)), " strokes a round"]),
      el("ol", { class: "cf-plan-l" }, ST.plan.picks.map((e) => el("li", {}, [el("span", { class: "cf-bi-d" }, md(e.start)), el("span", { class: "cf-bi-n" }, [e.name, ST.lock[evId(e)] === "must" ? el("small", { class: "muted" }, " · must play") : null]), el("span", { class: `cf-bi-v ${e.row ? cls(valOf(e)) : "muted"}` }, e.row ? sg2(valOf(e)) : "—")]))),
      ...ST.plan.warn.map((w) => el("p", { class: "muted small" }, w))] : ST.plan.warn.map((w) => el("p", { class: "muted small" }, w))) : null;
    return el("section", { class: "cf-build" }, [el("h3", { class: "cf-b-h" }, "Build a schedule"),
      el("p", { class: "muted small" }, `The ${ST.yr === "all" ? "weeks to come" : `${ST.yr} weeks to come`} with the most edge vs the field, in total. Tap Auto on a week to make it a must-play, again to skip it. A week with no edge on record counts as even.`),
      el("div", { class: "cf-b-in" }, [num("Events", ST.n, 1, 60, (v) => { ST.n = v; }), num("Max weeks in a row", ST.k, 1, 52, (v) => { ST.k = v; }), go]), plan,
      es.length ? list : el("p", { class: "muted small" }, "No weeks left on this year's schedule: pick the next year above.")]); };
  const draw = () => { const xs = [...new Set(ordered().map((o) => o.r))], byV = [...xs].sort((a, b) => b.vs - a.vs), best = byV.slice(0, 3), worst = byV.slice(-3).reverse();
    mount(wrap, [el("header", { class: "ip-head ip-head-slim" }, el("div", {}, [/* (update 1087: no kicker above the title) */ el("h2", { class: "ip-h" }, `Where ${self ? "you gain" : `${last} gains`} the most on the field`)])),
      controls(),
      el("div", { class: "cf-top2" }, [el("div", { class: "cf-bw" }, [card("Biggest edges", "#30d158", el("ul", { class: "ip-bul" }, best.map((r) => el("li", {}, [el("b", {}, r.name), ` ${sg2(r.vs)} · ${reason(r)}`])))),
        card("Toughest courses", "#ff453a", el("ul", { class: "ip-bul" }, worst.map((r) => el("li", {}, [el("b", {}, r.name), ` ${sg2(r.vs)} · ${reason(r)}`]))))]), weekChart()]), /* (update 1214: best and worst stacked on the left, the chart on the right; stacked on phones) */
      tableEl(), /* (update 1139: no game fit vs history scatter) (update 1140: no schedule builder) */
      el("details", { class: "cf-more cf-how" }, [el("summary", {}, "How this works"), samp(`Edge: how much better (or worse) than the field ${self ? "you" : last} should do at each course, in strokes per round. Game edge: a course rewards the parts of the game where its field spreads out the most. Where everyone putts about the same (easy greens), a great putter gains little; where approach play separates players, a great iron player gains a lot. It’s ${Poss.toLowerCase() === "your" ? "your" : Poss} ${year} season in each part (${P.n} rounds) times how much more (or less) that part separates the field there than in a normal ${tour || "tour"} week. History: how ${self ? "you’ve" : `${last} has`} actually played there, against ${their} usual that same season (8 or more other rounds that year to compare with). Overall edge: the two together, history counting more the more rounds there are (half at ${KH}). Edge vs the field: the overall edge minus the average overall edge of the players expected there (the entry list once it’s posted, else whoever played there the last year it was held), worked out the same way for each of them; so a course that suits everyone gives no one an edge. A guide, not a forecast.`)])]); };
  draw();
}
