// (update 1458) Results › Historical for entered rounds (the Practice tour): your rounds, not a tour's tournaments.
//   the season at a glance (scoring, strokes gained, the basics), how it's trending round by round, every round in a
//   list, and the one you open with its full recap (the same story, charts and stats as the round's own recap page).
// Nothing here is matched to a tour's leaderboard or a Strategy Maps week: these are your own rounds.
import { el } from "./ui.js";
import { rawRound } from "./roundCalc.js";
import { fmtSG, CATEGORIES } from "./sg.js";
import { roundRecap, recapData } from "./roundRecap.js";
import { pmSel } from "./pmSel.js";

const toPar = (n) => (n === 0 ? "E" : n > 0 ? `+${n}` : `−${-n}`);
const toParF = (v) => (Math.abs(v) < 0.05 ? "E" : `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`);
const tone = (v) => (v == null ? "flat" : v >= 0.005 ? "gain" : v <= -0.005 ? "loss" : "flat");
const yrOf = (r) => String(r.date || "").slice(0, 4);
const dShort = (d, yr = false) => { const t = new Date(`${String(d).slice(0, 10)}T12:00:00`); return isNaN(t) ? String(d || "") : t.toLocaleDateString(undefined, { month: "short", day: "numeric", ...(yr ? { year: "numeric" } : {}) }); };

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
