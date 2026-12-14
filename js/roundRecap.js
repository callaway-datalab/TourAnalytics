// (update 1456) The recap of an entered round: what the round says, in words and pictures.
//   the story (sentences picked from the round), strokes gained by category (against your recent rounds when
//   this device has them), the round's flow hole by hole, a marked scorecard, the score mix, key stats, tee shots,
//   approaches (distance in vs. how close), putting by distance, the shots of the day and strokes gained by club.
// Everything is worked out from the round itself; "your recent rounds" are the copies already on this device
// (no extra reads).
import { el } from "./ui.js";
import { strokesGained, categoryOf, roundHoleScore, basicCounts, clubGroupOf } from "./roundCalc.js";
import { fmtSG, CATEGORIES } from "./sg.js";

const CAT_NAME = Object.fromEntries(CATEGORIES);
const SVGNS = "http://www.w3.org/2000/svg";
const toPar = (n) => (n === 0 ? "E" : n > 0 ? `+${n}` : `−${-n}`);
const sgTone = (v) => (v == null ? "flat" : v >= 0.005 ? "gain" : v <= -0.005 ? "loss" : "flat");
const fmt1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
const unit = (lie) => (lie === "Green" || lie === "Fringe" ? "ft" : "yds");
const LIE_WORD = { "Tee box": "the tee", Fairway: "the fairway", Rough: "the rough", Bunker: "a bunker", Recovery: "a recovery spot", Green: "the green", Fringe: "the fringe" };
const s = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const holesWord = (ns) => (ns.length === 1 ? `hole ${ns[0]}` : `holes ${ns.slice(0, -1).join(", ")} and ${ns[ns.length - 1]}`);

export function svg(tag, attrs = {}, kids = []) {
  const n = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v);
  for (const k of [].concat(kids)) if (k != null) n.append(typeof k === "string" ? document.createTextNode(k) : k);
  return n;
}
/** A chart drawn at its box's real width (and again when that changes), so the text stays its true size on a phone. */
export function fitChart(draw, cls = "") {
  const box = el("div", { class: `rr-chart ${cls}` });
  let w = 0;
  const go = () => { const nw = Math.round(box.clientWidth); if (!nw || nw === w) return; w = nw; box.replaceChildren(draw(w)); };
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => requestAnimationFrame(go)).observe(box); // (update 1459: drawn on the next frame, not inside the observer)
  requestAnimationFrame(go);
  return box;
}

/* ------------------------------------ the numbers ------------------------------------ */
/** Every hole and every shot of a round, worked out once. */
export function recapData(round) {
  if (round.parts) return mergeData(round.parts.map((p) => ({ rd: p.rd, d: recapData(p) })));
  const holes = [];
  const shots = [];
  let run = 0;
  for (const h of round.holes || []) {
    const st = round.shots?.[`h${h.n}`] || [];
    const q = round.quick?.[`h${h.n}`];
    const hs = roundHoleScore(round, h);
    const par = Number(h.par) || 0;
    const hole = { n: h.n, lbl: String(h.n), long: `hole ${h.n}`, par, yards: h.yards, hcp: h.hcp, done: hs.done && !!par, score: hs.done ? hs.strokes : null, quick: !!hs.quick, sg: null, sgN: 0, putts: null, gir: null, fwy: null, tee: null, pens: 0 };
    if (hole.done) { run += hole.score - par; hole.toPar = hole.score - par; hole.run = run; }
    if (st.length) {
      let pens = 0, toGreen = null;
      st.forEach((x, i) => {
        if (x.endLie === "Penalty") pens++;
        if (toGreen == null && (x.endLie === "Green" || x.endLie === "Holed")) toGreen = i + 1 + pens;
        const sg = Number.isFinite(x.sgFix) ? x.sgFix : strokesGained(x); // (update 1459) a tour shot carries its own strokes gained and part of the game
        const cat = x.catFix || (x.startLie ? categoryOf(x, i, par) : null);
        if (sg != null) { hole.sg = (hole.sg || 0) + sg; hole.sgN++; }
        shots.push({ ...x, hole: h.n, hl: String(h.n), hn: `hole ${h.n}`, rdn: 0, par, i, cat, sg, from: Number(x.startDist), to: x.endLie === "Holed" ? 0 : Number(x.endDist) });
      });
      hole.pens = pens;
      if (hole.done) {
        hole.putts = st.filter((x) => x.startLie === "Green").length;
        hole.gir = toGreen != null && toGreen <= par - 2;
        if (par >= 4 && st[0]?.endLie) { hole.tee = st[0].endLie; hole.fwy = st[0].endLie === "Fairway"; }
      }
    } else if (q && hole.done) {
      hole.putts = q.putts === "" || q.putts == null ? null : Number(q.putts);
      hole.gir = q.gir != null ? !!q.gir : hole.putts != null ? hole.score - hole.putts <= par - 2 : null;
      if (par >= 4 && (q.fwy === true || q.fwy === false)) { hole.fwy = q.fwy; hole.tee = q.fwy ? "Fairway" : "Missed"; }
    }
    holes.push(hole);
  }
  const done = holes.filter((h) => h.done);
  const sgShots = shots.filter((x) => x.sg != null && x.cat);
  const cat = Object.fromEntries(CATEGORIES.map(([k]) => [k, { sg: 0, n: 0 }]));
  for (const x of sgShots) { cat[x.cat].sg += x.sg; cat[x.cat].n++; }
  const sgTotal = sgShots.reduce((a, x) => a + x.sg, 0);
  return { holes, done, shots, sgShots, cat, sgTotal, hasSG: sgShots.length > 0, c: basicCounts(round) };
}
/** (update 1459) a tournament's rounds as one: each hole and shot named by its round ("round 2, hole 5"), the running score
 *  carried across the rounds, and the counts added up */
function mergeData(parts) {
  const holes = [], shots = [], c = {};
  let run = 0;
  for (const { rd, d } of parts) {
    for (const h of d.holes) {
      const o = { ...h, rd, lbl: `R${rd}\u00b7${h.n}`, long: `hole ${h.n} in round ${rd}` };
      if (o.done) { run += o.toPar; o.run = run; }
      holes.push(o);
    }
    for (const x of d.shots) shots.push({ ...x, rdn: rd, hl: `R${rd}\u00b7${x.hole}`, hn: `hole ${x.hole} in round ${rd}` });
    for (const [k, v] of Object.entries(d.c)) c[k] = (c[k] || 0) + (Number(v) || 0);
  }
  const done = holes.filter((h) => h.done);
  const sgShots = shots.filter((x) => x.sg != null && x.cat);
  const cat = Object.fromEntries(CATEGORIES.map(([k]) => [k, { sg: 0, n: 0 }]));
  for (const x of sgShots) { cat[x.cat].sg += x.sg; cat[x.cat].n++; }
  return { holes, done, shots, sgShots, cat, sgTotal: sgShots.reduce((a, x) => a + x.sg, 0), hasSG: sgShots.length > 0, c, multi: true, rounds: parts.map((p) => ({ rd: p.rd, d: p.d })) };
}
const holesOf = (hs) => (hs.length === 1 ? hs[0].long : hs.every((h) => !h.rd) ? holesWord(hs.map((h) => h.n)) : hs.slice(0, -1).map((h) => h.long).join("; ") + ` and ${hs[hs.length - 1].long}`);
const spanOf = (a, b) => (!a.rd ? `holes ${a.n}\u2013${b.n}` : a.rd === b.rd ? `round ${a.rd}, holes ${a.n}\u2013${b.n}` : `${a.long} to ${b.long}`);
/** (update 1459) who the words are about: you (your own rounds) or a player by name */
const voice = (who) => (who ? { Your: `${who}'s`, your: `${who}'s`, You: who, you: who, yourS: "their" } : { Your: "Your", your: "your", You: "You", you: "you", yourS: "your" });

/** Per-hole rates of the rounds kept on this device (finished holes only), to set this round against. */
export function recentBaseline(rounds) {
  const use = rounds.filter((r) => r && r.holes?.length).map(recapData).filter((d) => d.done.length >= 9).slice(0, 10);
  if (use.length < 2) return null;
  const sum = { holes: 0, sgHoles: 0, toPar: 0, sg: 0, OTT: 0, APP: 0, ARG: 0, PUTT: 0, fwy: 0, fwyN: 0, gir: 0, girN: 0, putts: 0, puttN: 0, drv: 0, drvN: 0, prox: 0, proxN: 0, ud: 0, udN: 0 };
  for (const d of use) {
    const c = d.c;
    sum.holes += d.done.length; sum.toPar += d.done.reduce((a, h) => a + h.toPar, 0);
    if (d.hasSG) { sum.sgHoles += d.done.length; sum.sg += d.sgTotal; for (const [k] of CATEGORIES) sum[k] += d.cat[k].sg; }
    sum.fwy += c.fwy; sum.fwyN += c.fwyN; sum.gir += c.gir; sum.girN += c.holes; sum.putts += c.putts; sum.puttN += c.puttHoles;
    sum.drv += c.driveYds; sum.drvN += c.drives; sum.prox += c.proxFt; sum.proxN += c.proxN; sum.ud += c.ud; sum.udN += c.udN;
  }
  const per = (v, n) => (n ? v / n : null);
  return {
    rounds: use.length,
    toParHole: per(sum.toPar, sum.holes),
    sgHole: sum.sgHoles ? Object.fromEntries([["total", sum.sg], ...CATEGORIES.map(([k]) => [k, sum[k]])].map(([k, v]) => [k, v / sum.sgHoles])) : null,
    fwyPct: per(100 * sum.fwy, sum.fwyN), girPct: per(100 * sum.gir, sum.girN), puttsHole: per(sum.putts, sum.puttN),
    drive: per(sum.drv, sum.drvN), prox: per(sum.prox, sum.proxN), udPct: per(100 * sum.ud, sum.udN),
  };
}

/* ------------------------------------ the words ------------------------------------ */
const shotKind = (x) => (x.cat === "PUTT" ? "putt" : x.cat === "OTT" ? "tee shot" : x.cat === "ARG" ? (x.startLie === "Bunker" ? "bunker shot" : x.from <= 30 ? "chip" : "pitch") : x.i === 0 ? "tee shot" : "approach");
/** "a 162 yds approach from the fairway to 8 ft" / "holed a 24 ft putt" */
export function shotPhrase(x) {
  const kind = shotKind(x);
  const club = x.club && x.cat !== "PUTT" ? ` (${x.club})` : "";
  const len = `${Math.round(x.from)}-${unit(x.startLie) === "ft" ? "foot" : "yard"}`;
  if (x.endLie === "Holed") return x.cat === "PUTT" ? `holed a ${len} putt` : `holed out a ${len} ${kind}${club}`;
  if (x.cat === "PUTT") return `a ${len} putt that left ${Math.round(x.to)} ft`;
  const from = `${len} ${kind}${club}${x.i === 0 ? "" : ` from ${LIE_WORD[x.startLie] || x.startLie}`}`;
  const to = x.endLie === "Penalty" ? "into a penalty area" : x.endLie === "Green" ? `to ${Math.round(x.to)} ft` : `into ${LIE_WORD[x.endLie] || x.endLie}${Number.isFinite(x.to) ? `, ${Math.round(x.to)} ${unit(x.endLie)} left` : ""}`;
  return `a ${from} ${to}`;
}
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/** The round in a few sentences: [{ tone, text }] (gain / loss / flat), the strongest first. */
export function storyOf(d, base, who = null) {
  const V = voice(who), RD = d.multi ? "week" : "round";
  const out = [];
  const n = d.done.length;
  if (!n) return out;
  if (d.hasSG) {
    const cats = CATEGORIES.map(([k, l]) => ({ k, l, ...d.cat[k] })).filter((c) => c.n);
    const best = [...cats].sort((a, b) => b.sg - a.sg)[0], worst = [...cats].sort((a, b) => a.sg - b.sg)[0];
    const gains = cats.filter((c) => c.sg > 0.1).sort((a, b) => b.sg - a.sg);
    if (gains.length >= 2 && gains.every((c) => c.k === "ARG" || c.k === "PUTT")) out.push({ tone: "gain", w: 3, text: `${V.Your} short game carried the ${RD}: ${fmtSG(d.cat.ARG.sg)} around the green and ${fmtSG(d.cat.PUTT.sg)} putting.` });
    else if (best && best.sg > 0.1) out.push({ tone: "gain", w: 3, text: `${best.l} was ${V.your} strength: ${fmtSG(best.sg)} strokes over ${s(best.n, "shot")}.` });
    if (worst && worst.sg < -0.1 && worst !== best) {
      let why = "";
      if (worst.k === "APP" && d.c.apps) why = ` ${d.c.appGreen} of ${d.c.apps} approaches found the green${d.c.proxN ? `, ${Math.round(d.c.proxFt / d.c.proxN)} ft from the hole on average` : ""}.`;
      else if (worst.k === "OTT") { const t = d.done.filter((h) => h.tee && h.par >= 4); const miss = t.filter((h) => h.tee !== "Fairway"); if (t.length) why = ` ${miss.length} of ${t.length} drives missed the fairway${d.done.some((h) => h.tee === "Penalty") ? `, with ${s(d.done.filter((h) => h.tee === "Penalty").length, "penalty")}` : ""}.`; }
      else if (worst.k === "PUTT") { const three = d.done.filter((h) => h.putts >= 3).length; if (three) why = ` ${s(three, "three-putt")} did the damage.`; }
      else if (worst.k === "ARG") { const ud = d.c.udN ? `${d.c.ud} of ${d.c.udN}` : null; if (ud) why = ` ${V.You} got up and down ${ud} times after missing the green.`; }
      out.push({ tone: "loss", w: 3, text: `${worst.l} cost ${V.you} ${fmtSG(-worst.sg).replace("+", "")} strokes.${why}` });
    }
  }
  // the best and worst stretch: three or more holes in a row
  const seq = d.holes.map((h) => (h.done ? h.toPar : null));
  let bestRun = null, worstRun = null;
  for (let a = 0; a < seq.length; a++) {
    let t = 0;
    for (let b = a; b < seq.length && seq[b] != null; b++) {
      if (d.holes[b].rd !== d.holes[a].rd) break; // (update 1459) a stretch stays inside one round
      t += seq[b];
      if (b - a > 5) break; // three to six holes
      if (b - a >= 2) {
        if (t < 0 && (!bestRun || t < bestRun.t || (t === bestRun.t && b - a > bestRun.b - bestRun.a))) bestRun = { a, b, t };
        if (t > 1 && (!worstRun || t > worstRun.t || (t === worstRun.t && b - a < worstRun.b - worstRun.a))) worstRun = { a, b, t };
      }
    }
  }
  const H = d.holes;
  if (bestRun) out.push({ tone: "gain", w: 2, text: `Best stretch: ${spanOf(H[bestRun.a], H[bestRun.b])}, ${-bestRun.t} under par.` });
  if (worstRun) out.push({ tone: "loss", w: 2, text: `Toughest stretch: ${spanOf(H[worstRun.a], H[worstRun.b])}, ${worstRun.t} over par.` });
  // bouncing back after a bogey or worse
  let chances = 0, backs = 0;
  for (let i = 0; i < seq.length - 1; i++) if (seq[i] > 0 && seq[i + 1] != null) { chances++; if (seq[i + 1] <= 0) backs++; }
  if (chances >= 2) out.push({ tone: backs / chances >= 0.6 ? "gain" : backs / chances < 0.34 ? "loss" : "flat", w: 1, text: `Bounce-backs: par or better ${backs} of ${chances} times after a bogey or worse.` });
  // where the strokes went
  if (d.hasSG) {
    const lost = d.done.filter((h) => h.sg != null && h.sg < 0).sort((a, b) => a.sg - b.sg);
    const all = lost.reduce((a, h) => a + h.sg, 0);
    const top = lost.slice(0, 3), topSum = top.reduce((a, h) => a + h.sg, 0);
    if (lost.length >= 5 && all < -1 && topSum / all >= 0.5) out.push({ tone: "loss", w: 2, text: `${Math.round((100 * topSum) / all)}% of the strokes ${V.you} lost came on ${holesOf([...top].sort((a, b) => H.indexOf(a) - H.indexOf(b)))}.` });
    const best = [...d.sgShots].sort((a, b) => b.sg - a.sg)[0], worst = [...d.sgShots].sort((a, b) => a.sg - b.sg)[0];
    if (best && best.sg >= 0.4) out.push({ tone: "gain", w: 2, text: `Shot of the ${d.multi ? "week" : "day"}: ${shotPhrase(best)} on ${best.hn} (${fmtSG(best.sg)}).` });
    if (worst && worst.sg <= -0.6) out.push({ tone: "loss", w: 1, text: `Costliest shot: ${shotPhrase(worst)} on ${worst.hn} (${fmtSG(worst.sg)}).` });
    // putting from close in
    const short = d.sgShots.filter((x) => x.cat === "PUTT" && x.from <= 8);
    if (short.length >= 4) { const made = short.filter((x) => x.endLie === "Holed").length; out.push({ tone: made / short.length >= 0.85 ? "gain" : made / short.length < 0.7 ? "loss" : "flat", w: 1, text: `Made ${made} of ${short.length} putts from 8 ft and in.` }); }
  }
  // against your recent rounds
  if (base?.sgHole && d.hasSG) {
    const diffs = CATEGORIES.map(([k, l]) => ({ l, v: d.cat[k].sg - base.sgHole[k] * n })).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
    const big = diffs[0];
    if (big && Math.abs(big.v) >= 0.5) out.push({ tone: big.v > 0 ? "gain" : "loss", w: 2, text: `Against your last ${base.rounds} rounds, ${big.l.toLowerCase()} was ${fmt1(Math.abs(big.v))} strokes ${big.v > 0 ? "better" : "worse"} than usual.` });
  } else if (base && base.toParHole != null) {
    const diff = d.done.reduce((a, h) => a + h.toPar, 0) - base.toParHole * n;
    if (Math.abs(diff) >= 1) out.push({ tone: diff < 0 ? "gain" : "loss", w: 1, text: `${fmt1(Math.abs(diff))} strokes ${diff < 0 ? "better" : "worse"} than your last ${base.rounds} rounds' average.` });
  }
  return out.sort((a, b) => b.w - a.w).slice(0, 6);
}

/* ------------------------------------ the page ------------------------------------ */
function section(title, kids, cls = "", sub = null) {
  return el("section", { class: `rr-sec ${cls}` }, [el("div", { class: "rr-sh" }, [el("h3", {}, title), sub ? el("span", { class: "rr-sub" }, sub) : null]), ...[].concat(kids)]);
}

function heroBlock(d, round, base) {
  const n = d.done.length;
  const tp = d.done.reduce((a, h) => a + h.toPar, 0);
  const score = d.done.reduce((a, h) => a + h.score, 0);
  const all = n === d.holes.length;
  const mix = scoreMix(d), nR = d.multi ? Math.max(1, d.done.length / 18) : 1; // (rounds played, in 18s: a part round counts as part)
  const facts = [
    // (update 1460) a week: the score and strokes gained a round, the week's totals under them
    d.multi ? ["Score / round", (score / nR).toFixed(1), `${toPar(tp)} for the week \u00b7 ${s(nR, "round")}`] : ["Score", String(score), all ? `${toPar(tp)}` : `thru ${n}`],
    d.hasSG ? (d.multi ? ["SG: Total / round", fmtSG(d.sgTotal / nR), `${fmtSG(d.sgTotal)} for the week`, sgTone(d.sgTotal)] : ["SG: Total", fmtSG(d.sgTotal), base?.sgHole ? `${fmtSG(d.sgTotal - base.sgHole.total * n)} vs recent` : `${s(d.sgShots.length, "shot")}`, sgTone(d.sgTotal)]) : null,
    ["Birdies+", String(mix.under), `${mix.pars} pars`],
    ["Bogeys+", String(mix.over), mix.dbl ? `${mix.dbl} double or worse` : "no doubles"],
  ].filter(Boolean);
  return el("div", { class: "rr-hero" }, facts.map(([k, v, sub, tone]) => el("div", { class: "rr-hf" }, [el("span", { class: "rr-k" }, k), el("b", { class: tone || "" }, v), el("small", {}, sub)])));
}

function storyBlock(d, base, who) {
  const lines = storyOf(d, base, who);
  if (!lines.length) return null;
  return section("The story", el("ul", { class: "rr-story" }, lines.map((l) => el("li", { class: l.tone }, l.text))), "rr-story-sec");
}

function sgBlock(d, base) {
  if (!d.hasSG) return null;
  const n = d.done.length;
  const rows = CATEGORIES.map(([k, l]) => ({ k, l, v: d.cat[k].sg, cnt: d.cat[k].n, avg: base?.sgHole ? base.sgHole[k] * n : null }));
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.v)), ...rows.map((r) => Math.abs(r.avg ?? 0)));
  const pct = (v) => (50 * Math.abs(v)) / max;
  const pos = (v) => 50 + (50 * v) / max;
  return section("Strokes gained", [
    el("div", { class: "rr-sgbars" }, rows.map((r) => el("div", { class: "rr-sgrow" }, [
      el("span", { class: "rr-sgl" }, [r.l, el("small", {}, s(r.cnt, "shot"))]),
      el("span", { class: "rr-sgtrack" }, [
        el("i", { class: "rr-mid" }),
        el("span", { class: `rr-sgfill ${sgTone(r.v)}`, style: r.v >= 0 ? `left:50%;width:${pct(r.v)}%` : `right:50%;width:${pct(r.v)}%` }),
        r.avg != null ? el("i", { class: "rr-avg", style: `left:${pos(r.avg)}%`, title: `Your recent average: ${fmtSG(r.avg)}` }) : null,
      ]),
      el("b", { class: `rr-sgv ${sgTone(r.v)}` }, fmtSG(r.v)),
    ]))),
    base?.sgHole ? el("p", { class: "rr-key" }, [el("i", { class: "rr-avg-key" }), `Your last ${base.rounds} rounds, over ${s(n, "hole")}`]) : null,
  ], "rr-sg", `${fmtSG(d.sgTotal)} total`);
}

function flowChart(d) {
  const H = d.holes;
  const done = d.done;
  if (done.length < 2) return null;
  const hasSG = d.hasSG;
  const runs = done.map((h) => h.run);
  const lo = Math.min(0, ...runs), hi = Math.max(0, ...runs);
  const sgMax = Math.max(0.5, ...H.map((h) => Math.abs(h.sg || 0)));
  return section("Round flow", [
    fitChart((W) => {
      const L = 34, R = 8, top = 12, lineH = 120, gap = 22, barH = hasSG ? 70 : 0, axis = 20;
      const total = top + lineH + (hasSG ? gap + barH : 0) + axis;
      const cw = (W - L - R) / H.length;
      const x = (i) => L + cw * (i + 0.5);
      const span = Math.max(2, hi - lo);
      const y = (v) => top + ((hi + (span - (hi - lo)) / 2 - v) / span) * lineH;
      const kids = [];
      // grid: whole strokes
      for (let v = Math.ceil(lo - (span - (hi - lo)) / 2); v <= hi + (span - (hi - lo)) / 2; v++) {
        if (span > 8 && v % 2) continue;
        kids.push(svg("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v === 0 ? "rr-g0" : "rr-g" }), svg("text", { x: L - 6, y: y(v) + 4, class: "rr-ax", "text-anchor": "end" }, toPar(v)));
      }
      // nine-hole split
      if (H.length === 18 && !d.multi) kids.push(svg("line", { x1: L + cw * 9, x2: L + cw * 9, y1: top, y2: total - axis, class: "rr-split" }));
      if (d.multi) H.forEach((h, i) => { if (i && h.rd !== H[i - 1].rd) kids.push(svg("line", { x1: L + cw * i, x2: L + cw * i, y1: top, y2: total - axis, class: "rr-split" })); });
      // the running score to par
      let path = "";
      H.forEach((h, i) => { if (h.done) path += `${path ? "L" : "M"}${x(i).toFixed(1)},${y(h.run).toFixed(1)}`; });
      kids.push(svg("path", { d: path, class: "rr-runline" }));
      H.forEach((h, i) => { if (h.done) kids.push(svg("circle", { cx: x(i), cy: y(h.run), r: Math.min(5, cw / 3.2), class: `rr-dot ${h.toPar < 0 ? "u" : h.toPar > 0 ? "o" : "e"}` }, svg("title", {}, `${cap(h.long)}: ${h.score} (${toPar(h.toPar)}), ${toPar(h.run)} for the ${d.multi ? "week" : "round"}`))); });
      const last = done[done.length - 1];
      kids.push(svg("text", { x: x(H.indexOf(last)), y: y(last.run) - 9, class: "rr-runlbl", "text-anchor": "middle" }, toPar(last.run)));
      // strokes gained, hole by hole
      if (hasSG) {
        const b0 = top + lineH + gap, mid = b0 + barH / 2;
        kids.push(svg("text", { x: L - 6, y: b0 + 4, class: "rr-ax", "text-anchor": "end" }, "SG"), svg("line", { x1: L, x2: W - R, y1: mid, y2: mid, class: "rr-g0" }));
        H.forEach((h, i) => {
          if (h.sg == null) return;
          const bh = (Math.abs(h.sg) / sgMax) * (barH / 2);
          kids.push(svg("rect", { x: x(i) - cw * 0.32, width: cw * 0.64, y: h.sg >= 0 ? mid - bh : mid, height: Math.max(1, bh), rx: 1.5, class: `rr-bar ${sgTone(h.sg)}` }, svg("title", {}, `${cap(h.long)}: ${fmtSG(h.sg)} strokes gained`)));
        });
      }
      if (d.multi) H.forEach((h, i) => { if (!i || h.rd !== H[i - 1].rd) { const n = H.filter((x2) => x2.rd === h.rd).length; kids.push(svg("text", { x: L + cw * (i + n / 2), y: total - 5, class: "rr-ax", "text-anchor": "middle" }, `Round ${h.rd}`)); } });
      else { const every = cw < 14 ? 3 : 1; H.forEach((h, i) => { if (i % every === 0 || i === H.length - 1) kids.push(svg("text", { x: x(i), y: total - 5, class: "rr-ax", "text-anchor": "middle" }, String(h.n))); }); }
      return svg("svg", { width: W, height: total, viewBox: `0 0 ${W} ${total}`, role: "img", "aria-label": `Score to par after each hole${hasSG ? ", and strokes gained on each hole" : ""}` }, kids);
    }),
    el("p", { class: "rr-key" }, [el("i", { class: "rr-sw u" }), "under par", el("i", { class: "rr-sw e" }), "par", el("i", { class: "rr-sw o" }), "over par", hasSG ? " · bars: strokes gained on each hole" : ""]),
  ], "rr-flow", d.multi ? "score to par after every hole of the week" : "score to par after each hole");
}

function scoreMix(d) {
  const m = { eagle: 0, birdie: 0, par: 0, bogey: 0, dbl: 0 };
  for (const h of d.done) { const t = h.toPar; if (t <= -2) m.eagle++; else if (t === -1) m.birdie++; else if (t === 0) m.par++; else if (t === 1) m.bogey++; else m.dbl++; }
  return { ...m, under: m.eagle + m.birdie, pars: m.par, over: m.bogey + m.dbl };
}

function cardBlock(d) {
  const nines = d.holes.length > 9 ? [d.holes.slice(0, 9), d.holes.slice(9)] : [d.holes];
  const anyPutts = d.done.some((h) => h.putts != null);
  const mark = (h) => {
    if (!h.done) return el("span", { class: "rr-m none" }, "—");
    const t = h.toPar;
    const c = t <= -2 ? "eagle" : t === -1 ? "birdie" : t === 0 ? "par" : t === 1 ? "bogey" : "dbl";
    return el("span", { class: `rr-m ${c}` }, String(h.score));
  };
  const sum = (hs, f) => hs.reduce((a, h) => a + (f(h) || 0), 0);
  const table = (hs, label) => {
    const fin = hs.filter((h) => h.done);
    const cols = [...hs.map((h) => h), null];
    return el("table", { class: "rr-card" }, [
      el("thead", {}, el("tr", {}, [el("th", {}, "Hole"), ...cols.map((h) => el("th", {}, h ? String(h.n) : label))])),
      el("tbody", {}, [
        el("tr", { class: "rr-par" }, [el("th", {}, "Par"), ...cols.map((h) => el("td", {}, h ? String(h.par) : String(sum(hs, (x) => x.par))))]),
        el("tr", { class: "rr-sc" }, [el("th", {}, "Score"), ...cols.map((h) => el("td", {}, h ? mark(h) : el("b", {}, fin.length ? String(sum(fin, (x) => x.score)) : "—")))]),
        anyPutts ? el("tr", { class: "rr-pu" }, [el("th", {}, "Putts"), ...cols.map((h) => el("td", {}, h ? (h.putts != null ? String(h.putts) : "") : String(sum(fin, (x) => x.putts))))]) : null,
        d.hasSG ? el("tr", { class: "rr-hsg" }, [el("th", {}, "SG"), ...cols.map((h) => { const v = h ? h.sg : hs.some((x) => x.sg != null) ? sum(hs, (x) => x.sg) : null; return el("td", { class: sgTone(v) }, v == null ? "" : (Math.round(v * 10) / 10).toFixed(1).replace("-0.0", "0.0")); })]) : null,
      ]),
    ]);
  };
  return section("Scorecard", [
    el("div", { class: "rr-cards" }, nines.map((hs, i) => el("div", { class: "rr-cardwrap" }, table(hs, nines.length > 1 ? (i ? "In" : "Out") : "Tot")))),
    el("p", { class: "rr-key" }, [el("span", { class: "rr-m birdie sm" }, "3"), "birdie", el("span", { class: "rr-m eagle sm" }, "2"), "eagle", el("span", { class: "rr-m bogey sm" }, "5"), "bogey", el("span", { class: "rr-m dbl sm" }, "6"), "double+"]),
  ], "rr-card-sec");
}

function mixBlock(d) {
  if (!d.done.length) return null;
  const m = scoreMix(d);
  const parts = [["eagle", "Eagle+", m.eagle], ["birdie", "Birdie", m.birdie], ["par", "Par", m.par], ["bogey", "Bogey", m.bogey], ["dbl", "Double+", m.dbl]].filter((p) => p[2]);
  const byPar = [3, 4, 5].map((p) => { const hs = d.done.filter((h) => h.par === p); return { p, n: hs.length, avg: hs.length ? hs.reduce((a, h) => a + h.toPar, 0) / hs.length : null }; }).filter((x) => x.n);
  const lim = Math.max(1, ...byPar.map((x) => Math.abs(x.avg)));
  const front = d.holes.slice(0, 9).filter((h) => h.done), back = d.holes.slice(9).filter((h) => h.done);
  const split = d.holes.length > 9 && front.length && back.length;
  return section("Scoring", [
    el("div", { class: "rr-mix" }, parts.map(([c, l, v]) => el("span", { class: `rr-seg ${c}`, style: `flex:${v}`, title: `${l}: ${v}` }, String(v)))),
    el("p", { class: "rr-key" }, parts.map(([c, l, v]) => el("span", { class: "rr-kv" }, [el("i", { class: `rr-sw ${c}` }), `${l} ${v}`]))),
    el("div", { class: "rr-pars" }, byPar.map((x) => el("div", { class: "rr-parrow" }, [
      el("span", {}, [`Par ${x.p}s`, el("small", {}, ` ${x.n}`)]),
      el("span", { class: "rr-sgtrack" }, [el("i", { class: "rr-mid" }), el("span", { class: `rr-sgfill ${x.avg < 0 ? "gain" : x.avg > 0 ? "loss" : "flat"}`, style: x.avg <= 0 ? `right:50%;width:${(50 * -x.avg) / lim}%` : `left:50%;width:${(50 * x.avg) / lim}%` })]),
      el("b", { class: x.avg < 0 ? "gain" : x.avg > 0 ? "loss" : "flat" }, `${x.avg > 0 ? "+" : x.avg < 0 ? "−" : ""}${Math.abs(x.avg).toFixed(2)}`),
    ]))),
    d.multi ? el("p", { class: "rr-split-line" }, d.rounds.filter((r) => r.d.done.length).map((r) => el("span", {}, [`R${r.rd} `, el("b", {}, toPar(r.d.done.reduce((a, h) => a + h.toPar, 0))), r.d.done.length === r.d.holes.length ? ` (${r.d.done.reduce((a, h) => a + h.score, 0)})` : ` thru ${r.d.done.length}`])))
    : split ? el("p", { class: "rr-split-line" }, [
      el("span", {}, ["Front ", el("b", {}, toPar(front.reduce((a, h) => a + h.toPar, 0))), ` (${front.reduce((a, h) => a + h.score, 0)})`]),
      el("span", {}, ["Back ", el("b", {}, toPar(back.reduce((a, h) => a + h.toPar, 0))), ` (${back.reduce((a, h) => a + h.score, 0)})`]),
    ]) : null,
  ], "rr-mix-sec", "average to par by hole length");
}

function statsBlock(d, base) {
  const c = d.c;
  const vs = (v, b, better = "up", f = (x) => Math.round(x)) => {
    if (b == null || v == null) return null;
    const diff = v - b;
    if (Math.abs(diff) < 0.5 && f === Math.round) return el("small", { class: "rr-vs flat" }, "same as usual");
    const good = better === "up" ? diff > 0 : diff < 0;
    return el("small", { class: `rr-vs ${good ? "gain" : "loss"}` }, `${diff > 0 ? "+" : "−"}${f(Math.abs(diff))} vs recent`);
  };
  const tiles = [];
  if (c.fwyN) tiles.push(["Fairways", `${c.fwy}/${c.fwyN}`, `${Math.round((100 * c.fwy) / c.fwyN)}%`, vs((100 * c.fwy) / c.fwyN, base?.fwyPct, "up", (x) => `${Math.round(x)}%`)]);
  if (c.holes) tiles.push(["Greens in reg.", `${c.gir}/${c.holes}`, `${Math.round((100 * c.gir) / c.holes)}%`, vs((100 * c.gir) / c.holes, base?.girPct, "up", (x) => `${Math.round(x)}%`)]);
  if (c.puttHoles) tiles.push(["Putts", String(c.putts), `${(c.putts / c.puttHoles).toFixed(2)} a hole`, vs(c.putts / c.puttHoles, base?.puttsHole, "down", (x) => x.toFixed(2))]);
  if (c.udN) tiles.push(["Scrambling", `${c.ud}/${c.udN}`, `${Math.round((100 * c.ud) / c.udN)}%`, vs((100 * c.ud) / c.udN, base?.udPct, "up", (x) => `${Math.round(x)}%`)]);
  if (c.drives) tiles.push(["Avg. drive", `${Math.round(c.driveYds / c.drives)}`, `yds · ${s(c.drives, "drive")}`, vs(c.driveYds / c.drives, base?.drive, "up", (x) => `${Math.round(x)} yds`)]);
  if (c.proxN) tiles.push(["Approach prox.", `${Math.round(c.proxFt / c.proxN)}`, `ft · ${c.proxN} on the green`, vs(c.proxFt / c.proxN, base?.prox, "down", (x) => `${Math.round(x)} ft`)]);
  if (c.puttHoles) tiles.push(["3-putts", String(c.threePutts), c.threePutts ? holesOf(d.done.filter((h) => h.putts >= 3)) : "none", null]);
  const made = d.shots.filter((x) => x.cat === "PUTT" && x.endLie === "Holed" && Number.isFinite(x.from));
  if (made.length) tiles.push(["Putts holed", `${Math.round(made.reduce((a, x) => a + x.from, 0))}`, `ft in all · longest ${Math.round(Math.max(...made.map((x) => x.from)))} ft`, null]);
  const pens = d.done.reduce((a, h) => a + h.pens, 0);
  if (d.shots.length) tiles.push(["Penalties", String(pens), pens ? holesOf(d.done.filter((h) => h.pens)) : "clean card", null]);
  if (!tiles.length) return null;
  return section("Key stats", el("div", { class: "rr-tiles" }, tiles.map(([k, v, sub, delta]) => el("div", { class: "rr-tile" }, [el("span", { class: "rr-k" }, k), el("b", {}, v), el("small", {}, sub), delta]))), "rr-stats", base ? `against your last ${base.rounds} rounds on this device` : null);
}

function teeBlock(d) {
  const tees = d.done.filter((h) => h.tee && h.par >= 4); // (update 1460) par 4s and 5s only: a par 3's tee shot is an approach
  if (tees.length < 3) return null;
  const order = ["Fairway", "Rough", "Bunker", "Recovery", "Green", "Penalty", "Missed"];
  const cnt = {};
  for (const h of tees) cnt[h.tee] = (cnt[h.tee] || 0) + 1;
  const parts = order.filter((k) => cnt[k]).map((k) => [k, cnt[k]]);
  const tshots = d.sgShots.filter((x) => x.cat === "OTT");
  /* (update 1462) every drive: its length, where it finished, its club, and how far left (−) or right (+) it went: yards off the
     target line as entered, or for a tour round, off the line the field's drives took on that hole (Strategy Maps) */
  const offOf = (x) => { const v = x.offFix != null ? x.offFix : x.missOff; return v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v); };
  const all = d.shots.filter((x) => x.i === 0 && x.par >= 4 && x.endLie).map((x) => {
    const ok = x.endLie !== "Penalty" && Number.isFinite(x.from) && Number.isFinite(x.to);
    return { x, hole: x.hole, hn: x.hn, hl: x.hl || String(x.hole), yds: ok ? x.from - (x.endLie === "Green" ? x.to / 3 : x.to) : null, lie: x.endLie, sg: x.sg, club: x.club || null, off: offOf(x),
      side: offOf(x) != null ? (Math.abs(offOf(x)) < 0.5 ? null : offOf(x) < 0 ? "Left" : "Right") : x.endLie !== "Fairway" && (x.teeMiss === "Left" || x.teeMiss === "Right") ? x.teeMiss : null }; // (update 1463: the side, as entered)
  });
  const drives = all.filter((v) => v.yds != null);
  const kids = [
    el("div", { class: "rr-mix" }, parts.map(([k, v]) => el("span", { class: `rr-seg lie-${k.toLowerCase()}`, style: `flex:${v}`, title: `${k}: ${v}` }, String(v)))),
    el("p", { class: "rr-key" }, parts.map(([k, v]) => el("span", { class: "rr-kv" }, [el("i", { class: `rr-sw lie-${k.toLowerCase()}` }), `${k} ${v}`]))),
  ];
  const tip = (dv) => svg("title", {}, `${cap(dv.hn)}: ${Math.round(dv.yds)} yds${dv.club ? ` (${dv.club})` : ""}, ${dv.lie.toLowerCase()}${dv.off != null ? `, ${sideTxt(dv.off)}` : ""}${dv.sg != null ? ` (${fmtSG(dv.sg)})` : ""}`);
  const disp = drives.filter((v) => v.off != null);
  if (disp.length >= 3) {
    // the dispersion: across, yards left or right; up, how far it went
    const m = Math.max(15, ...disp.map((v) => Math.abs(v.off))), X = Math.ceil((m + 3) / 10) * 10;
    const mn = Math.min(...disp.map((v) => v.yds)), mx = Math.max(...disp.map((v) => v.yds));
    const lo = Math.floor((mn - 5) / 20) * 20, hi = Math.ceil((mx + 5) / 20) * 20;
    const nL = disp.filter((v) => v.off < -0.5).length, nR = disp.filter((v) => v.off > 0.5).length, avgOff = disp.reduce((t, v) => t + v.off, 0) / disp.length;
    const spread = Math.sqrt(disp.reduce((t, v) => t + (v.off - avgOff) ** 2, 0) / disp.length);
    kids.push(el("p", { class: "rr-how" }, disp.some((v) => v.x.offFix != null) ? "Each dot is a drive. Across: yards left or right of the line the field's drives took on that hole. Up: how far it went." : "Each dot is a drive. Across: yards left or right of the target, as entered. Up: how far it went."));
    kids.push(fitChart((W) => {
      const L = 40, R = 12, top = 10, H = 200, B = 30, total = top + H + B, cxm = L + (W - L - R) / 2;
      const x = (v) => cxm + (v / X) * ((W - L - R) / 2), y = (v) => top + H - ((v - lo) / (hi - lo)) * H;
      const k = [];
      for (let v = lo; v <= hi; v += hi - lo > 100 ? 40 : 20) k.push(svg("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: "rr-g" }), svg("text", { x: L - 6, y: y(v) + 4, class: "rr-ax", "text-anchor": "end" }, String(v)));
      k.push(svg("text", { x: L + 4, y: top + 12, class: "rr-ax" }, "length, yds"));
      const st = X > 40 ? 20 : 10;
      for (let v = -X; v <= X; v += st) k.push(svg("line", { x1: x(v), x2: x(v), y1: top, y2: top + H, class: v ? "rr-g" : "rr-g0" }), svg("text", { x: x(v), y: top + H + 16, class: "rr-ax", "text-anchor": "middle" }, v === 0 ? "0" : `${Math.abs(v)} ${v < 0 ? "L" : "R"}`));
      k.push(svg("text", { x: W - R, y: total - 2, class: "rr-ax", "text-anchor": "end" }, "left / right, yds"));
      disp.forEach((dv) => k.push(svg("circle", { cx: x(Math.max(-X, Math.min(X, dv.off))), cy: y(dv.yds), r: 5.5, class: `rr-dot lie-${dv.lie.toLowerCase()}` }, tip(dv))));
      return svg("svg", { width: W, height: total, viewBox: `0 0 ${W} ${total}`, role: "img", "aria-label": "Each drive: yards left or right against how far it went, coloured by where it finished" }, k);
    }, "rr-disp"));
    kids.push(el("p", { class: "rr-split-line" }, [el("span", {}, [el("b", {}, String(nL)), " left"]), el("span", {}, [el("b", {}, String(nR)), " right"]), el("span", {}, [el("b", {}, sideTxt(avgOff)), " on average"]), el("span", {}, [el("b", {}, `\u00b1${Math.round(spread)} yds`), " spread"])]));
  } else if (all.some((v) => v.side)) {
    /* (update 1463) the side each drive missed the fairway, as entered: left, the fairway, right (and any whose side wasn't given) */
    const nL = all.filter((v) => v.side === "Left").length, nR = all.filter((v) => v.side === "Right").length, nF = all.filter((v) => v.lie === "Fairway").length, nU = all.length - nL - nR - nF;
    const seg = (n, c, t) => (n ? el("span", { class: `rr-seg ${c}`, style: `flex:${n}`, title: `${t}: ${n}` }, String(n)) : null);
    kids.push(el("p", { class: "rr-how" }, "Where the drives went: missed left, found the fairway, missed right."));
    kids.push(el("div", { class: "rr-mix rr-lfr" }, [seg(nL, "rr-side", "Missed left"), seg(nF, "lie-fairway", "Fairway"), seg(nR, "rr-side", "Missed right"), seg(nU, "lie-missed", "Missed, side not given")]));
    kids.push(el("p", { class: "rr-split-line" }, [el("span", {}, [el("b", {}, String(nL)), " left"]), el("span", {}, [el("b", {}, String(nF)), " fairway"]), el("span", {}, [el("b", {}, String(nR)), " right"]), nU ? el("span", {}, [el("b", {}, String(nU)), " missed, side not given"]) : null]));
  }
  if (disp.length < 3 && drives.length >= 3) {
    const mn = Math.min(...drives.map((x) => x.yds)), mx = Math.max(...drives.map((x) => x.yds));
    const lo = Math.floor((mn - 10) / 20) * 20, hi = Math.ceil((mx + 10) / 20) * 20;
    kids.push(fitChart((W) => {
      const L = 8, R = 8, Hh = 64, x = (v) => L + ((v - lo) / (hi - lo)) * (W - L - R);
      const k = [svg("line", { x1: L, x2: W - R, y1: 30, y2: 30, class: "rr-g" })];
      for (let v = lo; v <= hi; v += (hi - lo > 120 ? 40 : 20)) k.push(svg("line", { x1: x(v), x2: x(v), y1: 26, y2: 34, class: "rr-g" }), svg("text", { x: x(v), y: 52, class: "rr-ax", "text-anchor": "middle" }, String(v)));
      drives.forEach((dv, i) => k.push(svg("circle", { cx: x(dv.yds), cy: 30 + ((i % 3) - 1) * 7, r: 5.5, class: `rr-dot lie-${dv.lie.toLowerCase()}` }, tip(dv))));
      k.push(svg("text", { x: W - R, y: 12, class: "rr-ax", "text-anchor": "end" }, "drive length, yds"));
      return svg("svg", { width: W, height: Hh, viewBox: `0 0 ${W} ${Hh}`, role: "img", "aria-label": "Each drive's length, coloured by where it finished" }, k);
    }, "rr-drives"));
  }
  // (update 1462) by club where the drives have one, else by how far they went; each row opens to its drives
  const byClub = all.filter((v) => v.club).length >= Math.max(3, all.length * 0.6) && new Set(all.map((v) => v.club).filter(Boolean)).size >= 2; // (one club for every drive: by distance instead)
  const groups = new Map();
  for (const v of all) {
    const k = byClub ? v.club || "No club" : v.yds == null ? "Penalty" : `${Math.floor(v.yds / 20) * 20}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(v);
  }
  let rows = [...groups.entries()].map(([k, vs]) => ({ k, vs, n: vs.length, fw: vs.filter((v) => v.lie === "Fairway").length, sg: vs.reduce((t, v) => t + (v.sg || 0), 0),
    len: vs.filter((v) => v.yds != null), off: vs.filter((v) => v.off != null) }));
  rows.sort(byClub ? (a, b) => b.n - a.n : (a, b) => (a.k === "Penalty") - (b.k === "Penalty") || Number(b.k) - Number(a.k));
  if (rows.length >= 2) {
    const lim = Math.max(0.5, ...rows.map((r) => Math.abs(r.sg)));
    const lab = (r) => (byClub || r.k === "Penalty" ? r.k : `${r.k}\u2013${Number(r.k) + 19} yds`);
    kids.push(el("p", { class: "rr-how" }, byClub ? "By club: drives, fairways, average length and miss, and strokes gained. Tap a row for its drives." : "By how far each drive went: fairways, average miss and strokes gained. Tap a row for its drives."));
    kids.push(el("div", { class: "rr-pars rr-bands rr-teeby" }, rows.map((r) => el("details", { class: "rr-band" }, [
      el("summary", { class: "rr-parrow" }, [
        el("span", {}, [lab(r), el("small", {}, [` ${r.fw}/${r.n} fwy`, byClub && r.len.length ? ` \u00b7 ${Math.round(r.len.reduce((t, v) => t + v.yds, 0) / r.len.length)} yds` : "", r.off.length ? ` \u00b7 ${sideTxt(r.off.reduce((t, v) => t + v.off, 0) / r.off.length)}` : r.vs.some((v) => v.side) ? ` \u00b7 ${r.vs.filter((v) => v.side === "Left").length} L, ${r.vs.filter((v) => v.side === "Right").length} R` : ""].join(""))]),
        el("span", { class: "rr-sgtrack" }, [el("i", { class: "rr-mid" }), el("span", { class: `rr-sgfill ${sgTone(r.sg)}`, style: r.sg >= 0 ? `left:50%;width:${(50 * r.sg) / lim}%` : `right:50%;width:${(50 * -r.sg) / lim}%` })]),
        el("b", { class: sgTone(r.sg) }, fmtSG(r.sg)),
      ]),
      el("ol", { class: "rr-bandshots" }, [...r.vs].sort((p, q) => (p.x.rdn || 0) - (q.x.rdn || 0) || p.hole - q.hole).map((v) => el("li", {}, [el("span", { class: "rr-hn" }, v.hl),
        el("span", { class: "rr-st" }, [v.yds != null ? `${Math.round(v.yds)} yds` : "Penalty", v.club && !byClub ? ` (${v.club})` : "", v.yds != null ? `, ${v.lie.toLowerCase()}` : "", v.off != null ? `, ${sideTxt(v.off)}` : v.side ? ` ${v.side.toLowerCase()}` : ""].join("")),
        el("b", { class: sgTone(v.sg) }, v.sg != null ? fmtSG(v.sg) : "")]))),
    ]))));
  }
  return section("Off the tee", kids, "rr-tee", tshots.length ? `${fmtSG(d.cat.OTT.sg)} strokes gained` : null);
}
const sideTxt = (v) => (Math.abs(v) < 0.5 ? "on line" : `${Math.round(Math.abs(v))} yd${Math.round(Math.abs(v)) === 1 ? "" : "s"} ${v < 0 ? "left" : "right"}`);

function approachBlock(d) {
  const ap = d.sgShots.filter((x) => (x.cat === "APP" || (x.cat === "ARG" && x.startLie !== "Green")) && Number.isFinite(x.from) && x.endLie);
  if (ap.length < 3) return null;
  const on = (x) => x.endLie === "Green" || x.endLie === "Holed";
  const ftOf = (x) => (x.endLie === "Holed" ? 0 : x.endLie === "Green" ? x.to : null);
  const tee3 = (x) => x.i === 0; // (update 1457) a par 3's tee shot: Approach in the tour's strokes gained, but kept out of the distance rows
  const maxIn = Math.max(60, ...ap.map((x) => x.from));
  const maxFt = Math.max(30, ...ap.filter(on).map(ftOf));
  const xHi = Math.ceil(maxIn / 25) * 25, yHi = Math.min(120, Math.ceil(maxFt / 10) * 10);
  const greens = ap.filter(on).length;
  // strokes gained by the distance each shot started from (shots after the tee), then the par 3 tee shots on their own
  const rest = ap.filter((x) => !tee3(x));
  const bands = [[0, 50, "Inside 50"], [50, 100, "50–100"], [100, 150, "100–150"], [150, 200, "150–200"], [200, 9999, "200+"]]
    .map(([lo, hi, l]) => ({ l, xs: rest.filter((x) => x.from >= lo && x.from < hi) }));
  bands.push({ l: "Par 3 tees", xs: ap.filter(tee3), tee: true });
  const rows = bands.filter((r) => r.xs.length).map((r) => ({ ...r, n: r.xs.length, on: r.xs.filter(on).length, sg: r.xs.reduce((t, x) => t + x.sg, 0) }));
  const lim = Math.max(0.5, ...rows.map((r) => Math.abs(r.sg)));
  const shotRow = (x) => el("li", {}, [el("span", { class: "rr-hn" }, x.hl || String(x.hole)), el("span", { class: "rr-st" }, cap(shotPhrase(x))), el("b", { class: sgTone(x.sg) }, fmtSG(x.sg))]);
  return section("Approach & short game", [
    el("p", { class: "rr-how" }, "Each dot is one shot. Across: yards to the pin before the shot. Up: feet from the pin after it, for shots that finished on the green (0 = holed). Shots that missed the green sit in the top row. Diamonds are par 3 tee shots."),
    fitChart((W) => {
      const L = 54, R = 10, top = 34, H = 170, B = 30;
      const total = top + H + B;
      const x = (v) => L + (v / xHi) * (W - L - R);
      const y = (ft) => top + H - (Math.min(ft, yHi) / yHi) * H;
      const k = [];
      for (let v = 0; v <= yHi; v += yHi > 60 ? 20 : 10) k.push(svg("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v ? "rr-g" : "rr-g0" }), svg("text", { x: L - 6, y: y(v) + 4, class: "rr-ax", "text-anchor": "end" }, v === yHi ? `${v} ft` : v === 0 ? "holed" : `${v}`));
      for (let v = 0; v <= xHi; v += xHi > 150 ? 50 : 25) k.push(svg("text", { x: x(v), y: top + H + 16, class: "rr-ax", "text-anchor": "middle" }, String(v)));
      k.push(svg("text", { x: W - R, y: total - 2, class: "rr-ax", "text-anchor": "end" }, "yds to the pin"));
      // missed greens sit in a row above the chart
      k.push(svg("rect", { x: L, y: 2, width: W - L - R, height: top - 12, class: "rr-missband" }), svg("text", { x: L - 6, y: 2 + (top - 12) / 2 + 4, class: "rr-ax", "text-anchor": "end" }, "missed"));
      ap.forEach((a, i) => {
        const ft = ftOf(a);
        const cx = x(a.from), cy = ft == null ? 2 + (top - 12) / 2 + ((i % 3) - 1) * 4 : y(ft);
        const cls = `rr-dot ${ft == null ? "rr-miss" : sgTone(a.sg)}${a.endLie === "Holed" ? " holed" : ""}`;
        const tip = svg("title", {}, `${cap(a.hn)}: ${cap(shotPhrase(a))} (${fmtSG(a.sg)})`);
        k.push(tee3(a) ? svg("rect", { x: cx - 5, y: cy - 5, width: 10, height: 10, transform: `rotate(45 ${cx} ${cy})`, class: cls }, tip) : svg("circle", { cx, cy, r: 5.5, class: cls }, tip));
      });
      return svg("svg", { width: W, height: total, viewBox: `0 0 ${W} ${total}`, role: "img", "aria-label": "Each approach: yards to the pin before it against feet from the pin after it" }, k);
    }, "rr-prox"),
    el("p", { class: "rr-key" }, [["gain", "gained"], ["loss", "lost"], ["rr-miss", "missed the green"], ["rr-dia", "par 3 tee shot"]].map(([c, t]) => el("span", { class: "rr-kv" }, [el("i", { class: `rr-sw ${c}` }), t])).concat(el("span", {}, `${greens} of ${ap.length} on the green`))),
    el("p", { class: "rr-how" }, "Strokes gained by where each shot started. Tap a row to see its shots."),
    el("div", { class: "rr-pars rr-bands" }, rows.map((r) => el("details", { class: "rr-band" }, [
      el("summary", { class: `rr-parrow${r.tee ? " rr-tee3" : ""}` }, [
        el("span", {}, [r.l, el("small", {}, ` ${r.on}/${r.n} on`)]),
        el("span", { class: "rr-sgtrack" }, [el("i", { class: "rr-mid" }), el("span", { class: `rr-sgfill ${sgTone(r.sg)}`, style: r.sg >= 0 ? `left:50%;width:${(50 * r.sg) / lim}%` : `right:50%;width:${(50 * -r.sg) / lim}%` })]),
        el("b", { class: sgTone(r.sg) }, fmtSG(r.sg)),
      ]),
      el("ol", { class: "rr-bandshots" }, [...r.xs].sort((p, q) => (p.rdn || 0) - (q.rdn || 0) || p.hole - q.hole).map(shotRow)),
    ]))),
  ], "rr-app", "how close your approaches finished");
}

function puttBlock(d) {
  const pt = d.shots.filter((x) => x.cat === "PUTT" && Number.isFinite(x.from) && x.endLie);
  if (pt.length < 4) return null;
  const bands = [[0, 5, "0–5 ft"], [5, 10, "5–10 ft"], [10, 20, "10–20 ft"], [20, 40, "20–40 ft"], [40, 999, "40+ ft"]]
    .map(([a, b, l]) => { const xs = pt.filter((x) => x.from >= a && x.from < b); return { l, n: xs.length, made: xs.filter((x) => x.endLie === "Holed").length, sg: xs.reduce((t, x) => t + (x.sg || 0), 0) }; }).filter((b) => b.n);
  const first = d.done.map((h) => pt.find((x) => x.hole === h.n && (x.rdn || 0) === (h.rd || 0))).filter(Boolean);
  const avgFirst = first.length ? first.reduce((a, x) => a + x.from, 0) / first.length : null;
  const lags = pt.filter((x) => x.from >= 20 && x.endLie === "Green");
  const lagLeft = lags.length ? lags.reduce((a, x) => a + x.to, 0) / lags.length : null;
  return section("Putting", [
    el("div", { class: "rr-pbars" }, bands.map((b) => el("div", { class: "rr-pbar" }, [
      el("span", { class: "rr-pl" }, b.l),
      el("span", { class: "rr-ptrack" }, el("span", { class: "rr-pfill", style: `width:${(100 * b.made) / b.n}%` })),
      el("b", {}, `${b.made}/${b.n}`),
      el("small", { class: sgTone(b.sg) }, fmtSG(b.sg)),
    ]))),
    el("p", { class: "rr-facts" }, [
      avgFirst != null ? el("span", {}, ["First putts ", el("b", {}, `${Math.round(avgFirst)} ft`), " on average"]) : null,
      lagLeft != null ? el("span", {}, ["Lags from 20 ft+ left ", el("b", {}, `${fmt1(lagLeft)} ft`)]) : null,
    ]),
  ], "rr-putt", `${fmtSG(d.cat.PUTT.sg)} strokes gained`);
}

function shotsBlock(d) {
  if (d.sgShots.length < 6) return null;
  const by = [...d.sgShots].sort((a, b) => b.sg - a.sg);
  const best = by.slice(0, 3).filter((x) => x.sg > 0), worst = by.slice(-3).reverse().filter((x) => x.sg < 0);
  const row = (x) => el("li", {}, [el("span", { class: "rr-hn" }, x.hl || String(x.hole)), el("span", { class: "rr-st" }, cap(shotPhrase(x))), el("b", { class: sgTone(x.sg) }, fmtSG(x.sg))]);
  return section(d.multi ? "Shots of the week" : "Shots of the day", el("div", { class: "rr-best" }, [
    best.length ? el("div", {}, [el("h4", { class: "gain" }, "Best"), el("ol", {}, best.map(row))]) : null,
    worst.length ? el("div", {}, [el("h4", { class: "loss" }, "Costliest"), el("ol", {}, worst.map(row))]) : null,
  ]), "rr-shots");
}

function clubBlock(d) {
  const by = new Map();
  for (const x of d.sgShots) {
    if (!x.club || x.cat === "PUTT") continue;
    const k = x.club;
    const r = by.get(k) || { k, n: 0, sg: 0, grp: x.clubCat || clubGroupOf(x.club) };
    r.n++; r.sg += x.sg; by.set(k, r);
  }
  const rows = [...by.values()];
  if (rows.length < 3) return null;
  const ORDER = ["Driver", "Fairway Wood", "Hybrid", "Iron", "Wedge", "Other"];
  const num = (k) => ({ PW: 10, GW: 11, AW: 11, SW: 12, LW: 13 }[String(k).toUpperCase()] ?? (parseInt(k) || 0));
  rows.sort((a, b) => ORDER.indexOf(a.grp) - ORDER.indexOf(b.grp) || num(a.k) - num(b.k) || a.k.localeCompare(b.k));
  const lim = Math.max(0.5, ...rows.map((r) => Math.abs(r.sg)));
  return section("By club", el("div", { class: "rr-pars" }, rows.map((r) => el("div", { class: "rr-parrow" }, [
    el("span", {}, [r.k, el("small", {}, ` ${r.n}`)]),
    el("span", { class: "rr-sgtrack" }, [el("i", { class: "rr-mid" }), el("span", { class: `rr-sgfill ${sgTone(r.sg)}`, style: r.sg >= 0 ? `left:50%;width:${(50 * r.sg) / lim}%` : `right:50%;width:${(50 * -r.sg) / lim}%` })]),
    el("b", { class: sgTone(r.sg) }, fmtSG(r.sg)),
  ]))), "rr-club", "strokes gained with each club (putter aside)");
}

/** The whole recap. others: this player's other rounds (the copies on this device), for "against your recent rounds". */
/** opts (update 1459): who (a player's name, for "Scheffler's short game…"; none: you), card (an element shown as the
 *  scorecard instead of the recap's own, or false for none), hero (more facts for the top row: [label, value, note]),
 *  note (the line under it all; false for none). */
export function roundRecap(round, { others = [], who = null, card, hero = [], note } = {}) {
  const d = recapData(round);
  const base = recentBaseline(others.filter((r) => r.id !== round.id && r.status === "complete"));
  if (!d.done.length) return el("div", { class: "rr" }, el("p", { class: "muted center" }, "No holes finished yet: the recap fills in as you play."));
  const heroEl = heroBlock(d, round, base);
  for (const [k, v, sub] of hero) heroEl.append(el("div", { class: "rr-hf" }, [el("span", { class: "rr-k" }, k), el("b", {}, v), el("small", {}, sub || "")]));
  const cardEl = card === false ? null : card ? section("Scorecard", card, "rr-card-sec rr-card-ext") : d.multi ? null : cardBlock(d);
  const noteTxt = note === false ? null : note || (d.hasSG ? "Strokes gained is measured against the scoring-average baseline by lie and distance. Full charts: Analyze \u2192 Player Stats \u2192 Entered Rounds." : null);
  return el("div", { class: "rr" }, [
    heroEl,
    storyBlock(d, base, who),
    el("div", { class: "rr-cols" }, [sgBlock(d, base), mixBlock(d)]),
    flowChart(d),
    cardEl,
    statsBlock(d, base),
    el("div", { class: "rr-cols" }, [teeBlock(d), puttBlock(d)]),
    approachBlock(d),
    el("div", { class: "rr-cols" }, [shotsBlock(d), clubBlock(d)]),
    noteTxt ? el("p", { class: "muted small center rr-note" }, noteTxt) : null,
  ]);
}
