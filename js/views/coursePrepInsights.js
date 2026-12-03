/*
 * (update 488; redesigned in update 491) Course Prep › Course Insights, from the shot-level data (courseInsights in
 * courseShots.js): the scores to beat, a game plan in plain words (holes to attack and to play safe, where the fairway, the
 * green and going for it matter most, the tee miss to avoid), every hole as a tile (tap for its numbers), the shots this
 * course asks for against an average course, and where the Top 10 finishers gain. Field, or the player picked.
 */
import { el, mount, infoTip, icon } from "../ui.js";
import { BRAND, TAG, readCard, readFor, playerAim, playerProfileFrom } from "../calRead.js"; // (update 589)
import { heatData, listHeatCourses, withMerges, pinsOn, pinLabel } from "../courseHeat.js";
import { pickWho, playerData, historyBody } from "./coursePrepExtras.js";
import { playerTrails, trailSG, bucketOf, ATT_B, skillsOf } from "../courseShots.js";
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
    const holesSec = el("section", { class: "panel ci2-sec" });
    const openHole = (h) => { st.hole = h; drawHoles(); holesSec.scrollIntoView({ behavior: "smooth", block: "start" }); };
    const drawHoles = () => mount(holesSec, safe("The holes", () => holesBlock(H, S, name, (h) => { st.hole = st.hole === h ? null : h; drawHoles(); }, (h) => ctx.go({ name: "prepHeat", course: { ...course, startHole: h } }))));
    drawHoles();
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
      const histSec = me && pd ? el("section", { class: "ci2-hist" }, [el("h2", { class: "ci2-h" }, `${me.label.toUpperCase()} AT ${course.name.toUpperCase()}`), safe("Course history", () => historyBody(course, me, pd, undefined, null, undefined, fitSec))]) : null; /* (update 1024: their Edge Here inside this section) */
      let vt = []; try { vt = vsTop(H, S, name, first, openHole); } catch (err) { vt = [safe("Against the Top 10", () => { throw err; })]; }
      mount(body, [note, safe("Scores", () => scores(I)), holesSec, /* (update 1023: Hole by Hole just below Scores to beat) */ safe("Shots you\u2019ll face", () => faced2(I, all, meta, S, me && mine ? me.label : null, me ? { key: me.key, label: me.label, rounds: pd?.rounds || [] } : null, data)), histSec ? null : fitSec, safe("The plan", () => plan(H, openHole)), histSec, /* (update 1020: Cal's Way removed from this page) */ ...vt].filter(Boolean));
      if (histSec && pd?.ds && !PHONE_951) import("../fieldStore.js").then((m) => m.getFieldDetail(pd.ds.id, pd.ds.uploadedAt?.toMillis?.() ?? 0)).then((rr) => { if (tok !== drawTok || !rr?.players?.length || !histSec.isConnected) return; const ui = { open: new Set() }; const redo = () => mount(histSec, [histSec.firstChild, historyBody(course, me, pd, ui, rr.players, redo, fitSec)]); redo(); }).catch(() => {});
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

/** The subject's numbers (the field, or the player's own trails here) and the Top 10's (without them). */
export function subject(I, mine, key) {
  const sc = () => ({ n: 0, sum: 0, e: 0, b: 0, p: 0, g: 0 });
  if (!mine) return { holes: Object.fromEntries(Object.entries(I.holes).map(([h, X]) => [h, X.field])), top: Object.fromEntries(Object.entries(I.holes).map(([h, X]) => [h, X.top])), sg: I.sg.field, rounds: I.sg.fieldRounds, topSg: I.sg.top, topRounds: I.sg.topRounds, attempts: I.attempts, field: true };
  const holes = {}, top = {}, sgS = {}, sgMeTop = {}, rs = new Set(), rsTop = new Set(), att = {}, topSet = new Set(I.top || []);
  for (const h of Object.keys(I.holes)) { holes[h] = sc(); top[h] = { ...I.holes[h].top }; }
  const k5 = (s) => (s <= -2 ? "e" : s === -1 ? "b" : s === 0 ? "p" : "g");
  for (const t of mine) {
    const X = I.holes[t.h]; if (!X) continue;
    const qs = [...t.shots].sort((a, b) => a[0] - b[0]), wasTop = topSet.has(`${key}|${t.y}`);
    for (const q of qs) { const b = bucketOf(q, X.par, false); if (b) att[b] = (att[b] || 0) + 1; }
    const one = {}; trailSG({ ...t, shots: qs }, X.par, I.sg.E, one);
    for (const [b, v] of Object.entries(one)) { sgS[b] = (sgS[b] || 0) + v; if (wasTop) sgMeTop[b] = (sgMeTop[b] || 0) + v; }
    rs.add(`${t.y}|${t.r}`); if (wasTop) rsTop.add(`${t.y}|${t.r}`);
    if (t.s == null) continue;
    const o = holes[t.h]; o.n++; o.sum += t.s; o[k5(t.s)]++;
    if (wasTop) { const T = top[t.h]; T.n--; T.sum -= t.s; T[k5(t.s)]--; }
  }
  const topSg = {}; for (const b of new Set([...Object.keys(I.sg.top), ...Object.keys(sgMeTop)])) topSg[b] = (I.sg.top[b] || 0) - (sgMeTop[b] || 0);
  return { holes, top, sg: sgS, rounds: rs.size, topSg, topRounds: I.sg.topRounds - rsTop.size, attempts: att, field: false };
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
      birdie: (100 * (f.e + f.b)) / n, bogey: (100 * f.g) / n, fwy: X.par >= 4 ? val(X, "fwy") : null, gir: val(X, "gir"), go: X.par >= 4 ? val(X, "go") : null, miss, widths: ws };
  });
  [...out].sort((a, b) => (b.toPar ?? -9) - (a.toPar ?? -9)).forEach((x, i) => { x.hcp = i + 1; });
  return out;
}

/* (update 1024) the how-it's-worked-out notes folded away behind a tap, to save scrolling */
const info = (text) => (text ? el("details", { class: "ci2-info" }, [el("summary", {}, "How it\u2019s worked out"), el("p", { class: "muted small" }, text)]) : null);
const sec = (title, kids, note = null, cls = "") => el("section", { class: `panel ci2-sec ${cls}` }, [el("h2", { class: "ci2-h" }, title), ...[].concat(kids ?? []), /* (update 1023: one element or a list; the Game plan passed one and failed) */ note ? info(note) : null]);

/* ---------------- the scores to beat ---------------- */
function scores(I) {
  const ev = I.events, av = (k) => { const v = ev.map((e) => e[k]).filter((x) => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
  const cards = [["Make the cut", av("cut"), "cut"], ["Top 25", av("top25"), "t25"], ["Top 10", av("top10"), "t10"], ["Win", av("win"), "win"]].filter(([, v]) => v != null);
  if (!cards.length) return null;
  return sec("SCORES TO BEAT", [el("div", { class: "ci2-scores" }, cards.map(([l, v, c]) => el("div", { class: `ci2-score ${c}` }, [el("span", {}, l), el("strong", {}, toPar(v))])))],
    `For the week, to par: the average of ${ev.length} ${ev.length === 1 ? "event" : "events"} here (${ev.map((e) => e.y).join(", ")}).`);
}

/* ---------------- the game plan, in plain words ---------------- */
function plan(H, openHole) {
  // (update 497) each part of the plan: three big cards, the hole number large, the number that matters under it
  const top = (list, key, n = 3, min = -Infinity) => list.filter((x) => x[key] != null && x[key] > min).sort((a, b) => b[key] - a[key]).slice(0, n);
  const agg = H.map((x) => ({ ...x, ix: x.birdie - x.bogey }));
  const blocks = [
    ["Attack", "pos", "most birdies against bogeys", top(agg, "ix", 3, 0), (x) => [`${Math.round(x.birdie)}%`, "birdies", `${Math.round(x.bogey)}% bogeys`]],
    ["Play safe", "neg", "most bogeys against birdies", agg.filter((x) => x.ix < 0).sort((a, b) => a.ix - b.ix).slice(0, 3), (x) => [`${Math.round(x.bogey)}%`, "bogeys", `${Math.round(x.birdie)}% birdies`]],
    ["Fairways matter", "", "strokes lost missing the fairway", top(H, "fwy", 3, 0.05), (x) => [x.fwy.toFixed(2), "strokes", "missing the fairway"]],
    ["Greens matter", "", "strokes lost missing the green in regulation", top(H, "gir", 3, 0.05), (x) => [x.gir.toFixed(2), "strokes", "missing the green"]],
    ["Go for it", "pos", "strokes saved going for it, against laying up", top(H, "go", 3, 0.05), (x) => [x.go.toFixed(2), "strokes", "saved going for it"]],
    ["Tee miss to avoid", "neg", "the costlier side to miss off the tee", H.filter((x) => x.miss && x.miss.by >= 0.1).sort((a, b) => b.miss.by - a.miss.by).slice(0, 3), (x) => [x.miss.worse === "left" ? "Left" : "Right", "miss", `+${x.miss.by.toFixed(2)} vs the other side`]],
  ].filter(([, , , list]) => list.length);
  // (update 965) two columns (Attack beside Play safe …), each hole a short row: less empty space
  return sec("GAME PLAN", el("div", { class: "ci2-plan" }, blocks.map(([t, tone, sub, list, val]) => el("div", { class: `ci2-blk ${tone}` }, [
    el("div", { class: "ci2-blk-h" }, [el("h3", {}, t), el("span", { class: "muted small" }, sub)]),
    el("div", { class: "ci2-cards" }, list.map((x) => {
      const [big, unit, note] = val(x);
      const b = el("button", { type: "button", class: "ci2-big" }, [el("span", { class: "ci2-big-l" }, `Hole \u00b7 Par ${x.par}`), el("strong", { class: "ci2-big-n" }, String(x.h)),
        el("span", { class: "ci2-big-v" }, [el("b", {}, big), ` ${unit}`]), el("span", { class: "ci2-big-s" }, note)]);
      b.addEventListener("click", () => openHole(x.h));
      return b;
    }))]))), "Tap a hole for its numbers.");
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
function holesBlock(H, S, name, pick, toMap) {
  const tiles = el("div", { class: "ci2-tiles" }, H.map((x) => {
    const v = x.me?.n ? x.me.sum / x.me.n : null;
    const b = el("button", { type: "button", class: `ci2-tile${st.hole === x.h ? " on" : ""}`, style: `background:${tone(v)}`, "aria-pressed": String(st.hole === x.h) }, [
      el("span", { class: "ci2-tile-n" }, String(x.h)), el("span", { class: "ci2-tile-p" }, `Par ${x.par}`), el("strong", {}, v == null ? "—" : sgn(v)), el("span", { class: "ci2-tile-h" }, `${ord(x.hcp)} hardest`)]);
    b.addEventListener("click", () => pick(x.h));
    return b;
  }));
  const x = H.find((y) => y.h === st.hole);
  return [el("h2", { class: "ci2-h" }, "HOLE BY HOLE"), el("p", { class: "muted small" }, `${S.field ? "The field’s" : `${name}’s`} scoring to par on each hole (blue under, orange over). Tap one.`), tiles, x ? holeDetail(x, S, name, toMap) : null];
}
const mixRow = (label, o, par) => {
  if (!o?.n) return null;
  const v = o.sum / o.n, ks = ["e", "b", "p", "g"].filter((k) => o[k] > 0);
  return el("div", { class: "ci2-mix" }, [el("span", { class: "ci2-mix-k" }, [label, el("small", {}, `${o.n} rds`)]),
    el("span", { class: "sh-hb" }, ks.map((k) => { const p = (100 * o[k]) / o.n; return el("i", { style: `width:${p}%;background:${SC[k][1]}`, class: k === "p" ? "par" : null, title: `${SC[k][0]} ${o[k]}` }, p >= 14 ? `${Math.round(p)}%` : ""); })),
    el("strong", { class: `ci2-mix-v ${v > 0.005 ? "neg" : v < -0.005 ? "pos" : ""}` }, `${(par + v).toFixed(2)}`)]);
};
function holeDetail(x, S, name, toMap) {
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
function faced2(I, all, meta, S, hereName, P, data = null) {
  const sim = meta?.fit?.sim || I?.fit?.sim;
  const fR = I.sg?.fieldRounds || 0, fieldHere = I.attempts || {}, pr = (b) => (fR ? (fieldHere[b] || 0) / fR : null);
  if (!sim?.holes || !Object.keys(sim.holes).length) return sec("SHOTS YOU’LL FACE", [el("p", { class: "muted" }, "The hole-by-hole simulation isn’t ready for this course yet: its maps need rebuilding once (Upload Data › Strategy Maps › Rebuild maps; no new upload needed).")], null, "ci3-faced");
  // the player's usual shots per round from each distance (their last 40 rounds with shots), in this page's ranges
  const ftB = (d) => (d < 5 ? "3-5 ft" : d < 10 ? "5-10 ft" : d < 15 ? "10-15 ft" : d < 20 ? "15-20 ft" : d < 25 ? "20-25 ft" : ">25 ft");
  const ydB = (d) => (d < 30 ? "<30 yds" : d < 50 ? "30-50 yds" : d < 100 ? "50-100 yds" : d < 120 ? "100-120 yds" : d < 140 ? "120-140 yds" : d < 160 ? "140-160 yds" : d < 180 ? "160-180 yds" : d < 200 ? "180-200 yds" : d < 220 ? "200-220 yds" : ">220 yds");
  const toB = (sh) => { if (!sh.dist || sh.cat === "OTT") return null; const t = String(sh.dist).trim(), m = /(\d+(?:\.\d+)?)/.exec(t); if (!m) return null; const d = Number(m[1]) + (/^</.test(t) ? -0.5 : 0.5); return /ft/i.test(t) || sh.cat === "PUTT" ? (d < 3 ? null : ftB(d)) : ydB(d); };
  let usual = null, nR = 0; if (P?.rounds?.length) { const rs = P.rounds.filter((r) => !r.eventLevel && (r.shots || []).some((x) => x.dist)).sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(-40); nR = rs.length;
    if (nR >= 6) { usual = {}; for (const r of rs) for (const sh of r.shots || []) { const b = toB(sh); if (b) usual[b] = (usual[b] || 0) + (sh.w || 1); } for (const b in usual) usual[b] /= nR; } }
  const hereAct = hereName && S && !S.field && S.rounds ? Object.fromEntries(Object.entries(S.attempts || {}).map(([b, n]) => [b, n / S.rounds])) : null;
  const box = el("div", {}), f1 = (v) => (v == null ? "—" : v.toFixed(1)), f2 = (v) => (v == null ? "—" : v.toFixed(2));
  // (update 1018) drawn for the field at once; with a player, again once their shots on every course with shot data are in
  // (update 1023) a hole filter: every hole (a round), or one hole (each time it's played)
  const hKeys = Object.keys(sim.holes).filter((k) => sim.holes[k]?.par && sim.holes[k]?.y).sort((a, b) => Number(a) - Number(b));
  let holeSel = null, last = null;
  const draw = (H, who, pinfo) => {
    last = [H, who, pinfo]; const one = holeSel != null, per = one ? "a time" : "a round";
    const fR0 = H.simulateRound(sim, H.skillOf(sim), one ? 2000 : 400, 7, holeSel), mR0 = who ? H.simulateRound(sim, H.skillOf(sim, pinfo), one ? 2000 : 400, 7, holeSel) : null;
    const fieldSim = fR0.per, mine = mR0 ? mR0.per : null, exp = mine || fieldSim, outE = (mR0 || fR0).toOut || {}, outF = fR0.toOut || {}; /* (update 1024) strokes to hole out from each range */
    const rows = ATT_B.map((b) => ({ b, e: exp[b] || 0, fs: fieldSim[b] || 0, to: outE[b] ?? null, toF: outF[b] ?? null, fa: one ? null : pr(b), u: usual && !one ? usual[b] || 0 : null, act: hereAct && !one ? hereAct[b] || 0 : null })).filter((x) => x.e + (x.fa || 0) > (one ? 0.005 : 0.05));
    const pick = el("select", { class: "ci3-hole", "aria-label": "Which hole" }, [el("option", { value: "" }, "All holes (a round)"), ...hKeys.map((k) => el("option", { value: k }, `Hole ${k} \u00b7 par ${sim.holes[k].par} \u00b7 ${Math.round(sim.holes[k].y)} yds`))]);
    pick.value = holeSel ?? ""; pick.addEventListener("change", () => { holeSel = pick.value === "" ? null : pick.value; if (last) draw(...last); });
    const mx = Math.max(0.1, ...rows.map((x) => x.e));
    const grpOf = (b) => (/ft/.test(b) ? "PUTT" : /^<30|^30-50/.test(b) ? "ARG" : "APP"), GN = { APP: "Approach", ARG: "Around the green", PUTT: "Putting (3 ft and longer)" };
    const list = el("div", { class: "ci3-rows" }); let open = null, lastG = null;
    for (const g of ["APP", "ARG", "PUTT"]) for (const x of rows.filter((y) => grpOf(y.b) === g)) {
      if (g !== lastG) { lastG = g; const tot = rows.filter((y) => grpOf(y.b) === g).reduce((t, y) => t + y.e, 0); list.append(el("div", { class: "ci3-grp" }, [el("span", {}, GN[g]), el("b", {}, `${one ? f2(tot) : f1(tot)} ${per}`)])); }
      const gTo = rows.filter((y) => grpOf(y.b) === g && y.to != null).map((y) => y.to), lo = Math.min(...gTo), hi = Math.max(...gTo), tq = x.to == null || hi - lo < 0.01 ? null : (x.to - lo) / (hi - lo);
      const toCell = el("span", { class: `ci3-to${tq == null ? "" : tq <= 0.34 ? " good" : tq >= 0.67 ? " bad" : " mid"}`, title: "Strokes to hole out from here" }, x.to == null ? "\u2014" : x.to.toFixed(2));
      const row = el("button", { type: "button", class: "ci3-row ci3-row4", "aria-expanded": "false" }, [el("span", { class: "ci3-k" }, x.b), el("span", { class: "ci3-bar ci3-bar-exp" }, el("i", { class: "pos", style: `width:${((x.e / mx) * 100).toFixed(1)}%;left:0` })), el("b", { class: "ci3-v" }, one ? f2(x.e) : f1(x.e)), toCell]);
      const det = el("div", { class: "ci3-det" }, [
        el("div", {}, [el("span", {}, who ? `${who}, simulated here` : "The field, simulated here"), el("b", {}, `${f2(x.e)} ${per}`)]),
        x.to != null ? el("div", {}, [el("span", {}, `Strokes to hole out from ${x.b}${who ? ` (${who.split(" ").at(-1)})` : ""}`), el("b", {}, x.to.toFixed(2))]) : null,
        who && x.toF != null ? el("div", {}, [el("span", {}, `Strokes to hole out from ${x.b} (the field)`), el("b", {}, x.toF.toFixed(2))]) : null,
        x.u != null ? el("div", {}, [el("span", {}, `${who}, usually (last ${nR} rounds)`), el("b", {}, `${f2(x.u)} a round`)]) : null,
        x.act != null ? el("div", {}, [el("span", {}, `${hereName}, in their rounds here (${S.rounds})`), el("b", {}, `${f2(x.act)} a round`)]) : null,
        who ? el("div", {}, [el("span", {}, "The field, simulated here"), el("b", {}, `${f2(x.fs)} ${per}`)]) : null,
        x.fa != null ? el("div", {}, [el("span", {}, "The field, actually here"), el("b", {}, `${f2(x.fa)} a round`)]) : null]);
      det.hidden = true;
      row.addEventListener("click", () => { const on = det.hidden; if (open && open !== det) { open.hidden = true; open.previousSibling?.setAttribute("aria-expanded", "false"); } det.hidden = !on; row.setAttribute("aria-expanded", String(on)); open = on ? det : null; });
      list.append(row, det); }
    const tot = (g) => rows.filter((y) => grpOf(y.b) === g).reduce((t, y) => t + y.e, 0), top = [...rows].filter((x) => grpOf(x.b) === "APP").sort((a, b) => b.e - a.e)[0];
    const fN = one ? f2 : f1, lead = el("p", { class: "ci3-lead" }, [one ? `${who || "The field"}, each time on hole ${holeSel}: ` : `${who || "The field"}, a round here: `, el("b", {}, `${fN(tot("APP"))} approach shots`), `, ${fN(tot("ARG"))} around the green and ${fN(tot("PUTT"))} putts of 3 ft or more`, top ? `; the most from ${top.b} (${fN(top.e)})` : "", "."]);
    const greens = Object.values(sim.holes).map((h) => h.green).filter(Boolean), gAvg = greens.length ? Math.round(greens.reduce((a, b) => a + b, 0) / greens.length) : null;
    const how = who ? `${who}: ${pinfo.driveN ? `${pinfo.rawDrive >= 0 ? "+" : "−"}${Math.abs(pinfo.rawDrive).toFixed(0)} yds off the tee against the field on the same holes (${pinfo.driveN} drives; ${pinfo.drive >= 0 ? "+" : "−"}${Math.abs(pinfo.drive).toFixed(0)} used, pulled toward the field's for a small sample)` : "no drives on record on courses with shot data, so the field's length"}; how close they finish from each distance and how often they hole putts from their own shots on every course with shot data (${pinfo.nApp} shots and ${pinfo.nPutt} putts), pulled toward this course's field where they have few. ` : "";
    mount(box, [el("label", { class: "ci3-hole-l" }, [el("span", {}, "Hole"), pick]), lead, el("div", { class: "ci3-head" }, [el("span", {}, "Distance"), el("span", {}, `Expected shots ${one ? `on hole ${holeSel}, each time played` : "per round"}${who ? ` for ${who.split(" ").at(-1)}` : ""}`), el("span", {}, ""), el("span", { title: "Strokes to hole out from here" }, "To hole out")]), list,
      info(`${one ? `Hole ${holeSel} played 2,000 times` : "Every hole played 400 times"}: the tee shot where the field's drives finished${who ? `, moved by ${who.split(" ").at(-1)}'s extra length` : ""}; par 5s go for the green from as far as the field did, else lay up where the field laid up; each shot off the green finishes round the pin as spread out as ${who ? "their" : "the field's"} shots from that distance, and is on the green when it's inside the green's outline (measured on the map round every putt played on it${gAvg ? `: ${gAvg} sq yds on average here` : ""}); putts holed as often as ${who ? "they hole" : "the field holes"} them from that length. ${how}Not tee shots on par 4s and 5s, nor putts inside 3 ft. No penalties or hole-outs from off the green. To hole out: the strokes it took on average to finish the hole from that distance (that shot included), from the same simulation; green = the fewest in its group, red = the most. Tap a distance for the numbers.`), mixBox(holeSel)]);
  };
  // (update 1019) the same course, played to Cal's targets: the share of approach shots and of shots around the green in each range
  const mixBox = (only) => { try { /* (update 1024: only = the hole picked, else every hole) */
    const M = data ? targetMix(I, sim, meta, data, only) : null; if (!M || (!M.app && !M.arg)) return null;
    const APPR = ["30-50 yds", "50-100 yds", "100-120 yds", "120-140 yds", "140-160 yds", "160-180 yds", "180-200 yds", "200-220 yds", ">220 yds"], ARGR = ["<10 yds", "10-20 yds", "20-30 yds", "30-50 yds"];
    const col = (title, o, ks) => el("div", { class: "ci3-mix-c" }, [el("p", { class: "ci3-grp" }, [el("span", {}, title), el("b", {}, "100%")]),
      ...(o ? ks.filter((k) => (o[k] || 0) >= 0.05).map((k) => el("div", { class: "ci3-mix-r" }, [el("span", {}, k), el("span", { class: "ci3-bar ci3-bar-exp" }, el("i", { class: "pos", style: `width:${Math.min(100, o[k] || 0).toFixed(1)}%` })), el("b", {}, `${Math.round(o[k] || 0)}%`)])) : [el("p", { class: "muted small" }, "No best misses read yet.")])]);
    return el("div", { class: "ci3-mix" }, [el("h3", { class: "ci3-mix-h" }, `Played to Cal’s targets${only != null ? ` \u00b7 hole ${only}` : ""}`),
      info("The share of shots from each distance if every approach is played from Cal’s Aim off the tee and every miss finishes at Cal’s Best miss. Each column adds to 100%."),
      el("div", { class: "ci3-mix-g" }, [col("Approach", M.app, APPR), col("Around the green", M.arg, ARGR)]),
      info(`From the middle of each circle to the pin, on the map, over ${M.nH} hole${M.nH === 1 ? "" : "s"} (every pin on a hole shared equally). Par 3s from the tee; a par 5 goes for the green from the Aim when the field went for it from that far, else lays up where the field laid up. ${M.noAim ? `${M.noAim} par-4/5 pin${M.noAim === 1 ? "" : "s"} with no Aim yet use where the field's drives usually finish. ` : ""}${M.nMiss ? "" : "No Best miss is read yet, so there's no around-the-green split. "}Around the green in finer ranges (the best misses are all within 30 yds). The field's targets, not adjusted to a player's length.`)]);
  } catch (err) { console.warn("Target mix", err); return null; } };
  mount(box, el("p", { class: "muted small ta-loading" }, "Playing every hole…"));
  import("../holeSim.js").then(async (H) => {
    draw(H, null, null);
    if (!P?.key) return;
    box.insertBefore(el("p", { class: "muted small ta-loading ci3-wait" }, `Working out ${P.label}’s game from every course with shot data…`), box.firstChild);
    const cs = (all || []).filter((c) => c.fit?.sim && c.players?.[P.key]);
    const lists = await Promise.all(cs.map((c) => Promise.race([playerTrails(c, P.key), new Promise((r) => setTimeout(() => r(null), 15000))]).then((tr) => ({ sim: c.fit.sim, trails: tr?.trails || [] })).catch(() => null)));
    const pinfo = H.playerSim(lists.filter(Boolean));
    pinfo.nApp = H.tableCount(pinfo.app); pinfo.nPutt = H.tableCount(pinfo.putt);
    if (!box.isConnected) return;
    draw(H, P.label, pinfo);
  }).catch((err) => { console.error("Shots you'll face", err); mount(box, el("p", { class: "muted small" }, `The simulation couldn’t run (${err?.message || err}).`)); });
  return sec("SHOTS YOU’LL FACE", [box], null, "ci3-faced");
}

/* ---------------- against the Top 10: where they gain, where the subject holds up ---------------- */
function vsTop(H, S, name, first, openHole) {
  const holes = H.map((x) => { const a = x.me?.n ? x.me.sum / x.me.n : null, t = x.top?.n ? x.top.sum / x.top.n : null; return { ...x, v: a != null && t != null ? t - a : null }; }).filter((x) => x.v != null);
  const dists = skillsOf(S.sg, S.topSg).map((b) => { const me = S.rounds ? (S.sg[b] || 0) / S.rounds : null, tp = S.topRounds ? (S.topSg[b] || 0) / S.topRounds : null; return { b, v: me != null && tp != null ? me - tp : null }; }).filter((x) => x.v != null && (S.sg[x.b] != null || S.topSg[x.b] != null));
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
  return [sec("AGAINST THE TOP 10", [el("div", { class: "ci2-pair2" }, [part("Holes", all(holes, (x) => `Hole ${x.h}`, (x) => openHole(x.h))), part("Skills", all(dists, (x) => x.b))])],
    "Negative values (Red) indicate losing strokes vs average Top 10 finishers; Positive values (Green) indicate gaining strokes vs average Top 10 finishers")];
}
export { faced2 as __faced2 }; // (test pages only)
