// (update 1018) Shots you'll face, from hole-by-hole simulations.
//
// Built once per course at Rebuild maps (from the course's stored shots; no re-upload): for each hole its par, length, how
// far the field's tee shots left them (par 4s and 5s), where par 5 lay-ups finished and how far out the field still went
// for the green, the pixels a yard, and the green's size measured on the map (the outline round every putt the field
// started on it, in square yards). And for the course: how close the field finishes from each distance (yards) and how
// often it holes putts from each length (feet), with how long the misses leave.
//
// For a player: how much longer (or shorter) they hit it off the tee than the field on the same holes, how close they
// finish from each distance and how often they hole putts, from their own shots on every course with shot data (pulled
// toward the field's numbers when they have few). Then each hole is played 400 times:
//   • tee shot (par 4 and 5): where the field's drives left them, moved by the player's extra length
//   • par 5: going for the green when no farther than the field went for it from; else a lay-up where the field laid up
//   • every shot off the green: the ball finishes round the pin, as spread out as the player's shots from that distance
//     (the pin anywhere in the middle 60% of the green); inside the green's outline it's on, else the next shot is from
//     where it finished
//   • putts: holed as often as the player holes them from that length; a miss leaves what the field's misses leave
// Every shot's starting distance is counted (not tee shots on par 4s and 5s, nor putts inside 3 ft, as everywhere on the
// page): the expected shots from each distance in a round here.
// No penalties, no hole-outs from off the green, the green taken as a circle the same size as its outline.

const LIE_TEE = 0, LIE_GREEN = 4, LIE_WATER = 5, LIE_OTHER = 6;
const YB = [[0, 30, "<30 yds"], [30, 50, "30-50 yds"], [50, 100, "50-100 yds"], [100, 120, "100-120 yds"], [120, 140, "120-140 yds"], [140, 160, "140-160 yds"], [160, 180, "160-180 yds"], [180, 200, "180-200 yds"], [200, 220, "200-220 yds"], [220, 1e9, ">220 yds"]];
const FB = [[0, 3, "<3 ft"], [3, 5, "3-5 ft"], [5, 10, "5-10 ft"], [10, 15, "10-15 ft"], [15, 20, "15-20 ft"], [20, 25, "20-25 ft"], [25, 35, "25-35 ft"], [35, 50, "35-50 ft"], [50, 1e9, ">50 ft"]];
const PUTT_OUT = (f) => (f < 3 ? null : f < 5 ? "3-5 ft" : f < 10 ? "5-10 ft" : f < 15 ? "10-15 ft" : f < 20 ? "15-20 ft" : f < 25 ? "20-25 ft" : ">25 ft");
const ybOf = (d) => YB.find(([a, b]) => d >= a && d < b)[2];
const fbIx = (f) => FB.findIndex(([a, b]) => f >= a && f < b);
const ybMid = (i) => (i === 0 ? 15 : i === YB.length - 1 ? 240 : (YB[i][0] + YB[i][1]) / 2);
const fbMid = (i) => (i === 0 ? 1.5 : i === FB.length - 1 ? 60 : (FB[i][0] + FB[i][1]) / 2);
const r1 = (v) => Math.round(v * 10) / 10, r3 = (v) => Math.round(v * 1000) / 1000;
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const quants = (a) => { if (a.length < 8) return null; const s = [...a].sort((x, y) => x - y); return Array.from({ length: 19 }, (_, i) => r1(s[Math.round(((i + 1) / 20) * (s.length - 1))])); };
// a shot's distance from the pin in yards (feet on the green), the file's true distance when it has it
const dOf = (q) => (q[7] != null ? q[7] : q[4]);
const ydOf = (q) => { const d = dOf(q); return d == null ? null : q[3] === LIE_GREEN ? d / 3 : d; };

// what happened after each shot of a trail: the results the course and player tables are made from
function results(qs, finished, par) {
  const app = [], putt = [];
  for (let i = 0; i < qs.length; i++) {
    const q = qs[i], nx = qs[i + 1], d = dOf(q);
    if (d == null || q[3] === LIE_WATER || q[3] === LIE_OTHER) continue;
    if (nx && (nx[0] !== q[0] + 1 || nx[3] === LIE_WATER || nx[3] === LIE_OTHER || nx[3] === LIE_TEE)) continue; // (a penalty or a drop: not a shot's own result)
    if (!nx && !finished) continue;
    if (q[3] === LIE_GREEN) { putt.push([d, nx ? 0 : 1, nx && nx[3] === LIE_GREEN ? dOf(nx) : null]); continue; }
    if (q[0] === 1 && par >= 4) continue; // (tee shots on par 4s and 5s: their own model)
    const res = nx ? ydOf(nx) : 0; if (res == null) continue;
    app.push([d, res]);
  }
  return { app, putt };
}
// the tables from lists of results: per yard range the middle finish (yards from the pin) and how many; per putt length the
// share holed and the middle leave of the misses (feet)
function tables(app, putt) {
  const A = YB.map(() => []), P = FB.map(() => ({ n: 0, made: 0, leave: [] }));
  for (const [d, r] of app) A[YB.findIndex(([a, b]) => d >= a && d < b)].push(r);
  for (const [f, made, lv] of putt) { const o = P[fbIx(f)]; o.n++; o.made += made; if (!made && lv != null) o.leave.push(lv); }
  // (update 1022) as lists side by side, not lists of lists: the course's record can't hold an array inside an array
  return { app: { n: A.map((xs) => xs.length), m: A.map((xs) => (xs.length ? r1(median(xs)) : null)) },
    putt: { n: P.map((o) => o.n), p: P.map((o) => (o.n ? r3(o.made / o.n) : null)), l: P.map((o) => (o.leave.length ? r1(median(o.leave)) : null)) } };
}
/** (update 1022) a range's row from a table: [shots, middle finish] / [putts, share holed, middle leave] */
const appAt = (t, i) => (t?.n ? [t.n[i] || 0, t.m?.[i] ?? null] : null);
const puttAt = (t, i) => (t?.n ? [t.n[i] || 0, t.p?.[i] ?? null, t.l?.[i] ?? null] : null);
export const tableCount = (t) => (t?.n || []).reduce((a, b) => a + (b || 0), 0);
// the area inside a set of points' outline (convex hull), with the farthest 2% left out as strays
function hullArea(pts) {
  if (pts.length < 20) return null;
  const cx = pts.reduce((t, p) => t + p[0], 0) / pts.length, cy = pts.reduce((t, p) => t + p[1], 0) / pts.length;
  const ds = pts.map((p) => Math.hypot(p[0] - cx, p[1] - cy)).sort((a, b) => a - b), lim = ds[Math.floor(0.98 * (ds.length - 1))];
  const P = pts.filter((p) => Math.hypot(p[0] - cx, p[1] - cy) <= lim).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of P) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  const h = lo.slice(0, -1).concat(up.slice(0, -1)); let a = 0;
  for (let i = 0; i < h.length; i++) { const p = h[i], q = h[(i + 1) % h.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return Math.abs(a) / 2;
}

/** At Rebuild maps: the course's simulation tables. all: [[key, trail, shots in order]]; parOf(h); ppyOf(h) (pixels a yard);
 *  goOf (strategy.js: whether a par 5's second shot went for the green or laid up). Returns { holes: { h: {...} }, app, putt } */
export function simTables(all, parOf, ppyOf, goOf) {
  const H = new Map(), app = [], putt = [];
  const hOf = (h) => H.get(h) || H.set(h, { tee: [], rem: [], dl: [], go: [], lay: [], g: [], gl: {} }).get(h);
  for (const [, t, qs] of all) {
    const h = t.h, par = parOf(h), ppy = ppyOf(h), X = hOf(h), at = (k) => qs.find((q) => q[0] === k);
    const q1 = at(1), q2 = at(2), q3 = at(3);
    if (q1 && q1[3] === LIE_TEE && dOf(q1) != null) X.tee.push(dOf(q1));
    if (par >= 4 && q1 && q2 && q2[3] !== LIE_TEE && q2[3] !== LIE_WATER && q2[3] !== LIE_OTHER) { const r = ydOf(q2); if (r != null) X.rem.push(r); if (ppy) X.dl.push(Math.hypot(q2[1] - q1[1], q2[2] - q1[2]) / ppy); }
    if (par >= 5 && q2 && q3) { const g = goOf(q2, q3, par, ppy); if (g === "go" && ydOf(q2) != null) X.go.push(ydOf(q2)); if (g === "lay" && ydOf(q3) != null) X.lay.push(ydOf(q3));
      /* (update 1209) go or lay up by where shot 2 was played from: its lie (f fairway, r rough or bunker) and 20 yds of distance, [went for it, laid up] */
      const d2 = ydOf(q2); if (g && d2 != null && q2[3] >= 1 && q2[3] <= 3) { const k = `${q2[3] === 1 ? "f" : "r"}|${Math.floor(d2 / 20) * 20}`, c = X.gl[k] || (X.gl[k] = [0, 0]); c[g === "go" ? 0 : 1]++; } }
    for (const q of qs) if (q[3] === LIE_GREEN && X.g.length < 6000) X.g.push([q[1], q[2]]);
    const r = results(qs, t.s != null, par); app.push(...r.app); putt.push(...r.putt);
  }
  const holes = {};
  for (const [h, X] of H) {
    const ppy = ppyOf(h), area = ppy ? hullArea(X.g) : null;
    holes[h] = { par: parOf(h), y: X.tee.length ? Math.round(median(X.tee)) : null, ppy: ppy ? r3(ppy) : null, dl: X.dl.length >= 10 ? r1(X.dl.reduce((a, b) => a + b, 0) / X.dl.length) : null,
      rem: quants(X.rem), goMax: X.go.length >= 8 ? r1([...X.go].sort((a, b) => a - b)[Math.floor(0.9 * (X.go.length - 1))]) : null, lay: quants(X.lay), gl: Object.keys(X.gl).length ? X.gl : null, green: area ? Math.round(area / (ppy * ppy)) : null };
  }
  return { v: 1, holes, ...tables(app, putt) };
}

/** A player's numbers from their own shots on every course with shot data: list of { sim (that course's tables), trails }.
 *  Returns { drive: extra yards off the tee against the field on the same holes (pulled toward 0), driveN, app, putt } */
export function playerSim(list) {
  const app = [], putt = [], dd = [];
  for (const { sim, trails } of list) {
    if (!sim?.holes) continue;
    for (const t of trails || []) {
      const qs = [...(t.shots || [])].sort((a, b) => a[0] - b[0]), Hh = sim.holes[t.h] || sim.holes[String(t.h)], par = t.par || Hh?.par || 4;
      const q1 = qs.find((q) => q[0] === 1), q2 = qs.find((q) => q[0] === 2);
      if (par >= 4 && q1 && q2 && Hh?.ppy && Hh.dl != null && q2[3] !== LIE_TEE && q2[3] !== LIE_WATER && q2[3] !== LIE_OTHER) dd.push(Math.hypot(q2[1] - q1[1], q2[2] - q1[2]) / Hh.ppy - Hh.dl);
      const r = results(qs, t.s != null, par); app.push(...r.app); putt.push(...r.putt);
    }
  }
  const T = tables(app, putt);
  return { drive: dd.length ? dd.reduce((a, b) => a + b, 0) / (dd.length + 8) : 0, driveN: dd.length, rawDrive: dd.length ? dd.reduce((a, b) => a + b, 0) / dd.length : null, ...T };
}

// defaults where a table has nothing: the middle finish ~4.5% of the distance (+ under a yard), and tour-like putting
const DEF_MAKE = [[1.5, 0.99], [4, 0.85], [7.5, 0.55], [12.5, 0.3], [17.5, 0.19], [22.5, 0.13], [30, 0.08], [42, 0.05], [60, 0.03]];
const defSpread = (d) => 0.045 * d + 0.8;
/** the spreads and putting the simulation uses: the player's pulled toward the course field's (k shots' worth), or the field's */
export function skillOf(field, mine = null, kApp = 20, kPutt = 30) {
  const app = YB.map((_, i) => { const f = appAt(field?.app, i), m = appAt(mine?.app, i), fm = f?.[1] ?? defSpread(ybMid(i));
    return m && m[0] && m[1] != null ? (m[0] * m[1] + kApp * fm) / (m[0] + kApp) : fm; });
  const putt = FB.map((_, i) => { const f = puttAt(field?.putt, i), m = puttAt(mine?.putt, i), fp = f?.[0] >= 20 && f[1] != null ? f[1] : DEF_MAKE[i][1];
    const p = m && m[0] && m[1] != null ? (m[0] * m[1] + kPutt * fp) / (m[0] + kPutt) : fp; return { p, leave: f?.[2] ?? 0.07 * fbMid(i) + 1 }; });
  return { app, putt, drive: mine?.drive || 0 };
}

// a seeded random number (the same answer every time the page opens)
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

/** Expected shots per round from each distance (ATT_B's), playing every hole n times. sim: the course's tables; sk: skillOf */
export function simulateRound(sim, sk, n = 400, seed = 7, only = null) { /* (update 1023: only = one hole's number, else every hole) */
  const R = rng(seed), out = {}, gauss = () => { let u = 0; while (!u) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R()); };
  const toS = {}, toN = {}, byShot = {}; let seq = [], seqPar = 0; /* (update 1027) byShot[n][range]: the chance the nth shot is from there ('<3 ft', 'Holed') */ /* (update 1024) every stroke of the hole in order (null: one not in a range), for strokes to hole out from each range */
  const add = (b) => { seq.push(b || null); if (b) out[b] = (out[b] || 0) + 1 / n; };
  // the middle finish from d yards (interpolated between ranges); a radial median m is a spread of m / 1.1774 each way
  const spread = (d) => { const i = YB.findIndex(([a, b]) => d >= a && d < b), m0 = sk.app[i]; const j = d < ybMid(i) ? i - 1 : i + 1; if (j < 0 || j >= YB.length) return m0 / 1.1774;
    const w = Math.min(1, Math.abs(d - ybMid(i)) / Math.abs(ybMid(j) - ybMid(i))); return ((1 - w) * m0 + w * sk.app[j]) / 1.1774; };
  const pick = (qs) => { const u = R() * (qs.length + 1), i = Math.floor(u); const a = qs[Math.max(0, i - 1)], b = qs[Math.min(qs.length - 1, i)]; return i <= 0 ? qs[0] * (0.85 + 0.15 * R()) : i >= qs.length ? b + (b - a) * R() : a + (b - a) * (u - i); };
  const flush = () => { if (!seq.length) return; const off = seqPar >= 4 ? 2 : 1, total = seq.length + off - 1; /* (par 4s and 5s: seq starts at the 2nd shot) */
    seq.forEach((b, i) => { { const tb = b || "<3 ft"; toS[tb] = (toS[tb] || 0) + seq.length - i; toN[tb] = (toN[tb] || 0) + 1; } /* (update 1030: tap-ins too) */ const k = i + off; if (k <= 6) { const o = byShot[k] || (byShot[k] = {}), kb = b || "<3 ft"; o[kb] = (o[kb] || 0) + 1 / n; } });
    for (let k = total + 1; k <= 6; k++) { const o = byShot[k] || (byShot[k] = {}); o.Holed = (o.Holed || 0) + 1 / n; } };
  let holesN = 0;
  for (const [hk, H] of Object.entries(sim.holes || {})) {
    if (only != null && String(hk) !== String(only)) continue;
    if (!H.par || !H.y) continue; holesN++;
    const rg = H.green ? Math.sqrt(H.green / Math.PI) : 14; // (the green as a circle its size, yards)
    for (let k = 0; k < n; k++) {
      flush(); seq = []; seqPar = H.par;
      // the pin: anywhere in the middle 60% of the green
      const pr = 0.6 * rg * Math.sqrt(R()), pa = 2 * Math.PI * R(), px = pr * Math.cos(pa), py = pr * Math.sin(pa);
      let d; // yards from the pin, off the green
      if (H.par >= 4 && H.rem) {
        d = Math.max(3, pick(H.rem) - sk.drive);
        if (H.par >= 5 && H.lay && d > (H.goMax ?? 260)) { add(ybOf(d)); d = Math.max(30, pick(H.lay)); } // (a lay-up: farther out than the field went for it from)
      } else d = H.y;
      // off the green: each shot finishes round the pin; on the green inside its outline
      let ft = null;
      for (let s = 0; s < 12 && ft == null; s++) {
        add(ybOf(d)); // (tee shots on par 4s and 5s aren't counted: on those d starts after them)
        const sd = spread(d), bx = px + gauss() * sd, by = py + gauss() * sd;
        if (Math.hypot(bx, by) <= rg) ft = Math.max(0.5, Math.hypot(bx - px, by - py) * 3);
        else d = Math.max(1, Math.hypot(bx - px, by - py));
      }
      // putts
      for (let s = 0; s < 8 && ft != null; s++) {
        add(PUTT_OUT(ft)); const P = sk.putt[fbIx(ft)]; /* (a putt under 3 ft goes in seq as null, so it still counts as a stroke) */
        if (R() < P.p) ft = null; else ft = Math.max(0.5, (P.leave / 1.1774) * Math.sqrt(-2 * Math.log(1 - R() * 0.999))); // (the miss's leave: as spread as the field's)
      }
    }
  }
  flush();
  const toOut = Object.fromEntries(Object.keys(toS).map((b) => [b, toS[b] / toN[b]]));
  return { per: out, holes: holesN, toOut, toN, byShot };
}
