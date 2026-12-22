/*
 * (update 1598) How a course plays: its normal score, how far each round on record played from it (harder or easier), how
 * much that swings from day to day, the same for each hole, and each pin against its hole. All from the course's own
 * Strategy Maps data (every year on record): no extra reads.
 *   recordPlays(all)  at Rebuild maps: each round's field strokes to par on each hole → insights.plays { "y|r": { h: [n, sum] } }
 *   swingOf(plays)    the course's day-to-day swing (kept with Course Fit's summary, so every course can be ranked)
 *   playsOf(I)        on the page: everything above, worked out from insights.plays and each hole's pins
 */
const MIN_HR = 20;   // a hole's scores in a round, before that round counts for the hole
const MIN_PIN = 30;  // a pin's scores, before it's trusted

/** at Rebuild maps: all = [[key, trail]] with trail { y, r, h, s (to par, null unfinished) } */
export function recordPlays(all) {
  const plays = {};
  for (const [, t] of all) { if (t?.s == null) continue; const k = `${t.y}|${t.r}`, o = plays[k] || (plays[k] = {}), a = o[t.h] || (o[t.h] = [0, 0]); a[0]++; a[1] += t.s; }
  return plays;
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const sd = (xs) => { if (xs.length < 2) return null; const m = mean(xs); return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length); };
const r3 = (v) => (v == null ? null : Math.round(v * 1000) / 1000);

/** each hole's average to par over every round (the scores in plays) */
function holeAvgs(plays) {
  const acc = {};
  for (const o of Object.values(plays || {})) for (const [h, [n, s]] of Object.entries(o)) { const a = acc[h] || (acc[h] = [0, 0]); a[0] += n; a[1] += s; }
  return Object.fromEntries(Object.entries(acc).map(([h, [n, s]]) => [h, n ? s / n : 0]));
}

/** the rounds on record, each with how far it played from normal: [{ k, y, r, diff, toPar, n }] (only rounds with every hole) */
function roundsOf(plays, avg) {
  const holes = Object.keys(avg), out = [];
  for (const [k, o] of Object.entries(plays || {})) {
    if (!holes.every((h) => (o[h]?.[0] || 0) >= MIN_HR)) continue;
    const toPar = holes.reduce((a, h) => a + o[h][1] / o[h][0], 0), norm = holes.reduce((a, h) => a + avg[h], 0);
    const [y, r] = k.split("|");
    out.push({ k, y, r, diff: toPar - norm, toPar, n: Math.min(...holes.map((h) => o[h][0])) });
  }
  return out.sort((a, b) => String(a.y).localeCompare(String(b.y)) || Number(a.r) - Number(b.r));
}

/** the course's day-to-day swing: [rounds, standard deviation of the rounds' differences] (null: fewer than 4 rounds) */
export function swingOf(plays) {
  const rs = roundsOf(plays, holeAvgs(plays));
  return rs.length >= 4 ? [rs.length, r3(sd(rs.map((x) => x.diff)))] : null;
}

/**
 * On the page. I: the course's insights (I.plays, I.holes[h].par / .field / .pinStats). Returns null without plays (an older build).
 * { par, normal, swing, rounds: [{ k, y, r, diff, score, n }], hardest, easiest,
 *   holes: { h: { par, avg (strokes), toPar, swing, worst: { k, diff }, rounds: { k: diff } } },
 *   pins: { h: [{ p, n, avg, vs, birdie, few }] }, roundDiff(k), fieldToPar(k) }
 */
export function playsOf(I) {
  const plays = I?.plays; if (!plays || !Object.keys(plays).length) return null;
  const avg = holeAvgs(plays), hs = Object.keys(avg).map(Number).sort((a, b) => a - b);
  const parOf = (h) => Number(I.holes?.[h]?.par) || 4, par = hs.reduce((a, h) => a + parOf(h), 0);
  const rounds = roundsOf(plays, avg).map((x) => ({ ...x, score: par + x.toPar }));
  const normal = par + hs.reduce((a, h) => a + avg[h], 0);
  const holes = {};
  for (const h of hs) {
    const per = {}; for (const [k, o] of Object.entries(plays)) { const a = o[h]; if (a && a[0] >= MIN_HR) per[k] = a[1] / a[0] - avg[h]; }
    const ds = Object.values(per), wk = Object.entries(per).sort((a, b) => b[1] - a[1])[0];
    holes[h] = { par: parOf(h), avg: parOf(h) + avg[h], toPar: avg[h], swing: ds.length >= 4 ? sd(ds) : null, worst: wk ? { k: wk[0], diff: wk[1] } : null, rounds: per };
  }
  const pins = {};
  for (const h of hs) {
    const PS = I.holes?.[h]?.pinStats || {}, F = I.holes?.[h]?.field, hAvg = F?.n ? F.sum / F.n : avg[h];
    const xs = Object.entries(PS).map(([p, P]) => { const f = P.field || {}; if (!f.n) return null; const a = f.sum / f.n;
      return { p, n: f.n, avg: parOf(h) + a, vs: a - hAvg, birdie: ((f.e || 0) + (f.b || 0)) / f.n, bogey: (f.g || 0) / f.n /* (update 1604) */, few: f.n < MIN_PIN }; }).filter(Boolean);
    if (xs.length) pins[h] = xs.sort((a, b) => b.vs - a.vs);
  }
  const fieldToPar = (k) => { const o = plays[k]; if (!o || !hs.every((h) => o[h]?.[0])) return null; return hs.reduce((a, h) => a + o[h][1] / o[h][0], 0); };
  const byDiff = [...rounds].sort((a, b) => b.diff - a.diff);
  return { par, normal, swing: rounds.length >= 4 ? sd(rounds.map((x) => x.diff)) : null, rounds, hardest: byDiff[0] || null, easiest: byDiff.at(-1) || null,
    holes, pins, roundDiff: (k) => rounds.find((x) => x.k === k)?.diff ?? null, fieldToPar, minPin: MIN_PIN };
}
/** "+1.0 harder" / "−0.6 easier" / "normal" */
export const dayWords = (d) => (d == null ? "" : Math.abs(d) < 0.25 ? "normal" : `${d > 0 ? "+" : "\u2212"}${Math.abs(d).toFixed(1)} ${d > 0 ? "harder" : "easier"}`);
