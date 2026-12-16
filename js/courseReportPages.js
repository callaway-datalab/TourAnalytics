/*
 * (update 1063) The course strategy report's pages, letter portrait: the cover, the course page (Historical SG/Round vs
 * Top 10, the optimal approach distribution) and a page for each pin (the maps cropped to where the hole is played, with
 * Cal's targets circled; its scoring, tee misses, up & down, what matters, and the expected shots on the hole, as Course
 * Insights shows them). Only HTML strings here (one import, itself import-free), so the layout can be checked on its own.
 */
import { gapBins, missSplit, ON_YDS } from "./courseCalls.js"; /* (update 1209) */
import { aggPlanHTML, AGG_PRINT_CSS } from "./aggPlan.js"; // (update 1134: the game plan by hole)
export const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
export const toPar = (v) => (v == null ? "—" : v > 0 ? `+${v}` : v === 0 ? "E" : `−${Math.abs(v)}`);
export const sgn = (v, d = 2) => (v == null || !Number.isFinite(v) ? "—" : `${v > 0.0049 ? "+" : v < -0.0049 ? "−" : ""}${Math.abs(v).toFixed(d)}`);
export const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
const cls = (v) => (v == null ? "" : v > 0.005 ? "pos" : v < -0.005 ? "neg" : "");

/** a page: the brand bar, its kicker, the body */
export const pageHtml = (logo, kicker, body, c = "") => `<section class="page ${c}"><div class="brandbar">${logo ? `<img src="${logo}" alt="">` : ""}<span>Callaway Tour Analytics</span><em>${esc(kicker)}</em></div>${body}</section>`;

/** the cover: the scores to beat, every hole's scoring, the game plan */
export function coverHtml(o) {
  return `<div class="cover">
    <div class="chead"><div class="ck">COURSE STRATEGY REPORT</div><h1>${esc(o.course)}</h1><div class="cev">${o.sub}</div></div>
    <div class="scores">${o.scores.map(([l, v, c]) => `<div class="sc"><span>${l}</span><b style="color:${c}">${toPar(v)}</b></div>`).join("")}</div>
    <div><h3>EVERY HOLE <small>${esc(o.stripNote)}</small></h3><div class="strip">${o.strip.map((x) => `<div class="t" style="background:${x.bg}"><b>${x.h}</b><span>Par ${x.par}</span><em>${x.v == null ? "—" : sgn(x.v)}</em><i>${ord(x.hcp)} hardest</i></div>`).join("")}</div></div>
    <div class="plan">${o.blocks.map(([t, tn, l]) => `<div class="blk ${tn}"><h3>${t}</h3><div class="cards3">${l.map((x) => `<div class="bc"><span>HOLE · PAR ${x.par}</span><b>${x.h}</b><em><strong>${x.big}</strong> ${x.unit}</em><small>${x.note}</small></div>`).join("")}</div></div>`).join("")}</div>
    <p class="muted foot">${o.foot}</p>
  </div>`;
}

/** the course page: Historical SG/Round vs Top 10 (holes, skills) and the optimal approach distribution */
export function courseHtml(o) {
  const col = (title, list) => { const mx = Math.max(0.01, ...list.map((x) => Math.abs(x.v)));
    return `<div class="vcol"><h4>${title}</h4>${list.length ? [...list].sort((a, b) => a.v - b.v).map((x) => `<div class="vr"><span>${esc(x.k)}</span><i><b class="${x.v < 0 ? "neg" : "pos"}" style="width:${((Math.abs(x.v) / mx) * 100).toFixed(1)}%"></b></i><em class="${cls(x.v)}">${sgn(x.v)}</em></div>`).join("") : `<p class="muted small">None</p>`}</div>`; };
  const D = o.dist;
  let dist = "";
  if (D) {
    const top = Math.max(...D.v, ...(D.avg || []), ...(D.mine || []), 1), step = top > 40 ? 20 : top > 20 ? 10 : 5, yMax = Math.ceil(top / step) * step + (top / (Math.ceil(top / step) * step) > 0.9 ? step : 0);
    const ticks = []; for (let t = 0; t <= yMax; t += step) ticks.push(t);
    const best = D.v.indexOf(Math.max(...D.v));
    dist = `<div class="sec2"><h3>OPTIMAL APPROACH DISTRIBUTION <small>${esc(D.sub)}</small></h3>
      <div class="ad"><div class="ad-y">Share of approach shots</div><div class="ad-plot">${ticks.map((t) => `<div class="ad-g" style="bottom:${(t / yMax) * 100}%"><span>${t}%</span></div>`).join("")}
        <div class="ad-bars">${D.R.map((k, i) => `<div class="ad-b${i === best ? " top" : ""}"><i style="height:${((D.v[i] / yMax) * 100).toFixed(1)}%"></i><b style="bottom:calc(${((D.v[i] / yMax) * 100).toFixed(1)}% + 2px)">${D.v[i] > 0 && D.v[i] < 0.5 ? "<1" : Math.round(D.v[i])}%</b>${D.avg ? `<s style="bottom:${((D.avg[i] / yMax) * 100).toFixed(1)}%"></s>` : ""}${D.mine ? `<s class="me" style="bottom:${((D.mine[i] / yMax) * 100).toFixed(1)}%"></s>` : ""}</div>`).join("")}</div></div>
        <div class="ad-x">${D.R.map((k) => { const [a, b] = k.replace(" yds", "").split("-"); return `<span>${b ? `${a}–${b}` : a}</span>`; }).join("")}</div><div class="ad-xl">Distance to the pin (yds)</div></div>
      <div class="ad-key"><span><i class="bar"></i>This course, off Cal’s Aim</span>${D.avg ? `<span><i class="avg"></i>Average course on tour (${D.nAvg} courses)</span>` : ""}${D.mine ? `<span><i class="avg me"></i>${esc(D.last)} here (${D.nMine} approach shots)</span>` : ""}</div>
      <p class="ad-read">Most from ${esc(D.R[best])}: ${Math.round(D.v[best])}% of approach shots.</p></div>`;
  }
  return `<div class="coursep"><h2 class="h">${esc(o.course.toUpperCase())}</h2>
    <div class="sec2"><h3>HISTORICAL SG/ROUND VS TOP 10 <small>${esc(o.vsSub)}</small></h3><div class="vpair">${col("Holes", o.holes)}${col("Skills", o.skills)}</div>
      <p class="muted small">Red: strokes lost a round against the average Top 10 finisher here; green: strokes gained.</p></div>
    ${dist}</div>`;
}

/** the expected shots on a hole: one row per distance, one column per shot (the chance it's played from there), strokes to hole out */
export function expHtml(E) {
  if (!E) return "";
  if (!E.rows?.length) return `<div class="sec exp"><h3>EXPECTED SHOTS ON THIS HOLE</h3><p class="muted small">${esc(E.why || "Not ready for this hole yet.")}</p></div>`;
  const ORD = { 2: "2nd", 3: "3rd", 4: "4th" }, pc = (v) => (v == null || v < 0.0005 ? "" : v < 0.01 ? "<1%" : `${Math.round(v * 100)}%`);
  const colMax = E.cols.map((_, i) => Math.max(...E.rows.filter((y) => y.b !== "Holed").map((y) => y.p[i]), 0.0001));
  const tos = E.rows.filter((y) => y.to != null).map((y) => y.to), lo = Math.min(...tos), hi = Math.max(...tos);
  const toSt = (x) => { if (x.to == null) return ""; const t = hi - lo < 0.01 ? 0 : (x.to - lo) / (hi - lo), hue = Math.round(135 - 133 * t); return `color:hsl(${hue} 75% 32%);background:hsl(${hue} 75% 45% / 0.18)`; };
  return `<div class="sec exp"><h3>EXPECTED SHOTS ON THIS HOLE <small>where ${esc(E.who || "the field")} will play each shot from</small></h3>
    <table class="ex"><thead><tr><th>Distance</th>${E.cols.map((k) => `<th class="c">${ORD[k]} shot</th>`).join("")}<th class="n">To hole out</th></tr></thead><tbody>
    ${E.rows.map((x) => `<tr${x.b === "Holed" ? ' class="hl"' : ""}><td>${x.b === "Holed" ? "Holed already" : x.b === "<3 ft" ? "<3 ft (tap-in)" : esc(x.b)}</td>${x.p.map((v, i) => { const hue = Math.round(130 * Math.min(1, v / (colMax[i] || 1))); return `<td class="c"><div class="pb"><i style="width:${Math.min(100, v * 100).toFixed(1)}%;background:hsl(${hue} 70% 42% / .7)"></i><b>${pc(v)}</b></div></td>`; }).join("")}<td class="n"><span class="to" style="${toSt(x)}">${x.to == null ? "" : x.to.toFixed(2)}</span></td></tr>`).join("")}
    </tbody></table></div>`;
}

/** a pin's page: the maps (cropped, Cal's targets circled), the numbers beside and under them */
export function holeHtml(o) {
  const KEY = { good: "#65a30d", ok: "#d4a106", bad: "#dc2626", layup: "#9333ea" };
  /* (update 1203) the maps on their sides and stacked, each one's key beside its caption */
  const maps = o.maps.length ? o.maps.map((m) => `<figure><div class="fch"><figcaption>${m.cap}</figcaption>${m.key?.length ? `<div class="ck2">${m.key.map(([n, t]) => `<span><i style="border-color:${KEY[t] || KEY.ok}"></i>${esc(n)}</span>`).join("")}</div>` : ""}</div><div class="im"><img src="${m.url}" alt=""></div></figure>`).join("") : `<p class="muted">No hole image for this hole yet.</p>`;
  return `<div class="hh"><h2 class="h">HOLE ${o.h} · ${esc(o.pin.toUpperCase())} <small>${esc(o.sub)}</small>${o.blow ? `<span class="hblow">⚠ Blow-up hole: ${esc(o.blow)}</span>` : ""}</h2></div>
    ${o.maps.length ? `<div class="lg"><span>Birdie</span><i></i><span>Bogey</span><small>The hole score from each spot · dashed outlines: Cal’s targets</small></div>` : ""}
    <div class="maps one n${o.maps.length || 1}">${maps}</div>
    <div class="low">
      <div class="lcol">${o.scoring}${o.tee}${o.ud}${o.facts}</div>
      <div class="rcol">${o.exp}</div>
    </div>`;
}

/** (update 1066) Home's Course Strategy groups (from courseStrategy.js): the cards, each with its chart. Shared by Course Insights. */
const STRAT_T = [["talk", "Talking Points"], ["player", "Player Outlook"], ["skill", "Skill Importance"], ["hole", "Hole Strategy"]];
export function stratChart(c) {
  if (!c) return "";
  if (c.type === "agg") return `<div class="cs-agg">${aggPlanHTML(c.rows)}</div>`; /* (update 1134) the game plan by hole: Attack, Play it straight, Hold back, each hole's scoring mix (was a bar of the index) */
  /* (update 1077) as Home draws it: each part of the game with its two bars stacked (the player, or the rest of the field, above the
     top 10), their numbers stacked beside them, and the difference (them against the top 10) in a pill */
  const vals = c.rows.flatMap((r) => [r.a, r.b]).filter((v) => v != null), mx = Math.max(0.01, ...vals.map(Math.abs));
  const bar = (v, k) => `<span class="cs-sbar">${v == null ? "" : `<i class="${k}" style="${v < 0 ? "right:50%" : "left:50%"};width:${((Math.abs(v) / mx) * 50).toFixed(1)}%"></i>`}</span>`;
  const num = (v) => (v == null ? "<em>—</em>" : `<em class="${v >= 0.005 ? "pos" : v <= -0.005 ? "neg" : ""}">${sgn(v)}</em>`);
  const pill = (d) => { if (d == null) return `<span class="cs-dp">—</span>`; const al = Math.min(1, 0.28 + (Math.abs(d) / 0.6) * 0.72), neg = d < -0.005;
    return `<span class="cs-dp ${neg ? "neg" : "pos"}" style="background:${neg ? `rgba(201,162,92,${al.toFixed(2)})` : `rgba(64,92,150,${al.toFixed(2)})`};color:${neg && al > 0.6 ? "#1b1b1b" : "#f4f4f6"}">${sgn(d)}</span>`; };
  const who = String(c.lb || "").replace(/, .*$/, "");
  return `<div class="cs-stk"><div class="cs-sh"><span></span><span></span><span></span><span class="d">Diff.</span></div>${c.rows.map((r) => `<div class="cs-sr"><span class="cs-k">${esc(r.k)}</span><span class="cs-sbs">${bar(r.b, "b")}${bar(r.a, "a")}</span><span class="cs-svs">${num(r.b)}${num(r.a)}</span>${pill(r.a != null && r.b != null ? r.b - r.a : null)}</div>`).join("")}<p class="cs-snote">Diff.: ${esc(who)} against the ${esc(c.la || "top 10").replace(/^Top/, "top")}, ${esc(c.unit || "strokes gained per round")} (minus: behind, plus: ahead)</p><div class="cs-lg"><span><i class="b"></i>${esc(c.lb)}</span><span><i class="a"></i>${esc(c.la)}</span></div></div>`;
}
export function stratHtml(G, { only = null, note = "" } = {}) {
  const card = (x) => `<div class="cs-card${x.tone ? ` ${x.tone}` : ""}${x.chart?.type === "agg" ? " wide" : ""}"><div class="cs-kick">${esc(x.kick)}</div><h4>${esc(x.title)}</h4>${x.lines.map((l) => `<p>${esc(l)}</p>`).join("")}${stratChart(x.chart)}</div>`;
  return STRAT_T.filter(([id]) => !only || only.includes(id)).map(([id, t]) => (G[id]?.length ? `<div class="cs-grp cs-${id}"><h3 class="cs-gh">${t}</h3><div class="cs-cards">${G[id].map(card).join("")}</div></div>` : id === "player" && note ? `<div class="cs-grp cs-${id}"><h3 class="cs-gh">${t}</h3><p class="cs-none">${esc(note)}</p></div>` : "")).join("");
}
/** (update 1066) the report's Course Strategy page(s) */
export const stratPageHtml = (course, G, ids, sub) => `<div class="stratp"><h2 class="h">${esc(course.toUpperCase())} · COURSE STRATEGY <small>${esc(sub || "")}</small></h2>${stratHtml(G, { only: ids })}</div>`;
const CS_CSS = `.stratp{display:flex;flex-direction:column;gap:10px;flex:1;min-height:0}.stratp h2.h{margin:0}
.cs-grp{display:flex;flex-direction:column;gap:6px}.cs-gh{font-size:11.5px;letter-spacing:.08em;text-transform:uppercase;color:#a07c3b;margin:0}
.cs-cards{display:grid;grid-template-columns:1fr 1fr;gap:8px}.cs-card{border:1px solid #e3e6ea;border-radius:8px;padding:7px 9px;break-inside:avoid}.cs-card.good{border-left:3px solid #2fbf71}.cs-card.bad{border-left:3px solid #e8685a}
.cs-kick{font-size:8px;letter-spacing:.1em;text-transform:uppercase;color:#6b7480;font-weight:700}.cs-card h4{font-size:11.5px;margin:1px 0 3px;text-transform:none;letter-spacing:0;color:#1b1f24}.cs-card p{font-size:9.5px;margin:0 0 2px;line-height:1.3;color:#3a424c}
.cs-hole .cs-cards{grid-template-columns:1fr 1fr 1fr}
.cs-pair{margin-top:5px}.cs-lg{display:flex;gap:10px;font-size:8.5px;color:#4a535e;align-items:center;margin-bottom:2px}.cs-lg i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:4px;vertical-align:-1px}.cs-lg i.a{background:#d4b483}.cs-lg i.b{background:#5b8def}.cs-lg small{margin-left:auto;font-size:8px}
.cs-row{display:grid;grid-template-columns:minmax(70px,34%) 1fr;gap:6px;align-items:center;font-size:9px;padding:1px 0;border-bottom:1px solid #f0f1f3}.cs-v{display:grid;grid-template-columns:1fr 34px 1fr 34px;gap:3px;align-items:center}
.cs-bar{position:relative;height:7px;background:#f3f4f6;border-radius:3px}.cs-bar::after{content:"";position:absolute;left:50%;top:-1px;bottom:-1px;width:1px;background:#9aa1a9}.cs-bar i{position:absolute;top:0;bottom:0;border-radius:3px}.cs-bar i.a{background:#d4b483}.cs-bar i.b{background:#5b8def}.cs-v em{font-style:normal;text-align:right;font-weight:700;font-size:8.5px}
.cs-stk{margin-top:5px}.cs-sh,.cs-sr{display:grid;grid-template-columns:minmax(64px,30%) 1fr 40px 42px;gap:6px;align-items:center}.cs-sh .d{font-size:7.5px;letter-spacing:.08em;text-transform:uppercase;color:#6b7480;font-weight:700;text-align:center}.cs-sr{font-size:9px;padding:2px 0;border-bottom:1px solid #f0f1f3}.cs-sbs,.cs-svs{display:grid;gap:2px}.cs-sbar{position:relative;height:6px}.cs-sbar::after{content:"";position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:#9aa1a9}.cs-sbar i{position:absolute;top:0;bottom:0;border-radius:2px}.cs-sbar i[style^="left"]{border-radius:0 2px 2px 0}.cs-sbar i[style^="right"]{border-radius:2px 0 0 2px}.cs-sbar i.a{background:#e0b85a}.cs-sbar i.b{background:#5b8def}.cs-svs em{font-style:normal;text-align:right;font-weight:700;font-size:8.5px;line-height:1.1}.cs-svs em.pos{color:#1e8a4c}.cs-svs em.neg{color:#c8372d}.cs-dp{display:inline-block;text-align:center;border-radius:4px;padding:1px 3px;font-weight:700;font-size:8.5px;color:#1b1f24!important}.cs-dp.pos{background:rgba(91,141,239,.25)!important}.cs-dp.neg{background:rgba(224,184,90,.5)!important}.cs-snote{font-size:8px!important;color:#6b7480!important;margin:3px 0 1px!important}.cs-stk .cs-lg i.a{background:#e0b85a}
.cs-agg{margin-top:6px}.cs-card.wide{grid-column:1/-1}.cs-card.warn{border-left:3px solid #ff453a;background:#fff4f3}
.cs-agg-t{width:100%;border-collapse:collapse;margin:3px 0 2px}.cs-agg-t th{font-size:7.5px;letter-spacing:.06em;text-transform:uppercase;color:#6b7480;text-align:left;padding:2px 5px;border-bottom:1.5px solid #1b1e22}.cs-agg-t td{font-size:9px;padding:1.5px 5px;border-bottom:1px solid #eef0f2}.cs-agg-t .num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}.cs-agg-t .bcol{width:42%}.cs-agg-t .dcol{width:50%;text-align:center}.cs-db{position:relative;display:block;height:11px}.cs-db i{position:absolute;top:1px;bottom:1px}.cs-db i.up{background:#2fbf71;border-radius:0 2px 2px 0}.cs-db i.dn{background:#e8685a;border-radius:2px 0 0 2px}.cs-db .z{position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:#9aa3ad}.cs-db b{position:absolute;top:50%;transform:translateY(-50%);font-size:8.5px;white-space:nowrap}.cs-agg-t .h{white-space:nowrap;font-weight:600}
.cs-agg-t .cs-bar{display:block;height:9px}.cs-agg-t .cs-bar i.up{background:#2fbf71}.cs-agg-t .cs-bar i.dn{background:#e8685a}.cs-agg-t .v{font-weight:800}.cs-agg-t .v.up{color:#1e8a4c}.cs-agg-t .v.dn{color:#c8372d}.cs-agg-t .p{color:#4a535e}.cs-agg-t small{color:#c8372d;font-weight:700;font-size:8px}
.cs-agg-t tr.blow td{background:#ffe9e7}.cs-agg-t tr.blow td:first-child{box-shadow:inset 3px 0 0 #ff453a}.cs-agg-t .warn,.cs-warn{color:#d93025;font-weight:800}.cs-warn{font-size:9px!important;margin:3px 0 0!important}
.hblow{display:inline-block;margin-left:8px;padding:1px 7px;border-radius:5px;background:#ffe9e7;color:#c8372d;font-size:10px;font-weight:800;letter-spacing:0;vertical-align:2px}
.cs-none{font-size:10px;color:#6b7480;margin:0}
${AGG_PRINT_CSS}`;
export const CSS = `@page{size:letter portrait;margin:0}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
@media print{.page{height:10.99in;overflow:hidden;padding:0.35in!important}}
body{font:12px/1.4 -apple-system,"Segoe UI",Inter,Roboto,sans-serif;color:#1b1f24;margin:0;background:#fff}
.page{page-break-after:always;break-after:page;padding:4px 2px;position:relative;overflow:hidden;display:flex;flex-direction:column}.page:last-child{page-break-after:auto;break-after:auto}
@media screen{body{background:#eef1f5}.page{background:#fff;width:8.5in;height:11in;margin:16px auto;padding:0.35in;box-shadow:0 2px 10px rgba(0,0,0,.12)}}
.brandbar{display:flex;align-items:center;gap:10px;background:#111418;color:#fff;border-radius:6px;padding:5px 12px;margin:0 0 10px;flex:0 0 auto}.brandbar img{height:22px;width:auto}.brandbar span{font-size:10.5px;font-weight:700;letter-spacing:.18em;text-transform:uppercase}.brandbar em{margin-left:auto;font-style:normal;font-size:9px;letter-spacing:.08em;text-transform:uppercase;color:#b9c0c8}
h1{font-size:30px;margin:2px 0 4px;letter-spacing:-.01em}h2.h{font-size:18px;margin:0 0 8px;letter-spacing:.04em}h2 small,h3 small{font-weight:400;color:#6b7480;font-size:10.5px;letter-spacing:0;margin-left:6px;text-transform:none}
h3{font-size:11px;margin:0 0 5px;letter-spacing:.06em;color:#4a535e}h4{font-size:10px;margin:0 0 4px;letter-spacing:.08em;text-transform:uppercase;color:#6b7480}
.muted{color:#6b7480}small{font-size:9.5px;color:#6b7480}.small{font-size:10px}.pos{color:#1e8a4c}.neg{color:#c8372d}
/* the cover */
.cover{display:flex;flex-direction:column;flex:1;gap:20px;min-height:0}.cover .foot{margin-top:auto}.cover h3{font-size:12.5px;margin:0 0 7px}
.cover .ck{font-size:10.5px;letter-spacing:.24em;color:#a07c3b;font-weight:800}.cover h1{font-size:30px;text-transform:uppercase;letter-spacing:.02em;margin:2px 0 3px}.cev{font-size:12.5px;color:#4a535e}
.scores{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.sc{border:1px solid #e3e6ea;border-radius:10px;padding:10px 12px;text-align:center}.cover .sc{padding:14px 12px}.cover .sc b{font-size:40px}.sc span{display:block;font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:#6b7480;font-weight:700}.sc b{font-size:32px;line-height:1.1}.sc small{display:block;font-size:9.5px}
.strip{display:grid;grid-template-columns:repeat(6,1fr);gap:7px}.strip .t{border-radius:9px;padding:9px 11px;display:flex;flex-direction:column;line-height:1.2}.strip b{font-size:24px}.strip span,.strip i{font-size:10px;color:#4a535e;font-style:normal}.strip em{font-style:normal;font-weight:700;font-size:17px;margin:2px 0}
.plan{display:grid;grid-template-columns:1fr 1fr;gap:16px 18px}.cards3{display:grid;grid-template-columns:repeat(3,1fr);gap:7px}.bc{border:1px solid #e3e6ea;border-radius:8px;padding:9px 9px;display:flex;flex-direction:column;line-height:1.15}.blk.pos .bc{background:#eef6ff;border-color:#cfe3fb}.blk.neg .bc{background:#fff1ef;border-color:#f6d3cd}.bc span{font-size:7.5px;letter-spacing:.06em;color:#6b7480}.bc b{font-size:28px;font-weight:800}.bc em{font-style:normal;font-size:10.5px}.bc em strong{font-size:14px}.bc small{font-size:9px;line-height:1.25}
.foot{font-size:9px;margin:0}
/* the course page */
.coursep{display:flex;flex-direction:column;gap:16px;flex:1;min-height:0}.sec2{border:1px solid #e3e6ea;border-radius:10px;padding:10px 12px}
.vpair{display:grid;grid-template-columns:1fr 1fr;gap:22px}.vcol .vr>span{white-space:nowrap}.vcol .vr{display:grid;grid-template-columns:var(--lw,64px) 1fr 44px;gap:8px;align-items:center;font-size:11px;padding:2.5px 0;border-bottom:1px solid #f0f1f3}
.vr i{height:9px;background:#f1f3f5;border-radius:5px;overflow:hidden;display:block}.vr i b{display:block;height:100%;border-radius:5px}.vr b.neg{background:#e8685a}.vr b.pos{background:#2fbf71}.vr em{font-style:normal;text-align:right;font-weight:700}
.ad{display:grid;grid-template-columns:22px 1fr;grid-template-rows:2.6in auto auto;column-gap:6px;margin-top:6px}.ad-y{grid-row:1;writing-mode:vertical-rl;transform:rotate(180deg);font-size:9px;color:#6b7480;text-align:center}
.ad-plot{position:relative;grid-row:1;grid-column:2;margin-left:28px}.ad-g{position:absolute;left:0;right:0;border-top:1px dashed #e3e6ea}.ad-g span{position:absolute;left:-30px;top:-7px;font-size:8.5px;color:#6b7480;width:26px;text-align:right}
.ad-bars{position:absolute;inset:0;display:grid;grid-template-columns:repeat(9,1fr);gap:10px}.ad-b{position:relative}.ad-b i{position:absolute;left:0;right:0;bottom:0;background:#d4b483;border-radius:4px 4px 0 0}.ad-b.top i{background:#a07c3b}.ad-b b{position:absolute;left:0;right:0;text-align:center;font-size:9.5px}.ad-b s{position:absolute;left:-4px;right:-4px;height:0;border-top:2px dashed #4a535e}.ad-b s.me{border-top-color:#1f6feb}
.ad-x{grid-column:2;margin-left:28px;display:grid;grid-template-columns:repeat(9,1fr);gap:10px;font-size:9px;text-align:center;color:#4a535e;padding-top:3px}.ad-xl{grid-column:2;text-align:center;font-size:9px;color:#6b7480;margin-left:28px}
.ad-key{display:flex;flex-wrap:wrap;align-items:center;gap:4px 18px;font-size:9.5px;line-height:12px;color:#4a535e;margin-top:6px}.ad-key span{display:inline-flex;align-items:center}.ad-key i{display:inline-block;width:18px;height:0;margin-right:6px;flex:0 0 auto}.ad-key i.bar{border-top:3px solid #d4b483}.ad-key i.avg{border-top:2px dashed #4a535e}.ad-key i.avg.me{border-top-color:#1f6feb}.ad-read{font-size:10.5px;margin:4px 0 0}
/* a pin's page */
.hh h2{margin:0 0 6px}.maps{display:grid;gap:10px;flex:0 0 auto;margin-bottom:8px}.maps.two{grid-template-columns:1fr 1fr}
.maps figure{margin:0;display:flex;flex-direction:column;min-width:0}.maps figcaption{font-size:9.5px;font-weight:800;letter-spacing:.08em;color:#4a535e;margin:0 0 3px}
.maps .im{display:flex;justify-content:center;align-items:flex-start}.maps img{display:block;max-width:100%;width:auto;height:auto;border-radius:6px}
.maps.two img{max-height:4.4in}.maps.one.n1 img{max-height:4.4in}.maps.one.n2 img{max-height:2.55in}.maps.one.n2{gap:8px}
.fch{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin:0 0 3px}.fch figcaption{margin:0!important}.fch .ck2{margin:0;justify-content:flex-end}
.ck2{display:flex;flex-wrap:wrap;gap:2px 10px;font-size:8.5px;color:#4a535e;margin-top:3px;justify-content:center}.ck2 i{display:inline-block;width:11px;height:11px;border-radius:50%;border:2px dashed;margin-right:4px;vertical-align:-2px}
.lg{display:flex;align-items:center;gap:6px;font-size:9px;margin:0 0 6px}.lg i{width:110px;height:7px;border-radius:4px;background:linear-gradient(90deg,#2166ac,#92c5de,#f7f7f7,#f4a582,#b2182b);display:inline-block}.lg small{margin-left:8px}
.low{display:grid;grid-template-columns:2.85in 1fr;gap:14px;flex:1;min-height:0;margin-top:12px}.lcol{display:flex;flex-direction:column;gap:9px;min-height:0}.lcol .sec h3,.rcol .sec h3{margin:0 0 4px}.rcol{display:flex;flex-direction:column;gap:10px;min-height:0}
.mix{display:grid;grid-template-columns:50px 1fr 36px;gap:6px;align-items:center;margin:2px 0}.mix span{font-weight:700;font-size:10.5px;line-height:1.05}.mix span small{display:block;font-weight:400;font-size:8px}.mix i{display:flex;height:14px;border-radius:4px;overflow:hidden;background:#f1f3f5}.mix i b{display:flex;align-items:center;justify-content:center;font-size:8px;color:#111}.mix em{font-style:normal;font-weight:800;text-align:right;font-size:11px}
.tee{display:grid;grid-template-columns:repeat(3,1fr);gap:5px}.tee div{border:1px solid #e3e6ea;border-radius:6px;padding:3px 5px;text-align:center}.tee span{display:block;font-size:8.5px;color:#6b7480}.tee b{font-size:13px}.tee .worse{background:#fff1ef;border-color:#e8685a}.tee .worse b{color:#c8372d}
.ud{display:grid;grid-template-columns:repeat(3,1fr);gap:4px}.u{border:1px solid #e3e6ea;border-radius:6px;padding:3px 3px;text-align:center;line-height:1.1}.u span{display:block;font-size:7.5px;text-transform:uppercase;letter-spacing:.03em;color:#6b7480}.u b{font-size:13px}.u small{display:block;font-size:7.5px}.u.good b{color:#1e8a4c}.u.mid b{color:#c27c00}.u.bad b{color:#c8372d}.u.gr{display:flex;align-items:center;justify-content:center;border:0}.u em{display:block;font-style:normal;font-size:7.5px;line-height:1.2;color:#4a535e;white-space:nowrap}.u em small{display:inline;font-size:7px}.u em.few,.u.few b{font-style:italic;opacity:.8}.u.gr i{width:30px;height:20px;border-radius:50%;background:radial-gradient(circle at 45% 40%,#7fcf6a,#3e8e3a);display:block}
ul.facts{margin:0;padding-left:14px}ul.facts li{font-size:10px;margin:1px 0}
table.ex{width:100%;border-collapse:collapse}table.ex th{font-size:8.5px;text-transform:uppercase;letter-spacing:.05em;color:#6b7480;text-align:left;padding:3px 4px;border-bottom:1.5px solid #1b1e22;font-weight:700}table.ex td{font-size:10px;padding:1px 4px;border-bottom:1px solid #eef0f2;white-space:nowrap}table.ex .c{text-align:center}table.ex .n{text-align:right}table.ex tr.hl td{font-style:italic;color:#4a535e}
.pb{position:relative;height:13px;background:#f4f5f7;border-radius:3px;overflow:hidden}.pb i{position:absolute;left:0;top:0;bottom:0}.pb b{position:relative;font-size:9px;line-height:13px;display:block;text-align:center}.to{display:inline-block;min-width:38px;text-align:right;padding:0 5px;border-radius:4px;font-weight:700}
/* course history (a player) */
.hist{display:flex;flex-direction:column;flex:1;gap:14px;min-height:0}.hist h2.h{margin:0}.hist h3{font-size:11.5px;margin:0 0 6px}.hist h3 small{font-weight:500}
.scores.s6{grid-template-columns:repeat(3,1fr);gap:10px}.scores.s6 .sc{padding:8px 12px}.scores.s6 .sc b{font-size:26px}.scores.s6 .sc small{font-size:9px;color:#6b7480;line-height:1.25}
.hrow{display:grid;grid-template-columns:1fr;gap:14px}.hrow.r2{grid-template-columns:1fr 1fr}
.hist table{width:100%;border-collapse:collapse;margin:0}.hist th{font-size:9px;text-transform:uppercase;letter-spacing:.06em;color:#6b7480;text-align:left;padding:4px 6px;border-bottom:1.5px solid #1b1e22}.hist td{font-size:11.5px;padding:5px 6px;border-bottom:1px solid #e6e8eb}.hist .n{text-align:right}
.hcat{display:flex;flex-direction:column;gap:2px}.hk,.hc{display:grid;grid-template-columns:120px 1fr 92px 58px;gap:10px;align-items:center}.hk{font-size:9px;color:#6b7480;text-transform:uppercase;letter-spacing:.06em;padding-bottom:4px;border-bottom:1.5px solid #1b1e22}.hk .hlg{display:inline-flex;align-items:center;gap:4px;margin-right:10px}.hk .hlg i{width:10px;height:10px;border-radius:2px;display:inline-block}
.hc{padding:6px 0;border-bottom:1px solid #e6e8eb}.hc .l{font-size:12px;font-weight:600}.hc.tot .l{font-weight:800}.hc .v{display:flex;flex-direction:column;align-items:flex-end;font-size:12px;line-height:1.25}.hc .v em{font-style:normal;font-size:10.5px}.hc .n{text-align:right}.hc .n b{font-size:13px}
.bars{display:flex;flex-direction:column;gap:3px}.hb{position:relative;height:9px;background:#f1f2f4;border-radius:3px}.hb::after{content:"";position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:#9aa1a9}.hb i{position:absolute;top:0;bottom:0;border-radius:3px}.hb i[style^="left"]{border-radius:0 3px 3px 0}.hb i[style^="right"]{border-radius:3px 0 0 3px}
i.here{background:#a07c3b}i.else{background:#b9bec5}
.bar{position:sticky;top:0;background:#1b1f24;color:#fff;padding:8px 14px;display:flex;gap:10px;align-items:center;font-size:12px;z-index:2}.bar button{font:inherit;padding:5px 12px;border-radius:6px;border:0;background:#fff;color:#1b1f24;font-weight:600;cursor:pointer}@media print{.bar{display:none}}
${CS_CSS}`;

/** the whole document */
export const shell = (title, pages) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS}${CSS2}</style></head><body>
<div class="bar"><span>${esc(title)} · ${pages.length} pages</span><button id="pdfBtn" type="button">Save PDF</button><button id="closeBtn" type="button">Close</button></div>
${pages.join("\n")}</body></html>`;

/* ---------------- (update 1200) the report redesigned like Course Insights ---------------- */
const MIXC = { e: "#1f8a4c", b: "#4cd473", p: "#cfd4da", g: "#f0956a", d: "#e5483b" };
const GCOL = { att: "#1e8a4c", mid: "#8a6a2f", hold: "#c8372d" };
const pct = (v) => `${Math.round(v * 100)}%`;
/** a scoring-mix bar: eagle+, birdie, par, bogey, double+ (shares 0-1) */
export const mixBar = (e, b, g, d2 = 0) => { const par = Math.max(0, 1 - b - g), /* (update 1289: b is birdie+) */ w = (v) => `${(Math.max(0, v) * 100).toFixed(1)}%`;
  return `<span class="mb"><i style="width:${w(e)};background:${MIXC.e}"></i><i style="width:${w(b - e)};background:${MIXC.b}"></i><i style="width:${w(par)};background:${MIXC.p}"></i><i style="width:${w(g - d2)};background:${MIXC.g}"></i><i style="width:${w(d2)};background:${MIXC.d}"></i></span>`; };
const mixKey = `<div class="mkey">${[["e", "Eagle+"], ["b", "Birdie"], ["p", "Par"], ["g", "Bogey"], ["d", "Double+"]].map(([k, l]) => `<span><i style="background:${MIXC[k]}"></i>${l}</span>`).join("")}</div>`;
const vsCol = (title, list) => { const mx = Math.max(0.01, ...list.map((x) => Math.abs(x.v)));
  const lw = Math.max(5, ...list.map((x) => String(x.k).length)); /* (update 1483) one label column for every row, as wide as the longest label: every bar starts after it */
  return `<div class="vcol" style="--lw:${lw + 1}ch"><h4>${title}</h4>${list.length ? [...list].sort((a, b) => a.v - b.v).map((x) => `<div class="vr"><span>${esc(x.k)}</span><i><b class="${x.v < 0 ? "neg" : "pos"}" style="width:${((Math.abs(x.v) / mx) * 100).toFixed(1)}%"></b></i><em class="${cls(x.v)}">${sgn(x.v)}</em></div>`).join("") : `<p class="muted small">None</p>`}</div>`; };

/** the cover: scores to beat, where the scoring is (par 3s, 4s, 5s), against the Top 10 here */
export function cover2(o) {
  const P = o.par, rd = (v) => { const x = v / 4; return Math.abs(x) < 0.05 ? "E" : `${x > 0 ? "+" : "−"}${Math.abs(x).toFixed(1)}`; };
  return `<div class="cover cv2">
    <div class="chead"><div class="ck">COURSE STRATEGY REPORT</div><h1>${esc(o.course)}</h1><div class="cev">${o.sub}</div></div>
    <div class="blk2"><div class="k2">SCORES TO BEAT</div><div class="scores"${o.scores.length < 4 ? ` style="grid-template-columns:repeat(${o.scores.length},calc((100% - 30px) / 4));justify-content:center"` : ""}>${o.scores.map(([l, v, c]) => `<div class="sc"><span>${l}</span><b style="color:${c}">${toPar(v)}</b><small>${rd(v)} a round</small></div>`).join("")}</div>
      <p class="n2">To par for the week · the average of ${o.nEv} ${o.nEv === 1 ? "event" : "events"} here</p></div>
    ${P ? `<div class="blk2"><div class="k2">WHERE THE SCORING IS</div><h2 class="t2">${esc(P.title)}</h2>
      <div class="par3" style="grid-template-columns:repeat(${P.rows.length},1fr)">${P.rows.map((r) => `<div class="pt"><span>Par ${r.pp}s · ${r.n}</span><b class="${cls(-r.toPar)}">${sgn(r.toPar)}</b>${mixBar(r.e, r.b, r.g, r.d2)}<small>${pct(r.b)} birdie+ · ${pct(r.g)} bogey+</small></div>`).join("")}</div>
      ${mixKey}<p class="n2">The field’s strokes to par a round across each type of hole · the course: ${sgn(P.total)} a round</p></div>` : ""}
    ${o.vs ? `<div class="blk2 grow"><div class="k2">AGAINST THE TOP 10 HERE <small>${esc(o.vs.sub)}</small></div><div class="vpair">${vsCol("Holes", o.vs.holes)}${vsCol("Skills", o.vs.skills)}</div>
      <p class="n2">Strokes a round against the Top 10 here · red: losing, green: gaining</p></div>` : ""}
  </div>`;
}

/** hole by hole: each hole's group, scoring, call and chips */
export function holes2(o) {
  const C = o.C, groups = [["att", "Attack", "birdie+ beats bogey+ by 10+"], ["mid", "Play it straight", "within 10 either way"], ["hold", "Hold back", "bogey+ beats birdie+ by 10+"]];
  const av = (s) => (s?.n ? s.sum / s.n : null);
  const rows = groups.map(([g, name, what]) => { const xs = C.holes.filter((x) => x.grp === g).sort((a, b) => b.f - a.f); if (!xs.length) return "";
    return `<div class="gh" style="color:${GCOL[g]}">${name} <span>${xs.length} ${xs.length === 1 ? "hole" : "holes"} · ${what}</span></div>${xs.map((x) => {
      const chips = (x.chips || []).map(([l, v, c]) => `<span class="chip">${esc(l)} <b class="${c}">${esc(v)}</b></span>`); /* (update 1200: the fairway, the green, going for it) */
      const me = o.who ? av(x.me) : null;
      return `<div class="hr${x.blow ? " blow" : ""}" style="border-left-color:${GCOL[g]}"><div class="hn"><b>${x.h}</b><small>Par ${x.par}${x.yds ? ` · ${x.yds}` : ""}</small></div>
        <div class="hm">${mixBar(x.e, x.b, x.g, x.d2)}<small>Field ${sgn(x.avg)}${o.who ? ` · ${esc(o.who)} ${me == null ? "—" : sgn(me)}` : ""}</small></div>
        <div class="hc2"><b>${esc(x.call.t)}</b>${x.call.vt ? `<span> · ${esc(x.call.vt)}</span>` : ""}<div class="chips">${chips.join("")}</div></div>
        <strong style="color:${GCOL[g]}">${x.f >= 0 ? "+" : "−"}${Math.round(Math.abs(x.f) * 100)}%</strong></div>`; }).join("")}`; }).join("");
  return `<div class="holes2"><h2 class="h">HOLE BY HOLE <small>${esc(o.course)}</small></h2><h2 class="t2">${esc(C.title)}</h2>
    <div class="hkey">${mixKey}<span class="n2">Number: birdie+ % minus bogey+ %, the field’s · to par a play: the field${o.who ? ` and ${esc(o.who)}` : ""}</span></div>${rows}</div>`;
}

/** the approach chart: optimal (bars) against as played (a line on each), shares by range */
export function stratChartSvg(e, a) {
  const R = ["30–50", "50–100", "100–120", "120–140", "140–160", "160–180", "180–200", "200–220", ">220"];
  const W = 640, Hh = 210, bw = W / R.length, mx = Math.max(0.1, ...e, ...(a || [])) * 1.15, y = (v) => Hh - 24 - (v / mx) * (Hh - 40);
  const step = mx > 0.4 ? 0.2 : mx > 0.2 ? 0.1 : 0.05, ticks = []; for (let t = 0; t <= mx; t += step) ticks.push(t);
  return `<svg viewBox="0 0 ${W} ${Hh}" class="sch">${ticks.map((t) => `<line x1="0" x2="${W}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" stroke="#e3e6ea" stroke-dasharray="3 3"/><text x="0" y="${(y(t) - 3).toFixed(1)}" font-size="10" fill="#6b7480">${Math.round(t * 100)}%</text>`).join("")}
    ${R.map((l, i) => { const x = i * bw + 12, w = bw - 24; return `<rect x="${x.toFixed(1)}" y="${y(e[i]).toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(1, y(0) - y(e[i])).toFixed(1)}" rx="3" fill="#d4b483"/>${a ? `<line x1="${(x - 4).toFixed(1)}" x2="${(x + w + 4).toFixed(1)}" y1="${y(a[i]).toFixed(1)}" y2="${y(a[i]).toFixed(1)}" stroke="#1f6feb" stroke-width="3" stroke-linecap="round"/>` : ""}<text x="${(x + w / 2).toFixed(1)}" y="${Hh - 6}" font-size="10.5" fill="#4a535e" text-anchor="middle">${l}</text>`; }).join("")}</svg>`;
}
/** (update 1209) shots by yds off target: bars (the player, or the field), a line for the field */
function gapChartSvg(G, F) {
  const a = gapBins(G), f = F ? gapBins(F) : null, lab = ["50+", "30–50", "10–30", `±${ON_YDS}`, "10–30", "30–50", "50+"];
  const W = 640, Hh = 200, bw = W / a.length, mx = Math.max(0.1, ...a, ...(f || [])) * 1.15, y = (v) => Hh - 24 - (v / mx) * (Hh - 40);
  const step = mx > 0.4 ? 0.2 : mx > 0.2 ? 0.1 : 0.05, ticks = []; for (let t = 0; t <= mx; t += step) ticks.push(t);
  return `<svg viewBox="0 0 ${W} ${Hh + 16}" class="sch">${ticks.map((t) => `<line x1="0" x2="${W}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" stroke="#e3e6ea" stroke-dasharray="3 3"/><text x="0" y="${(y(t) - 3).toFixed(1)}" font-size="10" fill="#6b7480">${Math.round(t * 100)}%</text>`).join("")}
    ${a.map((v, i) => { const x = i * bw + 14, w = bw - 28; return `<rect x="${x.toFixed(1)}" y="${y(v).toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(1, y(0) - y(v)).toFixed(1)}" rx="3" fill="${i === 3 ? "#15803d" : "#b9c0c9"}"/>${f ? `<line x1="${(x - 4).toFixed(1)}" x2="${(x + w + 4).toFixed(1)}" y1="${y(f[i]).toFixed(1)}" y2="${y(f[i]).toFixed(1)}" stroke="#e8a317" stroke-width="3" stroke-linecap="round"/>` : ""}<text x="${(x + w / 2).toFixed(1)}" y="${Hh - 6}" font-size="10.5" fill="#4a535e" text-anchor="middle">${lab[i]}</text>`; }).join("")}
    <text x="${(bw * 1.5).toFixed(1)}" y="${Hh + 12}" font-size="10" fill="#6b7480" text-anchor="middle">← shorter in</text><text x="${(bw * 5.5).toFixed(1)}" y="${Hh + 12}" font-size="10" fill="#6b7480" text-anchor="middle">longer in →</text></svg>`;
}
/** (update 1209) on target, shorter in, longer in */
const splitHtml = (G) => `<div class="gaps">${missSplit(G).map((r) => `<div class="gap"><span>${r.k === "on" ? `On target <small>within ${ON_YDS} yds</small>` : `${r.k === "short" ? "Shorter in" : "Longer in"} <small>${ON_YDS}+ yds${r.med != null ? ` · typically ${Math.round(Math.abs(r.med))} yds` : ""}</small>`}</span><b${r.k === "on" ? ' style="color:#15803d"' : ""}>${pct(r.share)} <small>· ${r.n} ${r.n === 1 ? "shot" : "shots"}</small></b></div>`).join("")}</div>`;
/** (update 1209) the holes whose planned shots missed most: each shot a dot, yds off its pin's target */
const hgHtml = (list, who) => { if (!list?.length) return ""; const R = 60, at = (g) => (((Math.max(-R, Math.min(R, g)) + R) / (2 * R)) * 100).toFixed(1);
  return `<div class="hg"><div class="k2">HOLES THAT MISSED MOST <small>${esc(who)} planned shots: each dot one shot, yds off the target for the pin played (shorter in to the left, out to ${R} yds; shaded: within ${ON_YDS})</small></div>
  ${list.map((x) => { const op = Math.max(0.18, Math.min(0.9, 6 / x.m)).toFixed(2);
    return `<div class="hgr"><b>${x.h}<small>${x.par ? `Par ${x.par}` : ""}</small></b><span><b>${x.on} of ${x.m} on target</b><i class="strip"><i class="z" style="left:${at(-ON_YDS)}%;right:${(100 - at(ON_YDS)).toFixed(1)}%"></i><i class="c"></i>${x.g.map((s) => `<i class="d${Math.abs(s.g) <= ON_YDS ? " on" : ""}" style="left:${at(s.g)}%;opacity:${op}"></i>`).join("")}</i><small>${x.sh} shorter, ${x.lg} longer${x.medMiss != null ? ` · typical miss ${Math.round(Math.abs(x.medMiss))} yds ${x.medMiss < 0 ? "short" : "long"}` : ""} · ${x.n} ${x.n === 1 ? "round" : "rounds"}</small></span><strong>${pct(x.share)}<small>on target</small></strong></div>`; }).join("")}</div>`; };
/** the approach strategy page: the strategy score (a player's ring, rank and misses), the chart, the best scores here */
export function strat2(o) {
  const S = o.S, X = o.mineX, colR = (r, N) => { const p = N > 1 ? 1 - (r - 1) / (N - 1) : 1; return p >= 0.75 ? "#1e8a4c" : p >= 0.5 ? "#7a9a1f" : p >= 0.25 ? "#c27c00" : "#c8372d"; };
  const key = (le, la) => `<div class="skey"><span><i class="op"></i>${esc(le)}</span>${la ? `<span><i class="ap"></i>${esc(la)}</span>` : ""}<span class="n2">Share of approach shots from each distance (yds)</span></div>`;
  const key2 = (le, la) => `<div class="skey"><span><i class="op" style="background:#15803d"></i>${esc(le)}</span>${la ? `<span><i class="ap" style="border-top-color:#e8a317"></i>${esc(la)}</span>` : ""}<span class="n2">Share of planned shots by yds off the target for the pin played</span></div>`;
  let top = "";
  if (!S) top = `<p class="n2">${esc(o.why)}</p>${o.e ? stratChartSvg(o.e, null) + key("Optimal (Cal’s Aim, every pin)", null) : ""}`;
  else if (X) { const N = S.list.length, c = colR(X.rank, N), C2 = 2 * Math.PI * 40;
    top = `<div class="sscore"><div class="ring"><svg viewBox="0 0 96 96"><circle cx="48" cy="48" r="40" fill="none" stroke="#eceef1" stroke-width="9"/><circle cx="48" cy="48" r="40" fill="none" stroke="${c}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${((C2 * X.score) / 100).toFixed(1)} ${C2.toFixed(1)}" transform="rotate(-90 48 48)"/></svg><b style="color:${c}">${X.score}</b><small>of 100</small></div>
      <div class="srk"><b>#${X.rank} of ${N} players</b><span>Share of ${esc(o.last)}’s planned shots here within ${ON_YDS} yds of the target for the pin played · ${X.n} shots</span>${splitHtml(X.g)}</div></div>
      ${gapChartSvg(X.g, S.field?.g || null)}${key2(`${o.last} here`, S.field ? "Field here" : null)}${hgHtml(o.hg, `${o.last}’s`)}`; }
  else top = `<p class="n2">Share of each player’s planned shots here within ${ON_YDS} yds of the target for the pin played · the field averages ${S.field?.avg ?? "—"}${o.who ? ` · ${esc(o.who)} has fewer than 20 planned shots here` : ""}</p>${S.field ? splitHtml(S.field.g) + gapChartSvg(S.field.g, null) + key2("Field here", null) + hgHtml(o.hg, "The field’s") : ""}`;
  let list = "";
  if (S?.list.length) { const N = S.list.length, row = (x) => `<div class="lr${X && x.key === X.key ? " me" : ""}"><span>${x.rank}</span><span>${esc(x.nm)}</span><small>${x.n} shots</small><b style="color:${colR(x.rank, N)}">${x.score}</b></div>`;
    const t = S.list.slice(0, 10).map(row), h = Math.ceil(t.length / 2);
    list = `<div class="blk2"><div class="k2">BEST STRATEGY SCORES HERE <small>${N} players with 20+ planned shots</small></div><div class="lst"><div>${t.slice(0, h).join("")}</div><div>${t.slice(h).join("")}</div></div>${X && X.rank > 10 ? `<div class="dots">• • •</div><div class="lst"><div>${row(X)}</div></div>` : ""}</div>`; }
  return `<div class="strat2"><h2 class="h">APPROACH STRATEGY <small>${esc(o.course)}</small></h2><div class="blk2"><div class="k2">STRATEGY SCORE</div>${top}</div>${list}
    <p class="n2 foot2">Every planned shot is scored on its own against the pin that round. Par 4: shot 2, against the distance from the middle of Cal’s Aim circle to that pin. Par 5: shot 2 the same way; then, from where shot 2 was really played (its lie and distance), if the field mostly laid up from there, shot 3 against where the field laid up to. Par 3s left out (the tee is fixed). On target: within ${ON_YDS} yds; the score is the share on target.</p></div>`;
}

/** where shots 2, 3 and 4 were played from on a hole (the field's, or a player's own): { n, 2: { bucket: count }, ... } */
export function shotsHtml(src, par, who, rowsOrder, where = "the hole") {
  if (!src?.n) return `<div class="sec exp"><h3>WHERE THE SHOTS WERE PLAYED FROM</h3><p class="muted small">Shows once this course’s maps are rebuilt (Upload Data › Strategy Maps › Rebuild maps).</p></div>`;
  const cols = []; for (let k = 2; k <= Math.min(4, par); k++) cols.push(k);
  const ORD = { 2: "2nd", 3: "3rd", 4: "4th" }, v = (k, b) => (src[k]?.[b] || 0) / src.n;
  const rows = rowsOrder.filter((b) => cols.some((k) => v(k, b) >= 0.005)); /* (update 1299: every row; bars from 5%) */
  return `<div class="sec exp"><h3>WHERE THE SHOTS WERE PLAYED FROM <small>${esc(who)} · ${src.n.toLocaleString()} rounds, ${esc(where)}</small></h3>
    <table class="ex"><thead><tr><th>From</th>${cols.map((k) => `<th class="c">${ORD[k]} shot</th>`).join("")}</tr></thead><tbody>
    ${rows.map((b) => `<tr${b === "Holed" ? ' class="hl"' : ""}><td>${b === "Holed" ? "Holed already" : esc(b.replace("-", "–"))}</td>${cols.map((k) => { const x = v(k, b); return x < 0.005 ? `<td class="c z">·</td>` : `<td class="c"><div class="pb"><i style="width:${Math.min(100, x * 100).toFixed(1)}%;background:#d4b483"></i><b>${x < 0.01 ? "<1%" : pct(x)}</b></div></td>`; }).join("")}</tr>`).join("")}
    </tbody></table></div>`;
}
export const CSS2 = `
.k2{font-size:10px;letter-spacing:.14em;color:#a07c3b;font-weight:800;margin:0 0 6px}.k2 small{letter-spacing:0;font-weight:400;margin-left:6px}
.t2{font-size:17px;margin:0 0 8px;letter-spacing:0;text-transform:none}.n2{font-size:9.5px;color:#6b7480;margin:5px 0 0}
.blk2{border-top:3px solid #c9a25c;background:#fafafa;padding:10px 12px 11px}.blk2.grow{flex:1;min-height:0}
.cv2{gap:12px}.cv2 .scores .sc{background:#fff}
.mb{display:flex;height:10px;border-radius:2px;overflow:hidden;background:#eceef1}.mb i{display:block;height:100%}
.mkey{display:flex;gap:12px;font-size:9px;color:#4a535e;margin-top:6px}.mkey i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:4px;vertical-align:-1px}
.par3{display:grid;gap:10px}.pt{background:#fff;border:1px solid #e3e6ea;border-radius:8px;padding:8px 10px;display:flex;flex-direction:column;gap:4px}.pt span{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#6b7480}.pt b{font-size:24px;line-height:1.05}.pt small{font-size:9px}
.holes2{display:flex;flex-direction:column;flex:1;min-height:0}.holes2 h2.h{margin:0 0 2px}.hkey{display:flex;align-items:center;gap:14px;margin:0 0 4px}.hkey .mkey{margin:0}.hkey .n2{margin:0}
.gh{font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;margin:7px 0 3px;border-bottom:1.5px solid currentColor;padding-bottom:2px}.gh span{font-weight:400;letter-spacing:0;text-transform:none;color:#6b7480;font-size:9.5px;margin-left:6px}
.hr{display:grid;grid-template-columns:62px 150px 1fr 38px;gap:10px;align-items:center;padding:4px 6px;border-left:3px solid;border-bottom:1px solid #eef0f2;break-inside:avoid}.hr.blow{background:#fff4f3}
.hn b{font-size:17px;display:block;line-height:1}.hn small{font-size:8.5px}.hm small{display:block;font-size:8.5px;margin-top:2px;color:#4a535e}
.hc2{font-size:10.5px;line-height:1.25}.hc2 span{color:#4a535e}.chips{display:flex;flex-wrap:wrap;gap:3px;margin-top:2px}.chip{font-size:8.5px;border:1px solid #e3e6ea;border-radius:9px;padding:0 6px;background:#fff;color:#4a535e}.chip.warn{border-color:#e8685a;color:#c8372d;background:#fff1ef}
.hr strong{font-size:15px;text-align:right}
.strat2{display:flex;flex-direction:column;gap:12px;flex:1;min-height:0}.strat2 h2.h{margin:0}.foot2{margin-top:auto}
.sscore{display:grid;grid-template-columns:1.3in 1fr;gap:18px;align-items:center;margin-bottom:8px}.ring{position:relative;width:1.3in;height:1.3in}.ring svg{width:100%;height:100%}.ring b{position:absolute;left:0;right:0;top:32%;text-align:center;font-size:30px;line-height:1}.ring small{position:absolute;left:0;right:0;top:60%;text-align:center}
.srk>b{font-size:16px;display:block}.srk>span{font-size:10px;color:#4a535e}.gaps{margin-top:8px}.gap{display:flex;justify-content:space-between;font-size:10.5px;padding:2px 0;border-bottom:1px solid #eef0f2}
.sch{width:100%;height:auto;display:block}.skey{display:flex;gap:14px;align-items:center;font-size:9.5px;color:#4a535e}.skey i{display:inline-block;width:16px;margin-right:5px;vertical-align:2px}.skey i.op{height:9px;background:#d4b483;border-radius:2px;vertical-align:-1px}.skey i.ap{border-top:3px solid #1f6feb}.skey .n2{margin:0 0 0 auto}
.lst{display:grid;grid-template-columns:1fr 1fr;column-gap:22px}.lr{display:grid;grid-template-columns:22px 1fr auto 30px;gap:6px;font-size:10.5px;padding:2px 0;border-bottom:1px solid #eef0f2;align-items:center}.lr b{text-align:right}.lr.me{background:#fff8e6;font-weight:700}.dots{grid-column:1/-1;text-align:center;color:#9aa1a9;font-size:9px}
table.ex td.z{color:#c0c5cb}
.hg{margin-top:10px}.hgr .strip{position:relative;display:block;height:12px;margin:3px 0}.hgr .strip:before{content:"";position:absolute;left:0;right:0;top:5px;height:2px;background:#e3e6ea}.hgr .strip .z{position:absolute;top:1px;bottom:1px;border-radius:3px;background:#dcefe2}.hgr .strip .c{position:absolute;left:50%;top:0;bottom:0;width:2px;margin-left:-1px;background:#15803d}.hgr .strip .d{position:absolute;top:2px;width:8px;height:8px;margin-left:-4px;border-radius:50%;background:#8a5a00;border:1px solid #fff;box-sizing:border-box}.hgr .strip .d.on{background:#15803d}.gap small{font-weight:400;color:#6b7480}.hgr{display:grid;grid-template-columns:52px 1fr auto;gap:10px;align-items:center;padding:4px 0;border-bottom:1px solid #eef0f2;font-size:10.5px}.hgr>b{font-size:17px;line-height:1}.hgr>b small,.hgr span small,.hgr strong small{display:block;font-size:8.5px;font-weight:400;color:#6b7480}.hgr strong{text-align:right;font-size:13px;color:#8a6a2f}
.call2{font-size:11.5px;margin:0 0 4px}.call2 span{color:#4a535e;font-weight:400}
.mixlg{display:flex;flex-wrap:wrap;align-items:center;gap:3px 9px;margin:0 0 4px;font-size:8.5px;color:#4a535e}.mixlg span{display:inline-flex;align-items:center;gap:3px}.mixlg i{width:9px;height:9px;border-radius:2px;display:inline-block}.mixlg small{margin-left:auto;font-size:8px;color:#7a828c}
.rcol>.sec:only-child{flex:1;display:flex;flex-direction:column;min-height:0}.rcol>.sec:only-child>table{flex:1;height:100%}`;
