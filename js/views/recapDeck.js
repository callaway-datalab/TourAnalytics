// (update 1437) Year-End Recap · Present: the season as a full-screen presentation to walk a player through, one idea a
// slide. The story runs the way the conversation should: the season's number, the form, the four parts of the game, the
// weapons, the best week and the moments (they feel good first); then where the next strokes are, each with what it's worth
// over a season and the plan for it (a practice session and an equipment option, from their own numbers); then the bag,
// Cal's Way and the plan for next season. Arrow keys, a tap or a swipe move through it; N shows talking points; F goes full
// screen. Everything comes from the recap already built (yearRecap.js): nothing is fetched here.
import { el } from "../ui.js";
import { plainName } from "../names.js";
import { fmtStat } from "../sg.js";
import { CAT_NAME, calSummary } from "../yearRecap.js";

/* ------------------------------------------------ formatting ------------------------------------------------ */
const NA = "—";
const sgf = (v) => (v == null || !Number.isFinite(v) ? NA : Math.abs(v) < 0.005 ? "0.00" : `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`);
const ord = (n) => { if (!n) return NA; const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"; return `${n}${s}`; };
const toPar = (v) => (v == null || !Number.isFinite(v) ? NA : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(2)}`);
const day = (d) => { const t = Date.parse(d); return Number.isFinite(t) ? new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""; };
const pctile = (rank, of) => (rank && of > 1 ? Math.round(100 * (1 - (rank - 1) / (of - 1))) : null);
const first = (name) => plainName(name).split(/\s+/)[0] || plainName(name);
const tourLabel = (t) => (t == null ? "every tour" : t || "tour");
const CAT_SHORT = { OTT: "Off the tee", APP: "Approach", ARG: "Around the green", PUTT: "Putting" };
// a strength or focus item's name: a whole part of the game by its plain name ("Putting", not "SG: Putting")
const nice = (x) => (x.kind === "category" && CAT_SHORT[x.cat] ? CAT_SHORT[x.cat] : String(x.title || "").replace(/^Slipping: /, "").replace(/^SG:\s*/, ""));
const NS = "http://www.w3.org/2000/svg";
const sv = (tag, attrs = {}, kids = []) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v); for (const c of [].concat(kids)) if (c != null) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); return n; };

/* ------------------------------------------------ building blocks ------------------------------------------------ */
// a number that counts up when its slide comes in: fmt "sg" (+1.23), "int", "pct" (98%), "ord" (4th), "par" (−0.12), "x1" (12.3)
const num = (v, fmt = "sg", cls = "") => {
  const txt = fmtN(v, fmt);
  return el("span", { class: `rd-num ${cls}`.trim(), dataset: Number.isFinite(v) ? { to: String(v), fmt } : {} }, txt);
};
function fmtN(v, fmt) {
  if (v == null || !Number.isFinite(v)) return NA;
  if (fmt === "sg") return sgf(v);
  if (fmt === "int") return String(Math.round(v));
  if (fmt === "pct") return `${Math.round(v)}%`;
  if (fmt === "ord") return ord(Math.max(1, Math.round(v)));
  if (fmt === "par") return toPar(v);
  if (fmt === "x1") return (Math.round(v * 10) / 10).toFixed(1);
  return String(v);
}
const kick = (t) => el("div", { class: "rd-kick" }, t);
const tone = (v) => (v == null ? "" : v >= 0.005 ? "up" : v <= -0.005 ? "dn" : "");
// the order an element comes in on its slide (CSS staggers by --i)
const A = (i, node) => { node.style.setProperty("--i", String(i)); node.classList.add("rd-a"); return node; };

/* ------------------------------------------------ prescriptions ------------------------------------------------ */
// What to do about a part of the game that costs strokes: one practice session and one equipment option, from the player's
// own numbers where the data has them (driver launch and spin against the tour, the miss side, the weakest putting read).
function prescribe(f, R) {
  const a = R.a, txt = `${f.title || ""} ${f.label || ""}`, lo = txt.toLowerCase();
  const d = Number((String(f.label || f.title || "").match(/\d+/) || [])[0]) || null;
  const di = a.teeSplit ? (a.teeRows || []).indexOf("Driver") : -1;
  const drv = (k) => { const g = (a.teeGrid || []).find((x) => x.key === k); return g ? (di >= 0 && g.cells[di]) || g.all : null; };
  if (f.kind === "product") return {
    practice: { t: "Head-to-head session", p: `Hit the ${f.title} against a backup option from the same spots, 10 balls each, and keep the score: proximity or fairways, whichever the club is for.` },
    gear: { t: "Fitting: test alternatives", p: `The ${f.title} lost ${(f.lost || 0).toFixed(2)} a round this season. Put two or three options on a launch monitor and on the course before committing.` } };
  if (f.cat === "OTT") {
    const ms = a.missSplit, side = ms && Math.abs(ms.pL - 50) >= 10 ? (ms.pL > 50 ? `left (${Math.round(ms.pL)}%)` : `right (${100 - Math.round(ms.pL)}%)`) : null;
    const sp = drv("backSpin"), la = drv("launchAngle"), bs = drv("ballSpeed"), gear = [];
    if (sp?.value != null && sp.fieldAvg != null && sp.value > sp.fieldAvg * 1.08) gear.push(`Spin is ${Math.round(sp.value - sp.fieldAvg).toLocaleString("en-US")} rpm above the tour average: test a lower-spin head or shaft for more roll-out.`);
    else if (sp?.value != null && sp.fieldAvg != null && sp.value < sp.fieldAvg * 0.85) gear.push(`Spin is ${Math.round(sp.fieldAvg - sp.value).toLocaleString("en-US")} rpm under the tour average: a touch more spin keeps the ball in the air and on line.`);
    if (la?.value != null && la.fieldAvg != null && la.value < la.fieldAvg - 1) gear.push(`Launch is ${(la.fieldAvg - la.value).toFixed(1)}° under the tour: more loft or a higher-launching shaft.`);
    else if (la?.value != null && la.fieldAvg != null && la.value > la.fieldAvg + 1.5) gear.push(`Launch is ${(la.value - la.fieldAvg).toFixed(1)}° above the tour: a little less loft for a more penetrating flight.`);
    if (!gear.length && bs?.value != null && bs.fieldAvg != null && bs.value < bs.fieldAvg - 2) gear.push(`Ball speed is ${(bs.fieldAvg - bs.value).toFixed(1)} mph under the tour: check strike location and a shaft build for more speed.`);
    return {
      practice: { t: "Fairway gates", p: `14 drives a session into a 30-yard "fairway" between two flags; score every ball that finishes inside.${side ? ` Most misses go ${side}, so start every ball on the opposite edge.` : " Track which side each miss goes."}` },
      gear: { t: "Driver fitting", p: gear[0] || "A launch and spin check on the driver: make sure the head, loft and shaft still fit the swing they have now." } };
  }
  if (f.cat === "APP") {
    const where = d ? `${d}${/ft|feet/.test(lo) ? " ft" : " yds"}` : "that distance";
    return {
      practice: { t: `Proximity ladder from ${where}`, p: "Three targets, 10 balls each, and log every finish. Beat the session's average each week: it's the tour's proximity from there that sets the bar." },
      gear: d && d <= 125 ? { t: "Wedge gapping", p: "Make sure there's a club for every 10–12 yards from 100 to 150, with lofts checked: a gap here leaves half shots." }
        : d && d > 175 ? { t: "Long-game gap", p: "Test a hybrid or utility iron against the long irons for a higher, softer-landing approach that holds the green." }
        : { t: "Iron fitting", p: "Lofts, lies and gapping on the mid irons, and spin consistency on a launch monitor: tighter dispersion from here is strokes." } };
  }
  if (f.cat === "ARG") {
    const sand = /bunker|sand/.test(lo), rough = /rough/.test(lo);
    return {
      practice: sand ? { t: "Bunker circle", p: "20 shots from different lies around one hole, scored as up-and-downs: one point in, half inside 6 ft." }
        : rough ? { t: "Rough up-and-down game", p: "Nine spots in the rough around the green, par 2 each. Play it to beat their best score, twice a week." }
        : { t: "Up-and-down challenge", p: "Nine spots around the green (tight, rough, sand, up and downhill), par 2 each. Keep the score week to week." },
      gear: sand ? { t: "Sand wedge with more bounce", p: "A wider sole or more bounce out of the bunker; test it from the lies that cost the most." }
        : { t: "Wedge grind and bounce fitting", p: "Matched to their turf and technique, and check the grooves: a wedge loses spin after about 75 rounds." } };
  }
  if (f.cat === "PUTT") {
    const shortP = (d != null && d <= 10 && /ft|feet|'/.test(lo)) || /^<|3-5|5-10|<\s?5|inside/.test(String(f.label || "").toLowerCase());
    const dirs = R.breaks?.dirs?.filter((r) => r.value != null) || [], weak = dirs.length > 1 ? [...dirs].sort((p, q) => p.value - q.value)[0] : null;
    return {
      practice: shortP ? { t: "Make circle", p: `Balls at 3, 6 and 9 ft around the hole: 50 in a row from 3 ft before moving out.${weak ? ` Weakest read: ${weak.label.toLowerCase()}. Spend half of each session there.` : ""}` }
        : { t: "Lag ladder", p: `30, 40 and 50 ft, and every putt has to finish inside 3 ft. Count the three-putts it would have been.${weak ? ` Weakest read: ${weak.label.toLowerCase()}.` : ""}` },
      gear: { t: "Putter fitting", p: shortP ? "Loft, lie, length and alignment checked on a putting capture system: start line is most of the short putts." : "Weighting and face insert for speed control on long putts, with loft and length checked on a putting capture system." } };
  }
  return { practice: { t: "Back to basics", p: "One focused session a week on this part of the game, scored, so the next review shows the change." }, gear: null };
}

/* ------------------------------------------------ the slides ------------------------------------------------ */
// each slide: { cls, body: [nodes], notes: "talking points" }
function slides(R, cal) {
  const { a } = R, name = plainName(a.me.label), fn = first(a.me.label), year = Number(R.year) || R.year, next = Number(R.year) + 1;
  const out = [];
  const byVal = [...a.byCat].filter((c) => c.value != null).sort((p, q) => q.value - p.value);
  const best = byVal[0];
  const ev = [...R.events].sort((p, q) => q.value - p.value);
  const evN = new Set(R.events.map((e) => e.event)).size;
  const O = a.overall, P = pctile(O.rank, O.of);
  // a strength's or focus item's numbers (a part of the game, or a skill inside it)
  const numbersOf = (x) => { if (x.kind === "category") { const c = a.byCat.find((b) => b.cat === x.cat); return c ? { value: c.value, fieldAvg: c.fieldAvg, rank: c.rank, of: c.of } : {}; }
    const g = (a.groups || []).find((y) => y.title === x.title && y.cat === x.cat); return g ? { value: g.perRound, fieldAvg: g.fieldAvg, rank: g.rank, of: g.of, shots: g.shots } : {}; };

  /* 1 · title */
  out.push({ cls: "rd-cover", body: [
    sv("svg", { class: "rd-rings", viewBox: "0 0 1600 900", "aria-hidden": "true" }, [520, 400, 280, 160].map((r, i) => sv("circle", { cx: 1240, cy: 450, r, class: `rd-ring r${i}` }))),
    A(0, kick(`${tourLabel(R.tour)} · ${evN} event${evN === 1 ? "" : "s"} · ${R.rounds} rounds`)),
    A(1, el("div", { class: "rd-cv-year" }, String(year))),
    A(2, el("h1", { class: "rd-cv-name" }, name)),
    A(3, el("div", { class: "rd-cv-sub" }, "The season in review")),
  ], notes: `Set the tone: this is ${fn}'s season, told by every shot. ${R.rounds} rounds, ${evN} events, ${day(R.from)} to ${day(R.to)}. We'll start with what went right, then where the next strokes are, then the plan.` });

  /* 2 · the number */
  out.push({ cls: "rd-hero", body: [
    A(0, kick("Strokes gained a round, against the tour")),
    A(1, el("div", { class: `rd-mega ${tone(O.value)}` }, num(O.value, "sg"))),
    O.rank ? A(2, el("div", { class: "rd-rankline" }, [num(O.rank, "ord", "gold"), el("span", {}, ` of ${O.of} players`), P != null ? el("b", { class: "rd-pill" }, `Better than ${P}% of the tour`) : null])) : null,
    O.rank && O.of > 1 ? A(3, el("div", { class: "rd-meter" }, [el("div", { class: "rd-meter-track" }, el("i", { style: `--w:${P}%` })), el("div", { class: "rd-meter-dot", style: `--w:${P}%` }),
      el("div", { class: "rd-meter-lab" }, [el("span", {}, "Last"), el("span", {}, "Tour median"), el("span", {}, "Best")])])) : null,
  ], notes: `The headline: ${sgf(O.value)} strokes a round better than the tour average${O.rank ? `, ${ord(O.rank)} of ${O.of}` : ""}. Over ${R.rounds} rounds that's about ${Math.abs(O.value * R.rounds).toFixed(0)} strokes ${O.value >= 0 ? "gained" : "given up"} on the field.` });

  /* 3 · form */
  if (R.rolling.length >= 2) {
    const roll = R.rolling, vs = roll.map((p) => p.value), lo = Math.min(0, ...vs), hi = Math.max(0, ...vs), pad = (hi - lo) * 0.15 || 0.5, y0 = lo - pad, y1 = hi + pad;
    const W = 1300, H = 360, X = (i) => (i * W) / (roll.length - 1), Y = (v) => ((y1 - v) / (y1 - y0)) * H;
    const d = roll.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(p.value).toFixed(1)}`).join(" ");
    const pk = vs.indexOf(Math.max(...vs)), last = vs.at(-1);
    const st = a.numbers.streak;
    out.push({ cls: "rd-form", body: [
      A(0, kick(`Season form · rolling ${R.win}-${a.unit} average`)),
      A(1, el("h2", { class: "rd-h" }, last >= vs[0] ? "Finished stronger than it started" : `Peaked at ${sgf(vs[pk])}`)),
      A(2, sv("svg", { class: "rd-chart", viewBox: `-20 -30 ${W + 40} ${H + 70}`, role: "img", "aria-label": `Rolling strokes gained from ${sgf(vs[0])} to ${sgf(last)}, peak ${sgf(vs[pk])}` }, [
        sv("line", { x1: 0, x2: W, y1: Y(0), y2: Y(0), class: "rd-zero" }), sv("text", { x: W, y: Y(0) - 10, "text-anchor": "end", class: "rd-ax" }, "Tour average"),
        sv("path", { d: `${d} L${W},${Y(0)} L0,${Y(0)} Z`, class: "rd-area" }),
        sv("path", { d, class: "rd-line", pathLength: "1" }),
        sv("circle", { cx: X(pk), cy: Y(vs[pk]), r: 11, class: "rd-peak" }),
        sv("text", { x: Math.min(W - 10, Math.max(10, X(pk))), y: Y(vs[pk]) - 24, "text-anchor": X(pk) > W - 160 ? "end" : X(pk) < 160 ? "start" : "middle", class: "rd-peak-t" }, `Peak ${sgf(vs[pk])} · ${day(roll[pk].date)}`),
        sv("text", { x: 0, y: H + 40, class: "rd-ax" }, day(roll[0].date)), sv("text", { x: W, y: H + 40, "text-anchor": "end", class: "rd-ax" }, day(roll.at(-1).date))])),
      st?.len >= 3 ? A(3, el("div", { class: "rd-foot" }, `Longest run: ${st.len} ${a.unit}s in a row gaining strokes, ${day(st.from)} – ${day(st.to)}`)) : null,
    ], notes: `Walk the line: where it started, the peak around ${day(roll[pk].date)}, and where it finished (${sgf(last)}). Ask what was working at the peak: practice, equipment, routine.` });
  }

  /* 4 · the four parts of the game */
  {
    const mx = Math.max(0.3, ...a.byCat.map((c) => Math.abs(c.value || 0)), ...a.byCat.map((c) => Math.abs(c.fieldAvg || 0)));
    out.push({ cls: "rd-pillars", body: [
      A(0, kick("The four parts of the game")),
      A(1, el("h2", { class: "rd-h" }, best ? `${CAT_SHORT[best.cat] || best.name} carried the season` : "Where the strokes came from")),
      el("div", { class: "rd-cols" }, a.byCat.map((c, i) => { const h = Math.round((50 * Math.abs(c.value || 0)) / mx);
        return A(2 + i, el("div", { class: `rd-col ${tone(c.value)}` }, [
          el("div", { class: "rd-col-v" }, num(c.value, "sg")),
          el("div", { class: "rd-col-bar" }, [el("i", { style: `--h:${h}%` }), el("b", { class: "rd-col-zero" })]),
          el("div", { class: "rd-col-n" }, CAT_SHORT[c.cat] || c.name),
          el("div", { class: "rd-col-r" }, c.rank ? `${ord(c.rank)} of ${c.of}` : "")])); })),
    ], notes: a.byCat.map((c) => `${c.name}: ${sgf(c.value)}${c.rank ? ` (${ord(c.rank)})` : ""}`).join(" · ") });
  }

  /* 5 · the weapons */
  {
    const eliteT = new Set((a.eliteAll || []).map((x) => x.title));
    const list = [...(a.eliteAll || []), ...(a.strong || [])].filter((x, i, arr) => arr.findIndex((y) => y.title === x.title) === i).slice(0, 3);
    if (list.length) out.push({ cls: "rd-weapons", body: [
      A(0, kick("The weapons")),
      A(1, el("h2", { class: "rd-h" }, list.length === 1 ? "The shot the tour fears" : `${["", "One", "Two", "Three"][list.length]} shots that beat the tour`)),
      el("div", { class: "rd-cards" }, list.map((x, i) => { const n = numbersOf(x), gap = n.value != null && n.fieldAvg != null ? n.value - n.fieldAvg : x.score;
        return A(2 + i, el("div", { class: "rd-card" }, [
          eliteT.has(x.title) ? el("div", { class: "rd-badge" }, "Top 10% on tour") : el("div", { class: "rd-badge soft" }, x.kind === "category" ? "Part of the game" : CAT_SHORT[x.cat] || "Strength"),
          el("div", { class: "rd-card-t" }, nice(x)),
          el("div", { class: "rd-card-v up" }, num(gap, "sg")),
          el("div", { class: "rd-card-s" }, "strokes a round over the tour average"),
          n.rank ? el("div", { class: "rd-card-r" }, [num(n.rank, "ord", "gold"), ` of ${n.of}`]) : null])); })),
    ], notes: `Celebrate these. ${list.map(nice).join(", ")}. These are the shots to lean on under pressure, and to protect in any equipment change.` });
  }

  /* 6 · the best week */
  if (ev.length >= 2) {
    const e = ev[0];
    out.push({ cls: "rd-week", body: [
      A(0, kick("Best week of the season")),
      A(1, el("h2", { class: "rd-h xl" }, e.event || day(e.date))),
      A(2, el("div", { class: "rd-week-row" }, [
        el("div", {}, [el("div", { class: "rd-big up" }, num(e.value, "sg")), el("div", { class: "rd-cap" }, "strokes gained a round")]),
        el("div", {}, [el("div", { class: "rd-big" }, num(e.rounds, "int")), el("div", { class: "rd-cap" }, `round${e.rounds === 1 ? "" : "s"} · ${day(e.date)}`)]),
        e.best ? el("div", {}, [el("div", { class: "rd-big gold" }, CAT_SHORT[e.best[0]] || CAT_NAME[e.best[0]]), el("div", { class: "rd-cap" }, `led the way at ${sgf(e.best[1])} a round`)]) : null])),
      ev.length >= 3 ? A(3, el("div", { class: "rd-foot" }, `Next best: ${ev.slice(1, 3).map((x) => `${x.event} (${sgf(x.value)})`).join(" · ")}`)) : null,
    ], notes: `Relive it. What did the week look like: preparation, the course, the bag? ${e.best ? `${CAT_NAME[e.best[0]]} led it.` : ""} That's the blueprint we want more of.` });
  }

  /* 7 · moments */
  {
    const tiles = [];
    const ms = a.numbers;
    if (ms.n) tiles.push({ v: ms.posRounds, f: "int", k: `${ms.unit === "event" ? "events" : "rounds"} gaining strokes`, s: `of ${ms.n} (${Math.round((100 * ms.posRounds) / ms.n)}%)` });
    if (ms.streak?.len >= 2) tiles.push({ v: ms.streak.len, f: "int", k: `${a.unit}s in a row gaining`, s: `${day(ms.streak.from)} – ${day(ms.streak.to)}` });
    const tot = ms.yoy?.rows?.[0];
    if (tot && tot.prev != null && tot.now != null && tot.now > tot.prev) tiles.push({ v: tot.now - tot.prev, f: "sg", k: `better than ${ms.yoy.lastY}`, s: "strokes gained a round" });
    const stats = [...(a.basics || []), ...(a.parScoring || []).filter(Boolean)].filter((e) => e && e.value != null && e.rank && e.def?.higher != null && e.fieldAvg != null && (e.def.higher ? e.value > e.fieldAvg : e.value < e.fieldAvg))
      .filter((e, i, arr) => arr.findIndex((y) => y.def.label === e.def.label) === i).sort((p, q) => p.rank / (p.of || 1) - q.rank / (q.of || 1));
    for (const e of stats) { if (tiles.length >= 6) break; tiles.push({ txt: fmtStat(e.def, e.value), k: e.def.label, s: `${ord(e.rank)} on tour · tour ${fmtStat(e.def, e.fieldAvg)}` }); }
    for (const r of a.rising || []) { if (tiles.length >= 6) break; tiles.push({ txt: "↗", k: r.title, s: String(r.text || "").split(".")[0] }); }
    if (tiles.length >= 3) out.push({ cls: "rd-moments", body: [
      A(0, kick("By the numbers")),
      A(1, el("h2", { class: "rd-h" }, "The season's highlight reel")),
      el("div", { class: `rd-tiles n${Math.min(6, tiles.length)}` }, tiles.slice(0, 6).map((t, i) => A(2 + i, el("div", { class: "rd-tile" }, [
        el("div", { class: "rd-tile-v" }, t.txt != null ? t.txt : num(t.v, t.f)), el("div", { class: "rd-tile-k" }, t.k), el("div", { class: "rd-tile-s" }, t.s)])))),
    ], notes: "Let these land. Every one of them is better than the tour average." });
  }

  /* 8 · the turn */
  const focus = (a.focus || []).slice(0, 3);
  if (focus.length) {
    // strokes on the table: the biggest gap in each part of the game (a part and a skill inside it aren't counted twice)
    const perCat = new Map(); for (const f of a.focus || []) { const k = f.cat || f.title; perCat.set(k, Math.max(perCat.get(k) || 0, f.lost || 0)); }
    const table = [...perCat.values()].reduce((s, v) => s + v, 0) * R.rounds;
    out.push({ cls: "rd-turn", body: [
      A(0, kick(`Now: ${next}`)),
      A(1, el("h2", { class: "rd-h xl" }, "Where the next strokes are")),
      A(2, el("div", { class: "rd-turn-n" }, [num(table, "int", "gold"), el("span", {}, "strokes left on the table this season")])),
      A(3, el("div", { class: "rd-foot" }, `Against the tour average, over ${R.rounds} rounds. Here's where they are, and the plan for each.`)),
    ], notes: `Shift gears, positively: the good news is it's specific and fixable. About ${Math.round(table)} strokes over the season against the tour average, in ${focus.length} place${focus.length === 1 ? "" : "s"}.` });
  }

  /* 9 · each opportunity */
  focus.forEach((f, i) => {
    const n = numbersOf(f), rx = prescribe(f, R), worth = (f.lost || 0) * R.rounds;
    const mx = Math.max(0.2, Math.abs(n.value ?? 0), Math.abs(n.fieldAvg ?? 0));
    const bar = (label, v, cls) => el("div", { class: `rd-vs-r ${cls}` }, [el("span", { class: "rd-vs-l" }, label), el("div", { class: "rd-vs-t" }, el("i", { class: v < 0 ? "neg" : "", style: `--w:${Math.round((48 * Math.abs(v ?? 0)) / mx)}%` })), el("b", {}, sgf(v))]);
    out.push({ cls: "rd-opp", body: [
      A(0, kick(`Opportunity ${i + 1} of ${focus.length}${f.cat ? ` · ${CAT_SHORT[f.cat]}` : ""}`)),
      A(1, el("h2", { class: "rd-h" }, nice(f))),
      el("div", { class: "rd-opp-grid" }, [
        A(2, el("div", { class: "rd-opp-l" }, [
          el("div", { class: "rd-opp-worth" }, [num(worth, "x1", "dn"), el("span", {}, `strokes a season · ${(f.lost || 0).toFixed(2)} a round`)]),
          n.value != null ? el("div", { class: "rd-vs" }, [bar(fn, n.value, "me"), n.fieldAvg != null ? bar("Tour avg", n.fieldAvg, "tour") : null]) : el("p", { class: "rd-p" }, String(f.detail || "").split("\n").join(" ")),
          n.rank ? el("div", { class: "rd-opp-rank" }, `${ord(n.rank)} of ${n.of} on tour${n.shots ? ` · ${Math.round(n.shots)} shots` : ""}`) : null])),
        el("div", { class: "rd-rx" }, [
          A(3, el("div", { class: "rd-rx-c" }, [el("div", { class: "rd-rx-k" }, "Practice"), el("div", { class: "rd-rx-t" }, rx.practice.t), el("p", {}, rx.practice.p)])),
          rx.gear ? A(4, el("div", { class: "rd-rx-c gear" }, [el("div", { class: "rd-rx-k" }, "Equipment"), el("div", { class: "rd-rx-t" }, rx.gear.t), el("p", {}, rx.gear.p)])) : null])]),
    ], notes: `${nice(f)}: ${(f.lost || 0).toFixed(2)} a round below the tour, about ${worth.toFixed(1)} strokes over the season. Plan: ${rx.practice.t}${rx.gear ? `, and ${rx.gear.t.toLowerCase()}` : ""}. Ask how they see it before giving the answer.` });
  });

  /* 10 · the bag */
  {
    const ch = R.changes.map((c) => ({ ...c, d: c.after.sg - c.before.sg })).filter((c) => Math.abs(c.d) >= 0.05).sort((p, q) => q.d - p.d).slice(0, 4);
    const di = a.teeSplit ? (a.teeRows || []).indexOf("Driver") : -1;
    const drv = (k) => { const g = (a.teeGrid || []).find((x) => x.key === k), c = g ? (di >= 0 && g.cells[di]) || g.all : null; return c ? { ...c, def: g.def } : null; };
    const win = ["ballSpeed", "launchAngle", "backSpin", "drive"].map((k) => drv(k)).filter((e) => e?.value != null && e.fieldAvg != null);
    if (ch.length || win.length >= 2) out.push({ cls: "rd-bag", body: [
      A(0, kick("The bag")),
      A(1, el("h2", { class: "rd-h" }, ch.some((c) => c.d > 0) ? "The switches that paid off" : "The numbers behind the bag")),
      ch.length ? el("div", { class: "rd-chg" }, ch.map((c, i) => A(2 + i, el("div", { class: `rd-chg-r ${c.d > 0 ? "up" : "dn"}` }, [
        el("div", { class: "rd-chg-k" }, `${c.kind} · ${day(c.date)}`), el("div", { class: "rd-chg-t" }, [el("span", {}, c.fromName), el("b", {}, " → "), el("span", {}, c.toName)]),
        el("div", { class: "rd-chg-v" }, [num(c.d, "sg"), el("span", {}, c.d > 0 ? "a round since the switch" : "a round: worth a second look")])])))) : null,
      win.length >= 2 ? A(2 + ch.length, el("div", { class: "rd-win" }, [el("div", { class: "rd-win-k" }, di >= 0 ? "Driver against the tour" : "Off the tee against the tour"),
        el("div", { class: "rd-win-g" }, win.map((e) => el("div", { class: "rd-win-c" }, [el("div", { class: "rd-win-l" }, e.def.label), el("div", { class: "rd-win-v" }, fmtStat(e.def, e.value)), el("div", { class: "rd-win-a" }, `Tour ${fmtStat(e.def, e.fieldAvg)}`)])))])) : null,
    ], notes: ch.length ? `Every switch, measured: ${ch.map((c) => `${c.toName} (${sgf(c.d)})`).join(", ")}. Keep what's working; re-test what isn't.` : "Where the driver sits against the tour window: this is the starting point for any fitting." });
  }

  /* 11 · Cal's Way */
  {
    const S = calSummary(cal?.holes);
    if (S && S.yes.n && S.no.n && S.gap != null) {
      const worth = S.gap * (S.no.n / Math.max(1, S.all.n / 18));
      out.push({ cls: "rd-cal", body: [
        A(0, kick("Course strategy · Cal's Way")),
        A(1, el("h2", { class: "rd-h" }, S.gap > 0 ? "Playing the plan pays" : "The plan, followed or not")),
        el("div", { class: "rd-cal-row" }, [
          A(2, el("div", { class: "rd-cal-c up" }, [el("div", { class: "rd-big" }, num(S.yes.toPar, "par")), el("div", { class: "rd-cap" }, `to par a hole when the plan was followed · ${S.yes.n} holes`)])),
          A(3, el("div", { class: "rd-cal-c" }, [el("div", { class: "rd-big" }, num(S.no.toPar, "par")), el("div", { class: "rd-cap" }, `when it wasn't · ${S.no.n} holes`)])),
          S.gap > 0 ? A(4, el("div", { class: "rd-cal-c gold" }, [el("div", { class: "rd-big" }, num(worth, "x1")), el("div", { class: "rd-cap" }, "strokes a round on the table, had every hole matched the plan")])) : null]),
      ], notes: `${Math.round(S.share * 100)}% of holes followed the plan exactly. The difference is ${S.gap.toFixed(2)} a hole: decisions, not swings.` });
    }
  }

  /* 12 · the plan */
  if (focus.length) {
    const half = focus.reduce((s, f) => s + (f.lost || 0) / 2, 0), proj = O.value + half;
    const keep = [...(a.eliteAll || []), ...(a.strong || [])].filter((x, i, arr) => arr.findIndex((y) => y.title === x.title) === i).slice(0, 2);
    const top10 = O.top10 != null && proj >= O.top10 && O.value < O.top10;
    out.push({ cls: "rd-plan", body: [
      A(0, kick(`The ${next} game plan`)),
      A(1, el("h2", { class: "rd-h" }, `${["", "One", "Two", "Three"][focus.length]} thing${focus.length === 1 ? "" : "s"}. Done well.`)),
      el("div", { class: "rd-plan-grid" }, [
        el("div", { class: "rd-plan-l" }, focus.map((f, i) => { const rx = prescribe(f, R); return A(2 + i, el("div", { class: "rd-pri" }, [el("div", { class: "rd-pri-n" }, String(i + 1).padStart(2, "0")),
          el("div", {}, [el("div", { class: "rd-pri-t" }, nice(f)), el("div", { class: "rd-pri-s" }, [rx.practice.t, rx.gear ? ` · ${rx.gear.t}` : ""].join(""))])])); })),
        A(2 + focus.length, el("div", { class: "rd-target" }, [el("div", { class: "rd-rx-k" }, "The target"),
          el("div", { class: "rd-target-v" }, [el("span", {}, sgf(O.value)), el("b", {}, " → "), num(proj, "sg", "gold")]),
          el("p", {}, `Close half the gap in ${focus.length === 1 ? "this" : `these ${focus.length}`} and the season is ${sgf(proj)} a round${top10 ? ": top-10 form on this tour." : "."}`),
          keep.length ? el("div", { class: "rd-keep" }, [el("div", { class: "rd-rx-k" }, "Keep doing"), ...keep.map((x) => el("div", { class: "rd-keep-r" }, nice(x)))]) : null]))]),
    ], notes: `Agree the plan together. Half the gap closed on these is ${sgf(half)} a round. Keep the weapons sharp: ${keep.map(nice).join(", ") || "what's working"}.` });
  }

  /* 13 · close */
  out.push({ cls: "rd-close", body: [
    sv("svg", { class: "rd-rings", viewBox: "0 0 1600 900", "aria-hidden": "true" }, [520, 400, 280, 160].map((r, i) => sv("circle", { cx: 800, cy: 450, r, class: `rd-ring r${i}` }))),
    A(0, kick(`${year} · ${sgf(O.value)} a round${O.rank ? ` · ${ord(O.rank)} of ${O.of}` : ""}`)),
    A(1, el("h2", { class: "rd-h xl" }, `Let's go get ${next}.`)),
    A(2, el("div", { class: "rd-cv-sub" }, name)),
  ], notes: "Finish on belief. Recap the weapons, the plan, and the next check-in date." });
  return out;
}

/* ------------------------------------------------ the player ------------------------------------------------ */
const CSS_ID = "rd-css";
const ensureCss = () => { if (document.getElementById(CSS_ID)) return; document.head.appendChild(el("link", { id: CSS_ID, rel: "stylesheet", href: new URL("../../css/recapDeck.css?v=1437", import.meta.url).href })); };
const ease = (t) => 1 - Math.pow(1 - t, 3);
function countUp(slide) {
  for (const n of slide.querySelectorAll(".rd-num[data-to]")) {
    const to = Number(n.dataset.to), fmt = n.dataset.fmt, t0 = performance.now(), dur = 1100 + Math.min(600, Math.abs(to) * 4);
    const delay = (Number(getComputedStyle(n.closest(".rd-a") || n).getPropertyValue("--i")) || 0) * 110;
    n.textContent = fmtN(fmt === "ord" ? Math.max(1, to * 3) : 0, fmt);
    const step = (now) => { if (!slide.classList.contains("in")) { n.textContent = fmtN(to, fmt); return; } const t = Math.min(1, Math.max(0, (now - t0 - delay) / dur));
      const v = fmt === "ord" ? to * 3 - (to * 3 - to) * ease(t) : to * ease(t); n.textContent = fmtN(t >= 1 ? to : v, fmt); if (t < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
}

/** Opens the presentation over the page. R: the recap (yearRecap.buildRecap), cal: Cal's Way holes or null. */
export function presentDeck(R, cal, { onPrint = null } = {}) {
  ensureCss();
  document.getElementById("rd-deck")?.remove();
  const list = slides(R, cal);
  const name = plainName(R.a.me.label);
  const stage = el("div", { class: "rd-stage" }, list.map((s, i) => el("section", { class: `rd-slide ${s.cls}`, "aria-roledescription": "slide", "aria-label": `${i + 1} of ${list.length}`, "aria-hidden": "true" }, [
    el("div", { class: "rd-run" }, [el("span", { class: "rd-brand" }, ["Tour", el("b", {}, "Analytics")]), el("span", {}, `${R.year} Season Review · ${name}`)]), ...s.body.filter(Boolean)])));
  const notes = el("aside", { class: "rd-notes", hidden: true, "aria-live": "polite" });
  const prog = el("div", { class: "rd-prog" }, list.map(() => el("i")));
  const count = el("span", { class: "rd-count" });
  const btn = (label, txt, f) => { const b = el("button", { type: "button", class: "rd-btn", "aria-label": label, title: label }, txt); b.addEventListener("click", (e) => { e.stopPropagation(); f(); }); return b; };
  const deck = el("div", { id: "rd-deck", class: "rd-deck", role: "dialog", "aria-modal": "true", "aria-label": `${name} ${R.year} season presentation`, tabindex: "-1" }, [
    el("div", { class: "rd-view" }, stage), notes,
    el("div", { class: "rd-bar" }, [prog, el("div", { class: "rd-ctl" }, [btn("Previous slide", "‹", () => go(cur - 1)), count, btn("Next slide", "›", () => go(cur + 1)),
      el("span", { class: "rd-sp" }), btn("Talking points (N)", "Notes", () => toggleNotes()), onPrint ? btn("Save slides as PDF", "PDF", () => onPrint(stage)) : null, btn("Full screen (F)", "⛶", () => full()), btn("Close (Esc)", "✕", () => close())])])]);
  document.body.appendChild(deck);
  document.documentElement.classList.add("rd-open");
  const slidesEl = [...stage.children];
  let cur = -1;
  const fit = () => { const v = deck.querySelector(".rd-view"), k = Math.min(v.clientWidth / 1600, v.clientHeight / 900); stage.style.setProperty("--s", String(k)); };
  const ro = new ResizeObserver(fit); ro.observe(deck);
  function go(i) {
    i = Math.max(0, Math.min(slidesEl.length - 1, i)); if (i === cur) return;
    const back = i < cur;
    slidesEl.forEach((s, j) => { s.classList.toggle("in", j === i); s.classList.toggle("past", j < i); s.setAttribute("aria-hidden", String(j !== i)); s.classList.toggle("back", back); });
    cur = i; countUp(slidesEl[i]);
    [...prog.children].forEach((b, j) => b.classList.toggle("on", j <= i));
    count.textContent = `${i + 1} / ${slidesEl.length}`;
    notes.textContent = list[i].notes || "";
  }
  const toggleNotes = () => { notes.hidden = !notes.hidden; };
  const full = () => { if (document.fullscreenElement) document.exitFullscreen?.(); else deck.requestFullscreen?.().catch(() => {}); };
  const key = (e) => {
    if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " " || e.key === "Enter") { e.preventDefault(); go(cur + 1); }
    else if (e.key === "ArrowLeft" || e.key === "PageUp" || e.key === "Backspace") { e.preventDefault(); go(cur - 1); }
    else if (e.key === "Home") go(0); else if (e.key === "End") go(slidesEl.length - 1);
    else if (e.key === "Escape" && !document.fullscreenElement) close();
    else if (e.key === "n" || e.key === "N") toggleNotes(); else if (e.key === "f" || e.key === "F") full();
  };
  // a tap: the left third goes back, the rest forward; a swipe either way
  let sx = null, sy = null;
  deck.querySelector(".rd-view").addEventListener("click", (e) => { const r = e.currentTarget.getBoundingClientRect(); go(e.clientX - r.left < r.width / 3 ? cur - 1 : cur + 1); });
  deck.addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  deck.addEventListener("touchend", (e) => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) { e.preventDefault(); go(dx < 0 ? cur + 1 : cur - 1); } });
  document.addEventListener("keydown", key);
  const onHash = () => close();
  window.addEventListener("hashchange", onHash);
  function close() { document.removeEventListener("keydown", key); window.removeEventListener("hashchange", onHash); ro.disconnect(); if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); deck.remove(); document.documentElement.classList.remove("rd-open"); }
  fit(); deck.focus();
  requestAnimationFrame(() => go(0));
  return { close, go, count: slidesEl.length };
}

/** Every slide as a landscape page (no animation), for Save slides as PDF. */
export function printDeck(stage, name) {
  document.getElementById("rd-print")?.remove();
  const box = el("div", { id: "rd-print" }, [...stage.children].map((s) => { const c = s.cloneNode(true); c.classList.add("in", "still"); c.classList.remove("past", "back"); c.removeAttribute("aria-hidden");
    for (const n of c.querySelectorAll(".rd-num[data-to]")) n.textContent = fmtN(Number(n.dataset.to), n.dataset.fmt); return el("div", { class: "rd-page" }, c); }));
  const page = el("style", { id: "rd-page-css" }, "@media print { @page { size: 16in 9in; margin: 0; } }");
  document.head.appendChild(page); document.body.appendChild(box);
  const old = document.title; document.title = name;
  document.documentElement.classList.add("rd-printing");
  const done = () => { box.remove(); page.remove(); document.title = old; document.documentElement.classList.remove("rd-printing"); window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done);
  setTimeout(() => window.print(), 80);
}
