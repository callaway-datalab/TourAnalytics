/*
 * (update 1200) Course Insights, redesigned: five cards edge to edge (no gaps), each with only what matters.
 *   scoresCard   the scores to beat (for the week, and a round)
 *   parCard      where the scoring is: par 3s, 4s and 5s
 *   holesExplorer (update 1598) a tile for each hole (its call), the one picked with its scoring, facts, pins and
 *                where the shots were really played from
 *   stratCard    the strategy score: how close approach distances here are to the optimal for the pins played
 * The player at this course (their history and edge) follows, as before.
 */
import { el, mount } from "../ui.js";
 /* (update 1216) */
import { popup } from "./insightPages.js"; /* (update 1218: holes open in a small pop-up) */
import { parScoring, holeCalls, fieldHoles } from "../courseCalls.js";
import { FROM_ROWS, fromB, TEE_CLUBS, teeClub } from "../courseShots.js";
import { pctColor } from "../defs.js";
import { dayWords } from "../coursePlays.js"; /* (update 1598) */

/** open a hole in the list and scroll to it (from the Against the Top 10 rows) */
export function openHoleCard(h) { holePop?.(Number(h)); } /* (update 1218: a pop-up, not the row opened in the table) */
let holePop = null;
/** (update 1598) the page opens a hole in the Holes tab */
export function setHoleOpener(f) { holePop = f; }
/** (update 1218) a small pop-up with the Course Insights look */
const ciPopup = (title, kick, kids) => { const close = popup(title, el("div", { class: "ci7 ci7-inpop" }, kids), kick); document.querySelector(".ip-popwrap")?.classList.add("ci7-popw"); return close; };
const p2 = (v) => (v == null || !Number.isFinite(v) ? "—" : Math.abs(v) < 0.005 ? "0.00" : `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`);
const toPar = (v) => (v == null ? "—" : v > 0 ? `+${v}` : v === 0 ? "E" : `−${Math.abs(v)}`);
const pct = (v) => `${Math.round(v * 100)}%`;
const lastOf = (label) => String(label || "").split(" ").filter((w) => w && !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w)).at(-1) || label;
const GC = { att: "var(--pm-gain)", mid: "var(--bx-band)", hold: "var(--pm-loss)" };
const card = (cls, kick, title, kids) => el("section", { class: `ci7 ${cls}` }, [el("p", { class: "ci7-kick" }, kick), title ? el("h2", { class: "ci7-h" }, title) : null, ...[].concat(kids).filter(Boolean)]);
const note = (t) => el("p", { class: "ci7-note" }, t);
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
  for (const t of own) { const qs = [...t.shots].sort((a, b) => a[0] - b[0]); { const c0 = par >= 4 ? teeClub(qs.find((x) => x[0] === 1)) : null; if (c0) { const c = fr[1] || (fr[1] = {}); c[c0] = (c[c0] || 0) + 1; } } /* (update 1600) */ for (let k = 2; k <= Math.min(4, par); k++) { const q = qs.find((x) => x[0] === k), b = q ? fromB(q) : "Holed"; if (!b) continue; const c = fr[k] || (fr[k] = {}); c[b] = (c[b] || 0) + 1; } }
  return fr; }
/** (update 1222) the "where the shots were played from" table (Course Insights' hole pop-up, Strategy Maps' pop-up); null with no data */
export function fromTable(src, par, who = "field", where = "on this hole", { title = true } = {}) {
  if (!src?.n) return null; /* (the course's maps not rebuilt yet) */
  const cols = src[1] && par >= 4 ? [1] : []; for (let k = 2; k <= Math.min(4, par); k++) cols.push(k); /* (update 1600) the tee shot's club first (after a rebuild) */
  const n = src.n, v = (k, b) => (src[k]?.[b] || 0) / n;
  const MIN = 0.005; /* (update 1302: every value again) */ /* (update 1298: only bars of 5% or more; 1299: every row kept, the rest blank) */ const rows = [...TEE_CLUBS, ...FROM_ROWS].filter((b) => cols.some((k) => v(k, b) >= 0.005));
  const ORD = { 1: "1st", 2: "2nd", 3: "3rd", 4: "4th" };
  /* (update 1252) no numbers: each bar coloured by its share, 0 red, yellow halfway, green the column's most common */
  const cMax = Object.fromEntries(cols.map((k) => [k, Math.max(0.005, ...rows.map((b) => v(k, b)))]));
  const hue = (k, x) => `hsl(${Math.round(120 * Math.min(1, x / cMax[k]))} 72% 48%)`;
  return el("div", { class: "ci7-sd" }, [
    title ? el("p", { class: "ci7-sub" }, `Where the shots were played from · ${who}`) : null,
    el("table", { class: "ci7-sdt" }, [el("thead", {}, el("tr", {}, [el("th", {}, "From"), ...cols.map((k) => el("th", {}, `${ORD[k]} shot`))])),
      el("tbody", {}, rows.map((b) => el("tr", { class: b === TEE_CLUBS.filter((c) => rows.includes(c)).at(-1) ? "tee-end" : null }, [el("td", {}, b === "Holed" ? "Holed already" : b.replace(/(\d)-(\d)/, "$1–$2").replace("Non-", "Non\u2011")), ...cols.map((k) => { const x = v(k, b);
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
export function playerCard(course, me, sm, more) { /* (update 1600) the finish tiles, Course History and Course Edge taken out: the title and the rounds */
  if (!sm) return null;
  const last = lastOf(me.label);
  const box = more ? el("div", { class: "ci7-more" }) : null; if (box) mount(box, more());
  return card("ci7-me", `${last} at ${course.name}`, sm.best ? `Best finish ${sm.best.fin} (${sm.best.year})` : `${sm.here} ${sm.here === 1 ? "round" : "rounds"} here`, [box]);
}


/* ======================= (update 1598) the redesign: Overview · Holes · the player ======================= */
const sg2 = (v, d = 2) => (v == null || !Number.isFinite(v) ? "—" : `${v > 0.0049 ? "+" : v < -0.0049 ? "−" : ""}${Math.abs(v).toFixed(d)}`);
const rdName = (k) => { const [y, r] = String(k).split("|"); return `${y} R${r}`; };
/** How it plays, day to day: the normal score, the swing (and its rank among the courses), and every round on record as a bar */
export function playsCard(PL, { rank = null, mark = null } = {}) {
  if (!PL?.rounds?.length) return null;
  const rs = PL.rounds, mx = Math.max(0.5, ...rs.map((x) => Math.abs(x.diff))), years = [...new Set(rs.map((x) => x.y))];
  const line = el("p", { class: "ci7-note ci8-pick" });
  const say = (x) => mount(line, [el("b", {}, rdName(x.k)), ` · the field averaged ${x.score.toFixed(1)}: `, el("b", { class: Math.abs(x.diff) < 0.25 ? null : x.diff > 0 ? "neg" : "pos" }, dayWords(x.diff)), Math.abs(x.diff) < 0.25 ? "" : " than normal"]);
  const bars = el("div", { class: "ci8-strip", style: `--n:${rs.length}` }, [el("i", { class: "ci8-zero" }), el("span", { class: "ci8-ax t" }, (PL.normal + mx).toFixed(1)), el("span", { class: "ci8-ax z" }, PL.normal.toFixed(1)), el("span", { class: "ci8-ax b" }, (PL.normal - mx).toFixed(1)), /* (update 1603) the field's actual averages */
    ...rs.map((x) => { const h = (Math.abs(x.diff) / mx) * 48, b = el("button", { type: "button", class: `ci8-bar ${x.diff > 0 ? "h" : "e"}${mark === x.k ? " me" : ""}`, title: `${rdName(x.k)} · ${dayWords(x.diff)}`, "aria-label": `${rdName(x.k)}: ${dayWords(x.diff)}` },
      el("i", { style: `height:${Math.max(1.5, h).toFixed(1)}%;${x.diff > 0 ? "bottom:50%" : "top:50%"}` }));
      b.addEventListener("click", () => { bars.querySelectorAll(".ci8-bar.on").forEach((z) => z.classList.remove("on")); b.classList.add("on"); say(x); }); return b; })]);
  const yrs = el("div", { class: "ci8-yrs" }, years.map((y) => el("span", { style: `flex:${rs.filter((x) => x.y === y).length}` }, y)));
  /* (update 1603) every number said against what: the hardest and easiest days as the field's actual average, how far from normal under it */
  const tiles = [["Normal", PL.normal.toFixed(1), ["field's average", `par ${PL.par}`], "var(--gold, #d9b66f)"],
    ["Swing", PL.swing != null ? `±${PL.swing.toFixed(1)}` : "—", ["a usual day vs normal", rank ? `${ordinal(rank[0])} most of ${rank[1]}` : `${rs.length} rounds`], "var(--bx-band)"],
    PL.hardest ? ["Hardest day", PL.hardest.score.toFixed(1), [`${sg2(PL.hardest.diff, 1)} vs normal`, rdName(PL.hardest.k)], "var(--pm-loss)"] : null,
    PL.easiest ? ["Easiest day", PL.easiest.score.toFixed(1), [`${sg2(PL.easiest.diff, 1)} vs normal`, rdName(PL.easiest.k)], "var(--pm-gain)"] : null].filter(Boolean);
  const mk = mark ? rs.find((x) => x.k === mark) : null; if (mk) say(mk); else mount(line, "Tap a bar for that round.");
  return card("ci8-plays", "How it plays · day to day", null, [
    el("div", { class: "ci7-tiles", style: `--n:${tiles.length}` }, tiles.map(([l, v, s, c]) => el("div", { class: "ci7-tile", style: `--c:${c}` }, [el("span", {}, l), el("b", { class: "num" }, v), ...[].concat(s).map((x) => el("small", {}, x))]))),
    bars, yrs, line,
    note(`Normal: the field's average score here, every round ${years[0]}–${years.at(-1)} (${PL.normal.toFixed(1)}, the dashed line). Each bar: one round, the field's average that day minus ${PL.normal.toFixed(1)} (red above: harder; green below: easier). Swing: how far a usual round is from ${PL.normal.toFixed(1)}, either way${rank ? `, the ${ordinal(rank[0])} most of the ${rank[1]} courses with shot data` : ""}.`)]);
}
const ordinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;

/** (update 1601) a bar in one colour, by its value: yellow near 0, green at the most (mx); below 0, red */
export const gradBar = (v, mx, style = "") => { const f = Math.min(1, Math.abs(v) / Math.max(0.001, mx)), w = f * 100;
  const col = v >= 0 ? `color-mix(in oklab, #34c759 ${Math.round(100 * f)}%, #f2c94c)` : "var(--pm-loss)"; /* an even blend: half way is half way */
  return el("i", { class: v >= 0 ? "gv" : "neg", style: `width:${w.toFixed(1)}%;${style};background:${col}` }); };
/** What wins here: the Top 10 against the field, each part of the game's total (G: courseStrategy for the field); more: the full charts */
export function winsCard(G, more) {
  const N = { OTT: "Off the tee", APP: "Approach", ARG: "Around the green", PUTT: "Putting" };
  const rows = (G?.skillAll || []).map((x) => { const r = x.chart?.rows?.[0]; return r && r.a != null && r.b != null ? { k: N[x.c] || x.c, v: r.a - r.b, key: false } : null; }).filter(Boolean).sort((a, b) => b.v - a.v);
  if (!rows.length) return null;
  /* (update 1600) the most, and any other within 0.05 of it, are both Key */
  for (const r of rows) if (rows[0].v > 0 && rows[0].v - r.v <= 0.05) r.key = true;
  const mx = Math.max(0.01, ...rows.map((r) => Math.abs(r.v))), box = el("div");
  const btn = more ? el("button", { type: "button", class: "ci8-more" }, "By distance and club ›") : null;
  if (btn) btn.addEventListener("click", () => { if (box.childElementCount) { mount(box, []); btn.textContent = "By distance and club ›"; } else { mount(box, [more()].filter(Boolean)); btn.textContent = "Hide the detail ‹"; } });
  return card("ci8-wins", "What wins here · Top 10 against the field", null, [
    ...rows.map((r) => el("div", { class: "ci8-sk" }, [el("span", {}, [r.k, r.key ? el("em", { class: "ci8-tag" }, "Key") : null]), el("span", { class: "ci8-t" }, gradBar(r.v, mx)), el("b", { class: "num" }, sg2(r.v))])),
    note("Strokes gained a round: how much more the Top 10 finishers gained here than the rest of the field, each part of the game."), btn, box]);
}

/** The holes (a list of cards): a tile for each (its call's colour; a dot: a pin that plays much harder), and the one picked on the page with its pins */
export function holesExplorer(I, H, { me = null, mine = null, toMap = null, pinName = null, PL = null, pick = null, onPick = null } = {}) {
  const C = holeCalls(I, H, pinName); if (!C) return null;
  const hs = [...C.holes].sort((a, b) => a.h - b.h), yd = new Map(H.map((x) => [x.h, x.yds]));
  const hardPin = (h) => (PL?.pins?.[h] || []).some((p) => !p.few && p.vs >= 0.15);
  let cur = hs.some((o) => o.h === pick) ? pick : hs.slice().sort((a, b) => b.f - a.f)[0]?.h ?? hs[0].h;
  const grid = el("div", { class: "ci8-hg" }); let headEl = null, pinsEl = null;
  const put = (old, nw) => { if (old?.parentNode) old.replaceWith(nw); return nw; };
  const GN = { att: "Attack", mid: "Play it straight", hold: "Hold back" };
  const draw = () => {
    mount(grid, hs.map((o) => { const b = el("button", { type: "button", class: `ci8-ht${o.h === cur ? " on" : ""}`, style: `--c:${GC[o.grp]}`, "aria-pressed": String(o.h === cur), title: `No. ${o.h} · ${GN[o.grp]}` },
      [String(o.h), el("small", {}, `P${o.par}`), hardPin(o.h) ? el("i", { title: "A pin here plays much harder" }) : null]);
      b.addEventListener("click", () => { cur = o.h; onPick?.(cur); draw(); }); return b; }));
    const o = hs.find((x) => x.h === cur), g = o.grp, HP = PL?.holes?.[cur];
    const avg = o.field?.n ? o.par + o.field.sum / o.field.n : null;
    const head = card("ci8-hole", `No. ${o.h} · par ${o.par}${yd.get(o.h) ? ` · ${yd.get(o.h)} yds` : ""}`, null, [
      el("div", { class: "ci8-hh" }, [el("h2", { class: "ci7-h" }, avg != null ? `Avg ${avg.toFixed(2)} · ${sg2(avg - o.par)}` : `No. ${o.h}`), el("span", { class: "ci8-call", style: `--c:${GC[g]}` }, GN[g])]),
      /* (update 1600) the numbers behind the call, large: birdie or better against bogey or worse (the call's own line dropped: the chips below say it) */
      el("div", { class: "ci8-ratio", style: `--c:${GC[g]}` }, [el("span", {}, [el("b", { class: "pos" }, pct(o.b)), el("small", {}, "birdie or better")]), el("em", {}, "vs"),
        el("span", {}, [el("b", { class: "neg" }, pct(o.g)), el("small", {}, "bogey or worse")]),
        el("strong", {}, [`${o.f >= 0 ? "+" : "−"}${Math.round(Math.abs(o.f) * 100)}%`, el("small", {}, g === "att" ? "10%+ more birdies: attack" : g === "hold" ? "10%+ more bogeys: hold back" : "within 10%: play it straight")])]),
      HP?.swing != null || (HP?.worst && HP.worst.diff >= 0.1) ? note([HP?.swing != null ? `Swings ±${HP.swing.toFixed(2)} day to day` : "", HP?.worst && HP.worst.diff >= 0.1 ? `${HP?.swing != null ? " · " : ""}worst day ${rdName(HP.worst.k)} (${sg2(HP.worst.diff)})` : ""].join("")) : null,
      holeDetail(I, o, g, { me, mine, toMap: null })]);
    headEl = put(headEl, head); pinsEl = put(pinsEl, pinsCard(o, PL, pinName, toMap));
  };
  draw();
  return [card("ci8-grid", `All ${hs.length} · tap one`, null, [grid,
    el("div", { class: "ci8-lg" }, [el("span", {}, [el("i", { style: `background:${GC.att}` }), "Attack"]), el("span", {}, [el("i", { style: `background:${GC.mid}` }), "Play it straight"]), el("span", {}, [el("i", { style: `background:${GC.hold}` }), "Hold back"]),
      PL ? el("span", {}, [el("i", { class: "dot" }), "a pin that plays much harder"]) : null])]), headEl, pinsEl];
}
function pinsCard(o, PL, pinName, toMap) {
  const xs = PL?.pins?.[o.h];
  const map = toMap ? el("button", { type: "button", class: "ci8-link" }, "Open in Strategy Maps ›") : null;
  if (map) map.addEventListener("click", () => toMap(o.h));
  if (!xs?.length) return card("ci8-pins", `The pins on No. ${o.h}`, null, [note(PL ? "No pins on record for this hole." : "Each pin's scoring shows here once the maps are rebuilt (Upload Data › Strategy Maps › Rebuild maps)."), map]);
  const rows = [...xs].sort((a, b) => b.vs - a.vs);
  return card("ci8-pins", `The pins on No. ${o.h}`, null, [
    el("table", { class: "ci8-tb" }, [el("thead", {}, el("tr", {}, [el("th", {}, "Pin"), el("th", { class: "n" }, "Avg"), el("th", { class: "n" }, "vs hole"), el("th", { class: "n" }, "Birdie+"), el("th", { class: "n" }, "Bogey+"), el("th", { class: "n" }, "Scores")])),
      el("tbody", {}, rows.map((p) => { const tr = el("tr", { class: p.few ? "few" : null, title: toMap ? "Open this pin in Strategy Maps" : null }, [el("td", {}, pinName ? pinName(o.h, p.p) : p.p), el("td", { class: "n num" }, p.avg.toFixed(2)),
        el("td", { class: `n num ${p.few ? "" : p.vs >= 0.05 ? "neg" : p.vs <= -0.05 ? "pos" : ""}` }, sg2(p.vs)), el("td", { class: "n num" }, pct(p.birdie)), el("td", { class: "n num" }, p.bogey != null ? pct(p.bogey) : "—"), el("td", { class: "n num" }, String(p.n))]);
        if (toMap) tr.addEventListener("click", () => toMap(o.h, p.p)); return tr; }))]),
    note(`vs hole: the field's average on that pin against the hole's. Greyed: under ${PL.minPin} scores, too few to trust · tap a pin to open it in Strategy Maps.`), map]);
}

/** The player's rounds here: each with its score, how the day played and their strokes gained (the stats file's, against that day's field) */
export function roundsCard(me, mine, PL, statsHere = []) {
  const by = new Map(); for (const t of mine || []) { const k = `${t.y}|${t.r}`, a = by.get(k) || by.set(k, { k, y: t.y, r: t.r, n: 0, sc: 0, done: true }).get(k); a.n++; if (t.s == null || !t.par) a.done = false; else a.sc += t.par + t.s; }
  const nH = Math.max(0, ...[...by.values()].map((a) => a.n));
  const sgOf = (y, r) => { const rd = statsHere.find((x) => String(x.year) === String(y) && String(x.roundNo) === String(r) && !x.eventLevel); return rd ? rd.shots.reduce((a, q) => a + (Number(q.sg) || 0), 0) : null; };
  const rs = [...by.values()].sort((a, b) => String(b.y).localeCompare(String(a.y)) || Number(b.r) - Number(a.r)); if (!rs.length) return null;
  const list = el("div"), SHOW = 5; let all = false;
  const row = (a) => { const d = PL?.roundDiff(a.k), sg = sgOf(a.y, a.r);
    return el("div", { class: `ci8-rd${d != null && Math.abs(d) >= 0.75 ? " big" : ""}` }, [el("span", {}, rdName(a.k)), el("span", { class: "num" }, a.done && a.n === nH ? String(a.sc) : "—"),
      el("span", { class: `ci8-day ${d == null || Math.abs(d) < 0.25 ? "" : d > 0 ? "neg" : "pos"}` }, d == null ? "—" : dayWords(d)), el("b", { class: `num ${sg == null ? "" : sg > 0.005 ? "pos" : sg < -0.005 ? "neg" : ""}` }, sg2(sg))]); };
  const more = rs.length > SHOW ? el("button", { type: "button", class: "ci8-more" }) : null;
  const draw = () => { mount(list, [el("div", { class: "ci8-rd hd" }, [el("span", {}, "Round"), el("span", {}, "Score"), el("span", {}, "The day"), el("span", {}, "SG")]), ...(all ? rs : rs.slice(0, SHOW)).map(row)]);
    if (more) more.textContent = all ? "Fewer ‹" : `All ${rs.length} rounds ›`; };
  if (more) more.addEventListener("click", () => { all = !all; draw(); });
  draw();
  return card("ci8-rounds", `${lastOf(me.label)}'s rounds here`, null, [list, more,
    note(`The day: how the field scored that day against the course's normal${PL ? ` (${PL.normal.toFixed(1)})` : ""}. SG: strokes gained against that day's field (the stats file's), so a good score on a hard day counts for more.`)]);
}
