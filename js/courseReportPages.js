/*
 * (update 1063) The course strategy report's pages, letter portrait: the cover, the course page (Historical SG/Round vs
 * Top 10, the optimal approach distribution) and a page for each pin (the maps cropped to where the hole is played, with
 * Cal's targets circled; its scoring, tee misses, up & down, what matters, and the expected shots on the hole, as Course
 * Insights shows them). Only HTML strings here (no imports), so the layout can be checked on its own.
 */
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
  const tall = o.maps.length > 1 && o.maps.every((m) => m.tall);
  const KEY = { good: "#65a30d", ok: "#d4a106", bad: "#dc2626", layup: "#9333ea" };
  const maps = o.maps.length ? o.maps.map((m) => `<figure><figcaption>${m.cap}</figcaption><div class="im"><img src="${m.url}" alt=""></div>${m.key?.length ? `<div class="ck2">${m.key.map(([n, t]) => `<span><i style="border-color:${KEY[t] || KEY.ok}"></i>${esc(n)}</span>`).join("")}</div>` : ""}</figure>`).join("") : `<p class="muted">No hole image for this hole yet.</p>`;
  return `<div class="hh"><h2 class="h">HOLE ${o.h} · ${esc(o.pin.toUpperCase())} <small>${esc(o.sub)}</small>${o.blow ? `<span class="hblow">⚠ Blow-up hole: ${esc(o.blow)}</span>` : ""}</h2></div>
    ${o.maps.length ? `<div class="lg"><span>Birdie</span><i></i><span>Bogey</span><small>The hole score from each spot · dashed outlines: Cal’s targets</small></div>` : ""}
    <div class="maps ${tall ? "two" : `one n${o.maps.length || 1}`}">${maps}</div>
    <div class="low">
      <div class="lcol">${o.scoring}${o.tee}${o.ud}</div>
      <div class="rcol">${o.exp}${o.facts}</div>
    </div>`;
}

/** (update 1066) Home's Course Strategy groups (from courseStrategy.js): the cards, each with its chart. Shared by Course Insights. */
const STRAT_T = [["talk", "Talking Points"], ["player", "Player Outlook"], ["skill", "Skill Importance"], ["hole", "Hole Strategy"]];
export function stratChart(c) {
  if (!c) return "";
  if (c.type === "agg") { /* (update 1067) as Home shows it: each hole's index as a bar, its birdie+ and bogey+ rates, ⚠ on the blow-up holes */
    /* (update 1122) the Difference column holds the bar: zero in the middle, a positive grows right, a negative left, each side scaled to its biggest, the value at the bar's end */
    const mxP = Math.max(0.01, ...c.rows.map((r) => r.f)), mxN = Math.max(0.01, ...c.rows.map((r) => -r.f)), P = (v) => `${Math.round(v * 100)}%`;
    const bar = (v) => { const f = Math.min(1, v >= 0 ? v / mxP : -v / mxN), side = v >= 0 ? "left" : "right", len = `calc((50% - 2.5em) * ${f.toFixed(3)})`, cl = v >= 0.005 ? "up" : v <= -0.005 ? "dn" : "";
      return `<span class="cs-db"><s class="z"></s><i class="${v >= 0 ? "up" : "dn"}" style="${side}:50%;width:${len}"></i><b class="v ${cl}" style="${side}:calc(50% + ${len} + 3px)">${v >= 0 ? "+" : "−"}${Math.round(Math.abs(v) * 100)}</b></span>`; };
    return `<div class="cs-agg"><div class="cs-kick">Aggressiveness by hole · birdie or better % minus bogey or worse % · the field</div><table class="cs-agg-t"><thead><tr><th>Hole</th><th class="dcol">Difference</th><th class="num">Birdie+</th><th class="num">Bogey+</th></tr></thead><tbody>${c.rows.map((r) => `<tr${r.blow ? ' class="blow"' : ""}><td class="h">No. ${r.h} · P${r.par}${r.blow ? ' <b class="warn">⚠</b>' : ""}</td><td class="dcol">${bar(r.f)}</td><td class="num p">${P(r.b)}</td><td class="num p">${P(r.g)}${r.blow ? ` <small>· ${P(r.d2)} dbl+</small>` : ""}</td></tr>`).join("")}</tbody></table>${c.rows.some((r) => r.blow) ? `<p class="cs-warn">⚠ Blow-up hole: 6% or more double bogey or worse</p>` : ""}</div>`;
  }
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
.cs-stk{margin-top:5px}.cs-sh,.cs-sr{display:grid;grid-template-columns:minmax(64px,30%) 1fr 40px 42px;gap:6px;align-items:center}.cs-sh .d{font-size:7.5px;letter-spacing:.08em;text-transform:uppercase;color:#6b7480;font-weight:700;text-align:center}.cs-sr{font-size:9px;padding:2px 0;border-bottom:1px solid #f0f1f3}.cs-sbs,.cs-svs{display:grid;gap:2px}.cs-sbar{position:relative;height:6px}.cs-sbar::after{content:"";position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:#9aa1a9}.cs-sbar i{position:absolute;top:0;bottom:0;border-radius:2px}.cs-sbar i.a{background:#e0b85a}.cs-sbar i.b{background:#5b8def}.cs-svs em{font-style:normal;text-align:right;font-weight:700;font-size:8.5px;line-height:1.1}.cs-svs em.pos{color:#1e8a4c}.cs-svs em.neg{color:#c8372d}.cs-dp{display:inline-block;text-align:center;border-radius:4px;padding:1px 3px;font-weight:700;font-size:8.5px;color:#1b1f24!important}.cs-dp.pos{background:rgba(91,141,239,.25)!important}.cs-dp.neg{background:rgba(224,184,90,.5)!important}.cs-snote{font-size:8px!important;color:#6b7480!important;margin:3px 0 1px!important}.cs-stk .cs-lg i.a{background:#e0b85a}
.cs-agg{margin-top:6px}.cs-card.wide{grid-column:1/-1}.cs-card.warn{border-left:3px solid #ff453a;background:#fff4f3}
.cs-agg-t{width:100%;border-collapse:collapse;margin:3px 0 2px}.cs-agg-t th{font-size:7.5px;letter-spacing:.06em;text-transform:uppercase;color:#6b7480;text-align:left;padding:2px 5px;border-bottom:1.5px solid #1b1e22}.cs-agg-t td{font-size:9px;padding:1.5px 5px;border-bottom:1px solid #eef0f2}.cs-agg-t .num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}.cs-agg-t .bcol{width:42%}.cs-agg-t .dcol{width:50%;text-align:center}.cs-db{position:relative;display:block;height:11px}.cs-db i{position:absolute;top:1px;bottom:1px}.cs-db i.up{background:#2fbf71;border-radius:0 2px 2px 0}.cs-db i.dn{background:#e8685a;border-radius:2px 0 0 2px}.cs-db .z{position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:#9aa3ad}.cs-db b{position:absolute;top:50%;transform:translateY(-50%);font-size:8.5px;white-space:nowrap}.cs-agg-t .h{white-space:nowrap;font-weight:600}
.cs-agg-t .cs-bar{display:block;height:9px}.cs-agg-t .cs-bar i.up{background:#2fbf71}.cs-agg-t .cs-bar i.dn{background:#e8685a}.cs-agg-t .v{font-weight:800}.cs-agg-t .v.up{color:#1e8a4c}.cs-agg-t .v.dn{color:#c8372d}.cs-agg-t .p{color:#4a535e}.cs-agg-t small{color:#c8372d;font-weight:700;font-size:8px}
.cs-agg-t tr.blow td{background:#ffe9e7}.cs-agg-t tr.blow td:first-child{box-shadow:inset 3px 0 0 #ff453a}.cs-agg-t .warn,.cs-warn{color:#d93025;font-weight:800}.cs-warn{font-size:9px!important;margin:3px 0 0!important}
.hblow{display:inline-block;margin-left:8px;padding:1px 7px;border-radius:5px;background:#ffe9e7;color:#c8372d;font-size:10px;font-weight:800;letter-spacing:0;vertical-align:2px}
.cs-none{font-size:10px;color:#6b7480;margin:0}`;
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
.vpair{display:grid;grid-template-columns:1fr 1fr;gap:22px}.vcol .vr{display:grid;grid-template-columns:minmax(64px,auto) 1fr 44px;gap:8px;align-items:center;font-size:11px;padding:2.5px 0;border-bottom:1px solid #f0f1f3}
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
.maps.two img{max-height:4.4in}.maps.one.n1 img{max-height:4.4in}.maps.one.n2 img{max-height:1.9in}
.ck2{display:flex;flex-wrap:wrap;gap:2px 10px;font-size:8.5px;color:#4a535e;margin-top:3px;justify-content:center}.ck2 i{display:inline-block;width:11px;height:11px;border-radius:50%;border:2px dashed;margin-right:4px;vertical-align:-2px}
.lg{display:flex;align-items:center;gap:6px;font-size:9px;margin:0 0 6px}.lg i{width:110px;height:7px;border-radius:4px;background:linear-gradient(90deg,#2166ac,#92c5de,#f7f7f7,#f4a582,#b2182b);display:inline-block}.lg small{margin-left:8px}
.low{display:grid;grid-template-columns:2.85in 1fr;gap:14px;flex:1;min-height:0}.lcol{display:flex;flex-direction:column;gap:9px;min-height:0}.lcol .sec h3,.rcol .sec h3{margin:0 0 4px}.rcol{display:flex;flex-direction:column;gap:10px;min-height:0}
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
.bars{display:flex;flex-direction:column;gap:3px}.hb{position:relative;height:9px;background:#f1f2f4;border-radius:3px}.hb::after{content:"";position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:#9aa1a9}.hb i{position:absolute;top:0;bottom:0;border-radius:3px}
i.here{background:#a07c3b}i.else{background:#b9bec5}
.bar{position:sticky;top:0;background:#1b1f24;color:#fff;padding:8px 14px;display:flex;gap:10px;align-items:center;font-size:12px;z-index:2}.bar button{font:inherit;padding:5px 12px;border-radius:6px;border:0;background:#fff;color:#1b1f24;font-weight:600;cursor:pointer}@media print{.bar{display:none}}
${CS_CSS}`;

/** the whole document */
export const shell = (title, pages) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style></head><body>
<div class="bar"><span>${esc(title)} · ${pages.length} pages</span><button id="pdfBtn" type="button">Save PDF</button><button id="closeBtn" type="button">Close</button></div>
${pages.join("\n")}</body></html>`;
