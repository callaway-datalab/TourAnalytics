/*
 * (update 1200) Course Insights, redesigned: five cards edge to edge (no gaps), each with only what matters.
 *   scoresCard   the scores to beat (for the week, and a round)
 *   parCard      where the scoring is: par 3s, 4s and 5s
 *   holesCard    every hole in one list (Attack / Play it straight / Hold back), its call; tap for its scoring, facts and
 *                where the shots were really played from
 *   stratCard    the strategy score: how close approach distances here are to the optimal for the pins played
 * The player at this course (their history and edge) follows, as before.
 */
import { el, mount, infoTip } from "../ui.js";
import { courseKey } from "../sg.js"; /* (update 1216) */
import { popup } from "./insightPages.js"; /* (update 1218: holes open in a small pop-up) */
import { parScoring, holeCalls, strategyScores, missSplit, gapBins, GAP_BINS, ON_YDS, holeGaps, fieldHoles } from "../courseCalls.js";
import { FROM_ROWS, fromB } from "../courseShots.js";
import { pctColor, pctOfRank } from "../defs.js";
import { targetMix } from "./coursePrepInsights.js";

const st = { hole: null, par: null };
let lastDraw = null;
/** open a hole in the list and scroll to it (from the Against the Top 10 rows) */
export function openHoleCard(h) { holePop?.(Number(h)); } /* (update 1218: a pop-up, not the row opened in the table) */
let holePop = null;
/** (update 1218) a small pop-up with the Course Insights look */
const ciPopup = (title, kick, kids) => { const close = popup(title, el("div", { class: "ci7 ci7-inpop" }, kids), kick); document.querySelector(".ip-popwrap")?.classList.add("ci7-popw"); return close; };
const p2 = (v) => (v == null || !Number.isFinite(v) ? "—" : Math.abs(v) < 0.005 ? "0.00" : `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`);
const toPar = (v) => (v == null ? "—" : v > 0 ? `+${v}` : v === 0 ? "E" : `−${Math.abs(v)}`);
const pct = (v) => `${Math.round(v * 100)}%`;
const lastOf = (label) => String(label || "").split(" ").filter((w) => w && !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w)).at(-1) || label;
const GC = { att: "var(--pm-gain)", mid: "var(--bx-band)", hold: "var(--pm-loss)" };
const card = (cls, kick, title, kids) => el("section", { class: `ci7 ${cls}` }, [el("p", { class: "ci7-kick" }, kick), title ? el("h2", { class: "ci7-h" }, title) : null, ...[].concat(kids).filter(Boolean)]);
const note = (t) => el("p", { class: "ci7-note" }, t);
const how = (t) => el("details", { class: "ci7-how" }, [el("summary", {}, "How it’s worked out"), el("p", {}, t)]);
/** a scoring-mix bar: eagle+, birdie, par, bogey, double+ (shares 0-1) */
/* (update 1368) a hover on a bar: each score's share (one tip for the page, by the cursor) */
const pc1 = (v) => { const x = Math.max(0, v) * 100; return x > 0 && x < 1 ? "<1%" : `${Math.round(x)}%`; };
export const mixTip = (e, b, g, d2 = 0) => [e > 0 ? `Eagle+ ${pc1(e)}` : null, `Birdie ${pc1(b - e)}`, `Par ${pc1(1 - b - g)}`, d2 > 0 ? `Bogey ${pc1(g - d2)}` : `Bogey+ ${pc1(g)}`, d2 > 0 ? `Double+ ${pc1(d2)}` : null].filter(Boolean).join("  ·  ");
let tipEl = null;
const tipOn = () => { if (tipEl || typeof document === "undefined") return; tipEl = document.createElement("div"); tipEl.className = "ci7-tip"; tipEl.hidden = true; document.body.append(tipEl);
  const at = (ev) => { const t = ev.target.closest?.("[data-mixtip]"); if (!t) { tipEl.hidden = true; return; } tipEl.textContent = t.dataset.mixtip; tipEl.hidden = false;
    const w = tipEl.offsetWidth, x = Math.min(window.innerWidth - w - 8, Math.max(8, ev.clientX - w / 2)); tipEl.style.left = `${x}px`; tipEl.style.top = `${Math.max(8, ev.clientY - tipEl.offsetHeight - 12)}px`; };
  document.addEventListener("mousemove", at, { passive: true }); document.addEventListener("scroll", () => { tipEl.hidden = true; }, { passive: true, capture: true }); };
const mixBar = (e, b, g, d2 = 0) => { const par = Math.max(0, 1 - b - g), /* (update 1289: b is birdie+, eagles in it; they were taken off twice) */ w = (v) => `${(Math.max(0, v) * 100).toFixed(1)}%`; tipOn();
  return el("span", { class: "ci7-mb", "aria-hidden": "true", "data-mixtip": mixTip(e, b, g, d2) }, [el("i", { class: "e", style: `width:${w(e)}` }), el("i", { class: "b", style: `width:${w(b - e)}` }), el("i", { class: "p", style: `width:${w(par)}` }), el("i", { class: "g", style: `width:${w(g - d2)}` }), el("i", { class: "d", style: `width:${w(d2)}` })]); };

/* ---------------- 1. the scores to beat ---------------- */
export function scoresCard(I) {
  const ev = I.events || [], av = (k) => { const v = ev.map((e) => e[k]).filter((x) => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
  const cards = [["Cut", av("cut"), 15], ["Top 25", av("top25"), 50], ["Top 10", av("top10"), 80], ["Win", av("win"), 100]].filter(([, v]) => v != null);
  if (!cards.length) return null;
  const rd = (v) => { const x = v / 4; return Math.abs(x) < 0.05 ? "E" : `${x > 0 ? "+" : "−"}${Math.abs(x).toFixed(1)}`; };
  return card("ci7-scores", "Scores to beat", null, [
    el("div", { class: "ci7-tiles", style: `--n:${cards.length}` }, cards.map(([l, v, p]) => el("div", { class: "ci7-tile", style: `--c:${pctColor(p)}` }, [el("span", {}, l), el("b", { class: "num" }, toPar(v)), el("small", {}, `${rd(v)} / rd`)]))),
    note(`To par for the week · average of ${ev.length} ${ev.length === 1 ? "event" : "events"} (${ev.map((e) => e.y).join(", ")})`)]);
}

/* ---------------- 2. where the scoring is ---------------- */
export function parCard(I) {
  const P = parScoring(I); if (!P) return null;
  const box = el("section", { class: "ci7 ci7-par" }), FH = fieldHoles(I);
  /* (update 1200) a tap on a par type: its holes, each with its scoring (a tap on one opens it in Hole by hole) */
  const draw = () => {
    const open = null; /* (update 1218: a par type's holes open in a pop-up) */
    const parPop = (pp) => { const xs = FH.filter((o) => o.par === pp), r = P.rows.find((x) => x.pp === pp); let close = null;
      const cls0 = (v) => `num ${v > 0.005 ? "neg" : v < -0.005 ? "pos" : ""}`;
      const list = el("div", { class: "ci7-parl" }, [el("div", { class: "ci7-parl-h" }, [el("span", {}, "Hole"), el("span", {}, "Field avg"), el("span", {}, "To par")]),
        ...[...xs].sort((a0, b0) => a0.h - b0.h).map((o) => { const b0 = el("button", { type: "button", class: "ci7-parl-r", title: `Open No. ${o.h}` }, [el("span", {}, `No. ${o.h}`), el("span", { class: "num" }, (o.par + o.avg).toFixed(2)), el("b", { class: cls0(o.avg) }, p2(o.avg))]);
          b0.addEventListener("click", () => { close?.(); openHoleCard(o.h); }); return b0; }),
        el("div", { class: "ci7-parl-t" }, [el("span", {}, "Total"), el("span", { class: "num" }, (pp + r.perHole).toFixed(2)), el("b", { class: cls0(r.toPar) }, p2(r.toPar))])]);
      close = ciPopup(`Par ${pp}s · ${p2(r.toPar)} a round`, "Where the scoring is", [list, note("Field avg: the field’s strokes on the hole. To par: that less par. The holes’ to par add up to the card. Tap a hole for more.")]); };
    mount(box, [el("p", { class: "ci7-kick" }, "Where the scoring is"), el("h2", { class: "ci7-h" }, P.title),
      el("div", { class: "ci7-par3", style: `--n:${P.rows.length}` }, P.rows.map((r) => { const b = el("button", { type: "button", class: `ci7-pt${open === r.pp ? " on" : ""}`, "aria-expanded": String(open === r.pp) }, [
        el("span", {}, `Par ${r.pp}s · ${r.n}`), el("b", { class: `num ${r.toPar > 0.005 ? "neg" : r.toPar < -0.005 ? "pos" : ""}` }, p2(r.toPar)),
        mixBar(r.e, r.b, r.g, r.d2), el("small", {}, `${pct(r.b)} birdie+ · ${pct(r.g)} bogey+`), el("em", { class: "ci7-ptc" }, "Holes ›")]);
        b.addEventListener("click", () => parPop(r.pp)); return b; })),
      note(`The field’s strokes to par a round across each type of hole (each hole’s to par, added up) · the course: ${p2(P.total)} a round${open ? "" : " · tap one for its holes"}`)]);
  };
  draw(); return box;
}

/* ---------------- 3. hole by hole ---------------- */
export function holesCard(I, H, { me = null, mine = null, toMap = null, pinName = null } = {}) {
  const C = holeCalls(I, H, pinName); if (!C) return null;
  const box = el("section", { class: "ci7 ci7-holes" });
  const legend = el("div", { class: "ci7-lg" }, [["e", "Eagle+"], ["b", "Birdie"], ["p", "Par"], ["g", "Bogey"], ["d", "Double+"]].map(([k, l]) => el("span", {}, [el("i", { class: k }), l])));
  const draw = () => {
    const groups = [["att", "Attack", "birdie+ beats bogey+ by 10%+"], ["mid", "Play it straight", "within 10% either way"], ["hold", "Hold back", "bogey+ beats birdie+ by 10%+"]];
    const kids = [el("p", { class: "ci7-kick" }, "Hole by hole"), el("h2", { class: "ci7-h" }, C.title), legend, note("Number: birdie+ % minus bogey+ %, the field’s · tap a hole")];
    for (const [g, name, what] of groups) {
      const xs = C.holes.filter((o) => o.grp === g).sort((a, b) => b.f - a.f); if (!xs.length) continue;
      kids.push(el("p", { class: "ci7-gh", style: `color:${GC[g]}` }, [name, el("span", {}, `${xs.length} ${xs.length === 1 ? "hole" : "holes"} · ${what}`)]));
      for (const o of xs) {
        const open = false; /* (update 1218: the hole opens in a pop-up) */
        const row = el("button", { type: "button", class: `ci7-row${open ? " open" : ""}${o.blow ? " blow" : ""}`, style: `--c:${GC[g]}`, "aria-expanded": String(open) }, [
          el("span", { class: "ci7-hn" }, [`No. ${o.h}`, el("small", {}, `P${o.par}`)]),
          el("span", { class: "ci7-mid" }, [mixBar(o.e, o.b, o.g, o.d2), el("span", { class: "ci7-call" }, [o.call.t, o.call.vt ? ` · ${o.call.vt}` : ""])]),
          el("strong", { class: "ci7-ix num", style: `color:${GC[g]}` }, `${o.f >= 0 ? "+" : "−"}${Math.round(Math.abs(o.f) * 100)}%`),
          el("span", { class: "ci7-car", "aria-hidden": "true" }, open ? "▾" : "▸")]);
        row.addEventListener("click", () => showHole(o.h));
        kids.push(row);
      }
    }
    mount(box, kids);
  };
  const GN = { att: "Attack", mid: "Play it straight", hold: "Hold back" };
  const showHole = (h) => { const o = C.holes.find((x) => x.h === h); if (!o) return; const g = o.grp;
    ciPopup(`No. ${o.h} · Par ${o.par}`, "Hole by hole", [el("p", { class: "ci7-gh", style: `color:${GC[g]}` }, [GN[g] || "", el("span", {}, `${o.f >= 0 ? "+" : "−"}${Math.round(Math.abs(o.f) * 100)}% · ${o.call.t}${o.call.vt ? ` · ${o.call.vt}` : ""}`)]), legend.cloneNode(true), holeDetail(I, o, g, { me, mine, toMap })]); };
  draw(); lastDraw = draw; holePop = showHole;
  return box;
}
function holeDetail(I, o, g, { me, mine, toMap }) {
  const DB = I.holes?.[o.h]?.dbl; /* (update 1368) doubles or worse in the pop-up too: the field's [0], the Top 10's [2], a player's counted from their plays */
  const mixRow = (label, s, dd, n) => { if (!s?.n) return null; const nn = s.n, e = (s.e || 0) / nn, b = ((s.e || 0) + (s.b || 0)) / nn, gg = (s.g || 0) / nn, v = s.sum / nn, d2 = Math.min(gg, Math.max(0, (s.d ?? dd ?? 0) / nn));
    return el("div", { class: "ci7-mix" }, [el("span", {}, [label, el("small", {}, `${n ?? nn} ${(n ?? nn) === 1 ? "rd" : "rds"}`)]), mixBar(e, b, gg, d2), el("b", { class: `num ${v > 0.005 ? "neg" : v < -0.005 ? "pos" : ""}` }, (o.par + v).toFixed(2))]); };
  const facts = (o.chips || []).map(([l, v, c]) => el("span", { class: "ci7-chip" }, [l, " ", el("b", { class: c || null }, v)])); /* (update 1200: the fairway, the green, going for it) */
  if (o.blow) facts.unshift(el("span", { class: "ci7-chip warn" }, ["⚠ Doubles ", el("b", {}, pct(o.d2))]));
  const map = toMap ? el("button", { type: "button", class: "ci7-btn" }, "Open in Strategy Maps →") : null;
  if (map) map.addEventListener("click", () => { document.querySelector(".ip-popwrap")?.remove(); toMap(o.h); });
  return el("div", { class: "ci7-det", style: `--c:${GC[g]}` }, [
    me && o.me?.n ? mixRow(lastOf(me.label), o.me) : null, mixRow("Field", o.field, DB?.[0]), mixRow("Top 10", o.top, DB?.[2]),
    facts.length ? el("div", { class: "ci7-chips" }, facts) : null,
    shotTable(I, o, me, mine), map]);
}
/** where shots 2, 3 and 4 were played from on a hole: the player's own with 8+ rounds here, else the field's */
function shotTable(I, o, me, mine) {
  const cols = []; for (let k = 2; k <= Math.min(4, o.par); k++) cols.push(k);
  let src = null, who = "field";
  const own = (mine || []).filter((t) => Number(t.h) === o.h && t.s != null);
  if (me && own.length >= 8) { src = fromOfTrails(own, o.par); who = lastOf(me.label); } else src = I.holes?.[o.h]?.from || null;
  return fromTable(src, o.par, who, "on this hole");
}
/** (update 1222) where shots 2-4 were played from, counted from a player's rounds (trails) */
export function fromOfTrails(own, par) { const fr = { n: own.length };
  for (const t of own) { const qs = [...t.shots].sort((a, b) => a[0] - b[0]); for (let k = 2; k <= Math.min(4, par); k++) { const q = qs.find((x) => x[0] === k), b = q ? fromB(q) : "Holed"; if (!b) continue; const c = fr[k] || (fr[k] = {}); c[b] = (c[b] || 0) + 1; } }
  return fr; }
/** (update 1222) the "where the shots were played from" table (Course Insights' hole pop-up, Strategy Maps' pop-up); null with no data */
export function fromTable(src, par, who = "field", where = "on this hole", { title = true } = {}) {
  if (!src?.n) return null; /* (the course's maps not rebuilt yet) */
  const cols = []; for (let k = 2; k <= Math.min(4, par); k++) cols.push(k);
  const n = src.n, v = (k, b) => (src[k]?.[b] || 0) / n;
  const MIN = 0.005; /* (update 1302: every value again) */ /* (update 1298: only bars of 5% or more; 1299: every row kept, the rest blank) */ const rows = FROM_ROWS.filter((b) => cols.some((k) => v(k, b) >= 0.005));
  const ORD = { 2: "2nd", 3: "3rd", 4: "4th" };
  /* (update 1252) no numbers: each bar coloured by its share, 0 red, yellow halfway, green the column's most common */
  const cMax = Object.fromEntries(cols.map((k) => [k, Math.max(0.005, ...rows.map((b) => v(k, b)))]));
  const hue = (k, x) => `hsl(${Math.round(120 * Math.min(1, x / cMax[k]))} 72% 48%)`;
  return el("div", { class: "ci7-sd" }, [
    title ? el("p", { class: "ci7-sub" }, `Where the shots were played from · ${who}`) : null,
    el("table", { class: "ci7-sdt" }, [el("thead", {}, el("tr", {}, [el("th", {}, "From"), ...cols.map((k) => el("th", {}, `${ORD[k]} shot`))])),
      el("tbody", {}, rows.map((b) => el("tr", {}, [el("td", {}, b === "Holed" ? "Holed already" : b.replace("-", "–")), ...cols.map((k) => { const x = v(k, b);
        return x < MIN ? el("td", { class: "z" }, "·") : el("td", { class: "c bar", title: x < 0.01 ? "<1%" : pct(x) }, el("i", { style: `width:calc((100% - 24px) * ${(Math.max(8, Math.min(100, (100 * x) / cMax[k])) / 100).toFixed(3)});background:${hue(k, x)}` }) /* (update 1292: from the left, a gap each side) */); })])))]),
    el("div", { class: "ci7-key" }, [el("span", {}, "Rare"), el("i"), el("span", {}, "Most common")]),
    note(`Each shot on its own scale, from ${who === "field" ? "the field’s" : `${who}’s`} ${n.toLocaleString()} rounds ${where}: the longer and greener the bar, the more often that shot was played from there`)]);
}

/* (update 1204) the player against the Top 10 as the Stats page's "Getting better or worse" rows: a track, the Top 10 a hollow dot,
   the player a filled dot (green ahead, red behind), the gap between them shaded; the difference on the right, both numbers under.
   rows: [{ k, me, top, onTap? }]; low: lower is better (scores: a lower score green). */
export function dblRows(rows, { who = "Player", low = false, fmt = (v) => p2(v), zero = !low, minimal = false } = {}) {
  const ok = rows.filter((r) => r.me != null && r.top != null && Number.isFinite(r.me) && Number.isFinite(r.top));
  if (!ok.length) return null;
  /* (update 1207) both dots where they are, on one scale for the list. Scores (low): even par in the middle, out to the furthest
     score either way. Strokes gained: from the lowest to the highest value in the list. Lower to the left, higher to the right. */
  const vals = ok.flatMap((r) => [r.me, r.top]);
  let lo, hi; if (low) { const m = Math.max(0.05, ...vals.map(Math.abs)) * 1.08; lo = -m; hi = m; } else { const a0 = Math.min(...vals), b0 = Math.max(...vals), pd = (b0 - a0) * 0.06 || 0.05; lo = a0 - pd; hi = b0 + pd; }
  const span = hi - lo || 1, pos = (v) => `${(((v - lo) / span) * 100).toFixed(1)}%`;
  void zero;
  /* (update 1208) the scale: tidy ticks across the track, lined up with the rows (scores: E for even par) */
  const step = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2].find((q) => span / q <= 5) || 2, ticks = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100);
  const tl = (v) => (Math.abs(v) < 1e-9 ? (low ? "E" : "0") : `${v > 0 ? "+" : "\u2212"}${Math.abs(v).toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0)}`);
  /* (update 1212) minimal: one scale under the rows, just the lowest value, 0 and the highest (0 left off when it would crowd an end) */
  if (minimal) { const a0 = Math.min(...vals), b0 = Math.max(...vals), near = (v) => Math.abs(v - a0) < span * 0.14 || Math.abs(v - b0) < span * 0.14; ticks.length = 0; ticks.push(a0); if (lo < 0 && hi > 0 && !near(0)) ticks.push(0); if (b0 - a0 > 1e-9) ticks.push(b0); }
  const tlM = (v) => (Math.abs(v) < 1e-9 ? (low ? "E" : "0") : `${v > 0 ? "+" : "\u2212"}${Math.abs(v).toFixed(2)}`);
  const axis = el("div", { class: "ci-dax", "aria-hidden": "true" }, [el("span"), el("div", { class: "ci-dax-t" }, ticks.map((v) => el("span", { class: Math.abs(v) < 1e-9 ? "z" : "", style: `left:${pos(v)}` }, minimal ? tlM(v) : tl(v)))), el("span", { class: "ci-dax-u" }, low ? "to par" : "per rd")]);
  const key = el("div", { class: "ci-dkey" }, [el("span", {}, [el("span", { class: "pm-dot" }), ` ${who}`]), el("span", {}, [el("span", { class: "pm-dot hollow" }), " Top 10"])]);
  const dk = Math.min(17, Math.max(6, ...ok.map((r) => String(r.k).length)) + 1); /* the label column as wide as the longest label */
  const rowsEl = ok.map((r) => {
    const d = low ? r.top - r.me : r.me - r.top, t = Math.abs(d) < 0.005 ? "flat" : d > 0 ? "gain" : "loss";
    const L = pos(Math.min(r.me, r.top)), R = pos(Math.max(r.me, r.top));
    /* (update 1205) one line: the label, the track between, the difference; both numbers in the row's label for touch and screen readers */
    const both = `${who} ${fmt(r.me)} · Top 10 ${fmt(r.top)}`;
    const row = el(r.onTap ? "button" : "div", { class: `pm-dbl ci-dbr${r.onTap ? " tap" : ""}`, title: both, "aria-label": `${r.k}: ${both}`, ...(r.onTap ? { type: "button" } : {}) }, [
      el("span", { class: "pm-cat-name" }, r.k),
      el("div", { class: "pm-track", "aria-hidden": "true" }, [lo < 0 && hi > 0 ? el("span", { class: "pm-zero", style: `left:${pos(0)}` }) : null,
        el("span", { class: `pm-span ${t}`, style: `left:${L};width:calc(${R} - ${L})` }), el("span", { class: "pm-dot hollow", style: `left:${pos(r.top)}` }), el("span", { class: `pm-dot ${t}`, style: `left:${pos(r.me)}` }), /* (update 1209) an arrowhead from the Top 10 to the player */ t !== "flat" ? el("span", { class: "pm-arwbox", style: `left:${L};width:calc(${R} - ${L})` }, el("span", { class: `pm-arw ${r.me > r.top ? "r" : "l"} ${t}` })) : null]),
      el("span", { class: `num pm-chg ${t}` }, low ? (t === "flat" ? "0.00" : p2(r.me - r.top)) : t === "flat" ? "● 0.00" : `${t === "gain" ? "▲" : "▼"} ${p2(d)}`), /* (update 1206) scores: the player's score less the Top 10's (+ more strokes, red) */
    ]);
    if (r.onTap) row.addEventListener("click", r.onTap);
    return row; });
  return el("div", { class: `ci-dbl${minimal ? " ci-dbl-min" : ""}`, style: `--dk:${dk}ch` }, minimal ? [key, ...rowsEl, axis] : [key, axis, ...rowsEl, axis.cloneNode(true)]);
}

/* ---------------- 5. the player here (update 1200: as the mock-up) ---------------- */
/** sm: hereSummary(); more: the full history (shown by the button) */
export function playerCard(course, me, sm, more) {
  if (!sm) return null;
  const last = lastOf(me.label), evs = sm.events.slice(0, 3), tiles = evs.map((e) => el("div", { class: "ci7-tile", style: `--c:${e.pos ? pctColor(pctOfRank(e.pos, e.of || e.pos)) : "var(--bx-rule2)"}` }, [el("span", {}, e.year), el("b", { class: "num" }, e.fin)]));
  /* (update 1216) Course History and Course Edge: the same numbers as Course Prep › Course Edges (filled in when they've loaded) */
  const vTile = (lbl) => { const b = el("b", { class: "num" }, "…"), t = el("div", { class: "ci7-tile", style: "--c:var(--bx-rule2)" }, [el("span", {}, lbl), b]);
    t.set = (v, sub = "") => { if (v == null) { b.textContent = "—"; return; } b.textContent = p2(v); b.className = `num ${v >= 0.005 ? "pos" : v <= -0.005 ? "neg" : ""}`; t.style.setProperty("--c", v >= 0 ? "var(--pm-gain)" : "var(--pm-loss)"); if (sub) t.append(el("small", { class: "ci7-tsub" }, sub)); }; return t; };
  const tHist = vTile("Course History"), tEdge = vTile("Course Edge"); tiles.push(tHist, tEdge);
  import("./courseFit.js").then((M) => M.edgeRowsFor(me.key, me.label || me.key)).then((rows) => {
    const k = courseKey(course.name), named = (rows || []).filter((r) => !r.noCourse);
    const r = named.find((x) => x.key === k) || named.filter((x) => x.key.length >= 5 && k.length >= 5 && (x.key.includes(k) || k.includes(x.key))).sort((x, y) => Math.abs(x.key.length - k.length) - Math.abs(y.key.length - k.length))[0] || null;
    tHist.set(r?.hist ? r.hist.resid : null, r?.hist ? `${r.hist.n} rds` : ""); tEdge.set(r ? r.vs : null); }).catch(() => { tHist.set(null); tEdge.set(null); });
  const dbl = dblRows(sm.cats.map((c) => ({ k: c.k, me: c.me, top: c.top })), { who: last, minimal: true }); /* (update 1212: no dividers, one scale: low, 0, high) */ /* (update 1204: as Getting better or worse) */
  const box = el("div", { class: "ci7-more", hidden: "" }), btn = more ? el("button", { type: "button", class: "ci7-btn" }, `Show ${last}’s rounds here`) : null;
  btn?.addEventListener("click", () => { const on = box.hidden; box.hidden = !on; btn.textContent = on ? "Hide the rounds" : `Show ${last}’s rounds here`; if (on && !box.firstChild) mount(box, more()); });
  return card("ci7-me", `${last} at ${course.name}`, sm.best ? `Best finish ${sm.best.fin} (${sm.best.year})` : `${sm.here} ${sm.here === 1 ? "round" : "rounds"} here`, [
    tiles.length ? el("div", { class: "ci7-tiles", style: `--n:${tiles.length}` }, tiles) : null,
    el("div", { class: "ci7-noteline" }, [note("Finish by year · strokes gained a round"), infoTip([
      "Finish: where they finished at this course each year (the latest three).",
      `Course History: how ${last} has played here, in strokes gained a round, against ${last}’s own usual in those same seasons (the rest of that season’s rounds). Only years with 8 or more other rounds that season count.`,
      `Course Edge: how much better (+) or worse (−) than the expected field ${last} should do here, in strokes a round. It starts from ${last}’s game (each part of it, times how much more or less that part counts here), moves toward the Course History the more rounds there are here (half way at 8 rounds), then takes away the same number worked out for the expected field.`,
      "Both are the same numbers as on Course Prep › Course Edges (History and Edge vs field)."], "What these numbers mean")]),
    dbl ? el("p", { class: "ci7-sub" }, "Strokes gained a round vs the Top 10 here") : null, dbl, btn, box]);
}

/* ---------------- 4. the strategy score ---------------- */
export function stratCard(I, meta, data, { me = null, admin = false } = {}) {
  const S = strategyScores(I, meta, data);
  const R = ["30–50", "50–100", "100–120", "120–140", "140–160", "160–180", "180–200", "200–220", ">220"];
  if (!S || !S.list.length) {
    const sim = meta?.fit?.sim || I?.fit?.sim, M = sim?.holes && data ? targetMix(I, sim, meta, data) : null, APP = ["30-50 yds", "50-100 yds", "100-120 yds", "120-140 yds", "140-160 yds", "160-180 yds", "180-200 yds", "200-220 yds", ">220 yds"];
    const e = M?.app ? APP.map((k) => (M.app[k] || 0) / 100) : null;
    return card("ci7-strat", "Approach strategy", "Strategy score", [
      note(admin ? "Needs this course’s maps rebuilt once (Upload Data › Strategy Maps › Rebuild maps)." : "Not ready for this course yet."),
      e ? chart(R, e, null, "Optimal (Cal’s Aim, every pin)", null) : null]);
  }
  const N = S.list.length, mineX = me ? S.list.find((x) => x.key === me.key) : null, sim = meta?.fit?.sim || I?.fit?.sim;
  const colR = (r) => pctColor(pctOfRank(r, N));
  const row = (x) => el("div", { class: `ci7-lr${mineX && x.key === mineX.key ? " me" : ""}` }, [el("span", { class: "k num" }, String(x.rank)), el("span", { class: "nm" }, x.nm), el("b", { class: "num", style: `color:${colR(x.rank)}` }, String(x.score))]);
  const top = S.list.slice(0, 5), list = [...top.map(row)];
  if (mineX && mineX.rank > 5) list.push(el("div", { class: "ci7-dots" }, "• • •"), row(mineX));
  const kids = [];
  /* (update 1209) on target, shorter in, longer in: share of shots and the typical miss */
  const split = (G) => missSplit(G).map((r) => el("div", { class: "ci7-gap" }, [el("span", {}, r.k === "on" ? ["On target ", el("small", {}, `within ${ON_YDS} yds`)] : [r.k === "short" ? "Shorter in " : "Longer in ", el("small", {}, `${ON_YDS}+ yds${r.med != null ? ` · typically ${Math.round(Math.abs(r.med))} yds` : ""}`)]),
    el("b", { class: `num${r.k === "on" ? " pos" : ""}` }, [pct(r.share), el("span", {}, ` · ${r.n} ${r.n === 1 ? "shot" : "shots"}`)])]));
  if (mineX) {
    const c = colR(mineX.rank), C2 = 2 * Math.PI * 40, ns = "http://www.w3.org/2000/svg", last = lastOf(me.label);
    const svg = document.createElementNS(ns, "svg"); svg.setAttribute("viewBox", "0 0 96 96"); svg.setAttribute("class", "ci7-ring-s");
    svg.innerHTML = `<circle cx="48" cy="48" r="40" fill="none" stroke="var(--ci7-track)" stroke-width="9"/><circle cx="48" cy="48" r="40" fill="none" stroke="${c}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${((C2 * mineX.score) / 100).toFixed(1)} ${C2.toFixed(1)}" transform="rotate(-90 48 48)"/>`;
    kids.push(el("div", { class: "ci7-score" }, [el("div", { class: "ci7-ring" }, [svg, el("b", { class: "num", style: `color:${c}` }, String(mineX.score)), el("small", {}, "of 100")]),
      el("div", { class: "ci7-rk" }, [el("b", {}, `#${mineX.rank} of ${N} players`), el("span", {}, `Share of ${last}’s planned shots here within ${ON_YDS} yds of the target for the pin played · ${mineX.n} shots`)])]));
    { const D = distOf(mineX.holes); kids.push(...split(mineX.g), D ? chart(R, D.e, D.a, "Optimal (the target for each pin played)", `${last} as played`) : gapChart(mineX.g, S.field?.g || null, `${last} here`, "Field here")); } /* (update 1223: the distances again: optimal against as played) */
    kids.push(...holeRows(holeGaps(mineX, sim, 5, 3), `${last}’s`));
  } else {
    kids.push(note(`Share of each player’s planned shots here within ${ON_YDS} yds of the target for the pin played · the field averages ${S.field?.avg ?? "—"}`));
    if (S.field) { const D = distOf(S.field.holes); kids.push(...split(S.field.g), D ? chart(R, D.e, D.a, "Optimal (the target for each pin played)", "Field as played") : gapChart(S.field.g, null, "Field here", null)); }
    if (S.field) kids.push(...holeRows(holeGaps(S.field, sim, 5, 20), "The field’s"));
    if (me) kids.push(note(`${me.label} has fewer than 20 planned shots here, so no score.`));
  }
  kids.push(el("p", { class: "ci7-sub" }, "Best strategy scores here"), ...list,
    how(`Every planned shot is scored on its own against the pin that round. Par 4: shot 2, against the distance from the middle of Cal’s Aim circle to that pin. Par 5: shot 2 the same way; then, from where shot 2 was really played (its lie and distance), if the field mostly laid up from there, shot 3 against where the field laid up to. Par 3s left out (the tee is fixed). On target: within ${ON_YDS} yds. The score is the share on target. Players with 20+ planned shots here.`));
  return card("ci7-strat", "Approach strategy", "Strategy score", kids);
}
/** (update 1223) planned shots by distance in (yds): the targets (optimal) and where they were really played from, each a share of its shots 30+ yds */
function distOf(holes) {
  const E = [30, 50, 100, 120, 140, 160, 180, 200, 220], bin = (v) => { if (v == null || v < 30) return -1; let i = 0; while (i < E.length - 1 && v >= E[i + 1]) i++; return i; };
  const e = Array(E.length).fill(0), a = Array(E.length).fill(0); let ne = 0, na = 0;
  for (const o of Object.values(holes || {})) for (const x of o.g || []) { const i = bin(x.t), j = bin(x.a); if (i >= 0) { e[i]++; ne++; } if (j >= 0) { a[j]++; na++; } }
  return ne >= 10 && na >= 10 ? { e: e.map((v) => v / ne), a: a.map((v) => v / na) } : null;
}
/** (update 1209) the holes whose planned shots missed most: each shot a dot, yds off its pin's target (a tap opens the hole above) */
function holeRows(list, who) {
  if (!list.length) return [];
  const R = 60, at = (g) => `${(((Math.max(-R, Math.min(R, g)) + R) / (2 * R)) * 100).toFixed(1)}%`;
  const rows = list.map((x) => {
    const op = Math.max(0.18, Math.min(0.9, 6 / x.m));
    const strip = el("span", { class: "ci7-strip", "aria-hidden": "true" }, [el("i", { class: "z", style: `left:${at(-ON_YDS)};right:calc(100% - ${at(ON_YDS)})` }), el("i", { class: "c" }),
      ...x.g.map((s) => el("i", { class: `d${Math.abs(s.g) <= ON_YDS ? " on" : ""}`, style: `left:${at(s.g)};opacity:${op}`, title: `Shot ${s.sh}${s.plan ? " (lay-up plan)" : ""}: ${Math.round(s.a)} yds in, target ${Math.round(s.t)} (${s.g >= 0 ? "+" : "−"}${Math.round(Math.abs(s.g))})` }))]);
    const sub = `${x.sh} shorter, ${x.lg} longer${x.medMiss != null ? ` · typical miss ${Math.round(Math.abs(x.medMiss))} yds ${x.medMiss < 0 ? "short" : "long"}` : ""} · ${x.n} ${x.n === 1 ? "round" : "rounds"}`;
    const b = el("button", { type: "button", class: "ci7-hg", "aria-label": `Hole ${x.h}: ${x.on} of ${x.m} shots on target. ${sub}` }, [el("span", { class: "ci7-hn" }, [`No. ${x.h}`, x.par ? el("small", {}, `P${x.par}`) : null]),
      el("span", { class: "ci7-hgm" }, [el("b", {}, `${x.on} of ${x.m} on target`), strip, el("small", {}, sub)]),
      el("strong", { class: "num" }, [pct(x.share), el("small", {}, "on target")])]);
    b.addEventListener("click", () => openHoleCard(x.h)); return b; });
  /* (update 1209) collapsed until asked for */
  const box = el("div", { class: "ci7-more", hidden: "" }, [...rows, note(`${who} planned shots: each dot one shot, yds off the target for the pin played (shorter in to the left, longer to the right, out to ${R} yds; shaded: on target, within ${ON_YDS}) · tap a hole to open it`)]);
  const lbl = `Holes that missed most (${list.length})`, btn = el("button", { type: "button", class: "ci7-btn", "aria-expanded": "false" }, `Show ${lbl.charAt(0).toLowerCase()}${lbl.slice(1)}`);
  btn.addEventListener("click", () => { const on = box.hidden; box.hidden = !on; btn.setAttribute("aria-expanded", String(on)); btn.textContent = on ? "Hide the holes" : `Show ${lbl.charAt(0).toLowerCase()}${lbl.slice(1)}`; });
  return [btn, box];
}
/** (update 1209) shots by yds off target: bars (the player, or the field), a line for the field */
function gapChart(G, F, la, lf) {
  const a = gapBins(G), f = F ? gapBins(F) : null, W = 360, Hh = 150, bw = W / a.length, mx = Math.max(0.1, ...a, ...(f || [])) * 1.15, y = (v) => Hh - 22 - (v / mx) * (Hh - 34);
  const step = mx > 0.4 ? 0.2 : mx > 0.2 ? 0.1 : 0.05, ticks = []; for (let t = 0; t <= mx; t += step) ticks.push(t);
  const lab = ["50+", "30–50", "10–30", `±${ON_YDS}`, "10–30", "30–50", "50+"];
  const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg"); svg.setAttribute("viewBox", `0 0 ${W} ${Hh + 14}`); svg.setAttribute("class", "ci7-chart"); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "Share of planned shots by yds off target");
  svg.innerHTML = ticks.map((t) => `<line x1="0" x2="${W}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" class="gl"/><text x="0" y="${(y(t) - 3).toFixed(1)}" class="tx">${Math.round(t * 100)}%</text>`).join("")
    + a.map((v, i) => { const x = i * bw + 8, w = bw - 16; return `<rect x="${x.toFixed(1)}" y="${y(v).toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(1, y(0) - y(v)).toFixed(1)}" rx="3" class="${i === 3 ? "op" : "of"}"><title>${GAP_BINS[i]} yds: ${Math.round(v * 100)}%${f ? `, field ${Math.round(f[i] * 100)}%` : ""}</title></rect>${f ? `<line x1="${(x - 3).toFixed(1)}" x2="${(x + w + 3).toFixed(1)}" y1="${y(f[i]).toFixed(1)}" y2="${y(f[i]).toFixed(1)}" class="ap"/>` : ""}<text x="${(x + w / 2).toFixed(1)}" y="${Hh - 6}" class="tx" text-anchor="middle">${lab[i]}</text>`; }).join("")
    + `<text x="${(bw * 1.5).toFixed(1)}" y="${Hh + 10}" class="tx" text-anchor="middle">← shorter in</text><text x="${(bw * 5.5).toFixed(1)}" y="${Hh + 10}" class="tx" text-anchor="middle">longer in →</text>`;
  return el("div", { class: "ci7-chartbox" }, [svg, el("div", { class: "ci7-lg" }, [el("span", {}, [el("i", { class: "op" }), la]), f ? el("span", {}, [el("i", { class: "ap" }), lf]) : null]), note("Share of planned shots by yds off the target for the pin played")]);
}
/** optimal (bars) against as played (a line on each), shares by range */
function chart(R, e, a, le, la) {
  const W = 360, Hh = 150, bw = W / R.length, mx = Math.max(0.1, ...e, ...(a || [])) * 1.15, y = (v) => Hh - 22 - (v / mx) * (Hh - 34);
  const step = mx > 0.4 ? 0.2 : mx > 0.2 ? 0.1 : 0.05, ticks = []; for (let t = 0; t <= mx; t += step) ticks.push(t);
  const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg"); svg.setAttribute("viewBox", `0 0 ${W} ${Hh}`); svg.setAttribute("class", "ci7-chart"); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "Share of approach shots from each distance");
  svg.innerHTML = ticks.map((t) => `<line x1="0" x2="${W}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" class="gl"/><text x="0" y="${(y(t) - 3).toFixed(1)}" class="tx">${Math.round(t * 100)}%</text>`).join("")
    + R.map((l, i) => { const x = i * bw + 8, w = bw - 16; return `<rect x="${x.toFixed(1)}" y="${y(e[i]).toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(1, y(0) - y(e[i])).toFixed(1)}" rx="3" class="op"><title>${l} yds: optimal ${Math.round(e[i] * 100)}%${a ? `, as played ${Math.round(a[i] * 100)}%` : ""}</title></rect>${a ? `<line x1="${(x - 3).toFixed(1)}" x2="${(x + w + 3).toFixed(1)}" y1="${y(a[i]).toFixed(1)}" y2="${y(a[i]).toFixed(1)}" class="ap"/>` : ""}<text x="${(x + w / 2).toFixed(1)}" y="${Hh - 6}" class="tx" text-anchor="middle">${l}</text>`; }).join("");
  return el("div", { class: "ci7-chartbox" }, [svg, el("div", { class: "ci7-lg" }, [el("span", {}, [el("i", { class: "op" }), le]), la ? el("span", {}, [el("i", { class: "ap" }), la]) : null]), note("Share of approach shots from each distance (yds)")]);
}
