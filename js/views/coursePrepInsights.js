/*
 * (update 488; redesigned in update 491) Course Prep › Course Insights, from the shot-level data (courseInsights in
 * courseShots.js): the scores to beat, a game plan in plain words (holes to attack and to play safe, where the fairway, the
 * green and going for it matter most, the tee miss to avoid), every hole as a tile (tap for its numbers), the shots this
 * course asks for against an average course, and where the Top 10 finishers gain. Field, or the player picked.
 */
import { el, mount, infoTip, icon } from "../ui.js";
import { BRAND, TAG, readCard, readFor, playerAim, playerProfileFrom } from "../calRead.js"; // (update 589)
import { heatData, listHeatCourses, withMerges, pinsOn, pinLabel } from "../courseHeat.js";
import { pickWho, playerData, historyBody, hereSummary } from "./coursePrepExtras.js";
import { playerTrails, trailSG, bucketOf, ATT_B, skillsOf } from "../courseShots.js";
import { courseStrategy } from "../courseStrategy.js"; // (update 1066: Home's Course Strategy here too)
import { stratHtml } from "../courseReportPages.js";
import { aggPlanHTML } from "../aggPlan.js"; // (update 1134)
import { scoresCard, parCard, holesCard, openHoleCard, playerCard, dblRows } from "./ciCards.js"; // (update 1200: the new page)
// (update 951) a phone: the field's lie / distance detail (about 30 MB unpacked) isn't loaded here on top of the course maps; it ran
// the phone out of memory and iPhone reloaded the page. Only the winners' distances column, which needs it, is left out.
const PHONE_951 = (() => { try { return matchMedia("(hover: none) and (pointer: coarse)").matches; } catch { return false; } })();

const SC = { e: ["Eagle+", "#1f4fd1"], b: ["Birdie", "#8fd3ff"], p: ["Par", "#f2f2f2"], g: ["Bogey+", "#ff9f43"] };
const toPar = (v) => (v == null ? "—" : v > 0 ? `+${v}` : v === 0 ? "E" : `−${Math.abs(v)}`);
const sgn = (v, d = 2) => (v == null || !Number.isFinite(v) ? "—" : `${v > 0.0049 ? "+" : v < -0.0049 ? "−" : ""}${Math.abs(v).toFixed(d)}`);
const mean2 = (o) => (o && o[0] ? o[1] / o[0] : null);
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
const st = { hole: null }; // (the hole open, kept while the app is open)

export async function drawInsights(ctx, course) {
  const meta = course.heat;
  const back = el("button", { type: "button", class: "link" }, `← ${course.name}`);
  back.addEventListener("click", () => ctx.go({ name: "prepMenu", course }));
  const body = el("div", { class: "ci2" }, el("p", { class: "muted ta-loading" }, "Loading the course insights…"));
  let who = null, ready = false;
  const W = await pickWho(ctx, (p) => { who = p; if (ready) draw(); }); // (update 536: a pick during set-up waits for it)
  who = W.who;
  const sub = el("p", { class: "muted small" });
  mount(ctx.body, [el("p", { class: "crumb" }, back), el("section", { class: "panel ci2-head" }, [
    el("p", { class: "pr-eyebrow" }, `${course.name}${course.mapEvents ? ` · ${course.mapEvents}` : ""}`),
    el("div", { class: "sh-title" }, [el("h1", {}, "Course Insights"), infoTip("From every shot hit here (the same data as Strategy Maps). Top 10: those who finished in the top 10 (ties included) of each year’s event, worked out from their scores. Strokes gained are against this course’s own field.")]),
    W.node, sub]), body]);
  let data;
  try { data = await heatData(meta); } catch (err) { console.error(err); mount(body, el("p", { class: "empty" }, "Couldn’t load the course. Try again.")); return; }
  const I = data?.insights;
  if (!I) { mount(body, el("section", { class: "panel" }, el("p", { class: "empty" }, "No insights for this course yet: upload its shot data again (Upload Data › Strategy Maps, or course_upload.py) to work them out."))); return; }
  const all = await listHeatCourses().catch(() => []);
  const holeNums = Object.keys(I.holes).map(Number).sort((a, b) => a - b);
  const yardsOf = (h) => data.holes?.[h]?.yards || meta.yards?.[h - 1] || null;
  if (!holeNums.includes(st.hole)) st.hole = null;

  // (update 999) never a blank page under the header: the course's own sections draw straight away, the player's stats file
  // loads after (30 s at most), each section is built on its own (one that fails says so; the rest still show), and any
  // other error shows a Try again button (it used to stop silently and leave the page empty)
  const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("it took too long")), ms))]);
  const safe = (name, f) => { try { return f(); } catch (err) { console.error(`Course Insights: ${name}`, err); return el("section", { class: "panel" }, el("p", { class: "muted small" }, `${name} couldn\u2019t load (${err?.message || err}).`)); } };
  const retryBox = (msg) => { const b = el("button", { type: "button", class: "btn ghost small" }, "Try again"); b.addEventListener("click", () => draw()); return el("section", { class: "panel ci2-fail" }, [el("p", { class: "muted" }, msg), b]); };
  let drawTok = 0;
  async function draw() {
    const tok = ++drawTok;
    try { await drawIn(tok); }
    catch (err) { console.error("Course Insights", err); if (tok === drawTok) mount(body, retryBox(`Couldn\u2019t finish loading the course insights (${err?.message || err}).`)); }
  }
  async function drawIn(tok) {
    const me = who;
    let mine = null;
    if (me) { const tr = await withTimeout(playerTrails(meta, me.key), 20000).catch(() => null); mine = tr?.trails?.length ? tr.trails : null; }
    if (tok !== drawTok) return;
    const name = me && mine ? me.label : "Field", first = me && mine ? me.label.split(" ").filter((w) => w && !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w)).at(-1) : "the field";
    mount(sub, me && !mine ? `No shots for ${me.label} at this course: showing the field.` : `${me && mine ? me.label : "The field"} against the Top 10 finishers${I.events.length ? ` \u00b7 ${I.events.map((e) => e.y).join(", ")}` : ""}`);
    const S = subject(I, mine, me && mine ? me.key : null);
    const H = holeFacts(I, holeNums, yardsOf, S);
    const openHole = (h) => openHoleCard(h); /* (update 1200) the hole list on the new page */
    const toMap = (h, pin = null) => ctx.go({ name: "prepHeat", course: { ...course, startHole: h, ...(pin ? { startPin: pin, calCircles: true } : {}) } }); // (update 592: a pin's read: that pin, Cal's circles on)
    // (update 862) how the course is won (better shots or more of them; a few holes or everywhere) and, with a player picked,
    // how their misses from every course on record suit it
    let fitSec = null;
    try { const FS = await import("../courseFitShots.js"), m0 = all.find((x) => x.id === meta.id) || meta;
      if (FS.hasFit(m0)) { const metas = all.filter(FS.hasFit), mp = me ? FS.missProfile(me.key, metas) : null, mf = mp ? FS.missFit(mp, m0.fit, FS.usualExposure(metas)) : null, self = !!(me && /\(me\)$|^You$/.test(me.label));
        const { fitShotsBlock } = await import("./fitShotsView.js"), b = fitShotsBlock(m0, { prof: mp, mf, who: me ? me.label : null, self });
        if (b) fitSec = sec(me ? `${me.label.toUpperCase()}\u2019${/S$/.test(me.label.toUpperCase()) ? "" : "S"} EDGE HERE` : "HOW IT'S WON", [b], me ? null : "Pick a player to see how their misses suit it."); }
      else if (ctx.state?.isAdmin && meta.rawChunks) fitSec = sec("HOW IT'S WON", [el("p", { class: "muted" }, "Press Rebuild maps (Upload Data \u203a Strategy Maps) to work out how this course is won and how each player's misses suit it.")]); } catch (e) { console.warn("fit shots", e); }
    if (tok !== drawTok) return;
    // the page, with the player's file (pd) and their aim (prof) when they've loaded; note: a line above it
    const paint = (prof, pd, note) => {
      // (update 849) Course History is on this page now: the player's own rounds here (their finishes, each part of the game, against the field here)
      let vt = []; try { vt = vsTop(H, S, name, first, openHole); } catch (err) { vt = [safe("Against the Top 10", () => { throw err; })]; }
      /* (update 1200) the player here, as the mock-up: finishes by year, the edge here, each part of the game against the Top 10 here;
         the rounds (and holes, skills against the Top 10) behind a button. No "edge here" notes. */
      let histSec = null;
      let sm = null; /* (update 1489) also Skill Importance's dumbbells */
      if (me && pd) { const ui = { open: new Set(), noName: true }, wrap = el("div", { class: "ci2-hist-more" });
        const redo = () => mount(wrap, [safe("Course history", () => historyBody(course, me, pd, ui, null, redo, null))]);
        sm = (() => { try { return hereSummary(course, me, pd); } catch (e) { console.warn("here summary", e); return null; } })();
        /* (update 1488) the dumbbells: Skill Importance's Totals when the course has shot data and the player has shots in it */
        if (sm && mine) try { const CN = { OTT: "Off-the-Tee", APP: "Approach", ARG: "Around-the-Green", PUTT: "Putting" }, sa = courseStrategy({ I, H, S, who: me, course: course.name }).skillAll || [];
          const rows = sa.map((x) => ({ k: CN[x.c] || x.c, me: x.chart?.rows?.[0]?.b, top: x.chart?.rows?.[0]?.a })).filter((x) => x.me != null && x.top != null);
          if (rows.length) sm.shotCats = rows; } catch (e) { console.warn("skill totals", e); }
        histSec = sm ? playerCard(course, me, sm, () => { redo(); return wrap; }) : el("section", { class: "ci7" }, [safe("Course history", () => historyBody(course, me, pd, ui, null, redo, null))]); }
      /* (update 1200) the new page: scores to beat, where the scoring is, hole by hole, the strategy score, then the player here
         (or, with no player, how it's won and the field against the Top 10); cards edge to edge, no gaps */
      const pinName = (h, p) => pinLabel(meta, h, p);
      mount(body, [note, safe("Summary", () => summarySec(I, H, S, me && mine ? me : null, course, meta)) /* (update 1363) */, safe("Scores", () => scoresCard(I)), safe("Where the scoring is", () => parCard(I)),
        safe("Hole by hole", () => holesCard(I, H, { me: me && mine ? me : null, mine, toMap, pinName })),
        /* (update 1489) with a player: their dumbbells against the Top 10 here (each part of the game, then the holes and skills),
           in place of the four charts */
        safe("Skill importance", () => (me && (mine || sm) ? skillDbl(sm, me, course, mine ? (() => { try { return vsTop(H, S, name, first, openHole, true); } catch (e) { console.warn("vs top", e); return null; } })() : null) : null) || skillSec(I, H, S, me && mine ? me : null, course, meta)) /* (update 1368) */,
        /* (update 1361) no Strategy score */
        histSec, histSec ? null : fitSec, ...(histSec || (me && mine) ? [] : vt)].filter(Boolean));
      /* (update 1030) the categories open and close in place (the field file the Avg Winner columns needed isn't loaded any more:
         those columns are gone). Before, the open/close only worked once that file had loaded, so never on a phone. */
    };
    paint(null, null, me ? el("p", { class: "muted small ta-loading" }, `Loading ${me.label}\u2019s stats\u2026`) : null);
    if (!me) return;
    // (update 594) a player picked: Cal's Read aims for their driving and their best approach range
    let pd = null, prof = null;
    try { pd = await withTimeout(playerData(me.key), 30000); prof = await playerProfileFrom(pd.rounds, me.label).catch(() => null); }
    catch (err) { console.warn("player data", err); if (tok !== drawTok) return; paint(null, null, retryBox(`${me.label}\u2019s stats file didn\u2019t load (${err?.message || err}), so their history and aim are left out. The course parts below are complete.`)); return; }
    if (tok !== drawTok) return;
    paint(prof, pd, null);
  }
  ready = true;
  await draw();
}

/** (update 1363) the Summary: Home's Talking Points, Player Outlook and Skill Importance as bullet points (each card's headline,
 * then its numbers under it); Hole Strategy stays on Home */
export function summarySec(I, H, S, who, course, meta) {
  const G = courseStrategy({ I, H, S, who, course: course.name, pinName: (h, p) => pinLabel(meta, h, p) });
  G.talk = G.talk.filter((x) => x.kick !== "Talking point"); /* (update 1368: "… is an approach play week" repeats Skill Importance) */
  const notes = [];
  const item = (x) => el("li", {}, [el("b", {}, x.title), el("ul", {}, x.lines.filter((l) => { if (/^Index:/.test(l)) { notes.push(l); return false; } return true; }).map((l) => el("li", {}, l)))]);
  const grp = (id, t, empty) => (G[id]?.length || empty ? el("div", { class: "ci-sum-g" }, [el("h3", {}, t), G[id]?.length ? el("ul", { class: "ci-sum-l" }, G[id].map(item)) : el("p", { class: "muted small" }, empty)]) : null);
  const kids = [grp("talk", "Talking Points"), grp("player", "Player Outlook", who ? null : "Pick a player above to see how the course plays for them."), grp("skill", "Skill Importance")].filter(Boolean);
  if (!G.talk.length && !G.skill.length && !G.player.length) return null;
  return sec("SUMMARY", kids, notes.length ? [...new Set(notes)].join(" ") : null, "ci-sum");
}

/** (update 1368) Skill Importance as the old home page drew it: each part of the game, then the deciding parts by distance;
 * two bars a row (the player or the rest of the field, and the Top 10) from a centre line, and the difference */
export function skillSec(I, H, S, who, course, meta) {
  const G = courseStrategy({ I, H, S, who, course: course.name, pinName: (h, p) => pinLabel(meta, h, p) });
  /* (update 1484) four columns side by side, in the game's order: Off the Tee, Approach, Around the Green, Putting; each its
     total, then by distance (by club off the tee); the part that decides it marked on its total */
  /* (update 1487) the colour of each Diff.: the four totals on one scale, every distance (or club) on another */
  const dOf = (r) => (r.a != null && r.b != null ? Math.abs(r.b - r.a) : 0), A = G.skillAll || [];
  const scale = { tot: Math.max(0.001, ...A.map((x) => dOf(x.chart.rows[0] || {}))), row: Math.max(0.001, ...A.flatMap((x) => x.chart.rows.slice(1).map(dOf))) };
  const charts = A.map((x) => skillChart(x.chart, { OTT: "Off the Tee", APP: "Approach", ARG: "Around the Green", PUTT: "Putting" }[x.c], x.decides ? "Total" : null, scale)).filter(Boolean);
  if (!charts.length) return null;
  return sec("SKILL IMPORTANCE \u2013 PERFORMANCE VS TOP 10 FINISHERS", el("div", { class: "ci-skw" }, charts), `Strokes gained per round at ${course.name} (each part’s total, then by distance; off the tee, by club), against this course’s own field. Diff.: ${who ? who.label : "the rest of the field"} against the Top 10 (minus: behind, plus: ahead).`, "ci-sk");
}
/* (update 1489) Skill Importance with a player: each part of the game against the Top 10 here (Skill Importance's own Totals when the
   course has shot data, else the stats file's), then the holes and skills */
function skillDbl(sm, who, course, pair) {
  const last = who.label.split(" ").filter((w) => w && !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w)).at(-1) || who.label;
  const rows = sm ? sm.shotCats || sm.cats : null, d = rows?.length ? dblRows(rows.map((c) => ({ k: c.k, me: c.me, top: c.top })), { who: last, minimal: true }) : null;
  if (!d && !pair) return null;
  return sec("SKILL IMPORTANCE \u2013 PERFORMANCE VS TOP 10 FINISHERS", [d ? el("div", { class: "ci2-vcol ci-dparts" }, [el("h3", { class: "ci2-sub" }, "Parts of the game \u00b7 strokes gained a round"), d]) : null, pair].filter(Boolean),
    `${who.label} (filled) against the Top 10 finishers at ${course.name} (hollow), each season’s own Top 10 · strokes gained a round · green: ahead, red: behind · tap a hole to open it`, "ci-sk");
}
function skillChart(c, kick, key = null, scale = null) { /* (update 1487) scale: { tot, row }: the first row (a part's total) and the rest shaded on their own scales, shared across the charts */
  const rows = (c.rows || []).filter((r) => r.a != null || r.b != null); if (!rows.length) return null;
  const f3 = (v) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`;
  const absV = rows.flatMap((r) => [Math.abs(r.a ?? 0), Math.abs(r.b ?? 0)]).sort((p, q) => q - p);
  const mx = Math.max(0.001, absV[1] && absV[0] > absV[1] * 2.5 ? absV[1] * 1.3 : absV[0] || 0);
  const bar = (v, cls) => { if (v == null) return el("div", { class: `td-sk-bar ${cls}` }, [el("span", { class: "td-sk-none" }, "—")]); const w = Math.min(50, (Math.abs(v) / mx) * 50);
    return el("div", { class: `td-sk-bar ${cls}` }, [el("i", { class: v >= 0 ? "pos" : "neg", style: `width:${w.toFixed(1)}%;${v >= 0 ? "left:50%" : `left:${(50 - w).toFixed(1)}%`}` }), el("span", { class: v >= 0 ? "up" : "down" }, f3(v))]); };
  const dvOf = (r) => (r.a != null && r.b != null ? r.b - r.a : null), mxD = Math.max(0.001, ...rows.map((r) => Math.abs(dvOf(r) ?? 0)));
  return el("div", { class: "td-chart td-skill ci-skc" }, [el("div", { class: "td-kick mute" }, kick),
    el("div", { class: "td-sk-rows" }, [el("div", { class: "td-sk-row td-sk-hd" }, [el("span", {}, ""), el("span", {}, ""), el("span", { class: "td-sk-d" }, "Diff.")]),
      ...rows.map((r, i) => { const dv = dvOf(r), m0 = scale ? (i === 0 ? scale.tot : scale.row) : mxD, t0 = dv == null ? 0 : 0.12 + 0.68 * Math.min(1, Math.abs(dv) / Math.max(0.001, m0));
        return el("div", { class: `td-sk-row${key && r.k === key ? " key" : ""}` }, [el("span", { class: "td-sk-l" }, [r.k, key && r.k === key ? el("small", { class: "td-sk-tag" }, "decides it") : null]),
          el("div", {}, [bar(r.b, "me"), bar(r.a, "top")]),
          el("span", { class: "td-sk-d" }, dv == null ? "" : el("b", { class: "td-sk-dv", style: `background:rgba(${dv >= 0 ? "48,209,88" : "255,69,58"},${t0.toFixed(2)})` }, f3(dv)))]); })]),
    el("div", { class: "td-legend" }, [el("span", { class: "gray" }, c.lb || "Rest of the field"), el("span", { class: "gold" }, c.la || "Top 10")])]);
}

/** (update 1066) Home's Course Strategy for this course: Talking Points, Player Outlook, Skill Importance, Hole Strategy */
function stratSec(I, H, S, who, none, course, meta) {
  const G = courseStrategy({ I, H, S, who, course: course.name, pinName: (h, p) => pinLabel(meta, h, p) });
  if (!G.talk.length && !G.hole.length) return null;
  const box = el("div", { class: "cs-site" });
  box.innerHTML = stratHtml(G, { only: ["talk", "hole"] }); /* (update 1068: no Player Outlook or Skill Importance) */ void none;
  return sec("COURSE STRATEGY", [box]);
}

/** The subject's numbers (the field, or the player's own trails here) and the Top 10's (without them). */
export function subject(I, mine, key) {
  const sc = () => ({ n: 0, sum: 0, e: 0, b: 0, p: 0, g: 0 });
  if (!mine) return { holes: Object.fromEntries(Object.entries(I.holes).map(([h, X]) => [h, X.field])), top: Object.fromEntries(Object.entries(I.holes).map(([h, X]) => [h, X.top])), sg: I.sg.field, rounds: I.sg.fieldRounds, topSg: I.sg.top, topRounds: I.sg.topRounds, attempts: I.attempts, field: true };
  const holes = {}, top = {}, sgS = {}, sgMeTop = {}, rs = new Set(), rsTop = new Set(), att = {}, topSet = new Set(I.top || []);
  for (const h of Object.keys(I.holes)) { holes[h] = { ...sc(), d: 0 }; top[h] = { ...I.holes[h].top, ...(I.holes[h].dbl?.[2] != null ? { d: I.holes[h].dbl[2] } : {}) }; } /* (update 1368: doubles or worse counted) */
  const k5 = (s) => (s <= -2 ? "e" : s === -1 ? "b" : s === 0 ? "p" : "g");
  for (const t of mine) {
    const X = I.holes[t.h]; if (!X) continue;
    const qs = [...t.shots].sort((a, b) => a[0] - b[0]), wasTop = topSet.has(`${key}|${t.y}`);
    for (const q of qs) { const b = bucketOf(q, X.par, false); if (b) att[b] = (att[b] || 0) + 1; }
    const one = {}; trailSG({ ...t, shots: qs }, X.par, I.sg.E, one);
    for (const [b, v] of Object.entries(one)) { sgS[b] = (sgS[b] || 0) + v; if (wasTop) sgMeTop[b] = (sgMeTop[b] || 0) + v; }
    rs.add(`${t.y}|${t.r}`); if (wasTop) rsTop.add(`${t.y}|${t.r}`);
    if (t.s == null) continue;
    const o = holes[t.h]; o.n++; o.sum += t.s; o[k5(t.s)]++; if (t.s >= 2) o.d++;
    if (wasTop) { const T = top[t.h]; T.n--; T.sum -= t.s; T[k5(t.s)]--; if (t.s >= 2 && T.d != null) T.d--; }
  }
  const topSg = {}; for (const b of new Set([...Object.keys(I.sg.top), ...Object.keys(sgMeTop)])) topSg[b] = (I.sg.top[b] || 0) - (sgMeTop[b] || 0);
  const cp = I.sg?.cat?.p?.[key]; /* (update 1078) their strokes gained by part of the game, as saved at Rebuild maps (Home reads the same) */
  return { holes, top, sg: sgS, rounds: rs.size, topSg, topRounds: I.sg.topRounds - rsTop.size, attempts: att, field: false, ...(cp ? { cat: { rds: cp[0], OTT: cp[1], APP: cp[2], ARG: cp[3], PUTT: cp[4] } } : {}) };
}

/** Each hole's facts: scoring (field, subject, Top 10), how hard, what matters, the tee miss, fairway width. */
export function holeFacts(I, holeNums, yardsOf, S) {
  const val = (X, k) => { const o = X[k]; if (!o) return null; if (k === "go") { const g = o.go, l = o.lay; if (!g || !l || g[0] < 5 || l[0] < 5) return null; if (X.par === 4 && g[0] < 0.1 * (X.field.n || 1)) return null; return mean2(l) - mean2(g); } const h = o.hit, m = o.miss; if (!h || !m || h[0] < 5 || m[0] < 5) return null; return mean2(m) - mean2(h); };
  const out = holeNums.map((h) => {
    const X = I.holes[h], f = X.field, n = f.n || 1;
    const L = X.drive?.L, R = X.drive?.R, ok = (o) => o && o[0] >= 5;
    const miss = ok(L) && ok(R) ? { worse: mean2(L) > mean2(R) ? "left" : "right", by: Math.abs(mean2(L) - mean2(R)) } : null;
    const ws = Object.entries(X.widths || {}).map(([c, w]) => [Number(c), w]).sort((a, b) => a[0] - b[0]);
    return { h, par: X.par, yds: yardsOf(h), field: f, me: S.holes[h], top: S.top[h], toPar: f.n ? f.sum / f.n : null,
      birdie: (100 * (f.e + f.b)) / n, eagle: (100 * (f.e || 0)) / n /* (update 1144) */, bogey: (100 * f.g) / n, d2: X.dbl?.[0] != null && f.n ? X.dbl[0] / n : null, /* (update 1134: double or worse, a share) */ fwy: X.par >= 4 ? val(X, "fwy") : null, gir: val(X, "gir"), go: X.par >= 4 ? val(X, "go") : null, miss, widths: ws };
  });
  [...out].sort((a, b) => (b.toPar ?? -9) - (a.toPar ?? -9)).forEach((x, i) => { x.hcp = i + 1; });
  return out;
}

/* (update 1024) the how-it's-worked-out notes folded away behind a tap, to save scrolling */
const safe0 = (f) => { try { return f(); } catch (err) { console.error("Expected shots", err); return el("p", { class: "muted small" }, `The expected shots couldn\u2019t load (${err?.message || err}).`); } };
const info = (text) => (text ? el("details", { class: "ci2-info" }, [el("summary", {}, "How it\u2019s worked out"), el("p", { class: "muted small" }, text)]) : null);
const sec = (title, kids, note = null, cls = "") => el("section", { class: `panel ci2-sec ${cls}` }, [el("h2", { class: "ci2-h" }, title), ...[].concat(kids ?? []), /* (update 1023: one element or a list; the Game plan passed one and failed) */ note ? info(note) : null]);

/* ---------------- the scores to beat ---------------- */
function scores(I) {
  const ev = I.events, av = (k) => { const v = ev.map((e) => e[k]).filter((x) => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
  const cards = [["Make the cut", av("cut"), "cut"], ["Top 25", av("top25"), "t25"], ["Top 10", av("top10"), "t10"], ["Win", av("win"), "win"]].filter(([, v]) => v != null);
  if (!cards.length) return null;
  // (update 1028) one row, each card a share of it: the finish, the score to par for the week (large), and what that is a round
  const pr = (v) => { const x = v / 4; return Math.abs(x) < 0.05 ? "E" : `${x > 0 ? "+" : "\u2212"}${Math.abs(x).toFixed(1)}`; };
  return sec("SCORES TO BEAT", [el("div", { class: "ci2-scores ci6-scores", style: `--n:${cards.length}` }, cards.map(([l, v, c]) => el("div", { class: `ci2-score ci6-score ${c}` }, [el("span", { class: "ci6-l" }, l), el("strong", { class: "ci6-v" }, toPar(v))])))],
    `For the week, to par: the average of ${ev.length} ${ev.length === 1 ? "event" : "events"} here (${ev.map((e) => e.y).join(", ")}).`);
}

/* ---------------- the game plan, in plain words ---------------- */
function plan(H, openHole) {
  // (update 497) each part of the plan: three big cards, the hole number large, the number that matters under it
  const top = (list, key, n = 3, min = -Infinity) => list.filter((x) => x[key] != null && x[key] > min).sort((a, b) => b[key] - a[key]).slice(0, n);
  const agg = H.map((x) => ({ ...x, ix: x.birdie - x.bogey }));
  const blocks = [
    /* (update 1134) Attack and Play safe: now every hole in the game plan by hole above these */
    ["Tee miss to avoid", "neg", "the costlier side to miss off the tee", H.filter((x) => x.miss && x.miss.by >= 0.1).sort((a, b) => b.miss.by - a.miss.by).slice(0, 3), (x) => [x.miss.worse === "left" ? "Left" : "Right", "miss", `+${x.miss.by.toFixed(2)} vs the other side`]],
    ["Fairways matter", "", "strokes lost missing the fairway", top(H, "fwy", 3, 0.05), (x) => [x.fwy.toFixed(2), "strokes", "missing the fairway"]],
    ["Greens matter", "", "strokes lost missing the green in regulation", top(H, "gir", 3, 0.05), (x) => [x.gir.toFixed(2), "strokes", "missing the green"]],
    ["Go for it", "pos", "strokes saved going for it, against laying up", top(H, "go", 3, 0.05), (x) => [x.go.toFixed(2), "strokes", "saved going for it"]],
  ].filter(([, , , list]) => list.length);
  // (update 965) two columns (Attack beside Play safe …), each hole a short row: less empty space
  // (update 1134) first, every hole: Attack, Play it straight, Hold back, each with the field's scoring mix (tap one for its numbers)
  const gp = el("div", { class: "ci2-agp" }); gp.innerHTML = aggPlanHTML(agg.map((x) => ({ h: x.h, par: x.par, b: (x.birdie || 0) / 100, e: Number.isFinite(x.eagle) ? x.eagle / 100 : undefined, g: (x.bogey || 0) / 100, d2: x.d2 ?? undefined, blow: (x.d2 || 0) >= 0.06 })), { kick: "", tap: true });
  const go = (e) => { const r = e.target.closest?.(".agp-row"); if (r) openHole(Number(r.dataset.h)); }; gp.addEventListener("click", go); gp.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(e); } });
  return sec("GAME PLAN", [gp, blocks.length ? el("div", { class: "ci2-plan" }, blocks.map(([t, tone, sub, list, val]) => el("div", { class: `ci2-blk ${tone}` }, [
    el("div", { class: "ci2-blk-h" }, [el("h3", {}, t), el("span", { class: "muted small" }, sub)]),
    el("div", { class: "ci2-cards" }, list.map((x) => {
      const [big, unit, note] = val(x);
      const b = el("button", { type: "button", class: "ci2-big" }, [el("span", { class: "ci2-big-l" }, `Hole \u00b7 Par ${x.par}`), el("strong", { class: "ci2-big-n" }, String(x.h)),
        el("span", { class: "ci2-big-v" }, [el("b", {}, big), ` ${unit}`]), el("span", { class: "ci2-big-s" }, note)]);
      b.addEventListener("click", () => openHole(x.h));
      return b;
    }))]))) : null], "Tap a hole for its numbers.");
}

/* ---------------- (update 588) strategy: what every player's shots say to aim for and avoid, hole by hole (589: Cal's Read) ---------------- */
function strategy(I, holeNums, toMap, meta, data, prof = null) {
  // (update 590) each pin's own read (the miss sides only make sense to one pin); no surprises list (they're in each read)
  const D = withMerges(meta, data);
  const rows = holeNums.map((h) => {
    const S = I.holes[h]?.strategy || {};
    const pins = pinsOn(meta, D, h).map((id) => ({ id, label: pinLabel(meta, h, id), read: (() => { const rd = readFor(S, D.holes?.[h]?.pins?.[id]?.merged || [id]); return rd && prof ? playerAim(rd, prof) : rd; })() }))
      .filter((p) => p.read && !p.read.all).sort((a, b) => b.read.r.n - a.read.r.n);
    return { h, par: I.holes[h]?.par, pins, all: S["*"] };
  }).filter((x) => x.pins.length || x.all?.items?.length);
  if (!rows.length) return null;
  const kids = [el("div", { class: "cal-read-h ci2-sg-head" }, [el("span", { class: "cal-read-ava", "aria-hidden": "true" }, icon("calface")),
    el("div", { class: "cal-read-t" }, [el("strong", {}, BRAND), el("span", {}, "Where to aim and where to miss, hole by hole and pin by pin, from every shot played here")]), el("span", { class: "cal-read-tag" }, TAG)])];
  kids.push(el("div", { class: "ci2-sg-holes" }, rows.map((x) => {
    const openBtn = (pin) => { const b = el("button", { type: "button", class: "btn ghost small cal-read-open" }, pin ? "Open the map: this pin, Cal\u2019s spots circled" : "Open the map"); b.addEventListener("click", () => toMap(x.h, pin)); return b; };
    const cards = x.pins.length ? x.pins.map((p) => readCard(p.read, `${p.label} pin`, { compact: true, foot: openBtn(p.id) }))
      : [(() => { const rd = readFor(I.holes[x.h]?.strategy, []); return rd ? readCard(prof ? playerAim(rd, prof) : rd, "every pin", { compact: true, foot: openBtn(null) }) : null; })()].filter(Boolean);
    const pinTxt = x.pins.length ? `${x.pins.length} ${x.pins.length === 1 ? "pin" : "pins"}: ${x.pins.map((p) => p.label).join(", ")}` : "every pin together (too few samples to any one pin)";
    return el("details", { class: "ci2-sg-hole" }, [
      el("summary", {}, [el("strong", {}, `Hole ${x.h}`), el("span", { class: "muted small" }, ` Par ${x.par ?? "\u2014"} \u00b7 ${pinTxt}`)]),
      el("div", { class: "ci2-sg-pins" }, cards)]);
  })));
  return sec("CAL\u2019S WAY", kids, `Each pin's own read (a pin with too few samples isn't shown; a hole with none: every pin together). A tip needs at least 8 samples (past shots from that spot); under 15 it says so. Scores are the hole's average after each result. Ask Cal too: \u201chow should I play hole 2 here, back left pin?\u201d`, "ci2-calread");
}

/* ---------------- every hole as a tile; one open with its numbers ---------------- */
const tone = (v) => { if (v == null) return "rgba(255,255,255,0.05)"; const t = Math.max(-1, Math.min(1, v / 0.35)); return t < 0 ? `rgba(61,156,255,${0.12 + 0.5 * -t})` : `rgba(255,${Math.round(159 - 90 * t)},${Math.round(67 - 9 * t)},${0.12 + 0.55 * t})`; };
function holesBlock(H, S, name, pick, toMap, shots = null) {
  const tiles = el("div", { class: "ci2-tiles" }, H.map((x) => {
    const v = x.me?.n ? x.me.sum / x.me.n : null;
    const b = el("button", { type: "button", class: `ci2-tile${st.hole === x.h ? " on" : ""}`, style: `background:${tone(v)}`, "aria-pressed": String(st.hole === x.h) }, [
      el("span", { class: "ci2-tile-n" }, String(x.h)), el("span", { class: "ci2-tile-p" }, `Par ${x.par}`), el("strong", {}, v == null ? "—" : sgn(v)), el("span", { class: "ci2-tile-h" }, `${ord(x.hcp)} hardest`)]);
    b.addEventListener("click", () => pick(x.h));
    return b;
  }));
  const x = H.find((y) => y.h === st.hole);
  return [el("h2", { class: "ci2-h" }, "HOLE BY HOLE"), el("p", { class: "muted small" }, `${S.field ? "The field’s" : `${name}’s`} scoring to par on each hole (blue under, orange over). Tap one.`), tiles, x ? holeDetail(x, S, name, toMap, shots) : null];
}
const mixRow = (label, o, par) => {
  if (!o?.n) return null;
  const v = o.sum / o.n, ks = ["e", "b", "p", "g"].filter((k) => o[k] > 0);
  return el("div", { class: "ci2-mix" }, [el("span", { class: "ci2-mix-k" }, [label, el("small", {}, `${o.n} rds`)]),
    el("span", { class: "sh-hb" }, ks.map((k) => { const p = (100 * o[k]) / o.n; return el("i", { style: `width:${p}%;background:${SC[k][1]}`, class: k === "p" ? "par" : null, title: `${SC[k][0]} ${o[k]}` }, p >= 14 ? `${Math.round(p)}%` : ""); })),
    el("strong", { class: `ci2-mix-v ${v > 0.005 ? "neg" : v < -0.005 ? "pos" : ""}` }, `${(par + v).toFixed(2)}`)]);
};
function holeDetail(x, S, name, toMap, shots = null) {
  const facts = [];
  if (x.fwy != null) facts.push(["Fairway", x.fwy >= 0 ? `missing it costs ${x.fwy.toFixed(2)} a hole` : `missing it costs nothing extra here`]);
  if (x.gir != null) facts.push(["Green in regulation", `missing it costs ${x.gir.toFixed(2)}`]);
  if (x.go != null) facts.push(["Going for it", x.go >= 0 ? `saves ${x.go.toFixed(2)} on laying up` : `costs ${Math.abs(x.go).toFixed(2)} on laying up`]);
  if (x.miss) facts.push(["Off the tee", `the ${x.miss.worse} miss costs ${x.miss.by.toFixed(2)} more than the other`]);
  if (x.widths.length) facts.push(["Fairway width", `about ${Math.min(...x.widths.map((w) => w[1]))}–${Math.max(...x.widths.map((w) => w[1]))} yds where drives land (${x.widths[0][0]}–${x.widths.at(-1)[0]} yds out)`]);
  const map = el("button", { type: "button", class: "btn ghost small" }, "Open in Strategy Maps →");
  map.addEventListener("click", () => toMap(x.h));
  return el("div", { class: "ci2-detail" }, [
    el("div", { class: "ci2-detail-h" }, [el("h3", {}, `Hole ${x.h} · Par ${x.par}${x.yds ? ` · ${x.yds} yds` : ""}`), el("span", { class: "muted small" }, `${ord(x.hcp)} hardest`)]),
    el("div", { class: "ci2-mixes" }, [S.field ? mixRow("Field", x.field, x.par) : mixRow(name.split(" ").filter((w) => w && !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w)).at(-1), x.me, x.par), !S.field ? mixRow("Field", x.field, x.par) : null, mixRow("Top 10", x.top, x.par),
      el("div", { class: "sh-hl-key" }, Object.values(SC).map(([l, c]) => el("span", {}, [el("i", { style: `background:${c}` }), l])))]),
    facts.length ? el("ul", { class: "ci2-facts" }, facts.map(([k, v]) => el("li", {}, [el("strong", {}, k), ` ${v}`]))) : null,
    shots ? safe0(() => shots(x.h)) : null, /* (update 1025) */
    el("div", { class: "ci2-detail-f" }, map)]);
}

/* ---------------- the shots this course asks for, against an average course ---------------- */
function faced(S, all, name) {
  const tour = {}; for (const c of all) for (const [b, n] of Object.entries(c.attempts || {})) tour[b] = (tour[b] || 0) + n;
  const tt = Object.values(tour).reduce((a, b) => a + b, 0), st2 = Object.values(S.attempts).reduce((a, b) => a + b, 0);
  if (!st2 || !tt || all.length < 2) return null;
  const rows = ATT_B.map((b) => ({ b, here: (100 * (S.attempts[b] || 0)) / st2, avg: (100 * (tour[b] || 0)) / tt })).map((r) => ({ ...r, d: r.here - r.avg })).filter((r) => Math.abs(r.d) >= 0.5);
  if (!rows.length) return sec("SHOTS YOU’LL FACE", [el("p", { class: "muted" }, "About the same mix of shots as an average course.")]);
  const max = Math.max(...rows.map((r) => Math.abs(r.d)));
  const list = (title, rs, cls) => el("div", { class: `ci2-faced ${cls}` }, [el("h3", {}, title), ...rs.map((r) => el("div", { class: "ci2-fr" }, [el("span", { class: "ci2-fr-k" }, r.b), el("span", { class: "ci2-fr-bar" }, el("i", { style: `width:${(Math.abs(r.d) / max) * 100}%` })), el("strong", {}, `${r.d > 0 ? "+" : "−"}${Math.abs(r.d).toFixed(1)}%`)]))]);
  const more = rows.filter((r) => r.d > 0).sort((a, b) => b.d - a.d).slice(0, 6), less = rows.filter((r) => r.d < 0).sort((a, b) => a.d - b.d).slice(0, 6);
  return sec("SHOTS YOU’LL FACE", [el("div", { class: "ci2-two" }, [more.length ? list("More often here", more, "more") : null, less.length ? list("Less often here", less, "less") : null])],
    `${S.field ? "The field’s" : `${name}’s`} shots here by distance (not tee shots on par 4s and 5s), against the average of the ${all.length} courses with shot data: points of the share of shots. Practice the ones that come up more.`);
}

/* ---------------- (update 849) the shots you'll face: every distance, in extra (or fewer) shots per round, weighted to the player ----------------
   The course's effect on each distance: the field's shots per round here against the average course with shot data (its
   share of all shots, at this course's number of shots per round). A player's expected shots here: their own usual shots per
   round from each distance (their driving length and their game already in them: a long hitter's approaches are shorter, a
   great iron player has more short putts) times that effect. Tap a distance for the numbers behind it. */
/* (update 1019) If every shot follows Cal's Read: each approach played from the middle of the Aim circle off the tee (par 4s and
   5s; a par 5 from there goes for the green when the field went for it from that far, else a lay-up where the field laid
   up), a par 3's from the tee, and every miss in the middle of the Best miss circle. The share of the approach shots in
   each range and of the shots around the green in each range (each adds to 100%); every hole counts the same, its pins
   shared equally. */
function targetMix(I, sim, meta, data, only = null) {
  const D = withMerges(meta, data), app = {}, arg = {}; let nH = 0, nAim = 0, nMiss = 0, nPin = 0, noAim = 0;
  const ydB = (d) => (d < 50 ? "30-50 yds" : d < 100 ? "50-100 yds" : d < 120 ? "100-120 yds" : d < 140 ? "120-140 yds" : d < 160 ? "140-160 yds" : d < 180 ? "160-180 yds" : d < 200 ? "180-200 yds" : d < 220 ? "200-220 yds" : ">220 yds");
  const argB = (d) => (d < 10 ? "<10 yds" : d < 20 ? "10-20 yds" : d < 30 ? "20-30 yds" : "30-50 yds");
  const mid = (q) => (q && q.length ? q[Math.floor(q.length / 2)] : null), add = (o, b, w) => { o[b] = (o[b] || 0) + w; };
  for (const [h, Hs] of Object.entries(sim.holes || {})) {
    if (only != null && String(h) !== String(only)) continue;
    const par = Hs.par, ppy = Hs.ppy; if (!par || !ppy) continue;
    const pins = pinsOn(meta, D, h).filter((id) => D.holes?.[h]?.pins?.[id]?.x != null); if (!pins.length) continue; nH++;
    for (const id of pins) {
      const P = D.holes[h].pins[id], rd = readFor(I.holes?.[h]?.strategy || {}, P.merged || [id]), items = rd?.r?.items || [], w = 1 / pins.length; nPin++;
      const ringOf = (re) => items.find((it) => re.test(it.h || "") && it.at?.[0])?.at[0];
      const aim = ringOf(/^Aim$/), miss = ringOf(/^Best miss/);
      if (par === 3) { if (Hs.y) add(app, ydB(Hs.y), w); }
      else { let d = aim ? Math.hypot(aim[0] - P.x, aim[1] - P.y) / ppy : null; if (aim) nAim += w; else { noAim += w; d = mid(Hs.rem); }
        if (d != null) { if (d >= 30) add(app, ydB(d), w);
          if (par >= 5 && d > (Hs.goMax ?? 260)) { const l = mid(Hs.lay); if (l != null && l >= 30) add(app, ydB(l), w); } } }
      if (miss) { nMiss += w; const dm = Math.hypot(miss[0] - P.x, miss[1] - P.y) / ppy; if (dm < 50) add(arg, argB(dm), w); }
    }
  }
  const pct = (o) => { const t = Object.values(o).reduce((a, b) => a + b, 0); return t ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, (100 * v) / t])) : null; };
  return { app: pct(app), arg: pct(arg), nH, nAim: Math.round(nAim), noAim: Math.round(noAim), nMiss: Math.round(nMiss) };
}
/* ---------------- (update 1025) the expected shots on one hole, inside its Hole by Hole card ---------------- */
const pinfoMemo = new Map(); // (a player's game from every course with shot data, worked out once while the app is open)
function holeShots(I, all, meta, S, P, h) {
  const sim = meta?.fit?.sim || I?.fit?.sim, Hs = sim?.holes?.[h];
  const wrap = (kids) => el("div", { class: "ci3-faced ci3-hs" }, [el("h4", { class: "ci3-hs-h" }, "Expected shots on this hole"), ...kids]);
  if (!Hs?.par || !Hs?.y) return wrap([el("p", { class: "muted small" }, "Not ready for this hole yet: the course maps need rebuilding once (Upload Data › Strategy Maps › Rebuild maps; no new upload needed).")]);
  const box = el("div", {}, el("p", { class: "muted small ta-loading" }, "Playing the hole…")), f2 = (v) => (v == null ? "—" : v.toFixed(2));
  /* (update 1027) one row per distance (farthest first), one column per shot: the chance that shot is played from there */
  const ROWS = [">220 yds", "200-220 yds", "180-200 yds", "160-180 yds", "140-160 yds", "120-140 yds", "100-120 yds", "50-100 yds", "30-50 yds", "<30 yds", ">25 ft", "20-25 ft", "15-20 ft", "10-15 ft", "5-10 ft", "3-5 ft", "<3 ft", "Holed"];
  const COLS = Hs.par >= 5 ? [2, 3, 4] : Hs.par === 4 ? [2, 3] : [2], ORD = { 2: "2nd", 3: "3rd", 4: "4th" };
  const pc = (v) => (v == null || v < 0.0005 ? "" : v < 0.01 ? "<1%" : `${Math.round(v * 100)}%`);
  const draw = (Hm, who, pinfo) => {
    const fR0 = Hm.simulateRound(sim, Hm.skillOf(sim), 2000, 7, h), mR0 = who ? Hm.simulateRound(sim, Hm.skillOf(sim, pinfo), 2000, 7, h) : null;
    const use = mR0 || fR0, P = use.byShot || {}, PF = fR0.byShot || {}, last = who ? who.split(" ").at(-1) : null;
    // (update 1034) To hole out: the field's actual strokes to finish from each range on this hole (built with the maps), and for a
    // player that less their strokes gained a shot from the range here (pulled toward 0 for a few shots: 20 shots' worth).
    // Until the maps are rebuilt, the simulation's (marked)
    const act = I.holes?.[h]?.toOut || null, actN = I.holes?.[h]?.toOutN || {}, simTo = fR0.toOut || {};
    const fieldTo = (b) => (act ? act[b] ?? null : simTo[b] ?? null);
    const adjOf = (b) => { if (!who || !S || S.field) return null; const n = S.attempts?.[b] || 0, g = S.sg?.[b]; return n && g != null ? { a: g / (n + 20), n } : null; };
    const rows = ROWS.map((b) => { const f = fieldTo(b), aj = adjOf(b); return { b, p: COLS.map((k) => P[k]?.[b] || 0), pf: COLS.map((k) => PF[k]?.[b] || 0), toF: f, aj, to: f == null ? null : aj ? f - aj.a : f }; }).filter((x) => x.p.some((v) => v >= 0.005));
    /* (update 1028) "To hole out" coloured on its own scale for each shot: a row belongs to the shot it's most likely to be
       (2nd, 3rd …), and goes from green (fewest strokes among that shot's rows) through amber to red (most) */
    const shotOf = (x) => x.p.indexOf(Math.max(...x.p));
    const tone = () => "", toneStyle = (x) => { if (x.to == null) return null; const g = rows.filter((y) => y.to != null).map((y) => y.to) /* (update 1030: one scale for every row) */, lo = Math.min(...g), hi = Math.max(...g);
      const t = hi - lo < 0.01 ? 0 : (x.to - lo) / (hi - lo), hue = Math.round(135 - 133 * t);
      return `color:hsl(${hue} 80% var(--to-l, 58%));background:hsl(${hue} 75% 45% / 0.2)`; };
    const colMax = COLS.map((_, i) => Math.max(...rows.filter((y) => y.b !== "Holed").map((y) => y.p[i]), 0.0001));
    const gridCols = `grid-template-columns: var(--hs-k, 7.5em) repeat(${COLS.length}, minmax(0, 1fr)) var(--hs-to, 5.4em)`;
    const list = el("div", { class: "ci3-rows" }); let open = null;
    for (const x of rows) {
      const row = el("button", { type: "button", class: `ci3-row ci5-row${x.b === "Holed" ? " ci5-holed" : ""}`, style: gridCols, "aria-expanded": "false" }, [
        el("span", { class: "ci3-k" }, x.b === "Holed" ? "Holed already" : x.b === "<3 ft" ? "<3 ft (tap-in)" : x.b),
        ...x.p.map((v, i) => { const hue = Math.round(120 * Math.min(1, v / (colMax[i] || 1))); /* (update 1030) 0% red, the column's highest green; (update 1252) yellow halfway, no numbers (tap the row for them) */
          return el("span", { class: "ci5-cell", title: `${pc(v) || "0%"}` }, v < 0.005 ? [] : [el("i", { style: `width:${Math.max(6, Math.min(100, (100 * v) / (colMax[i] || 1))).toFixed(1)}%;background:hsl(${hue} 72% 48%)` })]); }),
        el("span", { class: `ci3-to${tone(x)}`, style: toneStyle(x), title: x.to == null ? null : "Strokes to hole out from here" }, x.to == null ? "" : x.to.toFixed(2))]);
      const det = el("div", { class: "ci3-det" }, [
        ...COLS.map((k, i) => el("div", {}, [el("span", {}, `${ORD[k]} shot from ${x.b === "Holed" ? "(holed already)" : x.b}`), el("b", {}, who ? `${pc(x.p[i]) || "0%"} (field ${pc(x.pf[i]) || "0%"})` : pc(x.p[i]) || "0%")])),
        x.toF != null ? el("div", {}, [el("span", {}, `Strokes to hole out from ${x.b}, the field ${act ? `on this hole (${actN[x.b] || 0} shots)` : "(simulated until the maps are rebuilt)"}`), el("b", {}, x.toF.toFixed(2))]) : null,
        who && x.aj ? el("div", {}, [el("span", {}, `${last} from ${x.b} here: ${x.aj.a >= 0 ? "+" : "\u2212"}${Math.abs(x.aj.a).toFixed(2)} strokes gained a shot (${x.aj.n} shots on this course)`), el("b", {}, x.to.toFixed(2))]) : null]);
      det.hidden = true;
      row.addEventListener("click", () => { const on = det.hidden; if (open && open !== det) { open.hidden = true; open.previousSibling?.setAttribute("aria-expanded", "false"); } det.hidden = !on; row.setAttribute("aria-expanded", String(on)); open = on ? det : null; });
      list.append(row, det);
    }
    const how = who && pinfo ? ` ${who}: ${pinfo.driveN ? `${pinfo.rawDrive >= 0 ? "+" : "−"}${Math.abs(pinfo.rawDrive).toFixed(0)} yds off the tee against the field (${pinfo.driveN} drives; ${pinfo.drive >= 0 ? "+" : "−"}${Math.abs(pinfo.drive).toFixed(0)} used, pulled toward the field's for a small sample)` : "no drives on record, so the field's length"}; how close they finish and how often they hole putts from their own shots on every course with shot data (${pinfo.nApp} shots, ${pinfo.nPutt} putts), pulled toward this course's field where they have few.` : "";
    mount(box, [el("p", { class: "muted small ci5-sub" }, `Probability of where ${who || "the field"} will play each shot from.`), el("div", { class: "ci3-head ci5-head", style: gridCols }, [el("span", {}, "Distance"), ...COLS.map((k) => el("span", {}, `${ORD[k]} shot`)), el("span", {}, "To hole out")]), list,
      info(`The hole played 2,000 times: the tee shot where the field's drives finished${who ? `, moved by ${last}'s extra length` : ""}; a par 5 goes for the green from as far as the field did, else lays up where the field laid up; each shot off the green finishes round the pin as spread out as ${who ? "their" : "the field's"} shots from that distance, and is on the green when it's inside the green's outline${Hs.green ? ` (${Math.round(Hs.green)} sq yds, measured on the map)` : ""}; putts holed as often as ${who ? "they hole" : "the field holes"} them from that length.${how} Each column: the chance that shot is played from each distance (Holed already: the hole was finished before it). No penalties or hole-outs from off the green. To hole out: ${act ? "the field's actual strokes to finish the hole from that distance on this hole (that shot included; a distance with few shots here leans on the whole course's)" + (who ? `, less ${last}'s strokes gained a shot from there on this course (pulled toward 0 when they have few)` : "") : "simulated for now: press Rebuild maps (Upload Data › Strategy Maps) for the actual values"}; green = the fewest strokes, red = the most. Each column's bars: green = that shot's most likely distance, red = 0%. Tap a row for the numbers.`)]);
  };
  import("../holeSim.js").then(async (Hm) => {
    draw(Hm, null, null);
    if (!P?.key) return;
    const mk = `${P.key}|${(all || []).length}`;
    if (!pinfoMemo.has(mk)) pinfoMemo.set(mk, (async () => {
      const cs = (all || []).filter((c) => c.fit?.sim && c.players?.[P.key]);
      const lists = await Promise.all(cs.map((c) => Promise.race([playerTrails(c, P.key), new Promise((r) => setTimeout(() => r(null), 15000))]).then((tr) => ({ sim: c.fit.sim, trails: tr?.trails || [] })).catch(() => null)));
      const pinfo = Hm.playerSim(lists.filter(Boolean)); pinfo.nApp = Hm.tableCount(pinfo.app); pinfo.nPutt = Hm.tableCount(pinfo.putt); return pinfo;
    })().catch((err) => { pinfoMemo.delete(mk); throw err; }));
    box.prepend(el("p", { class: "muted small ta-loading ci3-wait" }, `Working out ${P.label}’s game…`));
    const pinfo = await pinfoMemo.get(mk);
    if (box.isConnected) draw(Hm, P.label, pinfo);
  }).catch((err) => { console.error("Expected shots", err); mount(box, el("p", { class: "muted small" }, `The simulation couldn’t run (${err?.message || err}).`)); });
  return wrap([box]);
}

/* ---------------- (update 1025) the approach distances, if every tee shot goes to Cal's Aim: a bar chart ---------------- */
/* (update 1119) a player's own approach shots on every course on tour, as shares of these ranges, one list a course (20+ shots) */
const APP_R = ["30-50 yds", "50-100 yds", "100-120 yds", "120-140 yds", "140-160 yds", "160-180 yds", "180-200 yds", "200-220 yds", ">220 yds"];
const pAvgMemo = new Map();
function playerAppShares(all, key) {
  const mk = `${key}|${(all || []).length}`;
  if (!pAvgMemo.has(mk)) pAvgMemo.set(mk, Promise.all((all || []).filter((c) => c.players?.[key] && c.fit?.sim?.holes).map((c) =>
    Promise.race([playerTrails(c, key), new Promise((r) => setTimeout(() => r(null), 15000))]).then((tr) => {
      const n = APP_R.map(() => 0); for (const t of tr?.trails || []) { const par = c.fit.sim.holes[t.h]?.par; if (!par) continue;
        for (const q of t.shots || []) { const i = APP_R.indexOf(bucketOf(q, par, false)); if (i >= 0) n[i]++; } }
      const tot = n.reduce((a, b2) => a + b2, 0); return tot >= 20 ? n.map((x) => (100 * x) / tot) : null; }).catch(() => null)))
    .then((l) => l.filter(Boolean)).catch((err) => { pAvgMemo.delete(mk); throw err; }));
  return pAvgMemo.get(mk);
}
function appDist(I, meta, data, all = [], S = null, who = null, pKey = null, pLabel = null, pTc = null) {
  const sim = meta?.fit?.sim || I?.fit?.sim; if (!sim?.holes || !data) return null;
  const M = targetMix(I, sim, meta, data); if (!M?.app) return null;
  const R = APP_R, v = R.map((k) => M.app[k] || 0);
  // (update 1027) the average course on tour: each course's own approach shots (the field's, as played) in these ranges as shares, averaged with every course counting the same
  // (update 1119) with a player picked: their own shots on each course instead (once loaded; 2+ courses with 20+ shots)
  const mineAvg = pTc && pTc.length >= 2, pLast = pLabel ? pLabel.split(" ").at(-1) : "";
  const tc = mineAvg ? pTc : (all || []).map((c) => { const n = R.map((k) => c.attempts?.[k] || 0), t = n.reduce((a, b) => a + b, 0); return t >= 200 ? n.map((x) => (100 * x) / t) : null; }).filter(Boolean);
  const avg = tc.length >= 2 ? R.map((_, i) => tc.reduce((a, c) => a + c[i], 0) / tc.length) : null;
  // (update 1033) the player's own approach shots here, as played (their rounds at this course in the shot data), when there are 20 or more
  const pN = who && S && !S.field ? R.map((k) => S.attempts?.[k] || 0) : null, pT = pN ? pN.reduce((a, b) => a + b, 0) : 0;
  const mine = pT >= 20 ? pN.map((x) => (100 * x) / pT) : null, last = who ? who.split(" ").at(-1) : "";
  const top = Math.max(...v, ...(avg || []), ...(mine || [])), step = top > 40 ? 20 : top > 20 ? 10 : 5, yMax = Math.max(step, Math.ceil(top / step) * step + (top / (Math.ceil(top / step) * step) > 0.9 ? step : 0)) /* (update 1032: room above the tallest bar for its label) */, ticks = []; for (let t = 0; t <= yMax; t += step) ticks.push(t);
  const best = v.indexOf(Math.max(...v)), aTxt = (i) => [avg ? `${mineAvg ? `${pLast}\u2019s average course` : "average course"}: ${avg[i].toFixed(1)}%` : null, mine ? `${last} here: ${mine[i].toFixed(1)}%` : null].filter(Boolean).join("; ").replace(/^(.+)$/, " ($1)");
  const read = el("p", { class: "ci4-read" }, `Most from ${R[best]}: ${Math.round(v[best])}% of approach shots${aTxt(best)}. Tap a bar for its share.`);
  const plot = el("div", { class: "ci4-plot" }, [
    ...ticks.map((t) => el("div", { class: "ci4-grid", style: `bottom:${(t / yMax) * 100}%` }, el("span", {}, `${t}%`))),
    el("div", { class: "ci4-bars" }, R.map((k, i) => { const b = el("button", { type: "button", class: `ci4-bar${i === best ? " top" : ""}`, title: `${k}: ${v[i].toFixed(1)}%${aTxt(i)}`, "aria-label": `${k}: ${Math.round(v[i])}%${aTxt(i)}` }, [
      el("i", { style: `height:${((v[i] / yMax) * 100).toFixed(1)}%` }),
      /* (update 1032) every bar labelled at its end, above the tour-average dash when that's higher */
      el("b", { class: "ci4-lab", style: `bottom:calc(${((v[i] / yMax) * 100).toFixed(1)}% + 3px)` } /* (update 1033: at the bar's end) */, `${v[i] > 0 && v[i] < 0.5 ? "<1" : Math.round(v[i])}%`),
      avg ? el("s", { class: "ci4-avg", style: `bottom:${((avg[i] / yMax) * 100).toFixed(1)}%` }) : null,
      mine ? el("s", { class: "ci4-avg ci4-me", style: `bottom:${((mine[i] / yMax) * 100).toFixed(1)}%` }) : null]);
      const show = () => { read.textContent = `${k}: ${v[i].toFixed(1)}% of approach shots${aTxt(i)}.`; };
      b.addEventListener("click", show); b.addEventListener("mouseenter", show); return b; }))]);
  const xs = el("div", { class: "ci4-x" }, R.map((k) => { const [a, b] = k.replace(" yds", "").split("-"); return el("span", {}, b ? `${a}\u2013${b}` : a); })); /* (update 1028: one line) */
  const node = sec("OPTIMAL APPROACH DISTRIBUTION", [el("p", { class: "muted small" }, `Following optimal tee shots (Cal’s Aim), over ${M.nH} hole${M.nH === 1 ? "" : "s"}. Share of approach shots from each distance (yds); adds to 100%.`),
    el("div", { class: "ci4-chart" }, [el("div", { class: "ci4-ylab" }, "Share of approach shots"), plot, xs, el("div", { class: "ci4-xlab" }, "Distance to the pin (yds)")]),
    el("div", { class: "ci4-key" }, [el("span", {}, [el("i", { class: "ci4-key-bar" }), "This course, off Cal\u2019s Aim"]), avg ? el("span", {}, [el("i", { class: "ci4-key-avg" }), (mineAvg ? `${pLabel}\u2019s average course on tour (${tc.length} courses, their actual shots)` : `Average course on tour (${tc.length} courses, the field\u2019s actual shots)`)]) : null, mine ? el("span", {}, [el("i", { class: "ci4-key-avg ci4-key-me" }), `${who} here (${pT} approach shots, as played)`]) : null]), read],
    `From the middle of Cal's Aim circle to the pin on the map, every pin on a hole shared equally. Par 3s from the tee; a par 5 goes for the green from the Aim when the field went for it from that far, else lays up where the field laid up.${M.noAim ? ` ${M.noAim} par-4/5 pin${M.noAim === 1 ? "" : "s"} with no Aim yet use where the field's drives finished.` : ""}`, "ci4-sec");
  if (pKey && !pTc) playerAppShares(all, pKey).then((l) => { if (!l || l.length < 2 || !node?.isConnected) return; const n2 = appDist(I, meta, data, all, S, who, pKey, pLabel, l); if (n2) node.replaceWith(n2); }).catch(() => {});
  return node;
}

/* ---------------- against the Top 10: where they gain, where the subject holds up ---------------- */
function vsTop(H, S, name, first, openHole, bare = false) { /* (update 1489) bare: the holes and skills pair only (Skill Importance with a player) */
  const holes = H.map((x) => { const a = x.me?.n ? x.me.sum / x.me.n : null, t = x.top?.n ? x.top.sum / x.top.n : null; return { ...x, a, t, v: a != null && t != null ? t - a : null }; }).filter((x) => x.v != null);
  const dists = skillsOf(S.sg, S.topSg).map((b) => { const me = S.rounds ? (S.sg[b] || 0) / S.rounds : null, tp = S.topRounds ? (S.topSg[b] || 0) / S.topRounds : null; return { b, me, tp, v: me != null && tp != null ? me - tp : null }; }).filter((x) => x.v != null && (S.sg[x.b] != null || S.topSg[x.b] != null));
  if (!holes.length && !dists.length) return [];
  const max = Math.max(...holes.map((x) => Math.abs(x.v)), ...dists.map((x) => Math.abs(x.v)), 0.01);
  const row = (k, v, onTap = null, max = 1) => { const r = el(onTap ? "button" : "div", { class: "ci2-vr", ...(onTap ? { type: "button" } : {}) }, [el("span", { class: "ci2-vr-k" }, k), el("span", { class: "ci2-vr-bar" }, el("i", { class: v < 0 ? "neg" : "pos", style: `width:${(Math.abs(v) / max) * 100}%` })), el("strong", { class: v < 0 ? "neg" : "pos" }, sgn(v))]); if (onTap) r.addEventListener("click", onTap); return r; };
  const scale = (list) => Math.max(...list.map((x) => Math.abs(x.v)), 0.01); // (update 493: each card its own scale)
  const lose = (list, k, tap) => list.filter((x) => x.v < -0.005).sort((a, b) => a.v - b.v).slice(0, 5).map((x) => row(k(x), x.v, tap ? () => tap(x) : null, scale(list)));
  const gain = (list, k, tap) => list.filter((x) => x.v > 0.005).sort((a, b) => b.v - a.v).slice(0, 3).map((x) => row(k(x), x.v, tap ? () => tap(x) : null, scale(list)));
  const col = (title, rows) => (rows.length ? el("div", { class: "ci2-vcol" }, [title ? el("h3", {}, title) : null, ...rows]) : null);
  const who = S.field ? "the field" : first;
  // (update 510) one card: every hole, then every skill, from the most strokes lost to the most gained
  const all = (list, k, tap) => [...list].sort((a, b) => a.v - b.v).map((x) => row(k(x), x.v, tap ? () => tap(x) : null, scale(list)));
  // (update 1020) the labels' column as wide as the longest label in it, so none wraps
  const part = (title, rows) => { if (!rows.length) return null; const n = Math.max(4, ...rows.map((r) => (r.querySelector(".ci2-vr-k")?.textContent || "").length));
    return el("div", { class: "ci2-vcol", style: `--vk:${n + 1}ch` }, [el("h3", { class: "ci2-sub" }, title), ...rows]); };
  /* (update 1204) as the Stats page's Getting better or worse: the Top 10 a hollow dot, the player a filled one; most lost first */
  void part; void all;
  const nm = S.field ? "Field" : first;
  /* (update 1362) the holes' averages are already to par (each score is kept as strokes over or under par): par was taken off
     twice, so every dot sat 3 to 5 strokes left of where it belonged */
  const tp = (v) => v;
  const hD = dblRows([...holes].sort((p, q) => p.v - q.v).map((x) => ({ k: `Hole ${x.h}${x.par ? ` · par ${x.par}` : ""}`, me: tp(x.a, x.par), top: tp(x.t, x.par), onTap: () => openHole(x.h) })), { who: nm, low: true, zero: holes.every((x) => x.par), fmt: (v) => (Math.abs(v) < 0.005 ? "E" : sgn(v)) });
  const sD = dblRows([...dists].sort((p, q) => p.v - q.v).map((x) => ({ k: x.b, me: x.me, top: x.tp })), { who: nm });
  const pair = el("div", { class: "ci2-pair2 ci-dpair" }, [hD ? el("div", { class: "ci2-vcol" }, [el("h3", { class: "ci2-sub" }, "Holes \u00b7 average score to par"), hD]) : null, sD ? el("div", { class: "ci2-vcol" }, [el("h3", { class: "ci2-sub" }, "Skills \u00b7 strokes gained a round"), sD]) : null]);
  if (bare) return pair;
  return [sec("AGAINST THE TOP 10 HERE", [pair],
    "The Top 10 here (hollow) against " + (S.field ? "the field" : first) + " (filled) \u00b7 holes: average score to par, even par in the middle, a lower score to the left; the number: strokes more (+) or fewer (\u2212) than the Top 10 \u00b7 skills: strokes gained a round, lowest to highest \u00b7 green: ahead, red: behind \u00b7 tap a hole to open it")];
}
export { holeShots as __holeShots, appDist as __appDist, scores as __scores, targetMix, vsTop as __vsTop, skillDbl as __skillDbl }; // (test pages only; targetMix: the course report, update 1063)
