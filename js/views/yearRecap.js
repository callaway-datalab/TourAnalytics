// (update 1387) Year-End Recap (the admin only; Menu → Year-End Recap): pick a player and a season, and their premium season
// recap is laid out as letter-size pages from the site's own data (js/yearRecap.js): the season at a glance, where the strokes
// came from, driving and launch, approach, the short game and putting in depth, the best and toughest events, the numbers,
// by product, every equipment change and what it did, Cal's Way followed or not, and next season's focus. Save as PDF prints
// the pages (one sheet each). A part the data has nothing for is left out.
import { el, mount } from "../ui.js";
import { getState } from "../auth.js";
import { plainName } from "../names.js";
import { fmtStat, statDef } from "../sg.js";
import { CAT_NAME, loadRecapData, toursIn, buildRecap, calPlan, calSummary, breakParts } from "../yearRecap.js";

/* ------------------------------------------------ formatting ------------------------------------------------ */
const NA = "—";
const sgf = (v) => (v == null || !Number.isFinite(v) ? NA : Math.abs(v) < 0.005 ? "0.00" : `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`);
const ord = (n) => { if (!n) return NA; const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"; return `${n}${s}`; };
const pct = (v) => (v == null || !Number.isFinite(v) ? NA : `${Math.round(v * 100)}%`);
const toPar = (v) => (v == null || !Number.isFinite(v) ? NA : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(2)}`);
const stat = (def, v) => fmtStat(def, v);
const longDate = (d) => { const t = Date.parse(d); return Number.isFinite(t) ? new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""; };
const neg = (v) => v != null && v <= -0.005;
const tourLabel = (t) => (t == null ? "All tours" : t || "No tour");

/* ------------------------------------------------ building blocks ------------------------------------------------ */
const NS = "http://www.w3.org/2000/svg";
const sv = (tag, attrs = {}, kids = []) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v); for (const c of [].concat(kids)) if (c != null) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); return n; };
const brand = () => el("div", { class: "yr-brand" }, ["Tour", el("span", {}, "Analytics")]);
const lab = (t, right = null) => el("div", { class: "yr-lab" }, [el("span", {}, t), right ? el("span", { class: "yr-lab-r" }, right) : null]);
const note = (k, t) => el("div", { class: "yr-note" }, [el("div", { class: "yr-note-k" }, k), el("p", {}, t)]);
const card = (k, v, s, dark = false, cls = "") => el("div", { class: `yr-card${dark ? " dark" : ""}` }, [el("div", { class: "yr-card-k" }, k), el("div", { class: `yr-card-v ${cls}`.trim() }, v), s ? el("div", { class: "yr-card-s" }, s) : null]);
const cards = (list) => el("div", { class: "yr-cards", style: `grid-template-columns: repeat(${list.filter(Boolean).length}, 1fr)` }, list);
/** a table: cols [[name, width %, align]], rows of cells (a cell: text, or { t, cls }) */
function table(cols, rows, { foot = null, compact = true } = {}) {
  const cell = (c, i, tag) => { const o = c && typeof c === "object" && !(c instanceof Node) ? c : { t: c }; return el(i === 0 ? "th" : tag, { scope: i === 0 ? "row" : null, class: [cols[i][2] === "right" ? "r" : "", o.cls || ""].join(" ").trim() || null }, o.t ?? NA); };
  return el("table", { class: `yr-t${compact ? " c" : ""}` }, [
    el("thead", {}, el("tr", {}, cols.map(([n, w, al]) => el("th", { scope: "col", style: `width:${w}%`, class: al === "right" ? "r" : null }, n)))),
    el("tbody", {}, rows.map((r) => el("tr", {}, r.map((c, i) => cell(c, i, "td"))))),
    foot ? el("tfoot", {}, el("tr", {}, foot.map((c, i) => cell(c, i, "td")))) : null]);
}
const tone = (v) => (v == null || Number.isNaN(v) ? "" : v >= 0.005 ? "yr-up" : v <= -0.005 ? "yr-dn" : ""); // (update 1388: green better, red worse)
const sgCell = (v) => ({ t: sgf(v), cls: `b ${tone(v)}`.trim() });
/** a stat against the tour: green when better, red when worse (by the stat's own direction) */
const cmp = (def, v, avg) => (v == null || avg == null || def?.higher == null || Math.abs(v - avg) < 1e-9 ? 0 : (def.higher ? v > avg : v < avg) ? 1 : -1);
const vsCls = (def, v, avg) => ["", "yr-up", "yr-dn"][[0, 1, -1].indexOf(cmp(def, v, avg))];
const vsCell = (def, v, avg) => ({ t: v == null ? NA : stat(def, v), cls: `b ${vsCls(def, v, avg)}`.trim() });
/** a rank: green in the top third, red in the bottom third */
let OF = 0;
const rk = (n) => ({ t: ord(n), cls: !n || !OF ? null : n <= OF / 3 ? "yr-up" : n > (2 * OF) / 3 ? "yr-dn" : null });
const avgCell = (t) => ({ t, cls: "it" });

/** one letter-size page */
function sheet({ n, eyebrow, h1, sub, body, who, cover = false }) {
  const page = cover ? el("div", { class: "yr-page cover" }, body)
    : el("div", { class: "yr-page" }, [
      el("div", { class: "yr-run" }, [brand(), el("div", { class: "yr-run-r" }, who)]),
      el("div", {}, [el("div", { class: "yr-eyebrow" }, eyebrow), el("h1", { class: "yr-h1" }, h1), sub ? el("p", { class: "yr-sub" }, sub) : null]),
      ...body,
      el("div", { class: "yr-foot" }, [el("span", {}, "Strokes gained against the tour field · tour averages in italics"), el("span", {}, String(n))])]);
  return el("div", { class: "yr-sheet" }, page);
}

/* ------------------------------------------------ the pages ------------------------------------------------ */
function pages(R, cal) {
  const { a } = R, who = `${R.year} Season Review · ${plainName(a.me.label)}`;
  const out = [];
  let n = 1, sec = 0;
  OF = a.overall.of || a.players || 0;
  const add = (p) => { out.push(sheet({ ...p, n: n++, who, eyebrow: p.cover ? null : `${String(++sec).padStart(2, "0")} — ${p.eyebrow}` })); };
  const cat = (k) => a.byCat.find((c) => c.cat === k);
  const byVal = [...a.byCat].filter((c) => c.value != null).sort((p, q) => q.value - p.value);
  const best = byVal[0], worst = byVal.at(-1);
  const evs = new Set(R.events.map((e) => e.event)).size;

  /* 1 · cover */
  add({ cover: true, body: [
    sv("svg", { class: "yr-rings", viewBox: "0 0 816 1056", "aria-hidden": "true" }, [300, 220, 140, 60].map((r, i) => sv("circle", { cx: 700, cy: 330, r, fill: "none", stroke: "#D4B483", "stroke-opacity": [0.16, 0.22, 0.3, 0.45][i] })).concat(sv("circle", { cx: 700, cy: 330, r: 6, fill: "#D4B483" }))),
    el("div", { class: "yr-cv-top" }, [brand(), el("span", {}, "Private & confidential")]),
    el("div", { class: "yr-cv-mid" }, [el("div", { class: "yr-cv-k" }, "Season in review"), el("h1", {}, R.year), el("div", { class: "yr-cv-name" }, plainName(a.me.label)),
      el("div", { class: "yr-cv-sub" }, `${tourLabel(R.tour)} · ${evs} event${evs === 1 ? "" : "s"} · ${R.rounds} rounds · ${longDate(R.from)} – ${longDate(R.to)}`)]),
    el("div", { class: "yr-cv-bot" }, [
      el("div", { class: "yr-cv-stats" }, [
        el("div", {}, [el("b", { class: "gold" }, sgf(a.overall.value)), el("span", {}, "SG: Total / round")]),
        el("div", {}, [el("b", {}, a.overall.rank ? ord(a.overall.rank) : NA), el("span", {}, a.overall.of ? `Rank of ${a.overall.of}` : "Rank")]),
        el("div", {}, [el("b", {}, `${a.numbers.posRounds}/${a.numbers.n}`), el("span", {}, `${a.numbers.unit === "event" ? "Events" : "Rounds"} gaining strokes`)]),
        best ? el("div", {}, [el("b", {}, sgf(best.value)), el("span", {}, `Best: ${best.name}`)]) : null]),
      el("div", { class: "yr-cv-foot" }, [el("span", {}, `Prepared ${new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" })} · Strokes gained against the tour field`), el("span", {}, `Compared with ${a.players} players`)])]),
  ] });

  /* 2 · season at a glance */
  {
    const roll = R.rolling, body = [];
    if (roll.length >= 2) {
      const vs = roll.map((p) => p.value), lo = Math.min(0, ...vs), hi = Math.max(0, ...vs), pad = (hi - lo) * 0.12 || 0.5, y0 = lo - pad, y1 = hi + pad;
      const X = (i) => 56 + (i * 632) / (roll.length - 1), Y = (v) => 20 + ((y1 - v) / (y1 - y0)) * 170;
      const pts = roll.map((p, i) => `${X(i).toFixed(1)},${Y(p.value).toFixed(1)}`).join(" ");
      const pk = vs.indexOf(Math.max(...vs));
      const ticks = [y0 + pad, 0, y1 - pad].filter((v, i, arr) => arr.indexOf(v) === i);
      body.push(el("div", {}, [lab(`Season form · SG: Total, rolling ${R.win}-${a.unit} avg`, `Peak ${sgf(vs[pk])} · ${longDate(roll[pk].date)}`),
        sv("svg", { class: "yr-chart", viewBox: "0 0 700 222", role: "img", "aria-label": `Rolling ${R.win}-${a.unit} strokes gained, from ${sgf(vs[0])} to ${sgf(vs.at(-1))}` }, [
          ...ticks.map((v) => sv("line", { x1: 56, x2: 688, y1: Y(v), y2: Y(v), stroke: v === 0 ? "#8F887B" : "#E4DED2", "stroke-dasharray": v === 0 ? "4 4" : null })),
          ...ticks.map((v) => sv("text", { x: 46, y: Y(v) + 4, "text-anchor": "end", class: "yr-ax" }, v === 0 ? "Tour 0" : sgf(v))),
          sv("polygon", { points: `56,${Y(0)} ${pts} 688,${Y(0)}`, fill: "#B08A4F", "fill-opacity": 0.12 }),
          sv("polyline", { points: pts, fill: "none", stroke: "#7A5C2C", "stroke-width": 2.5, "stroke-linejoin": "round" }),
          sv("circle", { cx: X(pk), cy: Y(vs[pk]), r: 5, fill: "#7A5C2C" }),
          sv("text", { x: 56, y: 216, class: "yr-ax" }, longDate(roll[0].date)), sv("text", { x: 688, y: 216, "text-anchor": "end", class: "yr-ax" }, longDate(roll.at(-1).date))])]));
    }
    const mx = Math.max(0.01, ...a.byCat.map((c) => Math.abs(c.value || 0)));
    body.push(el("div", {}, [lab("Strokes gained by category", `Per round · rank of ${a.overall.of || a.players}`),
      table([["Category", 26, "left"], ["", 34, "left"], ["SG / Rd", 14, "right"], ["Tour avg", 13, "right"], ["Rank", 13, "right"]],
        a.byCat.map((c) => [c.name, { t: el("div", { class: "yr-bar" }, el("i", { class: neg(c.value) ? "yr-dn" : "", style: `width:${Math.round((100 * Math.abs(c.value || 0)) / mx)}%` })) }, sgCell(c.value), avgCell(sgf(c.fieldAvg)), rk(c.rank)]),
        { foot: ["Total", "", sgCell(a.overall.value), avgCell(sgf(a.overall.fieldAvg)), rk(a.overall.rank)], compact: false })]));
    const gains = a.byCat.filter((c) => c.value > 0).length;
    const yoy = a.numbers.yoy, tot = yoy?.rows?.[0];
    const lines = [`Gained strokes in ${gains} of ${a.byCat.length} categories.`,
      best ? `${best.name} led the way at ${sgf(best.value)} a round${best.rank ? `, ${ord(best.rank)} on tour` : ""}.` : "",
      worst && worst !== best ? `${worst.name} ${worst.value < 0 ? `lost ${Math.abs(worst.value).toFixed(2)} a round` : `was the smallest gain at ${sgf(worst.value)}`}${worst.rank ? ` (${ord(worst.rank)})` : ""}.` : "",
      tot && tot.prev != null && yoy.nPrev ? `Against ${yoy.lastY}, strokes gained moved ${sgf(tot.now - tot.prev)} a round.` : "",
      a.numbers.streak?.len >= 3 ? `Longest run: ${a.numbers.streak.len} ${a.unit}s in a row gaining strokes.` : ""].filter(Boolean).join(" ");
    body.push(note("In a few words", lines));
    add({ eyebrow: "Season at a glance", h1: a.overall.rank ? `${ord(a.overall.rank)} of ${a.overall.of} in strokes gained` : `${sgf(a.overall.value)} strokes gained a round`, sub: `${R.rounds} rounds on ${tourLabel(R.tour)}, measured shot by shot against the tour field.`, body });
  }

  /* 3 · where the strokes came from */
  {
    const keep = [...(a.eliteAll || []), ...(a.strong || [])].filter((x, i, arr) => arr.findIndex((y) => y.title === x.title) === i).slice(0, 5);
    const cost = (a.focus || []).slice(0, 5);
    const row = (x, good) => [x.title, { t: String(x.text || x.detail || "").split("\n").join(" "), cls: good ? "" : "" }];
    const body = [cards(a.byCat.map((c) => card(c.name, sgf(c.value), c.rank ? `${ord(c.rank)} of ${c.of} · tour ${sgf(c.fieldAvg)}` : `Tour ${sgf(c.fieldAvg)}`, false, cmp({ higher: true }, c.value, c.fieldAvg) > 0 ? "yr-up" : cmp({ higher: true }, c.value, c.fieldAvg) < 0 ? "yr-dn" : "")))];
    if (keep.length) body.push(el("div", {}, [lab("Biggest weapons", "Above the tour average by the most"), table([["Skill", 40, "left"], ["What it's worth", 60, "left"]], keep.map((x) => row(x, true)))]));
    if (cost.length) body.push(el("div", {}, [lab("Costing strokes", "Below the tour average by the most"), table([["Skill", 40, "left"], ["What it costs", 60, "left"]], cost.map((x) => row(x, false)))]));
    add({ eyebrow: "Where the strokes came from", h1: best ? `${best.name} carried the season` : "Where the strokes came from", sub: "Each part of the game and the distances inside it, against the tour average.", body });
  }

  /* 4 · driving and launch */
  {
    const tg = (a.teeGrid || []).filter((g) => g.all || g.cells.some(Boolean));
    const ott = R.skills.OTT || [];
    const body = [];
    if (tg.length) {
      const split = a.teeSplit && a.teeRows?.length > 1;
      // (update 1388) split by club: each kind with its own tour average beside it, e.g. Driver and Non-Driver Woods
      const kinds = split ? a.teeRows.map((r, i) => [r, i]).filter(([, i]) => tg.some((g) => g.cells[i])) : [];
      const w = kinds.length ? Math.floor(76 / (kinds.length * 2)) : 0;
      const cols = split ? [["Measure", 100 - w * kinds.length * 2, "left"], ...kinds.flatMap(([r]) => [[r.replace("Non-Driver", "Non-Dr."), w, "right"], ["Tour", w, "right"]])] : [["Measure", 34, "left"], ["Season", 22, "right"], ["Tour avg", 22, "right"], ["Rank", 22, "right"]];
      body.push(el("div", {}, [lab("Off the tee and launch conditions", split ? "By club, each beside its tour average" : "Every tracked tee shot"),
        table(cols, (split ? tg.filter((g) => kinds.some(([, i]) => g.cells[i])) : tg).map((g) => { const e = g.all || g.cells.find(Boolean); return split ? [g.def.label, ...kinds.flatMap(([, i]) => { const c = g.cells[i]; return [c ? vsCell(g.def, c.value, c.fieldAvg) : NA, avgCell(c ? stat(g.def, c.fieldAvg) : NA)]; })]
          : [g.def.label, vsCell(g.def, e?.value, e?.fieldAvg), avgCell(stat(g.def, e?.fieldAvg)), rk(e?.rank)]; }))]));
    }
    const ms = a.missSplit, fl = (a.foulGrid || []).map((g) => g.all).filter(Boolean);
    const cs = [];
    const fwy = (a.teeGrid || []).find((g) => g.key === "fwy")?.all;
    if (fwy && !tg.some((g) => g.key === "fwy")) cs.push(card("Fairways hit", stat(fwy.def, fwy.value), `Tour ${stat(fwy.def, fwy.fieldAvg)}${fwy.rank ? ` · ${ord(fwy.rank)}` : ""}`, false, vsCls(fwy.def, fwy.value, fwy.fieldAvg)));
    if (ms) cs.push(card("Miss tendency", `${Math.round(ms.pL)}% / ${100 - Math.round(ms.pL)}%`, `Missed fairways left / right${ms.tourL != null ? ` · tour ${Math.round(ms.tourL)}% left` : ""}`));
    if (fl.length) { const t = fl.reduce((s, x) => s + x.total, 0), tf = fl.every((x) => x.fieldAvg != null) ? fl.reduce((s, x) => s + x.fieldAvg, 0) : null;
      cs.push(card("Foul balls", String(Math.round(t)), `${fl.map((x) => `${Math.round(x.total)} ${/Left/.test(x.def.label) ? "left" : "right"}`).join(", ")}${tf != null ? ` · tour ${Math.round(tf)}` : ""}`, false, vsCls({ higher: false }, t, tf))); }
    if (cs.length) body.push(cards(cs));
    if (ott.length) body.push(el("div", {}, [lab("Strokes gained off the tee"), table([["Tee shot", 34, "left"], ["Shots", 16, "right"], ["SG / Rd", 16, "right"], ["Tour avg", 17, "right"], ["Rank", 17, "right"]],
      ott.slice(0, 6).map((r) => [r.label, String(Math.round(r.shots)), sgCell(r.value), avgCell(sgf(r.fieldAvg)), rk(r.rank)]), { foot: ["All tee shots", "", sgCell(cat("OTT")?.value), avgCell(sgf(cat("OTT")?.fieldAvg)), rk(cat("OTT")?.rank)] })]));
    const di = a.teeSplit ? (a.teeRows || []).indexOf("Driver") : -1, drv = (k) => { const g = (a.teeGrid || []).find((x) => x.key === k); return g ? (di >= 0 && g.cells[di]) || g.all : null; }; // (update 1388: the driver's own numbers when split)
    const spd = drv("ballSpeed"), dr = drv("drive");
    if (body.length) add({ eyebrow: "Driving and launch", h1: dr ? `${stat(dr.def, dr.value)} ${di >= 0 ? "with the driver" : "off the tee"}` : "Off the tee", sub: spd ? `${di >= 0 ? "Driver ball speed" : "Ball speed"} ${stat(spd.def, spd.value)} against a tour average of ${stat(spd.def, spd.fieldAvg)}.` : "Launch monitor numbers and strokes gained on every tee shot.", body });
  }

  /* 5 · approach */
  {
    const rows = R.skills.APP || [], body = [];
    if (rows.length) body.push(el("div", {}, [lab("Approach by distance", `Every bucket in the data · ranks of ${a.overall.of || a.players}`), table([["From", 30, "left"], ["Shots", 16, "right"], ["SG / Rd", 18, "right"], ["Tour avg", 18, "right"], ["Rank", 18, "right"]],
      rows.slice(0, 12).map((r) => [r.label, String(Math.round(r.shots)), sgCell(r.value), avgCell(sgf(r.fieldAvg)), rk(r.rank)]), { foot: ["All approaches", "", sgCell(cat("APP")?.value), avgCell(sgf(cat("APP")?.fieldAvg)), rk(cat("APP")?.rank)] })]));
    const grid = (a.grid || []).filter((g) => !g.missing && g.cells.some(Boolean));
    if (grid.length) body.push(el("div", {}, [lab("Greens and proximity by distance"), table([["Measure", 22, "left"], ...a.bands.map((b) => [b, Math.floor(78 / a.bands.length), "right"])],
      grid.flatMap((g) => [[g.def.label, ...g.cells.map((c) => (c ? vsCell(g.def, c.value, c.fieldAvg) : NA))], [{ t: "Tour avg", cls: "it" }, ...g.cells.map((c) => avgCell(c ? stat(g.def, c.fieldAvg) : NA))]]))]));
    if ((R.lies.APP || []).length) body.push(el("div", {}, [lab("Approach by lie"), table([["Lie", 34, "left"], ["Shots", 16, "right"], ["SG / Rd", 16, "right"], ["Tour avg", 17, "right"], ["Rank", 17, "right"]],
      R.lies.APP.map((r) => [r.label, String(Math.round(r.shots)), sgCell(r.value), avgCell(sgf(r.fieldAvg)), rk(r.rank)]))]));
    const top = [...rows].filter((r) => r.rank).sort((p, q) => p.rank - q.rank || q.value - p.value)[0];
    if (body.length) add({ eyebrow: "Approach", h1: top ? `Best from ${top.label}` : "Approach play", sub: "Every approach shot, bucket by bucket, against the tour field.", body });
  }

  /* 6 · around the green */
  {
    const rows = R.skills.ARG || [], M = R.argMatrix, body = [];
    if (M) body.push(el("div", {}, [lab("Strokes gained a round, by distance and lie"), table([["Distance", 24, "left"], ...M.lies.map((l) => [l, Math.floor(76 / M.lies.length), "right"])],
      M.dists.map((d, i) => [d, ...M.cells[i].map((c) => (c ? sgCell(c.value) : NA))]), { foot: ["All", ...M.totals.map((t) => sgCell(t.value))], compact: false })]));
    else if (rows.length) body.push(el("div", {}, [lab("Around the green by distance"), table([["Distance", 34, "left"], ["Shots", 16, "right"], ["SG / Rd", 16, "right"], ["Tour avg", 17, "right"], ["Rank", 17, "right"]], rows.map((r) => [r.label, String(Math.round(r.shots)), sgCell(r.value), avgCell(sgf(r.fieldAvg)), rk(r.rank)]))]));
    if ((R.lies.ARG || []).length) body.push(el("div", {}, [lab("By lie", "Against the tour"), table([["Lie", 34, "left"], ["Shots", 16, "right"], ["SG / Rd", 16, "right"], ["Tour avg", 17, "right"], ["Rank", 17, "right"]],
      R.lies.ARG.map((r) => [r.label, String(Math.round(r.shots)), sgCell(r.value), avgCell(sgf(r.fieldAvg)), rk(r.rank)]))]));
    const U = a.udGrid;
    if (U) { const def = statDef(U.stat); body.push(el("div", {}, [lab(U.stat === "prox" ? "How close it finished" : "Up and down", "Tour average in italics"), table([["Distance", 22, "left"], ...U.lies.map((l) => [l, Math.floor(78 / U.lies.length), "right"])],
      U.bands.flatMap((b, i) => [[b, ...U.cells[i].map((c) => (c ? vsCell(def, c.value, c.fieldAvg) : NA))], [{ t: "Tour avg", cls: "it" }, ...U.cells[i].map((c) => avgCell(c ? stat(def, c.fieldAvg) : NA))]]))])); }
    const sand = (R.lies.ARG || []).find((r) => r.label === "Bunker");
    if (body.length) add({ eyebrow: "Around the green", h1: cat("ARG") ? `${sgf(cat("ARG").value)} a round around the green` : "Around the green", sub: sand ? `From the sand: ${sgf(sand.value)} a round${sand.rank ? `, ${ord(sand.rank)} on tour` : ""}.` : "Every shot inside 50 yards that missed the green.", body });
  }

  /* 7 · putting */
  {
    const rows = R.skills.PUTT || [], P = a.puttGrid, B = R.breaks, body = [];
    if (rows.length) body.push(el("div", {}, [lab("Putting by distance", P ? "Made % beside strokes gained" : null), table([["Distance", 20, "left"], ["Putts", 13, "right"], ["Made", 14, "right"], ["Tour made", 14, "right"], ["SG / Rd", 13, "right"], ["Tour avg", 13, "right"], ["Rank", 13, "right"]],
      rows.slice(0, 10).map((r) => { const i = P ? P.labels.indexOf(r.label) : -1, m = i >= 0 ? P.cells[i] : null; return [r.label, String(Math.round(r.shots)), m ? vsCell(m.def, m.value, m.fieldAvg) : NA, avgCell(m ? stat(m.def, m.fieldAvg) : NA), sgCell(r.value), avgCell(sgf(r.fieldAvg)), rk(r.rank)]; }),
      { foot: ["All putts", "", "", "", sgCell(cat("PUTT")?.value), avgCell(sgf(cat("PUTT")?.fieldAvg)), rk(cat("PUTT")?.rank)] })]));
    if (B?.each?.length) {
      const t = (list, name, putts = true) => table(putts ? [[name, 40, "left"], ["Putts", 15, "right"], ["SG / Rd", 15, "right"], ["Tour", 15, "right"], ["Rank", 15, "right"]] : [[name, 40, "left"], ["SG / Rd", 20, "right"], ["Tour", 20, "right"], ["Rank", 20, "right"]],
        list.map((r) => (putts ? [r.label, String(Math.round(r.shots)), sgCell(r.value), avgCell(sgf(r.fieldAvg)), rk(r.rank)] : [r.label, sgCell(r.value), avgCell(sgf(r.fieldAvg)), rk(r.rank)])));
      body.push(el("div", {}, [lab("By break", "Each break in the data"), t(B.each.slice(0, 6), "Break")]));
      const two = [B.slopes.length ? el("div", {}, [lab("By slope"), t(B.slopes, "Slope", false)]) : null, B.dirs.length ? el("div", {}, [lab("By direction"), t(B.dirs, "Direction", false)]) : null].filter(Boolean);
      if (two.length) body.push(el("div", { class: "yr-two" }, two));
    } else if (P?.rows?.length > 1) {
      body.push(el("div", {}, [lab("Made % by break and distance"), table([["Break", 24, "left"], ...P.labels.map((l) => [l, Math.floor(76 / P.labels.length), "right"])],
        P.rows.map((r) => [breakParts(r.name).label === r.name ? r.name : breakParts(r.name).label, ...r.cells.map((c) => (c ? vsCell(c.def, c.value, c.fieldAvg) : NA))]))]));
    }
    const bestB = B?.dirs?.filter((r) => r.rank).sort((p, q) => p.rank - q.rank || q.value - p.value)[0];
    if (body.length) add({ eyebrow: "Putting", h1: cat("PUTT") ? `${sgf(cat("PUTT").value)} a round on the greens` : "Putting", sub: bestB ? `Best read: ${bestB.label.toLowerCase()}, ${ord(bestB.rank)} on tour.` : "Every putt of the season, by distance and break.", body });
  }

  /* 8 · best and toughest events */
  {
    const ev = [...R.events].sort((p, q) => q.value - p.value);
    if (ev.length >= 2) {
      const top = ev.slice(0, Math.min(6, Math.ceil(ev.length / 2))), low = ev.slice(-Math.min(4, Math.floor(ev.length / 2))).reverse();
      const t = (list, word) => table([["Event", 44, "left"], ["Rounds", 12, "right"], ["SG / Rd", 16, "right"], [word, 28, "right"]], list.map((e) => [`${e.event} · ${longDate(e.date)}`, String(e.rounds), sgCell(e.value), CAT_NAME[(word === "Led by" ? e.best : e.worst)[0]]]));
      const ms = a.numbers;
      add({ eyebrow: "Best and toughest", h1: `Best week: ${ev[0].event}`, sub: `${ev.length} events, best to toughest by strokes gained a round.`, body: [
        cards([card("Best event", sgf(ev[0].value), `${ev[0].event}, ${longDate(ev[0].date)}`, true), ms.streak?.len >= 2 ? card("Best run", `${ms.streak.len} ${a.unit}s`, `In a row gaining strokes, ${longDate(ms.streak.from)} – ${longDate(ms.streak.to)}`) : null, card(`${a.unit === "event" ? "Events" : "Rounds"} gaining`, `${ms.posRounds} of ${ms.n}`, `${Math.round((100 * ms.posRounds) / Math.max(1, ms.n))}% of the season`)].filter(Boolean)),
        el("div", {}, [lab("Best events"), t(top, "Led by")]), el("div", {}, [lab("Toughest events"), t(low, "Cost most")])] });
    }
  }

  /* 9 · by the numbers */
  {
    const PREF = ["scoring", "scramble", "putts", "birdiesRd", "bogeysRd", "eagles", "birdie", "bogey", "threePutt", "ud", "hitGreen", "prox", "parOrBetter", "make", "goodLag"];
    const list = [...(a.basics || []), ...(a.parScoring || []).filter(Boolean)].filter((e) => e && e.value != null && e.key !== "gir" && e.def?.key !== "gir") // (update 1388: no GIR here)
      .sort((p, q) => ((PREF.indexOf(p.key) + 1 || 99) - (PREF.indexOf(q.key) + 1 || 99))).slice(0, 12);
    if (list.length) {
      const better = list.filter((e) => e.fieldAvg != null && e.def.higher != null && (e.def.higher ? e.value > e.fieldAvg : e.value < e.fieldAvg)).length, rated = list.filter((e) => e.fieldAvg != null && e.def.higher != null).length;
      add({ eyebrow: "By the numbers", h1: rated ? `Better than tour average in ${better} of ${rated}` : "By the numbers", sub: `The number in italics under each value is the tour average. Ranks are out of ${a.players} players.`, body: [
        el("div", { class: "yr-grid" }, list.map((e) => el("div", { class: "yr-stat" }, [el("div", { class: "yr-stat-k" }, [el("span", {}, e.def.label), el("span", { class: `rk ${rk(e.rank).cls || ""}`.trim() }, e.rank ? ord(e.rank) : "")]),
          el("div", { class: `yr-stat-v ${vsCls(e.def, e.value, e.fieldAvg)}`.trim() }, stat(e.def, e.value)), el("div", { class: "yr-stat-a" }, stat(e.def, e.fieldAvg))])))] });
    }
  }

  /* 10 · by product */
  {
    const PT = (a.productTable || []).filter((s) => s.rows.length);
    if (PT.length && R.changes.length) { // (update 1388: only when the bag changed)
      const rows = PT.flatMap((s) => s.rows.slice(0, 3).map((r) => { const st0 = r.stats.find(Boolean); return [s.name, r.label, String(r.rounds), sgCell(r.perRound), s.sgNames[0].replace(" / Rd", ""), st0 ? `${st0.def.label}: ${st0.txt || stat(st0.def, st0.v)}` : NA]; })).slice(0, 18);
      add({ eyebrow: "By product", h1: "Club by club", sub: "Every model in the bag this season, with strokes gained a round in its own part of the game.", body: [
        table([["Club", 17, "left"], ["Model", 27, "left"], ["Rounds", 10, "right"], ["SG / Rd", 11, "right"], ["In", 10, "right"], ["Key stat", 25, "right"]], rows)] });
    }
  }

  /* 11 · equipment changes */
  {
    // (the four that moved strokes gained the most, in date order)
    const C = [...R.changes].sort((p, q) => Math.abs(q.after.sg - q.before.sg) - Math.abs(p.after.sg - p.before.sg)).slice(0, 4).sort((p, q) => (Date.parse(p.date) || 0) - (Date.parse(q.date) || 0));
    if (C.length) {
      const blocks = C.slice(0, 4).map((c) => {
        const keys = [...new Set([...c.before.stats, ...c.after.stats].map((s) => s.key))];
        const rowsC = [[`SG ${c.cat || "Total"} / Rd with it`, sgf(c.before.sg), sgf(c.after.sg), sgCell(c.after.sg - c.before.sg)],
          ...keys.slice(0, 5).map((k) => { const b = c.before.stats.find((s) => s.key === k), f = c.after.stats.find((s) => s.key === k), def = (b || f).def;
            const d = b && f ? f.value - b.value : null; return [def.label, b ? stat(def, b.value) : NA, f ? stat(def, f.value) : NA, { t: d == null ? NA : `${d >= 0 ? "+" : "−"}${stat({ ...def, key: "x" }, Math.abs(d)).replace(/^[+−-]/, "")}`, cls: `b ${b && f ? vsCls(def, f.value, b.value) : ""}`.trim() }]; })];
        return el("div", { class: "yr-chg" }, [
          el("div", { class: "yr-chg-l" }, [el("div", { class: "yr-card-k" }, `${c.kind} · ${longDate(c.date)}`), el("div", { class: "yr-chg-t" }, `${c.fromName} → ${c.toName}`),
            el("div", { class: "yr-chg-s" }, `${c.before.rounds} rounds before · ${c.after.rounds} after`),
            el("div", { class: `yr-chg-v ${tone(c.after.sg - c.before.sg >= 0.05 ? 1 : c.after.sg - c.before.sg <= -0.05 ? -1 : 0)}`.trim() }, c.after.sg - c.before.sg >= 0.05 ? `Gained ${(c.after.sg - c.before.sg).toFixed(2)} a round with the new ${c.kind.toLowerCase()}.` : c.after.sg - c.before.sg <= -0.05 ? `Lost ${Math.abs(c.after.sg - c.before.sg).toFixed(2)} a round with the new ${c.kind.toLowerCase()}.` : "About the same a round as before.")]),
          table([["Measure", 40, "left"], ["Before", 20, "right"], ["After", 20, "right"], ["Change", 20, "right"]], rowsC)]);
      });
      add({ eyebrow: "Equipment changes", h1: C.length === 1 ? "One switch, and what it did" : `${C.length} switches, and what they did`, sub: `Each change compares the rounds with the old model against the rounds with the new one.${R.changes.length > C.length ? ` The ${C.length} that moved strokes gained the most, of ${R.changes.length}.` : ""}`, body: [
        el("div", { class: "yr-tl" }, C.slice(0, 4).map((c) => el("span", {}, [el("b", {}, c.kind), ` ${longDate(c.date)}`]))), el("div", { class: "yr-chgs" }, blocks)] });
    }
  }

  /* 12 · Cal's Way */
  {
    const S = calSummary(cal?.holes);
    if (S && S.yes.n && S.no.n) {
      const ex = S.examples.slice(0, 5);
      const body = [cards([card("Plan followed exactly", toPar(S.yes.toPar), `Average to par on ${S.yes.n} holes (${Math.round(S.share * 100)}%).`, true), card("Plan not followed", toPar(S.no.toPar), `Average to par on the other ${S.no.n} holes.`),
        card("What it's worth", S.gap != null ? (S.gap * (S.no.n / Math.max(1, S.all.n / 18))).toFixed(1) : NA, "Strokes a round, had every hole matched the followed-plan average.")]),
      el("div", {}, [lab("By par", "Holes played · average score to par"), table([["Par", 16, "left"], ["Followed", 16, "right"], ["To par", 16, "right"], ["Not followed", 18, "right"], ["To par", 16, "right"], ["Difference", 18, "right"]],
        S.byPar.map((r) => [`Par ${r.par}s`, String(r.yes.n), { t: toPar(r.yes.toPar), cls: "b" }, String(r.no.n), { t: toPar(r.no.toPar), cls: "b" }, { t: r.yes.n && r.no.n ? (r.no.toPar - r.yes.toPar).toFixed(2) : NA, cls: `b ${r.yes.n && r.no.n ? tone(r.no.toPar - r.yes.toPar) : ""}`.trim() }]),
        { foot: ["All holes", String(S.yes.n), { t: toPar(S.yes.toPar), cls: "b" }, String(S.no.n), { t: toPar(S.no.toPar), cls: "b" }, { t: S.gap != null ? S.gap.toFixed(2) : NA, cls: `b ${tone(S.gap)}`.trim() }] })]),
      el("div", { class: "yr-two" }, [card("Birdie or better", `${pct(S.yes.birdie)} vs ${pct(S.no.birdie)}`, "Followed vs not"), card("Bogey or worse", `${pct(S.yes.bogey)} vs ${pct(S.no.bogey)}`, "Followed vs not")])];
      if (ex.length) body.push(el("div", {}, [lab("Hole examples", "Same hole, played both ways · average to par"), table([["Hole", 28, "left"], ["Cal's call", 36, "left"], ["Followed", 18, "right"], ["Not followed", 18, "right"]],
        ex.map((x) => [`${x.course} · ${x.hole} · Par ${x.par}`, x.call, { t: `${x.yes.n} · ${toPar(x.yes.toPar)}`, cls: "b" }, { t: `${x.no.n} · ${toPar(x.no.toPar)}`, cls: "b" }]))]));
      add({ eyebrow: "Following Cal’s Way", h1: S.gap != null && S.gap > 0 ? `Cal’s way: ${S.gap.toFixed(2)} a hole better` : "Cal’s Way, followed or not",
        sub: "A hole counts as followed only when every Cal call that applied was met: the tee shot in Cal’s aim (and out of the avoid), the lay-up spot, and a missed green in the best miss.", body });
    }
  }

  /* 13 · next season */
  {
    const cost = (a.focus || []).slice(0, 3), keep = [...(a.eliteAll || []), ...(a.strong || [])].filter((x, i, arr) => arr.findIndex((y) => y.title === x.title) === i).slice(0, 3);
    const yoy = a.numbers.yoy;
    const body = [];
    if (cost.length) body.push(el("div", { class: "yr-pri" }, cost.map((f, i) => el("div", { class: "yr-pri-r" }, [el("div", { class: "yr-pri-n" }, String(i + 1).padStart(2, "0")), el("div", {}, [el("div", { class: "yr-pri-t" }, f.title), el("p", {}, String(f.detail || "").split("\n").join(" "))])]))));
    if (keep.length) body.push(el("div", {}, [lab("Keep doing"), table([["Strength", 40, "left"], ["This season", 60, "left"]], keep.map((x) => [x.title, String(x.text || "").split("\n").join(" ")]))]));
    if (yoy?.nPrev) body.push(el("div", {}, [lab(`${yoy.lastY} against ${yoy.thisY}`, `${yoy.nPrev} and ${yoy.nNow} rounds`), table([["Strokes gained / Rd", 40, "left"], [yoy.lastY, 20, "right"], [yoy.thisY, 20, "right"], ["Change", 20, "right"]],
      yoy.rows.map((r) => [r.name, { t: sgf(r.prev), cls: tone(r.prev) || null }, sgCell(r.now), r.now != null && r.prev != null ? sgCell(r.now - r.prev) : NA]))]));
    if (body.length) add({ eyebrow: "Looking ahead", h1: `${["The", "One", "Two", "Three"][cost.length] || "The"} thing${cost.length === 1 ? "" : "s"} for ${Number(R.year) + 1}`, sub: "Where the most strokes are still going, and what to keep.", body });
  }
  return out;
}

/* ------------------------------------------------ the page ------------------------------------------------ */
const ensureFont = () => { if (document.querySelector("link[data-yr-font]")) return; document.head.appendChild(el("link", { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&display=swap", dataset: { yrFont: "1" } })); };
function fit(doc) {
  const k = Math.min(1, (doc.clientWidth || 816) / 816);
  doc.style.setProperty("--k", String(k));
}
function savePdf(doc, name) {
  document.getElementById("yr-print")?.remove();
  const box = el("div", { id: "yr-print" }, [...doc.querySelectorAll(".yr-page")].map((p) => p.cloneNode(true)));
  document.body.appendChild(box);
  const old = document.title; document.title = name;
  document.documentElement.classList.add("yr-printing");
  const done = () => { box.remove(); document.title = old; document.documentElement.classList.remove("yr-printing"); window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done);
  setTimeout(() => window.print(), 50);
}

export async function render(main) {
  const st = getState();
  if (!st.isAdmin) { mount(main, el("section", { class: "panel" }, [el("h1", {}, "Year-End Recap"), el("p", { class: "muted" }, "The Year-End Recap is for the admin.")])); return; }
  ensureFont();
  const ctl = el("section", { class: "panel yr-ctl" }), status = el("p", { class: "muted small", role: "status" }), doc = el("div", { class: "yr-doc" });
  mount(main, [el("header", { class: "page-head" }, [el("p", { class: "eyebrow" }, "Reports"), el("h1", {}, "Year-End Recap"),
    el("p", { class: "muted" }, "A player's season as a premium recap, from their data on the site. Pick the player and the season, then present it full screen or save it as a PDF to hand over.")]), ctl, status, doc]);
  const ro = new ResizeObserver(() => fit(doc)); ro.observe(doc);
  let alive = true; window.addEventListener("hashchange", () => { alive = false; ro.disconnect(); }, { once: true });

  mount(ctl, el("p", { class: "muted" }, "Loading players…"));
  let pool = [];
  try { pool = [...(await (await import("../store.js")).adminAllClients()).labels].map(([k, l]) => [k, plainName(l)]).sort((p, q) => String(p[1]).localeCompare(String(q[1]))); } catch { /* none */ }
  if (!alive) return;
  let who = null, data = null, year = null, tour = null, tok = 0;
  const q = el("input", { type: "search", class: "yr-q", placeholder: "Search players…", autocomplete: "off", "aria-label": "Search players" });
  const list = el("div", { class: "yr-list" }), opts = el("div", { class: "yr-opts" });
  const drawList = () => { const t = q.value.trim().toLowerCase(); const rows = pool.filter(([, l]) => !t || String(l).toLowerCase().includes(t)).slice(0, 40);
    mount(list, rows.length ? rows.map(([k, l]) => el("button", { type: "button", class: `chip${who?.key === k ? " on" : ""}`, "aria-pressed": String(who?.key === k), onClick: () => choose(k, l) }, l)) : el("p", { class: "muted small" }, pool.length ? "No players by that name." : "No players to pick from.")); };
  q.addEventListener("input", drawList);
  mount(ctl, [el("h2", {}, "Player"), q, list, opts]);
  drawList();

  async function choose(key, label) {
    who = { key, label }; data = null; year = null; tour = null; drawList(); mount(doc, null); mount(opts, null);
    const my = ++tok;
    status.textContent = "Loading the rounds…";
    try { data = await loadRecapData(key, label, (s) => { if (my === tok) status.textContent = s; }); } catch (err) { console.error(err); data = null; }
    if (!alive || my !== tok) return;
    if (!data?.years?.length) { status.textContent = `No strokes-gained rounds for ${label}.`; return; }
    status.textContent = "";
    year = data.years[0]; tour = toursIn(data, year)[0]?.tour ?? null;
    drawOpts();
  }
  function drawOpts() {
    const tours = toursIn(data, year);
    const go = el("button", { type: "button", class: "btn" }, "Build the recap");
    go.addEventListener("click", build);
    mount(opts, [el("h2", {}, "Season"), el("div", { class: "yr-chips" }, data.years.map((y) => el("button", { type: "button", class: `chip${y === year ? " on" : ""}`, "aria-pressed": String(y === year), onClick: () => { year = y; tour = toursIn(data, y)[0]?.tour ?? null; drawOpts(); } }, y))),
      el("h2", {}, "Tour"), el("div", { class: "yr-chips" }, [...tours.map((t) => el("button", { type: "button", class: `chip${t.tour === tour ? " on" : ""}`, "aria-pressed": String(t.tour === tour), onClick: () => { tour = t.tour; drawOpts(); } }, `${tourLabel(t.tour)} · ${t.rounds} rds`)),
        tours.length > 1 ? el("button", { type: "button", class: `chip${tour == null ? " on" : ""}`, "aria-pressed": String(tour == null), onClick: () => { tour = null; drawOpts(); } }, "All tours") : null]),
      el("div", { class: "yr-actions" }, [go])]);
  }
  async function build() {
    const my = ++tok, me = who;
    mount(doc, null);
    status.textContent = "Working out the season…";
    await new Promise((r) => setTimeout(r, 30));
    let R = null;
    try { R = buildRecap(data, { year, tour }); } catch (err) { console.error(err); }
    if (!alive || my !== tok) return;
    if (!R) { status.textContent = `No rounds for ${me.label} in ${year}${tour != null ? ` on ${tourLabel(tour)}` : ""}.`; return; }
    let cal = null;
    try { cal = await calPlan(me.key, year, (s) => { if (my === tok) status.textContent = s; }); } catch (err) { console.warn("Cal's Way", err); }
    if (!alive || my !== tok) return;
    const ps = pages(R, cal);
    const save = el("button", { type: "button", class: "btn" }, "Save as PDF");
    const name = `${String(me.label).replace(/[^\w -]/g, "")} ${year} year-end recap`;
    save.addEventListener("click", () => savePdf(doc, name));
    /* (update 1437) Present: the season as a full-screen presentation to walk the player through (views/recapDeck.js) */
    const present = el("button", { type: "button", class: "btn yr-present" }, "\u25b6 Present");
    let extras = null; /* (update 1438) the rest of the site's data on the player (results, contention, career, bag, practice, goals, schedule): loaded once, on the first Present */
    present.addEventListener("click", async () => { present.disabled = true; const txt = present.textContent;
      try { const D = await import("./recapDeck.js");
        if (!extras) { present.textContent = "Loading\u2026"; try { extras = await (await import("../recapExtra.js")).deckExtras(data, R, me, (st0) => { if (my === tok) status.textContent = st0; }); } catch (err) { console.warn("recap extras", err); extras = {}; } status.textContent = ""; }
        if (!alive || my !== tok) return;
        D.presentDeck(R, cal, { X: extras, onPrint: (stage) => D.printDeck(stage, `${String(me.label).replace(/[^\w -]/g, "")} ${year} season presentation`) }); }
      catch (err) { console.error(err); status.textContent = "The presentation couldn\u2019t open."; } finally { present.disabled = false; present.textContent = txt; } });
    status.textContent = "";
    mount(doc, [el("div", { class: "yr-bar-top" }, [el("span", { class: "muted small" }, `${ps.length} pages${cal?.holes?.length ? "" : " · no Cal’s Way page: no course maps with this player’s shots this season"}`), el("span", { class: "yr-bar-btns" }, [present, save])]), ...ps]);
    fit(doc);
  }
}
