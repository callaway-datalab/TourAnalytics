// (update 1459) A tour player's week, as the round recap draws it: every round's holes from the official scorecards, and
// where Strategy Maps has the week, every shot (its lie, distance and strokes gained against the field at that course).
// Results › Historical shows it for the tournament opened: the week as a whole, or one round at a time.
import { el } from "./ui.js";
import { roundRecap } from "./roundRecap.js";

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

/** The recap with its round tabs: the week, then each round. card(rd): the player's scorecard (the leaderboard's own),
 *  opened on that round, so it's shown once, here. */
export function weekRecap({ parts, who, st, card, hero = [], hasShots }) {
  const box = el("div", { class: "trr" });
  if (!parts.length) return null;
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
      card: card ? card(one ? String(one.rd) : null) : false,
      note: hasShots ? "Strokes gained here is against the field at this course (every shot on record there, from Strategy Maps); scores are from the official scorecards." : "Hole-by-hole scores from the official scorecards. Shot detail (lies, distances, strokes gained by shot) needs this week's shots in Strategy Maps.",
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
const catOfR = (r, c) => (r.shots || []).reduce((t, x) => t + (x.cat === c ? x.sg || 0 : 0), 0);
const toneOf = (v) => (v >= 0.005 ? "gain" : v <= -0.005 ? "loss" : "flat");

/** events: [{ key, event, end, rs }] (the stats file's rounds); open(key) opens one. */
export function tourSeason(events, open) {
  const evs = events.filter((e) => e.rs?.length);
  if (!evs.length) return null;
  const rdsOf = (e) => e.rs.filter((r) => !r.eventLevel && (r.shots || []).length);
  const rounds = evs.flatMap(rdsOf);
  const fmt = (v) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`;
  const tiles = [];
  if (rounds.length) {
    const tot = rounds.reduce((a, r) => a + sgOf(r), 0) / rounds.length;
    tiles.push(["SG: Total", fmt(tot), `per round · ${rounds.length} rounds`, toneOf(tot), true]);
    for (const [c, l] of [["OTT", "Off-the-tee"], ["APP", "Approach"], ["ARG", "Around-the-green"], ["PUTT", "Putting"]]) { const v = rounds.reduce((a, r) => a + catOfR(r, c), 0) / rounds.length; tiles.push([`SG: ${l}`, fmt(v), "per round", toneOf(v)]); }
  }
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
  if (!tiles.length) return null;
  const tileEls = tiles.map(([k, v, sub, t, big]) => el("div", { class: `rr-tile${big ? " trs-big" : ""}` }, [el("span", { class: "rr-k" }, k), el("b", { class: t || "" }, v), el("small", {}, sub)]));
  const out = [el("section", { class: "rr-sec trs-sec" }, [el("div", { class: "rr-sh" }, [el("h3", {}, "The season in numbers"), el("span", { class: "rr-sub" }, `${evs.length} tournament${evs.length === 1 ? "" : "s"} · from the stats file`)]), el("div", { class: "rr-tiles" }, tileEls)])];
  // event by event: strokes gained per round, stacked by part of the game; and where the strokes go over the season
  const rowsE = evs.map((e) => { const rs = rdsOf(e); if (!rs.length) return null; const n = rs.length;
    return { id: e.key, date: e.end || rs.at(-1)?.date || "", course: e.event, n: n * 18, sg: rs.reduce((a, r) => a + sgOf(r), 0) / n,
      cat: Object.fromEntries(["OTT", "APP", "ARG", "PUTT"].map((c) => [c, rs.reduce((a, r) => a + catOfR(r, c), 0) / n])),
      sums: Object.fromEntries(["OTT", "APP", "ARG", "PUTT"].map((c) => [c, rs.reduce((a, r) => a + catOfR(r, c), 0)])) }; }).filter(Boolean)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  return import("./practiceResults.js").then((PR) => {
    const cols = [];
    if (rowsE.length >= 2) cols.push(PR.sgTrendBlock(rowsE, open, "Strokes gained, event by event", "per round · tap one to open it"));
    if (rowsE.length) cols.push(PR.catBlock(rowsE.map((r) => ({ ...r, cat: r.sums })), rowsE.reduce((a, r) => a + r.n, 0), "Where the strokes go", "tournament"));
    if (cols.length) out.push(el("div", { class: "rr-cols" }, cols));
    return el("div", { class: "rr pxr trs" }, out);
  });
}
