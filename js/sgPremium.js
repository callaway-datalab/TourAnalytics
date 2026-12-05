// (update 1160) The new Player Stats blocks: strokes gained by category, Key Stats, Getting better or worse,
// and Gap to a rank. Each function takes S first: the Stats page's state and helpers (see sgDashboard.js).
import { applyFilters, el, fmtSG } from "./sgShared.js";
import { statDef, fmtStat } from "./sg.js";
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
