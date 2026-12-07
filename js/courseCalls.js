/*
 * (update 1200) Course Insights' and the course report's numbers, shared:
 *   parScoring(I)               the field's scoring on each type of hole (par 3s, 4s, 5s)
 *   holeCalls(I, H, pinName)    every hole: its group (Attack / Play it straight / Hold back), the one call that matters most, and its facts
 *   strategyScores(I, meta, data)  each player's strategy score: each planned shot against its own pin's target (update 1209)
 * Plain data only (no page parts).
 */
import { withMerges, pinsOn } from "./courseHeat.js";
import { readFor } from "./calRead.js";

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
    /* (update 1200: no tee-miss, green-miss-side or Top 10 calls: only the fairway, the green and going for it) */
    const chips = [];
    if (o.par >= 4 && x.fwy != null) chips.push(["Fairway miss", `+${Math.max(0, x.fwy).toFixed(2)}`, ""]);
    if (x.gir != null) chips.push(["Green miss", `+${Math.max(0, x.gir).toFixed(2)}`, ""]);
    if (o.par >= 5 && g && l && g[0] >= 10 && l[0] >= 10) { const dv = g[1] / g[0] - l[1] / l[0]; chips.push(["Go for it vs lay up", p2(dv), dv < -0.005 ? "pos" : dv > 0.005 ? "neg" : ""]); }
    facts.sort((a, b) => b.w - a.w);
    const blow = o.d2 >= 0.06;
    const call = blow ? { t: `⚠ ${pc(o.d2)} doubles`, vt: facts[0] ? facts[0].t.toLowerCase() : "take the safe line" }
      : o.h === hardest.h && (!facts[0] || facts[0].w < 0.15) ? { t: "Hardest hole", vt: `${p2(o.avg)} to par` }
      : facts[0] ? { t: facts[0].t, vt: facts[0].vt } : { t: o.f >= 0.1 ? "A birdie chance" : o.f <= -0.05 ? "Par is a good score" : "Middle of the green", vt: "" };
    const grp = AGG_GROUPS.find(([, , , test]) => test(o.f))[0];
    return { ...o, yds: x.yds || null, grp, blow, call, facts: facts.slice(0, 3), chips, me: x.me, top: x.top, field: x.field };
  });
  const by = [...out].sort((a, b) => b.f - a.f), hi = by[0], lo = by.at(-1), blows = out.filter((o) => o.blow).sort((a, b) => b.d2 - a.d2);
  const back = [lo, ...blows.filter((o) => o.h !== lo.h)].slice(0, 2).map((o) => o.h);
  const title = `Attack ${hi.h}, hold back on ${back.length > 1 ? `${back[0]} and ${back[1]}` : back[0]}`;
  return { holes: out, title };
}

/* ---------------- the strategy score (update 1209: shot by shot) ---------------- */
/** on target: within this many yds of the pin's target */
export const ON_YDS = 10;
const mid = (q) => (q && q.length ? q[Math.floor(q.length / 2)] : null);
const med = (xs) => { const v = [...xs].sort((p, q) => p - q), n = v.length; return n ? (n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2) : null; };
/** One pin's target for shot 2 (yds in, from the middle of Cal's Aim circle; no Aim: the field's middle distance in). Par 4s and 5s. */
function tgtOf(I, Hs, D, h, id) {
  const P = D.holes?.[h]?.pins?.[id]; if (!P || P.x == null || Hs.par < 4) return null;
  const rd = readFor(I.holes?.[h]?.strategy || {}, P.merged || [id]), aim = (rd?.r?.items || []).find((it) => /^Aim$/.test(it.h || "") && it.at?.[0])?.at[0];
  const d = aim ? Math.hypot(aim[0] - P.x, aim[1] - P.y) / Hs.ppy : mid(Hs.rem);
  return d == null ? null : d;
}
/** A par 5's plan from where shot 2 was really played (its lie and distance): "go" or "lay", as the field mostly did from there
 *  (this hole, 5+ plays; else every par 5 here; else the hole's farthest go-for-it) */
function planOf(Hs, all, d, lie) {
  if (lie !== "f" && lie !== "r") return null;
  const k = `${lie}|${Math.floor(d / 20) * 20}`, pick = (c) => (c && c[0] + c[1] >= 5 ? (c[0] >= c[1] ? "go" : "lay") : null);
  return pick(Hs.gl?.[k]) || pick(all[k]) || (d <= (Hs.goMax ?? 260) && lie === "f" ? "go" : "lay");
}
const memo = new WeakMap();
/** Every player's strategy score here: each planned shot scored against its own pin's target (par 4: shot 2; par 5: shot 2, and
 *  shot 3 when the plan from where shot 2 was played is to lay up). Score: the share within ON_YDS. 20+ shots. null before the rebuild. */
export function strategyScores(I, meta, data) {
  const sim = meta?.fit?.sim || I?.fit?.sim;
  if (!I?.appR || !I?.pinOf || !sim?.holes || !data || !Object.values(I.appR).some((P) => P.s)) return null;
  const key = `${JSON.stringify(meta?.pinMerges || [])}|${JSON.stringify(meta?.pinOff || meta?.pinsOff || "")}`, hit = memo.get(I);
  if (hit && hit.key === key) return hit.val;
  const D = withMerges(meta, data);
  /* each hole: every shown pin's target, the raw pins mapped to them, and the average (pin not known) */
  const HO = {}, all = {};
  for (const [h, Hs] of Object.entries(sim.holes)) {
    if (Hs.par >= 5) for (const [k, c] of Object.entries(Hs.gl || {})) { const t = all[k] || (all[k] = [0, 0]); t[0] += c[0]; t[1] += c[1]; }
    if (!Hs.par || Hs.par < 4 || !Hs.ppy || !D.holes?.[h]) continue;
    const by = {}, raw = {};
    for (const id of pinsOn(meta, D, h)) { const t = tgtOf(I, Hs, D, h, id); if (t == null) continue; by[id] = t; for (const r of D.holes[h].pins[id].merged || [id]) raw[String(r)] = id; }
    const vs = Object.values(by); if (!vs.length) continue;
    HO[h] = { by, raw, avg: vs.reduce((t, v) => t + v, 0) / vs.length, Hs };
  }
  const out = [], fH = {}, fG = [];
  for (const [k, P] of Object.entries(I.appR)) {
    const G = [], HA = {};
    for (const [rk, s] of Object.entries(P.s || {})) {
      s.split(",").forEach((c, i) => {
        const h = String(i + 1), ho = HO[h]; if (!c || !ho) return;
        const rp = I.pinOf[`${rk}|${h}`], t2 = rp != null && ho.by[ho.raw[String(rp)]] != null ? ho.by[ho.raw[String(rp)]] : ho.avg;
        const [s2 = "", s3 = ""] = c.split("/"), lie = s2.replace(/[0-9]/g, ""), a2 = s2 === "" ? null : parseInt(s2, 10), a3 = s3 === "" ? null : Number(s3);
        const hh = HA[h] || (HA[h] = { n: 0, g: [] }); hh.n++;
        const add = (a, t, sh, plan) => { if (a == null || t == null || Number.isNaN(a)) return; const g = { g: a - t, a, t, sh, plan }; hh.g.push(g); G.push(g.g); };
        add(a2, t2, 2, null);
        if (ho.Hs.par >= 5 && a2 != null && a2 > 0) { const plan = planOf(ho.Hs, all, a2, lie), lay = mid(ho.Hs.lay); if (plan === "lay" && lay != null) add(a3, lay, 3, "lay"); }
      });
    }
    if (G.length < 20) continue;
    const on = G.filter((g) => Math.abs(g) <= ON_YDS).length;
    out.push({ key: k, nm: P.nm || k, n: G.length, g: G, score: Math.round((100 * on) / G.length), holes: HA });
    fG.push(...G); for (const [h, o] of Object.entries(HA)) { const f = fH[h] || (fH[h] = { n: 0, g: [] }); f.n += o.n; f.g.push(...o.g); }
  }
  out.sort((x, y) => y.score - x.score || y.n - x.n);
  out.forEach((x, i) => { x.rank = i + 1; });
  const val = { list: out, field: fG.length ? { holes: fH, g: fG, n: fG.length, avg: Math.round(out.reduce((t, x) => t + x.score, 0) / Math.max(1, out.length)) } : null };
  memo.set(I, { key, val });
  return val;
}
/** The holes where a player's planned shots missed their pins' targets most: [{ h, par, n (rounds), m (shots), on, sh, lg (shots on target,
 *  shorter in, longer in), share (on / m), medMiss (median yds off of the misses, signed), g (each shot: { g, a, t, sh, plan }) }] */
export function holeGaps(x, sim, n = 5, minRounds = 3) {
  const out = [];
  for (const [h, o] of Object.entries(x?.holes || {})) {
    const m = o.g.length; if (o.n < minRounds || !m || o.g.every((s) => Math.abs(s.g) <= ON_YDS)) continue; /* (holes with a miss only) */
    const on = o.g.filter((s) => Math.abs(s.g) <= ON_YDS).length, sh = o.g.filter((s) => s.g < -ON_YDS).length, miss = o.g.filter((s) => Math.abs(s.g) > ON_YDS).map((s) => s.g);
    out.push({ h: Number(h), par: sim?.holes?.[h]?.par || null, n: o.n, m, on, sh, lg: m - on - sh, share: on / m, medMiss: med(miss), g: o.g });
  }
  return out.sort((p, q) => p.share - q.share || q.m - p.m).slice(0, n);
}
/** On target, shorter in and longer in: [{ k, n, share, med (median yds off, the misses) }] */
export function missSplit(G) {
  const N = G.length || 1, sh = G.filter((g) => g < -ON_YDS), lg = G.filter((g) => g > ON_YDS);
  return [{ k: "on", n: N - sh.length - lg.length, share: (N - sh.length - lg.length) / N, med: null }, { k: "short", n: sh.length, share: sh.length / N, med: med(sh) }, { k: "long", n: lg.length, share: lg.length / N, med: med(lg) }];
}
/** Shots by yds off target, 20 yds a bin: [<−50, −50 to −30, −30 to −10, on target ±10, 10–30, 30–50, >50] (shares) */
export const GAP_BINS = ["50+ short", "30–50 short", "10–30 short", `±${ON_YDS}`, "10–30 long", "30–50 long", "50+ long"];
export function gapBins(G) {
  const v = GAP_BINS.map(() => 0); for (const g of G) v[g < -50 ? 0 : g < -30 ? 1 : g < -ON_YDS ? 2 : g <= ON_YDS ? 3 : g <= 30 ? 4 : g <= 50 ? 5 : 6]++;
  const N = G.length || 1; return v.map((x) => x / N);
}
