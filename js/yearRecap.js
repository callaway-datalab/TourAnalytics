// (update 1387) Year-End Recap (the admin): one player's season, worked out from the site's own data for the premium recap
// pages (views/yearRecap.js). The numbers come from the same engine as the PDF report (analyzePerformance: strokes gained,
// ranks and Tour Avg among the same players, the stats, by product), plus what the recap adds: strokes gained by putt
// break, slope and lie, every switch of equipment with the numbers before and after it, and how the holes played when the
// player did what Cal's Way said against when they didn't (from the course maps' shots and Cal's targets).
import { analyzePerformance, loadSource, loadFullField, reportDefaults } from "./reportGen.js";
import { getState } from "./auth.js";
import { CATEGORIES, gearInfo, statDef, distLead } from "./sg.js";
import { formN } from "./defs.js";

export const CAT_NAME = Object.fromEntries(CATEGORIES.map(([k, l]) => [k, l]));
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const day = (d) => { const t = Date.parse(d); return Number.isFinite(t) ? t : null; };
export const yrOf = (rd) => String(rd.year || String(rd.date || "").slice(0, 4));
const hasSG = (rd) => (rd.has ? rd.has.has("sg") : rd.shots.length > 0);

/** The player's rounds and everyone they're compared with (every player's own rows when the admin's device can hold them,
 *  so ranks go down to each distance and lie), as the Stats page's report loads them. → data or null (no rounds). */
export async function loadRecapData(key, label, onStep = () => {}) {
  onStep("Loading the rounds…");
  const data = await loadSource("tour", key, label, { detail: true });
  if (!data || !data.me.rounds.length) return null;
  let field = data.field;
  if (data.datasetId && getState().isAdmin && data.field.some((p) => p.summaryOnly) && !(await import("./fieldCache.js")).isLiteDevice()) {
    onStep("Loading every player’s rounds…");
    const full = await loadFullField(data.datasetId, data.field, data.me, data.idx).catch(() => null);
    if (full) field = full.some((p) => p.key === key) ? full.map((p) => (p.key === key ? data.me : p)) : [data.me, ...full];
  }
  const sgRounds = data.me.rounds.filter(hasSG);
  const years = [...new Set(sgRounds.map(yrOf).filter((y) => /^\d{4}$/.test(y)))].sort().reverse();
  return { ...data, field, years, defaults: reportDefaults(sgRounds) };
}
/** The tours the player played in a season, most rounds first: [{ tour, rounds }] */
export function toursIn(data, year) {
  const m = new Map();
  for (const rd of data.me.rounds) if (hasSG(rd) && yrOf(rd) === String(year)) m.set(rd.tour || "", (m.get(rd.tour || "") || 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]).map(([tour, rounds]) => ({ tour, rounds }));
}

/* ------------------------------------------------ small helpers ------------------------------------------------ */
const lieName = (l) => { const q = String(l || "").toLowerCase(); return q.includes("fairway") || q.includes("fringe") ? "Fairway" : q.includes("rough") ? "Rough" : q.includes("bunker") || q.includes("sand") ? "Bunker" : q.includes("recovery") || q.includes("tree") ? "Recovery" : q ? "Other" : null; };
const brkKey = (v) => String(v || "").toLowerCase().replace(/[^a-z0-9]/g, "");
/** "Uphill-R2L" → { slope: "Uphill", dir: "Right to left", label: "Uphill, right to left" } */
export function breakParts(v) {
  const q = brkKey(v);
  const slope = q.includes("uphill") || q.startsWith("up") ? "Uphill" : q.includes("downhill") || q.startsWith("down") ? "Downhill" : q.includes("level") || q.includes("flat") ? "Level" : null;
  const dir = /r2l|righttoleft|rtl/.test(q) ? "Right to left" : /l2r|lefttoright|ltr/.test(q) ? "Left to right" : /straight|nobreak|none/.test(q) ? "Straight" : /double/.test(q) ? "Double breaking" : null;
  const label = [slope, dir ? (slope ? dir.toLowerCase() : dir) : null].filter(Boolean).join(", ") || String(v);
  return { slope, dir, label };
}
const byDist = (a, b) => (distLead(a) ?? 0) - (distLead(b) ?? 0) || String(a).localeCompare(String(b));
const isFt = (s) => /ft|feet|'/i.test(String(s));

/* ------------------------------------------------ the recap ------------------------------------------------ */
/** Everything the recap pages show, for one season (and tour: null = every tour together). → recap, or null (no rounds). */
export function buildRecap(data, { year, tour = null }) {
  const cats = CATEGORIES.map(([k]) => k);
  const a = analyzePerformance(data.me, data.field, { years: [String(year)], tour, cats, byProduct: true, idx: data.idx });
  if (!a.overall.rounds) return null;
  const onTour = (rd) => tour == null || (rd.tour || "") === tour;
  const pick = (rs) => (rs || []).filter((rd) => hasSG(rd) && onTour(rd) && yrOf(rd) === String(year)).sort((p, q) => (day(p.date) ?? 0) - (day(q.date) ?? 0));
  const mine = pick(data.me.rounds);
  const others = a.detail ? data.field.filter((p) => p.key !== data.me.key).map((p) => ({ key: p.key, rounds: pick(p.rounds) })).filter((p) => p.rounds.length >= a.minRounds) : [];

  const sg2 = (v) => (Math.round(v * 100) / 100).toFixed(2); // (update 1397) a strokes-gained value as shown
  // strokes gained a round on the shots that pass keep: the player's, the other players' average and their rank (players with
  // at least 3 such shots, as the report's skills count them)
  const sgOn = (keep) => {
    const of = (rs) => { let sg = 0, n = 0; for (const rd of rs) for (const s of rd.shots) if (keep(s)) { sg += s.sg; n += s.w || 1; } return { per: rs.length ? sg / rs.length : null, n }; };
    const me = of(mine);
    const vals = others.map((p) => of(p.rounds)).filter((x) => x.n >= 3 && x.per != null).map((x) => x.per);
    const all = [...vals, me.per].sort((p, q) => q - p);
    return { value: me.per, shots: me.n, fieldAvg: vals.length ? mean(vals) : null, rank: vals.length && me.n ? 1 + all.filter((y) => y > me.per && sg2(y) !== sg2(me.per)).length : null, /* (update 1397: the same shown value shares a rank) */ of: vals.length ? all.length : null };
  };

  // each category by the data's own distance buckets (every distance the player has, in order)
  const distRows = (cat) => a.groups.filter((g) => g.cat === cat && !g.withLie).sort((p, q) => byDist(p.key, q.key))
    .map((g) => ({ label: g.key, shots: g.shots, value: g.perRound, fieldAvg: g.fieldAvg, rank: g.rank, of: g.of }));
  const lieRows = (cat) => {
    const lies = [...new Set(mine.flatMap((rd) => rd.shots.filter((s) => s.cat === cat).map((s) => lieName(s.lie)).filter(Boolean)))];
    const order = ["Fairway", "Rough", "Bunker", "Recovery", "Other"];
    return lies.sort((p, q) => order.indexOf(p) - order.indexOf(q)).map((l) => ({ label: l, ...sgOn((s) => s.cat === cat && lieName(s.lie) === l) })).filter((r) => r.shots >= 3);
  };
  // around the green: strokes gained a round in each distance from each lie
  const argMatrix = (() => {
    const dists = [...new Set(a.groups.filter((g) => g.cat === "ARG" && !g.withLie).map((g) => g.key))].sort(byDist);
    const lies = lieRows("ARG").map((r) => r.label);
    if (!dists.length || !lies.length) return null;
    const cell = (d, l) => { const r = sgOn((s) => s.cat === "ARG" && String(s.dist) === d && lieName(s.lie) === l); return r.shots ? r : null; };
    return { dists, lies, cells: dists.map((d) => lies.map((l) => cell(d, l))), totals: lies.map((l) => sgOn((s) => s.cat === "ARG" && lieName(s.lie) === l)) };
  })();
  // putting by break (each break in the data), by slope and by direction
  const putts = mine.flatMap((rd) => rd.shots.filter((s) => s.cat === "PUTT" && s.brk));
  const breaks = (() => {
    if (!putts.length) return null;
    const vals = [...new Set(putts.map((s) => s.brk))];
    const rowsOf = (list, keyOf) => list.map((v) => ({ label: v, ...sgOn((s) => s.cat === "PUTT" && s.brk && keyOf(s.brk) === v) })).filter((r) => r.shots >= 3).sort((p, q) => q.shots - p.shots);
    const each = rowsOf(vals.map((v) => brkKey(v)), (b) => brkKey(b)).map((r) => ({ ...r, label: breakParts(vals.find((v) => brkKey(v) === r.label)).label }));
    const slopes = rowsOf([...new Set(putts.map((s) => breakParts(s.brk).slope).filter(Boolean))], (b) => breakParts(b).slope);
    const dirs = rowsOf([...new Set(putts.map((s) => breakParts(s.brk).dir).filter(Boolean))], (b) => breakParts(b).dir);
    return { each, slopes, dirs };
  })();

  // the rolling form line: the Stats page's form window (12 rounds; the DP World Tour 3 events)
  const ser = a.formSeries || a.series, win = Math.max(2, Math.min(formN(a.rollByEvent), ser.length));
  const rolling = ser.length >= win ? ser.slice(win - 1).map((q, i) => ({ date: q.date, value: mean(ser.slice(i, i + win).map((x) => x.value)) })) : [];

  // every event: strokes gained a round, its best and worst part of the game
  const events = (() => {
    const m = new Map();
    for (const q of a.series) { const k = `${q.event || q.date}|${q.year}`; (m.get(k) || m.set(k, []).get(k)).push(q); }
    return [...m.values()].map((g) => {
      const byC = cats.map((k) => [k, mean(g.map((q) => q.byCat[k] ?? 0))]).sort((p, q) => q[1] - p[1]);
      return { event: g[0].event || "", date: g.at(-1).date, rounds: g.length, value: mean(g.map((q) => q.value)), best: byC[0], worst: byC.at(-1) };
    });
  })();

  return { a, year: String(year), tour, me: a.me, mine, rounds: mine.length, events, rolling, win,
    skills: Object.fromEntries(cats.map((k) => [k, distRows(k)])), lies: { APP: lieRows("APP"), ARG: lieRows("ARG"), OTT: lieRows("OTT") }, argMatrix, breaks,
    changes: equipmentChanges(mine), from: mine[0]?.date, to: mine.at(-1)?.date };
}

/* ------------------------------------------------ equipment changes ------------------------------------------------ */
const KIND_CAT = { Driver: "OTT", "Non-Driver": "OTT", "Non-Driver Iron": "OTT", "Fairway Wood": "APP", Hybrid: "APP", Iron: "APP", Wedge: "ARG", Putter: "PUTT", Ball: null };
const KIND_STATS = { Driver: ["ballSpeed", "launchAngle", "backSpin", "apex", "drive", "fwy"], "Non-Driver": ["ballSpeed", "launchAngle", "backSpin", "drive", "fwy"], "Non-Driver Iron": ["ballSpeed", "launchAngle", "backSpin", "drive", "fwy"],
  "Fairway Wood": ["hitGreen", "prox"], Hybrid: ["hitGreen", "prox"], Iron: ["hitGreen", "prox"], Wedge: ["hitGreen", "prox", "ud"], Putter: ["make", "goodLag", "threePutt"], Ball: ["ballSpeed", "backSpin", "drive"] };
/** Every time the player put a new model in the bag this season: the model used most at each event, kind by kind (an event
 *  with another model between two events with the same one is left as it was); a switch counts when the old model had 2 rounds
 *  or more before it and the new one 2 or more after. Each with the rounds before and after, strokes gained a round with that
 *  club and the stats recorded with it. */
export function equipmentChanges(mine) {
  const valsOf = (s) => [s.gear, s.ball ? `Ball|${s.ball}` : null].filter(Boolean);
  const evs = [];
  for (const rd of mine) { const k = `${rd.event || rd.date}|${yrOf(rd)}`, last = evs.at(-1); if (last && last.k === k) last.rds.push(rd); else evs.push({ k, rds: [rd] }); }
  for (const e of evs) {
    const m = new Map();
    for (const rd of e.rds) for (const s of rd.shots) for (const v of valsOf(s)) m.set(v, (m.get(v) || 0) + (s.w || 1));
    e.top = new Map();
    for (const [v, n] of m) { const k = gearInfo(v).kind; if (!e.top.has(k) || n > e.top.get(k)[1]) e.top.set(k, [v, n]); }
  }
  const kinds = [...new Set(evs.flatMap((e) => [...e.top.keys()]))];
  const out = [];
  for (const kind of kinds) {
    const seq = evs.filter((e) => e.top.has(kind)).map((e) => ({ rds: e.rds, v: e.top.get(kind)[0] }));
    for (let i = 1; i + 1 < seq.length; i++) if (seq[i].v !== seq[i - 1].v && seq[i - 1].v === seq[i + 1].v) seq[i] = { ...seq[i], v: seq[i - 1].v };
    const runs = [];
    for (const x of seq) { const last = runs.at(-1); if (last && last.v === x.v) last.rds.push(...x.rds); else runs.push({ v: x.v, rds: [...x.rds] }); }
    for (let i = 1; i < runs.length; i++) {
      const b = runs[i - 1], f = runs[i];
      if (b.rds.length < 2 || f.rds.length < 2) continue;
      out.push({ kind, cat: KIND_CAT[kind] ?? null, from: b.v, to: f.v, fromName: nameOf(b.v), toName: nameOf(f.v), date: f.rds[0].date, event: f.rds[0].event,
        before: segment(b.rds, b.v, kind), after: segment(f.rds, f.v, kind) });
    }
  }
  return out.sort((p, q) => (day(p.date) ?? 0) - (day(q.date) ?? 0));
}
const nameOf = (v) => { const g = gearInfo(v); return `${g.brand} ${g.model}`.trim(); };
function segment(rds, v, kind) {
  const cat = KIND_CAT[kind] ?? null, ball = kind === "Ball";
  const mine = (x) => (ball ? (x.ball && `Ball|${x.ball}` === v) : x.gear === v);
  let sg = 0, catSg = 0;
  for (const rd of rds) for (const s of rd.shots) { if (mine(s) && (!cat || s.cat === cat)) sg += s.sg; if (!cat || s.cat === cat) catSg += s.sg; }
  const stats = (KIND_STATS[kind] || []).map((k) => {
    let t = 0, w = 0;
    for (const rd of rds) for (const o of rd.obs || []) if (o.k === k && mine(o) && Number.isFinite(o.v)) { t += o.v * (o.w || 1); w += o.w || 1; }
    return w ? { key: k, def: statDef(k), value: t / w } : null;
  }).filter(Boolean);
  return { rounds: rds.length, sg: sg / rds.length, catSg: catSg / rds.length, stats, first: rds[0].date, last: rds.at(-1).date };
}

/* ------------------------------------------------ Cal's Way: followed or not ------------------------------------------------ */
const inShape = (x, y, [cx, cy, r, , hull]) => {
  if (hull?.length >= 3) { let inside = false; for (let i = 0, j = hull.length - 1; i < hull.length; j = i++) { const [xi, yi] = hull[i], [xj, yj] = hull[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside; } return inside; }
  return Math.hypot(x - cx, y - cy) <= r;
};
const plainCall = (t) => String(t || "").replace(/\s*\([^)]*\)/g, "").replace(/^(Approach|Surprise|Off the tee):\s*/i, "").split(/(?<=\.)\s/)[0].trim();
/**
 * Every hole the player played this season on a course with strategy maps, judged against Cal's Way for its pin: the tee shot
 * (par 4s and 5s) finished inside Cal's Aim and out of Avoid; on a par 5 with a lay-up spot, the second shot finished in it;
 * and an approach that missed the green within 30 yds finished in Cal's best miss. Followed exactly = every call that applied
 * on the hole was met. A hole with no call that applied isn't counted. → { holes: [...], courses } or null (no maps).
 */
export async function calPlan(key, year, onStep = () => {}) {
  const [{ listHeatCourses, heatData, withMerges }, { playerTrails }, { readFor }] = await Promise.all([import("./courseHeat.js"), import("./courseShots.js"), import("./calRead.js")]);
  const metas = (await listHeatCourses()).filter((m) => m.players?.[key]?.c);
  const holes = [];
  let i = 0, used = 0;
  for (const meta of metas) {
    onStep(`Checking Cal’s Way: ${meta.name || "course"} (${++i} of ${metas.length})…`);
    const trails = ((await playerTrails(meta, key).catch(() => null)) || []).filter((t) => String(t.y) === String(year) && t.s != null);
    if (!trails.length) continue;
    let data; try { data = withMerges(meta, await heatData(meta)); } catch { continue; }
    if (!data?.insights?.holes) continue;
    used++;
    for (const t of trails) {
      const H = data.holes?.[t.h], par = Number(t.par || H?.par) || null;
      const ids = [t.p, ...(meta.pinMerges || []).filter((m) => String(m.hole) === String(t.h) && (m.of || []).includes(t.p)).map((m) => m.id)];
      const read = readFor(data.insights.holes[t.h]?.strategy, ids);
      if (!read?.r?.items?.length || !par) continue;
      const qs = [...t.shots].sort((p, q) => p[0] - q[0]);
      const endOf = (stroke) => qs.find((q) => q[0] === stroke + 1) || null; // where that shot finished: the next one's spot
      const shapes = (k, tone) => read.r.items.filter((it) => it.k === k).flatMap((it) => (it.at || []).filter((s) => s[3] === tone).map((s) => ({ s, it })));
      const calls = [];
      // the tee shot
      if (par >= 4) {
        const aim = shapes("tee", "good"), avoid = shapes("tee", "bad"), e = endOf(1);
        if (e && (aim.length || avoid.length)) calls.push({ k: "tee", ok: (aim.length ? aim.some(({ s }) => inShape(e[1], e[2], s)) : true) && !avoid.some(({ s }) => inShape(e[1], e[2], s)), text: plainCall((aim[0] || avoid[0]).it.t) });
      }
      // a par 5's lay-up spot
      if (par >= 5) {
        const lay = shapes("layup", "good"), e = endOf(2);
        if (lay.length && e && e[3] !== 4) calls.push({ k: "layup", ok: lay.some(({ s }) => inShape(e[1], e[2], s)), text: plainCall(lay[0].it.t) });
      }
      // a missed green within 30 yds: in the best miss?
      const best = shapes("miss", "good");
      if (best.length) {
        const appIx = qs.findIndex((q) => (par === 3 ? q[0] === 1 : q[0] >= 2) && q[3] !== 4 && (q[4] == null || q[4] > 30));
        const e = appIx >= 0 ? qs[appIx + 1] : null;
        if (e && e[3] !== 4 && e[3] !== 5 && e[4] != null && e[4] <= 30) calls.push({ k: "miss", ok: best.some(({ s }) => inShape(e[1], e[2], s)), text: plainCall(best[0].it.t) });
      }
      if (!calls.length) continue;
      holes.push({ course: meta.name || "", courseId: meta.id, hole: Number(t.h), pin: t.p, par, round: t.r, score: Number(t.s), followed: calls.every((c) => c.ok), calls });
    }
  }
  return metas.length ? { holes, courses: used } : null;
}
/** The holes, summed up: followed against not, by par, and the same hole played both ways (best examples first). */
export function calSummary(holes) {
  if (!holes?.length) return null;
  const sum = (list) => ({ n: list.length, toPar: mean(list.map((h) => h.score)), birdie: list.length ? list.filter((h) => h.score <= -1).length / list.length : null, bogey: list.length ? list.filter((h) => h.score >= 1).length / list.length : null });
  const yes = holes.filter((h) => h.followed), no = holes.filter((h) => !h.followed);
  const byPar = [3, 4, 5].map((p) => ({ par: p, yes: sum(yes.filter((h) => h.par === p)), no: sum(no.filter((h) => h.par === p)) })).filter((r) => r.yes.n + r.no.n);
  const m = new Map();
  for (const h of holes) { const k = `${h.courseId}|${h.hole}`; (m.get(k) || m.set(k, []).get(k)).push(h); }
  const examples = [...m.values()].map((list) => ({ course: list[0].course, hole: list[0].hole, par: list[0].par, call: list.find((h) => !h.followed)?.calls.find((c) => !c.ok)?.text || list[0].calls[0].text,
    yes: sum(list.filter((h) => h.followed)), no: sum(list.filter((h) => !h.followed)) }))
    .filter((x) => x.yes.n && x.no.n).sort((p, q) => (q.no.toPar - q.yes.toPar) * Math.min(q.yes.n, q.no.n) - (p.no.toPar - p.yes.toPar) * Math.min(p.yes.n, p.no.n));
  const all = sum(holes), y = sum(yes), n = sum(no);
  return { all, yes: y, no: n, gap: y.n && n.n ? n.toPar - y.toPar : null, byPar, examples, share: holes.length ? yes.length / holes.length : null };
}
export { isFt };
