/*
 * (update 1504) Strategy Maps: the green coloured by where to AIM, not where balls finished.
 *
 * The heatmap scores the spot a ball finished on. Next to a tucked pin that rewards the tiny long-right corner (short
 * putts), though aiming there sends a good share of shots over the back or into the water. So on the approach shot's
 * tab each spot on the green is scored as an aim point instead:
 *   1. the spread: where approaches on this pin finish (the field's, within 50 yds of the pin), as an oval;
 *   2. every spot a ball can finish is worth its score: on the green, the putting from that far (fitted to this pin's
 *      green spots, plus how each part of the green putts: below the hole or above it); off it, that spot's own
 *      scoring nearby, and where there are no shots (water, trees, past the rough) a bad miss's score;
 *   3. aiming at a spot: the oval centred there, every spot inside it weighted by how often a ball finishes there.
 * (update 1505) Drawn as Option H: the green that holds hatched in green, the green no approach stays on (no finishes there,
 * lots just off it: it rolls off) hatched red, and the aim zone (aim spots within 0.03 of the best) in solid gold. The
 * effective green counts in the scoring too: a ball reaching a red-hatched part finishes off the green next to it.
 * The spread is the field's, scaled by the player picked's approach skill from the field's usual approach distance.
 * (update 1506) Drawn as Option J, the pin radar: eight directions round the pin as the player looks at it (long, right,
 * short, left and between) by three putt lengths (0-10, 10-20, 20-30 ft), each segment coloured by the score of aiming
 * there, green the best (1507: then yellow, orange, red; no Long / Short words). Only the green nothing stays on is still marked on the green (red hatch); the heatmap is off it.
 * Everything comes from the map data already loaded: nothing more is read.
 */


/** Whether shot k is the tab whose shots reach the green (par 3 Shot 1, par 4 Shot 2, par 5 Shot 2). */
export const isApproachTab = (k, par) => !!k && k === Math.max(1, Math.min(2, (par || 4) - 2));

const wQuant = (pairs, q) => { const a = pairs.filter((p) => Number.isFinite(p[0])).sort((x, y) => x[0] - y[0]); const t = a.reduce((s, p) => s + p[1], 0); let c = 0; for (const [v, w] of a) { c += w; if (c >= q * t) return v; } return a.length ? a[a.length - 1][0] : null; };

/**
 * The aim picture for one pin and shot. Z: the zones (after keyZones, so z.v is the field's or the player's score to
 * par); ov: the overlay buildOverlay made (its lie map finds the green). Returns null when there's too little to go on
 * (no green on the map near the pin, or under 15 shots on the green), and the heatmap stays as it is.
 */
// (update 1506; 1507: green the best, then yellow, orange, red) strokes over the best segment where each colour ends
export const AIM_STEPS = [0.03, 0.08, 0.15];
export const AIM_COLS = [[48, 209, 88], [255, 214, 10], [255, 159, 10], [255, 69, 58]];
export const aimBand = (d) => { let b = 0; while (b < AIM_STEPS.length && d > AIM_STEPS[b] + 1e-9) b++; return b; };
export const RADAR_FT = [10, 20, 30, 40, 50, 60, 70, 80]; // (update 1528: an eighth ring, to 80 ft)
// (update 1517: a fifth ring; 1518: seven, out to 70 ft)
// (update 1513) sixteen directions (each of the eight cut in half), clockwise from long as the player looks at the pin
const DIRS = ["long", "long, a touch right", "long-right", "right, a touch long", "right", "right, a touch short", "short-right", "short, a touch right", "short", "short, a touch left", "short-left", "left, a touch short", "left", "left, a touch long", "long-left", "long, a touch left"];
export const RADAR_N = DIRS.length, RADAR_DEG = 360 / RADAR_N;
export function greenAim(Z, ov, pin, { scale = 1, from = null, shots = null, mAdj = 0 } = {}) { // (mAdj: the map's scores to a birdie putt's: par - 2 less the shots played to get there) // (update 1520) shots: every putt at this pin ({ x, y, n, s: its strokes to hole out less 2 })
  const map = ov?.map, gi = map?.lies ? map.lies.indexOf("green") : -1;
  if (!Z?.zones?.length || gi < 0 || pin?.x == null || pin?.y == null) return null;
  const { gw, gh, s } = ov, cls = map.cls;
  // yards: the image pixels per yard, from the zones' own distances to the pin
  const rs = Z.zones.filter((z) => z.dy != null && z.dy > 3).map((z) => Math.hypot(z.x - pin.x, z.y - pin.y) / z.dy).filter((r) => r > 0).sort((a, b) => a - b);
  if (rs.length < 5) return null;
  const ppy = rs[Math.floor(rs.length / 2)];
  const ydOf = (z) => [(z.x - pin.x) / ppy, (z.y - pin.y) / ppy];
  // the green: the patch of green on the map that the pin sits on (or within 3 yds of), at most 60 yds from it
  const pi = Math.round(pin.x * s), pj = Math.round(pin.y * s), r3 = Math.ceil(3 * ppy * s), lim2 = (60 * ppy * s) ** 2;
  let seed = -1, bd = Infinity;
  for (let j = Math.max(0, pj - r3); j <= Math.min(gh - 1, pj + r3); j++) for (let i = Math.max(0, pi - r3); i <= Math.min(gw - 1, pi + r3); i++) { if (cls[j * gw + i] !== gi) continue; const d = (i - pi) ** 2 + (j - pj) ** 2; if (d < bd) { bd = d; seed = j * gw + i; } }
  if (seed < 0) return null;
  const mask = new Uint8Array(gw * gh), q = [seed]; mask[seed] = 1;
  let x0 = gw, x1 = -1, y0 = gh, y1 = -1;
  while (q.length) { const k = q.pop(), i = k % gw, j = (k - i) / gw; if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j;
    for (const nk of [i > 0 ? k - 1 : -1, i < gw - 1 ? k + 1 : -1, j > 0 ? k - gw : -1, j < gh - 1 ? k + gw : -1]) { if (nk < 0 || mask[nk] || cls[nk] !== gi) continue; const ni = nk % gw, nj = (nk - ni) / gw; if ((ni - pi) ** 2 + (nj - pj) ** 2 > lim2) continue; mask[nk] = 1; q.push(nk); } }
  const onGreen = (X, Y) => { const i = Math.round(X * s), j = Math.round(Y * s); return i >= 0 && j >= 0 && i < gw && j < gh && mask[j * gw + i] === 1; };
  const near = Z.zones.filter((z) => z.L !== "tee" && Number.isFinite(z.v) && Math.hypot(z.x - pin.x, z.y - pin.y) / ppy <= 80);
  const W = (z) => Math.max(1, z.n || 1);
  // 2a. the green: score to par against putting distance (a + b ln(1 + yds), never better farther away), plus each part's own lean
  const G = near.filter((z) => z.L === "green").map((z) => { const [u, v] = ydOf(z); return { u, v, d: Math.hypot(u, v), val: z.v, w: W(z) }; });
  if (G.reduce((t, g) => t + g.w, 0) < 15 || G.length < 3) return null;
  let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const g of G) { const x = Math.log1p(g.d); sw += g.w; sx += g.w * x; sy += g.w * g.val; sxx += g.w * x * x; sxy += g.w * x * g.val; }
  let b = (sw * sxx - sx * sx) > 1e-9 ? (sw * sxy - sx * sy) / (sw * sxx - sx * sx) : 0; if (!(b > 0)) b = 0;
  const a = (sy - b * sx) / sw, fit = (d) => a + b * Math.log1p(d);
  for (const g of G) g.res = g.val - fit(g.d);
  // 2b. off the green: the spots' own scoring close by, pulled toward a bad miss where there are few (none: water, trees)
  const off = near.filter((z) => z.L !== "green");
  const T = off.length ? wQuant(off.map((z) => [z.v, W(z)]), 0.75) : fit(30) + 0.6;
  const O = off.filter((z) => z.L !== "water").map((z) => { const [u, v] = ydOf(z); return { u, v, val: z.v, w: W(z) }; });
  // the effective green: green no approach stays on. A spot with no approach finishing within 2.5 yds and 3 or more just
  // off the green within 4 yds starts it; it spreads over the empty green next to it (up to 6 yds from where it started),
  // so a whole corner that sheds the ball is marked, not just its edge. A patch of under 3 sq yds is only a gap in the shots
  const OD = near.filter((z) => z.L !== "green" && z.L !== "water").map((z) => { const [u, v] = ydOf(z); return { u, v, w: W(z) }; });
  const bx0 = Math.floor((x0 / s - pin.x) / ppy) - 1, bx1 = Math.ceil((x1 / s - pin.x) / ppy) + 1, by0 = Math.floor((y0 / s - pin.y) / ppy) - 1, by1 = Math.ceil((y1 / s - pin.y) / ppy) + 1;
  const BW = bx1 - bx0 + 1, BH = by1 - by0 + 1, dead = new Uint8Array(BW * BH);
  { const empty = new Uint8Array(BW * BH), dist = new Int16Array(BW * BH).fill(-1), q0 = [];
    for (let j = 0; j < BH; j++) for (let i = 0; i < BW; i++) { const u = bx0 + i, v = by0 + j; if (!onGreen(pin.x + u * ppy, pin.y + v * ppy)) continue;
      if (G.some((g) => (g.u - u) ** 2 + (g.v - v) ** 2 <= 6.25)) continue; empty[j * BW + i] = 1;
      let oN = 0; for (const o of OD) if ((o.u - u) ** 2 + (o.v - v) ** 2 <= 16) oN += o.w; if (oN >= 3) { dist[j * BW + i] = 0; q0.push(j * BW + i); } }
    for (let h = 0; h < q0.length; h++) { const k = q0[h], i = k % BW, j = (k - i) / BW; if (dist[k] >= 6) continue;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = i + a, nj = j + b; if (ni < 0 || nj < 0 || ni >= BW || nj >= BH) continue; const nk = nj * BW + ni; if (!empty[nk] || dist[nk] >= 0) continue; dist[nk] = dist[k] + 1; q0.push(nk); } }
    const seen = new Uint8Array(BW * BH);
    for (const k0 of q0) { if (seen[k0]) continue; const comp = [k0]; seen[k0] = 1;
      for (let h = 0; h < comp.length; h++) { const k = comp[h], i = k % BW, j = (k - i) / BW; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = i + a, nj = j + b; if (ni < 0 || nj < 0 || ni >= BW || nj >= BH) continue; const nk = nj * BW + ni; if (seen[nk] || dist[nk] < 0) continue; seen[nk] = 1; comp.push(nk); } }
      if (comp.length >= 3) for (const k of comp) dead[k] = 1; } }
  const deadOk = (u, v) => { const i = u - bx0, j = v - by0; return i >= 0 && j >= 0 && i < BW && j < BH && dead[j * BW + i] === 1; };
  const holds = (u, v) => onGreen(pin.x + u * ppy, pin.y + v * ppy) && !deadOk(u, v);
  // 1. the spread: approaches finishing within 50 yds of the pin (water's spots aren't where the ball went), an oval
  let P = near.filter((z) => z.L !== "water").map((z) => { const [u, v] = ydOf(z); return { u, v, w: W(z) }; }).filter((p) => Math.hypot(p.u, p.v) <= 50);
  if (P.length < 5) return null;
  let mu = [0, 0], C = [1, 0, 1];
  for (let it = 0; it < 3; it++) {
    const t = P.reduce((s0, p) => s0 + p.w, 0); mu = [P.reduce((s0, p) => s0 + p.w * p.u, 0) / t, P.reduce((s0, p) => s0 + p.w * p.v, 0) / t];
    C = [0, 0, 0]; for (const p of P) { const du = p.u - mu[0], dv = p.v - mu[1]; C[0] += p.w * du * du; C[1] += p.w * du * dv; C[2] += p.w * dv * dv; } C = C.map((c) => c / t);
    const det = C[0] * C[2] - C[1] * C[1]; if (!(det > 1e-6)) break;
    const keep = P.filter((p) => { const du = p.u - mu[0], dv = p.v - mu[1]; return (C[2] * du * du - 2 * C[1] * du * dv + C[0] * dv * dv) / det <= 5.99; }); // (the middle 95%)
    if (keep.length < 5 || keep.length === P.length) break; P = keep;
  }
  // its two axes, each 2.5 to 20 yds
  const tr = C[0] + C[2], dt = C[0] * C[2] - C[1] * C[1], disc = Math.sqrt(Math.max(0, tr * tr / 4 - dt));
  const sc2 = Math.max(0.36, Math.min(3.24, scale * scale)); // (the player's skill: their spread, 0.6 to 1.8 times the field's)
  const l1 = Math.min(400, Math.max(6.25, tr / 2 + disc)) * sc2, l2 = Math.min(400, Math.max(6.25, tr / 2 - disc)) * sc2;
  const ang = Math.abs(C[1]) > 1e-9 ? Math.atan2(l1 - C[0], C[1]) : C[0] >= C[2] ? 0 : Math.PI / 2;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const Rk = Math.ceil(2.5 * Math.sqrt(l1));
  const ker = []; { let t = 0; for (let dj = -Rk; dj <= Rk; dj++) for (let di = -Rk; di <= Rk; di++) { const p1 = di * ca + dj * sa, p2 = -di * sa + dj * ca, e = p1 * p1 / l1 + p2 * p2 / l2; if (e > 6.25) continue; const w = Math.exp(-0.5 * e); ker.push(di, dj, w); t += w; } for (let k = 2; k < ker.length; k += 3) ker[k] /= t; }
  // the green's box in yards from the pin (a yard a cell), and around it as far as the oval reaches
  // (update 1506: and 11 yds round the pin, all the pin radar reaches, on or off the green)
  const RY = Math.ceil(RADAR_FT[RADAR_FT.length - 1] / 3) + 1;
  const gx0 = Math.min(-RY, Math.floor((x0 / s - pin.x) / ppy) - 1), gx1 = Math.max(RY, Math.ceil((x1 / s - pin.x) / ppy) + 1), gy0 = Math.min(-RY, Math.floor((y0 / s - pin.y) / ppy) - 1), gy1 = Math.max(RY, Math.ceil((y1 / s - pin.y) / ppy) + 1);
  const ux0 = gx0 - Rk, uy0 = gy0 - Rk, UW = gx1 - gx0 + 1 + 2 * Rk, UH = gy1 - gy0 + 1 + 2 * Rk;
  if (UW * UH > 250000) return null;
  const V = new Float32Array(UW * UH), h2g = 2 * 3 * 3, h2o = 2 * 4 * 4;
  for (let j = 0; j < UH; j++) for (let i = 0; i < UW; i++) {
    const u = ux0 + i, v = uy0 + j, X = pin.x + u * ppy, Y = pin.y + v * ppy;
    if (onGreen(X, Y) && !deadOk(u, v)) { let n0 = 0, r0 = 0; for (const g of G) { const d2 = (g.u - u) ** 2 + (g.v - v) ** 2; if (d2 > 4 * h2g) continue; const w = g.w * Math.exp(-d2 / h2g); n0 += w; r0 += w * g.res; } V[j * UW + i] = fit(Math.hypot(u, v)) + r0 / (n0 + 8); }
    else { let n0 = 0, s0 = 0; for (const o of O) { const d2 = (o.u - u) ** 2 + (o.v - v) ** 2; if (d2 > 4 * h2o) continue; const w = o.w * Math.exp(-d2 / h2o); n0 += w; s0 += w * o.val; } V[j * UW + i] = (s0 + 2 * T) / (n0 + 2); }
  }
  // 3. each aim spot: the oval centred there
  const AW = gx1 - gx0 + 1, AH = gy1 - gy0 + 1, E = new Float32Array(AW * AH);
  let best = null;
  for (let j = 0; j < AH; j++) for (let i = 0; i < AW; i++) {
    const ci = i + Rk, cj = j + Rk; let e = 0;
    for (let k = 0; k < ker.length; k += 3) e += ker[k + 2] * V[(cj + ker[k + 1]) * UW + ci + ker[k]];
    E[j * AW + i] = e;
    const u = gx0 + i, v = gy0 + j; if (holds(u, v) && (!best || e < best.e)) best = { e, u, v };
  }
  if (!best) return null;
  const Eat = (X, Y) => { const fu = (X - pin.x) / ppy - gx0, fv = (Y - pin.y) / ppy - gy0, i = Math.max(0, Math.min(AW - 2, Math.floor(fu))), j = Math.max(0, Math.min(AH - 2, Math.floor(fv))), tx = Math.max(0, Math.min(1, fu - i)), ty = Math.max(0, Math.min(1, fv - j));
    return E[j * AW + i] * (1 - tx) * (1 - ty) + E[j * AW + i + 1] * tx * (1 - ty) + E[(j + 1) * AW + i] * (1 - tx) * ty + E[(j + 1) * AW + i + 1] * tx * ty; };
  // how many approaches aimed at the best spot stay on the green, and the usual putt they leave
  let onP = 0, putt = 0;
  for (let k = 0; k < ker.length; k += 3) { const u = best.u + ker[k], v = best.v + ker[k + 1]; if (holds(u, v)) { onP += ker[k + 2]; putt += ker[k + 2] * Math.hypot(u, v); } }
  const deadPx = (X, Y) => deadOk(Math.round((X - pin.x) / ppy), Math.round((Y - pin.y) / ppy));
  // (update 1506) the pin radar: eight directions as the player looks at the pin (long, long-right, right…) by three putt
  // lengths (0-10, 10-20, 20-30 ft), each the average score of aiming anywhere in it, the spread counted
  let fx = 0, fy = -1; if (from?.x != null) { const L = Math.hypot(pin.x - from.x, pin.y - from.y); if (L > ppy) { fx = (pin.x - from.x) / L; fy = (pin.y - from.y) / L; } }
  const rx = -fy, ry = fx; // (the player's right, facing the pin; image y runs down)
  const radii = [0, ...RADAR_FT.map((ft) => ft / 3)] /* (update 1509: inside 10 ft right to the pin) */, segs = [];
  // (update 1518) the approaches that finished in each section
  const secN = new Map(), secS = new Map(); if (shots) for (const q of shots) { if (q?.x == null) continue; const dx = (q.x - pin.x) / ppy, dy = (q.y - pin.y) / ppy, fw = dx * fx + dy * fy, rt = dx * rx + dy * ry, rr = Math.hypot(fw, rt);
    const b = radii.findIndex((v, i) => i && rr <= v) - 1; if (b < 0) continue; const d = ((Math.round(Math.atan2(rt, fw) / ((RADAR_DEG * Math.PI) / 180)) % RADAR_N) + RADAR_N) % RADAR_N, key = `${d}|${b}`, w = q.n || 1; secN.set(key, (secN.get(key) || 0) + w); if (q.s != null) secS.set(key, (secS.get(key) || 0) + q.s * w); }
  for (let di = 0; di < RADAR_N; di++) for (let b = 0; b < RADAR_FT.length; b++) { let t = 0, c = 0, tg = 0, cg = 0;
    for (let ai = -1; ai <= 1; ai++) for (let ri = 0; ri < 3; ri++) { const a = ((di * RADAR_DEG + ai * RADAR_DEG / 3) * Math.PI) / 180, r = radii[b] + ((ri + 0.5) / 3) * (radii[b + 1] - radii[b]);
      const dx = (fx * Math.cos(a) + rx * Math.sin(a)) * r, dy = (fy * Math.cos(a) + ry * Math.sin(a)) * r, X = pin.x + dx * ppy, Y = pin.y + dy * ppy;
      if (shots) { const v = Eat(X, Y); t += v; c++; if (onGreen(X, Y)) { tg += v; cg++; } } else { t += Eat(X, Y); c++; } }
    // (update 1509; 1510) a segment 90% or more off the green (checked on a finer grid, 9 x 5 spots) isn't drawn or picked
    let gIn = 0, gAll = 0; for (let ai = -4; ai <= 4; ai++) for (let ri = 0; ri < 5; ri++) { const a = ((di * RADAR_DEG + ai * RADAR_DEG / 9) * Math.PI) / 180, r = radii[b] + ((ri + 0.5) / 5) * (radii[b + 1] - radii[b]);
      gAll++; if (onGreen(pin.x + (fx * Math.cos(a) + rx * Math.sin(a)) * r * ppy, pin.y + (fy * Math.cos(a) + ry * Math.sin(a)) * r * ppy)) gIn++; }
    const on = gIn / gAll > 0.1, key = `${di}|${b}`, sn = shots ? (secN.get(key) || 0) : null;
    /* (update 1520) with the putts: every section on the green (or with a putt in it), as a birdie putt from there (strokes
       against par in regulation: one putt -1, two 0, three +1): the putts in it, with three putts' worth of the score of
       finishing there (the putting fitted to this green: what's filled in where there are none, and what steadies a few) */
    if (shots) { if (on || sn >= 1) { const m = (cg ? tg / cg : t / c) + mAdj, k0 = 1 /* (update 1527: one putt's worth, not three: a section's own putts lead) */, e = ((secS.get(key) || 0) + k0 * m) / ((sn || 0) + k0); segs.push({ dir: di, band: b, e, name: DIRS[di], n: sn || 0, m }); } }
    else if (on) segs.push({ dir: di, band: b, e: t / c, name: DIRS[di], n: null }); }
  if (!segs.length) return null;
  /* (update 1521) smoother from one section to the next: each blended with the sections round it (itself twice, its neighbours
     round the radar and in and out once), twice; then never easier farther out on the same line: each ring at least as hard
     as the one inside it */
  for (let pass = 0; pass < 1; pass++) { const at = new Map(segs.map((s) => [`${s.dir}|${s.band}`, s.e])); // (update 1522: lighter: once, itself counted four times)
    for (const s of segs) { let t = 4 * at.get(`${s.dir}|${s.band}`), w = 4;
      for (const [dd, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const v = at.get(`${(s.dir + dd + RADAR_N) % RADAR_N}|${s.band + db}`); if (v != null) { t += v; w++; } }
      s.e = t / w; } }
  // (pooled, not lifted: where a ring is easier than the one inside it, the two (and any more caught up) take their average, weighted
  // by their putts, so one odd section by the pin doesn't paint its whole line)
  for (let di = 0; di < RADAR_N; di++) { const line = segs.filter((q) => q.dir === di).sort((a, b) => a.band - b.band), blocks = [];
    for (const sg of line) { blocks.push({ e: sg.e, w: (sg.n || 0) + 3, m: [sg] });
      while (blocks.length > 1 && blocks.at(-2).e > blocks.at(-1).e) { const b2 = blocks.pop(), b1 = blocks.pop(); blocks.push({ e: (b1.e * b1.w + b2.e * b2.w) / (b1.w + b2.w), w: b1.w + b2.w, m: [...b1.m, ...b2.m] }); } }
    for (const bl of blocks) for (const sg of bl.m) sg.e = bl.e; }
  const bestSeg = segs.reduce((m, x) => (x.e < m.e ? x : m), segs[0]);
  /* (update 1514) the best scoring zone: the 2 x 2 block of sections (two side-by-side directions by two rings next to each
     other, all four on the green) with the lowest average score; its name from the main direction of the two (the even one) */
  const segAt = new Map(segs.map((s) => [`${s.dir}|${s.band}`, s])); let box = null;
  for (let d = 0; d < RADAR_N; d++) for (let b = 0; b + 1 < RADAR_FT.length; b++) { const d2 = (d + 1) % RADAR_N, four = [[d, b], [d2, b], [d, b + 1], [d2, b + 1]].map(([x, y]) => segAt.get(`${x}|${y}`));
    if (four.some((s) => !s)) continue;
    /* (update 1526) with the putts: the block whose putts holed out best (their own average, at least 5 of them), so the best
       zone and the pop-up's numbers are the same thing */
    if (shots) { const ks = four.map((s) => `${s.dir}|${s.band}`), n = ks.reduce((t, k) => t + (secN.get(k) || 0), 0); if (n < 5) continue;
      const e = ks.reduce((t, k) => t + (secS.get(k) || 0), 0) / n; if (!box || e < box.e) box = { dir: d, band: b, e, n, name: DIRS[d % 2 ? d2 : d] }; continue; }
    const e = four.reduce((t, s) => t + s.e, 0) / 4;
    if (!box || e < box.e) box = { dir: d, band: b, e, name: DIRS[d % 2 ? d2 : d] }; }
  const radar = { f: [fx, fy], r: [rx, ry], radii, segs, best: bestSeg, box };
  let anyDead = false; for (let k = 0; k < dead.length && !anyDead; k++) if (dead[k]) anyDead = true;
  return { radar, anyDead, mask, Eat, deadPx, best: { x: pin.x + best.u * ppy, y: pin.y + best.v * ppy, e: best.e }, pinE: Eat(pin.x, pin.y), onGreen: onP, puttFt: onP ? (3 * putt) / onP : null, spread: [Math.sqrt(l1), Math.sqrt(l2)], ppy };
}

/** (update 1505; 1506: the pin radar) The overlay with the heatmap taken off the green, and the green nothing stays on
 *  hatched red. The radar itself is drawn over the map (courseHeat.js paintHeat). Changes ov in place. */
export function paintAim(ov, A) {
  if (!ov?.canvas || !A) return ov;
  const { gw, gh, s } = ov, c = document.createElement("canvas"); c.width = gw; c.height = gh;
  const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(ov.canvas, 0, 0);
  const im = g.getImageData(0, 0, gw, gh), d = im.data;
  for (let k = 0; k < gw * gh; k++) if (A.mask[k]) d[k * 4 + 3] = 0; // (update 1511: the green left clear, no red hatch)
  g.putImageData(im, 0, 0);
  ov.canvas.width = 0; ov.canvas.height = 0; // (the old picture's memory back)
  ov.canvas = c; ov.aim = A;
  return ov;
}
