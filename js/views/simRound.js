/*
 * (update 1251) Simulate Round, rebuilt. Three ways to practise a course with Strategy Maps:
 *   Shot Lab      the shots this course will ask of you (the field's mix here, blended with your history), ranked by
 *                 the strokes at stake (your recent form, else your history), then real shots the field hit here from
 *                 the ranges you pick: the hole, the pin, the green to work with and what the field did from there.
 *   Target Zones  Cal's targets on every hole (the tee shot's aim, the approach's best miss, a par 5's lay-up), in
 *                 order or shuffled: hit it, say whether it finished in the zone.
 *   Play the Round every hole with a random pin, shot by shot (practiceRound.js; the pin sheet first).
 * The numbers: js/simLab.js.
 */
import { el, mount } from "../ui.js";
import { svgEl } from "../practice/scene.js";
import * as L from "../simLab.js";
import { simHeat, geoOf, imageOf, lieAt, CAL_TONE, smooth } from "./prepSimImage.js";
import { pickWho, playerData } from "./coursePrepExtras.js";
import { readFor, headOf, samples } from "../calRead.js";

const ST = { sel: null, reps: 18, log: true, zKinds: ["tee", "app", "lay"], zOrder: "order", zPins: "one", zHoles: "all" };
const sg2 = (v) => (v == null || !Number.isFinite(v) ? "—" : `${v > 0.004 ? "+" : v < -0.004 ? "−" : ""}${Math.abs(v).toFixed(2)}`);
const pct = (v) => (v == null ? "—" : `${Math.round(v * 100)}%`);
const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const ICON = {
  lab: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/></svg>',
  zone: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19c3-1 4-5 8-5s5 4 8 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><ellipse cx="12" cy="8" rx="5" ry="3.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="2.4 2"/><circle cx="12" cy="8" r="1.2" fill="currentColor"/></svg>',
  flag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4m0 0h10l-2 3.5 2 3.5H6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/><ellipse cx="9" cy="21" rx="5" ry="1.3" fill="currentColor" opacity=".45"/></svg>',
};
const ic = (k) => { const s = el("span", { class: "sx-ic" }); s.innerHTML = ICON[k]; return s; };
const crumb = (ctx, course, to = "prepCourse", label = null) => { const b = el("button", { type: "button", class: "link" }, `← ${label || course.name}`); b.addEventListener("click", () => ctx.go({ name: to, course })); return el("p", { class: "crumb" }, b); };
let WHO = null; // the player picked (kept while the app is open)
async function whoPicker(ctx, onPick) {
  const W = await pickWho(ctx, (p) => { WHO = p; onPick(p); });
  if (W.who && !WHO) WHO = W.who;
  return el("span", {}, [W.node, WHO ? el("span", { class: "sx-who-me" }, `${WHO.label}\u2019s numbers`) : null]); /* (update 1587: the top bar's player, for everyone) */
}

/* ================================================ the hub ================================================ */
export async function drawSimHub(ctx, course) {
  const meta = course.heat;
  const par = (course.par || []).reduce((a, b) => a + (b || 0), 0), yds = (course.yards || []).reduce((a, b) => a + (Number(b) || 0), 0);
  const active = (ctx.sessions || []).find((s) => s.cat === "ROUND" && s.mode === "prep" && s.status === "active" && s.course?.name === course.name && s.holes?.some((h) => !h.done));
  const card = (k, kick, title, sub, bits, go, hot = false) => {
    const b = el("button", { type: "button", class: `sx-mode${hot ? " hot" : ""}` }, [
      el("div", { class: "sx-mode-top" }, [ic(k), el("span", { class: "sx-mode-k" }, kick)]),
      el("strong", { class: "sx-mode-t" }, title), el("span", { class: "sx-mode-s" }, sub),
      el("ul", { class: "sx-mode-b" }, bits.map((t) => el("li", {}, t))),
      el("span", { class: "sx-mode-go" }, "Start ›"),
    ]);
    b.addEventListener("click", go); return b;
  };
  const shotLevel = !!meta?.shotLevel || !!meta?.rawChunks;
  const resume = active ? (() => { const done = active.holes.filter((h) => h.done).length, b = el("button", { type: "button", class: "sx-resume" }, [el("span", {}, [el("strong", {}, "Round in progress"), el("span", {}, ` · thru ${done} of ${active.holes.length}`)]), el("span", {}, "Resume ›")]); b.addEventListener("click", () => ctx.go({ name: "round", session: active })); return b; })() : null;
  const whoBox = el("div", { class: "sx-who" });
  mount(ctx.body, [crumb(ctx, course, "prepMenu"), el("section", { class: "sx-hub" }, [
    el("div", { class: "sx-hero" }, [
      el("p", { class: "sx-kick" }, "Simulate Round"), el("h1", { class: "sx-h1" }, course.name),
      el("p", { class: "sx-sub" }, [[course.par?.length ? `${course.par.length} holes` : null, par ? `Par ${par}` : null, yds ? `${yds.toLocaleString()} yds` : null, course.mapEvents].filter(Boolean).join(" · ")]),
      whoBox,
    ]),
    resume,
    el("div", { class: "sx-modes" }, [
      shotLevel ? card("lab", "Shot Lab", "Practise the shots this course will ask of you", "Your shot mix here, ranked by what’s costing you lately, then real shots from the field’s data.", ["How many shots a round from each distance", "What to work on, and why", "The hole, the pin, the green to work with, what the field did"], () => ctx.go({ name: "simLab", course }), true) : null,
      card("zone", "Target Zones", "Hit Cal’s optimal targets", "The tee shot’s aim, the approach’s best miss and the lay-up spot on every hole. In order or shuffled.", ["Every hole, or the ones you pick", "One random pin a hole, or every pin", "Your hit rate by shot type"], () => ctx.go({ name: "simZones", course })),
      card("flag", "Play the Round", "Every hole, a random pin, shot by shot", "Draw a pin sheet, then play it on the range: the hole’s picture, Cal’s targets, and strokes gained on every shot.", ["A pin sheet you can re-draw", "Tap the picture where it finished", "Your card against the Tour"], () => ctx.go({ name: "simPlay", course })),
    ]),
  ])]);
  if (shotLevel) whoPicker(ctx, () => {}).then((n) => mount(whoBox, n ? [el("span", { class: "sx-who-l" }, "Whose game"), n] : null)).catch(() => {});
}

/* ================================================ Shot Lab ================================================ */
const idxMemo = new Map();
async function rawIdx(heat) {
  const k = heat.meta.id;
  if (!idxMemo.has(k)) idxMemo.set(k, (async () => {
    const [{ loadRaw }, { lieName, pinsOn }, { clientKey }] = await Promise.all([import("../courseRaw.js"), import("../courseHeat.js"), import("../data.js")]);
    const rows = await loadRaw(heat.meta);
    // a shot's pin as it shows: a pin the admin combined shows as the combined one; a deleted pin isn't used
    const map = new Map();
    for (const h of Object.keys(heat.data.holes || {})) { const on = pinsOn(heat.meta, heat.data, h); for (const p of on) { map.set(`${h}|${p}`, p); for (const m of heat.data.holes[h].pins[p]?.merged || []) map.set(`${h}|${m}`, p); } }
    return L.indexRaw(rows, { lieName, clientKey, pinMap: (h, p) => map.get(`${h}|${p}`) ?? null });
  })().catch((err) => { idxMemo.delete(k); throw err; }));
  return idxMemo.get(k);
}

export async function drawLab(ctx, course) {
  const body = el("div", { class: "sx-lab" }, el("p", { class: "muted ta-loading" }, "Loading the course…"));
  const whoBox = el("div", { class: "sx-who" });
  mount(ctx.body, [crumb(ctx, course), el("section", { class: "sx-head" }, [el("p", { class: "sx-kick" }, `Shot Lab · ${course.name}`), el("h1", { class: "sx-h1" }, "Your round here, shot by shot"), whoBox]), body]);
  const heat = await simHeat(course.name, course.heat?.id);
  const I = heat?.data?.insights;
  if (!I?.attempts) { mount(body, el("section", { class: "panel" }, el("p", { class: "empty" }, "This course has no shot-level data yet, so there’s no shot mix to build. Target Zones and Play the Round still work."))); return; }
  const pars = course.par?.length ? course.par : Object.values(heat.data.holes).map((h) => h.par);
  const field = L.fieldMix(I, pars);
  let tok = 0;
  const draw = async () => {
    const t = ++tok, who = WHO;
    let prof = null;
    if (who) { mount(body, el("p", { class: "muted ta-loading" }, `Loading ${who.label}’s stats…`)); try { const pd = await playerData(who.key); prof = L.playerProfile(pd.rounds); } catch (err) { console.warn("player", err); } }
    if (t !== tok) return;
    mixView(ctx, course, heat, body, field, prof, who);
  };
  whoPicker(ctx, () => draw()).then((n) => mount(whoBox, n ? [el("span", { class: "sx-who-l" }, "Whose game"), n] : null)).catch(() => {});
  await draw();
}

function mixView(ctx, course, heat, body, field, prof, who) {
  const M = L.shotMix(field, prof);
  const byB = new Map(M.rows.map((r) => [r.b, r]));
  if (!ST.sel || !ST.sel.every((b) => byB.has(b))) ST.sel = M.ranked.slice(0, 3).map((r) => r.b);
  const sel = new Set(ST.sel);
  const total = M.rows.reduce((t, r) => t + r.est, 0);
  const maxE = Math.max(...M.rows.filter((r) => r.b !== L.TEE).map((r) => Math.max(r.est, r.field || 0, r.mine || 0)), 0.5); // (tee shots: off the scale, the bar full)
  const first = who ? who.label.split(" ").at(-1) : null;
  // how it's weighted, in plain words
  const wPct = prof ? Math.round((100 * prof.rounds) / (prof.rounds + L.K_FIELD)) : 0;
  const how = el("section", { class: "sx-how" }, [
    el("p", { class: "sx-how-h" }, "How this is weighted"),
    el("div", { class: "sx-how-g" }, [
      el("div", { class: "sx-how-i" }, [el("span", { class: "sx-src field" }, "Field"), el("p", {}, [el("b", {}, "How often each shot comes up"), ` starts from the field here: ${field.rounds.toLocaleString()} rounds at ${course.name}.`])]),
      prof ? el("div", { class: "sx-how-i" }, [el("span", { class: "sx-src hist" }, "History"), el("p", {}, [`Blended with ${first}’s own mix from `, el("b", {}, `${prof.rounds} rounds`), ` on every course. The field counts as ${L.K_FIELD} rounds’ worth, so ${first}’s history is `, el("b", {}, `${wPct}%`), ` of each number and the field ${100 - wPct}%. Tee shots are the course’s par 4s and 5s.`])]) : null,
      prof ? el("div", { class: "sx-how-i" }, [el("span", { class: "sx-src form" }, "Form"), el("p", {}, [el("b", {}, "What to work on"), ` = shots a round × strokes lost a shot. Strokes lost come from ${first}’s `, el("b", {}, `last ${prof.recentRounds} rounds`), prof.recentFrom ? ` (${prof.recentFrom} to ${prof.recentTo})` : "", ` where they hold ${L.RECENT_MIN}+ shots from that distance (marked Form), else all ${prof.rounds} rounds (marked History).`])])
        : el("div", { class: "sx-how-i" }, [el("span", { class: "sx-src field" }, "Field"), el("p", {}, ["No player picked: everything is the field’s average here, and what to work on is just ", el("b", {}, "what comes up most"), ". Pick a player to rank by their own form."])]),
    ]),
  ]);
  const rows = el("div", { class: "sx-mix" });
  const detail = new Set();
  const drawRows = () => {
    mount(rows, L.GROUPS.map(([g, bins]) => el("div", { class: "sx-grp" }, [el("p", { class: "sx-grp-h" }, g), ...bins.map((b) => {
      const r = byB.get(b), on = sel.has(b), why = L.mixWhy(r, prof);
      const src = r.sgFrom === "recent" ? ["form", "Form"] : r.sgFrom === "history" ? ["hist", "History"] : ["field", "Field"];
      const prio = r.rank && r.rank <= 3 && r.priority > 0;
      const bar = el("span", { class: "sx-bar" }, [el("i", { class: "sx-bar-e", style: `width:${Math.min(100, (100 * r.est) / maxE)}%` }),
        r.field != null && r.b !== L.TEE ? el("b", { class: "sx-tick f", style: `left:${(100 * r.field) / maxE}%`, title: `Field here: ${r.field.toFixed(1)} a round` }) : null,
        r.mine != null && r.b !== L.TEE ? el("b", { class: "sx-tick m", style: `left:${(100 * r.mine) / maxE}%`, title: `Your history: ${r.mine.toFixed(1)} a round` }) : null]);
      const trend = r.trend != null && Math.abs(r.trend) >= 0.02 ? el("span", { class: `sx-trend ${r.trend > 0 ? "up" : "down"}`, title: `Last ${prof.recentRounds} rounds against all ${prof.rounds}: ${sg2(r.trend)} a shot` }, r.trend > 0 ? "▲" : "▼") : null;
      const row = el("div", { class: `sx-row${on ? " on" : ""}${prio ? " prio" : ""}` }, [
        el("button", { type: "button", class: "sx-row-main", "aria-pressed": String(on) }, [
          el("span", { class: "sx-chk", "aria-hidden": "true" }),
          el("span", { class: "sx-rl" }, [el("strong", {}, b), prio ? el("em", { class: "sx-rank" }, `#${r.rank}`) : null]),
          bar,
          el("span", { class: "sx-rv" }, [el("strong", {}, r.est.toFixed(1)), el("small", {}, "a round")]),
          el("span", { class: `sx-rs ${r.stake == null ? "" : r.stake < -0.005 ? "neg" : r.stake > 0.005 ? "pos" : ""}` }, r.stake == null ? "" : [sg2(r.stake), trend]),
          el("span", { class: `sx-src ${src[0]}` }, src[1]),
        ]),
        el("button", { type: "button", class: "sx-why-b", "aria-label": `Why: ${b}`, "aria-expanded": String(detail.has(b)) }, "?"),
        detail.has(b) ? el("div", { class: "sx-why" }, [
          el("p", {}, [el("b", {}, "Shots a round: "), why.freq, r.field != null && r.mine != null && r.b !== L.TEE ? ` (field ${r.field.toFixed(2)}, yours ${r.mine.toFixed(2)} → ${r.est.toFixed(2)})` : ""]),
          el("p", {}, [el("b", {}, "Ranked by: "), why.prio, r.sgShot != null ? ` (${sg2(r.sgShot)} a shot × ${r.est.toFixed(2)} shots)` : ""]),
          r.trend != null ? el("p", {}, [el("b", {}, "Lately: "), `${sg2(r.trend)} a shot against your history (${r.trend > 0 ? "better" : "worse"} lately)`]) : null,
        ]) : null,
      ]);
      row.querySelector(".sx-row-main").addEventListener("click", () => { if (sel.has(b)) sel.delete(b); else sel.add(b); ST.sel = [...sel]; drawRows(); drawGo(); });
      row.querySelector(".sx-why-b").addEventListener("click", () => { if (detail.has(b)) detail.delete(b); else detail.add(b); drawRows(); });
      return row;
    })])));
  };
  const preset = (label, list) => { const b = el("button", { type: "button", class: "sx-chip" }, label); b.addEventListener("click", () => { sel.clear(); for (const x of list) sel.add(x); ST.sel = [...sel]; drawRows(); drawGo(); }); return b; };
  const presets = el("div", { class: "sx-chips" }, [
    preset(M.hasP ? "Biggest opportunities" : "Most common", M.ranked.slice(0, 3).map((r) => r.b)),
    preset("Approach", L.GROUPS[1][1]), preset("Short game", L.GROUPS[2][1]), preset("Putting", L.GROUPS[3][1]), preset("Everything", L.BINS), preset("Clear", []),
  ]);
  const seg = (opts, cur, set) => el("div", { class: "sx-seg" }, opts.map(([v, t]) => { const b = el("button", { type: "button", class: v === cur() ? "on" : "", "aria-pressed": String(v === cur()) }, t); b.addEventListener("click", () => { set(v); drawGo(); }); return b; }));
  const goBox = el("div", { class: "sx-go-box" });
  const drawGo = () => {
    const n = sel.size, share = [...sel].reduce((t, b) => t + (byB.get(b)?.est || 0), 0);
    const go = el("button", { type: "button", class: "sx-go", disabled: !n }, n ? `Build my session · ${ST.reps} shots ▶` : "Pick a distance above");
    go.addEventListener("click", () => startDeck(ctx, course, heat, [...sel], Object.fromEntries(M.rows.map((r) => [r.b, r.est])), who));
    mount(goBox, [
      el("div", { class: "sx-go-opts" }, [
        el("div", {}, [el("p", { class: "sx-lbl" }, "Shots"), seg([[10, "10"], [18, "18"], [30, "30"]], () => ST.reps, (v) => { ST.reps = v; })]),
        el("div", {}, [el("p", { class: "sx-lbl" }, "Each shot"), seg([[true, "Log where it finished"], [false, "Just show me"]], () => ST.log, (v) => { ST.log = v; })]),
      ]),
      el("p", { class: "sx-go-note" }, n ? `${n} distance${n === 1 ? "" : "s"}: ${share.toFixed(1)} of the ~${Math.round(total)} shots a round here. They come up as often as they do in a round (a range with twice the shots comes up twice as often), each one a real shot the field hit here, so the likeliest holes and spots come up most.` : ""),
      go,
    ]);
  };
  const totals = el("div", { class: "sx-tot" }, [
    el("div", {}, [el("strong", {}, `~${Math.round(total)}`), el("span", {}, "shots a round here (putts under 3 ft left out)")]),
    M.hasP ? el("div", {}, [el("strong", { class: "neg" }, sg2(M.rows.reduce((t, r) => t + Math.min(0, r.stake ?? 0), 0))), el("span", {}, "strokes a round at stake where you’re losing")]) : null,
    el("div", { class: "sx-legend" }, [el("span", {}, [el("i", { class: "e" }), "Blend"]), el("span", {}, [el("i", { class: "f" }), "Field here"]), prof ? el("span", {}, [el("i", { class: "m" }), "Your history"]) : null]),
  ]);
  drawRows(); drawGo();
  mount(body, [how, el("section", { class: "sx-panel" }, [el("div", { class: "sx-ph" }, [el("div", {}, [el("p", { class: "sx-kick" }, "Step 1"), el("h2", { class: "sx-h2" }, "Pick what to practise")]), presets]), totals, rows]), el("section", { class: "sx-panel sx-go-panel" }, [el("p", { class: "sx-kick" }, "Step 2"), goBox])]);
}

/* -------------------------------- the deck: one real shot at a time -------------------------------- */
async function startDeck(ctx, course, heat, chosen, weights, who) {
  mount(ctx.body, [crumb(ctx, course, "simLab", "Shot Lab"), el("section", { class: "sx-panel" }, el("p", { class: "muted ta-loading" }, "Reading every shot hit at this course…"))]);
  let idx;
  try { idx = await rawIdx(heat); } catch (err) { console.error(err); mount(ctx.body, [crumb(ctx, course, "simLab", "Shot Lab"), el("section", { class: "panel" }, el("p", { class: "empty" }, `Couldn’t read the course’s shots (${err?.message || err}).`))]); return; }
  const deck = L.sampleShots(idx, chosen, weights, ST.reps);
  if (!deck.length) { mount(ctx.body, [crumb(ctx, course, "simLab", "Shot Lab"), el("section", { class: "panel" }, el("p", { class: "empty" }, "No shots on record here from those distances. Pick others."))]); return; }
  const D = { deck, i: 0, res: [], who, log: ST.log, mods: await import("../courseHeat.js") };
  drawRep(ctx, course, heat, idx, D);
}

function drawRep(ctx, course, heat, idx, D) {
  if (D.i >= D.deck.length) return drawLabEnd(ctx, course, heat, idx, D);
  const { b, q } = D.deck[D.i];
  const H = idx.get(q.h), par = H?.par || heat.data.holes?.[q.h]?.par || 4;
  const rep = D.rep?.q === q ? D.rep.r : L.spotReport(idx, q, D.who?.key || null);
  D.rep = { q, r: rep };
  const putt = q.lie === "green", tee = b === L.TEE;
  const { pinLabel } = D.mods;
  const pinName = pinLabel(heat.meta, q.h, q.pid);
  const dist = putt ? `${Math.round(q.d)} ft` : `${Math.round(q.d)} yds`;
  const lieW = { tee: "Tee", fairway: "Fairway", rough: "Rough", bunker: "Bunker", green: "Green" }[q.lie] || q.lie;
  const sgSoFar = D.res.reduce((t, r) => t + (r.sg ?? 0), 0), logged = D.res.filter((r) => r.sg != null).length;
  const result = el("div", { class: "sx-result" });
  let done = null;
  const next = () => { D.res[D.i] = done || { b, q, sg: null }; D.i++; drawRep(ctx, course, heat, idx, D); window.scrollTo(0, 0); };
  const showResult = (end) => {
    const { sg, endE } = L.shotSGOf(q, end), beat = L.beatShare(rep, endE);
    done = { b, q, sg, end };
    const endW = end.lie === "holed" ? "Holed!" : end.lie === "green" ? `${Math.round(end.d)} ft, on the green` : `${Math.round(end.d)} yds, ${end.lie}`;
    const nb = el("button", { type: "button", class: "sx-go" }, D.i + 1 < D.deck.length ? "Next shot ▶" : "See the session ▶"); nb.addEventListener("click", next);
    mount(result, el("div", { class: `sx-res ${sg >= 0.05 ? "good" : sg <= -0.15 ? "bad" : "ok"}` }, [
      el("div", { class: "sx-res-l" }, [el("strong", {}, sg2(sg)), el("span", {}, "strokes gained")]),
      el("div", { class: "sx-res-m" }, [el("p", {}, endW), beat != null ? el("p", { class: "muted small" }, `Better than ${pct(beat)} of the field’s shots from here`) : null]),
      nb,
    ]));
  };
  const onTap = D.log ? (end) => showResult(end) : null;
  const pic = spotPic(heat, idx, q, rep, onTap);
  const quick = D.log ? el("div", { class: "sx-quick" }, [
    (() => { const x = el("button", { type: "button", class: "sx-chip" }, "Holed"); x.addEventListener("click", () => { pic.mark(q.px, q.py); showResult({ lie: "holed", d: 0 }); }); return x; })(),
    (() => { const x = el("button", { type: "button", class: "sx-chip ghost" }, "Skip"); x.addEventListener("click", () => { done = null; next(); }); return x; })(),
  ]) : null;
  if (!D.log) { const nb = el("button", { type: "button", class: "sx-go" }, D.i + 1 < D.deck.length ? "Next shot ▶" : "Finish ▶"); nb.addEventListener("click", next); mount(result, nb); }
  const room = el("p", { class: "sx-room" });
  if (!putt && !tee) greenRoomOf(heat, q, H?.ppy).then((g) => { if (!g) return; mount(room, [el("b", {}, "Green to work with "), "(ft) ", ...[["short", g.short], ["long", g.long], ["left", g.left], ["right", g.right]].map(([k, v], i) => el("span", { class: "sx-room-i" }, [i ? " · " : "", el("strong", {}, String(Math.round(v * 3))), ` ${k}`]))]); room.classList.add("on"); }).catch(() => {});
  const cal = !putt && !tee ? calLine(heat, q, par) : null;
  mount(ctx.body, [
    crumb(ctx, course, "simLab", "Shot Lab"),
    el("div", { class: "sx-prog" }, [el("div", { class: "sx-prog-bar" }, el("i", { style: `width:${(100 * D.i) / D.deck.length}%` })), el("span", {}, `${D.i + 1} / ${D.deck.length}`), logged ? el("span", { class: sgSoFar >= 0 ? "pos" : "neg" }, `${sg2(sgSoFar)} SG`) : null]),
    el("section", { class: "sx-card" }, [
      el("div", { class: "sx-card-h" }, [
        el("div", {}, [el("p", { class: "sx-kick" }, `${L.groupOf(b)} · ${b}`), el("h2", { class: "sx-shot" }, [el("span", { class: "sx-dist" }, tee ? `${Math.round(q.d || heat.data.holes?.[q.h]?.yards || 0)} yds` : dist), el("span", { class: `sx-lie ${q.lie}` }, lieW)])]),
        el("div", { class: "sx-holebadge" }, [el("strong", {}, String(q.h)), el("span", {}, `Par ${par}`)]),
      ]),
      el("p", { class: "sx-where" }, [`Hole ${q.h} · ${pinName} pin`, tee ? "" : ` · shot ${q.st || "?"} for the field here`]),
      pic.node,
      D.log ? el("p", { class: "sx-tap" }, putt ? "Hit the putt, then tap where it finished." : "Hit it, then tap the picture where it finished: the distance and the lie fill in.") : null,
      quick, result,
      reportBlock(rep, q, par, D.who),
      room, cal,
    ]),
  ]);
}

/** What the field did from around here, as tiles. */
function reportBlock(rep, q, par, who) {
  if (!rep) return el("p", { class: "muted small" }, "Too few shots from around here to say what the field did.");
  const tile = (k, v, s = "", cls = "") => el("div", { class: `sx-t ${cls}` }, [el("span", { class: "sx-t-k" }, k), el("strong", {}, v), s ? el("span", { class: "sx-t-s" }, s) : null]);
  const diff = rep.avgV - rep.base;
  const tiles = rep.putt ? [
    tile("Holed", pct(rep.holed), `${rep.n} putts`), tile("Three-putts", pct(rep.three)), tile("Miss leaves", rep.leave != null ? `${Math.round(rep.leave)} ft` : "—", "the middle one"),
  ] : rep.tee ? [
    tile("Fairway", pct(rep.fwyHit), `${rep.n} drives`), tile("Middle drive", rep.drive != null ? `${Math.round(rep.drive)} yds` : "—"), tile("Holes out in", `${rep.avgV.toFixed(2)}`, "strokes on average"),
  ] : [
    tile("Hit the green", pct(rep.green), `${rep.n} shots`), tile("Middle leave", rep.proxFt != null ? `${Math.round(rep.proxFt)} ft` : "—", "when on the green"), tile("Holed", pct(rep.holed), rep.holed ? "from here" : ""),
  ];
  tiles.push(tile("Plays", `${sg2(diff)}`, `vs Tour baseline (${rep.avgV.toFixed(2)} to hole out)`, diff > 0.03 ? "hard" : diff < -0.03 ? "easy" : ""));
  const out = rep.out, tot = out[1] + out[2] + out[3] + out[4];
  const outBar = el("div", { class: "sx-outbar" }, [["1", out[1]], ["2", out[2]], ["3", out[3]], ["4+", out[4]]].filter(([, v]) => v).map(([k, v]) => el("span", { class: `o${k.replace("+", "")}`, style: `flex:${v}` }, (v / tot) >= 0.1 ? `${k}: ${pct(v / tot)}` : "")));
  const m = rep.miss, missRow = !rep.putt && !rep.tee && m.n >= 5 ? el("div", { class: "sx-miss" }, [el("span", { class: "sx-t-k" }, `When the field missed the green (${m.n})`), el("div", { class: "sx-miss-g" }, [["short", m.short], ["long", m.long], ["left", m.left], ["right", m.right]].sort((a, b) => b[1] - a[1]).map(([k, v], i) => el("span", { class: i === 0 ? "top" : "" }, [el("strong", {}, pct(v / m.n)), ` ${k}`]))), m.bunker ? el("span", { class: "muted small" }, `${pct(m.bunker / m.n)} of misses in a bunker`) : null]) : null;
  return el("div", { class: "sx-rep" }, [
    el("p", { class: "sx-rep-h" }, ["From around here, the field…", rep.allPins ? el("span", { class: "muted small" }, " (every pin: too few to this one)") : rep.R ? el("span", { class: "muted small" }, ` (within ${rep.R} ${rep.putt ? "yds" : "yds"})`) : null]),
    el("div", { class: "sx-tiles" }, tiles),
    el("div", { class: "sx-out" }, [el("span", { class: "sx-t-k" }, "Holed out from here in"), outBar]),
    missRow,
    rep.mine ? el("p", { class: "sx-mine" }, [el("b", {}, `${who?.label || "You"} from here: `), `${rep.mine.n} shot${rep.mine.n === 1 ? "" : "s"}, ${rep.mine.avgV.toFixed(2)} to hole out (field ${rep.avgV.toFixed(2)})`]) : null,
  ]);
}
/** Cal's best miss for this hole and pin, in a line. */
function calLine(heat, q, par) {
  const P = heat.data.holes?.[q.h]?.pins?.[q.pid];
  const read = readFor(heat.data.insights?.holes?.[q.h]?.strategy, P?.merged || [q.pid]);
  const it = (read?.r?.items || []).find((x) => x.k === "miss" && (x.at?.[0]?.[3] === "good" || /best/i.test(x.h || "")));
  if (!it) return null;
  void par;
  return el("p", { class: "sx-cal" }, [el("span", { class: "sx-cal-tag" }, "Cal"), el("span", {}, samples(it.t))]);
}
async function greenRoomOf(heat, q, ppy) {
  const im = await imageOf(heat, q.h); if (!im) return null;
  await lieAt(heat, q.h, q.pid, q.x, q.y, im); // (builds the lie map once)
  const { greenRoom } = await import("../courseHeat.js");
  const LM = (await import("./prepSimImage.js")).lieMapOf?.(heat, q.h, q.pid);
  return LM ? greenRoom(LM, LM.gw, LM.gh, LM.s, { x: q.x, y: q.y }, { x: q.px, y: q.py }, ppy) : null;
}

/** The hole's picture around the shot: the spot, the pin, where the field's next shots finished; a tap: where yours did. */
const END_COL = (e) => (e.lie === "holed" ? "#ffd60a" : e.lie === "green" ? (e.d <= 10 ? "#30d158" : e.d <= 25 ? "#a3e635" : "#e5e5ea") : e.lie === "bunker" ? "#f5c26b" : e.lie === "fairway" ? "#5ac8fa" : e.lie === "water" ? "#0a84ff" : "#ff6b4a");
function spotPic(heat, idx, q, rep, onTap) {
  const hm = heat.meta.holes?.[q.h], H = idx.get(q.h), ppy = H?.ppy || 3;
  const wrap = el("div", { class: "sx-pic" });
  if (!hm) return { node: wrap, mark() {} };
  const ends = rep?.ends || [];
  const xs = [q.x, q.px], ys = [q.y, q.py];
  const ex = ends.map((e) => e.x).sort((a, b) => a - b), ey = ends.map((e) => e.y).sort((a, b) => a - b), pq = (a, f) => a[Math.floor(f * (a.length - 1))];
  if (ends.length >= 5) { xs.push(pq(ex, 0.08), pq(ex, 0.92)); ys.push(pq(ey, 0.08), pq(ey, 0.92)); }
  const pad = (q.lie === "green" ? 6 : q.lie === "tee" ? 25 : 14) * ppy;
  let x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
  const ar = 1.5; let w = x1 - x0, h = y1 - y0;
  if (w / h < ar) { const nw = h * ar; x0 -= (nw - w) / 2; w = nw; } else { const nh = w / ar; y0 -= (nh - h) / 2; h = nh; }
  w = Math.min(w, hm.w); h = Math.min(h, hm.h); x0 = Math.max(0, Math.min(hm.w - w, x0)); y0 = Math.max(0, Math.min(hm.h - h, y0));
  const vb = [x0, y0, w, h];
  // a phone: turned so the shot goes up the screen when the view is wide
  const rot = matchMedia("(max-width: 600px)").matches && Math.abs(q.px - q.x) > Math.abs(q.py - q.y) * 1.2;
  const svg = svgEl("svg", { viewBox: (rot ? [vb[1], -(vb[0] + vb[2]), vb[3], vb[2]] : vb).join(" "), class: "sx-svg", role: "img", "aria-label": "The shot on the hole" });
  const root = svgEl("g", rot ? { transform: "rotate(-90)" } : {}); svg.appendChild(root);
  const image = svgEl("image", { x: 0, y: 0, width: hm.w, height: hm.h, preserveAspectRatio: "none" }); root.appendChild(image);
  imageOf(heat, q.h).then((im) => { if (im) image.setAttribute("href", im.url); });
  const u = Math.max(w, h) / 300;
  root.appendChild(svgEl("line", { x1: q.x, y1: q.y, x2: q.px, y2: q.py, stroke: "#fff", "stroke-opacity": 0.55, "stroke-width": u * 0.7, "stroke-dasharray": `${u * 3} ${u * 2}` }));
  const dots = svgEl("g", { class: "sx-ends" });
  ends.slice(0, 400).forEach((e, i) => dots.appendChild(svgEl("circle", { cx: e.x, cy: e.y, r: u * 1.25, fill: END_COL(e), stroke: "#000", "stroke-width": u * 0.3, opacity: 0.85, style: `animation-delay:${Math.min(1.2, i * 0.004)}s` })));
  root.appendChild(dots);
  const s5 = u * 3.2;
  root.appendChild(svgEl("path", { d: `M${q.px} ${q.py - s5}L${q.px + s5} ${q.py}L${q.px} ${q.py + s5}L${q.px - s5} ${q.py}Z`, fill: "#ffd60a", stroke: "#111", "stroke-width": u * 0.5 }));
  root.appendChild(svgEl("circle", { cx: q.x, cy: q.y, r: u * 4.4, fill: "none", stroke: "#fff", "stroke-width": u * 0.8, class: "sx-pulse" }));
  root.appendChild(svgEl("circle", { cx: q.x, cy: q.y, r: u * 2.2, fill: "#fff", stroke: "#111", "stroke-width": u * 0.6 }));
  const mk = svgEl("circle", { r: u * 2.6, fill: "#ff375f", stroke: "#fff", "stroke-width": u * 0.7, visibility: "hidden" }); root.appendChild(mk);
  const mark = (x, y) => { mk.setAttribute("cx", x); mk.setAttribute("cy", y); mk.setAttribute("visibility", "visible"); };
  if (onTap) {
    svg.classList.add("tap");
    svg.addEventListener("click", async (e) => {
      const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; const m = root.getScreenCTM(); if (!m) return;
      const p = pt.matrixTransform(m.inverse()); mark(p.x, p.y);
      const yd = Math.hypot(p.x - q.px, p.y - q.py) / ppy;
      const im = await imageOf(heat, q.h);
      let lie = im ? await lieAt(heat, q.h, q.pid, p.x, p.y, im).catch(() => null) : null;
      if (q.lie === "green" || (lie == null && yd < 8)) lie = "green";
      lie ||= "rough";
      onTap({ lie, d: lie === "green" ? Math.max(0.5, yd * 3) : Math.max(1, yd), x: p.x, y: p.y });
    });
  }
  const legend = ends.length ? el("div", { class: "sx-key" }, [["#30d158", "Green, inside 10 ft"], ["#a3e635", "10–25 ft"], ["#e5e5ea", "Green, farther"], ["#5ac8fa", "Fairway"], ["#ff6b4a", "Rough"], ["#f5c26b", "Bunker"], ["#ffd60a", "Holed"]].map(([c, t]) => el("span", {}, [el("i", { style: `background:${c}` }), t]))) : null;
  mount(wrap, [svg, legend, ends.length ? el("p", { class: "sx-pic-cap" }, `Each dot: where one of the field’s ${ends.length} shots from around here finished.`) : null]);
  return { node: wrap, mark };
}

function drawLabEnd(ctx, course, heat, idx, D) {
  const got = D.res.filter((r) => r && r.sg != null), tot = got.reduce((t, r) => t + r.sg, 0);
  const by = new Map(); for (const r of got) { const o = by.get(r.b) || by.set(r.b, { n: 0, sg: 0 }).get(r.b); o.n++; o.sg += r.sg; }
  const best = [...got].sort((a, b) => b.sg - a.sg)[0], worst = [...got].sort((a, b) => a.sg - b.sg)[0];
  const again = el("button", { type: "button", class: "sx-go" }, "Run it again ▶"); again.addEventListener("click", () => startDeck(ctx, course, heat, [...new Set(D.deck.map((x) => x.b))], Object.fromEntries(D.deck.map((x) => [x.b, 1])), D.who));
  const back = el("button", { type: "button", class: "sx-chip" }, "Change the mix"); back.addEventListener("click", () => ctx.go({ name: "simLab", course }));
  const sw = (r) => `Hole ${r.q.h}, ${r.q.lie === "green" ? `${Math.round(r.q.d)} ft` : `${Math.round(r.q.d)} yds`} → ${r.end?.lie === "holed" ? "holed" : r.end?.lie === "green" ? `${Math.round(r.end.d)} ft` : `${Math.round(r.end?.d || 0)} yds ${r.end?.lie || ""}`}`;
  mount(ctx.body, [crumb(ctx, course, "simLab", "Shot Lab"), el("section", { class: "sx-card sx-end" }, [
    el("p", { class: "sx-kick" }, "Session done"),
    got.length ? el("div", { class: `sx-big ${tot >= 0 ? "pos" : "neg"}` }, [el("strong", {}, sg2(tot)), el("span", {}, `strokes gained over ${got.length} shot${got.length === 1 ? "" : "s"} · ${sg2(tot / got.length)} a shot`)]) : el("h2", { class: "sx-h2" }, `${D.deck.length} shots walked through`),
    by.size ? el("div", { class: "sx-endrows" }, [...by].sort((a, b) => L.BINS.indexOf(a[0]) - L.BINS.indexOf(b[0])).map(([b, o]) => el("div", { class: "sx-endrow" }, [el("span", {}, b), el("span", { class: "muted" }, `${o.n} shot${o.n === 1 ? "" : "s"}`), el("strong", { class: o.sg >= 0 ? "pos" : "neg" }, `${sg2(o.sg / o.n)} a shot`)]))) : null,
    best && got.length > 1 ? el("p", { class: "small" }, [el("b", { class: "pos" }, "Best: "), `${sw(best)} (${sg2(best.sg)})`]) : null,
    worst && got.length > 1 ? el("p", { class: "small" }, [el("b", { class: "neg" }, "Costliest: "), `${sw(worst)} (${sg2(worst.sg)})`]) : null,
    el("div", { class: "sx-end-btns" }, [again, back]),
  ])]);
}

/* ================================================ Target Zones ================================================ */
export async function drawZones(ctx, course) {
  const body = el("div", {}, el("p", { class: "muted ta-loading" }, "Loading Cal’s targets…"));
  mount(ctx.body, [crumb(ctx, course), el("section", { class: "sx-head" }, [el("p", { class: "sx-kick" }, `Target Zones · ${course.name}`), el("h1", { class: "sx-h1" }, "Hit Cal’s optimal targets")]), body]);
  const heat = await simHeat(course.name, course.heat?.id);
  if (!heat) { mount(body, el("section", { class: "panel" }, el("p", { class: "empty" }, "This course has no Strategy Maps, so there are no targets yet."))); return; }
  const { pinsOn, pinLabel } = await import("../courseHeat.js");
  const holes = Object.keys(heat.data.holes || {}).map(Number).sort((a, b) => a - b);
  const build = () => {
    const out = [];
    for (const h of holes) {
      if (ST.zHoles === "front" && h > 9) continue; if (ST.zHoles === "back" && h <= 9) continue;
      const pins = pinsOn(heat.meta, heat.data, h); if (!pins.length) continue;
      const use = ST.zPins === "all" ? pins : [pins[Math.floor(Math.random() * pins.length)]];
      for (const pid of use) {
        const H = heat.data.holes[h], P = H.pins[pid], par = H.par || 4, g = geoOf(heat, h, pid);
        const read = readFor(heat.data.insights?.holes?.[h]?.strategy, P?.merged || [pid]);
        const items = (read?.r?.items || []).filter((it) => it.at?.length);
        const teeIt = items.filter((it) => it.k === "tee" || (it.k === "surprise" && /^Surprise: drives/.test(it.t)));
        const missIt = items.filter((it) => it.k === "miss"), layIt = items.filter((it) => it.k === "layup");
        const base = { h, pid, par, g, pinName: pinLabel(heat.meta, h, pid) };
        if (par >= 4 && teeIt.length && ST.zKinds.includes("tee")) out.push({ ...base, kind: "tee", items: teeIt });
        if (par >= 5 && layIt.length && ST.zKinds.includes("lay")) out.push({ ...base, kind: "lay", items: layIt });
        if (missIt.length && ST.zKinds.includes("app")) out.push({ ...base, kind: "app", items: missIt });
      }
    }
    return ST.zOrder === "shuffle" ? shuffle(out) : out;
  };
  const seg = (opts, cur, set) => el("div", { class: "sx-seg" }, opts.map(([v, t]) => { const b = el("button", { type: "button", class: v === cur() ? "on" : "", "aria-pressed": String(v === cur()) }, t); b.addEventListener("click", () => { set(v); setup(); }); return b; }));
  const kindChip = (k, t) => { const on = ST.zKinds.includes(k), b = el("button", { type: "button", class: `sx-chip${on ? " on" : ""}`, "aria-pressed": String(on) }, t); b.addEventListener("click", () => { ST.zKinds = on ? ST.zKinds.filter((x) => x !== k) : [...ST.zKinds, k]; setup(); }); return b; };
  const setup = () => {
    const cards = build();
    const n = { tee: 0, app: 0, lay: 0 }; for (const c of cards) n[c.kind]++;
    const go = el("button", { type: "button", class: "sx-go", disabled: !cards.length }, cards.length ? `Start · ${cards.length} targets ▶` : "No targets with those picks");
    go.addEventListener("click", () => zoneCard(ctx, course, heat, { cards, i: 0, res: [] }));
    mount(body, el("section", { class: "sx-panel sx-zset" }, [
      el("div", { class: "sx-zrow" }, [el("p", { class: "sx-lbl" }, "Shots"), el("div", { class: "sx-chips" }, [kindChip("tee", "Tee shot: the aim"), kindChip("app", "Approach: the best miss"), kindChip("lay", "Par 5: the lay-up")])]),
      el("div", { class: "sx-zrow" }, [el("p", { class: "sx-lbl" }, "Order"), seg([["order", "Hole by hole"], ["shuffle", "Shuffled"]], () => ST.zOrder, (v) => { ST.zOrder = v; })]),
      el("div", { class: "sx-zrow" }, [el("p", { class: "sx-lbl" }, "Pins"), seg([["one", "A random pin a hole"], ["all", "Every pin"]], () => ST.zPins, (v) => { ST.zPins = v; })]),
      el("div", { class: "sx-zrow" }, [el("p", { class: "sx-lbl" }, "Holes"), seg([["all", "All"], ["front", "Front 9"], ["back", "Back 9"]], () => ST.zHoles, (v) => { ST.zHoles = v; })]),
      el("p", { class: "sx-go-note" }, `${n.tee} tee shots, ${n.app} approaches, ${n.lay} lay-ups. Each target is Cal’s, from where the field’s shots here finished and what they scored from there.`),
      go,
    ]));
  };
  setup();
}

const KIND_W = { tee: ["Tee shot", "Hit the aim zone"], app: ["Approach", "Finish in the best-miss zone (or on the green)"], lay: ["Par 5 second", "Lay up into the zone"] };
function zoneCard(ctx, course, heat, Z) {
  if (Z.i >= Z.cards.length) return zoneEnd(ctx, course, heat, Z);
  const c = Z.cards[Z.i], g = c.g, hm = heat.meta.holes?.[c.h];
  const good = c.items.filter((it) => it.at.some((a) => a[3] === "good")), main = good[0] || c.items[0];
  const zone = main.at.find((a) => a[3] === "good") || main.at[0];
  // how far: off the tee, from the tee to the zone; an approach, from where the field's shots usually leave you; a lay-up, what it leaves
  const ppy = g?.ppy || 3, yd = (a, b) => Math.round(Math.hypot(a.x - b.x, a.y - b.y) / ppy);
  const P = heat.data.holes[c.h].pins[c.pid], k = c.par === 3 ? 0 : c.par === 4 ? 1 : 2;
  const fromRows = k ? (P?.byShot?.[k] || []).filter((r) => r.dist && String(r.lie).toLowerCase() !== "green") : [];
  const medD = (() => { if (!fromRows.length) return c.par === 3 ? heat.data.holes[c.h].yards : null; const s = fromRows.map((r) => [r.dist, r.n || 1]).sort((a, b) => a[0] - b[0]), t = s.reduce((u, x) => u + x[1], 0); let acc = 0; for (const [d, w] of s) { acc += w; if (acc >= t / 2) return Math.round(d); } return null; })();
  const zc = { x: zone[0], y: zone[1] };
  const facts = c.kind === "tee" && g ? [["To the middle of the zone", `${yd(g.tee, zc)} yds`], ["Zone width", `${Math.round((2 * zone[2]) / ppy)} yds`], ["Then leaves", `${yd(zc, g.pin)} yds`]]
    : c.kind === "lay" && g ? [["Leaves", `${yd(zc, g.pin)} yds`], ["Zone width", `${Math.round((2 * zone[2]) / ppy)} yds`]]
    : [["Typical approach here", medD ? `${medD} yds` : "—"], ["Best miss", zone ? `${yd(zc, g?.pin || zc)} yds from the pin` : "—"]];
  const pic = zonePic(heat, c, hm);
  const tally = Z.res.filter(Boolean), hit = tally.filter((r) => r.hit).length;
  const mark = (v) => { Z.res[Z.i] = v == null ? null : { kind: c.kind, hit: v, h: c.h }; Z.i++; zoneCard(ctx, course, heat, Z); window.scrollTo(0, 0); };
  const btn = (t, cls, v) => { const b = el("button", { type: "button", class: `sx-zb ${cls}` }, t); b.addEventListener("click", () => mark(v)); return b; };
  mount(ctx.body, [crumb(ctx, course, "simZones", "Target Zones"),
    el("div", { class: "sx-prog" }, [el("div", { class: "sx-prog-bar" }, el("i", { style: `width:${(100 * Z.i) / Z.cards.length}%` })), el("span", {}, `${Z.i + 1} / ${Z.cards.length}`), tally.length ? el("span", { class: "pos" }, `${hit}/${tally.length} in`) : null]),
    el("section", { class: "sx-card" }, [
      el("div", { class: "sx-card-h" }, [el("div", {}, [el("p", { class: "sx-kick" }, KIND_W[c.kind][0]), el("h2", { class: "sx-h2" }, KIND_W[c.kind][1])]), el("div", { class: "sx-holebadge" }, [el("strong", {}, String(c.h)), el("span", {}, `Par ${c.par}`)])]),
      el("p", { class: "sx-where" }, `Hole ${c.h} · ${c.pinName} pin · ${heat.data.holes[c.h].yards || ""} yds`),
      pic,
      el("div", { class: "sx-tiles" }, facts.map(([k2, v]) => el("div", { class: "sx-t" }, [el("span", { class: "sx-t-k" }, k2), el("strong", {}, v)]))),
      el("div", { class: "sx-cal-list" }, c.items.map((it) => { const tone = it.at[0]?.[3] || "ok", col = (CAL_TONE[it.k === "layup" ? "layup" : tone] || CAL_TONE.ok)[0];
        return el("div", { class: "sx-cal-i", style: `--c:${col}` }, [el("p", { class: "sx-cal-h" }, headOf(it)), el("p", {}, samples(it.t))]); })),
      el("div", { class: "sx-zbtns" }, [btn("✓ In the zone", "in", true), btn("✗ Missed it", "out", false), btn("Skip", "skip", null)]),
    ])]);
}
function zonePic(heat, c, hm) {
  const g = c.g; if (!g || !hm) return el("div");
  const circles = c.items.flatMap((it) => it.at.map((a) => ({ it, a })));
  const xs = [g.pin.x, ...circles.map(({ a }) => a[0] - a[2]), ...circles.map(({ a }) => a[0] + a[2])], ys = [g.pin.y, ...circles.map(({ a }) => a[1] - a[2]), ...circles.map(({ a }) => a[1] + a[2])];
  if (c.kind !== "app") { xs.push(g.tee.x); ys.push(g.tee.y); }
  const pad = (c.kind === "app" ? 12 : 20) * g.ppy;
  let x0 = Math.max(0, Math.min(...xs) - pad), y0 = Math.max(0, Math.min(...ys) - pad), x1 = Math.min(hm.w, Math.max(...xs) + pad), y1 = Math.min(hm.h, Math.max(...ys) + pad);
  const vb = [x0, y0, x1 - x0, y1 - y0], u = Math.max(vb[2], vb[3]) / 300;
  const rot = matchMedia("(max-width: 600px)").matches && vb[2] > vb[3] * 1.15;
  const svg = svgEl("svg", { viewBox: (rot ? [vb[1], -(vb[0] + vb[2]), vb[3], vb[2]] : vb).join(" "), class: "sx-svg", role: "img", "aria-label": "Cal's targets" });
  const root = svgEl("g", rot ? { transform: "rotate(-90)" } : {}); svg.appendChild(root);
  const image = svgEl("image", { x: 0, y: 0, width: hm.w, height: hm.h, preserveAspectRatio: "none" }); root.appendChild(image);
  imageOf(heat, c.h).then((im) => { if (im) image.setAttribute("href", im.url); });
  if (c.kind !== "app") root.appendChild(svgEl("circle", { cx: g.tee.x, cy: g.tee.y, r: u * 2.4, fill: "#fff", stroke: "#111", "stroke-width": u * 0.6 }));
  for (const { it, a } of circles) {
    const [x, y, r, tone, hull] = a, [col, fill] = CAL_TONE[it.k === "layup" ? "layup" : tone] || CAL_TONE.ok;
    const shape = (at) => (hull?.length >= 3 ? svgEl("path", { d: smooth(hull), ...at }) : svgEl("circle", { cx: x, cy: y, r, ...at }));
    root.appendChild(shape({ fill: fill.replace(/0\.1\d?\)/, "0.22)"), stroke: col, "stroke-width": u * 1.1, "stroke-dasharray": tone === "good" ? null : `${u * 3} ${u * 2}`, class: tone === "good" ? "sx-zone-good" : null }));
    if (c.kind !== "app" && tone === "good") root.appendChild(svgEl("line", { x1: g.tee.x, y1: g.tee.y, x2: x, y2: y, stroke: col, "stroke-width": u * 0.8, "stroke-dasharray": `${u * 3} ${u * 2}` }));
  }
  const s5 = u * 3.2;
  root.appendChild(svgEl("path", { d: `M${g.pin.x} ${g.pin.y - s5}L${g.pin.x + s5} ${g.pin.y}L${g.pin.x} ${g.pin.y + s5}L${g.pin.x - s5} ${g.pin.y}Z`, fill: "#ffd60a", stroke: "#111", "stroke-width": u * 0.5 }));
  return el("div", { class: "sx-pic" }, svg);
}
function zoneEnd(ctx, course, heat, Z) {
  const got = Z.res.filter(Boolean), hit = got.filter((r) => r.hit).length;
  const by = ["tee", "app", "lay"].map((k) => { const l = got.filter((r) => r.kind === k); return [k, l.length, l.filter((r) => r.hit).length]; }).filter((x) => x[1]);
  const again = el("button", { type: "button", class: "sx-go" }, "Go again ▶"); again.addEventListener("click", () => ctx.go({ name: "simZones", course }));
  const missed = got.filter((r) => !r.hit).map((r) => r.h);
  mount(ctx.body, [crumb(ctx, course, "simZones", "Target Zones"), el("section", { class: "sx-card sx-end" }, [
    el("p", { class: "sx-kick" }, "Targets done"),
    el("div", { class: `sx-big ${got.length && hit / got.length >= 0.5 ? "pos" : "neg"}` }, [el("strong", {}, got.length ? pct(hit / got.length) : "—"), el("span", {}, `in the zone · ${hit} of ${got.length}`)]),
    el("div", { class: "sx-endrows" }, by.map(([k, n, h]) => el("div", { class: "sx-endrow" }, [el("span", {}, KIND_W[k][0]), el("span", { class: "muted" }, `${h} of ${n}`), el("strong", { class: h / n >= 0.5 ? "pos" : "neg" }, pct(h / n))]))),
    missed.length ? el("p", { class: "small muted" }, `Missed on hole${missed.length === 1 ? "" : "s"} ${[...new Set(missed)].join(", ")}.`) : null,
    el("div", { class: "sx-end-btns" }, [again]),
  ])]);
}
