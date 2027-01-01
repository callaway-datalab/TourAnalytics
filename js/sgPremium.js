// (update 1160) The new Player Stats blocks: strokes gained by category, Key Stats, Getting better or worse,
// and Gap to a rank. Each function takes S first: the Stats page's state and helpers (see sgDashboard.js).
import { tieRank } from "./rankTie.js"; // (update 1398)
import { applyFilters, el, fmtSG, statBlocksCmp, mount, getState, drillFor, practiceOpen, goalStatsFor, isMine, PLAN_ADDED, planEditor, gearInfo } from "./sgShared.js";
import { officialBest, EDIT, canEditProducts, prodTable, productEditPanel } from "./sgDetail.js"; // (update 1167; 1181: the product table and Edit)
import { statDef, fmtStat } from "./sg.js";
import { goalText } from "./practice/plan.js"; // (update 1162)
import { formN, pctColor, pctOfRank } from "./defs.js";
import { formUnits } from "./sgHero.js";
import { shotMap } from "./shotMap.js"; // (update 1255)
import { pmSel } from "./pmSel.js";
import { plainName } from "./names.js"; // (update 1677)
import { rawRound } from "./roundCalc.js"; // (update 1474) an entered round's own holes and shots
import { roundsShotBlocks } from "./roundRecap.js"; // (update 1474)

const NAME = { OTT: "Off the tee", APP: "Approach", ARG: "Around the green", PUTT: "Putting" };
const LOW = { OTT: "off the tee", APP: "approach", ARG: "around the green", PUTT: "putting" };
const sgTxt = (v) => (v == null || !Number.isFinite(v) ? "—" : fmtSG(v));
/* (update 1167) one solid colour a bar: red near 0, yellow at the middle, green at the right end */
/* (update 1173) red below 40 (deeper the lower), green above 60 (deeper the higher), a short amber step between: no yellow tint */
/* (update 1179) a smooth scale again, with more steps between: deep red, red, orange, amber, lime, green, deep green (vivid, no yellow wash) */
const PB_D = [[0, [176, 0, 26]], [20, [255, 59, 48]], [35, [255, 122, 26]], [50, [255, 179, 0]], [65, [155, 226, 45]], [80, [52, 227, 106]], [100, [0, 168, 58]]];
const PB_L = [[0, [150, 0, 22]], [20, [225, 38, 30]], [35, [235, 100, 10]], [50, [225, 150, 0]], [65, [120, 190, 20]], [80, [30, 185, 80]], [100, [0, 128, 46]]];
const pbCol = (pb) => { const G = document.documentElement.dataset.theme === "light" ? PB_L : PB_D, v = Math.max(0, Math.min(100, pb));
  for (let i = 1; i < G.length; i++) if (v <= G[i][0]) { const [a, ca] = G[i - 1], [b, cb] = G[i], t = (v - a) / (b - a || 1); return `rgb(${ca.map((c, j) => Math.round(c + (cb[j] - c) * t)).join(",")})`; }
  return `rgb(${G.at(-1)[1].join(",")})`; };
const pctBetter = (rank, of) => (rank && of > 1 ? Math.round(((of - rank) / (of - 1)) * 100) : null);
const shortD = (d) => { const t = Date.parse(String(d || "").slice(0, 10)); return Number.isFinite(t) ? new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" }) : ""; };
const list = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);

// every category's rounds (the part-of-the-game filter off), for the player and the field
function cats(S, f) {
  /* (update 1225) a part of the game picked in Filters: every block works on just that part (its rounds, its ranks) */
  if (narrowCats(S)) return { mine: S.nz(applyFilters(S.me.rounds, f)), field: S.sliceOnce("selcats", S.lastRankF) };
  const mine = S.nz(applyFilters(S.me.rounds, { ...f, cats: [] }));
  const field = S.sliceOnce("allcats", { ...S.lastRankF, cats: [] });
  return { mine, field };
}
/* (update 1225) the parts of the game picked in Filters (all of them when none are), and the name of their total */
const narrowCats = (S) => !!(S.st.cats?.length && S.st.cats.length < S.catsAvail.length);
const pickedCats = (S) => S.catsAvail.map(([k]) => k).filter((k) => !narrowCats(S) || S.st.cats.includes(k));
/* the distances picked for a part of the game ("" when none), and its name with them: "Putting >25 ft" */
const distsOf = (S, k) => (S.st.dist || []).filter((d) => String(d).startsWith(`${k}|`)).map((d) => String(d).slice(k.length + 1));
const catLabel = (S, k) => { const ds = distsOf(S, k); return `${NAME[k] || k}${ds.length ? ` ${ds.join(", ")}` : ""}`; };
const totName = (S) => (narrowCats(S) ? `SG: ${S.st.cats.map((k) => catLabel(S, k)).join(" + ")}` : "SG: Total");
const head = (kick, title, extra = null) => el("div", { class: "pm-head" }, [el("div", {}, [el("p", { class: "pm-kick" }, kick), title ? el("h3", { class: "pm-title" }, title) : null]), extra]);

// ---- Strokes gained by category: bars left (loss) or right (gain) of zero, tap to open that category ----
export function catBlock(S, f) {
  if (!S.me || S.catsAvail.length < 2) return null;
  const { mine, field } = cats(S, f);
  if (!mine.length) return null;
  const rows = pickedCats(S).map((k) => {
    const v = S.perRoundOf(mine, k), r = S.rankAmong(field, S.me.key, k);
    return { k, v, rank: r.rank, of: r.of };
  }).filter((x) => x.v != null && Number.isFinite(x.v));
  if (rows.length < 2) return null;
  const total = S.perRoundOf(mine), tr = S.rankAmong(field, S.me.key);
  const max = Math.max(0.5, ...rows.map((x) => Math.abs(x.v)));
  const bar = (v) => { const w = Math.min(50, (Math.abs(v) / max) * 50);
    return el("div", { class: "pm-zbar", "aria-hidden": "true" }, [el("span", { class: "pm-zero" }), el("span", { class: `pm-fill ${v >= 0 ? "gain" : "loss"}`, style: v >= 0 ? `left:50%;width:${w}%` : `left:${50 - w}%;width:${w}%` })]); };
  const items = rows.map((x) => {
    const on = S.st.cats.length === 1 && S.st.cats[0] === x.k, pb = pctBetter(x.rank, x.of);
    /* (update 1194) not a button any more; the rank line in the rank slider's colour for that percentile */
    /* (update 1681) a card opens that part's page */
    const b = el("button", { type: "button", class: `pm-cat pm-cat-go${on ? " on" : ""}`, "aria-label": `${NAME[x.k]}: ${sgTxt(x.v)} strokes per round${x.rank ? `, ranked ${S.ordinal(x.rank)} of ${x.of}` : ""}. Open its page.` }, [
      el("div", { class: "pm-cat-top" }, [el("span", { class: "pm-cat-name" }, [NAME[x.k], el("span", { class: "pm-cat-car", "aria-hidden": "true" }, " \u203a")]), el("span", { class: `pm-cat-v num ${x.v >= 0 ? "gain" : "loss"}` }, sgTxt(x.v))]),
      bar(x.v),
      el("div", { class: "pm-cat-sub", style: S.showRanks && x.rank && x.of > 1 ? `color:${pctColor(pctOfRank(x.rank, x.of))}` : null }, [S.showRanks && x.rank ? `${S.ordinal(x.rank)} of ${x.of}` : "", pb != null && S.showRanks ? ` · better than ${pb}%` : ""]),
    ]);
    b.addEventListener("click", () => goPart(S, x.k, true));
    return b;
  });
  const gains = rows.filter((x) => x.v >= 0.005).sort((a, b) => b.v - a.v), losses = rows.filter((x) => x.v <= -0.005).sort((a, b) => a.v - b.v);
  const who = S.me.label ? S.me.label.split(/\s+/).at(-1) : "This player";
  const line = !losses.length && gains.length
    ? `Gains in every part of the game. ${NAME[gains[0].k]} is the biggest (${sgTxt(gains[0].v)} per round).`
    : !gains.length ? `${who} loses strokes in every part of the game; ${LOW[losses[0].k]} costs the most (${sgTxt(losses[0].v)} per round).`
      : `Gains ${list(gains.map((x) => `${LOW[x.k]} (${sgTxt(x.v)})`))}, then gives back ${list(losses.map((x) => `${LOW[x.k]} (${sgTxt(x.v)})`))}.`;
  return el("section", { class: "pm-block pm-cats" }, [
    head("STROKES GAINED BY CATEGORY", "Where the strokes come from", el("span", { class: "pm-unit" }, "strokes per round")),
    el("div", { class: "pm-key" }, [el("span", { class: "pm-sw gain" }), "Gain", el("span", { class: "pm-sw loss" }), "Loss"]),
    el("div", { class: "pm-cat-list" }, items),
    /* (update 1265) no "= SG: Total" line */
  ]);
}

const KEY_NAME = { scoring: "Scoring Avg", birdiesRd: "Birdies / Round", bogeysRd: "Bogeys / Round", drive: "Driving Distance", fwy: "Hit Fairway %", gir: "GIR % (Par 4/5)", ud: "Up & Down %", putts: "Putts / Round" }; // (update 1354: named as the other stats are)
const memo = new WeakMap();
export function keyStats(S, f) {
  /* (update 1163) every traditional stat in the data (scoring, then each part of the game), each with its percentile and
     rank among the ranked players; a stat with distances opens to show each one */
  if (!S.me) return null;
  const { mine, field } = cats(S, f);
  const ranked = S.rankedField(field).filter((p) => p.key !== S.me.key);
  let m = ksMemo.get(mine); if (!m || m.field !== field) { m = { field, blocks: statBlocksCmp([mine, ...ranked.map((p) => p.rounds)]) }; ksMemo.set(mine, m); }
  const order = ["ROUND", "OTT", "APP", "ARG", "PUTT"], SEC = { ROUND: "Scoring", ...NAME };
  const nc = narrowCats(S), pk = pickedCats(S); /* (update 1225) a part of the game picked: only its stats, no scoring */
  const blocks = [...m.blocks].filter((b) => order.includes(b.cat) && (!nc || pk.includes(b.cat))).sort((a, b) => order.indexOf(a.cat) - order.indexOf(b.cat));
  const st = S.st; if (!st.ksOpen || typeof st.ksOpen !== "object") st.ksOpen = {};
  const isOpen = (id) => st.ksOpen[id] ?? nc; /* (update 1681) a part's page: every stat's distances open to start */
  const rowOf = (b, x) => { const v = x.values[0]; if (v == null || !Number.isFinite(v)) return null;
    const others = x.values.slice(1).filter((y) => y != null && Number.isFinite(y)); let rank = null, of = others.length + 1;
    if (x.def.higher != null && others.length >= 10) rank = tieRank(others, v, { higher: x.def.higher !== false, shown: (y) => fmtStat(x.def, y) }); // (update 1398: ties as shown)
    const pb = pctBetter(rank, of), name = x.dist ? x.dist : b.cat === "ROUND" ? KEY_NAME[x.key] || x.def.label : x.def.label;
    return el("div", { class: `pm-ks${x.dist ? " sub" : ""}` }, [el("span", { class: "pm-ks-name" }, name), el("span", { class: "pm-ks-v num" }, fmtStat(x.def, v)),
      /* (update 1175) the bar the full width; the rank right above the end of its filled part */
      el("div", { class: "pm-ks-bar" }, pb != null && S.showRanks ? [el("span", { class: "pm-ks-r num muted", style: `left:${Math.max(2, pb)}%;transform:translateX(-${Math.max(2, pb)}%)` }, rank ? S.ordinal(rank) : ""),
        el("div", { class: "pm-pbar", role: "img", "aria-label": `${rank ? `${S.ordinal(rank)} of ${of}, ` : ""}better than ${pb}% of players` }, el("span", { style: `width:${Math.max(2, pb)}%;background:${pbCol(pb)}` }))]
        : [el("span", { class: "pm-ks-r num muted pm-ks-r0" }, rank && S.showRanks ? S.ordinal(rank) : "")])]); };
  const secs = blocks.map((b) => { const out = [];
    /* (update 1225) distances picked for this part of the game: only their rows, each on its own (not the overall or the others) */
    const want = nc ? new Set(distsOf(S, b.cat)) : null;
    if (want?.size) { const hit = b.rows.filter((x) => x.dist && want.has(String(x.dist))).map((x) => { const r = rowOf(b, x); const nm = r?.querySelector(".pm-ks-name"); if (nm) nm.textContent = x.def?.label || x.key; return r; }).filter(Boolean);
      if (hit.length) { hit.forEach((r) => r.classList.remove("sub")); return el("div", { class: "pm-ks-sec", dataset: { sec: b.cat } }, [el("p", { class: "pm-ks-h" }, catLabel(S, b.cat)), ...hit]); } }
    for (let i = 0; i < b.rows.length; i++) { const x = b.rows[i]; if (x.dist) continue;
      const subs = []; for (let k = i + 1; k < b.rows.length && b.rows[k].dist && b.rows[k].key === x.key; k++) subs.push(b.rows[k]);
      const r = rowOf(b, x); if (!r) continue; out.push(r);
      const sr = subs.map((y) => rowOf(b, y)).filter(Boolean);
      if (sr.length) { const id = `${b.cat}|${x.key}`, box = el("div", { class: "pm-ks-subs", hidden: !isOpen(id) }, sr);
        const t = el("button", { type: "button", class: "pm-ks-more", "aria-expanded": String(!!isOpen(id)) }, `${isOpen(id) ? "Hide" : "By distance"} (${sr.length})`);
        t.addEventListener("click", () => { st.ksOpen[id] = !isOpen(id); box.hidden = !st.ksOpen[id]; t.setAttribute("aria-expanded", String(!!st.ksOpen[id])); t.textContent = `${st.ksOpen[id] ? "Hide" : "By distance"} (${sr.length})`; });
        out.push(t, box); } }
    return out.length ? el("div", { class: "pm-ks-sec", dataset: { sec: b.cat } }, [el("p", { class: "pm-ks-h" }, SEC[b.cat]), ...out]) : null; }).filter(Boolean);
  /* (update 1263) Scoring Stats: scoring only, no "Scoring" subheader and no "Show additional stats" (a part of the game
     picked still shows its own stats) */
  const shown = nc ? secs : secs.filter((x) => x.dataset.sec === "ROUND");
  if (!nc || pk.length === 1) shown.forEach((x) => x.querySelector(":scope > .pm-ks-h")?.remove()); /* (update 1681) a part's page: its name is in the heading already */
  return el("section", { class: `pm-block pm-keys${nc ? " pm-keys-part" : ""}` }, [ /* (update 1681) a part's page: the whole width */
    head(nc ? (pk.length === 1 ? `EVERY ${(NAME[pk[0]] || pk[0]).toUpperCase()} STAT` : "KEY STATS") : "SCORING STATS", null, S.showRanks ? el("span", { class: "pm-unit" }, "rank") : null),
    shown.length ? el("div", { class: "pm-key-list" }, shown) : el("p", { class: "pm-line muted" }, nc ? "No traditional stats for this part of the game in this data." : "No scoring stats in this data."),
  ]);
}
const ksMemo = new WeakMap();

// ---- Getting better or worse: the last 12 rounds against the 12 before (or 48 vs 48) ----
export function trendsBlock(S, f) {
  if (!S.me) return null;
  const { mine } = cats(S, f);
  const ordered = [...mine].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const fu = formUnits(S, ordered), ev = S.eventMode, nS = formN(ev), nL = ev ? 12 : 48, unit = ev ? "events" : "rounds";
  if (fu.length < 2 * Math.min(nS, 4)) return null;
  /* (update 1164) 48 vs 48 reaches back across seasons: every year's rounds, the other filters (tour, rounds, courses...) kept */
  const fuAll = formUnits(S, S.nz(applyFilters(S.me.rounds, { ...f, cats: [], year: [], span: 0, months: 0 })).sort((a, b) => String(a.date).localeCompare(String(b.date))));
  const longOK = fuAll.length >= 2 * nL, useLong = !!S.st.trendLong && longOK, fuW = useLong ? fuAll : fu;
  const n = Math.min(useLong ? nL : nS, Math.floor(fuW.length / 2));
  const lastU = fuW.slice(-n), prevU = fuW.slice(-2 * n, -n), last = lastU.flat(), prev = prevU.flat();
  const ks = pickedCats(S);
  const rows = ks.map((k) => ({ k, a: S.perRoundOf(prev, k), b: S.perRoundOf(last, k) })).filter((x) => x.a != null && x.b != null).map((x) => ({ ...x, d: x.b - x.a }));
  const ta = S.perRoundOf(prev), tb = S.perRoundOf(last), td = tb - ta, flat = 0.05;
  const word = Math.abs(td) < flat ? "Holding steady" : td > 0 ? "Getting better" : "Getting worse", tone = Math.abs(td) < flat ? "flat" : td > 0 ? "gain" : "loss";
  const seg = el("div", { class: "seg seg-sm pm-seg", role: "group", "aria-label": "Which rounds" }, [[false, "Short-term", `Last ${Math.min(nS, n)} vs ${Math.min(nS, n)} before`], [true, "Long-term", `Last ${nL} vs ${nL} before`]].map(([lg, l, tip]) => { /* (update 1173) short-term / long-term; the rounds in the tooltip and the dates below */
    const cur = useLong === lg, dis = lg && !longOK;
    const b = el("button", { type: "button", class: `seg-btn${cur ? " on" : ""}`, "aria-pressed": String(cur), disabled: dis, title: dis ? `Needs ${2 * nL} ${unit}` : `${tip} ${unit}` }, l);
    b.addEventListener("click", () => { if (!cur && !dis) { S.st.trendLong = lg; S.draw(); } });
    return b;
  }));
  const ups = rows.filter((x) => x.d >= flat).sort((a, b) => b.d - a.d), downs = rows.filter((x) => x.d <= -flat).sort((a, b) => a.d - b.d);
  const tk = [];
  if (ups.length) tk.push(`${NAME[ups[0].k]} is the biggest gain: ${sgTxt(ups[0].d)} per round${ups.length > 1 ? `, then ${LOW[ups[1].k]} (${sgTxt(ups[1].d)})` : ""}.`);
  if (downs.length) tk.push(`${NAME[downs[0].k]} has slipped: ${sgTxt(downs[0].d)} per round.`);
  else if (ups.length) tk.push("Nothing has slipped by more than 0.05.");
  if (!tk.length) tk.push("Every category within 0.05 strokes per round of before.");
  const vals = rows.flatMap((x) => [x.a, x.b]), lo = Math.min(0, ...vals), hi = Math.max(0.25, ...vals), span = hi - lo || 1;
  const pos = (v) => `${(((v - lo) / span) * 100).toFixed(1)}%`;
  const yr = (d) => String(d || "").slice(0, 4), rng = (u) => { const a = u[0]?.[0]?.date, b = u.at(-1)?.at(-1)?.date; return useLong || yr(a) !== yr(b) ? `${shortD(a)}, ${yr(a)} – ${shortD(b)}, ${yr(b)}` : `${shortD(a)} – ${shortD(b)}`; };
  return el("section", { class: "pm-block pm-trend" }, [
    head("GETTING BETTER OR WORSE", null, seg),
    el("div", { class: `pm-verdict ${tone}` }, [el("span", { class: "pm-ico", "aria-hidden": "true" }, tone === "gain" ? "▲" : tone === "loss" ? "▼" : "●"), el("div", {}, [
      el("b", {}, word), el("div", { class: "num" }, `${totName(S)} ${sgTxt(ta)} → ${sgTxt(tb)} (${sgTxt(td)})`)])]),
    /* (update 1173) no bullet lines: the rows below say the same */
    el("div", { class: "pm-key pm-dates" }, [/* (update 1175) the latest first */ el("span", { class: "pm-kv" }, [el("span", { class: "pm-dot" }), ` Last ${n}: ${rng(lastU)}`]), el("span", { class: "pm-kv" }, [el("span", { class: "pm-dot hollow" }), ` ${n} ${unit} before: ${rng(prevU)}`])]),
    el("div", { class: "pm-dbl-list" }, rows.map((x) => {
      const t = Math.abs(x.d) < flat ? "flat" : x.d > 0 ? "gain" : "loss", l = Math.min(x.a, x.b), r = Math.max(x.a, x.b);
      return el("div", { class: "pm-dbl" }, [
        el("div", { class: "pm-cat-top" }, [el("span", { class: "pm-cat-name" }, catLabel(S, x.k)), el("span", { class: `num pm-chg ${t}` }, t === "flat" ? "● no change" : `${t === "gain" ? "▲" : "▼"} ${sgTxt(x.d)}`)]),
        el("div", { class: "pm-track", "aria-hidden": "true" }, [lo < 0 ? el("span", { class: "pm-zero", style: `left:${pos(0)}` }) : null, el("span", { class: `pm-span ${t}`, style: `left:${pos(l)};width:calc(${pos(r)} - ${pos(l)})` }), el("span", { class: "pm-dot hollow", style: `left:${pos(x.a)}` }), el("span", { class: `pm-dot ${t}`, style: `left:${pos(x.b)}` }), /* (update 1209) a little arrowhead on the latest dot, pointing the way it moved */ t !== "flat" ? el("span", { class: "pm-arwbox", style: `left:${pos(l)};width:calc(${pos(r)} - ${pos(l)})` }, el("span", { class: `pm-arw ${x.b > x.a ? "r" : "l"} ${t}` })) : null]),
        el("div", { class: "pm-cat-sub num" }, `${sgTxt(x.a)} → ${sgTxt(x.b)}`),
      ]);
    })),
  ]);
}

// ======================== (update 1161) What if, Recent Performance vs Their Best, Drop the worst rounds ========================
const totOf = (rd) => { let t = 0; for (const x of rd.shots) t += x.sg; return t; };
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);


/* (update 1655) the level now and the level to reach, as Practice's From the data cards show them: the skill's own stat (proximity,
   make %, ...) from that distance in each set of rounds, one bullet each, then the aim */
function statOf(rs, c, d, k) { let t = 0, w = 0; for (const rd of rs) for (const o of rd.obs || []) if (o.cat === c && (o.dist || null) === (d || null) && o.k === k && Number.isFinite(o.v)) { t += o.v * (o.w || 1); w += o.w || 1; } return w ? t / w : null; }
/* the skill's stat in each set of rounds: { def, vs } (the first stat every set has), or null */
function levelsOf(c, d, sets) {
  for (const re of goalStatsFor(c, d)) { const ks = new Set(); for (const [, rs] of sets) for (const rd of rs) for (const o of rd.obs || []) if (o.cat === c && (o.dist || null) === (d || null) && re.test(o.k)) ks.add(o.k);
    for (const k of ks) { const def = statDef(k); if (!def) continue; const vs = sets.map(([, rs]) => statOf(rs, c, d, k)); if (vs.some((v) => v == null)) continue; return { def, vs }; } }
  return null; }
/* (update 1657) no drill for a skill whose stat is already as good or better in the rounds to fix (proximity 39.7 ft lately against
   47.9 ft in the best rounds): it isn't what went wrong there */
const notTheIssue = (c, d, sets) => { const L = levelsOf(c, d, sets); if (!L) return false; const [a, b] = L.vs; return L.def.higher === false ? a <= b : a >= b; };
function levelBullets(c, d, sets, aimAt) { /* sets: [[label, rounds]]; aimAt: the index of the set whose level is the aim */
  { const L = levelsOf(c, d, sets); if (L) { const { def, vs } = L;
      return el("div", { class: "pm-thr" }, [el("p", { class: "pm-thr-h" }, `${def.label}${d ? ` from ${d}` : ""}`), el("ul", { class: "pm-thr-l" }, [...sets.map(([l], i) => el("li", {}, `${l}: ${fmtStat(def, vs[i])}`)), el("li", {}, `Aim: ${fmtStat(def, vs[aimAt])}, as in the ${sets[aimAt][0].replace(/^[A-Z]/, (x) => x.toLowerCase())}`)])]); } }
  return null; }
/* (update 1655) how many recommendations to show (3 to start, up to 10) */
const countStep = (S, key, n, max) => { const m = el("button", { type: "button", class: "pm-step", "aria-label": "Fewer recommendations", disabled: n <= 1 }, "\u2212"), p = el("button", { type: "button", class: "pm-step", "aria-label": "More recommendations", disabled: n >= max }, "+");
  m.addEventListener("click", () => { S.st[key] = n - 1; S.draw(); }); p.addEventListener("click", () => { S.st[key] = n + 1; S.draw(); });
  return el("div", { class: "pm-stp pm-cnt" }, [el("span", { class: "pm-stp-l" }, "Recommendations"), el("div", { class: "pm-stepper" }, [m, el("span", { class: "num" }, String(n)), p])]); };

// ---- Recent Performance vs Their Best: the last 12 rounds against their best 12 (update 1655: always 12 and 12) ----
export function recentBestBlock(S, f) {
  if (!S.me) return null;
  const { mine, field } = cats(S, f);
  const season = [...mine].sort((a, b) => String(a.date).localeCompare(String(b.date)) || (Number(a.roundNo) || 0) - (Number(b.roundNo) || 0));
  if (season.length < 10) return null;
  const st = S.st, mode = "best"; /* (update 1180: always best rounds, no toggle) */
  const N = Math.min(12, season.length), M = Math.min(12, season.length);
  const recent = season.slice(-N);
  let best = [], what = "";
  if (mode === "best") { best = [...season].sort((a, b) => totOf(b) - totOf(a)).slice(0, M); what = `their best ${M} rounds`; }
  else { let bi = 0, bs = -Infinity, sum = 0; const t = season.map(totOf), m = Math.min(M, season.length);
    for (let i = 0; i < t.length; i++) { sum += t[i]; if (i >= m) sum -= t[i - m]; if (i >= m - 1 && sum > bs) { bs = sum; bi = i - m + 1; } }
    best = season.slice(bi, bi + m); what = `their best ${m}-round stretch (${shortD(best[0]?.date)} – ${shortD(best.at(-1)?.date)})`; }
  const top = el("section", { class: "pm-block pm-rb" }, [head("RECENT PERFORMANCE VS THEIR BEST", null, null)]);
  if (best.length < 3) { top.append(el("p", { class: "pm-line" }, `Fewer than 3 rounds at a #10 level this season, so nothing to compare with yet.`)); return top; }
  const a = mean(recent.map(totOf)), b = mean(best.map(totOf));
  // where the gap is: each category and distance, strokes gained per round
  const per = (rs) => { const m = new Map(); for (const rd of rs) for (const x of rd.shots) { const k = `${x.cat}|${x.dist || ""}`; m.set(k, (m.get(k) || 0) + x.sg); } for (const [k, v] of m) m.set(k, v / rs.length); return m; };
  const pr = per(recent), pb = per(best), keys = new Set([...pr.keys(), ...pb.keys()]);
  const gaps = [...keys].map((k) => { const [c, d] = k.split("|"); return { c, d: d || null, r: pr.get(k) || 0, b: pb.get(k) || 0 }; }).map((x) => ({ ...x, g: x.b - x.r })).filter((x) => x.g > 0.01 && !notTheIssue(x.c, x.d, [["", recent], ["", best]])).sort((x, y) => y.g - x.g);
  // the drill's goal from the best rounds' own stat at that distance, when the data has one
  const tgtOf = (c, d) => { for (const re of goalStatsFor(c, d)) { let t = 0, w = 0, k0 = null; for (const rd of best) for (const o of rd.obs || []) if (o.cat === c && (o.dist || null) === d && re.test(o.k) && Number.isFinite(o.v)) { t += o.v * (o.w || 1); w += o.w || 1; k0 = o.k; }
    if (w) return { k: k0, def: statDef(k0), ve: t / w, w, exact: true }; } return null; };
  if (!st.rbOff || typeof st.rbOff !== "object" || st.rbOff instanceof Set) st.rbOff = {}; /* ticked off: a plain object, so the page state can be saved */
  /* the biggest (3, or as many as picked), one drill each (Par 4 and Par 5 tee shots are the same drill: the next gap instead) */
  const seen = new Set(), items = [], K = Math.max(1, Math.min(10, Number(st.rbK) || 3));
  for (const x of gaps) { if (items.length >= K) break; const tg = tgtOf(x.c, x.d); x.tgt = tg; x.order = gaps.indexOf(x) + 1; const dr = drillFor(x.c, x.d, tg); const dk = dr ? `${dr.kind}|${dr.dist || ""}|${dr.title}` : `${x.c}|${x.d}`; if (seen.has(dk)) continue; seen.add(dk);
    if (dr) dr.from = mode === "stretch" ? "best stretch" : "best rounds"; items.push({ ...x, drill: dr, sig: `${S.me.key}|${x.c}|${x.d || ""}` }); }
  const maxK = Math.min(10, new Set(gaps.map((x) => { const dr = drillFor(x.c, x.d, null); return dr ? `${dr.kind}|${dr.dist || ""}|${dr.title}` : `${x.c}|${x.d}`; })).size);
  gaps.length = items.length;
  const canAdd = practiceOpen(S.me.key), whose = isMine(S.me.key) || !S.me.label ? "your" : `${S.me.label}’s`;
  const status = el("p", { class: "pm-foot", "aria-live": "polite" });
  const ticked = () => items.filter((x) => x.drill && !st.rbOff[x.sig]);
  const go = el("button", { type: "button", class: "pm-cta" });
  /* (update 1657) a running tally: how much of the gap the ticked ones make up */
  const tally = el("p", { class: "pm-tally", "aria-live": "polite" });
  const label = () => { const n = ticked().length; go.textContent = `Create practice session · ${n} ${n === 1 ? "drill" : "drills"}`; go.disabled = !n;
    const sum = ticked().reduce((t, x) => t + x.g, 0), gap = b - a;
    mount(tally, gap > 0 ? [el("b", { class: "num" }, `${sum.toFixed(2)} of ${gap.toFixed(2)}`), ` strokes per round of the gap (${Math.round((100 * sum) / gap)}%) in the ${n} ticked`] : [el("b", { class: "num" }, sum.toFixed(2)), ` strokes per round in the ${n} ticked`]); };
  go.addEventListener("click", () => { const list = ticked().map((x) => ({ drill: { ...x.drill }, goal: null })); if (!list.length) return;
    planEditor(list, whose, async (edited) => { go.disabled = true;
      try { const { addToPlan } = await import("./practice/plan.js"); const n = await addToPlan(getState(), { items: edited, playerKey: S.me.key, playerLabel: S.me.label });
        mount(status, [`Added ${n} ${n === 1 ? "drill" : "drills"} to ${whose} practice plan. `, el("a", { class: "link", href: isMine(S.me.key) ? "#/practice?tool=PLAN" : `#/practice?tool=PLAN&player=${encodeURIComponent(S.me.key)}` }, "Open Practice →")]);
        edited.forEach((x) => PLAN_ADDED.add(`${S.me.key}|${x.drill.kind}|${x.drill.dist || ""}|${x.drill.lie || ""}`)); }
      catch (err) { console.error(err); mount(status, "Couldn’t add that just now. Try again."); }
      label(); }); });
  const where = (x) => `${NAME[x.c]}${x.d ? `, ${x.d}` : ""}`;
  top.append(...[ /* (the DOM's own append writes null as text: only real nodes) */
    el("div", { class: "pm-trio" }, [["Last " + N, a], ["Best " + M, b], ["Gap", a - b]].map(([l, v], i) => el("div", {}, [el("div", { class: `num pm-big ${i === 2 ? (v >= 0 ? "gain" : "loss") : ""}` }, sgTxt(v)), el("div", { class: "pm-foot" }, l)]))),
    el("p", { class: "pm-line" }, a >= b ? `The last ${N} rounds are as good as ${what}.` : `The last ${N} rounds average ${sgTxt(a)}, ${Math.abs(a - b).toFixed(2)} strokes per round short of ${what}.`),
    gaps.length ? el("div", { class: "pm-rec-hd" }, [el("p", { class: "pm-kick" }, `THE ${gaps.length === 1 ? "BIGGEST GAP" : `${gaps.length} BIGGEST GAPS`}`), maxK > 1 ? countStep(S, "rbK", items.length, maxK) : null]) : null,
    /* (update 1660) the gaps as cards, several to a line (as Season & lately) */
    el("div", { class: "pm-gapgrid" }, items.map((x) => { const on = !!x.drill && !st.rbOff[x.sig];
      const cb = el("input", { type: "checkbox", checked: on, disabled: !x.drill || !canAdd, "aria-label": `Include a drill for ${where(x)}` });
      cb.addEventListener("change", () => { if (cb.checked) delete st.rbOff[x.sig]; else st.rbOff[x.sig] = 1; label(); });
      return el("label", { class: "pm-gaprow" }, [canAdd ? cb : null, el("div", {}, [
        el("div", { class: "pm-cat-top" }, [el("span", { class: "pm-cat-name" }, where(x)), el("span", { class: "num pm-cat-v loss" }, `−${x.g.toFixed(2)}`)]),
        x.drill ? el("div", { class: "pm-rec-d" }, [el("span", {}, [el("b", {}, x.drill.title), el("span", { class: "muted" }, ` \u00b7 ${x.drill.reps} ${x.c === "PUTT" ? "putts" : "balls"} a set`)]), el("span", { class: "pm-tag" }, goalText(x.drill))]) : null,
        /* (update 1655) now and the aim, as bullets (as Practice's From the data cards) */
        levelBullets(x.c, x.d, [[`Last ${N} rounds`, recent], [`Best ${M} rounds`, best]], 1),
        el("p", { class: "pm-thr-sg muted" }, `Strokes gained per round: ${sgTxt(x.r)} over the last ${N}, against ${sgTxt(x.b)} in the best ${M}.`)])]); })),
    gaps.length ? tally : null, gaps.length && canAdd ? go : null, gaps.length && canAdd ? status : null,
    gaps.length && !canAdd ? el("p", { class: "pm-foot" }, "Drills can be added to the practice plan by the player or their coach.") : null,
  ].filter((x) => x instanceof Node));
  label();
  return top;
}

// ---- Drop the worst rounds: how many of their worst rounds would have to go to average what #1 / 5 / 10 / 25 / 50 / 100 do ----
/* (update 1168) mode "stats": the chart and the table (Player Stats); "practice": the drills from those rounds (Practice) */
/* (update 1275) the rank picked in Drop the worst rounds, shared with Elite rounds */
function dropPick(S, f) {
  const { mine, field } = cats(S, f);
  const tr = S.rankAmong(field, S.me.key);
  if (!tr.rank || mine.length < 8) return null;
  /* (update 1443) the DP World Tour drops whole events (it said "2 of 40 events" over 40 rounds, 12 events): each unit is an event,
     its value the event's per-round average; dropping one drops all its rounds, and the new average is still per round */
  const units = formUnits(S, [...mine].sort((a, b) => String(a.date).localeCompare(String(b.date)))); if (S.eventMode && units.length < 4) return null;
  const byV = units.map((rds) => { const s0 = rds.reduce((x, r) => x + totOf(r), 0); return { rd: rds.at(-1), rds, s: s0, w: rds.length, v: s0 / rds.length }; }).sort((a, b) => a.v - b.v);
  const tots = byV.map((x) => x.v), n = tots.length, sum = byV.reduce((x, y) => x + y.s, 0), wAll = byV.reduce((x, y) => x + y.w, 0);
  const targets = [1, 5, 10, 25, 50, 100].filter((t) => t < tr.rank && t <= tr.of);
  const cap = n - 1;
  const rows = targets.map((t) => { const T = tr.vals[t - 1].v; let s = sum, w = wAll, k = 0; while (k <= cap && s / w < T) { s -= byV[k].s; w -= byV[k].w; k++; } return { t, T, k: k <= cap ? k : null, avg: k <= cap ? s / w : null }; });
  const st = S.st, sel = rows.find((x) => x.t === st.dropT && x.k != null) || [...rows].reverse().find((x) => x.k != null) || null;
  return { mine, field, tr, byV, tots, n, sum, targets, rows, sel };
}
export function dropBlock(S, f, mode = "stats") {
  if (!S.me || !S.showRanks) return null;
  const D = dropPick(S, f); if (!D) return null;
  const { mine, tr, byV, tots, n, targets, rows, sel } = D, st = S.st;
  /* (update 1326) the DP World Tour counts events, not rounds */
  const ev = !!S.eventMode, one = ev ? "event" : "round", many = ev ? "events" : "rounds", MANY = many.toUpperCase(), Many = ev ? "Events" : "Rounds";
  const sgN = (x) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(2)}`;
  if (mode !== "practice") return takeBlock(S, D); /* (update 1675) Player Stats: What it'll take (Drop the worst rounds and Elite rounds as one) */
  if (!targets.length) return el("section", { class: "pm-block pm-drop" }, [head(`DROP THE WORST ${MANY}`, null), el("p", { class: "pm-line" }, `Already #1 of ${tr.of} with every ${one} counted.`)]);
  const take = sel ? (sel.k === 0 ? `Already averaging what #${sel.t} does.` : `Drop the worst ${sel.k} of ${n} ${many} (${Math.round((sel.k / n) * 100)}%) and they’d average ${sgN(sel.avg)}, enough for about #${sel.t}.`) : `Even keeping only the best ${one} wouldn’t reach #${targets.at(-1)}.`;
  const opts = rows.filter((x) => x.k != null && x.k > 0);
    if (!sel || !sel.k) return el("section", { class: "pm-block pm-drop" }, [head(`WORST ${MANY}`, `Practice from the ${many} that cost them`), el("p", { class: "pm-line" }, `No ${many} to drop: ${S.me.label || "they"} already average${sel ? ` what #${sel.t} does` : " enough"}.`)]);
    return el("section", { class: "pm-block pm-drop" }, [head(`WORST ${MANY}`, `Practice from the ${many} that cost them`),
      el("p", { class: "pm-line" }, [el("b", {}, take), ` Now #${tr.rank} of ${tr.of}.`]),
      opts.length > 1 ? el("div", {}, [el("p", { class: "pm-stp-l" }, "Rank to reach"), chips("Rank to reach", opts.map((x) => [x.t, `#${x.t} · drop ${x.k}`]), sel.t, (v) => { st.dropT = v; S.draw(); })]) : null,
      ...dropPractice(S, byV.slice(0, sel.k).flatMap((x) => x.rds), byV.slice(sel.k).flatMap((x) => x.rds), sel)]);
}

// (update 1165) Drop the worst rounds: what goes wrong in the rounds that would be dropped, against the rounds kept,
// by part of the game and distance (strokes gained per round), the 3 biggest as drills
function dropItems(worst, kept, max, cat = null, dist = null) { /* (update 1675) cat: one part of the game only; (update 1683) dist: one distance in it */
  const per = (rs) => { const m = new Map(); for (const rd of rs) for (const x of rd.shots) { const k = `${x.cat}|${x.dist || ""}`; m.set(k, (m.get(k) || 0) + x.sg); } for (const [k, v] of m) m.set(k, v / rs.length); return m; };
  const pw = per(worst), pk = per(kept), keys = new Set([...pw.keys(), ...pk.keys()]);
  const gaps = [...keys].map((k) => { const [c, d] = k.split("|"); return { c, d: d || null, r: pw.get(k) || 0, b: pk.get(k) || 0 }; }).map((x) => ({ ...x, g: x.b - x.r })).filter((x) => x.g > 0.01 && NAME[x.c] && (!cat || x.c === cat) && (dist == null || x.d === dist) && !notTheIssue(x.c, x.d, [["", worst], ["", kept]])).sort((x, y) => y.g - x.g); /* (update 1657) */
  const tgtOf = (c, d) => { for (const re of goalStatsFor(c, d)) { let t = 0, w = 0, k0 = null; for (const rd of kept) for (const o of rd.obs || []) if (o.cat === c && (o.dist || null) === d && re.test(o.k) && Number.isFinite(o.v)) { t += o.v * (o.w || 1); w += o.w || 1; k0 = o.k; }
    if (w) return { k: k0, def: statDef(k0), ve: t / w, w, exact: true }; } return null; };
  const seen = new Set(), items = [];
  for (const x of gaps) { if (items.length >= max) break; const tg = tgtOf(x.c, x.d), dr = drillFor(x.c, x.d, tg); const dk = dr ? `${dr.kind}|${dr.dist || ""}|${dr.title}` : `${x.c}|${x.d}`; if (seen.has(dk)) continue; seen.add(dk);
    if (dr) dr.from = "kept rounds"; items.push({ ...x, tgt: tg, order: gaps.indexOf(x) + 1, drill: dr }); }
  return items;
}
// (update 1193) "+ Practice": the 5 biggest gaps between the worst rounds and the rest, each with its drill target, ticked;
// one button adds the ticked ones to the practice plan
const whereOf = (x) => `${NAME[x.c]}${!x.d ? "" : /^par \d$/i.test(x.d) ? ` on ${x.d.toLowerCase()}s` : ` ${String(x.d).replace(/ ft$/, "\u2032")}`}`;
/* (update 1443) how many rounds, or events on the DP World Tour */
const unitsN = (S, rds) => (S.eventMode ? formUnits(S, rds).length : rds.length);
function dropPracticePop(S, worst, kept, sel, o = {}) { /* (update 1675) o: { cat (one part of the game), dist (update 1683: one distance), title, about, wl, kl } */
  const items = dropItems(worst, kept, 5, o.cat || null, o.dist ?? null).filter((x) => x.drill);
  const whose = isMine(S.me.key) || !S.me.label ? "your" : `${S.me.label}\u2019s`;
  const dlg = el("dialog", { class: "dp-dialog pm-pp" }); document.body.appendChild(dlg);
  const close = () => { try { dlg.close(); } catch { /* */ } dlg.remove(); };
  dlg.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });
  const where = whereOf;
  const tgt = (d) => { if (d.goal == null) return "Beat your best";
    if (d.kind === "prox") return d.higher ? `Avg ${d.goal} ${d.unit || "yds"}+` : `Avg inside ${d.goal}\u2032`;
    const tail = { make: "makes", lag: "inside 3\u2032", bunker: "inside 10\u2032", fairway: "fairways", green: d.cat === "ARG" ? "on the green" : "greens", updown: "up & down" }[d.kind] || "";
    return `${d.goal}/${d.reps}${tail ? ` ${tail}` : ""}`; };
  const on = items.map(() => true), status = el("p", { class: "pm-foot", "aria-live": "polite" }), go = el("button", { type: "button", class: "pm-cta" });
  const label = () => { const n = on.filter(Boolean).length; go.textContent = "Create practice session"; go.disabled = !n; };
  const rows = items.map((x, i) => { const cb = el("input", { type: "checkbox", checked: true, "aria-label": `Include ${where(x)}` });
    cb.addEventListener("change", () => { on[i] = cb.checked; label(); });
    /* (update 1194) the part and distance on the first line; the target and the strokes on the second */
    /* (update 1225) Details: how the worst rounds and the others compare on this one skill */
    const det = el("button", { type: "button", class: "pm-pp-det", "aria-label": `Details: ${where(x)}` }, "Details");
    det.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); dropDetailPop(S, x, where(x), worst, kept, o.wl ? { wl: o.wl, kl: o.kl, foot: o.about, back: "\u2039 Back to Practice" } : {}); });
    return el("label", { class: "pm-pp-r" }, [cb, el("span", {}, [el("span", { class: "pm-pp-w" }, where(x)), el("span", { class: "pm-pp-t" }, [tgt(x.drill), el("span", { class: "pm-pp-dot" }, " \u2022 "), el("b", { class: "gain" }, `+${x.g.toFixed(2)}`)])]), det]); });
  go.addEventListener("click", async () => { const list = items.filter((_, i) => on[i]).map((x) => ({ drill: { ...x.drill }, goal: null })); if (!list.length) return; go.disabled = true;
    try { const { addToPlan } = await import("./practice/plan.js"); const n = await addToPlan(getState(), { items: list, playerKey: S.me.key, playerLabel: S.me.label });
      list.forEach((y) => PLAN_ADDED.add(`${S.me.key}|${y.drill.kind}|${y.drill.dist || ""}|${y.drill.lie || ""}`));
      mount(status, [`Added ${n} ${n === 1 ? "drill" : "drills"} to ${whose} practice plan. `, el("a", { class: "link", href: isMine(S.me.key) ? "#/practice?tool=PLAN" : `#/practice?tool=PLAN&player=${encodeURIComponent(S.me.key)}` }, "Open Practice \u2192")]); }
    catch (err) { console.error(err); mount(status, "Couldn\u2019t add that just now. Try again."); go.disabled = false; } });
  label();
  const x0 = el("button", { type: "button", class: "pm-pp-x", "aria-label": "Close" }, "\u00d7"); x0.addEventListener("click", close);
  mount(dlg, [el("div", { class: "pm-pp-h" }, [el("h3", { tabindex: "-1", autofocus: "" }, o.title || "Practice"), x0]), /* (update 1194: the heading takes the focus on open, not the ×) */
    o.about ? el("p", { class: "muted small" }, o.about) : el("p", { class: "muted small" }, `Where the worst ${unitsN(S, worst)} ${S.eventMode ? "events" : "rounds"} lose the most against the other ${unitsN(S, kept)}, strokes gained per round. Targets are ${whose === "your" ? "your" : "their"} level in the other ${S.eventMode ? "events" : "rounds"}.`),
    items.length ? el("div", { class: "pm-pp-list" }, rows) : el("p", {}, S.eventMode ? "No drills to suggest from these events." : "No drills to suggest from these rounds."),
    items.length ? go : null, status]);
  if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open", "");
}
// (update 1225) one skill (a part of the game, at a distance): the worst rounds against the others, side by side:
// strokes gained, shots, how often it cost strokes, its own stats (make %, proximity, ...) and the rounds it cost the most
function dropDetailPop(S, x, name, worst, kept, o = {}) {
  const mine = (sh) => sh.cat === x.c && (sh.dist || null) === (x.d || null);
  const sgOf = (rd) => { let t = 0; for (const sh of rd.shots) if (mine(sh)) t += sh.sg; return t; };
  const nOf = (rd) => { let t = 0; for (const sh of rd.shots) if (mine(sh)) t += sh.w || 1; return t; };
  const grp = (rs) => { const sg = rs.map(sgOf), shots = rs.reduce((t, rd) => t + nOf(rd), 0), tot = sg.reduce((a, b) => a + b, 0);
    return { n: rs.length, sgRd: rs.length ? tot / rs.length : null, shRd: rs.length ? shots / rs.length : null, sgSh: shots ? tot / shots : null, lost: rs.length ? Math.round((sg.filter((v) => v < -0.005).length / rs.length) * 100) : null }; };
  const W = grp(worst), K = grp(kept), wN = unitsN(S, worst), kN = unitsN(S, kept); /* (update 1443: events on the DP World Tour) */
  /* the skill's own stats in each set of rounds: attempt-weighted, as everywhere else */
  const obsOf = (rs) => { const m = new Map(); for (const rd of rs) for (const o of rd.obs || []) if (o.cat === x.c && (o.dist || null) === (x.d || null) && Number.isFinite(o.v)) { const a = m.get(o.k) || { t: 0, w: 0 }; a.t += o.v * (o.w || 1); a.w += o.w || 1; m.set(o.k, a); } return m; };
  const oW = obsOf(worst), oK = obsOf(kept);
  const stats = [...new Set([...oW.keys(), ...oK.keys()])].filter((k) => oW.has(k) && oK.has(k) && statDef(k)).slice(0, 6).map((k) => { const def = statDef(k);
    return [def?.label || k, fmtStat(def, oW.get(k).t / oW.get(k).w), fmtStat(def, oK.get(k).t / oK.get(k).w)]; });
  const sg2 = (v) => (v == null || !Number.isFinite(v) ? "\u2014" : `${v >= 0 ? "+" : "\u2212"}${Math.abs(v).toFixed(3)}`);
  const num1 = (v) => (v == null ? "\u2014" : v.toFixed(1));
  const rows = [["Strokes gained / round", sgTxt(W.sgRd), sgTxt(K.sgRd), true], ["Shots / round", num1(W.shRd), num1(K.shRd)], ["Strokes gained / shot", sg2(W.sgSh), sg2(K.sgSh)],
    ["Rounds it lost strokes", W.lost == null ? "\u2014" : `${W.lost}%`, K.lost == null ? "\u2014" : `${K.lost}%`], ...stats];
  const tbl = el("div", { class: "pm-dd-t" }, [el("span", { class: "h" }, ""), el("span", { class: "h num" }, (o.wl || `worst ${wN}`).toUpperCase()), el("span", { class: "h num" }, (o.kl || `other ${kN}`).toUpperCase()),
    ...rows.flatMap(([l, a, b, hi]) => [el("span", {}, l), el("span", { class: `num${hi ? " loss b" : ""}` }, a), el("span", { class: `num${hi ? " gain b" : ""}` }, b)])]);
  const yr = (d) => String(d || "").slice(0, 4);
  const hurt = worst.map((rd) => ({ rd, v: sgOf(rd) })).filter((y) => y.v < -0.005).sort((a, b) => a.v - b.v).slice(0, 3);
  const hurtList = hurt.length ? [el("p", { class: "pm-kick pm-mt" }, "WHERE IT COST THE MOST"), el("div", { class: "pm-dd-l" }, hurt.map(({ rd, v }) =>
    el("div", { class: "pm-dd-r" }, [el("span", {}, [el("b", {}, rd.event || "Round"), el("small", {}, `${rd.roundNo ? `Round ${rd.roundNo} \u00b7 ` : ""}${shortD(rd.date)}, ${yr(rd.date)}`)]), el("span", { class: "num loss b" }, sgTxt(v))])))] : [];
  const dlg = el("dialog", { class: "dp-dialog pm-pp pm-dd" }); document.body.appendChild(dlg);
  const close = () => { try { dlg.close(); } catch { /* */ } dlg.remove(); };
  dlg.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });
  const x0 = el("button", { type: "button", class: "pm-pp-x", "aria-label": "Close" }, "\u00d7"); x0.addEventListener("click", close);
  const back = el("button", { type: "button", class: "pm-link pm-small" }, o.back || "\u2039 Back to Practice"); back.addEventListener("click", close);
  mount(dlg, [el("div", { class: "pm-pp-h" }, [el("h3", { tabindex: "-1", autofocus: "" }, name), x0]),
    el("p", { class: "pm-line" }, [`${sgTxt(x.r)} strokes per round in the ${o.wl || `worst ${wN}`} ${S.eventMode ? "events" : "rounds"} against ${sgTxt(x.b)} in the ${o.kl || `other ${kN}`}: `, el("b", {}, `${x.g.toFixed(2)} strokes a round`), " apart."]),
    tbl, ...hurtList,
    el("p", { class: "pm-foot" }, o.foot || `Worst ${wN}: the ${S.eventMode ? "events" : "rounds"} dropped in Drop the worst ${S.eventMode ? "events" : "rounds"}. Other ${kN}: every other ${S.eventMode ? "event" : "round"} in this selection. Stats are averaged over attempts.`), back]);
  if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open", "");
}
function dropPractice(S, worst, kept, sel) {
  const st = S.st, K = Math.max(1, Math.min(10, Number(st.dpK) || 3)); /* (update 1655) as many as picked (3 to start) */
  const items = dropItems(worst, kept, K), maxK = dropItems(worst, kept, 10).length;
  if (!items.length) return []; if (!st.dpOff || typeof st.dpOff !== "object") st.dpOff = {};
  const canAdd = practiceOpen(S.me.key), whose = isMine(S.me.key) || !S.me.label ? "your" : `${S.me.label}\u2019s`;
  const sig = (x) => `${S.me.key}|${x.c}|${x.d || ""}`, ticked = () => items.filter((x) => x.drill && !st.dpOff[sig(x)]);
  const status = el("p", { class: "pm-foot", "aria-live": "polite" }), go = el("button", { type: "button", class: "pm-cta" });
  const label = () => { const n = ticked().length; go.textContent = `Create practice session \u00b7 ${n} ${n === 1 ? "drill" : "drills"}`; go.disabled = !n; };
  go.addEventListener("click", () => { const list = ticked().map((x) => ({ drill: { ...x.drill }, goal: null })); if (!list.length) return;
    planEditor(list, whose, async (edited) => { go.disabled = true;
      try { const { addToPlan } = await import("./practice/plan.js"); const n = await addToPlan(getState(), { items: edited, playerKey: S.me.key, playerLabel: S.me.label });
        mount(status, [`Added ${n} ${n === 1 ? "drill" : "drills"} to ${whose} practice plan. `, el("a", { class: "link", href: isMine(S.me.key) ? "#/practice?tool=PLAN" : `#/practice?tool=PLAN&player=${encodeURIComponent(S.me.key)}` }, "Open Practice \u2192")]);
        edited.forEach((y) => PLAN_ADDED.add(`${S.me.key}|${y.drill.kind}|${y.drill.dist || ""}|${y.drill.lie || ""}`)); }
      catch (err) { console.error(err); mount(status, "Couldn\u2019t add that just now. Try again."); }
      label(); }); });
  label();
  const where = (x) => `${NAME[x.c]}${x.d ? `, ${x.d}` : ""}`, wN = unitsN(S, worst), kN = unitsN(S, kept);
  return [el("div", { class: "pm-rec-hd" }, [el("p", { class: "pm-kick" }, `WHERE THE ${wN} WORST ${S.eventMode ? "EVENTS" : "ROUNDS"} LOSE THE MOST`), maxK > 1 ? countStep(S, "dpK", items.length, maxK) : null]),
    el("div", { class: "pm-gapgrid" }, items.map((x) => { const cb = el("input", { type: "checkbox", checked: !!x.drill && !st.dpOff[sig(x)], disabled: !x.drill || !canAdd, "aria-label": `Include a drill for ${where(x)}` });
      cb.addEventListener("change", () => { if (cb.checked) delete st.dpOff[sig(x)]; else st.dpOff[sig(x)] = 1; label(); });
      return el("label", { class: "pm-gaprow" }, [canAdd ? cb : null, el("div", {}, [
        el("div", { class: "pm-cat-top" }, [el("span", { class: "pm-cat-name" }, where(x)), el("span", { class: "num pm-cat-v loss" }, `\u2212${x.g.toFixed(2)}`)]),
        x.drill ? el("div", { class: "pm-rec-d" }, [el("span", {}, [el("b", {}, x.drill.title), el("span", { class: "muted" }, ` \u00b7 ${x.drill.reps} ${x.c === "PUTT" ? "putts" : "balls"} a set`)]), el("span", { class: "pm-tag" }, goalText(x.drill))]) : null,
        levelBullets(x.c, x.d, [[`Worst ${wN} ${S.eventMode ? "events" : "rounds"}`, worst], [`Other ${kN} ${S.eventMode ? "events" : "rounds"}`, kept]], 1), /* (update 1655) */
        el("p", { class: "pm-thr-sg muted" }, `Strokes gained per round: ${sgTxt(x.r)} in the worst ${wN}, against ${sgTxt(x.b)} in the other ${kN}.`)])]); })),
    canAdd ? go : el("p", { class: "pm-foot" }, "Drills can be added to the practice plan by the player or their coach."), canAdd ? status : null].filter(Boolean);
}

// ======================== (update 1675) What it'll take: Drop the worst rounds and Elite rounds as one ========================
// a rank to reach (#1 / #5 / #10 ...) and how many of their worst rounds stand in the way; each part of the game with its own
// + Practice; Look closer opens blow-ups, best rounds and part by part, each in a pop-up
// (update 1676) the "More good rounds" way taken out: great rounds are mostly hot putting weeks, not something to practise toward
const q = (xs, p) => { const a = [...xs].sort((x, y) => x - y); if (!a.length) return null; const i = (a.length - 1) * p, lo = Math.floor(i); return a[lo] + (a[Math.min(a.length - 1, lo + 1)] - a[lo]) * (i - lo); };
const partOf = (rds, k) => { let t = 0; for (const rd of rds) for (const x of rd.shots || []) if (!k || x.cat === k) t += x.sg; return t / (rds.length || 1); };
const refUnits = (S, D, t) => { const key = D.tr.vals[t - 1]?.key, p = key && S.rankedField(D.field).find((x) => x.key === key); if (!p) return null; const u = formUnits(S, [...p.rounds].sort((a, b) => String(a.date).localeCompare(String(b.date)))); u.label = p.label || ""; return u; };
function takePop(S, title, kick, kids) {
  const dlg = el("dialog", { class: "dp-dialog pm-pp pm-tk-pop" }); document.body.appendChild(dlg);
  const close = () => { try { dlg.close(); } catch { /* */ } dlg.remove(); };
  dlg.addEventListener("cancel", (e) => { e.preventDefault(); close(); }); dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });
  const x0 = el("button", { type: "button", class: "pm-pp-x", "aria-label": "Close" }, "\u00d7"); x0.addEventListener("click", close);
  mount(dlg, [el("div", { class: "pm-pp-h" }, [el("div", {}, [el("p", { class: "pm-kick" }, kick), el("h3", { tabindex: "-1", autofocus: "" }, title)]), x0]), ...kids.filter(Boolean)]);
  if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open", "");
}
const tkBar = (label, v, max, cls, txt) => el("div", { class: "pm-tk-bl" }, [el("span", {}, label), el("span", { class: "pm-tk-b" }, [el("i", { class: cls, style: `width:${Math.max(1, Math.min(100, (Math.max(0, v) / (max || 1)) * 100)).toFixed(1)}%` })]), el("b", { class: `num${cls === "ref" ? " muted" : ""}` }, txt)]);
/* (update 1677) the player's first name in the pop-ups, in place of "Them" */
const firstName = (S) => plainName(S.me?.label).trim().split(/\s+/)[0] || "Them";
const tkTag = (cls, t) => el("span", { class: `pm-tk-tag ${cls}` }, t);
export function takeBlock(S, D) {
  const { mine, tr, byV, tots, n, targets, rows } = D, st = S.st;
  const ev = !!S.eventMode, one = ev ? "event" : "round", many = ev ? "events" : "rounds", Many = ev ? "Events" : "Rounds";
  const sgN = (x) => `${x >= 0 ? "+" : "\u2212"}${Math.abs(x).toFixed(2)}`, pc = (k) => Math.round((k / n) * 100);
  const H = (t) => head("WHAT IT\u2019LL TAKE", t);
  if (!targets.length) return el("section", { class: "pm-block pm-drop pm-take" }, [H(null), el("p", { class: "pm-line" }, `Already #1 of ${tr.of} with every ${one} counted.`)]);
  const sel = D.sel, K = sel ? sel.k : null;
  /* the rounds lit up: the worst K */
  const on = new Set(sel && K ? byV.slice(0, K).map((_, i) => i) : []);
  const lo = byV.slice(0, K || 0).flatMap((x) => x.rds), hi = byV.slice(K || 0).flatMap((x) => x.rds), loN = K || 0, hiN = n - (K || 0);
  const now = ` Now #${tr.rank} of ${tr.of} (${sgN(S.perRoundOf(mine))} a round).`;
  const lead = !sel ? `Even keeping only the best ${one} wouldn\u2019t reach #${targets.at(-1)}.`
    : K === 0 ? `Already averaging what #${sel.t} does.`
    : `Drop their worst ${K} of ${n} ${many} (${pc(K)}%) and they\u2019d average ${sgN(sel.avg)}: about #${sel.t}.`;
  // the rank to reach, each with how many rounds it takes this way
  const tg = el("div", { class: "pm-tk-tgs", role: "group", "aria-label": "Rank to reach" }, rows.map((x) => { const kk = x.k, isOn = sel && x.t === sel.t;
    const b = el("button", { type: "button", class: `pm-tk-tg${isOn ? " on" : ""}`, "aria-pressed": String(!!isOn), disabled: kk == null }, [el("b", {}, `#${x.t}`), el("span", {}, kk == null ? "Not possible" : [`${kk} ${kk === 1 ? one : many}`, el("em", {}, sgN(x.T))])]);
    b.addEventListener("click", () => { st.dropT = x.t; S.draw(); }); return b; }));
  const tile = (cls, l, v, s) => el("div", { class: `pm-tk-tile ${cls}` }, [el("span", {}, l), el("b", { class: "num" }, v), el("small", {}, s)]);
  const kA = byV.filter((_, i) => !on.has(i)), kB = byV.filter((_, i) => on.has(i)), av = (xs) => (xs.length ? xs.reduce((t, x) => t + x.s, 0) / xs.reduce((t, x) => t + x.w, 0) : null);
  const tiles = el("div", { class: "pm-tk-tiles" }, [tile("", `Kept \u00b7 ${kA.length}`, kA.length ? sgN(av(kA)) : "\u2014", `${100 - pc(kB.length)}% of ${many}`), tile("r", `Dropped \u00b7 ${kB.length}`, kB.length ? sgN(av(kB)) : "\u2014", `${pc(kB.length)}% of ${many}`), tile("y", "Gap", kA.length && kB.length ? (av(kA) - av(kB)).toFixed(2) : "\u2014", `a ${one}`)]);
  // the chart: every round, worst to best
  const info = el("p", { class: "pm-drop-info", "aria-live": "polite" }, `Tap a bar to see the ${one}.`);
  const drawChart = (W) => {
    const Hh = 150, Pp = 4, lo0 = Math.min(0, tots[0]), hi0 = Math.max(0, tots[n - 1]), y = (v) => Pp + (1 - (v - lo0) / (hi0 - lo0 || 1)) * (Hh - 2 * Pp), bw = (W - 2 * Pp) / n;
    const NS = "http://www.w3.org/2000/svg", mk = (tag, at, kids = []) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); kids.forEach((c) => e.append(c)); return e; };
    const svg = mk("svg", { viewBox: `0 0 ${W} ${Hh + 16}`, class: "pm-drop-svg", role: "img", "aria-label": `Every ${one}'s strokes gained, worst to best${K ? `; the worst ${K} in red` : ""}` });
    const hits = [];
    const pick = (i) => { const { rd: r0, v } = byV[i]; hits.forEach((h, j) => h.classList.toggle("on", j === i));
      mount(info, [el("b", {}, r0.event || (ev ? "Event" : "Round")), `${ev ? ` \u00b7 ${byV[i].w} round${byV[i].w === 1 ? "" : "s"}` : r0.roundNo ? ` \u00b7 Round ${r0.roundNo}` : ""} \u00b7 ${shortD(r0.date)}, ${String(r0.date || "").slice(0, 4)}: `, el("b", { class: v >= 0 ? "gain" : "loss" }, `${sgN(v)} strokes gained${ev ? " per round" : ""}`), on.has(i) ? ` \u00b7 one of the ${K} dropped for #${sel.t}` : ""]); };
    tots.forEach((v, i) => { const x = Pp + i * bw + Math.min(1, bw * 0.15), w = Math.max(1, bw - Math.min(2, bw * 0.3));
      const r = mk("path", { d: zbarD(x.toFixed(1), Math.min(y(v), y(0)).toFixed(1), w.toFixed(1), Math.max(1, Math.abs(y(v) - y(0))).toFixed(1), 1, v >= 0), class: on.has(i) ? "pm-r drop" : "pm-r" });
      r.append(mk("title", {}, [document.createTextNode(`${sgN(v)} strokes gained`)])); svg.append(r); hits.push(r); });
    /* tap anywhere on the chart, or hold and drag: the bar under the finger is picked as it moves; a double tap: nothing picked */
    { let cur = -1, down = false, lastT = 0, lastI = -9; const at = (e) => { const b = svg.getBoundingClientRect(); if (!b.width) return -1; const px = ((e.clientX - b.left) / b.width) * W; return Math.max(0, Math.min(n - 1, Math.floor((px - Pp) / bw))); };
      const go = (e) => { const i = at(e); if (i >= 0 && i !== cur) { cur = i; pick(i); } };
      const clear = () => { cur = -1; down = false; hits.forEach((h) => h.classList.remove("on")); mount(info, `Tap a bar to see the ${one}.`); };
      svg.addEventListener("pointerdown", (e) => { const t0 = e.timeStamp || Date.now(), i0 = at(e);
        if (t0 - lastT < 350 && Math.abs(i0 - lastI) <= Math.max(2, Math.round(n / 25))) { lastT = 0; clear(); return; } lastT = t0; lastI = i0;
        down = true; cur = -1; try { svg.setPointerCapture(e.pointerId); } catch { /* */ } go(e); });
      svg.addEventListener("pointermove", (e) => { if (down) go(e); });
      const up = () => { down = false; }; svg.addEventListener("pointerup", up); svg.addEventListener("pointercancel", up); svg.addEventListener("lostpointercapture", up); }
    svg.append(mk("line", { x1: Pp, x2: W - Pp, y1: y(0), y2: y(0), class: "pm-r0" }));
    { /* where each rank's cut falls; labels centred under their lines, smaller when close, a second row if they'd still touch */
      const cuts = rows.filter((x) => x.k).map((x) => ({ x, xx: Pp + x.k * bw, s: `#${x.t}` })).sort((a, b) => a.xx - b.xx), CW = 0.62;
      let fs = 10; for (let i = 1; i < cuts.length; i++) { const g = cuts[i].xx - cuts[i - 1].xx; fs = Math.min(fs, ((g - 3) * 2) / (CW * (cuts[i].s.length + cuts[i - 1].s.length))); }
      fs = Math.max(7, fs); const lastR = [-1e9, -1e9]; let rowsN = 1;
      for (const c of cuts) { const w = fs * CW * c.s.length; c.cx = Math.min(W - w / 2, Math.max(w / 2, c.xx)); const row = c.cx - w / 2 >= lastR[0] + 3 ? 0 : 1; c.row = row; lastR[row] = c.cx + w / 2; if (row) rowsN = 2; }
      if (rowsN === 2) svg.setAttribute("viewBox", `0 0 ${W} ${Hh + 16 + fs + 2}`);
      for (const c of cuts) { const isOn = sel && c.x.t === sel.t; svg.append(mk("line", { x1: c.xx, x2: c.xx, y1: 0, y2: Hh, class: `pm-cut${isOn ? " on" : ""}` }), mk("text", { x: c.cx.toFixed(1), y: (Hh + 3 + fs + c.row * (fs + 2)).toFixed(1), class: `pm-cut-t${isOn ? " on" : ""}`, "text-anchor": "middle", style: `font-size:${fs.toFixed(1)}px` }, [document.createTextNode(c.s)])); } }
    return svg; };
  const chart = sized("pm-drop-c", (w) => drawChart(Math.max(280, w)));
  const key = el("div", { class: "pm-key" }, [el("span", { class: "pm-sw loss" }), `${Many} to drop`, el("span", { class: "pm-sw mid" }), `${Many} kept`]);
  // each part of the game: the better rounds against the worse, per round, with its own + Practice
  const canP = practiceOpen(S.me.key);
  const pcs = lo.length && hi.length ? pickedCats(S) : [];
  /* (update 1683) one part (its own page): a row for each distance in it, strokes gained per round there in the kept and the dropped rounds */
  const byDist = pcs.length === 1, pk0 = pcs[0];
  const distRows = () => { const per = (rs) => { const m = new Map(); for (const rd of rs) for (const x of rd.shots) if (x.cat === pk0 && x.dist) m.set(x.dist, (m.get(x.dist) || 0) + x.sg); for (const [d, v] of m) m.set(d, v / rs.length); return m; };
    const A = per(hi), B = per(lo); return [...new Set([...A.keys(), ...B.keys()])].map((d) => ({ k: pk0, d, lab: distTxt(pk0, d), a: A.get(d) || 0, b: B.get(d) || 0 })); };
  const parts = (byDist ? distRows() : pcs.map((k) => ({ k, a: S.perRoundOf(hi, k), b: S.perRoundOf(lo, k) }))).filter((x) => x.a != null && x.b != null).map((x) => ({ ...x, g: x.a - x.b })).sort((x, y) => y.g - x.g);
  /* each bar from the middle; room kept at both ends for its number (42px), so the numbers never run into the names or the gap */
  const span = Math.max(0.3, ...parts.flatMap((x) => [Math.abs(x.a), Math.abs(x.b)])), U = "(50% - 42px)";
  const ln = (v, cls) => { const f = Math.abs(v) / span, w = `max(1px, calc(${f.toFixed(3)} * ${U}))`;
    return el("div", { class: "pm-tk-ln" }, [el("span", { class: "z" }), el("i", { class: cls, style: v >= 0 ? `left:50%;width:${w}` : `right:50%;width:${w}` }), el("em", { class: "num", style: v >= 0 ? `left:calc(50% + ${f.toFixed(3)} * ${U} + 5px)` : `right:calc(50% + ${f.toFixed(3)} * ${U} + 5px)` }, sgN(v))]); };
  const wl = `worst ${loN}`, kl = `other ${hiN}`;
  const practiceBtn = (k, d = null) => { if (!canP) return null; const b = el("button", { type: "button", class: "pm-addp pm-tk-add" }, "+ Practice");
    b.addEventListener("click", () => dropPracticePop(S, lo, hi, sel, { cat: k, dist: d, title: `Practice \u00b7 ${NAME[k]}${d ? ` ${distTxt(k, d)}` : ""}`, wl, kl,
      about: `Where their worst ${loN} ${many} lose the most ${LOW[k]}${d ? ` from ${distTxt(k, d)}` : ""} against the other ${hiN}, strokes gained per round. Targets are their level in the other ${many}.` }));
    return b; };
  const rowsEl = parts.map((x, i) => el("div", { class: `pm-tk-row${i === 0 && x.g > 0 ? " top" : ""}` }, [el("div", {}, [el("h4", {}, x.lab || catLabel(S, x.k)), practiceBtn(x.k, x.d || null)]),
    el("div", { class: "pm-tk-pair" }, [ln(x.a, "mid"), ln(x.b, "bad")]), el("div", { class: "pm-tk-gap num" }, [x.g.toFixed(2), el("small", {}, `a ${one}`)])]));
  const tot = parts.reduce((t, x) => t + Math.max(0, x.g), 0), top = parts[0];
  /* (update 1682) one row: no "where it goes wrong most" line; (update 1683) a part's page: its distances */
  const solo = parts.length === 1;
  const say = !solo && top && top.g > 0 && tot > 0 ? el("p", { class: "pm-tk-say" }, [el("b", {}, byDist ? `${NAME[pk0]} ${top.lab}` : catLabel(S, top.k)), ` is where the bad ${many} go wrong the most: ${Math.round((top.g / tot) * 100)}% of the gap.`, canP ? ` Each ${byDist ? "distance" : "part"}\u2019s + Practice adds drills for it.` : ""]) : null;
  const panel = parts.length ? el("div", {}, [el("div", { class: "pm-tk-sub" }, [el("span", {}, byDist ? `Where the bad ${many} go wrong, by distance` : solo ? "Kept against dropped" : `Where the bad ${many} go wrong`), el("em", {}, `per ${one}`)]),
    el("div", { class: "pm-tk-lg" }, [el("span", {}, [el("i", { class: "mid" }), `Kept ${hiN}`]), el("span", {}, [el("i", { class: "bad" }), `Dropped ${loN}`])]), ...rowsEl, say]) : null;
  // Look closer: three pop-ups, against the player at the rank picked
  const t = sel ? sel.t : targets[0], ref = refUnits(S, D, t), cats0 = pickedCats(S);
  const closer = (ref && ref.length >= 8 && cats0.length) ? el("div", { class: "pm-tk-closer" }, [el("p", { class: "pm-tk-sub" }, "Look closer"), el("div", { class: "pm-tk-cbs" }, [
    ["Blow-ups", `which shots cause the bad ${many}`, () => popBlow(S, D, ref, t)], [`Best ${many}`, `what\u2019s theirs, against #${t}`, () => popBest(S, D, ref, t)], ["Part by part", `bad days or normal days, against #${t}`, () => popParts(S, D, ref, t)]].filter((x) => cats0.length > 1 || x[0] !== "Part by part") /* (update 1682) one part's page: no Part by part */.map(([h, s, fn]) => {
    const b = el("button", { type: "button", class: "pm-tk-cb" }, [el("span", {}, [el("b", {}, h), el("span", {}, s)]), el("i", { "aria-hidden": "true" }, "\u203a")]); b.addEventListener("click", fn); return b; }))]) : null;
  return el("section", { class: "pm-block pm-drop pm-take" }, [H(partTab(S) ? `How many bad ${LOW[partTab(S)]} ${many} cost them` : `How many bad ${many} cost them, and where`),
    el("p", { class: "pm-line" }, [el("b", {}, lead), now]),
    el("div", { class: "pm-tk-ctl" }, [el("div", {}, [el("p", { class: "pm-stp-l" }, "Reach"), tg])]),
    el("div", { class: "pm-tk-grid" }, [el("div", {}, [tiles, el("div", { class: "pm-tk-sub" }, [el("span", {}, `Every ${one}`), el("em", {}, "worst \u2192 best")]), key, chart, info]), panel]),
    closer, el("p", { class: "pm-foot" }, `${narrowCats(S) ? `${totName(S)}, s` : "S"}trokes gained per ${one}. Other players\u2019 averages stay as they are.`)]);
}
/* (update 1676) each pop-up opens with how to read it: what every label means, the labels it shows only */
const tkKey = (title, items) => el("div", { class: "pm-tk-how" }, [el("p", { class: "pm-tk-how-h" }, title), ...items.filter(Boolean).map(([tag, txt]) => el("div", { class: "pm-tk-how-r" }, [tag, el("span", {}, txt)]))]);
const refName = (ref, t) => `#${t}${ref.label ? ` (${ref.label})` : ""}`;
const distTxt = (k, d) => (k === "PUTT" && /^[<>]?\d+(\.\d+)?$/.test(String(d)) ? `${d} ft` : String(d).replace("-", "\u2013"));
/* a blow-up: a part of the game losing 1.5+ strokes in a round (per round in an event); how often, against the player at the rank */
const BLOW = -1.5;
const BLOW_T = { much: ["floor", "Much more often"], more: ["mix", "A bit more often"], same: ["fine", "About the same"], less: ["fine", "Less often"] };
function popBlow(S, D, ref, t) {
  const ev = !!S.eventMode, many = ev ? "events" : "rounds", mine = D.byV.map((x) => x.rds), canP = practiceOpen(S.me.key), who = `#${t}`;
  const rows = pickedCats(S).map((k) => { const bl = mine.filter((rds) => partOf(rds, k) <= BLOW), rb = ref.filter((rds) => partOf(rds, k) <= BLOW), rate = bl.length / mine.length, rr = rb.length / ref.length;
    const lost = bl.reduce((s, rds) => s + partOf(rds, k), 0) / (bl.length || 1), refLost = rb.reduce((s, rds) => s + partOf(rds, k), 0) / (rb.length || 1);
    /* what the extra blow-ups cost a round: the extra share of rounds, at what a blow-up costs them over a normal round in that part */
    /* what the extra blow-ups cost a round (orders the parts; not shown since update 1680): the extra share of rounds with one,
       times how much worse a blow-up is than their normal round in that part (their middle one) */
    const normal = q(mine.map((rds) => partOf(rds, k)), 0.5), cost = Math.max(0, rate - rr) * (normal - lost);
    const where = new Map(); for (const rds of bl) for (const rd of rds) for (const x of rd.shots || []) if (x.cat === k && x.sg < 0) { const d = x.dist || "Other"; where.set(d, (where.get(d) || 0) + x.sg); }
    const wt = [...where.values()].reduce((s, v) => s + v, 0), wl = [...where].sort((a, b) => a[1] - b[1]).slice(0, 2).map(([d, v]) => [distTxt(k, d), Math.round((v / (wt || -1)) * 100)]);
    const kind = rate > rr * 1.5 && rate - rr >= 0.03 ? "much" : rate > rr + 0.01 ? "more" : rate < rr - 0.01 ? "less" : "same";
    return { k, n: bl.length, rn: rb.length, rate, rr, lost, refLost, cost, wl, kind, bl: bl.flat(), ok: mine.filter((rds) => partOf(rds, k) > BLOW).flat() }; }).sort((a, b) => b.cost - a.cost || b.rate - a.rate);
  const max = Math.max(0.05, ...rows.flatMap((x) => [x.rate, x.rr])), seen = new Set(rows.map((x) => x.kind));
  const TXT = { much: `blows up at least 1.5\u00d7 as often as ${who}: worth fixing first.`, more: `a little more often than ${who}: a small cost.`, same: `as often as ${who}: not the problem.`, less: `less often than ${who}: a strength.` };
  takePop(S, "Where the disasters come from", "LOOK CLOSER \u00b7 BLOW-UPS", [
    el("p", { class: "pm-line" }, [el("b", {}, "A blow-up"), `: a ${ev ? "round (per round in an event)" : "round"} in which one part of the game loses `, el("b", {}, "1.5 strokes or more"), `. How often each part blows up for ${firstName(S)}, against ${refName(ref, t)}.`]),
    tkKey("How to read the labels", Object.keys(BLOW_T).filter((k) => seen.has(k)).map((k) => [tkTag(...BLOW_T[k]), TXT[k]])),
    ...rows.map((x) => el("div", { class: "pm-tk-cat" }, [el("div", { class: "pm-tk-ct" }, [el("h4", {}, catLabel(S, x.k)), tkTag(...(x.kind === "much" && x.rr > 0 ? ["floor", `${(x.rate / x.rr).toFixed(1)}\u00d7 as often`] : BLOW_T[x.kind]))]),
      tkBar(`${firstName(S)} \u00b7 ${x.n}`, x.rate, max, "bad", `${Math.round(x.rate * 100)}%`), tkBar(`${who} \u00b7 ${x.rn}`, x.rr, max, "ref", `${Math.round(x.rr * 100)}%`),
      el("p", { class: "pm-tk-cap" }, `Share of ${many} with a blow-up ${LOW[x.k]} (the count beside each name)`),
      x.n ? el("dl", { class: "pm-tk-facts" }, [
        el("dt", {}, "Average blow-up"), el("dd", {}, [el("b", { class: "num" }, sgTxt(x.lost)), x.rn ? ` (${who}: ${sgTxt(x.refLost)})` : ""]),
        x.wl.length ? el("dt", {}, "Most of it from") : null, x.wl.length ? el("dd", {}, list(x.wl.map(([d, p]) => `${d} (${p}%)`))) : null]) : el("p", { class: "pm-tk-txt" }, `No blow-ups ${LOW[x.k]}.`),
      canP && x.n && x.ok.length && (x.kind === "much" || x.kind === "more") ? (() => { const b = el("button", { type: "button", class: "pm-addp pm-tk-add" }, "+ Practice"); b.addEventListener("click", () => dropPracticePop(S, x.bl, x.ok, null, { cat: x.k, title: `Practice \u00b7 ${NAME[x.k]}`, wl: `blow-ups ${x.n}`, kl: `other ${D.n - x.n}`, about: `Where their ${x.n} blow-up ${many} ${LOW[x.k]} lose the most against the other ${D.n - x.n}, strokes gained per round.` })); return b; })() : null]))]);
}
/* their best 20% against the rest, part by part, beside how much the player at the rank picked lifts in the same part (update 1678: was all players) */
function liftOf(units, k) { const by = units.map((rds) => ({ rds, v: partOf(rds) })).sort((a, b) => b.v - a.v), m = Math.max(1, Math.round(by.length * 0.2));
  const a = by.slice(0, m).flatMap((x) => x.rds), b = by.slice(m).flatMap((x) => x.rds); return partOf(a, k) - partOf(b, k); }
function popBest(S, D, ref, t) {
  const ev = !!S.eventMode, many = ev ? "events" : "rounds", mine = D.byV.map((x) => x.rds), cats0 = pickedCats(S), canP = practiceOpen(S.me.key), who = `#${t}`, fn = firstName(S);
  const m = Math.max(1, Math.round(mine.length * 0.2)), by = mine.map((rds) => ({ rds, v: partOf(rds) })).sort((a, b) => b.v - a.v), best = by.slice(0, m).flatMap((x) => x.rds), rest = by.slice(m).flatMap((x) => x.rds);
  const rows = cats0.map((k) => ({ k, me: liftOf(mine, k), us: liftOf(ref, k) })).map((x) => ({ ...x, d: x.me - x.us })).sort((a, b) => b.d - a.d);
  const max = Math.max(0.2, ...rows.flatMap((x) => [x.me, x.us]));
  takePop(S, `What their best ${many} do better`, "LOOK CLOSER \u00b7 BEST " + many.toUpperCase(), [el("p", { class: "pm-line" }, [`${fn}\u2019s best ${m} ${many} (top 20%) against their other ${mine.length - m}: how much better each part is. `, el("b", {}, refName(ref, t)), `: the same lift in their own best 20% against their rest. Only lift beyond ${who}\u2019s is really ${fn}\u2019s edge.`]),
    ...rows.map((x) => { const own = x.d > 0.15; return el("div", { class: "pm-tk-cat" }, [el("div", { class: "pm-tk-ct" }, [el("h4", {}, catLabel(S, x.k)), own ? tkTag("level", `${fn}: +${x.d.toFixed(2)}`) : x.d < -0.15 ? tkTag("mix", `Less than ${who}`) : tkTag("mix", `Like ${who}`)]),
      tkBar(fn, x.me, max, "good", sgTxt(x.me)), tkBar(who, x.us, max, "ref", sgTxt(x.us)),
      el("p", { class: "pm-tk-txt" }, own ? `${fn}\u2019s best ${many} are ${x.me.toFixed(2)} a round better ${LOW[x.k]} than the rest: ${x.d.toFixed(2)} more than ${who}\u2019s best ${many} lift.` : x.d < -0.15 ? `${fn}\u2019s best ${many} lift ${LOW[x.k]} less than ${who}\u2019s do.` : `${fn}\u2019s best ${many} lift ${LOW[x.k]} about as much as ${who}\u2019s.`),
      canP && own ? (() => { const b = el("button", { type: "button", class: "pm-addp pm-tk-add" }, "+ Practice"); b.addEventListener("click", () => dropPracticePop(S, rest, best, null, { cat: x.k, title: `Practice \u00b7 ${NAME[x.k]}`, wl: `other ${mine.length - m}`, kl: `best ${m}`, about: `Where their best ${m} ${many} gain the most ${LOW[x.k]} over the other ${mine.length - m}, strokes gained per round. Targets are their level in the best ${many}.` })); return b; })() : null]); }),
    el("p", { class: "pm-tk-warn" }, [el("b", {}, "Read with care: "), `everyone\u2019s best ${many} lean on a hot putter, so a big putting lift is normal.`])]);
}
/* each part's bad day (1 round in 10 is worse), normal day (the middle round) and good day (1 in 10 is better), against the player at the rank */
const PART_T = { bad: ["floor", "Bad days"], norm: ["level", "Normal days"], both: ["floor", "Bad and normal days"], low: ["mix", "Slightly behind"], aheadBad: ["mix", "Ahead, but bad days"], ok: ["fine", "Strength"] };
function popParts(S, D, ref, t) {
  const ev = !!S.eventMode, one = ev ? "event" : "round", many = ev ? "events" : "rounds", mine = D.byV.map((x) => x.rds), canP = practiceOpen(S.me.key), who = `#${t}`;
  const rows = pickedCats(S).map((k) => { const a = mine.map((rds) => partOf(rds, k)), b = ref.map((rds) => partOf(rds, k)), me = [q(a, 0.1), q(a, 0.5), q(a, 0.9)], gh = [q(b, 0.1), q(b, 0.5), q(b, 0.9)];
    const mean = a.reduce((s, v) => s + v, 0) / a.length - b.reduce((s, v) => s + v, 0) / b.length, fl = me[0] - gh[0], ty = me[1] - gh[1];
    /* (update 1677) ahead on average: a strength, unless the bad days still go clearly lower; behind: which kind of day is lower */
    const kind = mean >= 0 ? (fl < -0.2 ? "aheadBad" : "ok") : fl >= -0.05 && ty >= -0.05 ? "low" : fl < -0.2 && ty >= -0.1 ? "bad" : ty < -0.1 && fl >= -0.2 ? "norm" : fl < -0.2 && ty < -0.1 ? "both" : "low";
    return { k, me, gh, mean, kind }; }).sort((x, y) => x.mean - y.mean);
  const lo = Math.min(...rows.flatMap((x) => [x.me[0], x.gh[0]]), -0.5), hi = Math.max(...rows.flatMap((x) => [x.me[2], x.gh[2]]), 0.5), X = (v) => (((v - lo) / (hi - lo)) * 100).toFixed(1);
  const seen = new Set(rows.map((x) => x.kind)), behind = (x) => `${(-x.mean).toFixed(2)} strokes a ${one} behind ${who}`;
  const TXT = { bad: `normal days match ${who}, but the bad days go much lower: fewer blow-ups would close it.`, norm: `even a normal day is below ${who}\u2019s: raise the everyday level.`, both: `bad days and normal days are both lower.`, low: `a little behind ${who} on average, but close.`, aheadBad: `better than ${who} on average, but the bad days go clearly lower.`, ok: `as good as ${who} or better on average.` };
  const say = (x) => x.kind === "ok" ? `${(x.mean).toFixed(2)} strokes a ${one} ahead of ${who} on average.` : x.kind === "aheadBad" ? `${x.mean.toFixed(2)} strokes a ${one} ahead of ${who} on average, but their bad day is ${(x.gh[0] - x.me[0]).toFixed(2)} lower.` : x.kind === "bad" ? `Their normal day is like ${who}\u2019s, but their bad day is ${(x.gh[0] - x.me[0]).toFixed(2)} lower. ${behind(x)}.`
    : x.kind === "norm" ? `Their normal day is ${(x.gh[1] - x.me[1]).toFixed(2)} below ${who}\u2019s. ${behind(x)}.` : x.kind === "both" ? `Bad day ${(x.gh[0] - x.me[0]).toFixed(2)} lower and normal day ${(x.gh[1] - x.me[1]).toFixed(2)} lower than ${who}\u2019s. ${behind(x)}.`
    : `${x.mean < 0 ? behind(x) : `${x.mean.toFixed(2)} strokes a ${one} ahead of ${who}`}.`;
  /* the key's own small drawing: their bar (bad day to good day, a tick at the normal day) under the other player's thin one */
  const demo = el("div", { class: "pm-tk-trk demo" }, [el("span", { class: "rg gh", style: "left:18%;width:62%" }), el("span", { class: "md gh", style: "left:50%" }), el("span", { class: "rg me", style: "left:6%;width:70%" }), el("span", { class: "md", style: "left:44%" }),
    el("span", { class: "lb l" }, "bad day"), el("span", { class: "lb m" }, "normal day"), el("span", { class: "lb r" }, "good day")]);
  takePop(S, `Bad days or normal days?`, "LOOK CLOSER \u00b7 PART BY PART", [
    el("p", { class: "pm-line" }, [`For each part of the game, three kinds of ${one} for ${firstName(S)} against ${refName(ref, t)}, in strokes gained:`]),
    el("dl", { class: "pm-tk-facts defs" }, [el("dt", {}, "Bad day"), el("dd", {}, `only 1 ${one} in 10 is worse`), el("dt", {}, "Normal day"), el("dd", {}, `their middle ${one}`), el("dt", {}, "Good day"), el("dd", {}, `only 1 ${one} in 10 is better`)]),
    el("div", { class: "pm-tk-how" }, [el("p", { class: "pm-tk-how-h" }, "How to read the bars"), demo, el("p", { class: "pm-tk-cap" }, [el("b", {}, "Coloured bar"), `: ${firstName(S)}, from a bad day to a good day; the white tick is a normal day. `, el("b", {}, "Thin grey bar"), `: ${who}. Further right is better.`]),
      el("p", { class: "pm-tk-how-h sp" }, "What the labels mean"), ...Object.keys(PART_T).filter((k) => seen.has(k)).map((k) => el("div", { class: "pm-tk-how-r" }, [tkTag(...PART_T[k]), el("span", {}, TXT[k])]))]),
    ...rows.map((x) => el("div", { class: "pm-tk-cat" }, [el("div", { class: "pm-tk-ct" }, [el("h4", {}, catLabel(S, x.k)), tkTag(...PART_T[x.kind])]),
      el("div", { class: "pm-tk-trk" }, [el("span", { class: "ax" }), el("span", { class: "z", style: `left:${X(0)}%` }), el("span", { class: "rg gh", style: `left:${X(x.gh[0])}%;width:${(X(x.gh[2]) - X(x.gh[0])).toFixed(1)}%` }), el("span", { class: "md gh", style: `left:${X(x.gh[1])}%` }),
        el("span", { class: "rg me", style: `left:${X(x.me[0])}%;width:${(X(x.me[2]) - X(x.me[0])).toFixed(1)}%` }), el("span", { class: "md", style: `left:${X(x.me[1])}%` })]),
      el("div", { class: "pm-tk-nums num" }, ["Bad day", "Normal day", "Good day"].map((l, i) => el("span", {}, [el("small", {}, l), el("b", { class: x.me[i] < x.gh[i] - 0.2 ? "loss" : "" }, sgTxt(x.me[i])), el("small", {}, `${who}: ${sgTxt(x.gh[i])}`)]))),
      el("p", { class: "pm-tk-txt" }, say(x)),
      canP && x.kind !== "ok" ? (() => { const typ = x.me[1], b = el("button", { type: "button", class: "pm-addp pm-tk-add" }, "+ Practice");
        /* bad days: the rounds under halfway from their bad day to their normal day, against the rest; normal days: the rounds under the other player's normal day against those above */
        const cut = x.kind === "norm" ? x.gh[1] : (x.me[0] + typ) / 2, worse = mine.filter((rds) => partOf(rds, x.k) < cut), better = mine.filter((rds) => partOf(rds, x.k) >= cut);
        if (!worse.length || !better.length) return null;
        b.addEventListener("click", () => dropPracticePop(S, worse.flat(), better.flat(), null, { cat: x.k, title: `Practice \u00b7 ${NAME[x.k]}`, wl: `lower ${worse.length}`, kl: `other ${better.length}`, about: `Where their ${worse.length} lower ${many} ${LOW[x.k]} lose the most against the other ${better.length}, strokes gained per round.` })); return b; })() : null]))]);
}
// ======================== (update 1681) Player Stats in five pages: Overall, then one page for each part of the game ========================
// A tab row under the season pills; each tab shows its strokes gained a round. A part's tab narrows the page to that part (the
// same as picking it under Filters), so every section below follows it; the page then shows that part's own sections.
/* (update 1682) short names, as the Rankings page's category filters: TOTAL / OTT / APP / ARG / PUTT (the full name is the tooltip) */
export const PART_TABS = [["", "TOTAL", "Overall"], ["OTT", "OTT", "Off the tee"], ["APP", "APP", "Approach"], ["ARG", "ARG", "Around the green"], ["PUTT", "PUTT", "Putting"]];
export const partTab = (S) => (S.st.cats.length === 1 ? S.st.cats[0] : S.st.cats.length ? null : "");
/* switch page; when the row is stuck at the top (or a card below was tapped), the new page opens at its top */
export function goPart(S, k, toTop = false) {
  const row = document.querySelector(".pm-ptabs"), top = parseFloat(row?.style.getPropertyValue("--pt-top")) || 0, stuck = row ? row.getBoundingClientRect().top <= top + 1 : false;
  S.st.cats = k ? [k] : []; S.draw();
  /* where the row sits in the page when it isn't stuck: just under what comes before it (a stuck row's own place is the top) */
  if (toTop || stuck) setTimeout(() => { const r = document.querySelector(".pm-ptabs"); if (!r) return; const pv = r.previousElementSibling, at = pv ? pv.getBoundingClientRect().bottom : r.parentElement.getBoundingClientRect().top;
    window.scrollTo({ top: Math.max(0, window.scrollY + at - (parseFloat(r.style.getPropertyValue("--pt-top")) || 0)), behavior: "auto" }); }, 80);
}
/* the site's top bar stays at the top of a phone: the row sticks just under it */
function ptTop(row) { const rail = document.querySelector(".rail"); let b = 0;
  if (rail) { const cs = getComputedStyle(rail); if (cs.position === "fixed" || cs.position === "sticky") { const r = rail.getBoundingClientRect(), stuck = cs.position === "sticky" ? Math.max(r.top, parseFloat(cs.top) || 0) : r.top; if (r.height < 200) b = stuck + r.height; } }
  row.style.setProperty("--pt-top", `${Math.max(0, Math.round(b))}px`); }
export function partTabs(S, f, lead = null) { /* (update 1684) lead: the season and Filters pills, put in the same row on the left */
  if (!S.me || S.catsAvail.length < 2) return null;
  const mine = S.nz(applyFilters(S.me.rounds, { ...f, cats: [] })); if (!mine.length) return null;
  const have = new Set(S.catsAvail.map(([k]) => k)), cur = partTab(S);
  const set = el("div", { class: "pm-ptab-set", role: "group", "aria-label": "Part of the game" }, PART_TABS.filter(([k]) => !k || have.has(k)).map(([k, n, full]) => { const v = S.perRoundOf(mine, k || null), on = k === cur;
    const b = el("button", { type: "button", class: `pm-ptab${on ? " on" : ""}`, "aria-pressed": String(on), title: full, "aria-label": `${full}${v == null ? "" : `, ${sgTxt(v)}`}` }, [el("span", {}, n), v == null ? null : el("i", { class: `num ${v >= 0 ? "gain" : "loss"}` }, sgTxt(v))]);
    b.addEventListener("click", () => { if (!on) goPart(S, k); }); return b; }));
  if (lead) lead.classList.add("pm-ptab-lead");
  const row = el("nav", { class: "pm-ptabs", "aria-label": "Season, filters and part of the game" }, [lead, set]);
  requestAnimationFrame(() => { if (row.isConnected) ptTop(row); });
  if (!window.__ptTop) { window.__ptTop = true; const go = () => { const r = document.querySelector(".pm-ptabs"); if (r) ptTop(r); }; addEventListener("resize", go); addEventListener("scroll", go, { passive: true }); }
  return row;
}

// ======================== (update 1162; 1163: recommendations in order, each explained) Practice from What if? ========================
// "How this was worked out": a tap opens it
function howBox(lines) { return el("details", { class: "pm-how" }, [el("summary", {}, "How this was worked out"), ...lines.filter(Boolean).map((t) => el("p", {}, t))]); }

// ======================== (update 1167) The main card's chart: the rolling 12-round average, with what each level is worth ========================
// The line: strokes gained per round over the last 12 rounds (3 events on the DP World Tour), after each round. The bands: this
// selection's field: the #10 player's average (Top 10 pace), the #50 player's (Top 50) and the tour average (0 strokes gained).
/* (update 1241) a bar square at 0, rounded only at its far end */
const zbarD = (x, y, w, h, r, up) => { x = +x; y = +y; w = +w; h = +h; r = Math.max(0, Math.min(+r || 0, w / 2, h)); if (!r) return `M${x},${y}h${w}v${h}h${-w}Z`;
  return up ? `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`
    : `M${x},${y}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + w - r}Q${x + w},${y + h} ${x + w},${y + h - r}V${y}Z`; };
const SVGN = "http://www.w3.org/2000/svg";
const sv = (tag, at = {}, txt = null) => { const n = document.createElementNS(SVGN, tag); for (const [k, v] of Object.entries(at)) if (v != null) n.setAttribute(k, String(v)); if (txt != null) n.textContent = txt; return n; };
function rollChart(S, mine, slicedField, onTap, what = "SG: Total") {
  const ordered = [...mine].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const fu = formUnits(S, ordered), N = formN(S.eventMode); if (fu.length < 4) return null;
  const n = fu.length >= N + 3 ? N : Math.max(2, Math.min(N, Math.floor(fu.length / 2)));
  const pts = []; for (let i = n - 1; i < fu.length; i++) { const w = fu.slice(i - n + 1, i + 1).flat(), v = S.metric(w); if (v != null && Number.isFinite(v)) pts.push({ v, d: String(w.at(-1)?.date || "").slice(0, 10), ev: w.at(-1)?.event || "" }); }
  if (pts.length < 2) return null;
  /* (update 1234) a tap opens the average after each round (each event on the DP World Tour), the chart's own numbers */
  const tapOld = onTap; onTap = () => rollPopup(S, fu, n, what, tapOld);
  const vals = S.rankAmong(slicedField, S.me.key).vals || [], at = (k) => (vals.length >= k ? vals[k - 1].v : null);
  /* (update 1172) only the top 10 zone and the season line; their values and what they mean behind the header's info button */
  const bands = [[at(10), "Top 10 pace"]].filter(([v]) => v != null && Number.isFinite(v));
  const unit = S.eventMode ? "events" : "rounds";
  const season = S.metric(mine), hasSeason = season != null && Number.isFinite(season); /* (update 1171) the big number, as a line on the chart */
  /* (update 1169) no line under the chart; a tap anywhere on it opens every tournament (the old chart's pop-up) */
  const box = el("div", { class: `pm-roll${onTap ? " tap" : ""}`, role: onTap ? "button" : "img", tabindex: onTap ? "0" : null, title: onTap ? `The ${n}-${S.eventMode ? "event" : "round"} average after each ${S.eventMode ? "event" : "round"}` : null, "aria-label": `Rolling ${n}-${S.eventMode ? "event" : "round"} average, now ${sgTxt(pts.at(-1).v)} strokes gained per round${onTap ? `. Opens the average after each ${S.eventMode ? "event" : "round"}` : ""}` });
  if (onTap) { box.addEventListener("click", onTap); box.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onTap(); } }); }
  const mon = (d) => { const t = Date.parse(d); return Number.isFinite(t) ? new Date(t).toLocaleDateString(undefined, { month: "short", year: "2-digit", timeZone: "UTC" }) : ""; };
  const sel = pts.length - 1;
  /* (update 1182) a desktop's hero: the chart as tall as the left column (the number, rank, pills and PDF), less the chart's title */
  const deskH = () => { try { if (!matchMedia("(min-width: 900px)").matches) return 0; const hero = box.closest(".pm-hero"); if (!hero) return 0;
    const ks = [...hero.children].filter((k) => !k.contains(box) && k.getClientRects().length); if (!ks.length) return 0;
    const b = Math.max(...ks.map((k) => k.getBoundingClientRect().bottom));
    /* (update 1408) to the left column's last line, from the chart's own top (it took the title off a guess, 6px over, and the
       pinned-down PDF button's gap counted as the column's, so each redraw could only grow the card) */
    return Math.max(220, Math.round(b - box.getBoundingClientRect().top)); } catch { return 0; } };
  const draw = () => {
    /* (update 1168) the old chart's footprint: 160px tall (180 on a wide screen); the band names in their own margin on the right */
    const W = Math.max(260, Math.round(box.clientWidth || 320)), H = deskH() || (W > 640 ? 180 : 160), L = 26, Rt = 6, T = 8, B = H - 18;
    const all = [...pts.map((p) => p.v), ...bands.map(([v]) => v), ...(hasSeason ? [season] : [])], lo = Math.floor((Math.min(...all) - 0.15) * 2) / 2, hi = Math.ceil((Math.max(...all) + 0.15) * 2) / 2;
    const y = (v) => T + ((hi - v) / (hi - lo || 1)) * (B - T), x = (i) => L + (i / (pts.length - 1)) * (W - L - Rt);
    const s = sv("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: "pm-roll-svg" });
    const b10 = bands.find(([, t]) => t === "Top 10 pace")?.[0], b50 = bands.find(([, t]) => t === "Top 50")?.[0];
    if (b10 != null) s.append(sv("rect", { x: L, y: T, width: W - L - Rt, height: Math.max(0, y(b10) - T), class: "pm-band top" }));
    if (lo < 0) { const y0 = Math.max(T, Math.min(B, y(0))); s.append(sv("rect", { x: L, y: y0, width: W - L - Rt, height: Math.max(0, B - y0), class: "pm-band low" })); } /* (update 1181) red below 0 */
    const step = hi - lo > 3 ? 1 : 0.5; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) s.append(sv("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end", class: "pm-roll-t" }, `${v > 0 ? "+" : v < 0 ? "\u2212" : ""}${Math.abs(v) % 1 ? Math.abs(v).toFixed(1) : Math.abs(v)}`));
    bands.forEach(([v]) => s.append(sv("line", { x1: L, x2: W - Rt, y1: y(v), y2: y(v), class: "pm-band-l" })));
    if (hasSeason) s.append(sv("line", { x1: L, x2: W - Rt, y1: y(season), y2: y(season), class: "pm-season-l" }));
    s.append(sv("polyline", { points: pts.map((p, i) => `${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(" "), class: "pm-roll-line" }));
    const p = pts[sel], cx = x(sel), cy = y(p.v);
    s.append(sv("line", { x1: cx, x2: cx, y1: T, y2: B, class: "pm-roll-x" }), sv("circle", { cx, cy, r: 5, class: "pm-roll-dot" }));
    /* (update 1179) no "now" label at the line's end (the info button has it) */
    s.append(sv("text", { x: L, y: H - 3, class: "pm-roll-t" }, mon(pts[0].d)), sv("text", { x: W - Rt, y: H - 3, "text-anchor": "end", class: "pm-roll-t" }, mon(pts.at(-1).d)));
    box.replaceChildren(s);
  };
  watchSize(box, [box], () => draw()); requestAnimationFrame(draw);
  /* (update 1182) on a desktop the hero's left column sets the height: redrawn when it changes (fonts, pills) */
  { let lastH = 0; requestAnimationFrame(() => { const hero = box.closest(".pm-hero"); if (hero) watchSize(box, [...hero.children].filter((k) => !k.contains(box)), () => { const h = deskH(); if (h && Math.abs(h - lastH) > 2) { lastH = h; draw(); } }); }); }
  const one = S.eventMode ? "event" : "round", b10v = bands[0]?.[0];
  const key = el("div", { class: "pm-roll-key", hidden: true, id: `rk${Math.random().toString(36).slice(2, 8)}` }, [
    el("p", {}, [el("i", { class: "pm-rk-sw line" }), el("b", {}, `Gold line: ${sgTxt(pts.at(-1).v)} now. `), `The average of the last ${n} ${unit}, worked out again after each ${one}.`]),
    hasSeason ? el("p", {}, [el("i", { class: "pm-rk-sw season" }), el("b", {}, `Dashed line: ${sgTxt(season)}. `), "The season average (the big number above)."]) : null,
    b10v != null ? el("p", {}, [el("i", { class: "pm-rk-sw top" }), el("b", {}, `Green zone: ${sgTxt(b10v)} or better. `), "Top 10 pace: the season average of the #10 player in this selection."]) : null,
    el("p", {}, [el("i", { class: "pm-rk-sw low" }), el("b", {}, "Red zone: below 0. "), "Losing strokes to the tour average."]),
    el("p", { class: "pm-rk-tap" }, `Tap the chart for the ${n}-${one} average after each ${one}.`)]);
  const ib = el("button", { type: "button", class: "pm-roll-i", "aria-label": "What the chart shows", "aria-expanded": "false", "aria-controls": key.id }, "i");
  ib.addEventListener("click", () => { const on = key.hidden; key.hidden = !on; ib.setAttribute("aria-expanded", String(on)); ib.classList.toggle("on", on); });
  return el("div", { class: "pm-rollwrap" }, [el("div", { class: "pm-roll-head" }, [el("p", { class: "pm-kick pm-kick-m pm-roll-k" }, `Season Form \u2022 ${what} Rolling ${n}-${one[0].toUpperCase() + one.slice(1)} Avg`), ib]), key, box]);
}

/* (update 1235) too few rounds (events) for the rolling average: the chart's header and a line saying so, not a blank chart */
function rollEmpty(S, mine, onTap, what) {
  const ev = S.eventMode, one = ev ? "event" : "round", N = formN(ev), need = 4;
  const have = formUnits(S, [...mine].sort((a, b) => String(a.date).localeCompare(String(b.date)))).length;
  const more = onTap ? el("button", { type: "button", class: "pm-pill ghost pm-roll-none-b" }, ev ? "Every event" : "Every tournament") : null;
  more?.addEventListener("click", onTap);
  return el("div", { class: "pm-rollwrap" }, [
    el("div", { class: "pm-roll-head" }, el("p", { class: "pm-kick pm-kick-m pm-roll-k" }, `Season Form • ${what} Rolling ${N}-${one[0].toUpperCase() + one.slice(1)} Avg`)),
    el("div", { class: "pm-roll pm-roll-none" }, [
      el("p", {}, have < need ? `Not enough ${one}s yet for the chart: it needs at least ${need} ${one}s, and this selection has ${have}.` : `No rolling average for this selection.`),
      ev && have < need ? el("p", { class: "muted small" }, "The DP World Tour gives one number per event, so the chart averages events, not rounds.") : null,
      more])]);
}

/* (update 1234) the chart's pop-up: every round (event), newest first, with what it was worth and the rolling average after it */
function rollPopup(S, fu, n, what, allT) {
  const ev = S.eventMode, one = ev ? "event" : "round", One = ev ? "Event" : "Rd";
  const rows = fu.map((u, i) => ({ u, v: S.metric(u), avg: i >= n - 1 ? S.metric(fu.slice(i - n + 1, i + 1).flat()) : null, last: u.at(-1) })).reverse();
  const val = (v) => el("td", { class: `num ${S.isSG() ? S.signCls(v) : ""}` }, v == null || !Number.isFinite(v) ? "—" : S.fmtV(v));
  const ncol = ev ? 4 : 5;
  const table = el("table", { class: "plain rankings hero-tourn pm-rollpop-t" }, [
    el("thead", {}, el("tr", {}, [el("th", {}, "Date"), el("th", {}, "Tournament"), ev ? null : el("th", { class: "num" }, "Rd"),
      el("th", { class: "num" }, ev ? "Event Avg" : "Round"), el("th", { class: "num" }, `${n}-${One} Avg`)])),
    el("tbody", {}, rows.flatMap((x) => {
      const tr = el("tr", {}, [el("td", { class: "ht-date" }, S.dateTxt(x.last?.date)), el("td", { class: "ht-name" }, x.last?.event || "—"),
        ev ? null : el("td", { class: "num" }, x.last?.roundNo || "—"), val(x.v), val(x.avg)]);
      return S.isSG() && x.u.some((rd) => (rd.shots || []).some((y) => y.cat)) ? S.openRow(tr, ncol, () => S.sgBreakdown(x.u)) : [tr]; })),
  ]);
  const more = allT ? el("button", { type: "button", class: "pm-pill ghost pm-rollpop-all" }, "Every tournament") : null;
  more?.addEventListener("click", () => { table.closest(".gx-pop-overlay")?.querySelector(".gx-pop-x")?.click(); allT(); });
  S.popup(`${what} · Rolling ${n}-${one} avg`, S.me.label, `${fu.length} ${ev ? (fu.length === 1 ? "event" : "events") : S.rw(fu.length)} · newest first`, [
    el("div", { class: "table-scroll hero-tourn-scroll" }, table),
    el("p", { class: "muted small" }, `${n}-${One} Avg: the average of that ${one} and the ${n - 1} before it (— until there are ${n}).`),
    more], "Rolling average");
}

/* (update 1203) the pill menus and the season / Filters pill row, shared by a player's stats and the Rankings page */
export { pmSel }; /* (update 1333) moved to pmSel.js, so the shot map can use it without loading this page */
export function pmPageHead(S, opt = null, middle = null) {
  const st = S.st, open = () => { st.panelOpen = true; S.draw(); }, sel = pmSel;
  const yrsAll = [...new Set([...(opt?.year || []), ...st.year].map(String))].sort().reverse(), yCur = [...st.year].map(String).sort().join("+");
  const yOpts = [...yrsAll.map((y) => [y, y]), ...(st.year.length > 1 ? [[yCur, [...st.year].sort().join(" + ")]] : []), ["", "All years"]];
  const yearSel = sel("Season", "on", yOpts, yCur, (v) => { st.year = v ? v.split("+") : []; st.yearKept = []; S.draw(); });
  const fb = el("button", { type: "button", class: "pm-pill ghost" }, "Filters"); fb.addEventListener("click", open);
  return el("section", { class: "pm-page-head" }, [el("div", { class: "pm-pills" }, [yearSel, ...(Array.isArray(middle) ? middle : [middle]), fb].filter(Boolean))]); /* (update 1399: middle may be several pills) */
}
// ======================== (update 1163) The main card, as in the mock-up ========================
// Built around the old card's own parts (its chart, and its rank, form, rounds and finishes pop-ups), moved in.
/* (update 1248) the player's name, small and on one line, at the top of the hero: the first name, then the surname in the gold band
   (the same split as the Players page: "Si Woo | Kim", "Erik | van Rooyen", "Davis | Love III") */
function heroName(S) {
  const nm = String(S.me?.label || S.me?.name || S.picked?.label || S.picked?.name || "").trim();
  if (!nm) return null;
  const w = nm.split(/\s+/).filter(Boolean); let ne = w.length; while (ne > 1 && /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w[ne - 1])) ne--;
  let ni = ne - 1; { const pp = w.findIndex((x, j) => j >= 1 && j < ne - 1 && /^(van|von|der|den|de|da|di|du|la|le|del|dos|ter|mac)$/i.test(x)); if (pp >= 1) ni = ne >= 4 ? Math.max(1, pp - 1) : pp; }
  return el("p", { class: "pm-hero-name", title: nm }, ni > 0 ? [`${w.slice(0, ni).join(" ")} `, el("i", {}, w.slice(ni).join(" "))] : [el("i", {}, nm)]);
}
export function heroPremium(S, heroEl, mine, slicedField, opt = null) {
  if (!heroEl || !S.me || !mine?.length) return heroEl;
  const q = (sel) => heroEl.querySelector(sel), chips = [...heroEl.querySelectorAll(".hero-chip")];
  const rankChip = q(".rank-chip"), formChip = chips.find((b) => /^Form:/.test(b.textContent)), chart = q(".hero-chart"), foot = q(".hero-foot"), ins = q(".hero-insights");
  const st = S.st, open = () => { st.panelOpen = true; S.draw(); };
  /* (update 1165) no name block (the top bar names the player); the season is a drop-down; Filters opens the rest (update 1681: the part of the game is the tab row) */
  const pageHead = pmPageHead(S, opt); /* (update 1203: shared with the Rankings page) */
  const v = S.metric(mine), r = S.rankAmong(slicedField, S.me.key);
  const kick = `${st.cats.length ? st.cats.map((k) => [NAME[k] || k, ...distsOf(S, k)].join(" \u00b7 ")).join(" + ").toUpperCase() : "SG: TOTAL"} · PER ROUND`; /* (update 1225: the distances picked too) */
  const rk = S.showRanks && r.rank && r.of > 1 ? el("button", { type: "button", class: "pm-hero-rank", "aria-label": `Ranked ${S.ordinal(r.rank)} of ${r.of}. Show the rankings` }, [el("span", { class: "num" }, `#${r.rank}`), el("small", {}, `of ${r.of} players`)]) : null;
  rk?.addEventListener("click", () => rankChip ? rankChip.click() : S.rankPopup());
  /* (update 1182) the rank as a track under the number: the field from last (left) to #1 (right), the player's dot on it, the top 10 marked */
  const track = rk ? (() => { const of = r.of, top = Math.max(1, Math.round((100 * r.rank) / of));
    /* (update 1185) placed by the raw number, not the rank: the worst in the field at the left, the median player's number in
       the middle (yellow), the best at the right; so a close #2 and #3 sit close. The rank wears the colour under the dot. */
    const vs = (r.vals || []).map((x) => x.v), best = vs[0], worst = vs.at(-1), med = vs.length ? (vs.length % 2 ? vs[(vs.length - 1) / 2] : (vs[vs.length / 2 - 1] + vs[vs.length / 2]) / 2) : null;
    const sgn = best >= worst ? 1 : -1, g = (x) => sgn * x; /* (lower-is-better stats turned round, so right is always better) */
    const posOf = (x) => { if (x == null || best == null || best === worst) return ((of - r.rank) / Math.max(1, of - 1)) * 100;
      const gx = g(x), gw = g(worst), gm = g(med), gb = g(best), cl = (t) => Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0.5));
      return gx <= gm ? 50 * (gm === gw ? 1 : cl((gx - gw) / (gm - gw))) : 50 + 50 * (gb === gm ? 1 : cl((gx - gm) / (gb - gm))); };
    const at = posOf(v), pctl = ((of - r.rank) / Math.max(1, of - 1)) * 100; /* (update 1187) the player's percentile: their colour */
    const light = document.documentElement.dataset.theme === "light";
    /* (update 1188) five zones by percentile, with a short blend between them: red the bottom 10%, orange to 40%, yellow the
       middle 20%, yellow-green to the top 40%, green the top 10% */
    const Z = light ? { r: [200, 30, 30], o: [235, 110, 10], y: [222, 170, 0], yg: [125, 185, 25], g: [20, 150, 60] }
      : { r: [235, 55, 50], o: [255, 140, 30], y: [255, 205, 20], yg: [165, 220, 50], g: [48, 209, 88] };
    const stops = [[0, Z.r], [4, Z.r], [25, Z.o], [50, Z.y], [75, Z.yg], [96, Z.g], [100, Z.g]]; /* (update 1189: smooth, each colour at its zone's middle) */
    const colAt = (p) => { let i = 1; while (i < stops.length - 1 && p > stops[i][0]) i++; const [p0, c0] = stops[i - 1], [p1, c1] = stops[i], t = p1 === p0 ? 0 : Math.max(0, Math.min(1, (p - p0) / (p1 - p0)));
      return `rgb(${c0.map((c, j) => Math.round(c + (c1[j] - c) * t)).join(",")})`; };
    /* (update 1187) the bar's colours by percentile: each 5% of the field gets its colour where that player's number sits,
       so the colours bunch up where most players are and stretch out where few are */
    const grad = (() => { if (vs.length < 3 || best === worst) return null; const st = [];
      for (let p = 0; p <= 100; p += 2) { const i = Math.round((1 - p / 100) * (vs.length - 1)); st.push(`${colAt(p)} ${posOf(vs[i]).toFixed(1)}%`); }
      return `linear-gradient(90deg, ${st.join(", ")})`; })();
    const fmtM = (x) => (x == null ? "" : S.isSG() ? `${x > 0 ? "+" : x < 0 ? "\u2212" : ""}${Math.abs(x).toFixed(2)}` : S.fmtV(x));
    const b = el("button", { type: "button", class: "pm-rk", "aria-label": `Ranked ${S.ordinal(r.rank)} of ${of}, better than ${Math.floor(((of - r.rank) / Math.max(1, of - 1)) * 100)}% of them. Show the rankings` }, [
      el("span", { class: "pm-rk-h" }, [el("span", { class: "pm-rk-n num", style: `color:${colAt(grad ? pctl : at)}` }, `#${r.rank}`), el("span", { class: "pm-rk-of" }, `of ${of} players`), el("span", { class: "pm-rk-pct", style: `color:${colAt(grad ? pctl : at)}` }, `Better than ${Math.floor(pctl)}%`) /* (update 1188: in the rank's colour) */]),
      el("span", { class: "pm-rk-track", style: grad ? `background:${grad}` : null }, [el("span", { class: "pm-rk-m", style: `left:${at.toFixed(2)}%;box-shadow:0 0 0 2px ${colAt(grad ? pctl : at)}` }) /* (update 1186: the ring in the colour under it) */]),
      el("span", { class: "pm-rk-ax" }, best != null ? [el("span", {}, `Worst: ${fmtM(worst)}`), el("span", {}, `Median: ${fmtM(med)}`), el("span", {}, `Best: ${fmtM(best)}`)] : [el("span", {}, `#${of}`), el("span", {}, "#1")])]);
    b.addEventListener("click", () => rk.click()); return b; })() : null;
  // form: the last 12 rounds (3 events) against the 12 before, in the old chip's own word
  const ordered = [...mine].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const fu = formUnits(S, ordered), n = Math.min(formN(S.eventMode), Math.floor(fu.length / 2));
  let fp = null;
  if (formChip && n >= 1) { const a = S.metric(fu.slice(-2 * n, -n).flat()), b = S.metric(fu.slice(-n).flat()), d = b - a, word = (/Form:\s*([^·]+)/.exec(formChip.textContent)?.[1] || "").trim();
    const tone = Math.abs(d) < 0.05 ? "flat" : d > 0 ? "gain" : "loss";
    fp = el("button", { type: "button", class: `pm-form ${tone}` }, `${tone === "gain" ? "▲" : tone === "loss" ? "▼" : "●"} ${word || (tone === "gain" ? "Improving" : tone === "loss" ? "Sliding" : "Steady")} · ${sgTxt(d)} last ${n} ${S.eventMode ? "events" : "rounds"}`);
    fp.addEventListener("click", () => formChip.click()); }
  const card = el("section", { class: "pm-hero" }, [
    el("div", { class: "pm-hero-top" }, [el("div", {}, [heroName(S), el("p", { class: "pm-kick pm-kick-m" }, kick), el("div", { class: `pm-hero-v num ${v >= 0 ? "gain" : "loss"}` }, sgTxt(v))])]),
    track, fp,
    /* the old card's own pills, moved in: rounds, events, wins and top 10s, each still opening its pop-up */
    (() => { const keep = chips.filter((b) => b !== rankChip && b !== formChip).map((b) => {
      /* (update 1235) DP World Tour: the rounds count was a plain label, out of line with the pills; now a pill like them, opening the events */
      if (b.tagName !== "SPAN") return b;
      const evB = chips.find((x) => x.tagName === "BUTTON" && /\bEvents?$/.test(x.textContent.trim()));
      const nb = el("button", { type: "button", class: b.className, title: evB ? "Show every event" : null, disabled: !evB }, b.textContent);
      if (evB) nb.addEventListener("click", () => evB.click()); return nb; });
      /* (update 1684) a stat strip: each pill its number big and what it counts under it ("9" / "Top 10 in field"), so the longer
         labels fit side by side; each still opens its pop-up */
      keep.forEach((b) => { const m = /^([\d,]+)\u00d7?\s+(.+)$/.exec(b.textContent.trim()); if (!m) return;
        const lab = m[2].replace(/ in the field$/i, " in field"); b.replaceChildren(el("b", { class: "num" }, m[1]), el("span", {}, lab.charAt(0).toUpperCase() + lab.slice(1))); });
      return keep.length ? el("div", { class: "pm-hero-chips pm-stats", style: `--n:${keep.length}` }, keep) : null; })(),
    rollChart(S, mine, slicedField, chart ? () => chart.click() : null, st.cats.length ? `SG: ${st.cats.map((k) => catLabel(S, k)).join(" + ")}` : "SG: Total") || rollEmpty(S, mine, chart ? () => chart.click() : null, st.cats.length ? `SG: ${st.cats.map((k) => catLabel(S, k)).join(" + ")}` : "SG: Total"), el("div", { class: "pm-hero-foot" }, [ins, foot]),
  ]);
  return el("div", { class: "pm-hero-wrap" }, [pageHead, card, el("div", { class: "pm-hidden", hidden: true }, heroEl)]);
}

// (update 1165) the older sections below the new blocks (Elite Round Share, SG Trends by Product, Ability vs Consistency,
// Best & worst tournaments): tagged so the new look's styles reach them
// ======================== (update 1167) the four lower sections, in the new look ========================
const chips = (label, items, cur, onPick) => el("div", { class: "pm-chips", role: "group", "aria-label": label }, items.map(([v, l, off]) => {
  const on = v === cur, b = el("button", { type: "button", class: `pm-chip${on ? " on" : ""}`, "aria-pressed": String(on), disabled: !!off }, l);
  b.addEventListener("click", () => { if (!on) onPick(v); }); return b; }));
const roundsOnly = (rs) => (rs || []).filter((rd) => !rd.eventLevel);
const avg = (xs) => (xs.length ? xs.reduce((t, v) => t + v, 0) / xs.length : null);
// a chart drawn at the width it's given (and again when that changes)
function sized(cls, draw) { const box = el("div", { class: cls }); const go = () => { const W = Math.round(box.clientWidth || 300); if (W > 40) box.replaceChildren(draw(W)); };
  box.redraw = go; watchSize(box, [box], go); requestAnimationFrame(go); return box; }
/* (update 1184) a size watcher that stops itself once its chart has left the page (a redraw builds new ones; the old
   ones were never stopped, which can add up on a phone) */
function watchSize(box, targets, fn) { try { let seen = false; const ro = new ResizeObserver(() => {
  if (box.isConnected) { seen = true; fn(); } else if (seen) ro.disconnect(); });
  for (const t of targets) ro.observe(t); } catch { /* */ } }

// ---- (update 1255) Shot map: distance against lie, one stat at a time; a cell opens every stat from there ----
export function shotMapBlock(S, mine, f) {
  if (!S.me || !mine?.length) return null;
  const pop = (t, b, k) => import("./views/insightPages.js").then((m) => m.popup(t, b, k));
  /* (update 1263) each cell's small number is now their rank among the ranked players (same field as the other ranks) */
  let rankField = null;
  if (S.showRanks && f) { try { const { field } = cats(S, f); rankField = S.rankedField(field).filter((p) => p.key !== S.me.key).map((p) => p.rounds).filter((r) => r?.length); } catch { rankField = null; } }
  if (S.opts?.tourPool?.rounds?.length && (S.opts.entered || !rankField?.length)) rankField = S.opts.tourPool.rounds; /* (update 1434) entered rounds: ranked among the tour's players, as the tour's shot map */
  return shotMap({ sides: [{ name: S.me.label || S.me.name || "", tag: "", col: "var(--bx-band)", rounds: mine }], popup: pop, rankField, ordinal: S.ordinal, flip: true, only: partTab(S) || null, /* (update 1681) a part's page: that part only */ raw: !!S.opts?.entered || mine.every((r) => r.tour === "Practice") /* (update 1453: "Me": the values as bars, not ranks; (update 1454) and the Stats page's Practice tour, where the entered rounds join the tour file's dashboard without "entered") */, kick: "Shot map", title: "Every stat by distance and lie", cls: "pm-block pm-smap" }); /* (update 1265) lies down the side, distances across; full width */
}
// ---- SG trends by product: a bar a round / event / month / year; bars since the last change of product in gold ----
export function productBlock(S, mine) {
  if (!S.me || !mine?.length) return null;
  const st = S.st, cat = st.cats.length === 1 ? st.cats[0] : "";
  const ottBand = { Driver: /driver/i, "Non-Driver": /wood|hybrid|non.?driver|3w|5w/i, Irons: /iron/i };
  const prodOf = (s, kind) => (kind === "Balls" ? (s.ball ? `Ball|${s.ball}` : null) : s.gear || null);
  const fits = (s, kind) => { if (cat && s.cat !== cat) return false; if (kind === "Balls") return !!s.ball;
    if (cat === "OTT" && ottBand[kind]) return ottBand[kind].test(String(s.dist || "")) && !!s.gear;
    return !!s.gear && (S.PROD_KINDS[kind] || []).includes(gearInfo(s.gear).kind); };
  const kinds = (S.PROD_FOR[cat] || S.PROD_FOR[""]).filter((k) => mine.some((rd) => (rd.shots || []).some((s) => fits(s, k))));
  if (!kinds.includes(st.productKind)) st.productKind = kinds[0] || null;
  const kind = st.productKind, by = S.eventView ? "event" : "round"; /* (update 1179) always round by round (event by event where rounds aren't kept) */
  let rs = kind ? mine.map((rd) => ({ ...rd, shots: (rd.shots || []).filter((s) => fits(s, kind)) })).filter((rd) => rd.shots.length) : [];
  const noProd = !rs.length; if (noProd) rs = mine;
  const ordered = [...rs].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const keyOf = (rd, i) => { const d = String(rd.date || ""); return by === "round" ? `r${i}` : by === "year" ? d.slice(0, 4) : by === "month" ? d.slice(0, 7) : `${rd.event || d}|${d.slice(0, 4)}`; };
  const G = new Map(); ordered.forEach((rd, i) => { const k = keyOf(rd, i), g = G.get(k) || G.set(k, { k, rs: [], prods: new Map(), d: String(rd.date || "").slice(0, 10), ev: rd.event }).get(k); g.rs.push(rd);
    if (!noProd) for (const s of rd.shots) { const p = prodOf(s, kind); if (p) g.prods.set(p, (g.prods.get(p) || 0) + (s.w || 1)); } });
  const list = [...G.values()].map((g) => ({ ...g, v: noProd ? S.metric(g.rs) : g.rs.reduce((t, rd) => t + rd.shots.reduce((u, s) => u + (s.sg || 0), 0), 0) / g.rs.length, top: [...g.prods].sort((a, b) => b[1] - a[1])[0]?.[0] || null })).filter((g) => g.v != null && Number.isFinite(g.v));
  if (list.length < 2) return null;
  /* (update 1252) start the comparison later: tap a bar, "Start from here"; the bars before it fade and the table counts only
     the rounds from there (for this product type; "Show all" puts them back) */
  const trim = st.prodFrom && st.prodFrom.kind === kind ? st.prodFrom : null;
  const cutAt = trim ? Math.max(0, list.findIndex((g) => g.d >= trim.d)) : 0;
  const setFrom = (g) => { st.prodFrom = g ? { kind, d: g.d } : null; S.draw(); };
  /* (update 1276) and an end: "Ignore after" a bar leaves out everything later */
  const trimTo = st.prodTo && st.prodTo.kind === kind ? st.prodTo : null;
  let endAt = list.length - 1; if (trimTo) { const j = list.findIndex((g) => g.d > trimTo.d); endAt = j < 0 ? list.length - 1 : Math.max(cutAt, j - 1); }
  const setTo = (g) => { st.prodTo = g ? { kind, d: g.d } : null; S.draw(); };
  /* (update 1318) "Ignore this round": just that bar left out (faded, and out of the table); tap it again to bring it back */
  const rdId = (rd) => `${String(rd.date || "").slice(0, 10)}|${rd.event || ""}|${rd.roundNo ?? ""}|${rd.year ?? ""}`;
  const skipIds = new Set(st.prodSkip && st.prodSkip.kind === kind ? st.prodSkip.ids : []);
  const skipped = (g) => g.rs.length > 0 && g.rs.every((rd) => skipIds.has(rdId(rd)));
  const setSkip = (g, on) => { for (const rd of g.rs) on ? skipIds.add(rdId(rd)) : skipIds.delete(rdId(rd)); st.prodSkip = skipIds.size ? { kind, ids: [...skipIds] } : null; S.draw(); };
  const endD = (g) => g.rs.reduce((m, rd) => { const t = String(rd.date || "").slice(0, 10); return t > m ? t : m; }, g.d);
  const nameOf = (p) => { if (!p) return "No product recorded"; if (p.startsWith("Ball|")) return p.slice(5); const gi = gearInfo(p); return `${gi.brand} ${gi.model}`.trim() || p; };
  /* (update 1181) each model its own colour (the most used first), the key with an Edit button, the table under the chart */
  const used = new Map(); for (const g of list) for (const [p, n] of g.prods) used.set(p, (used.get(p) || 0) + n);
  const order = [...used].sort((a, b) => b[1] - a[1]).map(([p]) => p), PC = S.PROD_COLORS || ["#d4b483"];
  const colorOf = (p) => (p && order.includes(p) ? PC[order.indexOf(p) % PC.length] : "#8e8e93");
  const canEd = !noProd && canEditProducts(S), editOn = canEd && EDIT.on;
  const edKey = (g) => `${g.ev}|${String(g.rs[0]?.year || String(g.d).slice(0, 4))}`;
  const cur = noProd ? null : list.at(-1).top; let from = list.length; if (cur) { from = list.length - 1; while (from > 0 && (list[from - 1].top === cur || !list[from - 1].top)) from--; }
  const changed = cur && from > 0, word = { Driver: "driver", "Non-Driver": "woods", Irons: "irons", Wedges: "wedges", Putters: "putter", Balls: "ball" }[kind] || "product";
  const lab = (g) => (by === "round" ? `${shortD(g.d)}${g.rs[0]?.roundNo ? ` R${g.rs[0].roundNo}` : ""}` : by === "event" ? (g.ev || shortD(g.d)) : by === "month" ? mon(g.d) : g.d.slice(0, 4));
  const info = el("p", { class: "pm-drop-info pm-pt-info", "aria-live": "polite" }); /* (update 1185: no "Tap a bar" line) */
  let sel = -1;
  const fromBtn = (g) => { const b = el("button", { type: "button", class: "pm-pt-from" }, "Ignore before"); b.addEventListener("click", (e) => { e.stopPropagation(); setFrom(g); }); return b; };
  const oneBtn = (g) => { const off = skipped(g), b = el("button", { type: "button", class: "pm-pt-from" }, off ? `Bring back this ${by === "round" ? "round" : "event"}` : `Ignore this ${by === "round" ? "round" : "event"}`); b.addEventListener("click", (e) => { e.stopPropagation(); setSkip(g, !off); }); return b; };
  const toBtn = (g) => { const b = el("button", { type: "button", class: "pm-pt-from" }, "Ignore after"); b.addEventListener("click", (e) => { e.stopPropagation(); setTo(g); }); return b; };
  const say = (i) => { const g = list[i]; if (!g) { mount(info, noProd || cutAt > 0 || endAt < list.length - 1 ? null : el("span", { class: "pm-pt-hint" }, "Tap a bar to ignore what came before or after it")); return; }
    mount(info, [el("b", {}, lab(g)), ` · ${g.rs.length} ${g.rs.length === 1 ? "round" : "rounds"}: `, el("b", { class: g.v >= 0 ? "gain" : "loss" }, `${sgTxt(g.v)} per round`), noProd ? "" : ` · ${nameOf(g.top)}`, noProd || i === cutAt || i > endAt ? null : fromBtn(g), noProd || i === endAt || i < cutAt ? null : toBtn(g), noProd || i < cutAt || i > endAt ? null : oneBtn(g)]); };
  say(-1);
  const chart = sized("pm-pt", (W) => {
    const H = 230, T = 22, B = H - 22, mx = Math.max(0.5, ...list.map((g) => g.v)), mn = Math.min(0, ...list.map((g) => g.v)), y = (v) => T + ((mx - v) / (mx - mn || 1)) * (B - T); // (update 1468: taller, 150 → 230)
    const bw = W / list.length, s = sv("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
    s.append(sv("line", { x1: 0, x2: W, y1: y(0), y2: y(0), class: "pm-pt-0" }));
    /* (update 1468) the rolling average, as the PDF report's By Product: the last 12 rounds (3 events, event by event), over
       the bars in use (none ignored); drawn after the bars */
    const rollN = formN(by === "event"), rollPts = []; { const vals = []; const evs = [];
      list.forEach((g, i) => { if (i < cutAt || i > endAt || skipped(g)) return;
        if (by === "event") { evs.push(g); const w = evs.slice(-rollN), n = w.reduce((t, b) => t + b.rs.length, 0); rollPts.push([i, w.reduce((t, b) => t + b.v * b.rs.length, 0) / n]); }
        else { for (const rd of g.rs) vals.push(noProd ? g.v : rd.shots.reduce((u, x) => u + (x.sg || 0), 0)); const w = vals.slice(-rollN); rollPts.push([i, w.reduce((t, v) => t + v, 0) / w.length]); } }); }
    const rollEl = rollPts.length >= 2 ? sv("polyline", { points: rollPts.map(([i, v]) => `${((i + 0.5) * bw).toFixed(1)},${Math.max(T, Math.min(B, y(v))).toFixed(1)}`).join(" "), class: "pm-pt-roll", fill: "none" }) : null;
    const rollKey = rollEl ? sv("text", { x: 4, y: 13, class: "pm-pt-rollk" }, `\u2014 rolling average, last ${rollN} ${by === "event" ? "events" : "rounds"}`) : null;
    const bars = [];
    list.forEach((g, i) => { const gold = !noProd && (!cur || i >= from), r = sv("path", { d: zbarD((i * bw + Math.min(2, bw * 0.15)).toFixed(1), Math.min(y(g.v), y(0)).toFixed(1), Math.max(1, bw - Math.min(4, bw * 0.3)).toFixed(1), Math.max(1, Math.abs(y(g.v) - y(0))).toFixed(1), Math.min(3, bw / 4), g.v >= 0), class: `pm-pt-b${gold ? " now" : ""}${i === sel ? " on" : ""}${i < cutAt || i > endAt || skipped(g) ? " cut" : ""}`, style: noProd ? null : `fill:${colorOf(g.top)}` });
      bars.push(r); s.append(r);
      if (editOn) { const h = sv("rect", { x: (i * bw).toFixed(1), y: 0, width: bw.toFixed(1), height: H, fill: "transparent", class: "pm-hit" });
        h.addEventListener("click", () => { if (g.ev) { EDIT.ev = edKey(g); S.draw(); } }); s.append(h); } });
    if (rollEl) s.append(rollEl, rollKey);
    /* (update 1185) as Drop the worst rounds: tap anywhere on the chart, or hold and drag left and right, and the bar under the
       finger is picked as it moves; a double tap clears it */
    if (cutAt > 0) { const x = cutAt * bw; s.append(sv("rect", { x: 0, y: 0, width: x.toFixed(1), height: H - 4, class: "pm-pt-cutbg" }), sv("line", { x1: x.toFixed(1), x2: x.toFixed(1), y1: 0, y2: H - 4, class: "pm-pt-cutl" })); }
    if (endAt < list.length - 1) { const x = (endAt + 1) * bw; s.append(sv("rect", { x: x.toFixed(1), y: 0, width: (W - x).toFixed(1), height: H - 4, class: "pm-pt-cutbg" }), sv("line", { x1: x.toFixed(1), x2: x.toFixed(1), y1: 0, y2: H - 4, class: "pm-pt-cutl" })); }
    if (!editOn) { s.classList.add("pm-pt-svg"); let down = false, lastT = 0, lastI = -9;
      const at = (e) => { const b = s.getBoundingClientRect(); if (!b.width) return -1; return Math.max(0, Math.min(list.length - 1, Math.floor(((e.clientX - b.left) / b.width) * list.length))); };
      const pick = (i) => { if (i < 0 || i === sel) return; sel = i; bars.forEach((b, j) => b.classList.toggle("on", j === i)); say(i); };
      s.addEventListener("pointerdown", (e) => { const now = e.timeStamp || Date.now(), i0 = at(e);
        if (now - lastT < 350 && Math.abs(i0 - lastI) <= Math.max(2, Math.round(list.length / 25))) { lastT = 0; down = false; sel = -1; bars.forEach((b) => b.classList.remove("on")); say(-1); return; }
        lastT = now; lastI = i0; down = true; try { s.setPointerCapture(e.pointerId); } catch { /* */ } pick(i0); });
      s.addEventListener("pointermove", (e) => { if (down) pick(at(e)); });
      const up = () => { down = false; }; s.addEventListener("pointerup", up); s.addEventListener("pointercancel", up); s.addEventListener("lostpointercapture", up); }
    return s; });
  /* (update 1179) the product picker as the Equipment page's toggle, on one line; no Round / Event / Month / Year row */
  const kindChips = kinds.length > 1 ? el("div", { class: "seg pm-seg pm-kinds", role: "group", "aria-label": "Product" }, kinds.map((k) => { const on = k === kind, b = el("button", { type: "button", class: `seg-btn${on ? " on" : ""}`, "aria-pressed": String(on) }, k); b.addEventListener("click", () => { if (!on) { st.productKind = k; S.draw(); } }); return b; })) : null;
  const edBtn = canEd ? (() => { const b = el("button", { type: "button", class: `pm-pt-edit${editOn ? " on" : ""}`, "aria-pressed": String(editOn) }, editOn ? "Done" : "\u270E Edit"); b.addEventListener("click", () => { EDIT.on = !EDIT.on; EDIT.ev = null; S.draw(); }); return b; })() : null;
  const note = noProd ? el("p", { class: "pm-foot" }, "No product recorded on these rounds, so every bar is grey. Products come from Enter New Round (with WITB) or a club column in an uploaded file.")
    : el("div", { class: "pm-pt-key" }, [...order.map((p) => el("span", { class: "pm-pt-k" }, [el("i", { class: "k", style: `background:${colorOf(p)}` }), nameOf(p)])), edBtn]);
  let editBox = null;
  if (editOn) { const pick = EDIT.ev ? list.filter((g) => g.ev && edKey(g) === EDIT.ev) : [];
    if (pick.length) { const prods = new Map(); for (const g of pick) for (const [p, n] of g.prods) prods.set(p, (prods.get(p) || 0) + n);
      const yr = EDIT.ev.split("|").at(-1), edits = (S.productEditsOf?.(S.me.key) || []).filter((e) => e.pk === kind);
      editBox = productEditPanel(S, { kind, g: { event: pick[0].ev, year: yr, prods, label: `${pick[0].ev} ${yr}` }, order, nameOf, colorOf, edits }); }
    else editBox = el("p", { class: "pe-hint" }, "Editing: tap a bar to change that tournament\u2019s product."); }
  const cutEnd = endAt < list.length - 1, lastD = cutEnd ? endD(list[endAt]) : null;
  const kept = cutAt > 0 || cutEnd || skipIds.size ? mine.filter((rd) => { const t = String(rd.date || "").slice(0, 10); return (cutAt <= 0 || t >= list[cutAt].d) && (!cutEnd || t <= lastD) && !skipIds.has(rdId(rd)); }) : mine;
  const table = noProd ? null : prodTable(kept, kind, order, colorOf, nameOf);
  const unitN = (k) => `${k} ${by === "round" ? (k === 1 ? "round" : "rounds") : (k === 1 ? "event" : "events")}`, after = list.length - 1 - endAt;
  const nSkip = list.filter((g, i) => i >= cutAt && i <= endAt && skipped(g)).length;
  const trimBar = cutAt > 0 || cutEnd || nSkip ? el("div", { class: "pm-pt-trim" }, [el("span", {}, ["Comparing ", el("b", {}, cutAt > 0 && cutEnd ? `${lab(list[cutAt])} to ${lab(list[endAt])}` : cutAt > 0 ? `from ${lab(list[cutAt])}` : cutEnd ? `up to ${lab(list[endAt])}` : "every round"),
      ` · ${[[cutAt > 0 ? `${unitN(cutAt)} before` : "", cutEnd ? `${unitN(after)} after` : ""].filter(Boolean).join(" and ").replace(/(.+)$/, "$1 left out"), nSkip ? `${unitN(nSkip)} ignored` : ""].filter(Boolean).join(", ")}`]),
    (() => { const b = el("button", { type: "button", class: "pm-pt-from" }, "Show all"); b.addEventListener("click", () => { st.prodFrom = null; st.prodTo = null; st.prodSkip = null; S.draw(); }); return b; })()]) : null;
  return el("section", { class: "pm-block pm-prod" }, [head(`SG TRENDS · BY PRODUCT${kind ? ` · ${kind.toUpperCase()}` : ""}`, null), kindChips, chart, note, editOn ? null : info, trimBar, editBox, table]);
}
const mon = (d) => { const t = Date.parse(String(d).length === 7 ? `${d}-15` : d); return Number.isFinite(t) ? new Date(t).toLocaleDateString(undefined, { month: "short", year: "2-digit", timeZone: "UTC" }) : String(d); };

// ---- Ability vs consistency: the top 20 by average (and this player), average across, steadiness up ----
export function steadyBlock(S, slicedField) {
  if (!S.me) return null;
  const cat = S.st.cats.length === 1 ? S.st.cats[0] : null;
  const pts = S.rankedField(slicedField).map((p) => { const vs = roundsOnly(p.rounds).map((rd) => S.perRoundOf([rd], cat)).filter((v) => v != null && Number.isFinite(v));
    return vs.length >= 8 ? { p, x: avg(vs), y: S.sdOf(vs) } : null; }).filter((o) => o && o.y != null).sort((a, b) => b.x - a.x);
  const me = pts.find((o) => o.p.key === S.me.key); if (!me || pts.length < 6) return null;
  const top = pts.slice(0, 100), inTop = top.includes(me), shown = inTop ? top : [...top, me], others = top.filter((o) => o !== me);
  const med = (xs) => { const a = [...xs].sort((u, v) => u - v); return a.length ? a[Math.floor(a.length / 2)] : 0; };
  const mx = med(top.map((o) => o.x)), my = med(top.map((o) => o.y)), steadier = others.filter((o) => o.y > me.y).length;
  void steadier; /* (update 1193) the line above the chart is just "vs Top 100" */
  const info = el("p", { class: "pm-drop-info", "aria-live": "polite" }, `Swing of ±${me.y.toFixed(2)} per round against the top 100's typical ±${my.toFixed(2)}. Tap a dot.`);
  const nm = (o) => (o.p.label || o.p.name || "").split(/\s+/).at(-1);
  let pick = null; /* (update 1181) the tapped dot: white with a black ring, drawn on top */
  /* (update 1329) the chart fills the card's height (as tall as the card beside it), with values on both axes */
  const chart = el("div", { class: "pm-sc pm-sc-fill" });
  const drawSc = (W, Hbox) => {
    const H = Math.round(Math.max(200, Hbox || Math.min(230, W * 0.55))), L = 40, Rt = 10, T = 22, B = H - 34;
    const xs = shown.map((o) => o.x), ys = shown.map((o) => o.y);
    const nice = (lo, hi, n) => { const raw = (hi - lo || 1) / n, m = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 2.5, 5, 10].map((k) => k * m).find((k) => k >= raw) || raw; return st; };
    const sx = nice(Math.min(...xs), Math.max(...xs), Math.max(3, Math.round(W / 110))), sy = nice(Math.min(...ys), Math.max(...ys), Math.max(3, Math.round(H / 60)));
    const x0 = Math.floor(Math.min(...xs) / sx) * sx, x1 = Math.ceil(Math.max(...xs) / sx) * sx, y0 = Math.floor(Math.min(...ys) / sy) * sy, y1 = Math.ceil(Math.max(...ys) / sy) * sy;
    const X = (v) => L + ((v - x0) / (x1 - x0 || 1)) * (W - L - Rt), Y = (v) => T + ((v - y0) / (y1 - y0 || 1)) * (B - T);
    const s = sv("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
    const dp = (st) => (st >= 1 ? 0 : st >= 0.1 ? 1 : 2);
    for (let v = x0; v <= x1 + 1e-9; v += sx) { const xx = X(v); s.append(sv("line", { x1: xx, x2: xx, y1: T, y2: B, class: "pm-sc-grid" }), sv("text", { x: xx, y: B + 14, "text-anchor": "middle", class: "pm-sc-ax" }, `${v > 1e-9 ? "+" : v < -1e-9 ? "\u2212" : ""}${Math.abs(v).toFixed(dp(sx))}`)); }
    for (let v = y0; v <= y1 + 1e-9; v += sy) { const yy = Y(v); s.append(sv("line", { x1: L, x2: W - Rt, y1: yy, y2: yy, class: "pm-sc-grid" }), sv("text", { x: L - 6, y: yy + 3.5, "text-anchor": "end", class: "pm-sc-ax" }, `\u00b1${v.toFixed(dp(sy))}`)); }
    s.append(sv("line", { x1: X(mx), x2: X(mx), y1: T, y2: B, class: "pm-sc-q" }), sv("line", { x1: L, x2: W - Rt, y1: Y(my), y2: Y(my), class: "pm-sc-q" }),
      sv("text", { x: L, y: 12, class: "pm-roll-t" }, "\u2191 Steadier (lower round-to-round swings)"), sv("text", { x: W - Rt, y: H - 2, "text-anchor": "end", class: "pm-roll-t" }, "Better (Higher SG per round) \u2192"));
    const hits = [];
    shown.filter((o) => o !== me).forEach((o) => { const c = sv("circle", { cx: X(o.x), cy: Y(o.y), r: 4, class: "pm-sc-d" }), h = sv("circle", { cx: X(o.x), cy: Y(o.y), r: 12, fill: "transparent", class: "pm-hit" });
      h.addEventListener("click", () => { pick = o; mount(info, [el("b", {}, o.p.label || ""), `: ${sgTxt(o.x)} per round, swing ±${o.y.toFixed(2)}`]); chart.redraw(); }); s.append(c); hits.push(h); });
    if (pick && pick !== me) s.append(sv("circle", { cx: X(pick.x), cy: Y(pick.y), r: 6, class: "pm-sc-pick" }));
    const cx = X(me.x), cy = Y(me.y), right = cx > W * 0.65;
    /* (update 1193) the player's own dot can be tapped too (its target drawn last, on top) */
    const mh = sv("circle", { cx, cy, r: 14, fill: "transparent", class: "pm-hit" });
    mh.addEventListener("click", () => { pick = me; mount(info, [el("b", {}, me.p.label || ""), `: ${sgTxt(me.x)} per round, swing \u00b1${me.y.toFixed(2)} (the top 100's typical \u00b1${my.toFixed(2)})`]); chart.redraw(); });
    s.append(sv("circle", { cx, cy, r: 6.5, class: `pm-sc-me${pick === me ? " on" : ""}` }), sv("text", { x: right ? cx - 10 : cx + 10, y: cy + 4, "text-anchor": right ? "end" : "start", class: "pm-roll-v" }, nm(me)), ...hits, mh);
    return s; };
  { const go = () => { const W = Math.round(chart.clientWidth || 300); if (W > 40) chart.replaceChildren(drawSc(W, chart.clientHeight)); };
    chart.redraw = go; watchSize(chart, [chart], go); requestAnimationFrame(go); }
  return el("section", { class: "pm-block pm-steady" }, [head(`ABILITY vs CONSISTENCY (SG: ${cat ? NAME[cat] || cat : "Total"})`, null) /* (update 1326: which strokes gained) */, el("p", { class: "pm-sc-line" }, ["vs Top 100", el("br"), `(avg ability: ${sgTxt(avg(top.map((o) => o.x)))} SG/Rnd & avg consistency: \u00b1${avg(top.map((o) => o.y)).toFixed(2)} SG/Rnd)`]), /* (update 1198: the averages on a line of their own) */ /* (update 1194: the axes\u2019 averages) */ chart, info,
    howBox([`Each dot is one of the 100 best players by average in this selection${inTop ? "" : `, plus ${S.me.label || "this player"}`}, with 8 or more rounds.`, "Across: strokes gained per round. Up: steadier (a smaller round-to-round swing, the standard deviation of their rounds). The lines are the top 100's middle values."])]);
}

// ---- Best & worst tournaments: the best 3 and worst 3 weeks (every one behind a button) ----
export function bestWorstBlock(S, mine) {
  if (!S.me) return null;
  const yrOf = (rd) => String(rd.year || String(rd.date || "").slice(0, 4)), evN = (e) => String(e || "").replace(/\s+\d{4}$/, "").trim();
  const ckey = (c) => String(c || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w && !["golf", "club", "course", "links", "gc", "cc", "country", "the", "and", "resort"].includes(w)).join(" ");
  const ev = new Map(); for (const rd of mine || []) { if (!rd.event) continue; const k = `${evN(rd.event)}|${ckey(rd.course)}`;
    const e = ev.get(k) || ev.set(k, { key: k, name: evN(rd.event), course: rd.course || null, rs: [], yrs: new Set(), last: null }).get(k); e.rs.push(rd); e.yrs.add(yrOf(rd)); if (!e.course && rd.course) e.course = rd.course;
    const yk = `${rd.event}|${yrOf(rd)}`; if (!e.last || yrOf(rd) > e.last.split("|").at(-1)) e.last = yk; }
  const rows = [...ev.values()].map((e) => ({ ...e, tot: S.metric(e.rs) })).filter((e) => e.tot != null && Number.isFinite(e.tot)).sort((a, b) => b.tot - a.tot);
  const full = (e) => e.rs.length >= 2 || e.rs.some((r) => r.eventLevel), counted0 = rows.filter(full); if (counted0.length < 4) return null;
  const k3 = Math.min(3, Math.floor(counted0.length / 2)), all = !!S.st.bwAll;
  /* (update 1356) sorted by any strokes-gained column (a tap on its heading): the best and worst by that column; the
     Details comparison stays on the total (which part of the game drives the good weeks) */
  const pcs0 = pickedCats(S).length > 1 ? pickedCats(S) : [], sk = pcs0.includes(S.st.bwSort) ? S.st.bwSort : null;
  const valOf = (r) => (sk ? S.perRoundOf(r.rs, sk) : r.tot), okV = (v) => v != null && Number.isFinite(v);
  if (sk) rows.sort((a, b) => (okV(valOf(b)) ? valOf(b) : -Infinity) - (okV(valOf(a)) ? valOf(a) : -Infinity) || b.tot - a.tot);
  const counted = rows.filter((r) => full(r) && okV(valOf(r))), top = counted.slice(0, k3), bot = counted.length >= 2 * k3 ? counted.slice(-k3) : [];
  const topT = counted0.slice(0, k3), botT = counted0.slice(-k3);
  const list = all ? rows : [...top, ...bot];
  const yrsT = (e) => { const y = [...e.yrs].sort(); return y.length === 1 ? y[0] : `${y[0]}–${y.at(-1).slice(2)}`; };
  /* (update 1169) a tap opens the tournament in a pop-up: Tournament Results' own view of it (the latest year; the others a tap away) */
  const open = (r) => { const ks = [...new Set(r.rs.map((rd) => `${rd.event}|${yrOf(rd)}`))].sort((a, b) => b.split("|").at(-1).localeCompare(a.split("|").at(-1))); evPopup(S, ks.length ? ks : [r.last || r.key], r.name); };
  const finT = (f) => (!f ? "—" : f === "Won" ? "WIN" : f);
  /* (update 1276) on a computer: each part of the game's strokes gained a round, after the total */
  const CAB = { OTT: "OTT", APP: "APP", ARG: "ARG", PUTT: "PUTT" }, pcs = pcs0;
  const tr = (r) => { const f = officialBest(S, r), row = el("tr", { class: `pm-bw-r${top.includes(r) ? " top" : bot.includes(r) ? " bot" : ""}`, tabindex: "0", title: `Open ${r.name}` }, [
    el("td", { class: `num b ${r.tot >= 0 ? "gain" : "loss"}` }, sgTxt(r.tot)), ...pcs.map((k) => { const v = S.perRoundOf(r.rs, k); return el("td", { class: `${k === sk ? "" : "pm-bw-c "}pm-bw-k num ${v == null ? "" : Math.round(v * 100) >= 0 ? "gain" : "loss"}` }, sgTxt(v)); }), el("td", { class: "pm-bw-n" }, [el("b", {}, r.name), el("small", {}, [r.course, yrsT(r)].filter(Boolean).join(" · "))]),
    el("td", { class: "pm-bw-c" }, r.course || "—"), el("td", { class: "pm-bw-c num" }, yrsT(r)), el("td", { class: "num" }, String(r.rs.length)), el("td", { class: `num pm-bw-f${f === "Won" ? " win" : f === "MC" ? " mc" : ""}` }, finT(f))]);
    row.addEventListener("click", () => open(r)); row.addEventListener("keydown", (e) => { if (e.key === "Enter") open(r); }); return row; };
  const body = all ? list.map(tr) : [...top.map(tr), el("tr", { class: "pm-bw-gap" }, el("td", { colspan: String(6 + pcs.length) }, "⋯")), ...bot.map(tr)];
  const cmp = pickedCats(S).length < 2 ? [] : pickedCats(S).map((k) => { const a = avg(topT.map((r) => S.perRoundOf(r.rs, k) ?? 0)) ?? 0, b = avg(botT.map((r) => S.perRoundOf(r.rs, k) ?? 0)) ?? 0; return { k, a, b, d: a - b }; }).sort((x, y) => y.d - x.d);
  const lead = (() => { const c = cmp[0];
    return c ? el("p", { class: "pm-sc-line" }, [el("b", {}, `${NAME[c.k]} separates the good weeks from the bad` /* (update 1569: "drives" read as driving) */), `: ${sgTxt(c.d)} per round better in the best ${k3} than the worst ${k3}.`]) : null; })();
  /* (update 1209) why: each part of the game, the worst weeks (hollow) to the best (filled), biggest difference first */
  const why = cmp.length ? (() => { const vs = cmp.flatMap((c) => [c.a, c.b]), lo = Math.min(0, ...vs), hi = Math.max(0, ...vs), pd = (hi - lo) * 0.06 || 0.05, L0 = lo - pd, sp = hi + pd - L0 || 1, pos = (v) => `${(((v - L0) / sp) * 100).toFixed(1)}%`;
    return el("div", { class: "pm-bw-why" }, [el("div", { class: "pm-key" }, [el("span", { class: "pm-kv" }, [el("span", { class: "pm-dot" }), ` Best ${k3}`]), el("span", { class: "pm-kv" }, [el("span", { class: "pm-dot hollow" }), ` Worst ${k3}`]), el("span", { class: "pm-kv muted" }, "Strokes gained per round")]),
      el("div", { class: "pm-dbl-list" }, cmp.map((c, i) => { const t = Math.abs(c.d) < 0.05 ? "flat" : c.d > 0 ? "gain" : "loss", l = Math.min(c.a, c.b), r = Math.max(c.a, c.b);
        return el("div", { class: `pm-dbl${i === 0 ? " lead" : ""}`, "aria-label": `${NAME[c.k]}: best ${k3} ${sgTxt(c.a)}, worst ${k3} ${sgTxt(c.b)}, difference ${sgTxt(c.d)}` }, [
          el("div", { class: "pm-cat-top" }, [el("span", { class: "pm-cat-name" }, NAME[c.k]), el("span", { class: `num pm-chg ${t}` }, t === "flat" ? `● ${sgTxt(c.d)}` : `${t === "gain" ? "▲" : "▼"} ${sgTxt(c.d)}`)]),
          el("div", { class: "pm-track", "aria-hidden": "true" }, [lo < 0 ? el("span", { class: "pm-zero", style: `left:${pos(0)}` }) : null, el("span", { class: `pm-span ${t}`, style: `left:${pos(l)};width:calc(${pos(r)} - ${pos(l)})` }), el("span", { class: "pm-dot hollow", style: `left:${pos(c.b)}` }), el("span", { class: `pm-dot ${t}`, style: `left:${pos(c.a)}` }),
            t !== "flat" ? el("span", { class: "pm-arwbox", style: `left:${pos(l)};width:calc(${pos(r)} - ${pos(l)})` }, el("span", { class: `pm-arw ${c.a > c.b ? "r" : "l"} ${t}` })) : null]),
          el("div", { class: "pm-cat-sub num" }, `Worst ${k3} ${sgTxt(c.b)} → best ${k3} ${sgTxt(c.a)}`)]); }))]); })() : null;
  /* (update 1179) how that line is worked out: each part of the game in the best weeks against the worst */
  const how = cmp.length ? el("details", { class: "pm-how" }, [el("summary", {}, "How this was worked out"),
    el("p", {}, `For each part of the game: the average of its strokes gained per round in each of the best ${k3} tournaments (by SG a round), against the same for the worst ${k3}. The part with the biggest difference is what separates the good weeks from the bad.`),
    el("p", {}, `Each tournament counts the same (an average of its rounds), so a 4-round week doesn't outweigh a missed cut. Weeks with one round on record aren't in the best or worst.`)]) : null;
  const btn = el("button", { type: "button", class: "pm-link pm-ks-all" }, all ? `Show only the best and worst ${k3}` : `Show all ${rows.length} tournaments`); btn.addEventListener("click", () => { S.st.bwAll = !all; S.draw(); });
  /* (update 1233) the tournaments first; under them the one line on what drives the good weeks, and the part-by-part
     chart (and how it's worked out) in a pop-up behind Details */
  const det = why ? el("button", { type: "button", class: "pm-pill ghost pm-bw-det" }, "Details") : null;
  det?.addEventListener("click", () => bwPopup(`Best ${k3} against worst ${k3}`, [lead?.cloneNode(true), why, how].filter(Boolean)));
  const leadRow = lead ? el("div", { class: "pm-bw-lead" }, [lead, det]) : null;
  return el("section", { class: "pm-block pm-bw" }, [head("BEST & WORST TOURNAMENTS", null),
    el("div", { class: "pm-bw-scroll" }, el("table", { class: "pm-bw-t" }, [el("thead", {}, el("tr", {}, [["SG a round", "num", "*"], ...pcs.map((k) => [CAB[k] || k, `${k === sk ? "" : "pm-bw-c "}pm-bw-k num`, k]), /* (the column sorted by shows on a phone too) */ ["Tournament", ""], ["Course", "pm-bw-c"], ["Years", "pm-bw-c num"], ["Rounds", "num"], ["Finish", "num"]].map(([t, c, sv]) => {
      if (!sv || !pcs.length) return el("th", { class: c }, t);
      const on = (sv === "*" ? null : sv) === sk, b = el("button", { type: "button", class: `pm-bw-sort${on ? " on" : ""}`, "aria-pressed": String(on), title: `Sort by ${sv === "*" ? "SG a round" : NAME[sv] || t}` }, t);
      b.addEventListener("click", (e) => { e.stopPropagation(); S.st.bwSort = sv === "*" ? null : sv; S.draw(); });
      return el("th", { class: c, "aria-sort": on ? "descending" : "none" }, b); }))), el("tbody", {}, body)])),
    pcs.length ? el("div", { class: "pm-pills pm-bw-sortdd" }, [pmSel("Sort by", "pm-bw-dd", [["*", "Sort: SG a round"], ...pcs.map((k) => [k, `Sort: ${NAME[k]}`])], sk || "*", (v) => { S.st.bwSort = v === "*" ? null : v; S.draw(); })]) : null, /* (update 1356: on a phone, where the part-of-the-game headings aren't shown) */
    btn, leadRow /* (update 1684) no note underneath */]);
}
// (update 1233) Best & worst tournaments' Details: each part of the game, worst weeks to best, over the page (the tournament pop-up's frame)
/* (update 1620) Splits: the player's numbers by round of the tournament (R1-R4) and by (update 1650: no By par)
   how many weeks in a row they've played (the first week back after a week or more off, a 2nd week in a row, 3rd or more):
   strokes gained a round in total and in each part of the game, and birdie % and bogey % (birdie or better, bogey or worse,
   from the round's own counts or percentages in the stats file) */
export function splitsBlock(S, mine) {
  if (!S.me) return null;
  const rs0 = roundsOnly(mine || []).filter((rd) => rd.shots?.length);
  if (rs0.length < 6) return null;
  const parts = pickedCats(S), num = (v) => (v != null && Number.isFinite(+v) ? +v : null);
  const obsOf = (rd, keys) => (rd.obs || []).filter((o) => keys.includes(o.k) && !o.dist);
  /* a round's birdie or better and bogey or worse shares of its holes: its counts (÷ 18) where the file has them, else its % */
  const share = (rd, kind) => {
    const cnt = obsOf(rd, kind === "b" ? ["birdiesRd", "eagles"] : ["bogeysRd", "dblBogeysRd"]);
    if (cnt.length) { const t = cnt.reduce((x, o) => x + (num(o.v) || 0), 0); return t / 18; }
    const pc = obsOf(rd, [kind === "b" ? "birdie" : "bogey"]).map((o) => num(o.v)).filter((v) => v != null);
    return pc.length ? pc.reduce((x, v) => x + v, 0) / pc.length / (pc.some((v) => v > 1) ? 100 : 1) : null; };
  const mean = (a) => { const v = a.filter((x) => x != null); return v.length ? v.reduce((t, x) => t + x, 0) / v.length : null; };
  const rowOf = (label, rs) => (!rs.length ? null : { label, n: rs.length, tot: S.perRoundOf(rs), cat: Object.fromEntries(parts.map((c) => [c, S.perRoundOf(rs, c)])), b: mean(rs.map((rd) => share(rd, "b"))), g: mean(rs.map((rd) => share(rd, "g"))), avg: null });
  const groups = [];
  /* by round of the tournament */
  const byR = [1, 2, 3, 4].map((r) => rowOf(`Round ${r}`, rs0.filter((rd) => Number(rd.roundNo) === r))).filter((x) => x && x.n >= 2);
  if (byR.length >= 2) groups.push({ t: "By round", rows: byR });
  /* by weeks in a row: each tournament's week (from its first round), against the weeks the player played before it */
  const wkOf = (d) => { const t = Date.parse(String(d || "").slice(0, 10)); if (!Number.isFinite(t)) return null; const x = new Date(t); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return Math.round(x.getTime() / 6048e5); };
  const all = roundsOnly(S.me.rounds || []), evW = new Map();
  for (const rd of all) { if (!rd.event) continue; const k = `${rd.event}|${rd.year || String(rd.date || "").slice(0, 4)}`, w = wkOf(rd.date); if (w == null) continue; if (!evW.has(k) || w < evW.get(k)) evW.set(k, w); }
  const weeks = [...new Set(evW.values())].sort((a, b) => a - b), run = new Map();
  for (const w of weeks) run.set(w, run.has(w - 1) ? run.get(w - 1) + 1 : 1);
  const runOf = (rd) => { const w = evW.get(`${rd.event}|${rd.year || String(rd.date || "").slice(0, 4)}`); return w == null ? null : run.get(w); };
  const byW = [[1, "First week back"], [2, "2nd week in a row"], [3, "3rd+ week in a row"]].map(([k, l]) => rowOf(l, rs0.filter((rd) => { const r = runOf(rd); return r != null && (k === 3 ? r >= 3 : r === k); }))).filter((x) => x && x.n >= 2);
  if (byW.length >= 2) groups.push({ t: "Weeks in a row", rows: byW, note: "First week back: the first tournament after a week or more off" });
  if (!groups.length) return null;
  const pc = (v) => (v == null ? "—" : `${(100 * v).toFixed(1)}%`), sgC = (v) => el("td", { class: `num ${v == null ? "" : Math.round(v * 100) >= 0 ? "gain" : "loss"}` }, sgTxt(v));
  /* the best in each group: bold (strokes gained and birdie % higher, bogey % lower) */
  const bestIn = (rows, f, hi = true) => { const v = rows.map(f).filter((x) => x != null); if (v.length < 2) return null; return hi ? Math.max(...v) : Math.min(...v); };
  const CAB = { OTT: "OTT", APP: "APP", ARG: "ARG", PUTT: "PUTT" };
  const body = groups.flatMap((g) => { const bT = bestIn(g.rows, (r) => r.tot), bB = bestIn(g.rows, (r) => r.b), bG = bestIn(g.rows, (r) => r.g, false);
    return [el("tr", { class: "pm-sp-g" }, el("th", { colspan: String(5 + parts.length), scope: "colgroup" }, [g.t, g.note ? el("small", {}, ` · ${g.note}`) : null])),
      ...g.rows.flatMap((r) => [el("tr", { class: parts.length > 1 && parts.some((c) => r.cat[c] != null) ? "pm-sp-hc" : "" }, [el("td", { class: "pm-sp-l" }, r.label), el("td", { class: "num muted" }, String(r.n)),
        (() => { const c = sgC(r.tot); if (r.tot != null && r.tot === bT) c.classList.add("best"); return c; })(), ...parts.map((c) => { const t = sgC(r.cat[c]); t.classList.add("pm-sp-c"); return t; }),
        el("td", { class: `num${r.b != null && r.b === bB ? " best" : ""}` }, pc(r.b)), el("td", { class: `num${r.g != null && r.g === bG ? " best" : ""}` }, pc(r.g))]),
        /* (on a phone: the parts of the game on a line of their own under the row, not in their own columns) */
        parts.length > 1 && parts.some((c) => r.cat[c] != null) ? el("tr", { class: "pm-sp-cr" }, el("td", { colspan: String(5 + parts.length) }, el("span", { class: "pm-sp-cl" }, parts.map((c) => el("span", {}, [`${CAB[c]} `, el("b", { class: r.cat[c] == null ? "" : Math.round(r.cat[c] * 100) >= 0 ? "gain" : "loss" }, sgTxt(r.cat[c]))]))))) : null])].filter(Boolean); });
  /* (update 1684) narrow (a phone): each row's parts of the game folded away, one button shows them */
  const hasCr = parts.length > 1, open = !!S.st.spParts;
  const tgl = hasCr ? el("button", { type: "button", class: "pm-pill ghost pm-sp-tgl", "aria-pressed": String(open) }, open ? "Hide OTT / APP / ARG / PUTT" : "Show OTT / APP / ARG / PUTT") : null;
  const sec = el("section", { class: `pm-block pm-sp${open ? " pm-sp-open" : ""}` }, [head("SPLITS", "By round and weeks in a row"), tgl,
    el("div", { class: "pm-sp-scroll" }, el("table", { class: "pm-sp-t" }, [el("thead", {}, el("tr", {}, [el("th", { class: "pm-sp-l" }, ""), el("th", { class: "num" }, "Rds"), el("th", { class: "num" }, parts.length === 4 ? "SG Total" : "SG"), ...(parts.length > 1 ? parts.map((c) => el("th", { class: "num pm-sp-c" }, CAB[c])) : []), el("th", { class: "num" }, "Birdie+ %"), el("th", { class: "num" }, "Bogey+ %")])),
      el("tbody", {}, parts.length > 1 ? body : body.map((tr) => { /* one part picked: its column is the SG column */ if (tr.classList.contains("pm-sp-g")) return tr; tr.children[3]?.remove(); return tr; }))])),
    el("p", { class: "pm-foot" }, `Strokes gained per round. Birdie+ %: holes played in birdie or better; Bogey+ %: bogey or worse (from each round's counts in the stats file, else its percentages). The best in each group in bold.`)]);
  tgl?.addEventListener("click", () => { S.st.spParts = !S.st.spParts; const on = S.st.spParts; sec.classList.toggle("pm-sp-open", on); tgl.setAttribute("aria-pressed", String(on)); tgl.textContent = on ? "Hide OTT / APP / ARG / PUTT" : "Show OTT / APP / ARG / PUTT"; });
  return sec;
}
function bwPopup(title, content) {
  const wrap = el("div", { class: "pm-evpop pm-bwpop", role: "dialog", "aria-modal": "true", "aria-label": title });
  const close = () => { wrap.remove(); document.documentElement.classList.remove("pm-evpop-on"); removeEventListener("keydown", esc); };
  const esc = (e) => { if (e.key === "Escape") close(); };
  const x = el("button", { type: "button", class: "pm-plan-x", "aria-label": "Close" }, "\u2715"); x.addEventListener("click", close);
  wrap.addEventListener("click", (e) => { if (e.target === wrap) close(); });
  mount(wrap, el("div", { class: "pm-evpop-in" }, [el("header", { class: "pm-plan-top" }, [el("span", { class: "pm-evpop-t" }, title), x]), el("div", { class: "pm-evpop-scroll pm-bwpop-body" }, content)]));
  document.body.append(wrap); document.documentElement.classList.add("pm-evpop-on"); addEventListener("keydown", esc); x.focus();
}

// (update 1169) one tournament, as on Tournament Results (the scores, how it played out, the leaderboard and scorecards), over the page
function evPopup(S, keys, name) {
  const yrOf = (rd) => String(rd.year || String(rd.date || "").slice(0, 4)), all = (S.me?.rounds || []).filter((rd) => rd.event);
  const field = (S.field || []).map((p) => ({ key: p.key, rounds: p.rounds }));
  let key = keys[0], R = null, scrollY = 0;
  const wrap = el("div", { class: "pm-evpop", role: "dialog", "aria-modal": "true", "aria-label": name });
  const body = el("div", { class: "pm-evpop-scroll" }), yrs = el("div", { class: "pm-chips pm-evpop-yrs" });
  const close = () => { wrap.remove(); document.documentElement.classList.remove("pm-evpop-on"); removeEventListener("keydown", esc); R?.freeWeek?.(); };
  const esc = (e) => { if (e.key === "Escape" && !document.querySelector(".tr-popwrap")) close(); };
  const x = el("button", { type: "button", class: "pm-plan-x", "aria-label": "Close" }, "\u2715"); x.addEventListener("click", close);
  wrap.addEventListener("click", (e) => { if (e.target === wrap) close(); });
  const st2 = () => Object.assign(Object.create(S.st), { resKey: key, resOpen: true, resRound: null, resHole: null, resLbOpen: null, resX: null, resYear: key.split("|").at(-1), resTour: "all", resKeyKeep: true });
  let st = st2();
  const paint = () => { if (!R) return; scrollY = body.scrollTop;
    const S2 = Object.create(S, { st: { value: st }, draw: { value: paint }, resPopup: { value: true } });
    let out; try { out = R.resultsView(S2, all.filter((rd) => `${rd.event}|${yrOf(rd)}` === key), field); } catch (e) { console.warn("tournament pop-up", e); out = [el("p", { class: "muted" }, "This tournament couldn\u2019t be drawn just now.")]; }
    mount(body, out); body.scrollTop = scrollY;
    mount(yrs, keys.length > 1 ? keys.map((k) => { const b = el("button", { type: "button", class: `pm-chip${k === key ? " on" : ""}`, "aria-pressed": String(k === key) }, k.split("|").at(-1)); b.addEventListener("click", () => { if (k === key) return; key = k; st = st2(); body.scrollTop = 0; scrollY = 0; paint(); }); return b; }) : null); };
  mount(wrap, el("div", { class: "pm-evpop-in" }, [el("header", { class: "pm-plan-top" }, [el("span", { class: "pm-evpop-t" }, name), x]), yrs, body]));
  mount(body, el("p", { class: "muted small pm-evpop-load" }, "Loading the tournament\u2026"));
  document.body.append(wrap); document.documentElement.classList.add("pm-evpop-on"); addEventListener("keydown", esc); x.focus();
  import("./sgResults.js").then((m) => { R = m; paint(); }).catch((e) => { console.warn(e); mount(body, el("p", { class: "muted" }, "This tournament couldn\u2019t be opened just now.")); });
}

/* (update 1474) entered rounds (Practice): their best and costliest shots, and strokes gained by club, over the rounds the filters
   pick; as a round's recap draws them (its filters and Show all), each shot named by its round's date. Tour rounds: none (the
   stats file has no single shots or clubs) */
export function enteredShotBlocks(S, mine) {
  if (!S.me || !mine?.length) return [];
  const seen = new Set(), raws = [];
  for (const rd of mine) { const r = rawRound(rd.key); /* (only an entered round has one) */ if (r && !seen.has(r.id)) { seen.add(r.id); raws.push(r); } }
  if (!raws.length) return [];
  const { shots, club } = roundsShotBlocks(raws), n = raws.length;
  return [shots ? el("section", { class: "pm-block pm-shots" }, [head("BEST AND COSTLIEST SHOTS", null, el("span", { class: "pm-foot" }, `${n} round${n === 1 ? "" : "s"}`)), shots]) : null,
    club ? el("section", { class: "pm-block pm-clubs" }, [head("BY CLUB", null, el("span", { class: "pm-foot" }, n > 1 ? "strokes gained a round, putter aside" : "strokes gained, putter aside")), club]) : null].filter(Boolean);
}

export function legacy(list, from) { list.forEach((n, i) => { if (i >= from && n?.classList && !n.classList.contains("pm-block")) n.classList.add("pm-legacy"); }); return list; }

/* (update 1241) desktop: blocks two across get a light grey line between them. The grid places them itself, so the ones that
   land in the right-hand column are marked here (after each draw and on resize), and the line is drawn on their left */
{
  let q = 0;
  const run = () => { q = 0;
    for (const panel of document.querySelectorAll(".sg-panel")) {
      const b = panel.getBoundingClientRect(), mid = b.left + b.width / 2;
      for (const k of panel.children) { const r = k.getBoundingClientRect(); k.classList.toggle("pm-rcol", r.width > 0 && r.width < b.width * 0.75 && r.left > mid - 4); }
    } };
  const soon = () => { if (!q) q = requestAnimationFrame(run); };
  try { new MutationObserver(soon).observe(document.body, { childList: true, subtree: true }); } catch { /* */ }
  addEventListener("resize", soon, { passive: true });
}
