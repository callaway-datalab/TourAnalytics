/*
 * (update 1200) Course Insights' and the course report's numbers, shared:
 *   parScoring(I)               the field's scoring on each type of hole (par 3s, 4s, 5s)
 *   holeCalls(I, H, pinName)    every hole: its group (Attack / Play it straight / Hold back), the one call that matters most, and its facts
 *   strategyScores(I, meta, data)  each player's strategy score: how close their approach distances here are to the optimal for the pins they played
 * Plain data only (no page parts).
 */
import { withMerges, pinsOn } from "./courseHeat.js";
import { readFor } from "./calRead.js";
import { APP_R } from "./courseShots.js";

const pc = (v) => `${Math.round(v * 100)}%`;
const p2 = (v) => (Math.abs(v) < 0.005 ? "0.00" : `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`);
export { AGG_GROUPS as GROUPS } from "./aggPlan.js"; /* (the same groups as Home: within 10 either way is Play it straight) */
import { AGG_GROUPS } from "./aggPlan.js";

/** The field's holes with enough plays: { h, par, n, avg (to par), b (birdie+), e (eagle+), g (bogey+), d2 (double+), f (b - g) } */
export function fieldHoles(I) {
  return Object.entries(I?.holes || {}).map(([h, X]) => { const f = X.field || {}, n = f.n || 0; if (n < 20) return null;
    const b = ((f.e || 0) + (f.b || 0)) / n, g = (f.g || 0) / n;
    return { h: Number(h), par: X.par, n, avg: f.sum / n, b, e: (f.e || 0) / n, g, d2: (X.dbl?.[0] || 0) / n, f: b - g }; }).filter(Boolean).sort((a, b) => a.h - b.h);
}

/** Par 3s, 4s and 5s: how many, the field's strokes to par a round across them, birdie+ and bogey+ shares; and the headline. */
export function parScoring(I) {
  const hs = fieldHoles(I);
  if (hs.length < 9) return null;
  const rows = [3, 4, 5].map((pp) => { const xs = hs.filter((o) => o.par === pp); if (!xs.length) return null; const av = (k) => xs.reduce((t, o) => t + o[k], 0) / xs.length;
    return { pp, n: xs.length, toPar: xs.reduce((t, o) => t + o.avg, 0), perHole: av("avg"), b: av("b"), e: av("e"), g: av("g"), d2: av("d2"), f: av("f"), up: xs.filter((o) => o.f > 0.02).length }; }).filter(Boolean);
  const best = [...rows].sort((a, b) => a.perHole - b.perHole)[0], worst = [...rows].sort((a, b) => b.perHole - a.perHole)[0];
  const nm = (r) => `par ${r.pp}${r.n === 1 ? "" : "s"}`;
  const title = best.up === best.n && best.n > 1 ? `The ${nm(best)}: all ${best.n} lean birdie` : best.up > 0 ? `The ${nm(best)} are where the scoring is` : `Par is a good score everywhere`;
  return { rows, title, best, worst, total: hs.reduce((t, o) => t + o.avg, 0) };
}

/** Each hole's group, its call (the one thing that matters most) and its facts, strongest first. */
export function holeCalls(I, H, pinName = null) {
  const hs = fieldHoles(I), byH = new Map(H.map((x) => [x.h, x]));
  if (!hs.length) return null;
  const hardest = [...hs].sort((a, b) => b.avg - a.avg)[0];
  /* missing the green (and the fairway) costs something on every hole: a hole's call is about how much more it costs here than on the course's typical hole */
  const med = (xs) => { const v = xs.filter((x) => x != null).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : 0; };
  const girMed = med(H.map((x) => x.gir)), fwyMed = med(H.filter((x) => x.par >= 4).map((x) => x.fwy));
  const out = hs.map((o) => {
    const x = byH.get(o.h) || {}, X = I.holes[o.h] || {}, facts = [];
    /* going for it on a par 5 (or a short par 4): lay-up average less go-for-it average */
    const g = X.go?.go, l = X.go?.lay;
    if (o.par >= 5 && g && l && g[0] >= 10 && l[0] >= 10) { const d = l[1] / l[0] - g[1] / g[0]; facts.push({ k: "go", w: Math.abs(d), t: d > 0 ? "Go for it in two" : "Lay up", v: -Math.abs(d), vt: `−${Math.abs(d).toFixed(2)}`, good: true }); }
    if (x.fwy != null && x.fwy >= 0.08 && x.fwy - fwyMed >= 0.05) facts.push({ k: "fwy", w: x.fwy - fwyMed, t: "Find the fairway", vt: `miss costs ${x.fwy.toFixed(2)}`, chip: ["Fairway miss", `+${x.fwy.toFixed(2)}`] });
    if (x.gir != null && x.gir - girMed >= 0.1) facts.push({ k: "gir", w: x.gir - girMed, t: "Hit the green", vt: `miss costs ${x.gir.toFixed(2)}`, chip: ["Green miss", `+${x.gir.toFixed(2)}`] });
    if (x.miss && x.miss.by >= 0.08) { const ok = x.miss.worse === "left" ? "right" : "left"; facts.push({ k: "tee", w: x.miss.by, t: `Miss ${ok} off the tee, not ${x.miss.worse}`, vt: `+${x.miss.by.toFixed(2)}`, chip: [`Tee: miss ${ok}`, `+${x.miss.by.toFixed(2)}`] }); }
    /* the green's worst miss against its best, the pin where it matters most (Cal's read) */
    let gm = null;
    for (const [pid, R] of Object.entries(X.strategy || {})) { if (pid === "*" || !R?.items) continue;
      const bI = R.items.find((it) => it.h === "Best miss"), wI = R.items.find((it) => it.h === "Worst miss"); if (!bI || !wI) continue;
      const bm = /miss the green, miss (.+?): ([\d.]+) \((?:only )?(\d+) samples?\)/.exec(bI.t || ""), wm = /Worst: (.+?) \(([\d.]+), (?:only )?(\d+) samples?\)/.exec(wI.t || ""); if (!bm || !wm) continue;
      const sp = Number(wm[2]) - Number(bm[2]); if (Number(wm[3]) >= 8 && sp >= 0.15 && (!gm || sp > gm.sp)) gm = { sp, best: bm[1], worst: wm[1], pid }; }
    if (gm) { const pn = pinName ? pinName(o.h, gm.pid) : null; facts.push({ k: "green", w: gm.sp * 0.8, t: `Miss the green ${gm.best}, not ${gm.worst}`, vt: `+${gm.sp.toFixed(2)}`, pin: pn, chip: [`Green: miss ${gm.best}`, `+${gm.sp.toFixed(2)}`] }); }
    /* where the Top 10 gain most */
    const t = X.top || {}, tn = t.n || 0, rn = (X.field?.n || 0) - tn;
    if (tn >= 10 && rn >= 30) { const d = t.sum / tn - ((X.field.sum || 0) - t.sum) / rn; if (d <= -0.15) facts.push({ k: "top", w: Math.abs(d) * 0.7, t: "Top 10 gain most here", vt: `${Math.abs(d).toFixed(2)} a play`, chip: ["Top 10 edge", Math.abs(d).toFixed(2)] }); }
    facts.sort((a, b) => b.w - a.w);
    const blow = o.d2 >= 0.06;
    const call = blow ? { t: `⚠ ${pc(o.d2)} doubles`, vt: facts[0] ? facts[0].t.toLowerCase() : "take the safe line" }
      : o.h === hardest.h && (!facts[0] || facts[0].w < 0.15) ? { t: "Hardest hole", vt: `${p2(o.avg)} to par` }
      : facts[0] ? { t: facts[0].t, vt: facts[0].vt } : { t: o.f >= 0.1 ? "A birdie chance" : o.f <= -0.05 ? "Par is a good score" : "Middle of the green", vt: "" };
    const grp = AGG_GROUPS.find(([, , , test]) => test(o.f))[0];
    return { ...o, yds: x.yds || null, grp, blow, call, facts: facts.slice(0, 3), me: x.me, top: x.top, field: x.field };
  });
  const by = [...out].sort((a, b) => b.f - a.f), hi = by[0], lo = by.at(-1), blows = out.filter((o) => o.blow).sort((a, b) => b.d2 - a.d2);
  const back = [lo, ...blows.filter((o) => o.h !== lo.h)].slice(0, 2).map((o) => o.h);
  const title = `Attack ${hi.h}, hold back on ${back.length > 1 ? `${back[0]} and ${back[1]}` : back[0]}`;
  return { holes: out, title };
}

/* ---------------- the strategy score ---------------- */
const ydB = (d) => (d < 50 ? "30-50 yds" : d < 100 ? "50-100 yds" : d < 120 ? "100-120 yds" : d < 140 ? "120-140 yds" : d < 160 ? "140-160 yds" : d < 180 ? "160-180 yds" : d < 200 ? "180-200 yds" : d < 220 ? "200-220 yds" : ">220 yds");
const mid = (q) => (q && q.length ? q[Math.floor(q.length / 2)] : null);
/** The optimal approach shots of one play of a hole to a pin (off Cal's Aim): a vector over APP_R (a par 5 can have two). */
function optOf(I, Hs, D, h, id) {
  const v = APP_R.map(() => 0), add = (d) => { if (d != null && d >= 30) v[APP_R.indexOf(ydB(d))] += 1; };
  const P = D.holes?.[h]?.pins?.[id]; if (!P || P.x == null) return null;
  if (Hs.par === 3) { if (!Hs.y) return null; add(Hs.y); return v; }
  const rd = readFor(I.holes?.[h]?.strategy || {}, P.merged || [id]), aim = (rd?.r?.items || []).find((it) => /^Aim$/.test(it.h || "") && it.at?.[0])?.at[0];
  const d = aim ? Math.hypot(aim[0] - P.x, aim[1] - P.y) / Hs.ppy : mid(Hs.rem);
  if (d == null) return null;
  add(d);
  if (Hs.par >= 5 && d > (Hs.goMax ?? 260)) add(mid(Hs.lay));
  return v.some((x) => x > 0) ? v : null;
}
const memo = new WeakMap();
/** Every player's strategy score here (20+ approach shots on holes with an optimal): best first. null when the course isn't rebuilt yet. */
export function strategyScores(I, meta, data) {
  const sim = meta?.fit?.sim || I?.fit?.sim;
  if (!I?.appR || !I?.pinOf || !sim?.holes || !data) return null;
  const key = `${JSON.stringify(meta?.pinMerges || [])}|${JSON.stringify(meta?.pinOff || meta?.pinsOff || "")}`, hit = memo.get(I);
  if (hit && hit.key === key) return hit.val;
  const D = withMerges(meta, data);
  /* each hole: every shown pin's optimal, the raw pins mapped to them, and the hole's average (pins shared equally) */
  const HO = {};
  for (const [h, Hs] of Object.entries(sim.holes)) {
    if (!Hs.par || !Hs.ppy) continue;
    const pins = pinsOn(meta, D, h), by = {}, raw = {};
    for (const id of pins) { const o = optOf(I, Hs, D, h, id); if (!o) continue; by[id] = o; for (const r of D.holes[h].pins[id].merged || [id]) raw[String(r)] = id; }
    const vs = Object.values(by); if (!vs.length) continue;
    HO[h] = { by, raw, avg: APP_R.map((_, i) => vs.reduce((t, v) => t + v[i], 0) / vs.length) };
  }
  const out = [];
  for (const [k, P] of Object.entries(I.appR)) {
    const A = APP_R.map(() => 0), E = APP_R.map(() => 0), HA = {}; /* (update 1200) and hole by hole */
    for (const [rk, s] of Object.entries(P.r || {})) {
      for (let i = 0; i * 2 < s.length; i++) {
        const h = String(i + 1), c = s.slice(i * 2, i * 2 + 2); if (c === ".." || !c) continue;
        const ho = HO[h]; if (!ho) continue;
        const rp = I.pinOf[`${rk}|${h}`], o = (rp != null && ho.by[ho.raw[String(rp)]]) || ho.avg;
        const hh = HA[h] || (HA[h] = { n: 0, a: APP_R.map(() => 0), e: APP_R.map(() => 0) }); hh.n++;
        for (const ch of c) if (ch !== ".") { A[Number(ch)]++; hh.a[Number(ch)]++; }
        o.forEach((x, j) => { E[j] += x; hh.e[j] += x; });
      }
    }
    const nA = A.reduce((t, x) => t + x, 0), nE = E.reduce((t, x) => t + x, 0);
    if (nA < 20 || !nE) continue;
    const a = A.map((x) => x / nA), e = E.map((x) => x / nE);
    out.push({ key: k, nm: P.nm || k, n: nA, a, e, score: Math.round(100 * a.reduce((t, x, j) => t + Math.min(x, e[j]), 0)), holes: HA });
  }
  out.sort((x, y) => y.score - x.score || y.n - x.n);
  out.forEach((x, i) => { x.rank = i + 1; });
  /* the field: every approach shot together, against the optimal for the pins played */
  const fa = APP_R.map((_, j) => out.reduce((t, x) => t + x.a[j] * x.n, 0)), fe = APP_R.map((_, j) => out.reduce((t, x) => t + x.e[j] * x.n, 0)), nf = fa.reduce((t, x) => t + x, 0);
  const fH = {}; for (const x of out) for (const [h, o] of Object.entries(x.holes)) { const f = fH[h] || (fH[h] = { n: 0, a: APP_R.map(() => 0), e: APP_R.map(() => 0) }); f.n += o.n; o.a.forEach((v, j) => { f.a[j] += v; f.e[j] += o.e[j]; }); }
  const val = { list: out, field: nf ? { holes: fH, a: fa.map((x) => x / nf), e: fe.map((x) => x / nf), avg: Math.round(out.reduce((t, x) => t + x.score, 0) / Math.max(1, out.length)) } : null, R: APP_R };
  memo.set(I, { key, val });
  return val;
}
/* the middle of each approach range (yds), for the average distance in */
const MID = [40, 75, 110, 130, 150, 170, 190, 210, 235];
/** (update 1200) The holes where a player's approach distances differed most from the optimal for the pins they played:
 *  [{ h, par, n (rounds), match (0-1), dA, dE (average yds in, as played and optimal), d (dA - dE), top, topE (the most common ranges) }] */
export function holeGaps(x, sim, n = 5, minRounds = 3) {
  const out = [];
  for (const [h, o] of Object.entries(x?.holes || {})) {
    const na = o.a.reduce((t, v) => t + v, 0), ne = o.e.reduce((t, v) => t + v, 0); if (o.n < minRounds || !na || !ne) continue;
    const a = o.a.map((v) => v / na), e = o.e.map((v) => v / ne), match = a.reduce((t, v, j) => t + Math.min(v, e[j]), 0);
    const dA = a.reduce((t, v, j) => t + v * MID[j], 0), dE = e.reduce((t, v, j) => t + v * MID[j], 0), ix = (v) => v.indexOf(Math.max(...v));
    out.push({ h: Number(h), par: sim?.holes?.[h]?.par || null, n: o.n, match, dA, dE, d: dA - dE, top: APP_R[ix(a)], topE: APP_R[ix(e)] });
  }
  return out.sort((p, q) => p.match - q.match || Math.abs(q.d) - Math.abs(p.d)).slice(0, n);
}
/** The 3 biggest gaps between a player's shares and the optimal: [{ b, a, e, d }] (shares, 0-1). */
export function biggestGaps(x, n = 3) {
  return APP_R.map((b, j) => ({ b, a: x.a[j], e: x.e[j], d: x.a[j] - x.e[j] })).filter((g) => Math.abs(g.d) >= 0.02).sort((p, q) => Math.abs(q.d) - Math.abs(p.d)).slice(0, n);
}
