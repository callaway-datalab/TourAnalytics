// (sgDashboard split) Each row's value for a set of rounds (the full stats table itself went in update 1682: nothing showed it).
// Takes S first: the Stats page's state and helpers (see sgDashboard.js), read live.
import { CATEGORIES, statBlocksCmp } from "./sgShared.js";

// each row's value for a set of rounds: Map key → value
export function rowVals(S, rounds, cat) {
  const memo = S.rowMemo.get(rounds)?.get(cat);
  if (memo) return memo;
  const m = new Map(), n = rounds.length;
  if (n && !cat) {
    // (update 229) no category: SG: Total and each category per round, and the scoring averages
    const by = { TOTAL: 0 }; for (const [k] of CATEGORIES) by[k] = 0;
    const any = new Set();
    for (const rd of rounds) for (const x of rd.shots) { by.TOTAL += x.sg; if (by[x.cat] != null) { by[x.cat] += x.sg; any.add(x.cat); } }
    m.set("c:TOTAL", by.TOTAL / n);
    for (const k of any) m.set(`c:${k}`, by[k] / n);
    const sec = statBlocksCmp([rounds]).find((b) => b.cat === "ROUND");
    for (const x of sec?.rows || []) if (!x.dist && x.values[0] != null && S.SCORING_KEYS.includes(x.key)) { m.set(`s:${x.key}|`, x.values[0]); if (x.w?.[0]) m.set(`w:s:${x.key}|`, x.w[0]); }
  } else if (n) {
    let tot = 0, att = 0; const byD = new Map();
    for (const rd of rounds) for (const x of rd.shots) if (x.cat === cat) { tot += x.sg; att += x.w || 1; if (x.dist) { const o = byD.get(x.dist) || byD.set(x.dist, { sg: 0, w: 0 }).get(x.dist); o.sg += x.sg; o.w += x.w || 1; } }
    if (att) { m.set("sg", tot / n); m.set("sga", tot / att); m.set("att", att / n); }
    for (const [d, o] of byD) if (o.w >= 1) m.set(`d:${d}`, o.sg / n);
    const sec = statBlocksCmp([rounds]).find((b) => b.cat === cat);
    for (const x of sec?.rows || []) if (x.values[0] != null) { m.set(`s:${x.key}|${x.dist || ""}`, x.values[0]); if (x.w?.[0]) m.set(`w:s:${x.key}|${x.dist || ""}`, x.w[0]); } // (update 387: and its attempts)
  }
  if (!S.rowMemo.has(rounds)) S.rowMemo.set(rounds, new Map());
  S.rowMemo.get(rounds).set(cat, m);
  return m;
}
