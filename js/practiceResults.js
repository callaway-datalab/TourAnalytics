// (update 1458) Results › Historical for entered rounds (the Practice tour): your rounds, not a tour's tournaments.
//   the season at a glance (scoring, strokes gained, the basics), how it's trending round by round, every round in a
//   list, and the one you open with its full recap (the same story, charts and stats as the round's own recap page).
// Nothing here is matched to a tour's leaderboard or a Strategy Maps week: these are your own rounds.
import { el } from "./ui.js";
import { rawRound } from "./roundCalc.js";
import { fmtSG, CATEGORIES } from "./sg.js";
import { roundRecap, recapData, fitChart, svg } from "./roundRecap.js";
import { pmSel } from "./pmSel.js";

const toPar = (n) => (n === 0 ? "E" : n > 0 ? `+${n}` : `−${-n}`);
const toParF = (v) => (Math.abs(v) < 0.05 ? "E" : `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`);
const tone = (v) => (v == null ? "flat" : v >= 0.005 ? "gain" : v <= -0.005 ? "loss" : "flat");
const yrOf = (r) => String(r.date || "").slice(0, 4);
const dShort = (d, yr = false) => { const t = new Date(`${String(d).slice(0, 10)}T12:00:00`); return isNaN(t) ? String(d || "") : t.toLocaleDateString(undefined, { month: "short", day: "numeric", ...(yr ? { year: "numeric" } : {}) }); };
const CAT_COL = { OTT: "var(--pxr-ott)", APP: "var(--pxr-app)", ARG: "var(--pxr-arg)", PUTT: "var(--pxr-putt)" };

/** One round's numbers for the season: its score, to par, strokes gained (per category), the basics. */
function rowOf(raw) {
  const d = recapData(raw);
  const n = d.done.length;
  return { raw, d, id: raw.id, date: raw.date || "", course: raw.course || raw.tournament || "Round", n, full: n > 0 && n === d.holes.length && n >= 18,
    score: d.done.reduce((a, h) => a + h.score, 0), tp: d.done.reduce((a, h) => a + h.toPar, 0), sg: d.hasSG ? d.sgTotal : null,
    cat: d.hasSG ? Object.fromEntries(CATEGORIES.map(([k]) => [k, d.cat[k].sg])) : null };
}

function section(title, kids, cls = "", sub = null) {
  return el("section", { class: `rr-sec ${cls}` }, [el("div", { class: "rr-sh" }, [el("h3", {}, title), sub ? el("span", { class: "rr-sub" }, sub) : null]), ...[].concat(kids)]);
}

/** The season: tiles, then the trend charts (two rounds or more). */
function seasonBlock(rows, open) {
  const played = rows.filter((r) => r.n);
  const full = played.filter((r) => r.full);
  const holes = played.reduce((a, r) => a + r.n, 0);
  const per18 = (v) => (holes ? (v / holes) * 18 : null);
  const sgRows = played.filter((r) => r.sg != null), sgHoles = sgRows.reduce((a, r) => a + r.n, 0);
  const c = played.reduce((a, r) => { for (const [k, v] of Object.entries(r.d.c)) a[k] = (a[k] || 0) + v; return a; }, {});
  const best = [...(full.length ? full : played)].sort((a, b) => a.tp / a.n - b.tp / b.n)[0];
  const tiles = [
    ["Rounds", String(played.length), `${holes} holes${played.length - full.length ? ` · ${played.length - full.length} short` : ""}`],
    full.length ? ["Scoring average", (full.reduce((a, r) => a + r.score, 0) / full.length).toFixed(1), `${toParF(full.reduce((a, r) => a + r.tp, 0) / full.length)} · 18-hole rounds`] : ["To par per 18", toParF(per18(played.reduce((a, r) => a + r.tp, 0))), "no full rounds yet"],
    best ? ["Best round", best.full ? String(best.score) : toPar(best.tp), `${best.full ? `${toPar(best.tp)} · ` : `thru ${best.n} · `}${best.course}, ${dShort(best.date)}`, () => open(best.id)] : null,
    sgHoles ? ["SG per 18", fmtSG((sgRows.reduce((a, r) => a + r.sg, 0) / sgHoles) * 18), `over ${sgRows.length} round${sgRows.length === 1 ? "" : "s"}`, null, tone(sgRows.reduce((a, r) => a + r.sg, 0))] : null,
    c.holes ? ["Greens in reg.", `${Math.round((100 * c.gir) / c.holes)}%`, `${c.gir} of ${c.holes}`] : null,
    c.fwyN ? ["Fairways", `${Math.round((100 * c.fwy) / c.fwyN)}%`, `${c.fwy} of ${c.fwyN}`] : null,
    c.puttHoles ? ["Putts per 18", ((c.putts / c.puttHoles) * 18).toFixed(1), `${c.threePutts} three-putt${c.threePutts === 1 ? "" : "s"}`] : null,
    c.holes ? ["Birdies per 18", ((c.birdies / c.holes) * 18).toFixed(1), `${c.birdies} in all`] : null,
  ].filter(Boolean);
  const tileEls = tiles.map(([k, v, sub, go, t]) => {
    const n = el("div", { class: `rr-tile${go ? " pxr-tap" : ""}`, ...(go ? { role: "button", tabindex: "0", title: "Open this round" } : {}) }, [el("span", { class: "rr-k" }, k), el("b", { class: t || "" }, v), el("small", {}, sub)]);
    if (go) { n.addEventListener("click", go); n.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); }); }
    return n;
  });
  const out = [section("The season", el("div", { class: "rr-tiles" }, tileEls), "pxr-season")];
  const chron = [...played].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (chron.length >= 2) out.push(el("div", { class: "rr-cols" }, [trendBlock(chron, open), sgTrendBlock(chron, open)]));
  if (sgHoles) out.push(catBlock(sgRows, sgHoles));
  return out;
}

/** (update 1583) the season's numbers as the tour page's cards */
function seasonCards(rows, open) {
  const played = rows.filter((r) => r.n), full = played.filter((r) => r.full), holes = played.reduce((a, r) => a + r.n, 0);
  const sgRows = played.filter((r) => r.sg != null), sgHoles = sgRows.reduce((a, r) => a + r.n, 0);
  const c = played.reduce((a, r) => { for (const [k, v] of Object.entries(r.d.c)) a[k] = (a[k] || 0) + v; return a; }, {});
  const best = [...(full.length ? full : played)].sort((a, b) => a.tp / a.n - b.tp / b.n)[0];
  const sg = sgHoles ? (sgRows.reduce((a, r) => a + r.sg, 0) / sgHoles) * 18 : null;
  const T = [
    ["Rounds", String(played.length), `${holes} holes`],
    full.length ? ["Scoring avg", (full.reduce((a, r) => a + r.score, 0) / full.length).toFixed(2), "per 18 holes"] : ["To par", toParF((played.reduce((a, r) => a + r.tp, 0) / Math.max(1, holes)) * 18), "per 18 holes"],
    best ? ["Best round", best.full ? String(best.score) : toPar(best.tp), `${best.course}, ${dShort(best.date)}`, null, () => open(best.id)] : null,
    sg != null ? ["SG: Total", fmtSG(sg), `per round \u00b7 ${sgRows.length} round${sgRows.length === 1 ? "" : "s"}`, tone(sg)] : null,
    c.fwyN ? ["Fairways", `${((100 * c.fwy) / c.fwyN).toFixed(1)}%`, "hit"] : null,
    c.holes ? ["Greens in reg.", `${((100 * c.gir) / c.holes).toFixed(1)}%`, "hit"] : null,
    c.puttHoles ? ["Putts", ((c.putts / c.puttHoles) * 18).toFixed(1), "per round"] : null,
    c.holes ? ["Birdies", ((c.birdies / c.holes) * 18).toFixed(2), "per round"] : null,
  ].filter(Boolean);
  return T.map(([k, v, sub, t, go]) => { const n = el("div", { class: `tr-sc-card tr-sc-stat ${t === "gain" ? "pos" : t === "loss" ? "neg" : ""}${go ? " tap" : ""}`, ...(go ? { role: "button", tabindex: "0", title: "Open this round" } : {}) }, [el("span", { class: "tr-sc-l" }, k), el("b", {}, v), el("small", { class: "tr-sc-sub" }, sub)]);
    if (go) { n.addEventListener("click", go); n.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); }); } return n; });
}
/** (update 1583) every round, newest first, as the tour page's tournament list; tap one to open it */
function roundsTable(rows, openId, open, allYears) {
  const sorted = [...rows].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  return el("div", { class: "tr-list" }, [el("div", { class: "tr-lb-wrap" }, el("table", { class: "tr-lb-t tr-evs" }, [
    el("thead", {}, el("tr", {}, ["Date", "Course", "Score", "To par", "Holes", "SG per round"].map((h, i) => el("th", { class: i >= 2 ? "num" : "" }, h)))),
    el("tbody", {}, sorted.map((r) => { const on = r.id === openId, sg = r.sg != null && r.n ? (r.sg / r.n) * 18 : null;
      const tr = el("tr", { class: `tr-ev${on ? " on" : ""}`, tabindex: "0", title: on ? "Close" : "Open this round" }, [
        el("td", { class: "muted" }, dShort(r.date, allYears)),
        el("td", {}, [on ? "\u25BE " : "\u25B8 ", r.course]),
        el("td", { class: "num strong" }, r.n ? String(r.score) : "\u2014"),
        el("td", { class: "num" }, r.n ? toPar(r.tp) : "\u2014"),
        el("td", { class: "num" }, String(r.n || "\u2014")),
        el("td", { class: `num ${tone(sg) === "gain" ? "pos" : tone(sg) === "loss" ? "neg" : ""}` }, sg == null ? "\u2014" : fmtSG(sg))]);
      const go = () => open(on ? null : r.id); tr.addEventListener("click", go); tr.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); }); return tr; }))]))]);
}

/** Score to par (per 18 for a short round), round by round; a dot opens its round. */
function trendBlock(chron, open) {
  const vals = chron.map((r) => (r.full ? r.tp : (r.tp / r.n) * 18));
  const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
  const mean = vals.reduce((a, v) => a + v, 0) / vals.length;
  return section("Score to par", [
    fitChart((W) => {
      const L = 34, R = 12, top = 14, H = 150, B = 24, total = top + H + B;
      const span = Math.max(4, hi - lo), pad = (span - (hi - lo)) / 2, y0 = hi + pad;
      const y = (v) => top + ((y0 - v) / span) * H;
      const x = (i) => L + (chron.length === 1 ? (W - L - R) / 2 : (i / (chron.length - 1)) * (W - L - R));
      const k = [];
      const step = span > 16 ? 4 : span > 8 ? 2 : 1;
      for (let v = Math.ceil(lo - pad); v <= y0; v++) if (v % step === 0) k.push(svg("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v === 0 ? "rr-g0" : "rr-g" }), svg("text", { x: L - 6, y: y(v) + 4, class: "rr-ax", "text-anchor": "end" }, toPar(v)));
      k.push(svg("line", { x1: L, x2: W - R, y1: y(mean), y2: y(mean), class: "pxr-mean" }), svg("text", { x: W - R, y: y(mean) - 5, class: "rr-ax pxr-mean-l", "text-anchor": "end" }, `avg ${toParF(mean)}`));
      k.push(svg("path", { d: vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(""), class: "rr-runline" }));
      chron.forEach((r, i) => {
        const dot = svg("circle", { cx: x(i), cy: y(vals[i]), r: 6, class: `rr-dot pxr-go ${vals[i] < 0 ? "u" : vals[i] > 0 ? "o" : "e"}`, tabindex: "0" }, svg("title", {}, `${r.course}, ${dShort(r.date, true)}: ${r.full ? `${r.score} (${toPar(r.tp)})` : `${toPar(r.tp)} thru ${r.n}`}. Tap to open it.`));
        dot.addEventListener("click", () => open(r.id));
        k.push(dot);
      });
      const every = Math.max(1, Math.ceil(chron.length / Math.max(2, Math.floor((W - L - R) / 52))));
      chron.forEach((r, i) => { if (i % every === 0 || i === chron.length - 1) k.push(svg("text", { x: x(i), y: total - 4, class: "rr-ax", "text-anchor": i === 0 && chron.length > 1 ? "start" : i === chron.length - 1 && chron.length > 1 ? "end" : "middle" }, dShort(r.date))); });
      return svg("svg", { width: W, height: total, viewBox: `0 0 ${W} ${total}`, role: "img", "aria-label": "Score to par in each round" }, k);
    }),
    el("p", { class: "rr-key" }, chron.some((r) => !r.full) ? "A short round is scaled to 18 holes. Tap a dot to open the round." : "Tap a dot to open the round."),
  ], "pxr-trend", `${chron.length} rounds`);
}

/** Strokes gained in each round, stacked by part of the game (gains up, losses down), with the total marked. */
export function sgTrendBlock(chron, open, title = "Strokes gained by round", sub = null) {
  const rs = chron.filter((r) => r.cat);
  if (rs.length < 2) return null;
  const ups = rs.map((r) => CATEGORIES.reduce((a, [k]) => a + Math.max(0, r.cat[k]), 0)), downs = rs.map((r) => CATEGORIES.reduce((a, [k]) => a + Math.min(0, r.cat[k]), 0));
  const hi = Math.max(1, ...ups), lo = Math.min(-1, ...downs);
  return section(title, [
    fitChart((W) => {
      const L = 34, R = 12, top = 10, H = 160, B = 24, total = top + H + B;
      const y = (v) => top + ((hi - v) / (hi - lo)) * H;
      const cw = (W - L - R) / rs.length, bw = Math.min(28, cw * 0.62);
      const k = [];
      const step = hi - lo > 8 ? 2 : 1;
      for (let v = Math.ceil(lo); v <= hi; v++) if (v % step === 0) k.push(svg("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v === 0 ? "rr-g0" : "rr-g" }), svg("text", { x: L - 6, y: y(v) + 4, class: "rr-ax", "text-anchor": "end" }, v > 0 ? `+${v}` : String(v).replace("-", "−")));
      rs.forEach((r, i) => {
        const cx = L + cw * (i + 0.5);
        let up = 0, dn = 0;
        const g = svg("g", { class: "pxr-go", tabindex: "0" }, svg("title", {}, `${r.course}, ${dShort(r.date, true)}: ${fmtSG(r.sg)} (${CATEGORIES.map(([kk, l]) => `${l} ${fmtSG(r.cat[kk])}`).join(", ")}). Tap to open it.`));
        for (const [kk] of CATEGORIES) {
          const v = r.cat[kk]; if (!v) continue;
          const a = v > 0 ? up : dn, b = a + v;
          g.append(svg("rect", { x: cx - bw / 2, width: bw, y: y(Math.max(a, b)), height: Math.max(1, Math.abs(y(a) - y(b))), fill: CAT_COL[kk] }));
          if (v > 0) up = b; else dn = b;
        }
        g.append(svg("line", { x1: cx - bw / 2 - 3, x2: cx + bw / 2 + 3, y1: y(r.sg), y2: y(r.sg), class: "pxr-tot" }));
        g.addEventListener("click", () => open(r.id));
        k.push(g);
      });
      const every = Math.max(1, Math.ceil(rs.length / Math.max(2, Math.floor((W - L - R) / 52))));
      rs.forEach((r, i) => { if (i % every === 0 || i === rs.length - 1) k.push(svg("text", { x: L + cw * (i + 0.5), y: total - 4, class: "rr-ax", "text-anchor": "middle" }, dShort(r.date))); });
      return svg("svg", { width: W, height: total, viewBox: `0 0 ${W} ${total}`, role: "img", "aria-label": "Strokes gained in each round by part of the game" }, k);
    }),
    el("p", { class: "rr-key" }, [...CATEGORIES.map(([kk, l]) => el("span", { class: "rr-kv" }, [el("i", { class: "rr-sw", style: `background:${CAT_COL[kk]}` }), l])), el("span", { class: "rr-kv" }, [el("i", { class: "pxr-tot-key" }), "total"])]),
  ], "pxr-sgtrend", sub);
}

/** Where the strokes go, per 18 holes, over the season. */
export function catBlock(sgRows, sgHoles, title = "Where your strokes go", unitWord = "round") {
  const v = Object.fromEntries(CATEGORIES.map(([k]) => [k, (sgRows.reduce((a, r) => a + r.cat[k], 0) / sgHoles) * 18]));
  const lim = Math.max(0.5, ...Object.values(v).map(Math.abs));
  const best = CATEGORIES.reduce((a, [k]) => (v[k] > v[a] ? k : a), "OTT"), worst = CATEGORIES.reduce((a, [k]) => (v[k] < v[a] ? k : a), "OTT");
  const nm = Object.fromEntries(CATEGORIES);
  return section(title, [
    el("div", { class: "rr-sgbars" }, CATEGORIES.map(([k, l]) => el("div", { class: "rr-sgrow" }, [
      el("span", { class: "rr-sgl" }, [l, el("small", {}, "per 18 holes")]),
      el("span", { class: "rr-sgtrack" }, [el("i", { class: "rr-mid" }), el("span", { class: `rr-sgfill ${tone(v[k])} ${v[k] >= 0 ? "rr-up" : "rr-dn"}`, style: v[k] >= 0 ? `left:50%;width:${(50 * v[k]) / lim}%` : `right:50%;width:${(50 * -v[k]) / lim}%` })]),
      el("b", { class: `rr-sgv ${tone(v[k])}` }, fmtSG(v[k])),
    ]))),
    v[worst] < -0.2 ? el("p", { class: "pxr-call" }, [el("b", {}, "Biggest gain on offer: "), `${nm[worst].toLowerCase()}, ${fmtSG(v[worst]).replace("-", "−")} per 18 holes.${v[best] > 0.2 ? ` Your strength: ${nm[best].toLowerCase()} (${fmtSG(v[best])}).` : ""}`]) : null,
  ], "pxr-cats", unitWord === "round" ? `against the scoring-average baseline, over ${sgRows.length} round${sgRows.length === 1 ? "" : "s"}` : `per 18 holes, over ${sgRows.length} ${unitWord}${sgRows.length === 1 ? "" : "s"}`);
}

/** Every round, newest first; tap one to open its recap below. */
function listBlock(rows, openId, open, allYears) {
  const sorted = [...rows].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  return el("section", { class: "rr-sec pxr-list" }, [
    el("div", { class: "rr-sh" }, [el("h3", {}, "Your rounds"), el("span", { class: "rr-sub" }, "tap one for its recap")]),
    el("div", { class: "tr-lb-wrap" }, el("table", { class: "tr-lb-t pxr-t" }, [
      el("thead", {}, el("tr", {}, ["Round", "Score", "To par", "SG"].map((h, i) => el("th", { class: i >= 1 ? "num" : "" }, h)))),
      el("tbody", {}, sorted.map((r) => {
        const on = r.id === openId;
        const tr = el("tr", { class: `tr-ev${on ? " on" : ""}`, tabindex: "0", title: on ? "Close" : "Open this round" }, [
          el("td", { class: "pxr-rc" }, el("div", { class: "pxr-rcin" }, [el("span", { class: "pxr-car" }, on ? "\u25BE" : "\u25B8"), el("span", {}, [el("b", {}, r.course), r.raw.type === "practice" || !r.raw.tournament ? null : el("span", { class: "muted" }, ` \u00b7 ${r.raw.tournament}`), el("small", {}, dShort(r.date, allYears))])])),
          el("td", { class: "num strong" }, r.n ? (r.full ? String(r.score) : `${r.score}`) : "—"),
          el("td", { class: `num ${r.tp < 0 ? "gain" : r.tp > 0 ? "loss" : ""}` }, r.n ? `${toPar(r.tp)}${r.full ? "" : ` (${r.n})`}` : "—"),
          el("td", { class: `num ${tone(r.sg)}` }, r.sg == null ? "—" : fmtSG(r.sg)),
        ]);
        const go = () => open(on ? null : r.id);
        tr.addEventListener("click", go); tr.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
        return tr;
      })),
    ])),
    rows.some((r) => r.n && !r.full) ? el("p", { class: "muted small" }, "(9) and so on: holes finished, for a round that isn't a full 18.") : null,
  ]);
}

/** The opened round: its name, where and when, a way to edit it, and the recap. */
function roundBlock(row, rows, open, others) {
  const r = row.raw;
  const sorted = [...rows].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const i = sorted.findIndex((x) => x.id === row.id);
  const nav = (j, lbl) => { const t = sorted[j]; if (!t) return el("span"); const b = el("button", { type: "button", class: "pxr-nav" }, lbl); b.addEventListener("click", () => open(t.id)); return b; };
  const canEdit = !!r.playerKey;
  return el("section", { class: "pxr-round" }, [
    el("header", { class: "pxr-rhead" }, [
      el("div", {}, [
        el("p", { class: "pxr-kick" }, [r.tournament && r.type !== "practice" ? r.tournament : "Practice round", ` · ${dShort(r.date, true)}`]),
        el("h2", {}, row.course),
        el("p", { class: "pxr-meta" }, [r.location, r.tees ? `${r.tees} tees` : null, row.full ? `${row.score} (${toPar(row.tp)})` : row.n ? `${toPar(row.tp)} thru ${row.n}` : null].filter(Boolean).join(" · ")),
      ]),
      el("div", { class: "pxr-acts" }, [nav(i - 1, "← Earlier"), nav(i + 1, "Later →"), canEdit ? el("a", { class: "pxr-edit", href: `#/entry/${encodeURIComponent(r.playerKey)}/${encodeURIComponent(r.id)}` }, "Open in Enter Round") : null]),
    ]),
    roundRecap(r, { others }),
  ]);
}

/** The whole Results › Historical page for entered rounds. rounds: the prepared rounds (each carries its round's id as key). */
export function practiceResults(S, rounds) {
  const st = S.st;
  const seen = new Set();
  const raws = [];
  for (const p of rounds) { const r = rawRound(p.key); if (r && !seen.has(r.id)) { seen.add(r.id); raws.push(r); } }
  if (!raws.length) return [el("section", { class: "panel" }, el("p", { class: "muted" }, "No rounds entered yet. Rounds you enter in Play › Enter New Round show up here with their recap."))];
  const years = [...new Set(raws.map(yrOf).filter(Boolean))].sort().reverse();
  if (!st.prYear || !(st.prYear === "all" || years.includes(st.prYear))) st.prYear = years[0] || "all";
  /* (update 1459) a course filter beside the season: every course played that season (or ever) */
  const courseOf = (r) => r.course || r.tournament || "Round";
  const inSeason = raws.filter((r) => st.prYear === "all" || yrOf(r) === st.prYear);
  const courses = [...new Set(inSeason.map(courseOf))].sort((a, b) => a.localeCompare(b));
  if (st.prCourse && !courses.includes(st.prCourse)) st.prCourse = "";
  const inYr = inSeason.filter((r) => !st.prCourse || courseOf(r) === st.prCourse);
  const rows = inYr.map(rowOf);
  const others = [...raws].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  if (st.prOpen && !rows.some((r) => r.id === st.prOpen)) st.prOpen = null;
  const open = (id) => {
    st.prOpen = id; S.draw();
    if (id) setTimeout(() => { const n = document.querySelector(".pxr-round"); if (!n) return; const bar = Math.max(0, document.querySelector(".rail")?.getBoundingClientRect().bottom || 0); window.scrollTo({ top: Math.max(0, n.getBoundingClientRect().top + window.scrollY - bar - 12), behavior: "smooth" }); }, 80);
  };
  const ySel = el("div", { class: "pm-pills tr-filters pxr-filters" }, [
    pmSel("Season", "on pxr-yrpill", [...years.map((y) => [y, y]), ...(years.length > 1 ? [["all", "All seasons"]] : [])], st.prYear, (v) => { st.prYear = v; st.prOpen = null; S.draw(); }),
    courses.length > 1 || st.prCourse ? pmSel("Course", "ghost pxr-cpill", [["", "All courses"], ...courses.map((c) => [c, c])], st.prCourse || "", (v) => { st.prCourse = v; st.prOpen = null; S.draw(); }) : null,
  ]);
  const who = String(S.me?.label || "").replace(/\s*\([^)]*\)\s*$/, "").trim();
  const opened = rows.find((r) => r.id === st.prOpen);
  /* (update 1583) laid out as a tour player's Historical Results: a few season numbers, the rounds (tap one), and the one opened with
     its full recap below (the trend charts and where the strokes go are in each round's recap now) */
  const last = who.split(/\s+/).slice(-1)[0] || "";
  return [el("section", { class: "panel tr-pick pxr-pick" }, [
      el("div", { class: "tr-pick-head" }, [el("p", { class: "fx-eyebrow" }, `Your rounds${who ? ` \u00b7 ${who}` : ""}`), el("div", { class: "tr-pick-sels" }, [ySel])]),
      el("div", { class: "tr-sum" }, el("div", { class: "tr-sc-cards" }, seasonCards(rows, open))),
      el("p", { class: "fx-eyebrow tr-list-h" }, `${last ? `${last}'s` : "Your"} rounds \u00b7 tap one to open it`),
      roundsTable(rows, st.prOpen, open, st.prYear === "all")]),
    opened ? el("div", { class: "rr pxr" }, roundBlock(opened, rows, open, others)) : null].filter(Boolean);
}
