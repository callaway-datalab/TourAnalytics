// (update 1160) The new Player Stats blocks: strokes gained by category, Key Stats, Getting better or worse,
// and Gap to a rank. Each function takes S first: the Stats page's state and helpers (see sgDashboard.js).
import { applyFilters, el, fmtSG, mount, getState, drillFor, drillLine, practiceOpen, goalStatsFor, isMine, PLAN_ADDED, planEditor } from "./sgShared.js";
import { statDef, fmtStat } from "./sg.js";
import { goalText } from "./practice/plan.js"; // (update 1162)
import { formN } from "./defs.js";
import { formUnits } from "./sgHero.js";

const NAME = { OTT: "Off the tee", APP: "Approach", ARG: "Around the green", PUTT: "Putting" };
const LOW = { OTT: "off the tee", APP: "approach", ARG: "around the green", PUTT: "putting" };
const sgTxt = (v) => (v == null || !Number.isFinite(v) ? "—" : fmtSG(v));
const pctBetter = (rank, of) => (rank && of > 1 ? Math.round(((of - rank) / (of - 1)) * 100) : null);
const shortD = (d) => { const t = Date.parse(String(d || "").slice(0, 10)); return Number.isFinite(t) ? new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" }) : ""; };
const list = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);

// every category's rounds (the part-of-the-game filter off), for the player and the field
function cats(S, f) {
  const mine = S.nz(applyFilters(S.me.rounds, { ...f, cats: [] }));
  const field = S.sliceOnce("allcats", { ...S.lastRankF, cats: [] });
  return { mine, field };
}
const head = (kick, title, extra = null) => el("div", { class: "pm-head" }, [el("div", {}, [el("p", { class: "pm-kick" }, kick), title ? el("h3", { class: "pm-title" }, title) : null]), extra]);

// ---- Strokes gained by category: bars left (loss) or right (gain) of zero, tap to open that category ----
export function catBlock(S, f) {
  if (!S.me || S.catsAvail.length < 2) return null;
  const { mine, field } = cats(S, f);
  if (!mine.length) return null;
  const rows = S.catsAvail.map(([k]) => {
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
    const b = el("button", { type: "button", class: `pm-cat${on ? " on" : ""}`, "aria-pressed": String(on), "aria-label": `${NAME[x.k]}: ${sgTxt(x.v)} strokes per round${x.rank ? `, ranked ${S.ordinal(x.rank)} of ${x.of}` : ""}. Tap to ${on ? "show every category" : "open"}.` }, [
      el("div", { class: "pm-cat-top" }, [el("span", { class: "pm-cat-name" }, NAME[x.k]), el("span", { class: `pm-cat-v num ${x.v >= 0 ? "gain" : "loss"}` }, sgTxt(x.v))]),
      bar(x.v),
      el("div", { class: "pm-cat-sub" }, [S.showRanks && x.rank ? `${S.ordinal(x.rank)} of ${x.of}` : "", pb != null && S.showRanks ? ` · better than ${pb}%` : "", el("span", { class: "pm-go", "aria-hidden": "true" }, on ? "✕" : "›")]),
    ]);
    b.addEventListener("click", () => { S.st.cats = on ? [] : [x.k]; S.draw(); });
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
    el("p", { class: "pm-line" }, line),
    el("div", { class: "pm-key" }, [el("span", { class: "pm-sw gain" }), "Gain", el("span", { class: "pm-sw loss" }), "Loss", el("span", { class: "muted" }, "Tap a row to open it")]),
    el("div", { class: "pm-cat-list" }, items),
    el("div", { class: "pm-cat-total" }, [el("span", {}, "= SG: Total"), el("span", { class: "num" }, [el("b", { class: total >= 0 ? "gain" : "loss" }, sgTxt(total)), S.showRanks && tr.rank ? el("span", { class: "muted" }, ` · ${S.ordinal(tr.rank)} of ${tr.of}`) : null])]),
  ]);
}

// ---- Key Stats: the traditional stats (not strokes gained), each with its percentile and rank ----
const KEYS = ["scoring", "birdiesRd", "bogeysRd", "drive", "fwy", "gir", "ud", "putts"];
const KEY_NAME = { scoring: "Scoring avg", birdiesRd: "Birdies / rd", bogeysRd: "Bogeys / rd", drive: "Driving dist.", fwy: "Fairways", gir: "Greens (GIR)", ud: "Up & down", putts: "Putts / rd" };
const memo = new WeakMap();
function statOf(rounds, k) {
  let m = memo.get(rounds); if (!m) memo.set(rounds, (m = new Map()));
  if (m.has(k)) return m.get(k);
  let t = 0, w = 0;
  for (const rd of rounds) for (const o of rd.obs || []) if (o.k === k && !o.dist && !o.lie && Number.isFinite(o.v)) { const ww = o.w || 1; t += o.v * ww; w += ww; }
  const v = w ? t / w : null; m.set(k, v); return v;
}
export function keyStats(S, f, tableBox = null) {
  if (!S.me) return null;
  const { mine, field } = cats(S, f);
  const ranked = S.rankedField(field);
  const rows = KEYS.map((k) => {
    const v = statOf(mine, k); if (v == null) return null;
    const def = statDef(k), vals = ranked.map((p) => ({ key: p.key, v: p.key === S.me.key ? v : statOf(p.rounds, k) })).filter((x) => x.v != null);
    let rank = null, of = vals.length;
    if (of >= 5 && def.higher != null) { vals.sort((a, b) => (def.higher ? b.v - a.v : a.v - b.v)); rank = vals.findIndex((x) => x.key === S.me.key) + 1 || null; }
    return { k, def, v, rank, of, pb: pctBetter(rank, of) };
  }).filter(Boolean);
  if (!rows.length && !tableBox) return null;
  const open = !!S.st.fullTableOpen;
  const btn = tableBox ? el("button", { type: "button", class: "pm-link", "aria-expanded": String(open) }, open ? "Hide the full table" : "Open the full table") : null;
  btn?.addEventListener("click", () => { S.st.fullTableOpen = !open; S.draw(); });
  return el("section", { class: "pm-block pm-keys" }, [
    head("KEY STATS", null, S.showRanks ? el("span", { class: "pm-unit" }, "percentile · rank") : null),
    rows.length ? el("div", { class: "pm-key-list" }, rows.map((x) => el("div", { class: "pm-ks" }, [
      el("span", { class: "pm-ks-name" }, KEY_NAME[x.k] || x.def.label),
      el("span", { class: "pm-ks-v num" }, fmtStat(x.def, x.v)),
      x.pb != null && S.showRanks ? el("div", { class: "pm-pbar", role: "img", "aria-label": `Better than ${x.pb}% of players` }, el("span", { style: `width:${Math.max(2, x.pb)}%` })) : el("span", { class: "pm-pbar none" }),
      el("span", { class: "pm-ks-r num muted" }, x.rank && S.showRanks ? S.ordinal(x.rank) : ""),
    ]))) : el("p", { class: "pm-line muted" }, "No scoring, driving or putting stats in this data."),
    btn, open && tableBox ? el("div", { class: "pm-table" }, tableBox) : null,
  ]);
}

// ---- Getting better or worse: the last 12 rounds against the 12 before (or 48 vs 48) ----
export function trendsBlock(S, f) {
  if (!S.me) return null;
  const { mine } = cats(S, f);
  const ordered = [...mine].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const fu = formUnits(S, ordered), ev = S.eventMode, nS = formN(ev), nL = ev ? 12 : 48, unit = ev ? "events" : "rounds";
  if (fu.length < 2 * Math.min(nS, 4)) return null;
  const longOK = fu.length >= 2 * nL, useLong = !!S.st.trendLong && longOK;
  const n = Math.min(useLong ? nL : nS, Math.floor(fu.length / 2));
  const lastU = fu.slice(-n), prevU = fu.slice(-2 * n, -n), last = lastU.flat(), prev = prevU.flat();
  const ks = S.catsAvail.map(([k]) => k);
  const rows = ks.map((k) => ({ k, a: S.perRoundOf(prev, k), b: S.perRoundOf(last, k) })).filter((x) => x.a != null && x.b != null).map((x) => ({ ...x, d: x.b - x.a }));
  const ta = S.perRoundOf(prev), tb = S.perRoundOf(last), td = tb - ta, flat = 0.05;
  const word = Math.abs(td) < flat ? "Holding steady" : td > 0 ? "Getting better" : "Getting worse", tone = Math.abs(td) < flat ? "flat" : td > 0 ? "gain" : "loss";
  const seg = el("div", { class: "seg seg-sm pm-seg", role: "group", "aria-label": "Which rounds" }, [[false, `Last ${Math.min(nS, n)} vs ${Math.min(nS, n)} before`], [true, `Last ${nL} vs ${nL} before`]].map(([lg, l]) => {
    const cur = useLong === lg, dis = lg && !longOK;
    const b = el("button", { type: "button", class: `seg-btn${cur ? " on" : ""}`, "aria-pressed": String(cur), disabled: dis, title: dis ? `Needs ${2 * nL} ${unit}` : null }, l);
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
  const rng = (u) => `${shortD(u[0]?.[0]?.date)} – ${shortD(u.at(-1)?.at(-1)?.date)}`;
  return el("section", { class: "pm-block pm-trend" }, [
    head("GETTING BETTER OR WORSE", null, seg),
    el("div", { class: `pm-verdict ${tone}` }, [el("span", { class: "pm-ico", "aria-hidden": "true" }, tone === "gain" ? "▲" : tone === "loss" ? "▼" : "●"), el("div", {}, [
      el("b", {}, word), el("div", { class: "num" }, `SG: Total ${sgTxt(ta)} → ${sgTxt(tb)} (${sgTxt(td)})`)])]),
    el("ul", { class: "pm-take" }, tk.map((t) => el("li", {}, t))),
    el("div", { class: "pm-key pm-dates" }, [el("span", { class: "pm-kv" }, [el("span", { class: "pm-dot hollow" }), ` ${n} ${unit} before: ${rng(prevU)}`]), el("span", { class: "pm-kv" }, [el("span", { class: "pm-dot" }), ` Last ${n}: ${rng(lastU)}`])]),
    el("div", { class: "pm-dbl-list" }, rows.map((x) => {
      const t = Math.abs(x.d) < flat ? "flat" : x.d > 0 ? "gain" : "loss", l = Math.min(x.a, x.b), r = Math.max(x.a, x.b);
      return el("div", { class: "pm-dbl" }, [
        el("div", { class: "pm-cat-top" }, [el("span", { class: "pm-cat-name" }, NAME[x.k]), el("span", { class: `num pm-chg ${t}` }, t === "flat" ? "● no change" : `${t === "gain" ? "▲" : "▼"} ${sgTxt(x.d)}`)]),
        el("div", { class: "pm-track", "aria-hidden": "true" }, [lo < 0 ? el("span", { class: "pm-zero", style: `left:${pos(0)}` }) : null, el("span", { class: `pm-span ${t}`, style: `left:${pos(l)};width:calc(${pos(r)} - ${pos(l)})` }), el("span", { class: "pm-dot hollow", style: `left:${pos(x.a)}` }), el("span", { class: `pm-dot ${t}`, style: `left:${pos(x.b)}` })]),
        el("div", { class: "pm-cat-sub num" }, `${sgTxt(x.a)} → ${sgTxt(x.b)}`),
      ]);
    })),
  ]);
}

// ---- Gap to a rank: the player against whoever is ranked #N, category by category ----
export const gapTarget = (r) => (r <= 1 ? 2 : r <= 5 ? 1 : Math.floor((r - 1) / 5) * 5);
export function gapBlock(S, f) {
  if (!S.me || !S.showRanks || S.catsAvail.length < 2) return null;
  const { mine, field } = cats(S, f);
  const tr = S.rankAmong(field, S.me.key);
  if (!tr.rank || tr.of < 2) return null;
  const st = S.st, sig = `${S.me.key}|${tr.rank}|${tr.of}`;
  if (st.gapFor !== sig || !(st.gapRank >= 1 && st.gapRank <= tr.of)) { st.gapFor = sig; st.gapRank = Math.min(tr.of, gapTarget(tr.rank)); }
  let t = st.gapRank === tr.rank ? (tr.rank > 1 ? tr.rank - 1 : 2) : st.gapRank;
  t = Math.max(1, Math.min(tr.of, t));
  const them = tr.vals[t - 1], tp = field.find((p) => p.key === them?.key);
  if (!tp) return null;
  const step = (d) => { let n = t + d; if (n === tr.rank) n += d; if (n < 1 || n > tr.of) return; st.gapRank = n; S.draw(); };
  const minus = el("button", { type: "button", class: "pm-step", "aria-label": "Compare with a better rank", disabled: t - 1 < 1 || (t - 1 === tr.rank && t - 2 < 1) }, "−");
  const plus = el("button", { type: "button", class: "pm-step", "aria-label": "Compare with a lower rank", disabled: t + 1 > tr.of || (t + 1 === tr.rank && t + 2 > tr.of) }, "+");
  minus.addEventListener("click", () => step(-1)); plus.addEventListener("click", () => step(1));
  const rows = S.catsAvail.map(([k]) => ({ k, d: (S.perRoundOf(mine, k) ?? 0) - (S.perRoundOf(tp.rounds, k) ?? 0) }));
  const total = S.perRoundOf(mine) - them.v;
  const ahead = rows.filter((x) => x.d >= 0.005), behind = rows.filter((x) => x.d < -0.005);
  const tot = total >= 0 ? `Already ${Math.abs(total).toFixed(2)} ahead of #${t}.` : `${Math.abs(total).toFixed(2)} strokes per round behind #${t}.`;
  const where = !behind.length ? "Ahead in every category." : !ahead.length ? "Behind in every category."
    : behind.length === 1 ? `Ahead everywhere except ${LOW[behind[0].k]}.` : ahead.length === 1 ? `Behind everywhere except ${LOW[ahead[0].k]}.`
      : `Ahead ${list(ahead.map((x) => LOW[x.k]))}; behind ${list(behind.map((x) => LOW[x.k]))}.`;
  const max = Math.max(0.3, ...rows.map((x) => Math.abs(x.d)));
  return el("section", { class: "pm-block pm-gap" }, [
    head("GAP TO A RANK", `Gap to #${t}`, el("div", { class: "pm-stepper", role: "group", "aria-label": "Rank to compare with" }, [minus, el("span", { class: "num", "aria-live": "polite" }, `#${t}`), plus])),
    el("p", { class: "pm-line" }, [el("b", {}, tot), " ", where]),
    el("div", { class: "pm-key" }, [el("span", { class: "pm-sw gain" }), "Ahead", el("span", { class: "pm-sw loss" }), "Behind", el("span", { class: "muted" }, "strokes per round")]),
    el("div", { class: "pm-cat-list" }, rows.map((x) => { const w = Math.min(50, (Math.abs(x.d) / max) * 50);
      return el("div", { class: "pm-cat static" }, [
        el("div", { class: "pm-cat-top" }, [el("span", { class: "pm-cat-name" }, NAME[x.k]), el("span", { class: `pm-cat-v num ${x.d >= 0 ? "gain" : "loss"}` }, sgTxt(x.d))]),
        el("div", { class: "pm-zbar", "aria-hidden": "true" }, [el("span", { class: "pm-zero" }), el("span", { class: `pm-fill ${x.d >= 0 ? "gain" : "loss"}`, style: x.d >= 0 ? `left:50%;width:${w}%` : `left:${50 - w}%;width:${w}%` })]),
      ]); })),
    el("p", { class: "pm-foot" }, `Now #${tr.rank} of ${tr.of}. Against the player ranked #${t} (${sgTxt(them.v)}).`),
  ]);
}

// ======================== (update 1161) What if, Recent Performance vs Their Best, Drop the worst rounds ========================
const totOf = (rd) => { let t = 0; for (const x of rd.shots) t += x.sg; return t; };
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const lastName = (S) => (S.me?.label ? S.me.label.split(/\s+/).at(-1) : "This player");

// ---- What if: a slider per category; the new SG: Total, where it would rank, and the stats that usually go with it ----
const STAT_FOR = { OTT: ["fwy", "drive"], APP: ["gir"], ARG: ["ud"], PUTT: ["putts"] };
export function whatIfBlock(S, f) {
  if (!S.me || !S.showRanks || S.catsAvail.length < 2) return null;
  const { mine, field } = cats(S, f);
  const tr = S.rankAmong(field, S.me.key);
  if (!tr.rank || tr.of < 3) return null;
  const st = S.st; if (!st.wi || st.wi.key !== S.me.key) st.wi = { key: S.me.key };
  const ks = S.catsAvail.map(([k]) => k), now = S.perRoundOf(mine);
  const cur = Object.fromEntries(ks.map((k) => [k, S.perRoundOf(mine, k) ?? 0]));
  const others = tr.vals.filter((x) => x.key !== S.me.key);
  const ranked = S.rankedField(field), labelOf = new Map(field.map((p) => [p.key, p.label || "Player"]));
  // the field: each category against each traditional stat, a straight-line fit (for "To get there")
  const fit = (c, k) => { const pts = ranked.map((p) => [S.perRoundOf(p.rounds, c), statOf(p.rounds, k)]).filter(([x, y]) => x != null && y != null);
    if (pts.length < 20) return null; const mx = mean(pts.map((q) => q[0])), my = mean(pts.map((q) => q[1]));
    let sxy = 0, sxx = 0, syy = 0; for (const [x, y] of pts) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
    if (!sxx || !syy || (sxy * sxy) / (sxx * syy) < 0.05) return null; return sxy / sxx; };
  const outs = {}, res = el("div", { class: "pm-wi-res" });
  const sliders = ks.map((k) => {
    const v0 = Number(st.wi[k]) || 0;
    const out = el("span", { class: "num pm-wi-v" }); outs[k] = out;
    const r = el("input", { type: "range", min: "-0.5", max: "1", step: "0.05", value: String(v0), class: "pm-range", "aria-label": `${NAME[k]}: change in strokes gained per round` });
    r.addEventListener("input", () => { st.wi[k] = Number(r.value); paint(); });
    return el("label", { class: "pm-wi-row" }, [el("div", { class: "pm-cat-top" }, [el("span", { class: "pm-cat-name" }, NAME[k]), out]), r]);
  });
  const reset = el("button", { type: "button", class: "pm-link pm-small" }, "Reset");
  reset.addEventListener("click", () => { st.wi = { key: S.me.key }; S.draw(); });
  function paint() {
    let add = 0; for (const k of ks) { const d = Number(st.wi[k]) || 0; add += d; outs[k].textContent = Math.abs(d) < 0.001 ? sgTxt(cur[k]) : `${sgTxt(cur[k])} → ${sgTxt(cur[k] + d)}`; outs[k].className = `num pm-wi-v ${d > 0.001 ? "gain" : d < -0.001 ? "loss" : ""}`; }
    const nt = now + add, nr = others.filter((x) => x.v > nt).length + 1;
    const list = [...others.map((x) => ({ ...x, l: labelOf.get(x.key) })), { key: "__wi", v: nt, l: `${lastName(S)}, what if` }].sort((a, b) => b.v - a.v);
    const i = list.findIndex((x) => x.key === "__wi"), lo = Math.max(0, Math.min(i - 2, list.length - 5));
    const rows = list.slice(lo, lo + 5).map((x, j) => el("div", { class: `pm-lb${x.key === "__wi" ? " on" : ""}` }, [el("span", { class: "num" }, `#${lo + j + 1}`), el("span", {}, x.l), el("span", { class: "num" }, sgTxt(x.v))]));
    const nowRow = el("div", { class: "pm-lb was" }, [el("span", { class: "num" }, `#${tr.rank}`), el("span", {}, `${lastName(S)}, now`), el("span", { class: "num" }, sgTxt(now))]);
    const ups = ks.filter((k) => (Number(st.wi[k]) || 0) > 0.001);
    const tgD = ups.flatMap((k) => STAT_FOR[k].map((sk) => { const m = statOf(mine, sk), b = fit(k, sk); if (m == null || b == null) return null; const def = statDef(sk);
      let t = m + b * st.wi[k]; if (def.pct) t = Math.max(0, Math.min(100, t)); return { sk, def, m, t }; }).filter(Boolean));
    const tg = tgD.map(({ sk, def, m, t }) => el("div", { class: "pm-tg" }, [el("span", {}, KEY_NAME[sk] || def.label), el("span", { class: "num muted" }, fmtStat(def, m)), el("span", { class: "num" }, el("b", {}, `about ${fmtStat(def, t)}`))]));
    /* (update 1162) a 4-week practice plan to get there */
    const planBtn = ups.length ? el("button", { type: "button", class: "pm-cta pm-cta2" }, [el("span", {}, "Make a practice plan to get there"), el("small", {}, "4 weeks \u00b7 2 sessions a week")]) : null;
    planBtn?.addEventListener("click", () => openPlan(S, { ups, cur, wi: { ...st.wi }, now, nt, nr, tr, tgD, mine, field }));
    mount(res, [
      el("p", { class: "pm-line" }, add === 0 ? "Move a slider to see where the extra strokes would put them." : [el("b", {}, `SG: Total ${sgTxt(now)} → ${sgTxt(nt)}`), ` · about #${nr} of ${tr.of} (now #${tr.rank}).`]),
      el("div", { class: "pm-lb-list" }, [...rows, nr !== tr.rank ? nowRow : null]),
      ups.length ? el("div", { class: "pm-get" }, [el("p", { class: "pm-kick" }, "TO GET THERE"), tg.length ? el("div", { class: "pm-tg-list" }, [el("div", { class: "pm-tg hd" }, [el("span", {}, ""), el("span", {}, "NOW"), el("span", {}, "TARGET")]), ...tg])
        : el("p", { class: "pm-line" }, `${list2(ups.map((k) => `${LOW[k]} ${sgTxt(cur[k])} → ${sgTxt(cur[k] + st.wi[k])}`))} strokes per round.`),
        tg.length ? el("p", { class: "pm-foot" }, "Targets: what players who gain that much more in the category usually have (a best fit across this field).") : null, planBtn]) : null,
    ]);
  }
  paint();
  return el("section", { class: "pm-block pm-wi" }, [head("WHAT IF?", "Hypothetical rankings", reset), el("p", { class: "pm-foot pm-top" }, "Change in strokes gained per round, by category"), el("div", { class: "pm-wi-list" }, sliders), res]);
}
const list2 = (a) => { const t = list(a); return t.charAt(0).toUpperCase() + t.slice(1); };

// ---- Recent Performance vs Their Best: the last N rounds against their best (rounds, contender rounds or best stretch) ----
export function recentBestBlock(S, f) {
  if (!S.me) return null;
  const { mine, field } = cats(S, f);
  const season = [...mine].sort((a, b) => String(a.date).localeCompare(String(b.date)) || (Number(a.roundNo) || 0) - (Number(b.roundNo) || 0));
  if (season.length < 10) return null;
  const st = S.st, mode = ["best", "contender", "stretch"].includes(st.rbMode) ? st.rbMode : "best";
  const N = Math.max(3, Math.min(season.length - 3, Number(st.rbN) || 12)), M = Math.max(3, Math.min(season.length, Number(st.rbM) || 18));
  const recent = season.slice(-N);
  const tr = S.showRanks ? S.rankAmong(field, S.me.key) : null, lvl = tr?.vals?.[Math.min(9, (tr.vals.length || 1) - 1)]?.v;
  let best = [], what = "";
  if (mode === "best") { best = [...season].sort((a, b) => totOf(b) - totOf(a)).slice(0, M); what = `their best ${M} rounds`; }
  else if (mode === "contender") { const bar = lvl ?? 0; best = season.filter((rd) => totOf(rd) >= bar); what = `their ${best.length} rounds at a #10 level (${sgTxt(bar)} or better)`; }
  else { let bi = 0, bs = -Infinity, sum = 0; const t = season.map(totOf), m = Math.min(M, season.length);
    for (let i = 0; i < t.length; i++) { sum += t[i]; if (i >= m) sum -= t[i - m]; if (i >= m - 1 && sum > bs) { bs = sum; bi = i - m + 1; } }
    best = season.slice(bi, bi + m); what = `their best ${m}-round stretch (${shortD(best[0]?.date)} – ${shortD(best.at(-1)?.date)})`; }
  const seg = el("div", { class: "seg seg-sm pm-seg", role: "group", "aria-label": "Compare with" }, [["best", "Best rounds"], ["contender", "Contender"], ["stretch", "Best stretch"]].map(([v, l]) => {
    const on = v === mode, b = el("button", { type: "button", class: `seg-btn${on ? " on" : ""}`, "aria-pressed": String(on) }, l);
    b.addEventListener("click", () => { if (!on) { st.rbMode = v; S.draw(); } }); return b; }));
  const stepper = (label, val, min, max, set, dis = false) => { const m = el("button", { type: "button", class: "pm-step", "aria-label": `Fewer ${label.toLowerCase()}`, disabled: dis || val <= min }, "−"), p = el("button", { type: "button", class: "pm-step", "aria-label": `More ${label.toLowerCase()}`, disabled: dis || val >= max }, "+");
    m.addEventListener("click", () => set(val - 1)); p.addEventListener("click", () => set(val + 1));
    return el("div", { class: `pm-stp${dis ? " off" : ""}` }, [el("span", { class: "pm-stp-l" }, label), el("div", { class: "pm-stepper" }, [m, el("span", { class: "num" }, String(val)), p])]); };
  const steps = el("div", { class: "pm-stps" }, [stepper("Recent rounds", N, 3, season.length - 3, (v) => { st.rbN = v; S.draw(); }), stepper("Their best rounds", mode === "contender" ? best.length : M, 3, season.length, (v) => { st.rbM = v; S.draw(); }, mode === "contender")]);
  const top = el("section", { class: "pm-block pm-rb" }, [head("RECENT PERFORMANCE VS THEIR BEST", null, null), seg, steps]);
  if (best.length < 3) { top.append(el("p", { class: "pm-line" }, `Fewer than 3 rounds at a #10 level this season, so nothing to compare with yet. Try Best rounds.`)); return top; }
  const a = mean(recent.map(totOf)), b = mean(best.map(totOf));
  // where the gap is: each category and distance, strokes gained per round
  const per = (rs) => { const m = new Map(); for (const rd of rs) for (const x of rd.shots) { const k = `${x.cat}|${x.dist || ""}`; m.set(k, (m.get(k) || 0) + x.sg); } for (const [k, v] of m) m.set(k, v / rs.length); return m; };
  const pr = per(recent), pb = per(best), keys = new Set([...pr.keys(), ...pb.keys()]);
  const gaps = [...keys].map((k) => { const [c, d] = k.split("|"); return { c, d: d || null, r: pr.get(k) || 0, b: pb.get(k) || 0 }; }).map((x) => ({ ...x, g: x.b - x.r })).filter((x) => x.g > 0.01).sort((x, y) => y.g - x.g);
  // the drill's goal from the best rounds' own stat at that distance, when the data has one
  const tgtOf = (c, d) => { for (const re of goalStatsFor(c, d)) { let t = 0, w = 0, k0 = null; for (const rd of best) for (const o of rd.obs || []) if (o.cat === c && (o.dist || null) === d && re.test(o.k) && Number.isFinite(o.v)) { t += o.v * (o.w || 1); w += o.w || 1; k0 = o.k; }
    if (w) return { k: k0, def: statDef(k0), ve: t / w, exact: true }; } return null; };
  if (!st.rbOff || typeof st.rbOff !== "object" || st.rbOff instanceof Set) st.rbOff = {}; /* ticked off: a plain object, so the page state can be saved */
  /* the 3 biggest, one drill each (Par 4 and Par 5 tee shots are the same drill: the next gap instead) */
  const seen = new Set(), items = [];
  for (const x of gaps) { if (items.length >= 3) break; const dr = drillFor(x.c, x.d, tgtOf(x.c, x.d)); const dk = dr ? `${dr.kind}|${dr.dist || ""}|${dr.title}` : `${x.c}|${x.d}`; if (seen.has(dk)) continue; seen.add(dk);
    if (dr) dr.from = mode === "stretch" ? "best stretch" : mode === "contender" ? "contender rounds" : "best rounds"; items.push({ ...x, drill: dr, sig: `${S.me.key}|${x.c}|${x.d || ""}` }); }
  gaps.length = items.length;
  const canAdd = practiceOpen(S.me.key), whose = isMine(S.me.key) || !S.me.label ? "your" : `${S.me.label}’s`;
  const status = el("p", { class: "pm-foot", "aria-live": "polite" });
  const ticked = () => items.filter((x) => x.drill && !st.rbOff[x.sig]);
  const go = el("button", { type: "button", class: "pm-cta" });
  const label = () => { const n = ticked().length; go.textContent = `Create practice session · ${n} ${n === 1 ? "drill" : "drills"}`; go.disabled = !n; };
  go.addEventListener("click", () => { const list = ticked().map((x) => ({ drill: { ...x.drill }, goal: null })); if (!list.length) return;
    planEditor(list, whose, async (edited) => { go.disabled = true;
      try { const { addToPlan } = await import("./practice/plan.js"); const n = await addToPlan(getState(), { items: edited, playerKey: S.me.key, playerLabel: S.me.label });
        mount(status, [`Added ${n} ${n === 1 ? "drill" : "drills"} to ${whose} practice plan. `, el("a", { class: "link", href: isMine(S.me.key) ? "#/practice?tool=PLAN" : `#/practice?tool=PLAN&player=${encodeURIComponent(S.me.key)}` }, "Open Practice →")]);
        edited.forEach((x) => PLAN_ADDED.add(`${S.me.key}|${x.drill.kind}|${x.drill.dist || ""}|${x.drill.lie || ""}`)); }
      catch (err) { console.error(err); mount(status, "Couldn’t add that just now. Try again."); }
      label(); }); });
  const where = (x) => `${NAME[x.c]}${x.d ? `, ${x.d}` : ""}`;
  top.append(...[ /* (the DOM's own append writes null as text: only real nodes) */
    el("div", { class: "pm-trio" }, [["Last " + N, a], ["Best", b], ["Gap", a - b]].map(([l, v], i) => el("div", {}, [el("div", { class: `num pm-big ${i === 2 ? (v >= 0 ? "gain" : "loss") : ""}` }, sgTxt(v)), el("div", { class: "pm-foot" }, l)]))),
    el("p", { class: "pm-line" }, a >= b ? `The last ${N} rounds are as good as ${what}.` : `The last ${N} rounds average ${sgTxt(a)}, ${Math.abs(a - b).toFixed(2)} strokes per round short of ${what}.`),
    gaps.length ? el("p", { class: "pm-kick pm-mt" }, `THE ${gaps.length === 1 ? "BIGGEST GAP" : `${gaps.length} BIGGEST GAPS`}`) : null,
    ...items.map((x) => { const on = !!x.drill && !st.rbOff[x.sig];
      const cb = el("input", { type: "checkbox", checked: on, disabled: !x.drill || !canAdd, "aria-label": `Include a drill for ${where(x)}` });
      cb.addEventListener("change", () => { if (cb.checked) delete st.rbOff[x.sig]; else st.rbOff[x.sig] = 1; label(); });
      return el("label", { class: "pm-gaprow" }, [canAdd ? cb : null, el("div", {}, [
        el("div", { class: "pm-cat-top" }, [el("span", { class: "pm-cat-name" }, where(x)), el("span", { class: "num pm-cat-v loss" }, `−${x.g.toFixed(2)}`)]),
        el("div", { class: "pm-cat-sub num" }, `${sgTxt(x.r)} → target ${sgTxt(x.b)} strokes per round`),
        x.drill ? el("p", { class: "pm-drill" }, drillLine(x.drill)) : null])]); }),
    gaps.length && canAdd ? go : null, gaps.length && canAdd ? status : null,
    gaps.length && !canAdd ? el("p", { class: "pm-foot" }, "Drills can be added to the practice plan by the player or their coach.") : null,
  ].filter((x) => x instanceof Node));
  label();
  return top;
}

// ---- Drop the worst rounds: how many of their worst rounds would have to go to average what #1 / 5 / 10 / 25 / 50 / 100 do ----
export function dropBlock(S, f) {
  if (!S.me || !S.showRanks) return null;
  const { mine, field } = cats(S, f);
  const tr = S.rankAmong(field, S.me.key);
  if (!tr.rank || mine.length < 8) return null;
  const tots = mine.map(totOf).sort((a, b) => a - b), n = tots.length, sum = tots.reduce((x, y) => x + y, 0);
  const targets = [1, 5, 10, 25, 50, 100].filter((t) => t < tr.rank && t <= tr.of);
  const sgN = (x) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(2)}`;
  if (!targets.length) return el("section", { class: "pm-block pm-drop" }, [head("DROP THE WORST ROUNDS", null), el("p", { class: "pm-line" }, `Already #1 of ${tr.of} with every round counted.`)]);
  const cap = Math.floor(n / 2);
  const rows = targets.map((t) => { const T = tr.vals[t - 1].v; let s = sum, k = 0; while (k <= cap && s / (n - k) < T) { s -= tots[k]; k++; } return { t, T, k: k <= cap ? k : null, avg: k <= cap ? s / (n - k) : null }; });
  const st = S.st; let sel = rows.find((x) => x.t === st.dropT && x.k != null) || [...rows].reverse().find((x) => x.k != null) || null;
  // the chart: every round, worst to best; the rounds to drop for the target picked in orange; a line where each target cuts
  const W = 360, H = 150, P = 4, lo = Math.min(0, tots[0]), hi = Math.max(0, tots[n - 1]), y = (v) => P + (1 - (v - lo) / (hi - lo || 1)) * (H - 2 * P), bw = (W - 2 * P) / n;
  const NS = "http://www.w3.org/2000/svg", mk = (tag, at, kids = []) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); kids.forEach((c) => e.append(c)); return e; };
  const svg = mk("svg", { viewBox: `0 0 ${W} ${H + 16}`, class: "pm-drop-svg", role: "img", "aria-label": `Every round's strokes gained, worst to best${sel ? `; the worst ${sel.k} in orange` : ""}` });
  tots.forEach((v, i) => { const r = mk("rect", { x: (P + i * bw + Math.min(1, bw * 0.15)).toFixed(1), y: Math.min(y(v), y(0)).toFixed(1), width: Math.max(1, bw - Math.min(2, bw * 0.3)).toFixed(1), height: Math.max(1, Math.abs(y(v) - y(0))).toFixed(1), rx: "1", class: sel && i < sel.k ? "pm-r drop" : "pm-r" });
    r.append(mk("title", {}, [document.createTextNode(`${sgN(v)} strokes gained`)])); svg.append(r); });
  svg.append(mk("line", { x1: P, x2: W - P, y1: y(0), y2: y(0), class: "pm-r0" }));
  rows.filter((x) => x.k).forEach((x, j) => { const xx = P + x.k * bw; svg.append(mk("line", { x1: xx, x2: xx, y1: 0, y2: H, class: `pm-cut${sel && x.t === sel.t ? " on" : ""}` }), mk("text", { x: xx + 2, y: H + 12 - (j % 2) * 0, class: `pm-cut-t${sel && x.t === sel.t ? " on" : ""}`, "text-anchor": "start" }, [document.createTextNode(`#${x.t}`)])); });
  const table = el("div", { class: "pm-dt" }, [el("div", { class: "pm-dt-r hd" }, [el("span", {}, "RANK"), el("span", {}, "THEIR AVERAGE"), el("span", {}, "ROUNDS TO DROP"), el("span", {}, "NEW AVERAGE")]),
    ...rows.map((x) => { const on = sel && x.t === sel.t, r = el("button", { type: "button", class: `pm-dt-r${on ? " on" : ""}`, "aria-pressed": String(!!on), disabled: x.k == null }, [el("span", { class: "num" }, `#${x.t}`), el("span", { class: "num" }, sgN(x.T)), el("span", { class: "num" }, x.k == null ? "Over half" : x.k === 0 ? "None" : `${x.k} (${Math.round((x.k / n) * 100)}%)`), el("span", { class: "num" }, x.avg == null ? "—" : sgN(x.avg))]);
      r.addEventListener("click", () => { st.dropT = x.t; S.draw(); }); return r; })]);
  const take = sel ? (sel.k === 0 ? `Already averaging what #${sel.t} does.` : `Drop the worst ${sel.k} of ${n} rounds (${Math.round((sel.k / n) * 100)}%) and they’d average ${sgN(sel.avg)}, enough for about #${sel.t}.`) : `Even dropping half the rounds wouldn’t reach #${targets.at(-1)}.`;
  return el("section", { class: "pm-block pm-drop" }, [head("DROP THE WORST ROUNDS", "How many bad rounds cost them", null),
    el("p", { class: "pm-line" }, [el("b", {}, take), ` Now #${tr.rank} of ${tr.of} (${sgN(S.perRoundOf(mine))} per round).`]),
    el("div", { class: "pm-key" }, [el("span", { class: "pm-sw loss" }), "Rounds to drop", el("span", { class: "pm-sw mid" }), "Rounds kept", el("span", { class: "muted" }, "worst → best")]),
    el("div", { class: "pm-drop-body" }, [svg, table]), el("p", { class: "pm-foot" }, "Strokes gained per round. Tap a rank to show its cut. Other players’ averages stay as they are.")]);
}

// ======================== (update 1162) The practice plan from What if?: 4 weeks, 2 sessions a week ========================
const WEEKS = [["Build the base", "Learn the drills and set a first score."], ["Add pressure", "Keep score every set; a missed set starts again."], ["Harder shots", "The tougher end of each range: longer, odd lies, a smaller target."], ["Test", "The week 1 drills again: beat your week 1 scores."]];
function openPlan(S, x) {
  const { ups, cur, wi, now, nt, nr, tr, tgD, mine, field } = x;
  const ranked = S.rankedField(field), top = ranked.map((p) => ({ p, v: S.perRoundOf(p.rounds) })).filter((q) => q.v != null).sort((a, b) => b.v - a.v).slice(0, 10).map((q) => q.p);
  const perDist = (rounds, c) => { const m = new Map(); if (!rounds.length) return m; for (const rd of rounds) for (const sh of rd.shots) if (sh.cat === c) m.set(sh.dist || "", (m.get(sh.dist || "") || 0) + sh.sg); for (const [k, v] of m) m.set(k, v / rounds.length); return m; };
  const topRounds = top.flatMap((p) => p.rounds);
  const tgtOf = (c, d) => { for (const re of goalStatsFor(c, d)) { let t = 0, w = 0, k0 = null; for (const rd of topRounds) for (const o of rd.obs || []) if (o.cat === c && (o.dist || null) === d && re.test(o.k) && Number.isFinite(o.v)) { t += o.v * (o.w || 1); w += o.w || 1; k0 = o.k; }
    if (w) return { k: k0, def: statDef(k0), ve: t / w, exact: true }; } return null; };
  // each category moved: its distances with the most room against the top 10 (theirs less the player's, strokes per round)
  const byCat = [...ups].sort((a, b) => (wi[b] || 0) - (wi[a] || 0)).map((c) => { const mineD = perDist(mine, c), topD = new Map(); const tps = top.map((p) => perDist(p.rounds, c));
    for (const m of tps) for (const [k, v] of m) topD.set(k, (topD.get(k) || 0) + v / tps.length);
    return [...new Set([...mineD.keys(), ...topD.keys()])].map((d) => ({ c, d: d || null, room: (topD.get(d) || 0) - (mineD.get(d) || 0) })).sort((a, b) => b.room - a.room); });
  const picks = [], seen = new Set();
  for (let i = 0; picks.length < 4 && i < 6; i++) for (const list of byCat) { const g = list[i]; if (!g || picks.length >= 4) continue; const dr = drillFor(g.c, g.d, tgtOf(g.c, g.d)); if (!dr) continue;
    const k = `${dr.kind}|${dr.dist || ""}|${dr.title}`; if (seen.has(k)) continue; seen.add(k); dr.from = "top 10’s rounds"; picks.push({ ...g, drill: dr }); }
  if (!picks.length) return;
  const A = picks[0], B = picks[1] || picks[0], C = picks[2] || A, D = picks[3] || B;
  const weeks = [[A, B], [C, D], [A, C === A ? B : C], [A, B]];
  const mon = (() => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + (((8 - d.getDay()) % 7) || 7)); return d; })();
  const wkDate = (i) => new Date(mon.getTime() + i * 7 * 864e5).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const usedIn = (p) => weeks.map((w, i) => (w.includes(p) ? i + 1 : null)).filter(Boolean);
  const canAdd = practiceOpen(S.me.key), whose = isMine(S.me.key) || !S.me.label ? "your" : `${S.me.label}’s`;
  const N_CHECK = 8;
  const goals = Object.fromEntries(ups.map((c) => [c, { stat: `sg${c}`, target: Math.round((cur[c] + wi[c]) * 100) / 100, measure: "round", when: "nextN", n: N_CHECK }]));
  const items = () => picks.map((p) => { const wk = usedIn(p); const first = picks.find((q) => q.c === p.c) === p;
    return { drill: { ...p.drill, what: `${p.drill.what}. What-if plan: week${wk.length > 1 ? "s" : ""} ${list(wk.map(String))}, from ${wkDate(0)}` }, goal: first ? { ...goals[p.c] } : null }; });
  const title = ups.length === 1 ? `${NAME[ups[0]]}: ${sgTxt(cur[ups[0]])} → ${sgTxt(cur[ups[0]] + wi[ups[0]])}` : ups.map((c) => `${NAME[c]} ${sgTxt(wi[c])}`).join(" · ");
  const dlg = el("dialog", { class: "pm-plan", "aria-label": "Practice plan" });
  const close = () => { try { dlg.close(); } catch { /* */ } dlg.remove(); };
  dlg.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  const back = el("button", { type: "button", class: "pm-plan-x", "aria-label": "Back to Player Stats" }, "‹");
  back.addEventListener("click", close);
  const status = el("p", { class: "pm-foot", "aria-live": "polite" });
  const send = async (list, btns) => { btns.forEach((b) => { b.disabled = true; });
    try { const { addToPlan } = await import("./practice/plan.js"); const n = await addToPlan(getState(), { items: list, playerKey: S.me.key, playerLabel: S.me.label });
      list.forEach((y) => PLAN_ADDED.add(`${S.me.key}|${y.drill.kind}|${y.drill.dist || ""}|${y.drill.lie || ""}`));
      const g = list.filter((y) => y.goal).length;
      mount(status, [`Saved: ${n} ${n === 1 ? "drill" : "drills"} in ${whose} practice plan${g ? ` and ${g} ${g === 1 ? "goal" : "goals"} in Goals` : ""}. `, el("a", { class: "link", href: isMine(S.me.key) ? "#/practice?tool=PLAN" : `#/practice?tool=PLAN&player=${encodeURIComponent(S.me.key)}` }, "Open Practice →")]);
      btns.forEach((b) => { b.textContent = "✓ Saved"; }); }
    catch (err) { console.error(err); btns.forEach((b) => { b.disabled = false; }); mount(status, "Couldn’t save that just now. Try again."); } };
  const save = el("button", { type: "button", class: "pm-cta", disabled: !canAdd }, "Save plan to Practice");
  const edit = el("button", { type: "button", class: "pm-ghost", disabled: !canAdd }, "Edit");
  save.addEventListener("click", () => send(items(), [save, edit]));
  edit.addEventListener("click", () => planEditor(items(), whose, (edited) => send(edited, [save, edit]), el("p", { class: "muted small" }, "The 4-week plan's drills and goals.")));
  const sec = (kick, kids, cls = "") => el("section", { class: `pm-plan-sec ${cls}` }, [el("p", { class: "pm-kick" }, kick), ...kids]);
  mount(dlg, el("div", { class: "pm-plan-in" }, [
    el("header", { class: "pm-plan-top" }, [back, el("span", {}, "Practice plan"), el("span", { class: "muted pm-plan-who" }, S.me.label || "")]),
    el("div", { class: "pm-plan-scroll" }, [
      el("section", { class: "pm-plan-sec pm-plan-hero" }, [el("p", { class: "pm-kick" }, "FROM WHAT IF?"), el("h2", {}, title),
        el("p", { class: "pm-line" }, [`If it gets there: SG: Total ${sgTxt(nt)}, about `, el("b", { class: "gain" }, `#${nr}`), ` (now #${tr.rank}, ${sgTxt(now)}).`]),
        el("div", { class: "pm-trio" }, [["4", "weeks"], ["8", "sessions"], ["~60", "min each"]].map(([v, l]) => el("div", {}, [el("div", { class: "num pm-big" }, v), el("div", { class: "pm-foot" }, l)])))]),
      sec("TARGETS", [el("div", { class: "pm-tg-list" }, [el("div", { class: "pm-tg hd" }, [el("span", {}, ""), el("span", {}, "NOW"), el("span", {}, "TARGET")]),
        ...ups.map((c) => el("div", { class: "pm-tg" }, [el("span", {}, `${NAME[c]}, SG / round`), el("span", { class: "num muted" }, sgTxt(cur[c])), el("span", { class: "num" }, el("b", {}, sgTxt(cur[c] + wi[c])))])),
        ...tgD.map(({ sk, def, m, t }) => el("div", { class: "pm-tg" }, [el("span", {}, KEY_NAME[sk] || def.label), el("span", { class: "num muted" }, fmtStat(def, m)), el("span", { class: "num" }, el("b", {}, `about ${fmtStat(def, t)}`))]))])]),
      sec("THE 4 WEEKS", weeks.map((w, i) => el("div", { class: "pm-wk" }, [
        el("div", { class: "pm-cat-top" }, [el("b", {}, `Week ${i + 1} · ${WEEKS[i][0]}`), el("span", { class: "pm-foot" }, wkDate(i))]),
        el("p", { class: "pm-foot pm-wk-n" }, WEEKS[i][1]),
        ...[...new Set(w)].map((p) => el("div", { class: "pm-ss" }, [el("span", {}, [el("b", {}, p.drill.title), el("span", { class: "muted" }, ` · ${p.drill.reps} ${p.c === "PUTT" ? "putts" : "balls"} × 3 sets`)]), el("span", { class: "pm-tag" }, goalText(p.drill))]))]))),
      sec("CHECK-IN", [el("p", { class: "pm-line" }, ["Saving also adds ", el("b", {}, ups.length === 1 ? "a goal" : `${ups.length} goals`), ` to Goals: ${list(ups.map((c) => `${LOW[c]} ${sgTxt(cur[c] + wi[c])} per round`))} over the next ${N_CHECK} rounds. Goals tracks it from the rounds as they come in.`]),
        el("p", { class: "pm-foot" }, "Drills come from the distances where the top 10 gain the most over this player. Goals per set come from the top 10’s own stats there when the data has them; otherwise set a first score and beat it.")]),
    ]),
    el("footer", { class: "pm-plan-foot" }, [canAdd ? null : el("p", { class: "pm-foot" }, "Only the player or their coach can save this plan."), status, el("div", { class: "pm-plan-btns" }, [edit, save])]),
  ]));
  document.body.append(dlg);
  try { dlg.showModal(); } catch { dlg.setAttribute("open", ""); }
}
