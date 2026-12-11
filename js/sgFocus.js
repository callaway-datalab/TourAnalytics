// (update 470) Focus: the Stats page as one short story for the player picked. Where they stand; the three places
// they lose the most strokes lately (against the tour average, which strokes gained already is), what fixing each is
// worth (per round, and on the season rank), a drill for each; whether the practice they've added is working (strokes
// gained there since they added it); and what to keep doing. Full stats is one tap away (the switch above it).
// Takes S first, like the other Stats page sections (see sgDashboard.js).
import { tieRank } from "./rankTie.js"; // (update 1398: ties as shown)
import { radarSvg, groupBars } from "./miniCharts.js"; // (update 751)
import { radar, radarKey, catVals, yearSplit, trendArrow } from "./radarChart.js"; // (update 611; 613: the arrow)
import { el, mount, infoTip, CATEGORIES, distLead, drillFor, drillLine, practiceOpen, isMine, getState, planEditor, PLAN_ADDED, syncPlan, goalStatsFor, statDef, LEVELS } from "./sgShared.js";
import { formN } from "./defs.js"; // (update 814: the shared form window)

const CAT = Object.fromEntries(CATEGORIES);
const f2 = (v) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`;
const ord = (n) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
const byDate = (a, b) => String(a.date || "").localeCompare(String(b.date || ""));

/** Strokes gained per round, and attempts per round, for every part of the game and distance in these rounds. */
function buckets(rounds, on = null) {
  const m = new Map(), n = rounds.length || 1;
  for (const rd of rounds) for (const x of rd.shots || []) {
    if (!x.cat || (on && !on.has(x.cat))) continue;
    const k = `${x.cat}|${x.dist || ""}`, b = m.get(k) || m.set(k, { cat: x.cat, dist: x.dist || null, sg: 0, w: 0 }).get(k);
    b.sg += x.sg || 0; b.w += x.w || 1;
  }
  return [...m.values()].map((b) => ({ ...b, perRd: b.sg / n, att: b.w / n, perShot: b.w ? b.sg / b.w : 0 }));
}
const nameOf = (b) => `${CAT[b.cat] || b.cat}${b.dist ? ` · ${b.dist}` : ""}`;

/** (update 471) the drill's goal stat: the player's own season level of the plain stat that fits it (fairway %, proximity,
 *  up-and-down %, make %…), that distance's, else the part of the game's, when there are enough attempts behind it */
/* (update 489) a distance by its numbers and unit, so "30-50 yds", "30 - 50 Yds" and "30 to 50 yards" are the same */
export const distSig = (d) => { if (d == null || d === "") return ""; const t = String(d).toLowerCase(); const n = (t.match(/\d+(\.\d+)?/g) || []).map(Number).join("-"); return `${/<|under|inside|less/.test(t) ? "<" : />|over|\+|plus/.test(t) ? ">" : ""}${n}${/ft|feet|'/.test(t) ? "f" : "y"}`; };
/* (update 491) a distance as a range in its unit ("30-50 yds" → 30 to 50 yards; "<30 yds" → 0 to 30; ">25 ft" → 25 up) */
export const distRange = (d) => { if (d == null || d === "") return null; const t = String(d).toLowerCase(), n = (t.match(/\d+(\.\d+)?/g) || []).map(Number); if (!n.length) return null; const u = /ft|feet|'/.test(t) ? "f" : "y";
  if (/<|under|inside|less/.test(t)) return { u, lo: 0, hi: n[0] }; if (/>|over|\+|plus/.test(t)) return { u, lo: n[0], hi: Infinity }; return { u, lo: n[0], hi: n[1] ?? n[0] }; };
const overlaps = (a, b) => { const x = distRange(a), y = distRange(b); return !!(x && y && x.u === y.u && x.lo < y.hi && y.lo < x.hi); };
/** does a stat entry count for this part of the game and distance: mode "exact" (both), "dist" (that distance, filed
 *  under any part of the game: proximity from 30-50 yds kept under Approach, say) or "cat" (that part, any distance) */
export const obsFits = (o, cat, dist, mode) => (mode === "exact" ? o.cat === cat && (dist ? distSig(o.dist) === distSig(dist) : !o.dist)
  : mode === "dist" ? !!dist && distSig(o.dist) === distSig(dist)
  : mode === "near" ? !!dist && (o.cat === cat || !o.cat || cat === "ARG") && overlaps(o.dist, dist) // (update 491: other distance bands that overlap it)
  : o.cat === cat || !o.cat);
function goalStat(rounds, cat, dist, { pctMin = 20, min = 8 } = {}) {
  for (const re of goalStatsFor(cat, dist)) for (const mode of ["exact", "dist", "near", "cat"]) {
    if ((mode === "dist" || mode === "near") && !dist) continue;
    let t = 0, w = 0, k = null;
    for (const rd of rounds) for (const o of rd.obs || []) {
      if (!re.test(o.k)) continue;
      if (obsFits(o, cat, dist, mode)) { t += o.v * o.w; w += o.w; k = o.k; }
    }
    if (k) { const def = statDef(k); if (w >= (def.pct ? pctMin : min)) return { k, def, ve: t / w, exact: mode === "exact", mode, w }; }
  }
  return null;
}

export function focusView(S, mine, slicedField, f = {}, everyYear = null) {
  const me = S.me, st = S.st;
  // (update 471) the parts of the game picked (none, or all four, is everything: SG: Total)
  const CATS = ["OTT", "APP", "ARG", "PUTT"];
  st.focusCats = (st.focusCats || []).filter((c) => CATS.includes(c));
  const on = st.focusCats.length && st.focusCats.length < 4 ? new Set(st.focusCats) : null;
  // (update 476) one at a time; a double tap locks a pill in, so several can be picked (a tap on a locked one unlocks it)
  st.focusLock = (st.focusLock || []).filter((c) => CATS.includes(c));
  const lock = new Set(st.focusLock);
  const tapPill = (c) => {
    const now = Date.now(), last = st.focusTap;
    st.focusTap = { c, t: now };
    if (last && last.c === c && now - last.t < 400) { lock.add(c); st.focusLock = [...lock]; st.focusPick = null; st.focusTap = null; } // (double tap: locked in)
    else if (lock.has(c)) { lock.delete(c); st.focusLock = [...lock]; }
    else st.focusPick = st.focusPick === c ? null : c;
    const sel = new Set([...lock, ...(st.focusPick ? [st.focusPick] : [])]);
    st.focusCats = sel.size === 4 ? [] : [...sel];
    S.draw();
  };
  const pills = el("div", { class: "fx-pills", role: "group", "aria-label": "Parts of the game" }, [
    ...CATS.map((c) => { const p = !!on?.has(c), l = lock.has(c); const b = el("button", { type: "button", class: `fx-pill${p ? " on" : ""}${l ? " locked" : ""}`, "aria-pressed": String(p), title: `${CAT[c]}${l ? " (locked: tap to unlock)" : " (double-tap to lock it in and pick more)"}` }, [l ? "\uD83D\uDD12 " : "", c]); b.addEventListener("click", () => tapPill(c)); return b; })
  ]); // (update 492: no info button)
  const sgIn = (x) => !on || on.has(x.cat);
  const picked = on ? [...on].sort((a, b) => CATS.indexOf(a) - CATS.indexOf(b)).map((c) => CAT[c]).join(" + ") : "Total"; // (update 475: named in every header)
  const all = [...mine].sort(byDate);
  const when = [Array.isArray(f.year) && f.year.length ? f.year.join(", ") : Number(f.months) ? `last ${f.months} months` : "all seasons", Array.isArray(f.tour) && f.tour[0] ? f.tour[0] : null, `${all.length} rounds`].filter(Boolean).join(" \u00b7 ");
  // (update 492) the pills on their own, like the other filters; the time frame at the foot of Where you stand
  // (update 527) a player on more than one tour: the tour buttons above the category pills (most rounds first)
  const tours = (S.tourCounts?.length || 0) > 1 ? S.tourButtons?.() || null : null;
  const head = el("div", { class: "fx-pills-row" }, [tours ? el("div", { class: "fx-tours" }, tours) : null, pills]);
  const whenLine = el("p", { class: "muted small fx-when" }, when);
  if (all.length < 6) return [head, el("section", { class: "panel fx" }, [el("p", { class: "empty" }, "Focus needs at least 6 rounds in this selection. Widen the time frame in Full stats."), whenLine])];
  const N = Math.max(6, Math.min(all.length, Math.round(Number(st.recentN) || 12)));
  const recent = all.slice(-N);
  const tot = (rs) => rs.reduce((t, rd) => t + (rd.shots || []).reduce((u, x) => u + (x.cat && sgIn(x) ? x.sg || 0 : !x.cat && !on ? x.sg || 0 : 0), 0), 0) / (rs.length || 1);
  const seasonV = tot(all), recentV = tot(recent);
  // the season rank: where a value would sit among everyone else's averages over the same selection
  const others = S.rankedField(slicedField).filter((p) => p.key !== me.key).map((p) => tot(p.rounds)).filter(Number.isFinite);
  const rankOf = (v) => tieRank(others, v) /* (update 1398) */, of = others.length + 1;
  const ranked = others.length > 0;
  const whose = isMine(me.key) ? "your" : `${me.label}’s`, you = isMine(me.key) ? "you" : (me.label || "they").split(" ").filter((w) => w && !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w)).at(-1);

  // 1. where they stand
  const trend = recentV - seasonV;
  const stand = el("section", { class: "panel fx fx-stand" }, [
    el("p", { class: "fx-eyebrow" }, `Where you stand \u00b7 ${picked}`), // (update 474: what the pills picked)
    el("div", { class: "fx-stats" }, [
      el("div", { class: "fx-stat" }, [el("span", { class: "fx-k" }, "Season"), el("strong", { class: seasonV >= 0 ? "pos" : "neg" }, f2(seasonV)), el("span", { class: "fx-s" }, ranked ? `${ord(rankOf(seasonV))} of ${of}` : "per round")]),
      el("div", { class: "fx-stat" }, [el("span", { class: "fx-k" }, `Last ${N}`), el("strong", { class: recentV >= 0 ? "pos" : "neg" }, f2(recentV)), el("span", { class: "fx-s" }, ranked ? `a ${ord(rankOf(recentV))} level` : "per round")]),
      el("div", { class: "fx-stat" }, [el("span", { class: "fx-k" }, "Trend"), el("strong", { class: trend >= 0 ? "pos" : "neg" }, `${trend >= 0 ? "▲" : "▼"} ${Math.abs(trend).toFixed(2)}`), el("span", { class: "fx-s" }, Math.abs(trend) < 0.1 ? "steady" : trend > 0 ? "getting better" : "slipping")]),
    ]),
    whenLine,
  ]);

  // 2 and 3. where they lose strokes lately, what it's worth, and the practice for it
  const bs = buckets(recent, on).filter((b) => b.att >= 0.5); // (shots they face at least every other round)
  const losses = bs.filter((b) => b.perRd < -0.02).sort((a, b) => a.perRd - b.perRd).slice(0, 3);
  const gains = bs.filter((b) => b.perRd > 0.02).sort((a, b) => b.perRd - a.perRd).slice(0, 2);
  const canAdd = practiceOpen(me.key);
  // (update 472) where a drill's goal comes from (update 473: their best stretch first, below): their "Best on Tour" rounds for that part of the game (the best of
  // their rounds that together rank #1, as in Elite Round Share), if there are 5 or more; else "Contender", then
  // "Tour Championship", then "Signature event"; none of those with 5 rounds: their best 10 rounds. The first of those
  // with enough attempts at the stat (20 for a percentage, 8 otherwise) sets the goal.
  const ladders = new Map();
  const setsFor = (cat) => {
    if (ladders.has(cat)) return ladders.get(cat);
    const sets = [];
    // (update 476: the best stretch is per distance now: goalFor, below)
    let rows = null; try { rows = S.ladderRows(all, cat); } catch { rows = null; }
    for (const T of [1, 10, 25, 50]) { const r = rows?.find((x) => x.target === T); const k = r?.share?.k || 0; if (k >= 5) { const e = S.eliteOf(all, cat, k); if (e.rounds?.length) sets.push({ from: `\u201c${LEVELS[T].replace(/ level$/, "")}\u201d rounds`, rounds: e.rounds }); } }
    const b10 = S.eliteOf(all, cat, Math.min(10, all.length)); if (b10.rounds?.length) sets.push({ from: "best 10 rounds", rounds: b10.rounds });
    ladders.set(cat, sets);
    return sets;
  };
  // (update 476) their best stretch at that distance: the longest run of rounds in a row (5 or more) in which their
  // strokes gained per round there beat the bar: the best season average there of any other player ("Best on Tour" for that
  // shot), when the field's rounds have distances; else the tour average
  const stretchMemo = new Map();
  const distStretch = (cat, dist) => {
    const key = `${cat}|${dist || ""}`; if (stretchMemo.has(key)) return stretchMemo.get(key);
    const at = (rd) => (rd.shots || []).reduce((t, x) => t + (x.cat === cat && (!dist || x.dist === dist) ? x.sg || 0 : 0), 0);
    const vals = (slicedField || []).filter((p) => p.key !== me.key).map((p) => { let sum = 0, has = false; for (const rd of p.rounds || []) for (const x of rd.shots || []) if (x.cat === cat && (!dist || x.dist === dist) && (dist ? true : x.dist == null || true)) { sum += x.sg || 0; if (!dist || x.dist) has = true; } return has && (p.rounds || []).length >= 10 ? sum / p.rounds.length : null; }).filter((v) => v != null && Number.isFinite(v));
    const best = vals.length >= 10, bar = best ? Math.max(...vals) : 0;
    const seq = all.map(at), pre = [0]; for (const v of seq) pre.push(pre.at(-1) + v);
    let found = null;
    for (let n = seq.length; n >= 5 && !found; n--) for (let i = n; i < pre.length; i++) if ((pre[i] - pre[i - n]) / n > bar + 1e-12) { found = { rds: all.slice(i - n, i), n, bar, best, avg: (pre[i] - pre[i - n]) / n }; break; }
    stretchMemo.set(key, found);
    return found;
  };
  const goalFor = (cat, dist) => {
    const ds = distStretch(cat, dist);
    if (ds) { const gs = goalStat(ds.rds, cat, dist); if (gs) return { gs, from: `${ds.n} best-stretch rounds`, stretch: { cat, dist, ...ds, gs } }; }
    for (const set of setsFor(cat)) { const gs = goalStat(set.rounds, cat, dist); if (gs) return { gs, from: set.from, stretch: set.stretch || null }; }
    // (update 477) too few attempts in any of those (a shot faced less than once per round): their whole time frame, with 3
    // attempts enough; and if even that's short, say how many there are (not that there's no stat)
    const season = goalStat(all, cat, dist, { pctMin: 5, min: 3 });
    if (season) return { gs: season, from: "season rounds" };
    // (update 489) none of their own: the field's at that distance (the best 10% of players there, as the bar to reach)
    const fieldGoal = (() => {
      for (const re of goalStatsFor(cat, dist)) for (const mode of ["exact", "dist", "near", "cat"]) {
        if ((mode === "dist" || mode === "near") && !dist) continue;
        const per = [];
        for (const p of slicedField || []) { if (p.key === me.key) continue; let t = 0, w = 0, k = null; for (const rd of p.rounds || []) for (const o of rd.obs || []) if (re.test(o.k) && obsFits(o, cat, dist, mode)) { t += o.v * o.w; w += o.w; k = o.k; } if (k && w >= 5) per.push({ k, v: t / w, w }); }
        if (per.length < 10) continue;
        const def = statDef(per[0].k), lower = def.higher === false || (def.higher == null && /prox/i.test(per[0].k));
        per.sort((a, b) => (lower ? a.v - b.v : b.v - a.v));
        const top = per.slice(0, Math.max(1, Math.round(per.length * 0.1)));
        const W = top.reduce((a, x) => a + x.w, 0);
        return { k: per[0].k, def, ve: top.reduce((a, x) => a + x.v * x.w, 0) / W, exact: mode === "exact", mode, w: W, field: true };
      }
      return null;
    })();
    if (fieldGoal) return { gs: fieldGoal, from: "the field\u2019s best 10% at this" };
    let n = 0; for (const re of goalStatsFor(cat, dist)) for (const rd of all) for (const o of rd.obs || []) if (re.test(o.k) && (obsFits(o, cat, dist, "dist") || o.cat === cat || !o.cat)) n += o.w || 0;
    if (n > 0) return { gs: null, from: "best 10 rounds", note: `only ${Math.round(n)} ${Math.round(n) === 1 ? "attempt" : "attempts"} at this in the data, too few to set a number from` };
    // (update 478) none at all: say what the data does have for this part of the game (so a stat under a name it doesn't
    // know shows up here)
    const have = new Set(); for (const rd of all) for (const o of rd.obs || []) if (o.cat === cat || (dist && distSig(o.dist) === distSig(dist))) have.add(statDef(o.k).label);
    const want = { OTT: "fairway", APP: "proximity or greens", ARG: "proximity", PUTT: "make" }[cat] || "matching";
    // (update 489) strokes gained there is all the data has: the goal in strokes gained a shot, from now to the tour average
    let sg = 0, w = 0; for (const rd of all) for (const x of rd.shots || []) if (x.cat === cat && (!dist || distSig(x.dist) === distSig(dist))) { sg += x.sg || 0; w += x.w || 1; }
    const per = w ? sg / w : null;
    const sgGoal = per != null && per < 0 ? `; the goal is in strokes gained instead: from ${per.toFixed(2).replace("-", "\u2212")} a shot now to 0 (the tour average)` : "";
    // (update 491) where that stat is in their data (part of the game and distance), so a mismatch shows
    const where = new Map(); for (const re of goalStatsFor(cat, dist)) for (const rd of all) for (const o of rd.obs || []) if (re.test(o.k)) { const k2 = `${o.cat ? CAT[o.cat] || o.cat : "no category"} \u00b7 ${o.dist || "no distance"}`; where.set(k2, (where.get(k2) || 0) + (o.w || 1)); }
    const whereTxt = where.size ? `; ${{ OTT: "Fairway", APP: "Proximity", ARG: "Proximity", PUTT: "Make" }[cat] || "It"} is in the data for ${[...where].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k2, n2]) => `${k2} (${Math.round(n2)})`).join(", ")}` : "";
    return { gs: null, from: "best 10 rounds", note: whereTxt ? `no ${want} stat for ${CAT[cat]}${dist ? ` from ${dist}` : ""}${whereTxt}` + sgGoal : (have.size ? `the data has no ${want} stat for ${CAT[cat]}${dist ? ` from ${dist}` : ""}; it has ${[...have].slice(0, 5).join(", ")}` : `the data has no ${want} stat for ${CAT[cat]}${dist ? ` from ${dist}` : ""}, only strokes gained`) + sgGoal };
  };
  const sig = (d) => `${me.key}|${d.kind}|${d.dist || ""}|${d.lie || ""}`;
  if (canAdd && me?.key) syncPlan(me.key, () => S.draw()); // (update 699: what's really in the plan, so a deleted session offers Add again)
  const itemFor = (b) => {
    // (update 472) the drill's goal: the stat that fits it, in their own level rounds for that part of the game
    const { gs, from, stretch, note } = goalFor(b.cat, b.dist);
    const drill = drillFor(b.cat, b.dist, gs);
    if (!drill) return null;
    drill.from = from;
    if (note) drill.noStat = note; // (update 477)
    if (gs?.field) drill.fieldGoal = true; // (update 489)
    // the goal in real rounds: strokes gained there back to the tour average (0), over the next N rounds
    // (update 699) in the drill's own stat when it has one (Hit Fairway %, Proximity …), at the drill's own number; else
    // strokes gained back to the tour average
    const t = gs && !gs.thin && gs.def ? gs : null, sc = t ? (t.def.pct ? 10 : 10 ** Math.min(2, t.def.dp ?? 1)) : 1;
    const goal = t ? { stat: "obs", statKey: t.k, cat: t.exact !== false ? b.cat : null, dist: t.exact !== false ? b.dist || null : null, label: t.def.label, unit: t.def.pct ? "%" : t.def.unit || "", higher: t.def.higher !== false, dp: t.def.dp ?? 1,
      target: Math.round(t.ve * sc) / sc, measure: "round", when: "nextN", n: N }
      : { stat: "skill", cat: b.cat, dist: b.dist, target: 0, measure: "round", when: "nextN", n: N };
    return { drill, goal, stretch };
  };
  const send = async (list, btns) => {
    btns.forEach((x) => { x.disabled = true; });
    try {
      const { addToPlan } = await import("./practice/plan.js");
      await addToPlan(getState(), { items: list.map((x) => ({ ...x })), playerKey: me.key, playerLabel: me.label });
      list.forEach((x) => PLAN_ADDED.add(sig(x.drill)));
      S.draw();
    } catch (err) { console.error(err); btns.forEach((x) => { x.disabled = false; }); }
  };
  const addBtn = (items, label) => {
    const left = items.filter((x) => x && !PLAN_ADDED.has(sig(x.drill)));
    if (!canAdd || !items.some(Boolean)) return null;
    const b = el("button", { type: "button", class: "fx-btn", disabled: !left.length }, left.length ? label : "✓ In the practice plan");
    b.addEventListener("click", () => { if (left.length) planEditor(left, whose, (edited) => send(edited, [b])); });
    return b;
  };
  // (update 474) "N best-stretch rounds" in a drill's goal: a link to the stretch (its rounds in a bar chart of every
  // round, its tournaments with their strokes gained, and the stretch's own average)
  const lineWithStretch = (item) => {
    const text = drillLine(item.drill), key = item.drill.from;
    if (!item.stretch || !key || !text.includes(key)) return el("span", {}, text);
    const at = text.indexOf(key), a = el("button", { type: "button", class: "fx-link" }, key);
    a.addEventListener("click", () => stretchPop(item.stretch));
    return el("span", {}, [text.slice(0, at), a, text.slice(at + key.length)]); // (update 516: the note sits once, at the top of the block)
  };
  // (update 516) shorter: against the best season average of any other player ("Best on Tour"), or, when none of the
  // stretches got there, against a Top 10 season ("Contender")
  const stretchText = (best) => { const w = you === "you" ? "your" : "their";
    return best ? `Best stretch: the longest run of rounds in a row in which ${w} strokes gained per round beat the best season average of any other player. The drill\u2019s goal is ${w} stat from those rounds.`
      : `Best stretch: the longest run of rounds in a row in which ${w} strokes gained per round would be in the Top 10 if maintained for a full season. The drill\u2019s goal is ${w} stat from those rounds.`; };
  const stretchInfo = (st0) => infoTip(stretchText(!!st0?.best));
  const stretchPop = (st0) => {
    const cat = st0.cat, dist = st0.dist || null, rds = st0.rds;
    const sgOf = (rd) => (rd.shots || []).reduce((t, x) => t + ((!cat || x.cat === cat) && (!dist || x.dist === dist) ? x.sg || 0 : 0), 0);
    // (update 523) DP World Tour data (one value an event): a bar an event, not a round
    const units = S.eventView ? (() => { const m = new Map(); for (const rd of all) { const k = `${rd.event || rd.date}|${String(rd.date || "").slice(0, 4)}`; (m.get(k) || m.set(k, []).get(k)).push(rd); } return [...m.values()]; })() : all.map((rd) => [rd]);
    const word = S.eventView ? "event" : "round";
    const inS = new Set(rds), n = units.length, vals = units.map((u) => u.reduce((t, rd) => t + sgOf(rd), 0) / u.length), mx = Math.max(0.5, ...vals.map(Math.abs));
    const onU = units.map((u) => u.some((rd) => inS.has(rd))), nOn = onU.filter(Boolean).length;
    const W = 340, H = 140, y0 = H / 2, bw = W / n, sc = (H / 2 - 6) / mx;
    const NS = "http://www.w3.org/2000/svg", mk = (t, a) => { const e = document.createElementNS(NS, t); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };
    const svg = mk("svg", { viewBox: `0 0 ${W} ${H}`, class: "fx-st-svg", role: "img", "aria-label": `Every ${word}, the best stretch of ${S.eventView ? nOn : rds.length} highlighted` });
    const i0 = onU.indexOf(true);
    if (i0 >= 0) svg.appendChild(mk("rect", { x: i0 * bw, y: 0, width: nOn * bw, height: H, fill: "rgba(212,180,131,0.12)" }));
    svg.appendChild(mk("line", { x1: 0, x2: W, y1: y0, y2: y0, stroke: "rgba(255,255,255,0.25)", "stroke-width": 1 }));
    units.forEach((u, i) => { const v = vals[i], on = onU[i], h = Math.max(1, Math.abs(v) * sc);
      svg.appendChild(mk("rect", { x: i * bw + bw * 0.15, width: Math.max(1, bw * 0.7), y: v >= 0 ? y0 - h : y0, height: h, fill: on ? (v >= 0 ? "#30d158" : "#ff453a") : (v >= 0 ? "rgba(48,209,88,0.25)" : "rgba(255,69,58,0.25)") })); });
    // the tournaments in the stretch: their rounds and strokes gained per round
    const evs = new Map();
    for (const rd of rds) { const k = `${rd.event || "Round"}|${String(rd.date || "").slice(0, 4)}`; (evs.get(k) || evs.set(k, { event: rd.event || "Round", year: String(rd.date || "").slice(0, 4), rs: [] }).get(k)).rs.push(rd); }
    const avg = rds.reduce((t, rd) => t + sgOf(rd), 0) / rds.length;
    // (update 477) attempts there (strokes-gained shots) and the drill's stat in those rounds
    const gs = st0.gs || null, gsd = gs ? gs.def : null, gsShort = gsd ? (gsd.label.replace(/ %$/, "").replace(/^Made Putt$/, "Made").replace(/^Hit Fairway$|^Fairway$/, "Fwy").replace(/^Proximity$/, "Prox").slice(0, 10)) : "";
    const shotsOf = (rs) => rs.reduce((t, rd) => t + (rd.shots || []).reduce((u, x) => u + ((!cat || x.cat === cat) && (!dist || x.dist === dist) ? x.w || 1 : 0), 0), 0);
    const statOf = (rs) => {
      if (!gs) return null;
      let t = 0, w = 0;
      for (const rd of rs) for (const o of rd.obs || []) { if (o.k !== gs.k) continue; if (obsFits(o, cat, dist, gs.mode || (gs.exact ? "exact" : "cat"))) { t += o.v * o.w; w += o.w; } }
      if (!w) return "\u2014";
      return gsd.pct ? [el("span", {}, `${Math.round(t / w)}%`), el("span", { class: "fx-sub" }, `${Math.round(t / 100)}/${Math.round(w)}`)] : [el("span", {}, `${(t / w).toFixed(1)}${gsd.unit || ""}`), el("span", { class: "fx-sub" }, `${Math.round(w)} shots`)];
    };
    const rowOf = (label, rs, strong = false) => { const v = rs.reduce((t, rd) => t + sgOf(rd), 0) / rs.length;
      return el("tr", { class: strong ? "strong fx-st-tot" : "" }, [el("td", {}, label), el("td", { class: "num" }, String(rs.length)), el("td", { class: "num" }, String(Math.round(shotsOf(rs)))), gsd ? el("td", { class: "num" }, statOf(rs)) : null, el("td", { class: `num ${v >= 0 ? "pos" : "neg"}` }, f2(v))]); };
    const day = (d) => { const x = new Date(`${String(d).slice(0, 10)}T12:00:00`); return isNaN(x) ? String(d || "") : x.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); };
    const what = cat ? `SG: ${CAT[cat]}${dist ? ` \u00b7 ${dist}` : ""}` : "SG: Total";
    const close = el("button", { type: "button", class: "gx-pop-x", "aria-label": "Close" }, "\u2715");
    const ov = el("div", { class: "gx-pop-overlay fx-st-ov", role: "dialog", "aria-modal": "true", "aria-label": "Best stretch" }, el("div", { class: "gx-pop fx-st-pop" }, [
      el("div", { class: "gx-pop-head" }, [el("div", {}, [el("p", { class: "gx-eyebrow" }, [`Best stretch \u00b7 ${what} `, stretchInfo(st0)]), el("h2", {}, `${S.eventView ? `${nOn} event${nOn === 1 ? "" : "s"}` : `${rds.length} rounds`} in a row \u00b7 ${day(rds[0].date)} \u2013 ${day(rds.at(-1).date)}`)]), close]),
      svg,
      el("p", { class: "fx-st-avg" }, ["Over the stretch: ", el("strong", { class: avg >= 0 ? "pos" : "neg" }, `${f2(avg)} per round`), el("span", { class: "muted" }, ` (${f2(vals.reduce((t, v) => t + v, 0) / (n || 1))} over all ${n} ${word}s)`)]),
      el("div", { class: "table-scroll" }, el("table", { class: "plain fx-st-t" }, [
        // (update 477) short headings (the long name is above), and each tournament's shots and the drill's stat:
        // successes of attempts for a percentage (fairways hit, putts made…), the average for a number (proximity)
        el("thead", {}, el("tr", {}, [el("th", {}, "Tournament"), el("th", { class: "num" }, "Rds"), el("th", { class: "num" }, "Shots"), gsd ? el("th", { class: "num", title: gs.exact ? gsd.label : `${gsd.label}, every distance (the data has it only for the part of the game)` }, gs.exact ? gsShort : `${gsShort} (all)`) : null, el("th", { class: "num" }, "SG / rd")])),
        el("tbody", {}, [...[...evs.values()].map((e) => rowOf(`${e.event} ${e.year}`, e.rs)), rowOf("The stretch", rds, true)]),
      ])),
    ]));
    const shut = () => { ov.remove(); document.removeEventListener("keydown", onKey); };
    const onKey = (e) => { if (e.key === "Escape") shut(); };
    close.addEventListener("click", shut); ov.addEventListener("click", (e) => { if (e.target === ov) shut(); });
    document.addEventListener("keydown", onKey); document.body.appendChild(ov); close.focus();
  };
  const allFix = losses.reduce((t, b) => t + -b.perRd, 0);
  const loseCards = losses.map((b, i) => {
    const fix = -b.perRd, item = itemFor(b);
    return el("div", { class: "fx-card" }, [
      el("div", { class: "fx-card-h" }, [el("span", { class: "fx-n" }, String(i + 1)), el("strong", {}, nameOf(b)), el("span", { class: "neg fx-v" }, `${f2(b.perRd)} per round`)]),
      el("p", { class: "fx-why" }, `${b.att.toFixed(1)} shots per round, losing ${Math.abs(b.perShot).toFixed(3)} a shot against the tour average.`),
      el("p", { class: "fx-worth" }, ["Getting it to the tour average is worth ", el("strong", { class: "pos" }, `${f2(fix)} per round`), ranked ? (rankOf(recentV + fix) < rankOf(recentV) ? ` — a ${ord(rankOf(recentV))} → ${ord(rankOf(recentV + fix))} level.` : " (not enough on its own to move the rank).") : "."]),
      item ? el("div", { class: "fx-drill" }, [el("span", { class: "fx-k" }, "Practice"), lineWithStretch(item), addBtn([item], "＋ Add to practice")]) : null,
    ]);
  });
  const stretched = losses.map(itemFor).filter((it) => it?.stretch);
  const loseBox = el("section", { class: "panel fx" }, [
    el("p", { class: "fx-eyebrow" }, [`Where ${you} lose${you === "you" ? "" : "s"} strokes \u00b7 ${picked} \u00b7 last ${N} rounds`, stretched.length ? " " : null, stretched.length ? infoTip(stretchText(stretched.some((it) => it.stretch.best))) : null]), // (update 516: the best-stretch note, once)
    losses.length ? el("div", { class: "fx-cards" }, loseCards) : el("p", { class: "muted" }, `No part of the game is costing much over the last ${N} rounds. Keep doing what ${you === "you" ? "you’re" : "they’re"} doing.`),
    losses.length > 1 ? el("div", { class: "fx-total" }, [
      el("span", {}, ["All of them together: ", el("strong", { class: "pos" }, `${f2(allFix)} per round`), ranked ? ` — a ${ord(rankOf(recentV))} → ${ord(rankOf(recentV + allFix))} level` : ""]),
      addBtn(losses.map(itemFor), `＋ Add all ${losses.length} to practice`)]) : null,
  ]);

  // 4. is the practice working? Each drill in their plan: strokes gained there per round since it was added, against before
  const working = el("section", { class: "panel fx" }, [el("p", { class: "fx-eyebrow" }, "Is the practice working?"), el("p", { class: "muted small" }, "Checking the practice plan…")]);
  if (canAdd || isMine(me.key)) {
    import("./practice/plan.js").then((m) => m.planFor(getState(), me.key)).then((items) => {
      const rows = (items || []).filter((p) => p.cat && p.addedAt && (!on || on.has(p.cat))).map((p) => { // (update 474: the pills too)
        const day = String(p.addedAt).slice(0, 10), after = all.filter((rd) => String(rd.date || "").slice(0, 10) > day), before = all.filter((rd) => String(rd.date || "").slice(0, 10) <= day).slice(-N);
        const at = (rs) => { if (!rs.length) return null; let s = 0; for (const rd of rs) for (const x of rd.shots || []) if (x.cat === p.cat && (!p.dist || x.dist === p.dist)) s += x.sg || 0; return s / rs.length; };
        const a = at(after), b = at(before);
        const when = new Date(p.addedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" });
        const what = `${p.title || CAT[p.cat]}${p.dist && !(p.title || "").includes(p.dist) ? ` (${p.dist})` : ""}`;
        if (!after.length) return el("li", {}, [el("strong", {}, what), el("span", { class: "muted" }, ` · added ${when} · no rounds since`)]);
        const d = a - (b ?? 0);
        return el("li", {}, [el("strong", {}, what), ` · ${f2(a)} a round over ${after.length} ${after.length === 1 ? "round" : "rounds"} since ${when}`,
          b != null ? el("span", { class: Math.abs(d) < 0.01 ? "muted" : d > 0 ? "pos" : "neg" }, ` (${Math.abs(d) < 0.01 ? "no change" : `${d > 0 ? "▲" : "▼"} ${Math.abs(d).toFixed(2)} against the ${before.length} rounds before`})`) : null]);
      });
      mount(working, [el("p", { class: "fx-eyebrow" }, "Is the practice working?"), rows.length ? el("ul", { class: "fx-list" }, rows) : el("p", { class: "muted small" }, `Nothing in ${whose} practice plan yet. Add a drill above and this tracks whether it shows up in real rounds.`)]);
    }).catch(() => mount(working, [el("p", { class: "fx-eyebrow" }, "Is the practice working?"), el("p", { class: "muted small" }, "Couldn’t read the practice plan just now.")]));
  } else mount(working, null);

  // 5. what to keep
  // (update 475) always there, named for the pills picked; a line when nothing there is gaining
  const keep = el("section", { class: "panel fx" }, [el("p", { class: "fx-eyebrow" }, `Keep doing \u00b7 ${picked} \u00b7 the last ${N} rounds`), /* (update 810: which rounds) */
    gains.length ? el("ul", { class: "fx-list" }, gains.map((b) => el("li", {}, [el("strong", {}, nameOf(b)), " \u00b7 ", el("span", { class: "pos" }, `${f2(b.perRd)} per round`), el("span", { class: "muted" }, ` (${b.att.toFixed(1)} shots per round)`)])))
      : el("p", { class: "muted small" }, `Nothing in ${on ? picked.toLowerCase() : "the game"} is gaining strokes against the tour over the last ${N} rounds.`)]);

  // (update 611) the game as a radar: their latest year (green) against the years before (gold), and tour average
  // (update 751) one part of the game picked: its distance ranges instead (approach and putting: a radar of every range;
  // off the tee and around the green: bars), the latest year against the year before, strokes gained per round
  const distBox = (() => {
    // (update 811) a toggle: this season against last, or the last 12 rounds against the 12 before (the DP World Tour: 3
    // events against 3)
    const mode = S.st.radarMode === "form" ? "form" : "season", evM = !!S.eventMode, nU = formN(evM);
    const formSp = () => { const rs = [...(everyYear || [])].filter((rd) => evM || !rd.eventLevel).sort(byDate); let units;
      if (evM) { const m = new Map(); for (const rd of rs) { const k = `${rd.event}|${String(rd.date || "").slice(0, 4)}`; (m.get(k) || m.set(k, []).get(k)).push(rd); } units = [...m.values()]; } else units = rs.map((rd) => [rd]);
      if (units.length < nU + 1) return null; return { now: units.slice(-nU).flat(), before: units.slice(-2 * nU, -nU).flat(), nowLabel: evM ? "Last 3 events" : "Last 12", beforeLabel: evM ? "3 events before" : "12 before" }; };
    if (!on || on.size !== 1) return null; const c0 = [...on][0], sp = mode === "form" ? formSp() : yearSplit(everyYear || []); if (!sp) return null;
    const modeT = el("div", { class: "tr-rounds fx-rmode", role: "group", "aria-label": "Compare" }, [["season", "This season vs last"], ["form", evM ? "Last 3 events vs 3 before" : "Last 12 vs 12 before"]].map(([v, l]) => { const b = el("button", { type: "button", class: `tr-rd${v === mode ? " on" : ""}`, "aria-pressed": String(v === mode) }, l); b.addEventListener("click", () => { if (v !== mode) { S.st.radarMode = v; S.draw(); } }); return b; }));
    const byD = (rs) => { const m = new Map(); for (const rd of rs) for (const x of rd.shots || []) if (x.cat === c0 && x.dist) m.set(x.dist, (m.get(x.dist) || 0) + (x.sg || 0)); for (const [k, v] of m) m.set(k, v / Math.max(1, rs.length)); return m; };
    const A = byD(sp.before), B = byD(sp.now), lo = (d) => { const m = /(\d+)/.exec(String(d)); return m ? Number(m[1]) * (/^</.test(d) ? 0.5 : 1) : 999; };
    const ds = [...new Set([...A.keys(), ...B.keys()])].sort((a, b) => lo(a) - lo(b)); if (ds.length < 2) return null;
    const short = (d) => String(d).replace(/\s*yds?$/i, "").replace(/\s*ft$/i, " ft");
    const nm = { OTT: "Off-the-Tee", APP: "Approach", ARG: "Around-the-Green", PUTT: "Putting" }[c0] || c0;
    let chart;
    if ((c0 === "APP" || c0 === "PUTT") && ds.length >= 3) { const mx = Math.max(0.05, ...ds.map((d) => Math.max(Math.abs(A.get(d) ?? 0), Math.abs(B.get(d) ?? 0)))) * 1.15;
      chart = radarSvg(ds.map((d) => `${short(d)}\n${sp.nowLabel} ${f2(B.get(d) ?? 0)}${sp.before.length && A.size ? `\n${sp.beforeLabel} ${f2(A.get(d) ?? 0)}` : ""}`), /* (update 778: both years) */ [...(sp.before.length ? [{ vals: ds.map((d) => A.get(d) ?? 0), cls: "a", label: sp.beforeLabel }] : []), { vals: ds.map((d) => B.get(d) ?? 0), cls: "b", label: sp.nowLabel }], { lo: -mx, hi: mx }); }
    else chart = groupBars(ds.map((d) => ({ label: short(d), a: sp.before.length ? A.get(d) ?? null : null, b: B.get(d) ?? null })), { la: sp.beforeLabel || "Before", lb: sp.nowLabel });
    if (!chart) return null;
    return el("section", { class: "panel fx fx-radar fx-dist" }, [el("div", { class: "hm-gh" }, [el("p", { class: "fx-eyebrow" }, `${nm} by distance · strokes gained per round · ${mode === "form" ? (evM ? "the last 3 events against the 3 before" : "the last 12 rounds against the 12 before") : "each whole season"}`), modeT]), /* (update 810/811: which rounds, and the toggle) */
      el("div", { class: "mc-wrap" }, chart),
      el("div", { class: "hm-key" }, [sp.before.length && A.size ? el("span", {}, [el("i", { class: "k-a" }), sp.beforeLabel]) : null, /* (update 760: only when it has bars) */ el("span", {}, [el("i", { class: "k-b" }), sp.nowLabel])]),
      el("p", { class: "muted small fx-when" }, `${c0 === "APP" || c0 === "PUTT" ? "The middle ring is zero (tour average); outside it gains strokes. " : ""}${sp.before.length && !A.size ? `${sp.beforeLabel}'s rounds have no ${nm.toLowerCase()} distances in the data, so only ${sp.nowLabel} is drawn. ` : ""}${mode === "form" ? `The last ${evM ? "3 events" : "12 rounds"} against the ${evM ? "3 events" : "12"} before, on this tour.` : `Every round of each season on this tour, so it can differ from Keep doing and the cards above (the last ${N} rounds only).`}`)]);
  })();
  const radarBox = distBox || (() => {
    const sp = yearSplit(everyYear || []); if (!sp) return null;
    const v = catVals(sp.now), c = sp.before.length ? catVals(sp.before) : null; if (!v) return null;
    const tots = el("span", { class: "hm-tots" }, [el("span", { class: `hm-big ${v.TOTAL >= 0 ? "pos" : "neg"}` }, [trendArrow(el, v.TOTAL, c?.TOTAL), f2(v.TOTAL)]), c ? el("span", { class: "hm-big2" }, f2(c.TOTAL)) : null]); // (update 612)
    return el("section", { class: "panel fx fx-radar" }, [el("div", { class: "hm-gh" }, [el("p", { class: "fx-eyebrow" }, "Your game \u00b7 against tour average"), tots]),
      radar(v, { c, cLabel: sp.beforeLabel }), radarKey(el, sp.nowLabel, c ? sp.beforeLabel : null),
      el("p", { class: "muted small fx-when" }, "Outside the dashed circle: better than tour average. Every round on this tour, whatever the time frame above.")]);
  })();
  return [head, stand, radarBox, loseBox, working.childNodes.length ? working : null, keep].filter(Boolean);
}

/** The Focus / Full stats switch. */
export function focusSwitch(S) {
  return null; // (update 833: the views are Stats' own row of pages under the header now)
  // eslint-disable-next-line no-unreachable
  // (update 817) Overview first (and what Stats opens on), then Full stats, Focus, Tournament Results, Course Fit, Practice & Goals
  const VIEWS = [["overview", "Overview"], ["full", "Full stats"], ["focus", "Focus"], ["results", "Tournament Results"], ["fit", "Course Edge"], ["compare", "Compare"], ["bag", "What's in the Bag"], ["practice", "Practice & Goals"]]; // (update 829: WITB) // (update 827: Compare)
  const st = S.st, now = VIEWS.some(([v]) => v === st.view2) ? st.view2 : "overview";
  const seg = el("div", { class: "seg seg-sm fx-switch", role: "group", "aria-label": "Stats view" }, VIEWS.map(([v, l]) => {
    const cur = now === v;
    const b = el("button", { type: "button", class: `seg-btn${cur ? " on" : ""}`, "aria-pressed": String(cur) }, l);
    b.addEventListener("click", () => { if (!cur) { st.view2 = v; S.draw(); } });
    return b;
  }));
  return el("div", { class: "fx-switch-row" }, seg);
}
