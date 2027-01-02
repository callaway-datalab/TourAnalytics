// (update 1199) The Rankings page: one stat at a time (picked by group and tab, or from the full list), where everyone
// sits (a histogram in the rank colours), the rankings (top, the player picked in the header and their neighbours, the
// bottom; the full table behind a button), then the tour's stories for that stat: category leaders, hot & cold, steadiest
// & streakiest, in the field, biggest movers, your players, best single rounds and elite rounds.
// Takes S first: the Stats page's state and helpers (see sgDashboard.js), read live.
import { el, fmtSG, favoriteKeys, filterOptions } from "./sgShared.js";
import { statDef, foulRate, FOUL_BALLS } from "./sg.js";
import { formUnits } from "./sgHero.js";
import { formN, pctOfRank, rankColor } from "./defs.js";
import { formBoard, stretchBoard } from "./sgSummary.js";
import { pmSel, pmPageHead } from "./sgPremium.js";

const T2G = ["OTT", "APP", "ARG"];
const ELITE = new Set(["form1", "stretch"]); /* (update 1203) Elite Round Share / Elite Stretches: on this page too */
const CAT_SHORT = { OTT: "Off the tee", APP: "Approach", ARG: "Around the green", PUTT: "Putting" };
// The groups (pills) and their stats (tabs). "sg:" ids are strokes gained with the categories picked.
const GROUPS = [
  ["sg", "Strokes gained", [["sg:", "Total"], ["sg:OTT", "Off the tee"], ["sg:APP", "Approach"], ["sg:ARG", "Around the green"], ["sg:PUTT", "Putting"], ["sg:T2G", "Tee to green"]]],
  ["scoring", "Scoring", [["scoring", "Scoring avg"], ["birdiesRd", "Birdies / round"], ["bogey", "Bogey avoidance"], ["par3", "Par 3s"], ["par4", "Par 4s"], ["par5", "Par 5s"], ["eagles", "Eagles / round"], ["bogeysRd", "Bogeys / round"], ["dblBogeysRd", "Doubles / round"], ["birdie", "Birdie %"], ["parOrBetter", "Par or better %"], ["parsRd", "Pars / round"]]],
  /* (update 1403) GIR %, the launch numbers, Foul Balls and the left / right misses are Driving */
  ["driving", "Driving", [["drive", "Distance"], ["fwy", "Fairways %"], ["gir", "GIR % (Par 4/5)"], ["ballSpeed", "Ball speed"], ["clubSpeed", "Club speed"], ["backSpin", "Back spin"], ["launchAngle", "Launch angle"], ["sideAngle", "Side angle"], ["apex", "Apex"], ["foulBalls", "Foul Ball %"]]],
  ["approach", "Approach", [["prox", "Proximity"], ["hitGreen", "Hit green %"], ["pinHigh", "Pin-high %"], ["onLine", "On-line %"]]],
  ["short", "Short game", [["scramble", "Scrambling %"], ["ud", "Up & down %"]]],
  ["putting", "Putting", [["putts", "Putts / round"], ["threePutt", "3-putt avoidance"], ["make", "Made putt %"], ["goodLag", "Good lag %"]]],
];
const KNOWN = new Set(GROUPS.flatMap(([, , xs]) => xs.map(([id]) => id)));
/* (update 1403) the data's own count columns (1406: the tee misses left / right aren't listed either); the foul-ball columns are in
   Foul Balls; the other misses aren't listed */
const isFoulX = (k) => /^x:.*foul/.test(String(k));
const isOtherMiss = (k) => /^x:.*(other.*miss|miss.*other)/.test(String(k));
const teeMissSide = (k) => { const q = String(k); return /^x:/.test(q) && /miss/.test(q) && !isFoulX(q) && !isOtherMiss(q) ? (/left/.test(q) ? "Left" : /right/.test(q) ? "Right" : null) : null; };
const teeMissLabel = (k) => `OTT Miss ${teeMissSide(k)}`;

/** The stat on screen, as an id from GROUPS ("sg:" + categories for strokes gained). */
function curId(S) {
  if (ELITE.has(S.st.statWanted)) return S.st.statWanted; /* (update 1203) */
  if (!S.isSG()) return S.statKey;
  const c = S.st.cats || [];
  if (!c.length) return "sg:";
  if (c.length === 1) return `sg:${c[0]}`;
  if (c.length === 3 && T2G.every((k) => c.includes(k))) return "sg:T2G";
  return "sg:multi";
}
/** What a stat id is called in the title. */
function titleOf(S, id) {
  if (ELITE.has(id)) { const c = (S.st.cats || []).length === 1 ? S.st.cats[0] : ""; return `${id === "form1" ? "Elite Round Share" : "Elite Stretches"} · SG: ${c ? CAT_SHORT[c] || c : "Total"}`; }
  if (id === "sg:") return "SG: Total per round";
  if (id === "sg:T2G") return "SG: Tee to green per round";
  if (id === "sg:multi") return `SG: ${(S.st.cats || []).map((k) => CAT_SHORT[k] || k).join(" + ")} per round`;
  if (id.startsWith("sg:")) return `SG: ${CAT_SHORT[id.slice(3)] || id.slice(3)} per round`;
  if (teeMissSide(id)) return teeMissLabel(id);
  return statDef(id).label;
}
/** Can this id be shown with the data loaded? */
function has(S, id) {
  if (id.startsWith("sg:")) { if (!S.statList.includes("sg")) return false; if (id === "sg:") return true; const ks = id === "sg:T2G" ? T2G : [id.slice(3)]; return !S.isSG() || ks.every((k) => S.catsAvail.some(([c]) => c === k)); }
  return S.statList.includes(id);
}
function pick(S, id) {
  const st = S.st;
  if (id === "stretch" || id === "form1") { st.statWanted = id; st.cats = []; }
  else if (id.startsWith("sg:")) { st.statWanted = "sg"; st.cats = id === "sg:" ? [] : id === "sg:T2G" ? [...T2G] : [id.slice(3)]; }
  else { st.statWanted = id; st.cats = []; }
  st.rkAll = false; st.openFilter = null;
  st.lie = []; st.dist = []; /* (update 1399) a distance or lie belongs to the stat it was picked on */
  S.draw();
}
/* (update 1399) the stats with a Distance pill (SG: Off the tee, SG: Approach, the approach stats) and those with a Lie pill too */
const APP_STATS = new Set(["sg:APP", "prox", "hitGreen", "pinHigh", "onLine"]);
const TEE_STATS = new Set(["sg:OTT", ...GROUPS.find(([g]) => g === "driving")[2].map(([i]) => i)]); /* (update 1407) every Driving stat: the tee shot's distance */ /* (update 1400) GIR % goes with off the tee: the tee shot's distance (Driver / Non-Driver Wood / Non-Driver Iron), no lie */
const DIST_STATS = new Set([...TEE_STATS, ...APP_STATS]);
/** The Distance and Lie pills for the stat on screen: what its shots in this selection have, one pick each (or all). */
const teeOrd = (d) => { const t = String(d).toLowerCase().replace(/[\s-]+/g, ""); return t === "driver" ? 0 : /^nondriverwood/.test(t) ? 1 : /^nondriveriron/.test(t) ? 2 : 3; };
function shotPills(S, id, opt) {
  const st = S.st, sel = pmSel, out = [];
  if (!DIST_STATS.has(id)) return out;
  const base = S.facet?.picked || [];
  const sig = JSON.stringify([S.statKey, st.year, st.tour, st.event, st.course, st.roundNo, st.span]);
  let dOpts;
  if (id.startsWith("sg:")) { const c = id.slice(3); dOpts = S.optsOnce(`rkdist|${sig}|${c}`, () => filterOptions(base, c)).dist.map((d) => [`${c}|${d}`, d]); }
  else { /* (update 1407) the other stats: their distances whatever category their rows carry ("|Driver" narrows every row); for the
            Driving stats only the tee shots' (Driver / Non-Driver Wood / Non-Driver Iron) when there are any */
    dOpts = S.optsOnce(`rkdist|${sig}|*`, () => filterOptions(base, null)).dist.map((d) => [`|${d}`, d]);
    if (TEE_STATS.has(id) && dOpts.some(([, d]) => teeOrd(d) < 3)) dOpts = dOpts.filter(([, d]) => teeOrd(d) < 3); }
  dOpts = dOpts.map((o, i) => [o, i]).sort((x, y) => teeOrd(x[0][1]) - teeOrd(y[0][1]) || x[1] - y[1]).map(([o]) => o); /* (update 1400) Driver, Non-Driver Wood, Non-Driver Iron */
  if (dOpts.length) {
    const on = st.dist.filter((d) => dOpts.some(([v]) => v === d)), cur = on.join("+");
    const list = [["", "All distances"], ...dOpts, ...(on.length > 1 ? [[cur, on.map((d) => d.split("|").slice(1).join("|")).join(" + ")]] : [])];
    out.push(sel("Distance", st.dist.length ? "on" : "", list, cur, (v) => { st.dist = v ? v.split("+") : []; st.rkAll = false; S.draw(); }));
  }
  const lies = APP_STATS.has(id) ? (opt?.lie || []) : [];
  if (lies.length) {
    const cur = st.lie.join("+");
    const list = [["", "All lies"], ...lies.map((l) => [l, l]), ...(st.lie.length > 1 ? [[cur, st.lie.join(" + ")]] : [])];
    out.push(sel("Lie", st.lie.length ? "on" : "", list, cur, (v) => { st.lie = v ? v.split("+") : []; st.rkAll = false; S.draw(); }));
  }
  return out;
}
/** The words for a stat's units, after its values (the values themselves carry %, yds, ft, mph). */
function unitWords(S) {
  if (S.isSG()) return "strokes per round";
  const k = S.statKey;
  if (["scoring", "par3", "par4", "par5"].includes(k)) return "strokes";
  if (k === "putts") return "putts per round";
  if (/Rd$/.test(k) || k === "eagles") return "per round";
  return "";
}

export function rankingsPage(S, slicedField, opt = null) {
  const st = S.st, sg = S.isSG(), def = S.def, id = curId(S), elite = ELITE.has(id);
  const dirKnown = def.higher != null || sg;
  const P = S.rankedField(slicedField).filter((p) => p.rounds.length);
  /* (update 1203) the Elite boards' rows: their own rank, value text and line under the name */
  let eRows = []; if (elite) { try { eRows = (id === "form1" ? formBoard(S, slicedField, true) : stretchBoard(S, slicedField, true)) || []; } catch { eRows = []; } }
  const R = elite ? eRows.filter((x) => x.rank).map((x) => ({ p: x.p, v: x.bar, rank: x.rank, txt: x.txt, sub: x.sub }))
    : P.map((p) => ({ p, v: S.metric(p.rounds), ...(S.statKey === FOUL_BALLS ? { sub: (() => { const n = Math.round(foulRate(p.rounds).n); return `${n} foul ball${n === 1 ? "" : "s"}`; })() } : {}) })).filter((x) => x.v != null && Number.isFinite(x.v)).sort(S.byBest).map((x, i) => ({ ...x, rank: i + 1 }));
  const n = R.length, pctOf = (rank) => pctOfRank(rank, n);
  const colOf = (rank) => (dirKnown ? rankColor(rank, n) : "var(--bx-band)"); /* (update 1713) by place */
  const pk = S.picked?.key || null, mine = R.find((x) => x.p.key === pk) || null;
  const uw = unitWords(S), fv = (v) => (sg ? fmtSG(v) : S.fmtV(v));
  /* (update 1393) players on the same shown value share a rank: 4 for each (the list's order stays as it was) */
  { const shown = (x) => (elite ? String(x.txt ?? x.v) : fv(x.v)), n0 = new Map();
    R.forEach((x, i) => { const k = shown(x); x.tie = i && shown(R[i - 1]) === k ? R[i - 1].tie : x.rank; n0.set(x.tie, (n0.get(x.tie) || 0) + 1); });
    R.forEach((x) => { x.rankTxt = String(x.tie); }); } // (update 1394: no "T", just the shared number)
  const vCls = (v) => (sg ? S.signCls(v) : "");
  const nameOf = (p) => S.starred(p.key, p.label);
  const kick = (t, isNew = false) => el("p", { class: "pm-kick rk-kick" }, t); /* (isNew: kept for the call sites; no badge) */
  const note = (t) => el("p", { class: "rk-note" }, t);
  const yrs = (st.year || []).map(String), yrTxt = !yrs.length ? "All seasons" : yrs.length <= 2 ? yrs.join(", ") : `${yrs.length} seasons`;

  /* ---------- the header: groups, the group's stats, Pick a stat, Min. rounds, the histogram ---------- */
  const extra = S.statList.filter((k) => k !== "sg" && !KNOWN.has(k) && !teeMissSide(k) && !isFoulX(k) && !isOtherMiss(k)); /* stats this page has no group for (OWGR, the file's own) */
  const groups = [...GROUPS.map(([g, l, xs]) => [g, l, [...xs.filter(([i]) => has(S, i))]] /* (update 1406: no OTT Miss Left / Right) */), ["more", "More", extra.map((k) => [k, statDef(k).label])]].filter(([, , xs]) => xs.length);
  const grpOf = (x) => groups.find(([, , xs]) => xs.some(([i]) => i === x))?.[0] || (x.startsWith("sg:") ? "sg" : "more");
  const gOn = grpOf(id) === "more" && !extra.includes(id) ? "sg" : grpOf(id);
  const grpRow = el("div", { class: "rk-grp", role: "tablist", "aria-label": "Group of stats" }, groups.map(([g, l, xs]) => {
    const b = el("button", { type: "button", role: "tab", class: `rk-grp-b${g === gOn ? " on" : ""}`, "aria-selected": g === gOn ? "true" : "false" }, l);
    b.addEventListener("click", () => { if (g !== gOn) pick(S, xs[0][0]); });
    return b;
  }));
  const tabs = groups.find(([g]) => g === gOn)?.[2] || [];
  const tabRow = el("div", { class: "rk-tabs", role: "tablist", "aria-label": "Stat" }, tabs.map(([i, l]) => {
    const b = el("button", { type: "button", role: "tab", class: `rk-tab${i === id ? " on" : ""}`, "aria-selected": i === id ? "true" : "false" }, l);
    b.addEventListener("click", () => { if (i !== id) pick(S, i); });
    return b;
  }));
  const statNm = (() => { for (const [g, , xs] of groups) { const f = xs.find(([i]) => i === id); if (f) return g === "sg" ? `SG: ${f[1]}` : f[1]; } return titleOf(S, id).replace(/ per round$/, ""); })();
  /* (update 1203) the pills as on a player's stats: season, the stat (opens Pick a stat), Filters */
  const statNm2 = id === "form1" ? "Elite Round Share" : id === "stretch" ? "Elite Stretches" : statNm;
  const allBtn = el("button", { type: "button", class: "pm-pill pm-sel rk-statpill", "aria-haspopup": "dialog", "aria-label": `Stat: ${statNm2}. Pick a stat` }, [el("span", { class: "pm-sel-t" }, statNm2), el("span", { class: "pm-caret", "aria-hidden": "true" }, "\u25be")]);
  allBtn.addEventListener("click", () => statSheet(S, groups, id)); void grpRow; void tabRow; void pmSel;
  const ld = elite ? [] : shotPills(S, id, opt); /* (update 1399) Distance / Lie, after the stat */
  const pills = pmPageHead(S, opt, ld.length ? [allBtn, ...ld] : allBtn); pills.classList.add("rk-pills");
  const ldTxt = [...st.dist.map((d) => d.split("|").slice(1).join("|")), ...st.lie].join(" · ");
  S.rkMinPlayers = slicedField.filter((p) => p.rounds.length); /* (update 1276) Min. rounds is in the Filters sheet now */
  const head = el("section", { class: "pm-block rk-head rk-full" }, [
    el("div", { class: "rk-top" }, [el("div", {}, [kick(`Rankings · ${yrTxt}`), el("h2", { class: "rk-title" }, titleOf(S, id))])]),
    elite ? el("p", { class: "rk-line" }, id === "form1" ? "How much of each player’s golf was at a #1 level: the most of their rounds (their best ones, in any order) whose average would still rank #1 in this selection, as a share of all their rounds. 100%: their whole selection already ranks #1."
      : "Each player’s longest run of rounds in a row that, as their average, would rank #1 in this selection. “all”: their whole selection already ranks #1.")
      : n >= 3 ? histogram() : el("p", { class: "rk-note" }, "Not enough players ranked in this selection."),
  ]);
  function histogram() {
    /* better-is-right: each value as a score that grows as it gets better */
    const up = def.higher === false ? -1 : 1, sc = (v) => v * up;
    const lo = Math.min(...R.map((x) => sc(x.v))), hi = Math.max(...R.map((x) => sc(x.v))), span = hi - lo || 1;
    const wide = typeof innerWidth === "number" && innerWidth >= 900, B = Math.max(12, Math.min(36, Math.round((n / 5) * 1.5))), W = wide ? 820 : 360, H = wide ? 230 : 168, base = H - 16; /* (update 1276) bigger, and half as many bars again; drawn wider on a computer so its labels stay their size */
    const bins = Array.from({ length: B }, () => ({ c: 0, rs: 0 }));
    const binOf = (v) => Math.min(B - 1, Math.max(0, Math.floor(((sc(v) - lo) / span) * B)));
    for (const x of R) { const b = bins[binOf(x.v)]; b.c++; b.rs += x.rank; } /* (update 1713) each bar: its players' average place */
    const mx = Math.max(...bins.map((b) => b.c)), bw = W / B, meB = mine ? binOf(mine.v) : -1;
    const ns = "http://www.w3.org/2000/svg", sv = (t, a) => { const e = document.createElementNS(ns, t); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };
    const svg = sv("svg", { viewBox: `0 0 ${W} ${H}`, class: "rk-hist", role: "img", "aria-label": `How the ${n} players spread out` });
    bins.forEach((b, i) => { if (!b.c) return; const h = Math.max(2, (b.c / mx) * (base - 22));
      const r = sv("rect", { x: (i * bw + 1).toFixed(1), y: (base - h).toFixed(1), width: (bw - 2).toFixed(1), height: h.toFixed(1), rx: 2, fill: dirKnown ? rankColor(b.rs / b.c, n) : "var(--bx-band)", opacity: mine && i !== meB ? 0.55 : 1 });
      const t = sv("title", {}); t.textContent = `${b.c} ${b.c === 1 ? "player" : "players"}`; r.append(t); svg.append(r); });
    svg.append(sv("line", { x1: 0, x2: W, y1: base + 0.5, y2: base + 0.5, stroke: "var(--bx-rule2)", "stroke-width": 1 }));
    if (lo < 0 && hi > 0) { /* (update 1202) where 0 is */ const z = (-lo / span) * W;
      svg.append(sv("line", { x1: z.toFixed(1), x2: z.toFixed(1), y1: base - 1, y2: base + 5, stroke: "var(--pm-mute)", "stroke-width": 1.5 })); /* (update 1203: a tick, not a full line) */
      const zt = sv("text", { x: z.toFixed(1), y: base + 14, "text-anchor": "middle", class: "rk-hist-z" }); zt.textContent = "0"; svg.append(zt); }
    if (mine) {
      const x = Math.max(2, Math.min(W - 2, ((sc(mine.v) - lo) / span) * W));
      svg.append(sv("line", { x1: x, x2: x, y1: 14, y2: base, stroke: "var(--ink)", "stroke-width": 1.5, "stroke-dasharray": "3 3" }));
      const anchor = x > W * 0.7 ? "end" : x < W * 0.3 ? "start" : "middle";
      const tx = sv("text", { x: anchor === "end" ? x - 4 : anchor === "start" ? x + 4 : x, y: 10, "text-anchor": anchor, class: "rk-hist-me" }); tx.textContent = `${mine.p.label} #${mine.rankTxt}`; svg.append(tx);
    }
    const worst = R[n - 1].v, best = R[0].v;
    const ax = el("div", { class: "rk-ax" }, [el("span", { class: "num" }, fv(worst)), el("span", {}, `players by ${titleOf(S, id).replace(/ per round$/, "")}${uw ? ` · ${uw}` : ""}`), el("span", { class: "num" }, fv(best))]);
    const hiQ = R[Math.floor((n - 1) * 0.2)].v, loQ = R[Math.ceil((n - 1) * 0.8)].v;
    const lineTxt = [`Most of the tour (the middle 60% of ${n} players) sits between `, el("b", { class: "num" }, fv(loQ)), " and ", el("b", { class: "num" }, fv(hiQ)), uw ? ` ${uw}.` : "."];
    if (mine) { const p0 = Math.round(pctOf(mine.tie ?? mine.rank)); const poss = /s$/i.test(mine.p.label) ? "’" : "’s"; /* (update 1214) "Name's +0.18 is better than 48% of eligible players." */ lineTxt.push(" ", el("b", {}, mine.p.label), `${poss} `, el("b", { class: "num" }, fv(mine.v)), dirKnown ? ` is better than ${p0}% of eligible players.` : ` is higher than ${p0}% of eligible players.`); }
    return el("div", { class: "rk-histbox" }, [svg, ax, el("p", { class: "rk-line" }, lineTxt)]);
  }

  /* ---------- the rankings: the top 5, the player picked and their neighbours ---------- */
  const rowEl = (x, sub = null) => el("div", { class: `rk-row${x.p.key === pk ? " me" : ""}` }, [
    el("span", { class: "rk-rk num", style: `color:${colOf(x.tie)}` }, x.rankTxt),
    el("span", { class: "rk-nm" }, [nameOf(x.p), (sub || x.sub) ? el("small", {}, sub || x.sub) : null]),
    el("span", { class: `rk-v num ${elite ? "" : vCls(x.v)}` }, elite ? x.txt : fv(x.v)),
  ]);
  /* (update 1276) the top 5, then the player picked with the one just above and below (no bottom 2) */
  const want = new Set();
  for (let i = 0; i < Math.min(n, 5); i++) want.add(i);
  if (mine) for (let i = mine.rank - 2; i <= mine.rank; i++) if (i >= 0 && i < n) want.add(i);
  if (st.rkAll) for (let i = 0; i < n; i++) want.add(i); /* (update 1202) Show all: the same list, filled in */
  const idxs = [...want].sort((a, b) => a - b), rows = [];
  idxs.forEach((i, j) => { if (j && i !== idxs[j - 1] + 1) rows.push(el("div", { class: "rk-sep", "aria-hidden": "true" }, "• • •")); rows.push(rowEl(R[i])); });
  /* (update 1203) Show all: the same-sized table, every player in it, scrolling inside */
  const box = el("div", { class: `rk-rows${st.rkAll ? " rk-scroll" : ""}`, tabindex: st.rkAll ? "0" : null, "aria-label": st.rkAll ? `All ${n} players (scroll for more)` : null }, rows);
  if (st.rkAll && st.rkH) box.style.maxHeight = `${st.rkH}px`;
  const showAll = el("button", { type: "button", class: "rk-more", "aria-expanded": st.rkAll ? "true" : "false" }, st.rkAll ? "Show fewer" : `Show all ${n} players`);
  showAll.addEventListener("click", () => { if (!st.rkAll) st.rkH = Math.max(240, box.offsetHeight); st.rkAll = !st.rkAll; st.rkJump = st.rkAll; S.draw(); });
  /* (update 1401) Show all: the list opens scrolled to the player picked (in the middle of the box) */
  if (st.rkAll && st.rkJump) { st.rkJump = false; if (mine) requestAnimationFrame(() => requestAnimationFrame(() => { const r = box.querySelector(".rk-row.me"); if (!r || !box.isConnected) return;
    const br = box.getBoundingClientRect(), rr = r.getBoundingClientRect(); box.scrollTop = Math.max(0, box.scrollTop + (rr.top - br.top) - (box.clientHeight - rr.height) / 2); })); }
  const solo = !!S.opts?.rkSolo;
  const list = el("section", { class: `pm-block rk-list${solo ? " rk-full" : " rk-half"}` }, [kick("The rankings"), note(`${n} players${elite ? "" : ` with ${S.minRoundsFor(slicedField.filter((p) => p.rounds.length))}+ ${S.Unit().toLowerCase()}`}${uw && !elite ? ` \u00b7 ${uw}` : ""}${ldTxt && !elite ? ` \u00b7 ${ldTxt}` : ""}`), box, n > idxs.length || st.rkAll ? showAll : null]);
  const full = null; /* (update 1202: no second table) */

  const blocks = [pills, head, list, solo ? null : favBlock(), full];
  if (!elite) try { blocks.push(...stories()); } catch (err) { console.warn("rankings stories", err); }
  return blocks.filter(Boolean);

  /* (update 1276) Your Favorites: beside The rankings (none in a player's own view) */
  function favBlock() {
    const lr = (rk, p, sub, v, cls = "", vStyle = null) => el("div", { class: "rk-lr" }, [el("span", { class: "rk-lr-k num" }, rk == null ? "" : String(rk)), el("span", { class: "rk-nm" }, [nameOf(p), sub ? el("small", {}, sub) : null]), el("span", { class: `rk-v num ${cls}`, style: vStyle }, v)]);
      let fav = new Set(); try { fav = new Set(favoriteKeys()); } catch { /* */ }
      const mineF = R.filter((x) => fav.has(x.p.key)).slice(0, 12);
      return el("section", { class: "pm-block rk-yours rk-half" }, [kick("Your Favorites", true), note("Your favorite players in this ranking"),
        ...(mineF.length ? mineF.map((x) => lr(null, x.p, `${fv(x.v)}${dirKnown ? ` · better than ${Math.round(pctOf(x.tie ?? x.rank))}%` : ""}`, `#${x.rankTxt ?? x.rank}`, "", `color:${colOf(x.tie ?? x.rank)}`))
          : [el("p", { class: "rk-note" }, fav.size ? "None of your Watchlist players are ranked in this selection." : "Star players (★) to add them to your Watchlist; they’ll show here.")])]);
  }
  /* ---------- the stories ---------- */
  function stories() {
    const lr = (rk, p, sub, v, cls = "", vStyle = null) => el("div", { class: "rk-lr" }, [el("span", { class: "rk-lr-k num" }, rk == null ? "" : String(rk)), el("span", { class: "rk-nm" }, [nameOf(p), sub ? el("small", {}, sub) : null]), el("span", { class: `rk-v num ${cls}`, style: vStyle }, v)]);
    const out = [];
    const good = (ch) => (def.higher == null && !sg ? null : (def.higher === false ? ch < 0 : ch > 0));
    const tone = (ch) => { const g = good(ch); return g == null ? "" : g ? "pos" : "neg"; };
    const sub2 = (t, cls) => el("p", { class: `rk-sub2 ${cls || ""}` }, t);
    const series = (p) => [...p.rounds].filter((rd) => !sg || !rd.eventLevel || S.eventMode).sort((a, b) => String(a.date).localeCompare(String(b.date)));

    /* (update 1212: no Category leaders) */
    // Hot & cold: the last 12 rounds against the 12 before (the DP World Tour: 3 events against 3)
    {
      const hn = formN(S.eventMode), unitW = S.eventMode ? "events" : "rounds";
      const form = P.map((p) => { const rs = series(p).filter((rd) => S.metric([rd]) != null), fu = formUnits(S, rs); if (fu.length < 2 * hn) return null;
        const last = S.metric(fu.slice(-hn).flat()), before = S.metric(fu.slice(-2 * hn, -hn).flat()); return last == null || before == null ? null : { p, last, before, ch: last - before }; }).filter(Boolean);
      if (form.length >= 4) {
        const up = (x) => (def.higher === false && !sg ? -x.ch : x.ch);
        const hot = form.filter((x) => up(x) > 0).sort((a, b) => up(b) - up(a)).slice(0, 5), cold = form.filter((x) => up(x) < 0).sort((a, b) => up(a) - up(b)).slice(0, 5);
        const chTxt = (ch) => (sg ? fmtSG(ch) : `${ch >= 0 ? "+" : "−"}${S.fmtV(Math.abs(ch))}`);
        const rowsOf = (xs) => xs.map((x, i) => lr(i + 1, x.p, `${fv(x.last)} last ${hn} · ${fv(x.before)} before`, chTxt(x.ch), tone(x.ch)));
        out.push(el("section", { class: "pm-block rk-hc" }, [kick("Hot & cold"), note(`Last ${hn} ${unitW} against the ${hn} before${uw ? ` · ${uw}` : ""}`),
          hot.length ? sub2(def.higher == null && !sg ? "▲ Going up" : "▲ Heating up", "pos") : null, ...rowsOf(hot),
          cold.length ? sub2(def.higher == null && !sg ? "▼ Going down" : "▼ Cooling off", "neg") : null, ...rowsOf(cold)]));
      }
    }

    // Steadiest & streakiest: the typical swing from round to round (standard deviation)
    {
      const steady = P.map((p) => { const t = S.roundVals(series(p)); return t.length >= 8 ? { p, s: S.sdOf(t), avg: S.metric(series(p)) } : null; }).filter((x) => x && x.s != null);
      if (steady.length >= 4) {
        const most = [...steady].sort((a, b) => a.s - b.s).slice(0, 5), least = [...steady].sort((a, b) => b.s - a.s).slice(0, 5);
        const sw = (s) => `±${sg ? s.toFixed(2) : S.fmtV(s)}`;
        const rowsOf = (xs, cls) => xs.map((x, i) => lr(i + 1, x.p, `${fv(x.avg)}${sg ? " per round" : " average"}`, sw(x.s), cls));
        out.push(el("section", { class: "pm-block rk-steady" }, [kick("Steadiest & streakiest"), note(`Typical swing from ${S.eventMode ? "event to event" : "round to round"} (8+ ${S.eventMode ? "events" : "rounds"})${uw ? ` · ± ${uw}` : ""}`),
          sub2("Steadiest", "pos"), ...rowsOf(most, "pos"), sub2("Streakiest", "neg"), ...rowsOf(least, "neg")]));
      }
    }

    // In the field: tournaments where they led (or were top 10 in) the field in this stat
    {
      const all = S.eventsOf(slicedField.filter((p) => p.rounds.length)), wins = new Map(), tops = new Map();
      for (const e of all) { if (e.best) wins.set(e.best.p, { p: e.best.p, n: (wins.get(e.best.p)?.n || 0) + 1 }); for (const x of e.top10) tops.set(x.p, { p: x.p, n: (tops.get(x.p)?.n || 0) + 1 }); }
      const byN = (m) => [...m.values()].sort((a, b) => b.n - a.n || String(a.p.label).localeCompare(String(b.p.label))); /* (update 1203: everyone; the list scrolls, 5 showing) */
      if (all.length >= 2 && wins.size) {
        const col = (t, xs) => el("div", { class: "rk-col" }, [sub2(t), el("div", { class: "rk-colscroll", tabindex: "0", "aria-label": `${t}: ${xs.length} players (scroll for more)` }, xs.map((x) => lr(null, x.p, null, String(x.n))))]); /* (update 1202: no rank numbers) */
        out.push(el("section", { class: "pm-block rk-field" }, [kick("Times at the Top"), /* (update 1202: was In the field; no note) */
          el("div", { class: "rk-two" }, [col("Best in field", byN(wins)), col("Top 10 in field", byN(tops))])]));
      }
    }

    // Biggest movers: rank now against 30 days ago (from the latest round in this selection)
    {
      const day = (d) => String(d || "").slice(0, 10), last = P.reduce((m, p) => { for (const rd of p.rounds) if (day(rd.date) > m) m = day(rd.date); return m; }, "");
      if (last) {
        const cut = new Date(`${last}T00:00:00Z`); cut.setUTCDate(cut.getUTCDate() - 30); const cutS = cut.toISOString().slice(0, 10);
        const then = P.map((p) => { const rs = p.rounds.filter((rd) => day(rd.date) <= cutS); return rs.length ? { p, v: S.metric(rs), moved: rs.length < p.rounds.length } : null; }).filter((x) => x && x.v != null && Number.isFinite(x.v)).sort(S.byBest);
        const thenRank = new Map(then.map((x, i) => [x.p.key, { r: i + 1, moved: x.moved }]));
        const mv = R.map((x) => { const t = thenRank.get(x.p.key); return t && t.moved ? { ...x, was: t.r, d: t.r - x.rank } : null; }).filter((x) => x && x.d);
        if (then.length >= 5 && mv.length >= 2) {
          const ups = [...mv].filter((x) => x.d > 0).sort((a, b) => b.d - a.d).slice(0, 5), downs = [...mv].filter((x) => x.d < 0).sort((a, b) => a.d - b.d).slice(0, 5);
          const rowsOf = (xs) => xs.map((x) => lr(x.rank, x.p, `was #${x.was}`, `${x.d > 0 ? "▲" : "▼"} ${Math.abs(x.d)}`, x.d > 0 ? "pos" : "neg"));
          out.push(el("section", { class: "pm-block rk-movers" }, [kick("Biggest movers", true), note(`Rank now against 30 days before ${S.dateTxt ? S.dateTxt(last) : last} (the latest round here) · places`),
            ups.length ? sub2("Moving up", "pos") : null, ...rowsOf(ups), downs.length ? sub2("Moving down", "neg") : null, ...rowsOf(downs)]));
        }
      }
    }

    // Best single rounds: strokes gained, or a stat that means something for one round
    if (!S.eventMode && (sg || ["scoring", "birdiesRd", "eagles", "putts"].includes(S.statKey))) {
      const rs = []; for (const x of R) for (const rd of x.p.rounds) { if (rd.eventLevel) continue; const v = S.metric([rd]); if (v != null && Number.isFinite(v)) rs.push({ p: x.p, rd, v }); }
      const top = rs.sort(S.byBest).slice(0, 5);
      if (top.length >= 3) out.push(el("section", { class: "pm-block rk-best" }, [kick("Best single rounds", true), note(`The best rounds in this selection by ${titleOf(S, id).replace(/ per round$/, "")}${uw ? ` · ${uw.replace(/ per round$/, "")}` : ""}`),
        ...top.map((x, i) => lr(i + 1, x.p, [x.rd.event || "", x.rd.roundNo ? ` · Round ${x.rd.roundNo}` : "", x.rd.date && S.dateTxt ? ` · ${S.dateTxt(x.rd.date)}` : ""].join("").replace(/^ · /, ""), fv(x.v), vCls(x.v)))]));
    }

    // Elite rounds: the share of each player's rounds at a #1 level (the full boards behind buttons)
    if (sg && !S.eventMode) {
      let er = []; try { er = formBoard(S, slicedField, true) || []; } catch { er = []; }
      const top = er.filter((x) => x.rank).slice(0, 5);
      if (top.length) {
        out.push(el("section", { class: "pm-block rk-elite" }, [kick("Elite rounds"), note("The % of each player’s rounds whose average would rank #1"),
          ...top.map((x) => lr(x.rank, x.p, x.sub, x.txt, "pos"))])); /* (update 1203: no Show buttons; both are in Pick a stat) */
      }
    }

    return out;
  }
}

/** Every stat, by group, in a sheet. */
function statSheet(S, groups, id) {
  const dlg = el("dialog", { class: "dp-dialog pm-pp rk-sheet", "aria-label": "Pick a stat" }); document.body.appendChild(dlg);
  const close = () => { try { dlg.close(); } catch { /* */ } dlg.remove(); };
  dlg.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });
  const x0 = el("button", { type: "button", class: "pm-pp-x", "aria-label": "Close" }, "×"); x0.addEventListener("click", close);
  const chip = (i, l) => { const b = el("button", { type: "button", class: `rk-sh-c${i === id || i === S.st.statWanted ? " on" : ""}` }, l); b.addEventListener("click", () => { close(); pick(S, i); window.scrollTo(0, 0); }); return b; };
  const all = [...groups.map(([, l, xs]) => [l, xs]), ...(S.statList.includes("sg") ? [["Elite", [["form1", "Elite Round Share"], ["stretch", "Elite Stretches"]]]] : [])];
  const h = el("h3", { tabindex: "-1" }, "Pick a stat");
  dlg.append(el("div", { class: "rk-sh-head" }, [h, x0]), ...all.flatMap(([l, xs]) => [el("p", { class: "pm-kick rk-sh-g" }, l), el("div", { class: "rk-sh-grid" }, xs.map(([i, t]) => chip(i, t)))]));
  dlg.showModal(); h.focus();
}
