// (update 1459) A tour player's week, as the round recap draws it: every round's holes from the official scorecards, and
// where Strategy Maps has the week, every shot (its lie, distance and strokes gained against the field at that course).
// Results › Historical shows it for the tournament opened: the week as a whole, or one round at a time.
import { el } from "./ui.js";
import { roundRecap } from "./roundRecap.js";
import { distanceBucket } from "./roundCalc.js";
import { breakParts, brkKey } from "./sg.js";

const LIE = { tee: "Tee box", fairway: "Fairway", rough: "Rough", bunker: "Bunker", green: "Green", water: "Rough" };
const lieOf = (l) => LIE[l] || "Recovery";

/** One round's holes: shots from Strategy Maps (a finished hole), else the score from the scorecard. */
function roundOf(rd, trails, cardRow, par) {
  const byH = new Map(trails.map((t) => [Number(t.h), t]));
  const nHoles = Math.max(cardRow ? cardRow.length : 0, ...trails.map((t) => Number(t.h) || 0), 0) || 18;
  const holes = [], shots = {}, quick = {};
  for (let n = 1; n <= nHoles; n++) {
    const T = byH.get(n), p = Number(par?.[n - 1]) || Number(T?.par) || 0;
    holes.push({ n, par: p });
    if (T && T.s != null && T.qs?.length) {
      const qs = [...T.qs].sort((a, b) => a.st - b.st);
      shots[`h${n}`] = qs.map((q, i) => {
        const nx = qs[i + 1];
        const st = { startLie: i === 0 ? "Tee box" : lieOf(q.lie), startDist: q.d ?? "", sgFix: q.sg, catFix: q.cat, ...(i === 0 && Number.isFinite(q.off) ? { offFix: q.off } : {}) }; // (update 1462: a drive's left / right)
        if (nx) { st.endLie = nx.st - q.st > 1 || nx.lie === "water" ? "Penalty" : lieOf(nx.lie); st.endDist = nx.d ?? ""; }
        else { st.endLie = "Holed"; st.endDist = 0; }
        return st;
      });
    } else if (cardRow?.[n - 1] > 0) quick[`h${n}`] = { score: Number(cardRow[n - 1]) };
  }
  return { rd: Number(rd), holes, shots, quick };
}

/** The week's rounds for one player: trails (their Strategy Maps holes, if any), cards (the official scorecards) and their id there. */
export function weekParts({ trails = [], cards = null, pid = null }) {
  const rds = new Set(trails.map((t) => String(t.rd)));
  if (cards && pid != null) for (const [r, row] of Object.entries(cards.rounds || {})) if (row?.[pid]?.some((v) => v > 0)) rds.add(String(r));
  return [...rds].filter(Boolean).sort((a, b) => Number(a) - Number(b))
    .map((r) => roundOf(r, trails.filter((t) => String(t.rd) === r), cards && pid != null ? cards.rounds?.[r]?.[pid] : null, cards?.par))
    .filter((p) => Object.keys(p.shots).length || Object.keys(p.quick).length);
}

/** (update 1467) the stats file's tee shots for some rounds, by club group (Driver, Non-Driver Woods, Non-Driver Irons): drives,
    their strokes gained, fairways hit (its Hit Fairway %, by club) and the misses left and right (its OTT Left / Right Miss
    counts), where the file has them. [{ k, n, sg, fw (null: not in the file), L, R, sides }] */
export function ottStats(rounds) {
  const G = (t) => { const q = String(t || "").toLowerCase().replace(/[^a-z]/g, ""); if (!q.includes("driver")) return null; return q.includes("nondriver") ? (q.includes("wood") ? "Non-Driver Woods" : q.includes("iron") ? "Non-Driver Irons" : "Non-Driver") : "Driver"; };
  const m = new Map(), row = (k) => m.get(k) || m.set(k, { k, n: 0, sg: 0, fwN: 0, fwW: 0, L: 0, R: 0, sides: false }).get(k);
  for (const r of rounds || []) {
    for (const x of r.shots || []) { if (x.cat !== "OTT") continue; const g = G(x.dist); if (!g) continue; const o = row(g); o.n += Number(x.w) || 1; o.sg += Number(x.sg) || 0; }
    for (const ob of r.obs || []) { const g = G(ob.dist); if (!g) continue; const k = String(ob.k || ""), v = Number(ob.v); if (!Number.isFinite(v)) continue;
      if (k === "fwy") { const w = Number(ob.w) || 1; row(g).fwN += (v > 1 ? v / 100 : v) * w; row(g).fwW += w; }
      else if (k.startsWith("x:") && /miss/.test(k) && !/foul/.test(k)) { const o = row(g); if (/left/.test(k)) { o.L += v; o.sides = true; } else if (/right/.test(k)) { o.R += v; o.sides = true; } } }
  }
  return ["Driver", "Non-Driver Woods", "Non-Driver", "Non-Driver Irons"].filter((k) => m.get(k)?.n).map((k) => { const o = m.get(k); return { k, n: o.n, sg: o.sg, fw: o.fwW ? Math.round((o.fwN / o.fwW) * o.n) : null, L: Math.round(o.L), R: Math.round(o.R), sides: o.sides }; });
}

/** (update 1470) the stats file's putts for some rounds, by break, in each of the recap's putting ranges (<5 … >25 ft):
    { "5-10 ft": [{ l (e.g. "Uphill, left to right"), n (putts), sg }] }. The file's own ranges are placed by their middle
    ("10-15 ft" → 12.5 ft; "<5" → 2.5; "25+" or ">25" → 26). null: the file has no breaks for them. */
export function puttBreaks(rounds) {
  const at = (lab) => { const t = String(lab || "").replace(/[\u2013\u2014]/g, "-"), ns = (t.match(/\d+(?:\.\d+)?/g) || []).map(Number); if (!ns.length) return null;
    if (/^\s*(<|under|less)/i.test(t)) return ns[0] / 2; if (ns.length === 1) return ns[0] + 1; return (ns[0] + ns[1]) / 2; };
  const m = new Map();
  for (const r of rounds || []) for (const x of r.shots || []) {
    if (x.cat !== "PUTT" || !x.brk) continue; const d = at(x.dist); if (d == null) continue;
    const k = distanceBucket("PUTT", { startDist: d }), b = brkKey(x.brk), g = m.get(k) || m.set(k, new Map()).get(k);
    const o = g.get(b) || g.set(b, { l: breakParts(x.brk).label, n: 0, sg: 0 }).get(b); o.n += Number(x.w) || 1; o.sg += Number(x.sg) || 0;
  }
  if (!m.size) return null;
  return Object.fromEntries([...m].map(([k, g]) => [k, [...g.values()].sort((p, q) => q.n - p.n)]));
}

/** The recap with its round tabs: the week, then each round. card(rd): the player's scorecard (the leaderboard's own),
 *  opened on that round, so it's shown once, here. */
/** (update 1595) a round with every hole's shots, matched to the stats file's own strokes gained for it (the official numbers, against
    the field that day, as Rankings and every other page show): each part of the game's difference is shared evenly across that part's
    shots. Strategy Maps measures each shot against the field at this course over every round on record, so a round that played
    easier or harder than the course's usual came out a stroke or so different from the official figure. */
/** (update 1597) the same, for any list of a whole round's shots ({ cat, sg }): what to add to each shot's strokes gained, by part of
    the game, so the round adds up to the stats file's round r (null: no such round). The scorecard uses it too. */
export function officialShift(shots, r) {
  if (!r?.shots?.length) return null;
  const off = { OTT: 0, APP: 0, ARG: 0, PUTT: 0 }, mine = { OTT: 0, APP: 0, ARG: 0, PUTT: 0 }, n = { OTT: 0, APP: 0, ARG: 0, PUTT: 0 };
  for (const x of r.shots) if (x.cat in off) off[x.cat] += Number(x.sg) || 0;
  for (const q of shots) if (q.cat in mine && Number.isFinite(q.sg)) { mine[q.cat] += q.sg; n[q.cat]++; }
  return Object.fromEntries(Object.keys(off).map((c) => [c, n[c] ? (off[c] - mine[c]) / n[c] : 0]));
}
function matchOfficial(p, stats) {
  const r = (stats || []).find((x) => !x.eventLevel && String(x.roundNo) === String(p.rd));
  if (!r?.shots?.length || Object.keys(p.shots).length < p.holes.length) return p; // (only a whole round: the official figure covers every hole)
  const d = officialShift(Object.values(p.shots).flat().map((q) => ({ cat: q.catFix, sg: q.sgFix })), r);
  const shots = Object.fromEntries(Object.entries(p.shots).map(([h, hs]) => [h, hs.map((q) => (q.catFix in d && Number.isFinite(q.sgFix) ? { ...q, sgFix: q.sgFix + d[q.catFix] } : q))]));
  return { ...p, shots, official: true };
}

export function weekRecap({ parts: parts0, who, st, card, hero = [], hasShots, stats = [] }) {
  const box = el("div", { class: "trr" });
  if (!parts0.length) return null;
  const parts = parts0.map((p) => matchOfficial(p, stats)), allOfficial = parts.every((p) => p.official || !Object.keys(p.shots).length);
  const tabs = [["week", parts.length > 1 ? "The week" : `Round ${parts[0].rd}`], ...(parts.length > 1 ? parts.map((p) => [String(p.rd), `Round ${p.rd}`]) : [])];
  if (!tabs.some(([v]) => v === st.trrTab)) st.trrTab = tabs[0][0];
  const draw = () => {
    const one = st.trrTab === "week" ? null : parts.find((p) => String(p.rd) === st.trrTab);
    const round = one ? { ...one, id: `r${one.rd}` } : parts.length > 1 ? { parts, id: "week" } : { ...parts[0], id: "week" };
    const bar = el("div", { class: "trr-tabs", role: "tablist", "aria-label": "Which round" }, tabs.map(([v, l]) => {
      const b = el("button", { type: "button", role: "tab", class: `pm-pill${v === st.trrTab ? " on" : ""}`, "aria-selected": String(v === st.trrTab) }, l);
      b.addEventListener("click", () => { if (v === st.trrTab) return; st.trrTab = v; draw(); });
      return b;
    }));
    box.replaceChildren(bar, roundRecap(round, {
      who, hero,
      // (update 1467) off the tee by club group from the stats file: the week's rounds, or the round's
      ...(() => { const rs = (stats || []).filter((r) => !r.eventLevel && (!one || String(r.roundNo) === String(one.rd))), use = rs.length ? rs : !one ? (stats || []).filter((r) => r.eventLevel) : []; const o = ottStats(use);
        return { ott: o.length ? o : null, breaks: puttBreaks(use) }; })(), // (update 1470) and each putting range's putts by break
      card: card ? card(one ? String(one.rd) : null) : false,
      note: hasShots ? (allOfficial ? "Strokes gained here is the official figure for each round (against the field that day, as in Rankings), shared across the shots from Strategy Maps; scores are from the official scorecards." : "Strokes gained here is against the field at this course (every shot on record there, from Strategy Maps), so it can differ a little from the official round figures; scores are from the official scorecards.") : "Hole-by-hole scores from the official scorecards. Shot detail (lies, distances, strokes gained by shot) needs this week's shots in Strategy Maps.",
    }));
  };
  draw();
  return box;
}

/* ---------------- (update 1459) the season at the top of Results › Historical: strokes gained and the stats, then by event ---------------- */
const STATS = [["scoring", "Scoring avg", (v) => v.toFixed(2), "per 18 holes"], ["drive", "Driving distance", (v) => v.toFixed(1), "yds"], ["fwy", "Fairways", (v) => `${v.toFixed(1)}%`, "hit"],
  ["gir", "Greens in reg.", (v) => `${v.toFixed(1)}%`, "hit"], ["scramble", "Scrambling", (v) => `${v.toFixed(1)}%`, "missed greens saved"], ["putts", "Putts", (v) => v.toFixed(2), "per round"],
  ["prox", "Proximity", (v) => `${v.toFixed(1)} ft`, "approaches on the green"], ["birdiesRd", "Birdies", (v) => v.toFixed(2), "per round"]];
const sgOf = (r) => (r.shots || []).reduce((t, x) => t + (x.sg || 0), 0);
const toneOf = (v) => (v >= 0.005 ? "gain" : v <= -0.005 ? "loss" : "flat");

/** events: [{ key, event, end, rs }] (the stats file's rounds); open(key) opens one. */
/** (update 1465) the season's numbers for the cards at the top of Tournament Results: strokes gained a round, then the stats
    file's own (scoring, driving, fairways, greens, …). [[label, value, under it, tone]] */
export function seasonTiles(events) {
  const evs = events.filter((e) => e.rs?.length);
  const rounds = evs.flatMap(rdsOf);
  const tiles = [];
  if (rounds.length) { const tot = rounds.reduce((a, r) => a + sgOf(r), 0) / rounds.length; tiles.push(["SG: Total", fmtS(tot), `per round \u00b7 ${rounds.length} rounds`, toneOf(tot)]); }
  // the stats: each round's own where it has them, else the event's (a file with week totals only)
  for (const [k, l, f, sub] of STATS) {
    let sw = 0, sv = 0;
    for (const e of evs) {
      /* (update 1464) a round's obs can be the stats file's packed list (not an Array: flatMap kept each whole, so every stat
         read as empty and its tile went once the full file had loaded): read one entry at a time */
      const pick = (lev) => { const out = []; for (const r of e.rs) if (!!r.eventLevel === lev) for (const o of r.obs || []) if (o.k === k) out.push({ v: o.v, w: o.w }); return out; };
      const own = pick(false), list = own.length ? own : pick(true);
      for (const o of list) { const w = Number(o.w) || 1; if (Number.isFinite(Number(o.v))) { sw += w; sv += Number(o.v) * w; } }
    }
    if (sw) tiles.push([l, f(sv / sw), sub, ""]);
  }
  return tiles;
}
const rdsOf = (e) => e.rs.filter((r) => !r.eventLevel && (r.shots || []).length);
const fmtS = (v) => `${v >= 0 ? "+" : "\u2212"}${Math.abs(v).toFixed(2)}`;

