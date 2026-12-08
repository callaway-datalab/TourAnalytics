/*
 * (update 1251) Simulate Round, rebuilt: the numbers behind it (no drawing here).
 *
 *   The shot mix:   how many shots a round you'll face from each distance at this course. Two sources, and how much
 *                   each counts is always shown:
 *                     • the field here: every shot the field hit at this course (Course Insights' attempts ÷ its rounds)
 *                     • your history: the shots a round in your stats file, from every course you've played
 *                   Blended as (your rounds × yours + 20 × the field's) ÷ (your rounds + 20): the field counts as 20
 *                   rounds' worth, so with 10 rounds of your own the field still counts two thirds, with 80 a fifth.
 *   What to work on: the strokes at stake a round from each distance = shots a round × strokes lost a shot. Strokes lost
 *                   a shot is your recent form (your last 10 rounds) when they hold 12+ shots from that distance,
 *                   else your whole history. With no player: just how often it comes up here (the field).
 *   The shots:      a practice shot is one real shot the field hit at this course from that distance (any hole, any
 *                   pin), so the likeliest holes and spots come up most. With it, what the field did from around there.
 */
import { expectedStrokes } from "./roundCalc.js";

export const TEE = "Tee shots";
export const BINS = [TEE, ">220 yds", "200-220 yds", "180-200 yds", "160-180 yds", "140-160 yds", "120-140 yds", "100-120 yds", "50-100 yds", "30-50 yds", "<30 yds", ">25 ft", "20-25 ft", "15-20 ft", "10-15 ft", "5-10 ft", "3-5 ft"];
export const GROUPS = [["Off the tee", [TEE]], ["Approach", BINS.slice(1, 9)], ["Short game", ["30-50 yds", "<30 yds"]], ["Putting", BINS.slice(11)]];
GROUPS[1][1] = BINS.slice(1, 9).filter((b) => b !== "30-50 yds");
export const groupOf = (b) => GROUPS.find(([, l]) => l.includes(b))?.[0] || "";
export const isPuttBin = (b) => / ft$/.test(b);
export const K_FIELD = 20, RECENT_N = 10, RECENT_MIN = 12;

const ydBin = (d) => (d < 30 ? "<30 yds" : d < 50 ? "30-50 yds" : d < 100 ? "50-100 yds" : d < 120 ? "100-120 yds" : d < 140 ? "120-140 yds" : d < 160 ? "140-160 yds" : d < 180 ? "160-180 yds" : d < 200 ? "180-200 yds" : d < 220 ? "200-220 yds" : ">220 yds");
const ftBin = (f) => (f < 3 ? null : f < 5 ? "3-5 ft" : f < 10 ? "5-10 ft" : f < 15 ? "10-15 ft" : f < 20 ? "15-20 ft" : f < 25 ? "20-25 ft" : ">25 ft");
/** a distance's range: yards off the green, feet on it (putts under 3 ft: none) */
export const binOf = (d, onGreen) => (d == null ? null : onGreen ? ftBin(d) : ydBin(d));
/** a range's middle, in yards (feet on the green) */
export const binMid = (b) => { if (b === TEE) return 300; const m = /(\d+)-(\d+)/.exec(b); if (m) return (Number(m[1]) + Number(m[2])) / 2; const g = /^>(\d+)/.exec(b); if (g) return Number(g[1]) + 15; const l = /^<(\d+)/.exec(b); return l ? Number(l[1]) / 2 : 0; };

/* ------------------------------------------------ the stats file ------------------------------------------------ */
/** A stats-file row's distance label ("100-125 yds", "<5 ft", ">220") as one of our ranges, by its middle. */
export function binOfLabel(label, cat) {
  if (cat === "OTT") return TEE;
  const t = String(label || "").toLowerCase(); const ns = (t.match(/\d+(\.\d+)?/g) || []).map(Number); if (!ns.length) return null;
  const ft = /ft|feet|'/.test(t) || cat === "PUTT";
  let mid = ns.length >= 2 ? (ns[0] + ns[1]) / 2 : /^\s*[<≤]/.test(t) ? ns[0] / 2 : /^\s*[>≥]|\+/.test(t) ? ns[0] + (ft ? 5 : 15) : ns[0];
  if (ft && mid < 3) mid = 3.5; // (the stats file's "<5 ft" is mostly 3–5 ft putts)
  return binOf(mid, ft);
}
const dayOf = (rd) => { const t = Date.parse(rd.date); return Number.isFinite(t) ? t : null; };
/** A player's shots a round and strokes gained a shot, by range: all their rounds, and their last 10. */
export function playerProfile(rounds) {
  const rs = (rounds || []).filter((rd) => rd.shots?.length);
  if (!rs.length) return null;
  const sorted = [...rs].sort((a, b) => (dayOf(a) ?? 0) - (dayOf(b) ?? 0)), recent = new Set(sorted.slice(-RECENT_N));
  const B = Object.fromEntries(BINS.map((b) => [b, { w: 0, sg: 0, rw: 0, rsg: 0 }]));
  for (const rd of rs) for (const s of rd.shots) {
    const b = binOfLabel(s.dist, s.cat); if (!b || !B[b]) continue;
    B[b].w += s.w; B[b].sg += s.sg;
    if (recent.has(rd)) { B[b].rw += s.w; B[b].rsg += s.sg; }
  }
  const last = sorted.at(-1), first = sorted.slice(-RECENT_N)[0];
  return { rounds: rs.length, recentRounds: recent.size, recentFrom: first?.date || "", recentTo: last?.date || "",
    bins: Object.fromEntries(BINS.map((b) => { const o = B[b]; return [b, { perRound: o.w / rs.length, sgShot: o.w ? o.sg / o.w : null, shots: o.w, recentShots: o.rw, recentSgShot: o.rw ? o.rsg / o.rw : null }]; })) };
}

/* ------------------------------------------------ the field here ------------------------------------------------ */
/** The field's shots a round from each range at this course (attempts ÷ rounds; tee shots: the par 4s and 5s). */
export function fieldMix(I, pars) {
  const rounds = I?.sg?.fieldRounds || 0, att = I?.attempts || {};
  const out = Object.fromEntries(BINS.map((b) => [b, rounds ? (att[b] || 0) / rounds : null]));
  out[TEE] = (pars || []).filter((p) => p >= 4).length || null;
  return { rounds, perRound: out };
}

/** Every range: the field's, yours, the blend, how much each counts, strokes at stake and why. */
export function shotMix(field, prof) {
  const rows = BINS.map((b) => {
    const f = field.perRound[b], P = prof?.bins?.[b];
    const n = prof?.rounds || 0, mine = P && n ? P.perRound : null;
    let est, wMine = 0;
    if (b === TEE) { est = f ?? mine ?? 0; } // (the course decides how many tee shots: its par 4s and 5s)
    else if (mine != null && f != null) { wMine = n / (n + K_FIELD); est = wMine * mine + (1 - wMine) * f; }
    else { est = f ?? mine ?? 0; wMine = f == null && mine != null ? 1 : 0; }
    // strokes lost a shot: recent form when the last 10 rounds hold enough shots from here, else history
    let sgShot = null, sgFrom = null;
    if (P?.recentSgShot != null && P.recentShots >= RECENT_MIN) { sgShot = P.recentSgShot; sgFrom = "recent"; }
    else if (P?.sgShot != null && P.shots >= 5) { sgShot = P.sgShot; sgFrom = "history"; }
    const stake = sgShot != null ? est * sgShot : null; // per round (negative: losing)
    const trend = P?.recentSgShot != null && P?.sgShot != null && P.recentShots >= RECENT_MIN ? P.recentSgShot - P.sgShot : null;
    return { b, field: f, mine, est, wMine, sgShot, sgFrom, stake, trend, recentShots: P?.recentShots || 0, shots: P?.shots || 0 };
  });
  // priority: strokes lost a round (a player); how often it comes up (the field only)
  const hasP = rows.some((r) => r.stake != null);
  for (const r of rows) r.priority = hasP ? Math.max(0, -(r.stake ?? 0)) : r.est;
  const ranked = [...rows].filter((r) => r.priority > 0).sort((a, b) => b.priority - a.priority);
  ranked.forEach((r, i) => { r.rank = i + 1; });
  return { rows, hasP, ranked };
}

/** The words for a range's numbers: where the shots a round come from, and why it's ranked where it is. */
export function mixWhy(r, prof) {
  const pct = (v) => `${Math.round(v * 100)}%`;
  const freq = r.b === TEE ? "Tee shots: the par 4s and 5s here" : r.field != null && r.mine != null ? `${pct(r.wMine)} your history (${prof.rounds} rounds) · ${pct(1 - r.wMine)} the field here` : r.mine != null ? "Your history only (no field data here)" : "The field here only";
  const sg = (v) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`;
  const prio = r.sgFrom === "recent" ? `Recent form: ${sg(r.stake)} a round, from your last ${prof.recentRounds} rounds (${Math.round(r.recentShots)} shots)` : r.sgFrom === "history" ? `History: ${sg(r.stake)} a round, from all ${prof.rounds} rounds (too few recent shots to go on form)` : prof ? "No strokes gained from here in your file: ranked by how often it comes up" : "Field average: ranked by how often it comes up here";
  return { freq, prio };
}

/* ------------------------------------------------ the course's real shots ------------------------------------------------ */
const LI = ["tee", "fairway", "rough", "bunker", "green", "water", "other"];
const num0 = (v) => (v == null || v === "" ? null : Number(v));
/** The raw shots (courseRaw.loadRaw rows, image pixels), by hole, each with the next shot. pinMap(h, pid): the pin it shows as. */
export function indexRaw(rows, { lieName, clientKey, pinMap = (h, p) => p }) {
  const by = new Map(), trails = new Map();
  for (const r of rows || []) {
    const h = num0(r[6]), x = num0(r[13]), y = num0(r[14]); if (!h || x == null || y == null) continue;
    const lie = lieName(r[9]) || "other", idv = r[4] != null && r[4] !== "" ? r[4] : r[3];
    const pid0 = String(r[8] ?? "1").trim() || "1", pid = pinMap(h, pid0);
    if (pid == null) continue;
    const q = { h, pid, st: num0(r[10]), lie, L: LI.includes(lie) ? LI.indexOf(lie) : 6, v: num0(r[15]), d: num0(r[21]) ?? num0(r[18]), x, y, px: num0(r[16]), py: num0(r[17]), key: idv != null ? clientKey(String(Number.isFinite(Number(idv)) ? Number(idv) : idv)) : null, nx: null, y0: r[0] };
    const H = by.get(h) || by.set(h, { par: null, shots: [], ppy: null }).get(h);
    if (H.par == null && num0(r[7])) H.par = num0(r[7]);
    H.shots.push(q);
    const tk = `${h}|${q.key}|${r[0]}|${r[5]}|${r[1] ?? ""}`;
    (trails.get(tk) || trails.set(tk, []).get(tk)).push(q);
  }
  for (const T of trails.values()) { T.sort((a, b) => (a.st ?? 0) - (b.st ?? 0)); T.forEach((q, i) => { q.nx = T[i + 1] || null; q.out = T.length - i; }); }
  for (const [, H] of by) {
    const rs = H.shots.filter((q) => q.lie !== "green" && q.d > 15 && q.px != null).slice(0, 4000).map((q) => Math.hypot(q.x - q.px, q.y - q.py) / q.d).sort((a, b) => a - b);
    H.ppy = rs.length ? rs[Math.floor(rs.length / 2)] : 3;
  }
  return by;
}
export const ydOf = (q) => (q.d == null ? null : q.lie === "green" ? q.d / 3 : q.d);
/** A raw shot's range (tee shots on par 4s and 5s: "Tee shots"). */
export function qBin(q, par) {
  if (q.st === 1 && (par || 4) >= 4 && q.lie === "tee") return TEE;
  if (q.lie === "water" || q.lie === "other" || q.v == null) return null;
  return binOf(q.d, q.lie === "green");
}
/** n practice shots: a range picked by how often it comes up (among those chosen), then one real shot from it. */
export function sampleShots(idx, chosen, weights, n, rnd = Math.random) {
  const pools = new Map(chosen.map((b) => [b, []]));
  for (const [, H] of idx) for (const q of H.shots) { if (q.v == null || !q.nx || q.px == null) continue; const b = qBin(q, H.par); if (pools.has(b)) pools.get(b).push(q); }
  const live = chosen.filter((b) => pools.get(b).length);
  if (!live.length) return [];
  const tot = live.reduce((t, b) => t + (weights[b] || 0.01), 0), out = [], seen = new Set();
  for (let i = 0; i < n * 6 && out.length < n; i++) {
    let u = rnd() * tot, b = live[0]; for (const x of live) { u -= weights[x] || 0.01; if (u <= 0) { b = x; break; } }
    const P = pools.get(b), q = P[Math.floor(rnd() * P.length)];
    const k = `${q.h}|${q.pid}|${Math.round(q.x / 12)}|${Math.round(q.y / 12)}`;
    if (seen.has(k) && i < n * 4) continue;
    if (out.length && out.at(-1).q.h === q.h && i < n * 4) continue; // (not the same hole twice running)
    seen.add(k); out.push({ b, q });
  }
  return out;
}

/** What the field did from around a spot: same hole, same pin (all pins when too few), the same kind of lie, within a few yards. */
export function spotReport(idx, q, key = null) {
  const H = idx.get(q.h); if (!H) return null;
  const ppy = H.ppy || 3, putt = q.lie === "green", tee = q.lie === "tee";
  const cls = (L) => (L === "green" ? "g" : L === "bunker" ? "b" : L === "tee" ? "t" : "f");
  const c0 = cls(q.lie), yd0 = ydOf(q) || 0;
  const cand = H.shots.filter((o) => o.nx !== undefined && o.v != null && cls(o.lie) === c0 && o.d != null && (tee ? o.st === 1 : true));
  let R = tee ? 0 : putt ? 1.3 : Math.max(5, yd0 * 0.05), pool = [], allPins = false;
  const near = (o, r) => (tee ? true : Math.hypot(o.x - q.x, o.y - q.y) / ppy <= r);
  for (let k = 0; k < 6; k++) { pool = cand.filter((o) => o.pid === q.pid && near(o, R)); if (pool.length >= 30 || tee) break; R *= 1.45; }
  if (pool.length < 12 && !tee) { allPins = true; pool = cand.filter((o) => Math.abs((ydOf(o) || 0) - yd0) <= Math.max(3, yd0 * 0.08) && near(o, R * 1.5)); }
  if (!pool.length) return null;
  const n = pool.length, pinX = q.px, pinY = q.py;
  const holed = pool.filter((o) => !o.nx).length;
  const onG = pool.filter((o) => o.nx && o.nx.lie === "green");
  const proxFt = onG.map((o) => o.nx.d).filter((v) => v != null).sort((a, b) => a - b);
  // the misses, against the line from the spot to the pin (short / long; left / right as you face the pin)
  const ux = pinX - q.x, uy = pinY - q.y, L = Math.hypot(ux, uy) || 1, dx = ux / L, dy = uy / L;
  const miss = { short: 0, long: 0, left: 0, right: 0, bunker: 0, n: 0 };
  for (const o of pool) { const x = o.nx; if (!x || x.lie === "green" || putt || tee) continue; miss.n++;
    const ax = x.x - pinX, ay = x.y - pinY, along = ax * dx + ay * dy, side = ax * -dy + ay * dx;
    if (Math.abs(along) >= Math.abs(side)) miss[along > 0 ? "long" : "short"]++; else miss[side > 0 ? "right" : "left"]++;
    if (x.lie === "bunker") miss.bunker++; }
  const out = { 1: 0, 2: 0, 3: 0, 4: 0 }; for (const o of pool) out[Math.min(4, Math.max(1, Math.round(o.v)))]++;
  const avgV = pool.reduce((t, o) => t + o.v, 0) / n;
  const lieE = { tee: "Tee box", fairway: "Fairway", rough: "Rough", bunker: "Bunker", green: "Green" }[q.lie] || "Rough";
  const base = expectedStrokes(lieE, q.d);
  // putts: holed, three-putts, the leave of the misses
  const leave = putt ? pool.filter((o) => o.nx && o.nx.lie === "green").map((o) => o.nx.d).sort((a, b) => a - b) : [];
  const med = (a) => (a.length ? a[Math.floor(a.length / 2)] : null);
  // where the field's next shots finished (for the picture) and each one's expected strokes after (to rank a shot against)
  const ends = pool.map((o) => (o.nx ? { x: o.nx.x, y: o.nx.y, lie: o.nx.lie, d: o.nx.d } : { x: pinX, y: pinY, lie: "holed", d: 0 }));
  const endE = ends.map((e) => (e.lie === "holed" ? 0 : expectedStrokes({ tee: "Tee box", fairway: "Fairway", rough: "Rough", bunker: "Bunker", green: "Green" }[e.lie] || "Rough", e.d))).sort((a, b) => a - b);
  const mineList = key ? pool.filter((o) => o.key === key) : [];
  const tees = tee ? pool.map((o) => (o.nx ? Math.hypot(o.nx.x - o.x, o.nx.y - o.y) / ppy : null)).filter((v) => v != null).sort((a, b) => a - b) : [];
  const fwyHit = tee ? pool.filter((o) => o.nx?.lie === "fairway").length / n : null;
  return { n, R: Math.round(R), allPins, ppy, putt, tee, holed: holed / n, green: (onG.length + holed) / n, proxFt: med(proxFt), miss, out, avgV, base, leave: med(leave),
    three: putt ? pool.filter((o) => o.v >= 3).length / n : null, ends, endE, mine: mineList.length ? { n: mineList.length, avgV: mineList.reduce((t, o) => t + o.v, 0) / mineList.length } : null,
    drive: med(tees), fwyHit };
}
/** Strokes gained for a practice shot: expected from the start, less one, less expected from where it finished. */
export function shotSGOf(q, end) {
  const lieE = (l) => ({ tee: "Tee box", fairway: "Fairway", rough: "Rough", bunker: "Bunker", green: "Green", fringe: "Fringe" }[l] || "Rough");
  const s0 = expectedStrokes(lieE(q.lie), q.d);
  const e1 = end.lie === "holed" ? 0 : expectedStrokes(lieE(end.lie), end.d);
  return { sg: s0 - 1 - e1, endE: e1 };
}
/** The share of the field's shots from here that finished worse than e (expected strokes after). */
export const beatShare = (rep, e) => (rep?.endE?.length ? rep.endE.filter((v) => v > e + 1e-9).length / rep.endE.length : null);
