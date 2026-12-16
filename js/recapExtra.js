// (update 1438) Everything else the site knows about a player, for the Year-End Recap's presentation (views/recapDeck.js),
// beyond the recap itself: the official results (wins, top 10s, cuts, best finishes, against the season before), how they
// played in contention (the scorecards' clutch numbers), every season of their career with its tour rank, their player type
// and the tour players with the same shape of game, their bio, the practice they logged against where the strokes went, the
// bag they carry now with each club's strokes gained, the goals set for them, and next season's schedule with the events
// where they've played their best. Each part loads on its own: one that fails or has nothing is left out (null).
import { plainName } from "./names.js";
import { yrOf } from "./yearRecap.js";

const CATS = ["OTT", "APP", "ARG", "PUTT"];
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const sgOf = (rd, cat = null) => (rd.shots || []).reduce((t, s) => t + (!cat || s.cat === cat ? s.sg || 0 : 0), 0);
const hasSG = (rd) => (rd.has ? rd.has.has("sg") : (rd.shots || []).length > 0);
const posNum = (p) => { const u = String(p || "").toUpperCase().trim(); if (!u || /^(CUT|MC|WD|W\/D|DQ|DNS)/.test(u)) return null; const n = Number(u.replace(/^T/, "")); return Number.isFinite(n) && n > 0 ? n : null; };
const missed = (e) => { const u = String(e.pos || "").toUpperCase().trim(); return /^(CUT|MC)$/.test(u) || (e.maxrnd != null && e.maxrnd <= 2 && !posNum(u)); };
const evName = (e) => String(e || "").replace(/\s+\d{4}$/, "").trim();
const withTimeout = (p, ms) => Promise.race([p, new Promise((res) => setTimeout(() => res(null), ms))]);

/** the season's results from the official leaderboards: { n, wins, top10, top25, cuts, made, best, avg, top: [...] } */
function resultsOf(evs) {
  const fin = evs.filter((e) => e.final);
  if (!fin.length) return null;
  const places = fin.map((e) => ({ ...e, n: posNum(e.pos) })).filter((e) => e.n);
  const made = fin.filter((e) => !missed(e)).length;
  return { n: fin.length, wins: places.filter((e) => e.n === 1).length, top10: places.filter((e) => e.n <= 10).length, top25: places.filter((e) => e.n <= 25).length,
    made, cuts: fin.length, avg: places.length ? mean(places.map((e) => e.n)) : null,
    top: [...places].sort((a, b) => a.n - b.n || String(a.start).localeCompare(String(b.start))).slice(0, 5).map((e) => ({ name: e.name, pos: e.pos, n: e.n, start: e.start, total: e.total })) };
}

/** every season of their career on this tour: [{ year, rounds, value, rank, of, byCat }] (ranks among the players with
 *  a third of the most rounds that season, 5 at least) */
function careerOf(data, tour) {
  const onT = (rd) => tour == null || (rd.tour || "") === tour;
  const years = [...new Set(data.me.rounds.filter((rd) => hasSG(rd) && onT(rd)).map(yrOf).filter((y) => /^\d{4}$/.test(y)))].sort();
  if (years.length < 2) return null;
  return years.map((y) => {
    const of = (rs) => rs.filter((rd) => hasSG(rd) && onT(rd) && yrOf(rd) === y);
    const mine = of(data.me.rounds);
    const others = data.field.filter((p) => p.key !== data.me.key).map((p) => of(p.rounds)).filter((rs) => rs.length);
    const most = Math.max(mine.length, ...others.map((rs) => rs.length)), need = Math.max(5, Math.round(most / 3));
    const v = mine.length ? mean(mine.map((rd) => sgOf(rd))) : null;
    const vals = others.filter((rs) => rs.length >= need).map((rs) => mean(rs.map((rd) => sgOf(rd))));
    const ranked = v != null && mine.length >= need && vals.length >= 10;
    return { year: y, rounds: mine.length, value: v, rank: ranked ? 1 + vals.filter((x) => x > v + 1e-9).length : null, of: ranked ? vals.length + 1 : null,
      byCat: Object.fromEntries(CATS.map((c) => [c, mine.length ? mean(mine.map((rd) => sgOf(rd, c))) : null])) };
  }).filter((s) => s.rounds);
}

/** their player type (the shape of their game: each part's tour percentile) and the best tour players with the same shape */
async function typeOfPlayer(data, R) {
  const { typeOf, typeById, toolsLine, levelOf } = await import("./playerTypes.js");
  const onT = (rd) => R.tour == null || (rd.tour || "") === R.tour;
  const pick = (rs) => rs.filter((rd) => hasSG(rd) && onT(rd) && yrOf(rd) === String(R.year));
  const minR = R.a.minRounds || 5;
  const players = data.field.map((p) => ({ key: p.key, label: plainName(p.label || p.name || p.key), rs: p.key === data.me.key ? R.mine : pick(p.rounds) })).filter((p) => p.rs.length >= minR || p.key === data.me.key);
  if (players.length < 20) return null;
  for (const p of players) { p.cat = Object.fromEntries(CATS.map((c) => [c, mean(p.rs.map((rd) => sgOf(rd, c)))])); p.tot = mean(p.rs.map((rd) => sgOf(rd))); }
  const pct = (c, v) => { const xs = players.map((p) => p.cat[c]).filter((x) => x != null); return xs.length > 1 ? (100 * xs.filter((x) => x < v).length) / (xs.length - 1) : 50; };
  for (const p of players) p.P = Object.fromEntries(CATS.map((c) => [c, pct(c, p.cat[c])]));
  const me = players.find((p) => p.key === data.me.key); if (!me) return null;
  const id = typeOf(me.P), T = typeById(id);
  const twins = players.filter((p) => p.key !== me.key && typeOf(p.P) === id).sort((a, b) => b.tot - a.tot).slice(0, 3).map((p) => ({ label: p.label, value: p.tot }));
  /* (update 1475) their level: SG: Total rank among these players (Elite top 10%, Established top half, Developing) */
  const rank = 1 + players.filter((p) => p.tot != null && me.tot != null && p.tot > me.tot).length;
  return { id, name: T?.n || id, rule: T?.rule || "", color: T?.c || null, P: me.P, twins, count: players.filter((p) => typeOf(p.P) === id).length, of: players.length,
    level: levelOf(rank, players.length), rank, tools: toolsLine(me.P), value: me.tot };
}

/** the practice they logged in the season: sessions and shots by part of the game, and its share against the strokes lost */
async function practiceOf(key, R) {
  const { loadPracticeFor } = await import("./practice/toStats.js");
  const rounds = (await loadPracticeFor(key)) || [];
  const inY = rounds.filter((rd) => String(rd.year) === String(R.year) || String(rd.year) === String(Number(R.year) + 1));
  if (!inY.length) return null;
  const shots = Object.fromEntries(CATS.map((c) => [c, 0]));
  for (const rd of inY) for (const s of rd.shots) if (shots[s.cat] != null) shots[s.cat] += s.w || 1;
  const total = CATS.reduce((t, c) => t + shots[c], 0); if (!total) return null;
  const days = new Set(inY.map((rd) => rd.date)).size;
  return { sessions: inY.length, days, shots, total, share: Object.fromEntries(CATS.map((c) => [c, shots[c] / total])), from: inY[0].date, to: inY.at(-1).date };
}

/** the goals set on the Goals page, each against where the season finished */
async function goalsOf(key, R) {
  const [{ db }, { doc, getDoc }] = await Promise.all([import("./firebase-init.js"), import("https://www.gstatic.com/firebasejs/12.12.1/firebase-firestore.js")]);
  const s = await getDoc(doc(db, "goals", key)); if (!s.exists()) return null;
  const skills = s.data()?.skills || {}, a = R.a, out = [];
  for (const [k, g] of Object.entries(skills)) {
    if (g?.value == null || !Number.isFinite(Number(g.value))) continue;
    let now = null, label = g.label || k;
    if (k === "TOTAL") { now = a.overall.value; label = "Strokes gained total"; }
    else if (CATS.includes(k)) { const c = a.byCat.find((x) => x.cat === k); now = c?.value ?? null; label = c?.name || label; }
    else { const [c, d] = k.split("|"); const gr = (a.groups || []).find((x) => x.cat === c && x.key === d && !x.withLie); now = gr?.perRound ?? null; label = gr?.title || label; }
    if (now == null) continue;
    out.push({ key: k, label: String(label).replace(/^SG:\s*/, ""), goal: Number(g.value), start: g.start ?? null, now, hit: now >= Number(g.value) - 1e-9 });
  }
  return out.length ? out : null;
}

/** next season's schedule, with their history at each event (strokes gained a round, best finish) */
async function nextSeasonOf(data, R, label, code) {
  const PI = await import("./playerInsights.js");
  const { list } = await PI.upcomingFor(R.tour ?? data.me.rounds.find((rd) => rd.tour)?.tour);
  if (!list?.length) return null;
  const mine = data.me.rounds.filter(hasSG), names = [...new Set(mine.map((rd) => evName(rd.event)))];
  const out = [];
  for (const e of list.slice(0, 60)) {
    const nm = PI.matchEventName(e.name, names); if (!nm) { out.push({ name: e.name, start: e.start, course: e.course || null, rounds: 0 }); continue; }
    const rs = mine.filter((rd) => evName(rd.event) === nm);
    const yrs = [...new Set(rs.map(yrOf))].sort();
    let best = null; for (const y of yrs) { const o = code ? PI.officialSync(nm, y, label, code) : null; const n = posNum(o?.pos); if (n && (!best || n < best.n)) best = { n, pos: o.pos, year: y }; }
    out.push({ name: e.name, start: e.start, course: e.course || null, rounds: rs.length, years: yrs.length, value: mean(rs.map((rd) => sgOf(rd))), best });
  }
  return { first: out[0] || null, played: out.filter((e) => e.rounds >= 4).sort((a, b) => b.value - a.value), all: out };
}

/** Loads every extra part (each on its own; the slow ones capped in time). → { results, prevResults, clutch, career, type, bio, practice, bag, goals, next } */
export async function deckExtras(data, R, who, onStep = () => {}) {
  const PI = await import("./playerInsights.js");
  const label = who.label, key = who.key, Y = String(R.year), P = String(Number(R.year) - 1);
  const tour = R.tour ?? [...data.me.rounds.reduce((m, rd) => m.set(rd.tour || "", (m.get(rd.tour || "") || 0) + 1), new Map())].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const code = PI.tourCodeOf(tour);
  const X = {};
  const part = async (name, step, f, ms = 20000) => { try { onStep(step); X[name] = (await withTimeout(f(), ms)) ?? null; } catch (e) { console.warn(`recap extra: ${name}`, e); X[name] = null; } };
  await part("career", "Every season of the career…", async () => careerOf(data, R.tour));
  await part("type", "The shape of their game…", () => typeOfPlayer(data, R));
  await part("results", "The official results…", async () => { if (!code) return null; await PI.ensureResults(code, [Y, P]); X.prevResults = resultsOf(PI.playerEvents(code, P, label)); return resultsOf(PI.playerEvents(code, Y, label)); });
  await part("bio", "The bio…", async () => { await PI.ensureBios(); return PI.bioSync(label) || null; });
  await part("practice", "The practice logged…", () => practiceOf(key, R));
  await part("bag", "What’s in the bag…", async () => (await import("./witbData.js")).tourBag(key, label, data.me.rounds));
  await part("goals", "The goals set…", () => goalsOf(key, R));
  await part("next", "Next season’s schedule…", () => nextSeasonOf(data, R, label, code));
  await part("clutch", "How they played in contention…", async () => {
    if (!code) return null;
    /* (update 1439) only the events they played (their scorecards and their fields'), not the whole season's: a phone ran out of memory */
    const theirs = PI.playerEvents(code, Y, label).map((e) => e.name);
    if (!theirs.length) return null;
    const [M, evs] = await Promise.all([import("./clutch.js"), PI.clutchEvents([code], [Y], { only: (nm, y) => y === Y && !!PI.matchEventName(nm, theirs) })]);
    const k = PI.nameKey(String(label).replace(/\s*\([^)]*\)\s*$/, ""));
    const o = [...M.clutchFrom(evs).values()].find((x) => PI.nameKey(x.name) === k);
    if (!o) return null;
    return { contN: o.contN, contWins: o.contWins, clutch: o.clutchRaw, usual: o.usual, contGain: o.contGain, leads: o.leads || 0, leadWins: o.leadWins || 0, fgN: o.fgN || 0, f9N: o.f9N || 0, label: o.label || null, cont: (o.cont || []).map((c) => ({ ev: c.ev, back: c.back, pos: c.pos, won: c.won, gain: c.gain })) };
  }, 45000);
  return X;
}
