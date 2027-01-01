// (update 1255) Shot Map: distance against lie for one stat at a time, instead of one long table.
// Pick a part of the game and a stat (strokes gained a shot, Hit Green %, Pin-High %, Proximity …): a grid with a row for
// each distance and a column for each lie (All lies first), every cell coloured from worst (red) to best (green). Tap a cell
// for every stat from that distance and lie. With two sides (Compare), each cell shows both and is tinted toward the
// better one.
//
// sides: [{ name, tag, col, rounds }], rounds with .shots (cat, lie, dist, sg, w) and .obs (k, cat, lie, dist, v, w).
import { el, mount } from "./ui.js";
import { pmSel } from "./pmSel.js"; // (update 1333: the dropdown pills on phones)
import { statDef, fmtStat, breakParts } from "./sg.js";

const PARTS = [["OTT", "Off the tee"], ["APP", "Approach"], ["ARG", "Around the green"], ["PUTT", "Putting"]];
const MIN = 5; // a cell needs this many shots to be coloured
const SG = "__sg";
const ATT = "__att"; // (update 1263) attempts a round from each distance and lie
const SGR = "__sgr"; // (update 1265) strokes gained a round from each distance and lie
const fromShots = (k) => k === SG || k === ATT || k === SGR;
/* (update 1342) off the tee: Foul Ball Left / Right and OTT Left / Right Miss, counts in the stats file (stat types the app
   keeps under their own names: "x:foulballleft"…); Foul ball % is the foul balls over the drives (the tee shots' attempts) */
const FOUL = "__foul";
const MISS_KEYS = new Set(["foulL", "foulR", "missL", "missR"]);
const MISSD = "__missd"; /* (update 1624) off the tee: the misses left against right, as 100% bars (missed fairways, foul balls) */
const kOf = (k) => { const q = String(k || ""); if (!q.startsWith("x:")) return q; const t = q.slice(2), side = /left/.test(t) ? "L" : /right/.test(t) ? "R" : "";
  return side && /foul/.test(t) ? `foul${side}` : side && /miss/.test(t) ? `miss${side}` : q; };
/* (update 1359) the launch numbers: in a distance's pop-up only (no chips of their own on the Stats page) */
const POP_ONLY = new Set(["ballSpeed", "backSpin", "launchAngle", "sideAngle", "apex"]);
const ONE_LIE = new Set(["OTT", "PUTT"]); // (update 1263) one lie each, so no "All lies" column (it only repeated it)
const LIE_ORDER = ["tee box", "fairway", "first cut", "rough", "primary rough", "intermediate rough", "bunker", "fairway bunker", "greenside bunker", "fringe", "green", "recovery", "native area", "other"];
/* (update 1351) tee shots by club: Driver, then Non-Driver Woods, then Non-Driver Irons (an older file's plain Non-Driver after the Driver) */
const teeRank = (t) => { const q = String(t).toLowerCase().replace(/[^a-z]/g, ""); return !/driver/.test(q) || /\d/.test(String(t)) ? null : q.includes("nondriver") ? (q.includes("wood") ? 1 : q.includes("iron") ? 2 : 1.5) : 0; };
const lead = (s) => { const tr = teeRank(s); if (tr != null) return 20000 + tr; const m = /(\d+(?:\.\d+)?)/.exec(String(s)); const v = m ? Number(m[1]) : 9999; const t = String(s).trim(); return (/ft/i.test(t) ? 0 : 10000) + (/^</.test(t) ? v - 0.5 : /^>/.test(t) ? v + 0.5 : v); };
const lieKey = (l) => (l == null || l === "" ? null : String(l).trim());
// (update 1325) a putt's breaks in order: uphill, flat, downhill (then anything else), each left to right, straight, right to left
export const brkSort = (a, b) => { const sl = (x) => { const t = String(x).toLowerCase(); return /up/.test(t) ? 0 : /flat|level/.test(t) ? 1 : /down/.test(t) ? 2 : 3; }, dr = (x) => { const t = String(x).toLowerCase().replace(/[^a-z0-9]/g, ""); return /l2r|lefttoright|lr$/.test(t) ? 0 : /straight|str/.test(t) ? 1 : /r2l|righttoleft|rl$/.test(t) ? 2 : 3; };
  return sl(a) - sl(b) || dr(a) - dr(b) || String(a).localeCompare(String(b)); };
export const brkName = (b) => (b === "*" ? "All breaks" : String(b).replace(/[-_]+/g, " \u00b7 ").replace(/\bL2R\b/i, "L to R").replace(/\bR2L\b/i, "R to L"));
const lieRank = (l) => { const i = LIE_ORDER.indexOf(String(l).toLowerCase()); return i < 0 ? 99 : i; };
/* (update 1665) a putt's miss type (the puttMissType column): its missed putts from one distance and break, by type */
const PM_TYPES = ["Short", "Long", "High Side", "Low Side"];
function pmOf(rounds, d, b) { const by = new Map(); let n = 0;
  for (const rd of rounds || []) for (const x of rd.shots || []) if (x.pm && x.cat === "PUTT" && x.dist === d && (b === "*" || x.brk === b)) { const w = Number(x.w) || 1; by.set(x.pm, (by.get(x.pm) || 0) + w); n += w; }
  return { n, by }; }
/* (update 1674) every missed putt with a miss type, in one pass: by distance (and each distance's breaks), and in all */
function pmTally(rounds) { const by = new Map(), tot = new Map();
  for (const rd of rounds || []) for (const x of rd.shots || []) { if (x.cat !== "PUTT") continue; const pm = x.pm; if (!pm || !x.dist) continue; const w = Number(x.w) || 1;
    const o = by.get(x.dist) || by.set(x.dist, { n: 0, by: new Map(), brk: new Map() }).get(x.dist); o.n += w; o.by.set(pm, (o.by.get(pm) || 0) + w); tot.set(pm, (tot.get(pm) || 0) + w);
    if (x.brk) { const b = o.brk.get(x.brk) || o.brk.set(x.brk, { n: 0, by: new Map() }).get(x.brk); b.n += w; b.by.set(pm, (b.by.get(pm) || 0) + w); } }
  return { by, tot }; }
/* the tour's (every player in the field together), worked out once a field */
const pmTourMemo = new WeakMap();
function pmTour(rankField) { let t = pmTourMemo.get(rankField); if (!t) { t = pmTally(rankField.flat()); pmTourMemo.set(rankField, t); } return t; }
const state = { part: null, stat: null, lie: null, brk: "*", pmOpen: null, split: null, brkView: null }; // (update 1325) brk: a putt's break, or "*" for every break

/* (update 1263) a side's shots / observations for one part and stat, kept, so ranking against the field stays quick */
const LISTS = new WeakMap();
function listOf(rounds, part, stat, b = "*") {
  let m = LISTS.get(rounds); if (!m) LISTS.set(rounds, (m = new Map()));
  const key = `${part}|${fromShots(stat) ? SG : stat}|${b}`; if (m.has(key)) return m.get(key);
  const list = [];
  if (b !== "*") { for (const x of listOf(rounds, part, stat)) if (x.brk === b) list.push(x); m.set(key, list); return list; } // (update 1325: one break)
  if (fromShots(stat)) { for (const rd of rounds) for (const x of rd.shots || []) if (x.cat === part && x.dist) list.push(x); }
  else for (const rd of rounds) for (const o of rd.obs || []) { const k = kOf(o.k); if ((stat === FOUL ? k === "foulL" || k === "foulR" : k === stat) && o.cat === part && o.v != null && Number.isFinite(o.v)) list.push(o); }
  m.set(key, list); return list;
}
const NRD = new WeakMap();
const roundsWithShots = (rounds) => { if (!NRD.has(rounds)) NRD.set(rounds, rounds.filter((rd) => rd.shots?.length).length); return NRD.get(rounds); };

/** what a stat is worth in a cell: { v, w } (weighted), or null */
function cellOf(side, part, stat, d, l, b = "*") { // (update 1325) b: one break of a putt, or "*"
  // d / l: a value, or "*" for all of them
  if (fromShots(stat)) {
    let sg = 0, w = 0;
    for (const x of listOf(side.rounds, part, stat, b)) {
      if (d !== "*" && x.dist !== d) continue;
      if (l !== "*" && lieKey(x.lie) !== l) continue;
      sg += x.sg || 0; w += x.w || 1;
    }
    if (!w) return null;
    if (stat === ATT || stat === SGR) { const n = roundsWithShots(side.rounds); return n ? { v: (stat === ATT ? w : sg) / n, w } : null; }
    return { v: sg / w, w };
  }
  if (stat === FOUL) { /* (update 1342) foul balls ÷ drives, there */
    const inC = (x) => (d === "*" || x.dist === d) && (l === "*" || lieKey(x.lie) === l || lieKey(x.lie) == null);
    let n = 0, dr = 0; for (const o of listOf(side.rounds, part, FOUL)) if (inC(o)) n += o.v; for (const x of listOf(side.rounds, part, SG)) if (inC(x)) dr += x.w || 1;
    return dr && listOf(side.rounds, part, FOUL).length ? { v: (100 * n) / dr, w: dr, n } : null; }
  const list = listOf(side.rounds, part, stat, b);
  const pool = (xs) => { let s = 0, w = 0; for (const o of xs) { s += o.v * (o.w || 1); w += o.w || 1; } return w ? { v: s / w, w } : null; };
  // a file's own "every lie" / "every distance" rows when it has them, else the rows pooled
  const pick = (xs, wholeTest) => { const whole = xs.filter(wholeTest); return pool(whole.length ? whole : xs.filter((o) => !wholeTest(o))); };
  if (d !== "*" && l !== "*") return pool(list.filter((o) => o.dist === d && lieKey(o.lie) === l));
  if (d !== "*") return pick(list.filter((o) => o.dist === d), (o) => lieKey(o.lie) == null);
  if (l !== "*") return pick(list.filter((o) => lieKey(o.lie) === l), (o) => !o.dist);
  return pick(list, (o) => !o.dist && lieKey(o.lie) == null);
}

/** the distances and lies a part has for a stat (any side) */
function axes(sides, part, stat) {
  if (stat === FOUL) return axes(sides, part, SG);
  if (stat === MISSD && part === "PUTT") { const ds = new Set(), bs = new Set(); for (const s of sides) for (const rd of s.rounds) for (const x of rd.shots || []) if (x.cat === "PUTT" && x.pm && x.dist) { ds.add(x.dist); if (x.brk) bs.add(x.brk); } return { ds: [...ds].sort((a, b) => lead(a) - lead(b) || a.localeCompare(b)), ls: [], bs: [...bs].sort(brkSort) }; } /* (update 1674) */
  if (stat === MISSD) { const ds = new Set(); for (const s of sides) for (const rd of s.rounds) for (const o of rd.obs || []) if (o.cat === part && o.dist && MISS_KEYS.has(kOf(o.k))) ds.add(o.dist); return { ds: [...ds].sort((a, b) => lead(a) - lead(b) || a.localeCompare(b)), ls: [], bs: [] }; }
  const ds = new Set(), ls = new Set(), bs = new Set();
  for (const s of sides) for (const rd of s.rounds) {
    if (fromShots(stat)) { for (const x of rd.shots || []) if (x.cat === part && x.dist) { ds.add(x.dist); const l = lieKey(x.lie); if (l) ls.add(l); if (x.brk) bs.add(x.brk); } }
    else for (const o of rd.obs || []) if (kOf(o.k) === stat && o.cat === part) { if (o.dist) ds.add(o.dist); const l = lieKey(o.lie); if (l) ls.add(l); if (o.brk) bs.add(o.brk); }
  }
  return { ds: [...ds].sort((a, b) => lead(a) - lead(b) || a.localeCompare(b)), ls: [...ls].sort((a, b) => lieRank(a) - lieRank(b) || a.localeCompare(b)), bs: [...bs].sort(brkSort) };
}

/** the stats a part has at a distance or a lie (strokes gained first) */
function statsFor(sides, part) {
  const ks = new Set(), any = { sg: false };
  for (const s of sides) for (const rd of s.rounds) {
    for (const x of rd.shots || []) if (x.cat === part && x.dist) { any.sg = true; if (x.pm && part === "PUTT") any.pm = true; } /* (update 1674) putts with a miss type */
    for (const o of rd.obs || []) if (o.cat === part && (o.dist || lieKey(o.lie)) && o.k !== "sg") { const k = kOf(o.k); if (k === "foulL" || k === "foulR") any.foul = true; else if (k === "missL" || k === "missR") any.miss = true; else if (!MISS_KEYS.has(k)) ks.add(o.k); }
  }
  if (any.foul && any.sg) ks.add(FOUL); /* (update 1342) the misses themselves: in a distance's pop-up */
  if (any.miss || any.foul || any.pm) ks.add(MISSD);
  const order = ["hitGreen", "pinHigh", "onLine", "prox", "fwy", FOUL, MISSD, "drive", "ballSpeed", "backSpin", "launchAngle", "sideAngle", "apex", "ud", "make", "goodLag", "threePutt"];
  return [...(any.sg ? [SGR, SG] /* (update 1336: SG/Round first) */ : []), ...[...ks].sort((a, b) => ((order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99)) || a.localeCompare(b))];  /* (update 1267) no Attempts/Rnd button */
}
const defOf = (k) => (k === MISSD ? { key: MISSD, label: "Miss distribution", higher: null } : k === FOUL ? { key: FOUL, label: "Foul ball %", higher: false, dp: 1, pct: true, help: "Foul balls (big misses and out of bounds, left and right) out of every tee shot." } : k === SG ? { key: SG, label: "SG a shot", higher: true, dp: 3 } : k === SGR ? { key: SGR, label: "SG a round", higher: true, dp: 2 } : k === ATT ? { key: ATT, label: "Attempts / round", higher: null, dp: 1 } : statDef(k));
const fmtOf = (k, v) => (v == null ? "—" : k === FOUL ? `${v.toFixed(1)}%` : k === ATT ? v.toFixed(1) : k === SGR ? `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}` : k === SG ? `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(3)}` : fmtStat(defOf(k), v));
/* (update 1335) labels with their unit: SG/Shot, Make %, Proximity (ft), Distance (yds), Ball speed (mph) */
const short = (k) => ({ [MISSD]: "Miss distribution", [SG]: "SG/Shot", [SGR]: "SG/Round", [ATT]: "Attempts/Rnd", hitGreen: "Hit green %", pinHigh: "Pin high %", onLine: "On line %", prox: "Proximity", fwy: "Fairway %", [FOUL]: "Foul ball %", drive: "Distance", ballSpeed: "Ball speed", backSpin: "Back spin", launchAngle: "Launch angle", sideAngle: "Side angle", apex: "Apex", /* (update 1357: no units, so the chips fit on one line; the values carry them) */ ud: "Up & down %", make: "Make %", goodLag: "Good lag %", threePutt: "3-putt" }[k] || defOf(k).label);

/** the Shot Map. opts: { sides, popup (title, body, kick), kick, title } */
/** (update 1276) the shot map's sums for other pages (Comparisons' Distance by distance) */
export const smxCalc = { cellOf: (...a) => cellOf(...a), axes: (...a) => axes(...a), statsFor: (...a) => statsFor(...a), defOf: (k) => defOf(k), fmtOf: (k, v) => fmtOf(k, v), short: (k) => short(k), SG, SGR, MIN, ONE_LIE };
/* (update 1453) "Me" (entered rounds): plain bars of the value itself on a fixed scale for each stat, not a rank among the tour's
   players. [lo, hi, diverging (bars from 0)] */
function rawScale(k, part) {
  if (k === SG) return [-0.5, 0.5, true];
  if (k === SGR) return [-1, 1, true];
  if (k === FOUL) return [0, 20, false];
  if (k === "prox") return part === "PUTT" ? [0, 10, false] : part === "ARG" ? [0, 25, false] : [0, 60, false];
  if (k === "drive") return [200, 340, false];
  if (defOf(k).pct) return [0, 100, false];
  return null; // (another stat from the file: its own values set the scale)
}
export function shotMap({ sides, popup, kick = "Shot map", title = "Distance × lie", cls = "", rankField = null, ordinal = null, flip = false, raw = false, only = null }) {
  const box = el("section", { class: `smx ${cls}` });
  const two = sides.length >= 2, many = sides.length > 2; /* (update 1256) three or more (battle royale): each cell shows the leader */
  const parts = PARTS.filter(([c]) => (!only || c === only) && statsFor(sides, c).length); /* (update 1681) only: one part (Player Stats' part pages) */
  if (!parts.length) return null;
  const draw = () => {
    if (!parts.some(([c]) => c === state.part)) state.part = parts.find(([c]) => c === "OTT")?.[0] || parts[0][0]; /* (update 1352: Off the tee first) */
    const part = state.part, stats = statsFor(sides, part).filter((k) => (!flip || !POP_ONLY.has(k) || part === "OTT") && !(k === MISSD && part === "PUTT" && two)); /* (update 1359) Stats page: no launch-number chips; (update 1682) but Off the tee has them (ball speed, back spin, launch, side angle, apex) */
    if (!stats.includes(state.stat)) state.stat = stats.includes(SGR) ? SGR : stats[0]; /* (update 1335: SG/Round first) */ /* (update 1268) strokes gained a shot first (Approach is the first part shown) */
    const stat = state.stat, def = defOf(stat), { ds, ls, bs } = axes(sides, part, stat);
    // (update 1325) Putting, one break at a time (Player Stats): the Break buttons under the lie's
    const brkOn = flip && part === "PUTT" && bs.length > 0;
    const B = !flip && brkOn && bs.includes(state.brk) ? state.brk : "*"; /* (update 1340) Player Stats: every break here, one row each in the pop-up */
    const brkChips = brkOn ? el("div", { class: "smx-lies smx-brks", role: "group", "aria-label": "Break" }, [["*", ...bs].map((x) => { const b = el("button", { type: "button", class: `smx-lie${x === B ? " on" : ""}`, "aria-pressed": String(x === B) }, brkName(x)); b.addEventListener("click", () => { state.brk = x; draw(); }); return b; })]) : null;
    const cols = ONE_LIE.has(part) && ls.length ? ls : ["*", ...ls], rows = stat === "goodLag" && ds.length ? ds : ["*", ...ds]; /* (update 1267) Good lag %: no "All" distance */
    /* (update 1263) one side with a field to rank against: under each value their rank among the players with MIN+ shots
       there (Attempts/Rnd: most attempts first); else the number of shots as before */
    const field = !two && !raw && rankField?.length && ordinal ? rankField.map((rounds) => ({ rounds })) : null;
    const rankK = (k, c, d, l, b = B) => {
      const hi = k === ATT ? true : defOf(k).higher; if (!field || hi == null || !c || c.w < MIN) return null;
      const others = []; for (const p of field) { const o = cellOf(p, part, k, d, l, b); if (o && o.w >= MIN) others.push(o.v); }
      if (others.length < 10) return null;
      /* (update 1564) and the tour's spread there, for the bar: its worst, median and best values (the player among them) */
      const all = [...others, c.v].sort((a, z) => a - z), med = all.length % 2 ? all[(all.length - 1) / 2] : (all[all.length / 2 - 1] + all[all.length / 2]) / 2;
      return { r: others.filter((y) => (hi === false ? y < c.v - 1e-12 : y > c.v + 1e-12)).length + 1, of: others.length + 1, sc: { worst: hi === false ? all[all.length - 1] : all[0], med, best: hi === false ? all[0] : all[all.length - 1] } };
    };
    const rankOf = (c, d, l) => rankK(stat, c, d, l);
    /* (update 1564) a value on the tour's scale there: 0 its worst, 0.5 its median, 1 its best (each half stretched on its own) */
    const valPos = (v, { worst, med, best }) => { const half = (a, z) => (Math.abs(z - a) < 1e-12 ? 1 : (v - a) / (z - a)); const f = (best - med) * (v - med) >= 0 ? 0.5 + 0.5 * half(med, best) : 0.5 * half(worst, med); return Math.max(0, Math.min(1, f)); };
    /* (update 1358) a stat with no better or worse (back spin, launch and side angle, apex): the tour's average there instead of a rank */
    const tourAvg = (k, d, l, b = B) => { if (!field) return null; let t = 0, n = 0; for (const p of field) { const o = cellOf(p, part, k, d, l, b); if (o && o.w >= MIN && Number.isFinite(o.v)) { t += o.v; n++; } } return n >= 3 ? t / n : null; };
    const unranked = field && defOf(stat).higher == null && stat !== ATT;
    // every cell's numbers, each side
    const C = rows.map((d) => cols.map((l) => sides.map((s) => cellOf(s, part, stat, d, l, B))));
    // the colour scale: strokes gained around 0 (the tour baseline); anything else from its lowest to its highest here
    const vs = C.flat(2).filter((c) => c && c.w >= MIN).map((c) => c.v);
    const lo = Math.min(...vs), hi = Math.max(...vs), amp = Math.max(1e-9, ...vs.map(Math.abs));
    const good = (v) => { if (v == null || !vs.length) return null; let t = stat === SG || stat === SGR ? 0.5 + v / (2 * amp) : hi > lo ? (v - lo) / (hi - lo) : 0.5; if (def.higher === false) t = 1 - t; return def.higher == null ? null : Math.max(0, Math.min(1, t)); };
    const hue = (t) => Math.round(120 * t);
    const cell = (ri, ci) => {
      const cs = C[ri][ci], d = rows[ri], l = cols[ci], all = d === "*" || l === "*";
      const ok = cs.map((c) => c && c.w >= MIN);
      let body, style = "", cls = `smx-c${all ? " all" : ""}`;
      if (!two) {
        const c = cs[0];
        if (!c) { body = [el("b", {}, "·")]; cls += " none"; }
        else {
          /* (update 1266) with a field to rank against, the colour is the rank there (top of the field green, bottom red), so 15 ft
             from 75 yds and 40 ft from 200 yds sit on the same scale. Attempts/Rnd: fewest to most among the players, in blue */
          const rk = rankOf(c, d, l), tr = rk && rk.of > 1 ? 1 - (rk.r - 1) / (rk.of - 1) : null;
          const t = field ? (stat === ATT ? null : tr) : ok[0] ? good(c.v) : null;
          if (field && stat === ATT && tr != null) { style = `background:rgba(95,178,242,${(0.07 + 0.5 * tr).toFixed(2)});color:${tr > 0.55 ? "#eaf4fd" : "#b9dcf8"}`; cls += " qty"; }
          else if (t != null) style = `--h:${hue(t)}`; else if (!ok[0]) cls += " few"; /* (update 1263) a stat with no better or worse is plain, not faded */
          const ta = unranked ? tourAvg(stat, d, l) : null;
          body = [el("b", {}, fmtOf(stat, c.v)), rk ? el("small", { class: "smx-rk", title: `${ordinal(rk.r)} of ${rk.of}` }, ordinal(rk.r)) : ta != null ? el("small", { class: "smx-ta", title: "The tour's average from here" }, `Tour ${fmtOf(stat, ta)}`) : el("small", {}, field ? "" : `${Math.round(c.w)}`)]; }
      } else if (many) {
        /* the best side here (each needs MIN+ shots): its letter and number, the cell tinted its colour */
        const ranked = cs.map((c, i) => ({ c, i })).filter((x) => x.c && x.c.w >= MIN).sort((x, y) => (def.higher === false ? x.c.v - y.c.v : y.c.v - x.c.v));
        if (!cs.some(Boolean)) { body = [el("b", {}, "·")]; cls += " none"; }
        else if (ranked.length < 2 || def.higher == null) { body = [el("b", {}, "—"), el("small", {}, ranked.length < 2 ? "too few" : "")]; cls += " few"; }
        else { const top = ranked[0], s0 = sides[top.i]; style = `--c:${s0.col}`; cls += " lead";
          body = [el("span", { class: "smx-lt" }, [el("span", { class: "smx-tag" }, s0.tag), el("b", {}, fmtOf(stat, top.c.v))]), el("small", {}, `best of ${ranked.length}`)]; }
      } else {
        const [a, b] = cs;
        if (!a && !b) { body = [el("b", {}, "·")]; cls += " none"; }
        else {
          let win = null; if (ok[0] && ok[1] && def.higher != null && Math.abs(a.v - b.v) > 1e-9) win = (a.v > b.v) === (def.higher !== false) ? 0 : 1;
          if (win != null) { cls += win ? " wb" : " wa"; } else if (!(ok[0] && ok[1])) cls += " few";
          body = [el("b", { class: `a${win === 0 ? " w" : ""}` }, a ? fmtOf(stat, a.v) : "—"), el("b", { class: `b${win === 1 ? " w" : ""}` }, b ? fmtOf(stat, b.v) : "—")];
        }
      }
      const btn = el("button", { type: "button", class: cls, style: style || null, "aria-label": `${d === "*" ? "All distances" : d}, ${l === "*" ? "all lies" : l}` }, body);
      btn.addEventListener("click", () => detail(d, l));
      return btn;
    };
    /* (update 1342) off the tee: the missed fairways split left and right (one 100% bar, the tour's split marked) and the
       foul balls each way, from this distance */
    const sumK = (rounds, key, d) => { let t = 0, any = false; for (const rd of rounds) for (const o of rd.obs || []) if (o.cat === part && kOf(o.k) === key && (d === "*" || o.dist === d) && Number.isFinite(o.v)) { t += o.v; any = true; } return any ? t : null; };
    const missBlock = (d) => {
      const R = sides[0].rounds, L = sumK(R, "missL", d), Rt = sumK(R, "missR", d), fL = sumK(R, "foulL", d), fR = sumK(R, "foulR", d);
      if (L == null && Rt == null && fL == null && fR == null) return null;
      const tot = (L || 0) + (Rt || 0), pL = tot ? (100 * (L || 0)) / tot : null;
      let fl = 0, ft = 0; for (const p of field || []) { const a = sumK(p.rounds, "missL", d), b = sumK(p.rounds, "missR", d); if (a != null || b != null) { fl += a || 0; ft += (a || 0) + (b || 0); } }
      const tourL = ft >= 20 ? (100 * fl) / ft : null, drives = cellOf(sides[0], part, FOUL, d, "*");
      const pc = (v) => `${Math.round(v)}%`, cnt = (n) => `${Math.round(n)}`;
      const foulN = (fL || 0) + (fR || 0);
      return el("div", { class: "smx-miss" }, [
        el("p", { class: "smx-miss-h" }, "Missed fairways"),
        pL == null ? el("p", { class: "smx-note" }, "No missed fairways recorded from here.") : el("div", { class: "smx-mbar" }, [
          el("i", { class: "l", style: `width:${pL}%` }, pL >= 12 ? `${pc(pL)}` : ""), el("i", { class: "r", style: `width:${100 - pL}%` }, 100 - pL >= 12 ? `${pc(100 - pL)}` : ""),
          tourL != null ? el("b", { style: `left:${tourL}%`, title: `Tour: ${pc(tourL)} left` }) : null]),
        pL == null ? null : el("div", { class: "smx-mkey" }, [el("span", { class: "l" }, `Left miss ${pc(pL)} (${cnt(L || 0)})`), el("span", { class: "r" }, `Right miss ${pc(100 - pL)} (${cnt(Rt || 0)})`)]),
        el("p", { class: "smx-mtxt" }, `Foul balls: ${cnt(fL || 0)} left, ${cnt(fR || 0)} right${drives?.w ? ` (${cnt(foulN)} of ${cnt(drives.w)} tee shots, ${(100 * foulN / drives.w).toFixed(1)}%)` : ""}.${tourL != null ? ` The tour misses ${pc(tourL)} left, ${pc(100 - tourL)} right (the mark on the bar).` : ""}`)]);
    };
    const detail = (d, l) => {
      const dl = d === "*" ? "All distances" : d, ll = l === "*" ? "all lies" : l;
      const rkTag = (k, c, dd, lx) => { const rk = rankK(k, c, dd, lx), ta = !rk && field && defOf(k).higher == null && c.w >= MIN ? tourAvg(k, dd, lx) : null;
        return el("small", { class: "smx-prk" }, rk ? ordinal(rk.r) : ta != null ? `Tour ${fmtOf(k, ta)}` : c.w < MIN ? `under ${MIN} shots` : ""); };
      /* (update 1359) the Stats page: only what has no chip of its own (the launch numbers); the chips' stats are on the page already */
      const rowsD = statsFor(sides, part).filter((k) => !flip || POP_ONLY.has(k)).map((k) => ({ k, cs: sides.map((s) => cellOf(s, part, k, d, l, B)), base: sides.map((s) => (l === "*" ? null : cellOf(s, part, k, d, "*", B))) })).filter((r) => r.cs.some(Boolean));
      const head = el("tr", {}, [el("th", {}, ""), ...sides.map((s) => el("th", { style: `--c:${s.col}`, title: s.name }, two ? [el("span", { class: "smx-tag" }, s.tag), many ? null : ` ${s.name}`] : "")), ...(l !== "*" && !two && !ONE_LIE.has(part) ? [el("th", {}, "All lies")] : [])]);
      const body = rowsD.map((r) => { const dd = defOf(r.k); let win = null;
        if (two && dd.higher != null) { const ok = r.cs.map((c, i) => ({ c, i })).filter((x) => x.c && x.c.w >= MIN); if (ok.length >= 2) { ok.sort((x, y) => (dd.higher === false ? x.c.v - y.c.v : y.c.v - x.c.v)); if (Math.abs(ok[0].c.v - ok[1].c.v) > 1e-9) win = ok[0].i; } }
        return el("tr", { class: r.k === stat ? "on" : "" }, [el("th", {}, dd.label === "SG a shot" ? "Strokes gained a shot" : dd.label),
          /* (update 1268) one side with a field: the rank under each value (here, and from every lie), not the shot count */
          ...r.cs.map((c, i) => el("td", { class: win === i ? "w" : "", style: two ? `--c:${sides[i].col}` : "" }, c ? [fmtOf(r.k, c.v), field ? rkTag(r.k, c, d, l) : el("small", {}, ` (${Math.round(c.w)})`)] : "—")),
          ...(l !== "*" && !two && !ONE_LIE.has(part) ? [el("td", { class: "muted" }, r.base[0] ? [fmtOf(r.k, r.base[0].v), field ? rkTag(r.k, r.base[0], d, "*") : null] : "—")] : [])]); });
      const pname = PARTS.find(([c]) => c === part)[1];
      popup(`${pname} · ${dl}${l === "*" && ONE_LIE.has(part) ? "" : ` · ${ll}`}${B !== "*" ? ` · ${brkName(B)}` : ""}`, el("div", { class: "smx-pop" }, [
        part === "OTT" && !two ? missBlock(d) : null,
        many ? el("p", { class: "smx-pkey" }, sides.map((s) => el("span", { style: `color:${s.col}` }, [el("span", { class: "smx-tag", style: `--c:${s.col}` }, s.tag), ` ${s.name}`]))) : null,
        el("table", { class: "smx-pt" }, [two || (l !== "*" && !ONE_LIE.has(part)) ? el("thead", {}, head) : null, el("tbody", {}, body)]), /* (update 1412) one side, one column: no empty heading row */
        null /* (update 1412) no note */]), "Shot map");
    };
    /* (the unit once, in the corner, when every distance has the same one) */
    const unit = ds.length && ds.every((d) => / yds$/i.test(d)) ? "yds" : ds.length && ds.every((d) => / ft$/i.test(d)) ? "ft" : "";
    const dName = (d) => (d === "*" ? "All" : unit ? d.replace(/\s*(yds|ft)$/i, "").replace("-", "–") : d.replace("-", "–")), lName = (l) => (l === "*" ? "All lies" : l);
    /* (update 1265) flip: the lies down the side and the distances across (Player Stats, full width) */
    const grid = flip
      ? el("div", { class: "smx-grid flip", style: `grid-template-columns: minmax(var(--smx-k, 72px), max-content) repeat(${rows.length}, minmax(52px, 1fr))` }, [
        el("span", { class: "smx-corner" }, unit), ...rows.map((d) => el("span", { class: `smx-ch${d === "*" ? " all" : ""}` }, dName(d))),
        ...cols.flatMap((l, ci) => [el("span", { class: `smx-rh${l === "*" ? " all" : ""}` }, lName(l)), ...rows.map((_, ri) => cell(ri, ci))]),
      ])
      : el("div", { class: "smx-grid", style: `grid-template-columns: var(--smx-k, 72px) repeat(${cols.length}, minmax(${two && !many ? 70 : 52}px, 1fr))` }, [
        el("span", { class: "smx-corner" }, unit), ...cols.map((l) => el("span", { class: `smx-ch${l === "*" ? " all" : ""}` }, lName(l))),
        ...rows.flatMap((d, ri) => [el("span", { class: `smx-rh${d === "*" ? " all" : ""}` }, dName(d)), ...cols.map((_, ci) => cell(ri, ci))]),
      ]);
    /* (update 1681) one part only (Player Stats' part pages): no part switch */
    const segEl = () => parts.length < 2 ? null : el("div", { class: "smx-seg", role: "group", "aria-label": "Part of the game" }, parts.map(([c, n]) => { const b = el("button", { type: "button", class: `smx-sb${c === part ? " on" : ""}`, "aria-pressed": String(c === part) }, n); b.addEventListener("click", () => { state.part = c; draw(); }); return b; }));
    const chipsEl = () => el("div", { class: "smx-chips", role: "group", "aria-label": "Stat" }, stats.map((k) => { const b = el("button", { type: "button", class: `smx-chip${k === stat ? " on" : ""}`, "aria-pressed": String(k === stat) }, short(k)); b.addEventListener("click", () => { state.stat = k; draw(); }); return b; }));
    /* (update 1624) Miss distribution: for each club (All first), the share of the misses left and right, a 100% bar each side
       (and, on Player Stats, the tour's players there under it): missed fairways, then foul balls */
    /* (update 1674) Putting › Miss distribution: a row a distance, how its missed putts missed (one 100% bar: short, long, high
       side, low side), the tour's split the thin bar under it; tap a distance and it opens under it, a row a break */
    if (stat === MISSD && part === "PUTT") {
      const pcs = (v) => `${Math.round(v)}%`, cnt = (n) => String(Math.round(n));
      const mine = pmTally(sides[0].rounds), tour = field ? pmTour(rankField) : null;
      const types = [...PM_TYPES, ...[...mine.tot.keys()].filter((k) => !PM_TYPES.includes(k))], tIx = (k) => Math.min(types.indexOf(k), 4);
      const barEl = (by, n, tby, minLab) => el("span", { class: "smx-pmd-st" }, [
        el("span", { class: "smx-pmd-me", role: "img", "aria-label": types.map((k) => `${k} ${cnt(by.get(k) || 0)}`).join(", ") }, types.map((k) => { const v = (100 * (by.get(k) || 0)) / n; return v ? el("i", { class: `pm${tIx(k)}`, style: `width:${v}%`, title: `${k} ${cnt(by.get(k))} (${pcs(v)})` }, v >= minLab ? pcs(v) : "") : null; })),
        tby && tby.n ? el("span", { class: "smx-pmd-tour", title: `Tour: ${types.map((k) => `${k} ${pcs((100 * (tby.by.get(k) || 0)) / tby.n)}`).join(", ")}` }, types.map((k) => { const v = (100 * (tby.by.get(k) || 0)) / tby.n; return v ? el("i", { class: `pm${tIx(k)}`, style: `width:${v}%` }) : null; })) : null]);
      const phone = window.matchMedia?.("(max-width: 560px)").matches, lab = phone ? 16 : 10;
      const rowsP = ds.flatMap((d) => { const m = mine.by.get(d); if (!m || !m.n) return [];
        const open = state.pmOpen === d, t = tour?.by.get(d);
        const b = el("button", { type: "button", class: `smx-br smx-pmd-r${open ? " open" : ""}`, "aria-expanded": String(open), "aria-label": `${dName(d)}${unit ? ` ${unit}` : ""}: ${cnt(m.n)} missed. ${open ? "Close" : "Open by break"}` }, [
          el("span", { class: "smx-bd" }, dName(d)), el("span", { class: "smx-bv num" }, cnt(m.n)), barEl(m.by, m.n, t, lab), el("span", { class: "smx-pmd-chev", "aria-hidden": "true" }, "\u203a")]);
        b.addEventListener("click", () => { state.pmOpen = open ? null : d; draw(); });
        if (!open) return [b];
        const brs = [...m.brk.keys()].sort(brkSort);
        return [b, el("div", { class: "smx-pmd-sub" }, [el("p", { class: "smx-pmd-subh" }, `${dName(d)}${unit ? ` ${unit}` : ""} \u00b7 by break`),
          ...(brs.length ? brs.map((k) => { const x = m.brk.get(k), tb = t?.brk.get(k);
            return el("div", { class: `smx-br smx-nopop smx-pmd-b${x.n < 5 ? " few" : ""}` }, [el("span", { class: "smx-bd" }, brkName(k)), el("span", { class: "smx-bv num" }, phone ? `${cnt(x.n)} missed` : cnt(x.n)), barEl(x.by, x.n, tb, phone ? 14 : 10), phone ? null : el("span")]); })
            : [el("p", { class: "smx-mdnote" }, "No breaks recorded from here.")])])];
      });
      const tot = mine.tot;
      mount(box, [
        el("div", { class: "smx-top" }, [el("p", { class: "smx-eb" }, `${PARTS.find(([c]) => c === part)[1]} Stats \u00b7 ${short(stat)}`), el("h2", { class: "smx-h" }, "From every distance")]),
        segEl(), chipsEl(),
        el("div", { class: "pm-pills smx-ddrow" }, [pmSel("Stat", "smx-dd", stats.map((k) => [k, short(k)]), stat, (v) => { state.stat = v; draw(); })]),
        rowsP.length ? el("div", { class: "smx-pmd" }, [
          el("div", { class: "smx-pmd-key" }, [...types.map((k) => el("span", {}, [el("b", { class: `pm${tIx(k)}` }), `${k} ${cnt(tot.get(k) || 0)}`])), tour ? el("span", { class: "tr" }, [el("i"), "Tour"]) : null]),
          el("div", { class: "smx-bars smx-pmd-bars" }, [el("div", { class: "smx-bh" }, [el("span", {}, unit ? unit.toUpperCase() : "Distance"), el("span", { class: "num" }, "Missed"), el("span", {}, phone ? "How they missed" : "How they missed (each bar 100%)"), el("span")]), ...rowsP]),
          el("p", { class: "smx-mdnote" }, `Of the missed putts from each distance, the share that finished short, long, high side and low side.${tour ? " The thin bar: the tour's split from there." : ""} Tap a distance for each break; a break with under 5 misses is faded (too few to tell).`)])
          : el("p", { class: "smx-mdnote" }, "No miss types recorded."),
      ]);
      return;
    }
    if (stat === MISSD) {
      /* a count from one club */
      const sumM = (rounds, key, d) => { let t = 0, any = false; for (const rd of rounds) for (const o of rd.obs || []) if (o.cat === part && o.dist === d && kOf(o.k) === key && Number.isFinite(o.v)) { t += o.v; any = true; } return any ? t : null; };
      const shareOf = (rounds, kl, kr, d) => { const L = sumM(rounds, kl, d), R = sumM(rounds, kr, d); const t = (L || 0) + (R || 0); return t ? { pl: (100 * (L || 0)) / t, L: L || 0, R: R || 0 } : null; };
      /* (update 1625) the rows as the other stats draw them: the club, its share left, one bar (left filled, right the rest) with
         (update 1626) a line at 50% (an even split), its share right */
      const pc = (v) => `${Math.round(v)}%`;
      /* (update 1684) the bigger side lit: its number and its part of the bar */
      const rowEl = (label, v, col) => el("div", { class: `smx-br smx-nopop smx-mdr${!v ? "" : Math.round(v.pl) > 50 ? " lw" : Math.round(v.pl) < 50 ? " rw" : ""}`, style: col ? `--c:${col}` : null, role: "img", "aria-label": `${label}: ${v ? `${pc(v.pl)} left, ${pc(100 - v.pl)} right` : "none"}` }, [
        el("span", { class: "smx-bd" }, label), el("span", { class: "smx-bv num" }, v ? pc(v.pl) : "\u2014"),
        el("span", { class: "smx-bt" }, v ? [el("i", { class: "l", style: `width:${v.pl.toFixed(1)}%` }), el("i", { class: "r", style: `left:${v.pl.toFixed(1)}%` }), el("b", { style: "left:50%" })] : []),
        el("span", { class: "smx-bk num" }, v ? pc(100 - v.pl) : "")]);
      const grp = (title, kl, kr) => { const rowsM = ds.flatMap((d) => /* (update 1627: no "All" row) */ { const vs = sides.map((sd) => shareOf(sd.rounds, kl, kr, d)); if (!vs.some(Boolean)) return [];
          const nm = dName(d); return two ? sides.map((sd, i) => rowEl(`${nm} \u00b7 ${sd.tag}`, vs[i], sd.col)) : [rowEl(nm, vs[0], null)]; });
        return rowsM.length ? el("div", { class: "smx-mdg" }, [el("p", { class: "smx-mdh" }, title), fitC1(el("div", { class: "smx-bars smx-mdbars" }, [
          el("div", { class: "smx-bh" }, [el("span", {}, "Club"), el("span", { class: "num" }, "Left"), el("span", { class: "smx-mdkey" }, "50%"), el("span", { class: "num" }, "Right")]), ...rowsM]))]) : null; };
      /* (as the other stats: the club column as wide as its longest name, once it's on the page) */
      function fitC1(bars) { let n = 0; const go = () => { if (!bars.isConnected || !bars.offsetWidth) { if (n++ < 60) requestAnimationFrame(go); return; } const w = Math.max(...[...bars.querySelectorAll(".smx-bd")].map((x) => Math.ceil(x.scrollWidth)), 0); if (w) bars.style.setProperty("--smx-c1", `${w + 2}px`); }; requestAnimationFrame(go); return bars; }
      const gs = [grp("Missed fairways", "missL", "missR"), grp("Foul balls", "foulL", "foulR")].filter(Boolean);
      mount(box, [
        el("div", { class: "smx-top" }, [el("p", { class: "smx-eb" }, `${PARTS.find(([c]) => c === part)[1]} Stats \u00b7 ${short(stat)}`), el("h2", { class: "smx-h" }, "From every distance")]),
        segEl(), chipsEl(),
        el("div", { class: "pm-pills smx-ddrow" }, [pmSel("Stat", "smx-dd", stats.map((k) => [k, short(k)]), stat, (v) => { state.stat = v; draw(); })]),
        el("div", { class: "smx-md" }, gs.length ? [...gs, el("p", { class: "smx-mdnote" }, "Of the misses, the share left and the share right: each bar adds up to 100%. The line: 50%, an even split.")] : [el("p", { class: "smx-mdnote" }, "No misses recorded left or right.")]),
      ]);
      return;
    }
    /* (update 1269) Player Stats: one lie at a time. Pick a lie; a row a distance, each with its value, a bar for how far up the
       field they rank from there (a mark at the middle) and the rank. Tap a row for every stat from there. */
    /* (update 1453) "Me": each distance's value as a bar on its stat's own scale (min and max in the heading), nothing ranked */
    if (flip && raw && !two && ds.length) {
      let [lo0, hi0, div] = rawScale(stat, part) || [0, null, false];
      if (hi0 == null) { const vals = ds.map((d) => cellOf(sides[0], part, stat, d, "*")?.v).filter(Number.isFinite); const top = Math.max(1, ...vals.map(Math.abs)), mag = 10 ** Math.floor(Math.log10(top)); hi0 = Math.ceil(top / mag) * mag; lo0 = Math.min(0, ...vals) < 0 ? -hi0 : 0; div = lo0 < 0; }
      const lo = lo0, hi = hi0, pos = (v) => Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
      const ends = (v) => (stat === SG || stat === SGR ? (v > 0 ? `+${v}` : v < 0 ? `−${Math.abs(v)}` : "0") : defOf(stat).pct ? `${v}%` : stat === "prox" ? `${v} ft` : stat === "drive" ? `${v} yds` : `${v}`);
      const rawBar = (d) => {
        const c = cellOf(sides[0], part, stat, d, "*"), few = !c || c.w < MIN;
        const fill = !c ? "width:0" : div ? (() => { const z = pos(0), p = pos(c.v); return `left:${(Math.min(z, p) * 100).toFixed(1)}%;width:${Math.max(0.6, Math.abs(p - z) * 100).toFixed(1)}%;background:${c.v >= 0 ? "hsl(120 55% 42%)" : "hsl(0 62% 50%)"}`; })()
          : `width:${Math.max(1.5, pos(c.v) * 100).toFixed(1)}%;background:var(--pm-gold, #d9b871)`;
        const b = el("button", { type: "button", class: `smx-br smx-br-raw${few ? " few" : ""}`, "aria-label": `${dName(d)}${unit ? ` ${unit}` : ""}, ${c ? fmtOf(stat, c.v) : "no shots"}` }, [
          el("span", { class: "smx-bd" }, dName(d)), el("span", { class: "smx-bv num" }, c ? fmtOf(stat, c.v) : "—"),
          el("span", { class: "smx-bt" }, [el("i", { style: fill }), div ? el("b", { style: `left:${(pos(0) * 100).toFixed(1)}%` }) : null]),
          el("span", { class: "smx-bk num" }, c ? `${Math.round(c.w)} shot${Math.round(c.w) === 1 ? "" : "s"}` : "no shots")]);
        b.disabled = true; b.classList.add("smx-nopop"); return b; };
      const headR = el("div", { class: "smx-bh" }, [el("span", {}, unit || (part === "OTT" ? "Club" /* (update 1549: the rows are clubs, not distances: no "Distance" twice) */ : "Distance")), el("span", { class: "num" }, short(stat)),
        el("span", { class: "smx-bhr" }, [el("span", {}, ends(lo)), div ? el("span", { style: `left:${(pos(0) * 100).toFixed(1)}%` }, "0") : null, el("span", {}, ends(hi))]), el("span", { class: "num" }, "Shots")]);
      /* (update 1549) the first column as wide as its longest name (Non-Driver on one line, not under its number) */
      const barsR = el("div", { class: "smx-bars smx-bars-raw" }, [headR, ...ds.map(rawBar)]);
      { let n = 0; const go = () => { if (!barsR.isConnected || !barsR.offsetWidth) { if (n++ < 60) requestAnimationFrame(go); return; } const w = Math.max(...[...barsR.querySelectorAll(".smx-bd")].map((x) => Math.ceil(x.scrollWidth)), 0); if (w) barsR.style.setProperty("--smx-c1", `${w + 2}px`); }; requestAnimationFrame(go); }
      mount(box, [
        el("div", { class: "smx-top" }, [el("p", { class: "smx-eb" }, `${PARTS.find(([c]) => c === part)[1]} Stats · ${short(stat)}`), el("h2", { class: "smx-h" }, "From every distance")]),
        segEl(), chipsEl(),
        el("div", { class: "pm-pills smx-ddrow" }, [pmSel("Stat", "smx-dd", stats.map((k) => [k, short(k)]), stat, (v) => { state.stat = v; draw(); })]),
        barsR,
      ]);
      return;
    }
    if (flip && field && (def.higher != null || unranked) && ds.length) {
      /* (update 1340) every distance from every lie (and every break); a distance's lies (or a putt's breaks) in its pop-up */
      const l = "*", dRows = ds;
      const bar = (label, c, rk, aria, ta = null) => {
        if (unranked) { /* (update 1358) no rank: the value, and the tour's average from there with the difference */
          const dv = c && ta != null ? c.v - ta : null, dt = dv == null ? "" : ` \u00b7 ${dv >= 0 ? "+" : "\u2212"}${fmtOf(stat, Math.abs(dv))} vs tour`;
          return el("button", { type: "button", class: `smx-br smx-br-u${c && c.w < MIN ? " few" : ""}`, "aria-label": `${aria}, ${c ? fmtOf(stat, c.v) : "no shots"}${ta != null ? `, tour average ${fmtOf(stat, ta)}` : ""}` }, [
            el("span", { class: "smx-bd" }, label), el("span", { class: "smx-bv num" }, c ? fmtOf(stat, c.v) : "\u2014"),
            el("span", { class: "smx-bu" }, ta != null ? `Tour avg ${fmtOf(stat, ta)}${dt}` : "No tour average from here"), el("span", { class: "smx-bk num" }, c ? (c.w < MIN ? `under ${MIN} shots` : "") : "no shots")]); }
        /* (update 1564) the bar by the value, not the rank: the tour's worst there at the left, its median at the middle line, its best at the right */
        const p = rk?.sc && c ? valPos(c.v, rk.sc) : null, h = p == null ? null : hue(p);
        /* (update 1686) the tour's worst / average / best shows only when the bar is tapped (a phone kept it "hovered" after the stat menu closed) */
        /* a tap on the bar itself: the rest of the row still opens the distance's pop-up */
        const tipRow = (b) => { const bt = rk?.sc && b.querySelector(".smx-bt"); if (bt) bt.addEventListener("click", (e) => { e.stopPropagation(); const on = !b.classList.contains("tip"); b.closest(".smx")?.querySelectorAll(".smx-br.tip").forEach((x) => x.classList.remove("tip")); b.classList.toggle("tip", on); }); return b; };
        return tipRow(el("button", { type: "button", class: `smx-br${p == null ? " few" : ""}`, "aria-label": `${aria}, ${c ? fmtOf(stat, c.v) : "no shots"}${rk ? `, ${ordinal(rk.r)} of ${rk.of}` : ""}` }, [
          el("span", { class: "smx-bd" }, label),
          el("span", { class: "smx-bv num", style: h == null ? null : `color:hsl(${h} 80% 68%)` }, c ? fmtOf(stat, c.v) : "\u2014"),
          el("span", { class: "smx-bt", ...(rk?.sc ? { "data-tip": `Worst on Tour ${fmtOf(stat, rk.sc.worst)}\nAvg Player on Tour ${fmtOf(stat, rk.sc.med)}\nBest on Tour ${fmtOf(stat, rk.sc.best)}` /* (update 1596: three lines, so it fits a phone) */ /* (update 1566: relabelled) (update 1569: worst first, as the bar runs) */ /* (update 1565: on hover, the tour's worst, median and best from here) */ } : {}) }, [el("i", { style: p == null ? "width:0" : `width:${Math.max(2, Math.round(p * 100))}%;background:hsl(${h} 62% 46%)` }), el("b")]),
          el("span", { class: "smx-bk num" }, rk ? ordinal(rk.r) /* (update 1414: the rank alone) */ : c ? (c.w < MIN ? `under ${MIN} shots` : "not ranked") : "no shots")])); };
      const head = (first) => el("div", { class: `smx-bh${unranked ? " smx-bh-u" : ""}` }, [el("span", {}, first), el("span", { class: "num" }, short(stat)), unranked ? el("span", {}, "Against the tour") : el("span", { class: "smx-bhs" }, [el("span", {}, "Worst on Tour"), el("span", {}, "Avg Player on Tour") /* (update 1566) */, el("span", {}, "Best on Tour")]) /* (update 1564: the bar's ends and middle) */ /* (update 1274) */, el("span", { class: "num" }, unranked ? "" : "Rank")]);
      const byBrk = brkOn, byLie = !byBrk && ls.length > 1 && !ONE_LIE.has(part), splitW = byBrk ? "break" : "lie";
      /* (update 1665) how the putts missed, from one distance and break: Short, Long, High Side, Low Side, each with the tour's share */
      /* (update 1670) the misses' bar and table, for a distance (every break, "*") or one break */
      const pmParts = (d, x) => {
        const me = pmOf(sides[0].rounds, d, x), tour = { n: 0, by: new Map() };
        for (const p of field || []) { const o = pmOf(p.rounds, d, x); tour.n += o.n; for (const [k, v] of o.by) tour.by.set(k, (tour.by.get(k) || 0) + v); }
        const types = [...PM_TYPES, ...[...me.by.keys()].filter((k) => !PM_TYPES.includes(k))], pc = (v) => `${Math.round(v)}%`, cnt = (n) => String(Math.round(n));
        return { me, tour, types, pc, cnt };
      };
      const pmBar = (d) => { const { me, types, pc, cnt } = pmParts(d, "*"); if (!me.n) return null;
        return el("div", { class: "smx-pm smx-pmtop" }, [el("p", { class: "smx-miss-h" }, `Every break \u00b7 how the ${cnt(me.n)} missed putt${Math.round(me.n) === 1 ? "" : "s"} missed`),
          el("div", { class: "smx-pmbar", role: "img", "aria-label": types.map((k) => `${k} ${pc((100 * (me.by.get(k) || 0)) / me.n)}`).join(", ") }, types.map((k, i) => { const v = (100 * (me.by.get(k) || 0)) / me.n; return v ? el("i", { class: `t${i}`, style: `width:${v}%`, title: `${k} ${pc(v)}` }, v >= 10 ? pc(v) : "") : null; })),
          el("div", { class: "smx-pmkey" }, types.map((k, i) => el("span", {}, [el("b", { class: `t${i}` }), `${k} ${cnt(me.by.get(k) || 0)}`]))),
          el("p", { class: "smx-pmtip" }, "Tap a break for its misses.")]); };
      const missTypes = (d, x, dl) => {
        const { me, tour, types, pc, cnt } = pmParts(d, x);
        const back = el("button", { type: "button", class: "link smx-back" }, "\u2039 Every break"); back.addEventListener("click", () => split(d));
        popup(`Putting \u00b7 ${dl} \u00b7 ${brkName(x)}`, el("div", { class: "smx-pop smx-pm" }, [back,
          el("p", { class: "smx-miss-h" }, `How the ${cnt(me.n)} missed putt${Math.round(me.n) === 1 ? "" : "s"} missed`),
          el("div", { class: "smx-pmbar", role: "img", "aria-label": types.map((k) => `${k} ${pc((100 * (me.by.get(k) || 0)) / me.n)}`).join(", ") }, types.map((k, i) => { const v = (100 * (me.by.get(k) || 0)) / me.n; return v ? el("i", { class: `t${i}`, style: `width:${v}%` }, v >= 12 ? pc(v) : "") : null; })),
          el("div", { class: "smx-pmrows" }, [el("div", { class: "smx-pmr smx-pmh" }, [el("span", {}, "Miss"), el("span", { class: "num" }, "Putts"), el("span", { class: "num" }, "Share"), field ? el("span", { class: "num" }, "Tour") : null]),
            ...types.map((k, i) => { const v = me.by.get(k) || 0, t = tour.n >= 10 ? (100 * (tour.by.get(k) || 0)) / tour.n : null;
              return el("div", { class: "smx-pmr" }, [el("span", {}, [el("b", { class: `t${i}` }), k]), el("span", { class: "num" }, cnt(v)), el("span", { class: "num" }, pc((100 * v) / me.n)), field ? el("span", { class: "num muted" }, t == null ? "\u2014" : pc(t)) : null]); })]),
        ]), "Shot map");
      };
      const split = (d) => {
        const keys = byBrk ? bs : ls /* (update 1650) no "All lies" / "All breaks" row: it repeats the distance's own row */, dl = `${dName(d)}${unit ? ` ${unit}` : ""}`;
        const rowsP = keys.map((x) => { const lx = byBrk ? "*" : x, bx = byBrk ? x : "*", c = cellOf(sides[0], part, stat, d, lx, bx), rk = c ? rankK(stat, c, d, lx, bx) : null;
          const b = bar(byBrk ? brkName(x) : lName(x), c, rk, byBrk ? brkName(x) : lName(x), unranked ? tourAvg(stat, d, lx, bx) : null); b.disabled = true; if (x === "*") b.classList.add("smx-ball");
          /* (update 1665) a break opens how its missed putts missed: short, long, high side, low side */
          if (byBrk && pmOf(sides[0].rounds, d, x).n) { b.disabled = false; b.classList.add("smx-go"); b.addEventListener("click", () => missTypes(d, x, dl)); }
          return b; });
        popup(`${PARTS.find(([c]) => c === part)[1]} \u00b7 ${dl} \u00b7 by ${splitW}`, el("div", { class: "smx smx-pop smx-split" }, [
          byBrk ? pmBar(d) : null,
          el("div", { class: "smx-bars" }, [head(byBrk ? "Break" : "Lie"), ...rowsP]),
          null /* (update 1412) no note */]), "Shot map");
      };
      /* (update 1357) the distance column as wide as its longest name (Non-Driver Wood on one line), once it's on the page */
      const fitFirst = (bars) => { let n = 0; const go = () => { if (!bars.isConnected || !bars.offsetWidth) { if (n++ < 60) requestAnimationFrame(go); return; }
        const w = Math.max(...[...bars.querySelectorAll(".smx-bd")].map((x) => Math.ceil(x.scrollWidth)), 0); if (w) bars.style.setProperty("--smx-c1", `${w + 2}px`);
        /* (update 1415) the rank column as wide as its widest entry (the rank alone now), the bars take the rest */
        const k = Math.max(...[...bars.querySelectorAll(".smx-br .smx-bk, .smx-bh > :last-child")].map((x) => { x.style.whiteSpace = "nowrap"; const r = document.createRange(); r.selectNodeContents(x); return Math.ceil(r.getBoundingClientRect().width); }), 0); if (k) bars.style.setProperty("--smx-c4", `${Math.max(36, k + 2)}px`); };
        requestAnimationFrame(go); return bars; };
      const rowEl = (d) => { const c = cellOf(sides[0], part, stat, d, l), rk = c ? rankK(stat, c, d, l) : null, b = bar(dName(d), c, rk, `${dName(d)}${unit ? ` ${unit}` : ""}`, unranked ? tourAvg(stat, d, l) : null);
        /* (update 1359) a pop-up only when it has something the page doesn't: the launch numbers, or off the tee's misses */
        const popHas = part === "OTT" || statsFor(sides, part).some((k) => POP_ONLY.has(k) && cellOf(sides[0], part, k, d, l));
        if (c && (byBrk || byLie)) b.addEventListener("click", () => split(d)); else if (c && popHas) b.addEventListener("click", () => detail(d, l)); else { b.disabled = true; b.classList.add("smx-nopop"); }
        return b; };
      /* (update 1692) "Show lies" (Approach, Around the green): under each distance its All bar and a bar for each lie;
         "Show break" (Putting): a grid, a row a distance and a column a break (uphill and downhill, each left to right,
         straight and right to left), each box its number, rank and the tour's colour */
      const spOk = byBrk || byLie, spOn = spOk && !!state.split?.[part]; /* on or off for each part of the game */
      const spBtn = () => (!spOk ? null : (() => { const b = el("button", { type: "button", class: `pm-pill smx-sptgl${spOn ? " on" : ""}`, "aria-pressed": String(spOn) }, `${spOn ? "Hide" : "Show"} ${byBrk ? "break" : "lies"}`);
        b.addEventListener("click", () => { state.split = { ...(state.split || {}), [part]: !spOn }; draw(); }); return b; })()); /* one under the chips (wide screens), one beside the stat pill (phones) */
      const lieCards = () => dRows.map((d) => el("div", { class: "smx-lc" }, [el("h4", {}, `${dName(d)}${unit ? ` ${unit}` : ""}`),
        ...["*", ...ls].map((x) => { const c = cellOf(sides[0], part, stat, d, x); if (!c && x !== "*") return null; const rk = c ? rankK(stat, c, d, x) : null;
          const b = bar(x === "*" ? "All" : lName(x), c, rk, `${dName(d)} \u00b7 ${x === "*" ? "every lie" : lName(x)}`, unranked ? tourAvg(stat, d, x) : null);
          b.classList.add("smx-nopop"); if (x === "*") b.classList.add("smx-lall"); return b; })]));
      const brkCols = () => {
        const P = bs.map((x) => ({ x, ...breakParts(x) })), SL = ["Uphill", "Downhill", "Level"], DR = ["Left to right", "Straight", "Right to left", "Double breaking"];
        const DS = { "Left to right": "L\u2192R", Straight: "Str", "Right to left": "R\u2192L", "Double breaking": "Dbl" };
        const paired = P.every((q) => q.slope && q.dir), slopes = paired ? SL.filter((v) => P.some((q) => q.slope === v)) : [null];
        const dirs = paired ? DR.filter((v) => P.some((q) => q.dir === v)) : null;
        const colsG = paired ? slopes.flatMap((sl) => dirs.map((dr) => ({ sl, dr, x: P.find((q) => q.slope === sl && q.dir === dr)?.x || null, lab: DS[dr] }))) : P.map((q) => ({ x: q.x, lab: brkName(q.x) }));
        return { paired, slopes, dirs, colsG };
      };
      /* (update 1693) Show break, against the tour: a small chart for each break, a bar for each distance, how far above (green) or below (red) the tour's average player */
      const brkVs = () => {
        const { colsG } = brkCols(), lower = def.higher === false, info = el("div", { class: "smx-ginfo", "aria-live": "polite" }), dl = (d) => `${dName(d)}${unit ? ` ${unit}` : ""}`;
        const pts = /%/.test(short(stat)) || /%/.test(stat), dp = Math.min(4, ((fmtOf(stat, 1.23456).match(/\.(\d+)/) || [, ""])[1].length) + 1) /* one more place than the stat, so a small gap isn't 0 */,
          gapF = (g) => `${g >= 0 ? "+" : "\u2212"}${Math.abs(g).toFixed(pts ? 1 : dp)}${pts ? " pts" : ""}`;
        const cards = colsG.filter((g) => g.x).map((g) => {
          const rows = dRows.map((d) => { const c = cellOf(sides[0], part, stat, d, "*", g.x); if (!c) return { d, c: null };
            const rk = rankK(stat, c, d, "*", g.x), avg = rk?.sc?.med ?? tourAvg(stat, d, "*", g.x); if (avg == null) return { d, c, rk };
            const gap = (c.v - avg) * (lower ? -1 : 1); return { d, c, rk, avg, gap, few: c.w < MIN }; });
          const ok = rows.filter((q) => q.gap != null && !q.few), wt = ok.reduce((t, q) => t + q.c.w, 0), mean = wt ? ok.reduce((t, q) => t + q.gap * q.c.w, 0) / wt : null;
          return { g, rows, mean, nm: g.sl ? `${g.sl} ${g.lab}` : g.lab };
        }).filter((k) => k.rows.some((q) => q.c));
        const top = Math.max(1e-9, ...cards.flatMap((k) => k.rows.filter((q) => q.gap != null).map((q) => Math.abs(q.gap))));
        const all = [];
        const tiles = cards.map((k) => {
          const b = el("button", { type: "button", class: "smx-vc", "aria-label": `${k.nm}: ${k.mean == null ? "not enough putts" : `${gapF(k.mean)} against the tour's average player`}` }, [
            el("h4", {}, [el("span", {}, k.nm), k.mean == null ? null : el("span", { class: k.mean >= 0 ? "up" : "dn" }, gapF(k.mean))]),
            el("div", { class: "smx-vbars" }, k.rows.map((q) => el("div", { class: `smx-vcol${q.few ? " few" : ""}` }, [
              el("div", { class: "smx-vtr" }, q.gap == null ? null : el("i", { class: q.gap >= 0 ? "up" : "dn", style: `height:${Math.max(2, (50 * Math.abs(q.gap)) / top)}%` })),
              el("small", {}, dName(q.d))])))]);
          b.addEventListener("click", () => { const on = !b.classList.contains("sel"); all.forEach((x) => x.classList.remove("sel")); if (!on) { mount(info, null); return; } b.classList.add("sel");
            mount(info, [el("b", { class: "smx-vh" }, k.nm), el("div", { class: "smx-vt" }, [
              el("div", { class: "smx-vr smx-vrh" }, [el("span", {}, unit || "Distance"), el("span", {}, short(stat)), el("span", {}, "Tour avg"), el("span", {}, "Gap"), el("span", {}, "Rank")]),
              ...k.rows.filter((q) => q.c).map((q) => el("div", { class: `smx-vr${q.few ? " few" : ""}` }, [el("span", {}, dl(q.d)), el("span", {}, fmtOf(stat, q.c.v)), el("span", {}, q.avg == null ? "\u2014" : fmtOf(stat, q.avg)),
                el("span", { class: q.gap == null || q.few ? "" : q.gap >= 0 ? "up" : "dn" }, q.few ? "few" : q.gap == null ? "\u2014" : gapF(q.gap)), el("span", {}, q.rk ? ordinal(q.rk.r) : "\u2014")]))])]); });
          all.push(b); return b; });
        return [el("div", { class: "smx-vkey" }, [el("span", {}, [el("b", { class: "up" }), "Better than the tour's average player"]), el("span", {}, [el("b", { class: "dn" }), "Worse"])]),
          el("div", { class: "smx-vs" }, tiles), info,
          el("p", { class: "smx-gnote" }, `A bar for each distance (${unit || "shortest first"}). Top right: the gap across every distance, by putts. Faded: under ${MIN} putts. Tap a chart for its numbers.`)];
      };
      const brkGrid = () => {
        const { paired, slopes, dirs, colsG } = brkCols();
        const info = el("div", { class: "smx-ginfo", "aria-live": "polite" }), cells = [];
        const cell = (d, g) => { if (!g.x) return el("td", {}, el("span", { class: "smx-gc none" }, "\u2014"));
          const c = cellOf(sides[0], part, stat, d, "*", g.x); if (!c) return el("td", {}, el("span", { class: "smx-gc none" }, "\u2014"));
          const rk = rankK(stat, c, d, "*", g.x), few = c.w < MIN, h = !few && rk?.sc ? hue(valPos(c.v, rk.sc)) : null, nm = brkName(g.x), dl = `${dName(d)}${unit ? ` ${unit}` : ""}`;
          const b = el("button", { type: "button", class: `smx-gc${few ? " few" : ""}`, style: h == null ? null : `background:hsl(${h} 70% 45% / 0.24);color:hsl(${h} 80% 68%)`, "aria-label": `${dl}, ${nm}: ${fmtOf(stat, c.v)}${rk ? `, ${ordinal(rk.r)} of ${rk.of}` : ""}` },
            [fmtOf(stat, c.v), el("small", {}, few ? `${Math.round(c.w)} putt${Math.round(c.w) === 1 ? "" : "s"}` : rk ? ordinal(rk.r) : "")]);
          b.addEventListener("click", () => { const on = !b.classList.contains("sel"); cells.forEach((x) => x.classList.remove("sel")); if (!on) { mount(info, null); return; } b.classList.add("sel");
            const more = pmOf(sides[0].rounds, d, g.x).n ? (() => { const a = el("button", { type: "button", class: "link smx-glink" }, "How the misses missed \u203a"); a.addEventListener("click", () => missTypes(d, g.x, dl)); return a; })() : null;
            mount(info, [el("b", {}, `${dl} \u00b7 ${nm}`), ` ${fmtOf(stat, c.v)}${rk ? ` \u00b7 ${ordinal(rk.r)}` : ""}${few ? ` \u00b7 under ${MIN} putts` : ""}`,
              rk?.sc ? el("span", { class: "smx-gt" }, `Worst on Tour ${fmtOf(stat, rk.sc.worst)} \u00b7 Avg Player ${fmtOf(stat, rk.sc.med)} \u00b7 Best ${fmtOf(stat, rk.sc.best)}`) : null, more]); });
          cells.push(b); return el("td", {}, b); };
        const thead = el("thead", {}, [paired && slopes.length > 1 ? el("tr", {}, [el("th", {}), ...slopes.map((sl) => el("th", { class: "grp", colspan: String(dirs.length) }, sl))]) : null,
          el("tr", {}, [el("th", {}, unit || "Dist"), ...colsG.map((g) => el("th", {}, paired && slopes.length === 1 ? `${g.sl} ${g.lab}` : g.lab))])]);
        return [el("div", { class: "smx-gwrap" }, el("table", { class: "smx-grid num" }, [thead, el("tbody", {}, dRows.map((d) => el("tr", {}, [el("th", { scope: "row" }, dName(d)), ...colsG.map((g) => cell(d, g))])))])),
          info, el("p", { class: "smx-gnote" }, `Coloured from the tour's worst (red) to best (green). Faded: under ${MIN} putts. Tap a box for the tour's worst, average and best.`)];
      };
      mount(box, [
        el("div", { class: "smx-top" }, [el("p", { class: "smx-eb" }, `${PARTS.find(([c]) => c === part)[1]} Stats \u00b7 ${short(stat)}`) /* (update 1273: no "Shot map") */, el("h2", { class: "smx-h" }, "From every distance")]),
        segEl(), chipsEl(), spOk ? el("div", { class: "smx-sprow" }, spBtn()) : null,
        /* (update 1333) phones: the stat as a dropdown pill (as the year pill), in place of the row of chips */
        el("div", { class: "pm-pills smx-ddrow" }, [pmSel("Stat", "smx-dd", stats.map((k) => [k, short(k)]), stat, (v) => { state.stat = v; draw(); }), spBtn()]),
        spOn && byBrk ? el("div", { class: "smx-seg smx-vsw", role: "group", "aria-label": "Break view" }, [["vs", "Against the tour"], ["grid", "Grid"]].map(([v, n]) => { const on = (state.brkView || "vs") === v, b = el("button", { type: "button", class: `smx-sb${on ? " on" : ""}`, "aria-pressed": String(on) }, n); b.addEventListener("click", () => { state.brkView = v; draw(); }); return b; })) : null,
        ...(spOn && byBrk ? ((state.brkView || "vs") === "grid" ? brkGrid() : brkVs()) : [fitFirst(el("div", { class: `smx-bars${spOn ? " smx-lcs" : ""}` }, [head(spOn ? "Lie" : unit || "Distance"), ...(spOn ? lieCards() : dRows.map(rowEl))]))]),
        null /* (update 1412) no note */,
      ]);
      return;
    }
    mount(box, [
      el("div", { class: "smx-top" }, [el("p", { class: "smx-eb" }, kick), el("h2", { class: "smx-h" }, title)]),
      parts.length < 2 ? null : el("div", { class: "smx-seg", role: "group", "aria-label": "Part of the game" }, parts.map(([c, n]) => { const b = el("button", { type: "button", class: `smx-sb${c === part ? " on" : ""}`, "aria-pressed": String(c === part) }, n); b.addEventListener("click", () => { state.part = c; draw(); }); return b; })),
      el("div", { class: "smx-chips", role: "group", "aria-label": "Stat" }, stats.map((k) => { const b = el("button", { type: "button", class: `smx-chip${k === stat ? " on" : ""}`, "aria-pressed": String(k === stat) }, short(k)); b.addEventListener("click", () => { state.stat = k; draw(); }); return b; })),
      brkChips,
      two ? el("div", { class: "smx-key" }, sides.map((s, i) => el("span", { class: many ? "" : i ? "b" : "a", style: many ? `color:${s.col}` : null }, [el("span", { class: "smx-tag", style: `--c:${s.col}` }, s.tag), ` ${s.name}`])))
        : field && stat === ATT ? el("div", { class: "smx-key one qty" }, [el("span", {}, "Fewer"), el("i"), el("span", {}, "More")])
        : def.higher == null ? null : el("div", { class: "smx-key one" }, [el("span", {}, field ? "Bottom of field" : "Worse"), el("i"), el("span", {}, field ? "Top" : "Better")]),
      ls.length || ds.length ? el("div", { class: "smx-scroll" }, grid) : el("p", { class: "smx-note" }, "This stat isn't split by distance or lie in this data."),
      el("p", { class: "smx-note" }, many ? `${def.label === "SG a shot" ? "Strokes gained a shot" : def.label}: each cell shows who's best from there (their letter and number, tinted their colour), among the sides with ${MIN}+ shots. Tap any cell for everyone's numbers.` : two
        ? `${def.label === "SG a shot" ? "Strokes gained a shot" : def.label}: the better side bold, the cell tinted its colour (both need ${MIN}+ shots). Tap any cell for every stat from there.`
        : `${def.label === "SG a shot" ? "Strokes gained a shot (0 = tour average)" : stat === SGR ? "Strokes gained a round from there (0 = tour average)" : def.label}${unranked ? ", with the tour\u2019s average from that same distance and lie under it (not ranked: more or less isn\u2019t better on its own)" : field ? (stat === ATT ? ", shaded from the fewest attempts among the players (faint blue) to the most (strong blue)" : ", coloured by rank among the players from that same distance and lie: green near the top of the field, red near the bottom") : def.higher == null ? "" : `, ${stat === SG || stat === SGR ? "green gaining, red losing" : "green your best in this grid, red your worst"}`}; ${field ? `the small number is the rank among players with ${MIN}+ shots there${stat === ATT ? " (most attempts first)" : ""}` : "the small number is the shots"}. Faded: fewer than ${MIN} shots. Tap any cell for every stat from there.`),
    ]);
  };
  draw();
  return box;
}

/** (update 1257) the Shot Map's grids as data, for the PDF report: each part of the game with its main stats (strokes gained a
 * shot first), each grid { part, title, stat, higher, cols: [lie], rows: [distance], cells: [[{ texts, win, n, few }]] }.
 * win: the index of the best side (each needs MIN+ shots), or null. perPart: how many stats a part shows. */
export function shotMapData(sides, { perPart = 3 } = {}) {
  const MAIN = { OTT: [SG, "fwy", "drive"], APP: [SG, "hitGreen", "pinHigh", "prox", "onLine"], ARG: [SG, "ud", "hitGreen", "prox"], PUTT: [SG, "make", "goodLag", "threePutt"] };
  const out = [];
  for (const [part, pname] of PARTS) {
    const have = statsFor(sides, part).filter((k) => k !== ATT && k !== SGR); if (!have.length) continue;
    const pick = [...(MAIN[part] || []).filter((k) => have.includes(k)), ...have.filter((k) => !(MAIN[part] || []).includes(k))].slice(0, perPart);
    for (const stat of pick) {
      const def = defOf(stat), { ds, ls } = axes(sides, part, stat); if (!ds.length) continue;
      const cols = ["*", ...ls.slice(0, 5)], rows = ["*", ...ds];
      const unit = ds.every((d) => / yds$/i.test(d)) ? "yds" : ds.every((d) => / ft$/i.test(d)) ? "ft" : "";
      const cells = rows.map((d) => cols.map((l) => {
        const cs = sides.map((s) => cellOf(s, part, stat, d, l));
        const ok = cs.map((c, i) => ({ c, i })).filter((x) => x.c && x.c.w >= MIN);
        let win = null;
        if (def.higher != null && ok.length >= (sides.length > 1 ? 2 : 1)) { ok.sort((x, y) => (def.higher === false ? x.c.v - y.c.v : y.c.v - x.c.v)); if (sides.length === 1 || Math.abs(ok[0].c.v - ok[1].c.v) > 1e-9) win = ok[0].i; }
        return { texts: cs.map((c) => (c ? fmtOf(stat, c.v) : "—")), vals: cs.map((c) => (c ? c.v : null)), n: cs.map((c) => (c ? Math.round(c.w) : 0)), few: ok.length < Math.min(2, sides.length), none: !cs.some(Boolean), win, ranked: ok.length };
      }));
      out.push({ part, partName: pname, stat, label: def.label === "SG a shot" ? "Strokes gained a shot" : def.label, higher: def.higher, sg: stat === SG, unit,
        cols: cols.map((l) => (l === "*" ? "All lies" : l)), rows: rows.map((d) => (d === "*" ? "All" : unit ? d.replace(/\s*(yds|ft)$/i, "") : d)), cells });
    }
  }
  return out;
}
