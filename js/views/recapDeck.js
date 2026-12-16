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
const LOGO = "media/logo.png"; // (update 1474) the Callaway script and chevron (white), as the site's banner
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
const CATS4 = ["OTT", "APP", "ARG", "PUTT"];
/* (update 1438) weekend holes in contention: a strength when they're better than usual there, else an opportunity */
function clutchSlide(CL, fn, opp) {
  const per = CL.clutch, wins = CL.contWins;
  return { cls: `rd-clutch${opp ? " rd-opp" : ""}`, body: [
    A(0, kick(opp ? "Opportunity \u00b7 Closing it out" : "Under pressure")),
    A(1, el("h2", { class: "rd-h" }, opp ? "The next step: closing" : CL.label?.t ? CL.label.t : wins ? `${wins} win${wins === 1 ? "" : "s"} from contention` : "Better when it matters")),
    el("div", { class: "rd-cal-row" }, [
      A(2, el("div", { class: "rd-cal-c" }, [el("div", { class: "rd-big" }, num(CL.contN, "int")), el("div", { class: "rd-cap" }, `weekends in contention (within 3 of the lead)${CL.fgN ? ` \u00b7 ${CL.fgN} in the final group` : ""}`)])),
      A(3, el("div", { class: `rd-cal-c ${opp ? "" : "up"}` }, [el("div", { class: `rd-big ${opp ? "dn" : "up"}` }, num(per, "sg")), el("div", { class: "rd-cap" }, "strokes per 18 against their usual round, on those holes")])),
      A(4, el("div", { class: "rd-cal-c gold" }, [el("div", { class: "rd-big" }, CL.leads ? `${CL.leadWins}/${CL.leads}` : num(wins, "int")), el("div", { class: "rd-cap" }, CL.leads ? "54-hole leads converted" : "wins from contention")]))]),
    opp ? A(5, el("div", { class: "rd-rx" }, el("div", { class: "rd-rx-c" }, [el("div", { class: "rd-rx-k" }, "Practice"), el("div", { class: "rd-rx-t" }, "Consequence practice"), el("p", {}, "Every session ends with a game that costs something: nine holes of up-and-downs or a 3-6-9 ladder that restarts on a miss, and the last ball always counts. Pair it with a set pre-shot routine for weekend holes.")]))) : null,
  ], notes: opp ? `In contention ${CL.contN} times, ${Math.abs(per).toFixed(2)} a round worse than usual on those holes. That's the gap between top 10s and wins: build the pressure into practice.` : `In contention ${CL.contN} times and ${sgf(per)} better than usual there: ${fn} raises it when it counts.` };
}
// each slide: { cls, body: [nodes], notes: "talking points" }
function slides(R, cal, X = {}) {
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
    /* (update 1474) Callaway, in the rings (raised clear of a long name); (update 1478) drawn in the rings' own picture, so it sits on their centre on any screen */
    sv("svg", { class: "rd-rings", viewBox: "0 0 1600 900", role: "img", "aria-label": "Callaway" }, [...[520, 400, 280, 160].map((r, i) => sv("circle", { cx: 1240, cy: 330, r, class: `rd-ring r${i}` })),
      sv("image", { href: LOGO, x: 1240 - 120, y: 330 - 120 * 1154 / 2000, width: 240, height: 240 * 1154 / 2000, class: "rd-cv-logo" })]),
    A(0, kick(`${tourLabel(R.tour)} · ${evN} event${evN === 1 ? "" : "s"} · ${R.rounds} rounds`)),
    A(1, el("div", { class: "rd-cv-year" }, String(year))),
    A(2, el("h1", { class: "rd-cv-name" }, name)),
    A(3, el("div", { class: "rd-cv-sub" }, "The season in review")),
    X.bio ? A(4, el("div", { class: "rd-cv-bio" }, [X.bio.age ? `Age ${Math.round(X.bio.age)}` : null, X.bio.since ? `${ord(Number(R.year) - Math.round(X.bio.since) + 1)} season on tour` : null, X.bio.pro ? `Pro since ${Math.round(X.bio.pro)}` : null, X.bio.money ? `$${X.bio.money >= 1e6 ? `${(X.bio.money / 1e6).toFixed(1)}M` : Math.round(X.bio.money).toLocaleString("en-US")} career earnings` : null].filter(Boolean).join("  \u00b7  "))) : null,
  ], notes: `Set the tone: this is ${fn}'s season, told by every shot. ${R.rounds} rounds, ${evN} events, ${day(R.from)} to ${day(R.to)}. We'll start with what went right, then where the next strokes are, then the plan.` });

  /* 2 · the number */
  out.push({ cls: "rd-hero", body: [
    A(0, kick("Strokes gained a round, against the tour")),
    A(1, el("div", { class: `rd-mega ${tone(O.value)}` }, num(O.value, "sg"))),
    O.rank ? A(2, el("div", { class: "rd-rankline" }, [num(O.rank, "ord", "gold"), el("span", {}, ` of ${O.of} players`), P != null ? el("b", { class: "rd-pill" }, `Better than ${P}% of the tour`) : null])) : null,
    O.rank && O.of > 1 ? A(3, el("div", { class: "rd-meter" }, [el("div", { class: "rd-meter-track" }, el("i", { style: `--w:${P}%` })), el("div", { class: "rd-meter-dot", style: `--w:${P}%` }),
      el("div", { class: "rd-meter-lab" }, [el("span", {}, "Last"), el("span", {}, "Tour median"), el("span", {}, "Best")])])) : null,
  ], notes: `The headline: ${sgf(O.value)} strokes a round better than the tour average${O.rank ? `, ${ord(O.rank)} of ${O.of}` : ""}. Over ${R.rounds} rounds that's about ${Math.abs(O.value * R.rounds).toFixed(0)} strokes ${O.value >= 0 ? "gained" : "given up"} on the field.` });

  /* (update 1438) the results: wins, top 10s, cuts, the best finishes (the official leaderboards) */
  const RS = X.results, PR = X.prevResults;
  if (RS?.n) {
    const d = (k) => (PR && PR[k] != null && RS[k] != null ? RS[k] - PR[k] : null);
    const tile = (v, k, s, delta) => el("div", { class: "rd-res-t" }, [el("div", { class: "rd-res-v" }, typeof v === "number" ? num(v, "int") : v), el("div", { class: "rd-res-k" }, k),
      el("div", { class: "rd-res-s" }, [s, delta ? el("b", { class: delta > 0 ? "up" : "dn" }, ` ${delta > 0 ? "\u25b2" : "\u25bc"} ${Math.abs(delta)} on ${Number(R.year) - 1}`) : null])]);
    const top = RS.top.slice(0, 4);
    out.push({ cls: "rd-results", body: [
      A(0, kick(`${R.year} results \u00b7 ${RS.n} starts`)),
      A(1, el("h2", { class: "rd-h" }, RS.wins ? `${RS.wins === 1 ? "A winner" : `${RS.wins}-time winner`} in ${R.year}` : top[0] ? `Best finish: ${top[0].pos} at ${top[0].name}` : `${RS.made} cuts made in ${RS.n} starts`)),
      A(2, el("div", { class: "rd-res" }, [tile(RS.wins, RS.wins === 1 ? "Win" : "Wins", "", d("wins")), tile(RS.top10, "Top 10s", "", d("top10")), tile(RS.top25, "Top 25s", "", d("top25")),
        tile(`${RS.made}/${RS.cuts}`, "Cuts made", `${Math.round((100 * RS.made) / RS.cuts)}%`, null)])),
      top.length ? A(3, el("div", { class: "rd-fin" }, top.map((e) => el("div", { class: `rd-fin-r${e.n === 1 ? " win" : ""}` }, [el("b", {}, e.n === 1 ? "WIN" : e.pos), el("span", {}, e.name)])))) : null,
    ], notes: `The scoreboard. ${RS.wins ? `${RS.wins} win${RS.wins === 1 ? "" : "s"}, ` : ""}${RS.top10} top 10s, ${RS.made} of ${RS.cuts} cuts${RS.avg ? `, average finish ${ord(Math.round(RS.avg))}` : ""}.${PR?.n ? ` Last year: ${PR.wins} wins, ${PR.top10} top 10s, ${PR.made}/${PR.cuts} cuts.` : ""}` });
  }

  /* (update 1438) the climb: their tour rank through the season */
  {
    const H = (a.rankHist || []).filter((h) => h.rank);
    if (H.length >= 4) {
      const worst = Math.max(...H.map((h) => h.rank)), bestR = Math.min(...H.map((h) => h.rank)), start = H[0].rank, end = H.at(-1).rank;
      if (worst - bestR >= 5) {
        const W = 1300, Hh = 330, lo = 1, hi = Math.max(worst, 10), X0 = (i) => (i * W) / (H.length - 1), Y0 = (r) => ((r - lo) / (hi - lo)) * Hh;
        const dd = H.map((h, i) => `${i ? "L" : "M"}${X0(i).toFixed(1)},${Y0(h.rank).toFixed(1)}`).join(" ");
        const bi = H.findIndex((h) => h.rank === bestR);
        out.push({ cls: "rd-climb", body: [
          A(0, kick("Tour rank through the season \u00b7 strokes gained")),
          A(1, el("h2", { class: "rd-h" }, end < start ? `From ${ord(start)} to ${ord(end)}` : `As high as ${ord(bestR)}`)),
          A(2, sv("svg", { class: "rd-chart short", viewBox: `-60 -40 ${W + 120} ${Hh + 90}`, role: "img", "aria-label": `Rank from ${ord(start)} to ${ord(end)}, best ${ord(bestR)}` }, [
            ...[1, 10, 25, 50, 100].filter((r) => r <= hi).map((r) => [sv("line", { x1: 0, x2: W, y1: Y0(r), y2: Y0(r), class: "rd-grid" }), sv("text", { x: -14, y: Y0(r) + 8, "text-anchor": "end", class: "rd-ax" }, ord(r))]).flat(),
            sv("path", { d: dd, class: "rd-line", pathLength: "1" }),
            sv("circle", { cx: X0(bi), cy: Y0(bestR), r: 11, class: "rd-peak" }),
            sv("text", { x: X0(bi), y: Y0(bestR) - 22, "text-anchor": X0(bi) > W - 160 ? "end" : X0(bi) < 160 ? "start" : "middle", class: "rd-peak-t" }, `${ord(bestR)} \u00b7 ${day(H[bi].date)}`),
            sv("text", { x: 0, y: Hh + 46, class: "rd-ax" }, day(H[0].date)), sv("text", { x: W, y: Hh + 46, "text-anchor": "end", class: "rd-ax" }, day(H.at(-1).date))])),
        ], notes: `The climb: ${ord(start)} after the first event, as high as ${ord(bestR)} (${day(H[bi].date)}), finished ${ord(end)} of ${H.at(-1).of}.` });
      }
    }
  }

  /* 3 · form */
  if (R.rolling.length >= 2) {
    const roll = R.rolling, vs = roll.map((p) => p.value), lo = Math.min(0, ...vs), hi = Math.max(0, ...vs), pad = (hi - lo) * 0.15 || 0.5, y0 = lo - pad, y1 = hi + pad;
    const W = 1300, H = 360, X = (i) => (i * W) / (roll.length - 1), Y = (v) => ((y1 - v) / (y1 - y0)) * H;
    const d = roll.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(p.value).toFixed(1)}`).join(" ");
    const pk = vs.indexOf(Math.max(...vs)), last = vs.at(-1);
    const st = a.numbers.streak;
    out.push({ cls: "rd-form", body: [
      A(0, kick(`Season form · rolling ${R.win}-${a.unit} average`)),
      /* (update 1474) the headline only says stronger / weaker for a real move (a quarter of a stroke a round or more), the first
         and last 12 compared; within that, steady. Both ends labelled with their values */
      A(1, el("h2", { class: "rd-h" }, last - vs[0] >= 0.25 ? `Finished stronger: ${sgf(vs[0])} \u2192 ${sgf(last)}` : vs[0] - last >= 0.25 ? `Faded late: ${sgf(vs[0])} \u2192 ${sgf(last)}` : `Steady all season, peaking at ${sgf(vs[pk])}`)),
      A(2, sv("svg", { class: "rd-chart", viewBox: `-20 -30 ${W + 40} ${H + 70}`, role: "img", "aria-label": `Rolling strokes gained from ${sgf(vs[0])} to ${sgf(last)}, peak ${sgf(vs[pk])}` }, [
        sv("line", { x1: 0, x2: W, y1: Y(0), y2: Y(0), class: "rd-zero" }), sv("text", { x: W, y: Y(0) - 10, "text-anchor": "end", class: "rd-ax" }, "Tour average"),
        sv("path", { d: `${d} L${W},${Y(0)} L0,${Y(0)} Z`, class: "rd-area" }),
        sv("path", { d, class: "rd-line", pathLength: "1" }),
        sv("circle", { cx: X(pk), cy: Y(vs[pk]), r: 11, class: "rd-peak" }),
        sv("text", { x: Math.min(W - 10, Math.max(10, X(pk))), y: Y(vs[pk]) - 24, "text-anchor": X(pk) > W - 160 ? "end" : X(pk) < 160 ? "start" : "middle", class: "rd-peak-t" }, `Peak ${sgf(vs[pk])} · ${day(roll[pk].date)}`),
        sv("circle", { cx: 0, cy: Y(vs[0]), r: 8, class: "rd-end" }), sv("circle", { cx: W, cy: Y(last), r: 8, class: "rd-end" }),
        /* each end's label on the side the line isn't: below the point when the line climbs away from it, else above */
        ...(() => { const k = Math.min(4, roll.length - 1), up0 = vs[k] > vs[0], upN = vs[roll.length - 1 - k] > last, at = (v, below) => { if (!below) return Y(v) - 20; const yb = Y(v) + 44; return Math.abs(yb - 8 - Y(0)) > 26 ? yb : v >= 0 ? Y(0) + 36 : Y(0) - 14; }; /* (not on the tour average's line: just past it) */
          return [pk !== 0 ? sv("text", { x: 14, y: at(vs[0], up0), class: "rd-end-t" }, `Start ${sgf(vs[0])}`) : null, pk !== roll.length - 1 ? sv("text", { x: W - 14, y: at(last, upN), "text-anchor": "end", class: "rd-end-t" }, `End ${sgf(last)}`) : null]; })(),
        sv("text", { x: 0, y: H + 40, class: "rd-ax" }, day(roll[0].date)), sv("text", { x: W, y: H + 40, "text-anchor": "end", class: "rd-ax" }, day(roll.at(-1).date))])),
      st?.len >= 3 ? A(3, el("div", { class: "rd-foot" }, `Longest run: ${st.len} ${a.unit}s in a row gaining strokes, ${day(st.from)} – ${day(st.to)}`)) : null,
    ], notes: `Walk the line: where it started, the peak around ${day(roll[pk].date)}, and where it finished (${sgf(last)}). Ask what was working at the peak: practice, equipment, routine.` });
  }

  /* (update 1438) the career: every season on this tour, its strokes gained and tour rank */
  if (X.career?.length >= 2) {
    const C = X.career.slice(-8), mxC = Math.max(0.3, ...C.map((c) => Math.abs(c.value || 0)));
    const now = C.find((c) => c.year === String(R.year)), bestS = [...C].sort((p, q) => q.value - p.value)[0], prev = C[C.indexOf(now) - 1];
    out.push({ cls: "rd-career", body: [
      A(0, kick(`The career \u00b7 ${C.length} seasons`)),
      A(1, el("h2", { class: "rd-h" }, now && bestS === now ? "The best season of the career" : now && prev && now.value > prev.value ? `Up ${sgf(now.value - prev.value)} a round on ${prev.year}` : `Best season: ${bestS.year}`)),
      el("div", { class: "rd-seasons" }, C.map((c, i) => { const h = Math.round((50 * Math.abs(c.value || 0)) / mxC);
        return A(2 + i, el("div", { class: `rd-season ${tone(c.value)}${c.year === String(R.year) ? " now" : ""}` }, [el("div", { class: "rd-col-v" }, sgf(c.value)),
          el("div", { class: "rd-col-bar" }, [el("i", { style: `--h:${h}%` }), el("b", { class: "rd-col-zero" })]), el("div", { class: "rd-col-n" }, c.year), el("div", { class: "rd-col-r" }, c.rank ? `${ord(c.rank)} of ${c.of}` : `${c.rounds} rds`)])); })),
    ], notes: C.map((c) => `${c.year}: ${sgf(c.value)}${c.rank ? ` (${ord(c.rank)})` : ""}`).join(" \u00b7 ") });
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

  /* (update 1438) the shape of their game: player type, and the tour players built the same way */
  if (X.type) {
    const T = X.type;
    out.push({ cls: "rd-type", body: [
      A(0, kick("The shape of the game")),
      A(1, el("h2", { class: "rd-h" }, [el("span", { class: "rd-dim" }, "Player type: "), T.name])),
      T.level || T.tools ? A(1, el("p", { class: "rd-type-sub" }, [T.level ? el("b", { class: `rd-lv rd-lv-${T.level.toLowerCase()}` }, T.level) : null, T.level && T.tools ? " · " : "", T.tools || ""])) : null,
      el("div", { class: "rd-type-grid" }, [
        A(2, el("div", { class: "rd-pcts" }, CATS4.map((c) => el("div", { class: "rd-pct" }, [el("span", { class: "rd-pct-l" }, CAT_SHORT[c]), el("div", { class: "rd-pct-t" }, el("i", { style: `--w:${Math.round(T.P[c])}%` })), el("b", {}, `${Math.round(T.P[c])}`)])))),
        A(3, el("div", { class: "rd-twins" }, [
          T.value != null ? el("div", { class: "rd-twin rd-twin-me" }, [el("span", {}, [name, el("small", {}, "strokes gained a round")]), el("b", { class: tone(T.value) }, sgf(T.value))]) : null, /* (update 1478) theirs, above the others' */
          el("div", { class: "rd-rx-k" }, "Built the same way"), el("p", {}, `${T.count} of the ${T.of} players this season share this type. The best of them:`),
          ...T.twins.map((t) => el("div", { class: "rd-twin" }, [el("span", {}, t.label), el("b", { class: tone(t.value) }, sgf(t.value))]))]))]),
      A(4, el("div", { class: "rd-foot" }, "Each bar: the tour percentile in that part of the game (100 = the best on tour).")),
    ], notes: `${T.level ? `${T.level} (${ord(T.rank)} of ${T.of} in SG: Total) · ` : ""}${T.name}: ${T.rule}. ${T.twins.length ? `Same shape as ${T.twins.map((t) => t.label).join(", ")}: study how they set up their seasons and their bags.` : ""}` });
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

  /* (update 1438) under pressure: weekend holes in contention (the scorecards) */
  const CL = X.clutch, clutchUp = CL && CL.contN >= 1 && (CL.clutch ?? 0) >= 0;
  if (clutchUp) out.push(clutchSlide(CL, fn, false));

  /* (update 1438) the goals set for the season, and where it finished */
  if (X.goals?.length) {
    const G = X.goals.slice(0, 6), hit = G.filter((g) => g.hit).length;
    out.push({ cls: "rd-goals", body: [
      A(0, kick("The goals")),
      A(1, el("h2", { class: "rd-h" }, hit ? `${hit} of ${G.length} goals reached` : "The goals, and how close it came")),
      el("div", { class: "rd-goal-l" }, G.map((g, i) => A(2 + i, el("div", { class: `rd-goal${g.hit ? " hit" : ""}` }, [el("span", { class: "rd-goal-i" }, g.hit ? "\u2713" : "\u25cb"), el("span", { class: "rd-goal-n" }, g.label),
        el("span", { class: "rd-goal-v" }, [el("b", { class: tone(g.now) }, sgf(g.now)), el("small", {}, ` goal ${sgf(g.goal)}`)])])))),
    ], notes: `${hit} of ${G.length} reached. For the misses: how close, and is the goal still right for ${next}?` });
  }

  /* 8 · the turn */
  /* (update 1474) an opportunity is strokes behind the tour; a part of the game slipping against the player's own earlier form
     isn't (it can still be a weapon): those are "worth watching", on their own slides, and not in the strokes on the table */
  const gaps = (a.focus || []).filter((f) => f.kind !== "trend"), focus = gaps.slice(0, 3), watch = (a.focus || []).filter((f) => f.kind === "trend").slice(0, 2);
  if (focus.length) {
    // strokes on the table: the biggest gap in each part of the game (a part and a skill inside it aren't counted twice)
    const perCat = new Map(); for (const f of gaps) { const k = f.cat || f.title; perCat.set(k, Math.max(perCat.get(k) || 0, f.lost || 0)); }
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

  /* (update 1474) worth watching: a part of the game down on the player's own earlier form (still against the tour, as it stands) */
  for (const f of watch) {
    const c = a.byCat.find((b) => b.cat === f.cat), vs = c && c.value != null && c.fieldAvg != null ? c.value - c.fieldAvg : null, rx = prescribe(f, R), w = f.unitW || `${a.unit}s`;
    out.push({ cls: "rd-opp rd-watch", body: [
      A(0, kick(`Worth watching \u00b7 ${CAT_SHORT[f.cat] || nice(f)}`)),
      A(1, el("h2", { class: "rd-h" }, vs != null && vs > 0 ? `${CAT_SHORT[f.cat] || nice(f)}: still a strength, but cooling` : `${CAT_SHORT[f.cat] || nice(f)} has slipped`)),
      el("div", { class: "rd-opp-grid" }, [
        A(2, el("div", { class: "rd-opp-l" }, [
          el("div", { class: "rd-opp-worth" }, [num(f.change, "sg", "dn"), el("span", {}, `a round, the last ${f.n} ${w} against the ${f.n} before`)]),
          el("div", { class: "rd-vs" }, [["Last " + f.n, f.late, "me"], [`${f.n} before`, f.early, "tour"]].map(([l, v, cls]) => { const mx = Math.max(0.2, Math.abs(f.late ?? 0), Math.abs(f.early ?? 0));
            return el("div", { class: `rd-vs-r ${cls}` }, [el("span", { class: "rd-vs-l" }, l), el("div", { class: "rd-vs-t" }, el("i", { class: v < 0 ? "neg" : "", style: `--w:${Math.round((48 * Math.abs(v ?? 0)) / mx)}%` })), el("b", {}, sgf(v))]); })),
          vs != null ? el("div", { class: "rd-opp-rank" }, `Season: ${sgf(vs)} a round against the tour average${c.rank ? ` \u00b7 ${ord(c.rank)} of ${c.of}` : ""}`) : null])),
        el("div", { class: "rd-rx" }, [A(3, el("div", { class: "rd-rx-c" }, [el("div", { class: "rd-rx-k" }, "Practice"), el("div", { class: "rd-rx-t" }, rx.practice.t), el("p", {}, rx.practice.p)]))])]),
    ], notes: `${CAT_SHORT[f.cat] || nice(f)}: ${sgf(f.late)} a round lately against ${sgf(f.early)} before${vs != null ? `, ${sgf(vs)} against the tour over the season` : ""}. Not lost strokes yet: catch it before it is.` });
  }

  /* (update 1438) closing it out: in contention and worse than usual: an opportunity too */
  if (CL && CL.contN >= 1 && (CL.clutch ?? 0) < 0) out.push(clutchSlide(CL, fn, true));

  /* (update 1438) practice against where the strokes are */
  if (X.practice?.total && focus.length) {
    const Pq = X.practice, lostBy = Object.fromEntries(CATS4.map((c) => [c, 0]));
    /* the strokes lost in each part: its biggest gap to the tour (the part itself, or a skill inside it) */
    for (const f of a.focusAll || a.focus || []) if (f.kind !== "trend" && f.cat && lostBy[f.cat] != null) /* (update 1474: strokes behind the tour only) */ lostBy[f.cat] = Math.max(lostBy[f.cat], f.lost || 0);
    const tl = CATS4.reduce((t, c) => t + lostBy[c], 0) || 1, gapC = [...CATS4].sort((p, q) => (lostBy[q] / tl - Pq.share[q]) - (lostBy[p] / tl - Pq.share[p]))[0];
    const under = lostBy[gapC] / tl - Pq.share[gapC];
    out.push({ cls: "rd-prac", body: [
      A(0, kick(`Practice \u00b7 ${Pq.sessions} sessions logged \u00b7 ${Pq.total.toLocaleString("en-US")} shots`)),
      A(1, el("h2", { class: "rd-h" }, under > 0.1 ? `Practice where the strokes are: more ${CAT_SHORT[gapC].toLowerCase()}` : "Practice is pointed at the right places")),
      el("div", { class: "rd-pvs" }, CATS4.map((c, i) => A(2 + i, el("div", { class: "rd-pvs-r" }, [el("span", { class: "rd-pvs-l" }, CAT_SHORT[c]),
        el("div", { class: "rd-pvs-b" }, [el("div", { class: "rd-pvs-t prac" }, el("i", { style: `--w:${Math.round(100 * Pq.share[c])}%` })), el("div", { class: "rd-pvs-t lost" }, el("i", { style: `--w:${Math.round((100 * lostBy[c]) / tl)}%` }))]),
        el("b", {}, `${Math.round(100 * Pq.share[c])}% / ${Math.round((100 * lostBy[c]) / tl)}%`)])))),
      A(6, el("div", { class: "rd-legend" }, [el("span", { class: "prac" }, "Share of practice shots"), el("span", { class: "lost" }, "Share of strokes lost to the tour")])),
    ], notes: `${Pq.sessions} sessions on ${Pq.days} days. ${under > 0.1 ? `${CAT_SHORT[gapC]} is ${Math.round(100 * lostBy[gapC] / tl)}% of the strokes lost but ${Math.round(100 * Pq.share[gapC])}% of the practice: move time there.` : "The practice split matches where the strokes go: keep it."}` });
  }

  /* 10 · the bag */
  {
    const ch = R.changes.map((c) => ({ ...c, d: c.after.sg - c.before.sg })).filter((c) => Math.abs(c.d) >= 0.05).sort((p, q) => q.d - p.d).slice(0, 4);
    const di = a.teeSplit ? (a.teeRows || []).indexOf("Driver") : -1;
    const drv = (k) => { const g = (a.teeGrid || []).find((x) => x.key === k), c = g ? (di >= 0 && g.cells[di]) || g.all : null; return c ? { ...c, def: g.def } : null; };
    const win = ["ballSpeed", "launchAngle", "backSpin", "drive"].map((k) => drv(k)).filter((e) => e?.value != null && e.fieldAvg != null);
    /* (update 1478) the numbers behind the lead switch, for that club: its part of the game's strokes gained and its own stats
       (a putter: putting, makes, lag, three-putts), since the switch against before it. With no switch: the driver against the tour */
    const lead = ch[0] || null;
    const leadT = lead ? [lead.cat && lead.before.catSg != null && lead.after.catSg != null ? { l: `SG: ${CAT_SHORT[lead.cat]}`, v: sgf(lead.after.catSg), b: sgf(lead.before.catSg) } : null,
      ...lead.after.stats.map((e) => { const b0 = lead.before.stats.find((x) => x.key === e.key); return b0 ? { l: e.def.label, v: fmtStat(e.def, e.value), b: fmtStat(b0.def, b0.value) } : null; })].filter(Boolean).slice(0, 4) : [];
    if (ch.length || win.length >= 2) out.push({ cls: "rd-bag", body: [
      A(0, kick("The bag")),
      A(1, el("h2", { class: "rd-h" }, ch.some((c) => c.d > 0) ? "The switches that paid off" : "The numbers behind the bag")),
      ch.length ? el("div", { class: "rd-chg" }, ch.map((c, i) => A(2 + i, el("div", { class: `rd-chg-r ${c.d > 0 ? "up" : "dn"}` }, [
        el("div", { class: "rd-chg-k" }, `${c.kind} · ${day(c.date)}`), el("div", { class: "rd-chg-t" }, [el("span", {}, c.fromName), el("b", {}, " → "), el("span", {}, c.toName)]),
        el("div", { class: "rd-chg-v" }, [num(c.d, "sg"), el("span", {}, c.d > 0 ? "a round since the switch" : "a round: worth a second look")])])))) : null,
      leadT.length ? A(2 + ch.length, el("div", { class: "rd-win" }, [el("div", { class: "rd-win-k" }, `${lead.kind}: since the switch vs before it`),
        el("div", { class: "rd-win-g" }, leadT.map((t) => el("div", { class: "rd-win-c" }, [el("div", { class: "rd-win-l" }, t.l), el("div", { class: "rd-win-v" }, t.v), el("div", { class: "rd-win-a" }, `Before ${t.b}`)])))])) : null,
      !lead && win.length >= 2 ? A(2, el("div", { class: "rd-win" }, [el("div", { class: "rd-win-k" }, di >= 0 ? "Driver against the tour" : "Off the tee against the tour"),
        el("div", { class: "rd-win-g" }, win.map((e) => el("div", { class: "rd-win-c" }, [el("div", { class: "rd-win-l" }, e.def.label), el("div", { class: "rd-win-v" }, fmtStat(e.def, e.value)), el("div", { class: "rd-win-a" }, `Tour ${fmtStat(e.def, e.fieldAvg)}`)])))])) : null,
    ], notes: ch.length ? `Every switch, measured: ${ch.map((c) => `${c.toName} (${sgf(c.d)})`).join(", ")}. Keep what's working; re-test what isn't.` : "Where the driver sits against the tour window: this is the starting point for any fitting." });
  }

  /* (update 1438) what's in the bag now: each club with its strokes gained a round */
  if (X.bag?.clubs?.length >= 6) {
    const B = X.bag, cl = B.clubs.filter((c) => c.brand || c.model).slice(0, 14), rated = cl.filter((c) => c.sg != null && c.rounds >= 4);
    const hiC = [...rated].sort((p, q) => q.sg - p.sg)[0], loC = [...rated].sort((p, q) => p.sg - q.sg)[0];
    out.push({ cls: "rd-witb", body: [
      A(0, kick(`In the bag \u00b7 ${B.year || R.year}`)),
      A(1, el("h2", { class: "rd-h" }, hiC ? `The ${hiC.label} is the hottest club in the bag` : "What's in the bag")),
      A(2, el("div", { class: "rd-bagl" }, cl.map((c) => el("div", { class: `rd-bag-r${c === hiC ? " hot" : c === loC ? " cold" : ""}` }, [el("span", { class: "rd-bag-c" }, c.label), el("span", { class: "rd-bag-m" }, `${c.brand} ${c.model}`.trim()), el("b", { class: tone(c.sg) }, c.sg != null ? sgf(c.sg) : "")])))),
      A(3, el("div", { class: "rd-foot" }, `Strokes gained a round with each club this season${B.ball ? ` \u00b7 Ball: ${B.ball}` : ""}${loC && loC !== hiC ? ` \u00b7 First to test: the ${loC.label} (${sgf(loC.sg)})` : ""}`)),
    ], notes: `${hiC ? `The ${hiC.label} (${`${hiC.brand} ${hiC.model}`.trim()}) gained ${sgf(hiC.sg)} a round: don't touch it.` : ""} ${loC && loC !== hiC ? `The ${loC.label} is where a fitting could pay first.` : ""}` });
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

  /* (update 1438) next season: the events on the schedule where they've played their best */
  if (X.next?.played?.length >= 2) {
    const E = X.next.played.slice(0, 5);
    out.push({ cls: "rd-next", body: [
      A(0, kick(`The ${next} schedule`)),
      A(1, el("h2", { class: "rd-h" }, "Circle these")),
      el("div", { class: "rd-evs" }, E.map((e, i) => A(2 + i, el("div", { class: "rd-ev" }, [el("div", { class: "rd-ev-d" }, day(e.start)), el("div", { class: "rd-ev-n" }, [e.name, e.course ? el("small", {}, e.course) : null]),
        el("div", { class: "rd-ev-v" }, [el("b", { class: tone(e.value) }, sgf(e.value)), el("small", {}, `a round \u00b7 ${e.rounds} rds`)]), el("div", { class: "rd-ev-f" }, e.best ? `Best: ${e.best.n === 1 ? "WIN" : e.best.pos} (${e.best.year})` : "")])))),
      X.next.first ? A(2 + E.length, el("div", { class: "rd-foot" }, `First up: ${X.next.first.name}, ${day(X.next.first.start)}.`)) : null,
    ], notes: `Where the game has travelled best before. Build the peaks of the schedule around these: ${E.map((e) => e.name).join(", ")}.` });
  }

  /* 13 · close */
  out.push({ cls: "rd-close", body: [
    sv("svg", { class: "rd-rings", viewBox: "0 0 1600 900", "aria-hidden": "true" }, [520, 400, 280, 160].map((r, i) => sv("circle", { cx: 800, cy: 450, r, class: `rd-ring r${i}` }))),
    A(0, el("img", { class: "rd-close-logo", src: LOGO, alt: "Callaway" })), /* (update 1474) */
    A(0, kick(`${year} · ${sgf(O.value)} a round${O.rank ? ` · ${ord(O.rank)} of ${O.of}` : ""}`)),
    A(1, el("h2", { class: "rd-h xl" }, `Let's go get ${next}.`)),
    A(2, el("div", { class: "rd-cv-sub" }, name)),
  ], notes: "Finish on belief. Recap the weapons, the plan, and the next check-in date." });
  return out;
}

/* ------------------------------------------------ the player ------------------------------------------------ */
const CSS_ID = "rd-css";
const ensureCss = () => { if (document.getElementById(CSS_ID)) return; document.head.appendChild(el("link", { id: CSS_ID, rel: "stylesheet", href: new URL("../../css/recapDeck.css?v=1478", import.meta.url).href })); };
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

/** Opens the presentation over the page. R: the recap (yearRecap.buildRecap), cal: Cal's Way holes or null, X: the rest of the
 *  site's data on the player (recapExtra.deckExtras). */
function stageOf(list, R) {
  const name = plainName(R.a.me.label);
  return el("div", { class: "rd-stage" }, list.map((s, i) => el("section", { class: `rd-slide ${s.cls} off`, "aria-roledescription": "slide", "aria-label": `${i + 1} of ${list.length}`, "aria-hidden": "true" }, [
    el("div", { class: "rd-run" }, [el("span", { class: "rd-brand" }, [el("img", { class: "rd-logo", src: LOGO, alt: "Callaway" }), "Tour", el("b", {}, "Analytics")]), el("span", {}, `${R.year} Season Review \u00b7 ${name}`)]), ...s.body.filter(Boolean)])));
}
/** (update 1439) the slides' kickers and headlines, for the recap page's list of what's in the presentation */
export function deckOutline(R, cal, X = {}) {
  const txt = (nodes, cls) => { for (const n of nodes) { if (!n?.classList) continue; if (n.classList.contains(cls)) return n.textContent; const q = n.querySelector?.(`.${cls}`); if (q) return q.textContent; } return ""; };
  return slides(R, cal, X || {}).map((s) => ({ kick: txt(s.body, "rd-kick"), title: txt(s.body, "rd-h") || txt(s.body, "rd-cv-name") || txt(s.body, "rd-mega") }));
}

export function presentDeck(R, cal, { X = {}, onPrint = null } = {}) {
  ensureCss();
  document.getElementById("rd-deck")?.remove();
  const list = slides(R, cal, X || {});
  const name = plainName(R.a.me.label);
  const stage = stageOf(list, R);
  const notes = el("aside", { class: "rd-notes", hidden: true, "aria-live": "polite" });
  const prog = el("div", { class: "rd-prog" }, list.map(() => el("i")));
  const count = el("span", { class: "rd-count" });
  const btn = (label, txt, f) => { const b = el("button", { type: "button", class: "rd-btn", "aria-label": label, title: label }, txt); b.addEventListener("click", (e) => { e.stopPropagation(); f(); }); return b; };
  const deck = el("div", { id: "rd-deck", class: "rd-deck", role: "dialog", "aria-modal": "true", "aria-label": `${name} ${R.year} season presentation`, tabindex: "-1" }, [
    el("div", { class: "rd-view" }, stage), notes,
    el("div", { class: "rd-bar" }, [prog, el("div", { class: "rd-ctl" }, [btn("Previous slide", "‹", () => go(cur - 1)), count, btn("Next slide", "›", () => go(cur + 1)),
      el("span", { class: "rd-sp" }), btn("Talking points (N)", "Notes", () => toggleNotes()), onPrint ? btn("Save as PDF", "PDF", () => { tr("rv_pdf"); onPrint(); }) : null, btn("Full screen (F)", "⛶", () => full()), btn("Close (Esc)", "✕", () => close())])])]);
  document.body.appendChild(deck);
  document.documentElement.classList.add("rd-open");
  const tr = (n) => import("../usage.js").then((u) => u.trackEvent(n)).catch(() => {}), once = new Set(), tr1 = (n) => { if (!once.has(n)) { once.add(n); tr(n); } }; // (update 1476)
  tr("rv_open");
  const slidesEl = [...stage.children];
  let cur = -1;
  const fit = () => { const v = deck.querySelector(".rd-view"), k = Math.min(v.clientWidth / 1600, v.clientHeight / 900); stage.style.setProperty("--s", String(k)); };
  const ro = new ResizeObserver(fit); ro.observe(deck);
  function go(i) {
    i = Math.max(0, Math.min(slidesEl.length - 1, i)); if (i === cur) return;
    const back = i < cur;
    /* (update 1439) only this slide and the two beside it are drawn (23 full-size layers ran a phone out of memory) */
    slidesEl.forEach((s, j) => s.classList.toggle("off", Math.abs(j - i) > 1 && j !== cur));
    void stage.offsetWidth; // (laid out before it comes in, so it slides in)
    slidesEl.forEach((s, j) => { s.classList.toggle("in", j === i); s.classList.toggle("past", j < i); s.setAttribute("aria-hidden", String(j !== i)); s.classList.toggle("back", back); });
    const was = cur; setTimeout(() => { if (cur === i && was >= 0 && Math.abs(was - i) > 1) slidesEl[was]?.classList.add("off"); }, 800);
    cur = i; countUp(slidesEl[i]);
    [...prog.children].forEach((b, j) => b.classList.toggle("on", j <= i));
    count.textContent = `${i + 1} / ${slidesEl.length}`;
    notes.textContent = list[i].notes || "";
    if (i >= 3) tr1("rv_past3"); if (i === slidesEl.length - 1) tr1("rv_last");
  }
  const toggleNotes = () => { notes.hidden = !notes.hidden; };
  const full = () => { if (document.fullscreenElement) document.exitFullscreen?.(); else { tr1("rv_present"); deck.requestFullscreen?.().catch(() => {}); } };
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

/** (update 1439) Save as PDF: the same slides as Present, one landscape page each, everything in place (no animation). */
export function printDeck(R, cal, X, name) {
  ensureCss();
  document.getElementById("rd-print")?.remove();
  const stage = stageOf(slides(R, cal, X || {}), R);
  const box = el("div", { id: "rd-print" }, [...stage.children].map((s) => { const c = s; c.classList.add("in", "still"); c.classList.remove("past", "back", "off"); c.removeAttribute("aria-hidden");
    for (const n of c.querySelectorAll(".rd-num[data-to]")) n.textContent = fmtN(Number(n.dataset.to), n.dataset.fmt); return el("div", { class: "rd-page" }, c); }));
  const page = el("style", { id: "rd-page-css" }, "@media print { @page { size: 16in 9in; margin: 0; } }");
  document.head.appendChild(page); document.body.appendChild(box);
  const old = document.title; document.title = name;
  document.documentElement.classList.add("rd-printing");
  const done = () => { box.remove(); page.remove(); document.title = old; document.documentElement.classList.remove("rd-printing"); window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done);
  setTimeout(() => window.print(), 80);
}
