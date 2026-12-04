/*
 * (update 506) Course Prep › Generate PDF: a premium course strategy report, letter landscape, the Callaway Tour
 * (update 1063: letter portrait; the maps cropped to where the hole is played, bigger, with Cal's targets circled on them;
 * no Cal's Way boxes; Historical SG/Round vs Top 10 and the optimal approach distribution as Course Insights shows them;
 * each pin's page with the expected shots on the hole)
 * Analytics bar on every page and its headers in capitals: a cover (the scores to beat, every hole's difficulty), the
 * course overview (each hole's numbers), the game plan (holes to attack and play safe, where the fairway, the green and
 * going for it matter, the tee miss to avoid, against the Top 10, the shots the course asks for), then a page a hole: the
 * Strategy Maps heatmaps (where tee shots and approaches finish), its scoring, pins, tee misses and up & down by miss.
 * Filtered by a player (their own shots here) or, with none or none of theirs here, the field. Opened in the report viewer
 * the Outlook report uses (outlook.html: Save PDF there), or a tab of its own.
 */
import { readFor, playerAim, playerProfileFrom } from "./calRead.js"; // (update 591; 1063: Cal's targets on the maps, a player's own aim)
import { el, mount } from "./ui.js";
import { heatData, heatImage, withMerges, zonesOf, keyZones, buildOverlay, learnOf, pinForShot, listHeatCourses, pinLabel, pinsOn } from "./courseHeat.js";
import { playerTrails, skillsOf } from "./courseShots.js";
import { esc, toPar, sgn, ord, pageHtml, coverHtml, courseHtml, expHtml, holeHtml, shell, stratPageHtml } from "./courseReportPages.js"; // (update 1063: letter portrait)


/** The button's dialog: "Filter by player?", an optional player search; then the report. */
export async function openReportDialog(ctx, course, btn) {
  const { pickWho } = await import("./views/coursePrepExtras.js");
  let who = null;
  const shade = el("div", { class: "cr-shade" });
  const box = el("div", { class: "cr-dlg", role: "dialog", "aria-label": "Generate the course report" });
  const W = await pickWho(ctx, (p) => { who = p; note.textContent = p ? `For ${p.label}` : ""; });
  const mine = !W.node && W.who; // (a player: their own, or the field)
  const note = el("p", { class: "muted small" }, "");
  const useMine = mine ? el("label", { class: "cr-check" }, [el("input", { type: "checkbox", checked: true }), ` Use my shots (${W.who.label})`]) : null;
  const go = el("button", { type: "button", class: "btn" }, "Generate PDF"), cancel = el("button", { type: "button", class: "btn ghost" }, "Cancel");
  const close = () => { shade.remove(); box.remove(); };
  cancel.addEventListener("click", close); shade.addEventListener("click", close);
  go.addEventListener("click", async () => {
    const pick = mine ? (useMine.querySelector("input").checked ? W.who : null) : who;
    const inApp = (() => { try { return matchMedia("(display-mode: standalone)").matches || navigator.standalone === true || /iPhone|iPad|iPod|Android/i.test(navigator.userAgent); } catch { return false; } })();
    const win = inApp ? null : window.open("", "_blank"); // (opened now, while it's still a tap: pop-up blockers allow it)
    if (win) win.document.write("<p style=\"font:14px sans-serif;padding:20px\">Building the course report…</p>");
    go.disabled = true; cancel.disabled = true;
    try {
      const html = await buildCourseReport(course, pick, (t) => { go.textContent = t; if (btn) btn.textContent = t; });
      close(); if (btn) btn.textContent = "Generate PDF";
      openHtml(html, win, inApp);
    } catch (err) {
      console.error(err); if (win) win.close();
      go.disabled = false; cancel.disabled = false; go.textContent = "Generate PDF"; if (btn) btn.textContent = "Generate PDF";
      note.textContent = `Couldn’t build the report: ${err?.message || err}`;
    }
  });
  mount(box, [el("h2", {}, "Filter by player?"), el("p", { class: "muted small" }, "Optional. Leave it blank for the field’s numbers; a player with no shots at this course gets the field’s too."),
    W.node || useMine, note, el("div", { class: "cr-acts" }, [cancel, go])]);
  document.body.append(shade, box);
}

/** The report written into the new tab, or (a phone, the installed app) the report viewer in this one. */
function openHtml(html, win, inApp) {
  if (inApp) {
    let ok = false; try { sessionStorage.setItem("ta.outlookReport", html); ok = true; } catch { /* (too big for this tab's storage) */ }
    if (ok) { location.href = "outlook.html"; return; }
  }
  if (win) {
    // (update 511) the tab's Save PDF and Close: the report page's own script (outlookView.js), loaded into the tab
    // (update 511) the tab opens the report page (outlook.html: Save PDF and Close), which takes the report from this one
    // (the site's security rules don't let a report written straight into a tab run its Save PDF)
    window.__taReport = html;
    win.location.href = new URL("outlook.html?tab=1", location.href).href;
    return;
  }
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  const a = document.createElement("a"); a.href = url; a.download = "course-report.html"; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 120000);
}

const dataUrlOf = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(String(r.status)); const b = await r.blob(); return await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(b); }); };
const loadImg = (src) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
const SCC = { e: "#1f4fd1", b: "#8fd3ff", p: "#e9ecef", g: "#ff9f43" };
const udCls = (p) => (p == null ? "" : p >= 75 ? "good" : p >= 50 ? "mid" : "bad");
const race = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]);

/** (update 1063) where the hole is played, as Strategy Maps crops it: every shot on the hole and its pins (the outermost 0.5%
 *  each way left out), with a margin of a tenth of the hole's length; kept whole when that trims little */
function cropOf(H, W, Hh) {
  if (!H || !W) return null;
  const xs = [], ys = []; for (const P of Object.values(H.pins || {})) { if (P?.x != null) { xs.push(P.x); ys.push(P.y); } for (const r of P?.rows || []) if (Number.isFinite(r.x) && Number.isFinite(r.y)) { xs.push(r.x); ys.push(r.y); } }
  if (xs.length < 20) return null; xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
  const q = (a, f) => a[Math.min(a.length - 1, Math.max(0, Math.round(f * (a.length - 1))))], lo = [q(xs, 0.005), q(ys, 0.005)], hi = [q(xs, 0.995), q(ys, 0.995)];
  const pad = Math.max(25, 0.1 * Math.hypot(hi[0] - lo[0], hi[1] - lo[1]));
  const x0 = Math.max(0, lo[0] - pad), y0 = Math.max(0, lo[1] - pad), x1 = Math.min(W, hi[0] + pad), y1 = Math.min(Hh, hi[1] + pad);
  if (x1 - x0 < 50 || y1 - y0 < 50 || (x1 - x0) * (y1 - y0) > 0.85 * W * Hh) return null;
  return { x0, y0, w: x1 - x0, h: y1 - y0 };
}
// Cal's targets as Strategy Maps draws them: lime the aim and the best miss, gold the second best, red to avoid and the worst miss, purple the lay-up spot
const TONE = { good: ["#a3e635", "rgba(163,230,53,0.12)"], ok: ["#ffd60a", "rgba(255,214,10,0.12)"], bad: ["#ff453a", "rgba(255,69,58,0.12)"], layup: ["#bf5af2", "rgba(191,90,242,0.14)"] };
const NAME = { tee: { good: "Aim", bad: "Avoid" }, miss: { good: "Best miss", ok: "2nd best miss", bad: "Worst miss" }, layup: { good: "Lay-up spot" } };
/** the tips for the shot a map shows (as Strategy Maps keeps them): Shot 1 on a par 4 or 5, the tee; the approach, the misses */
const tipsFor = (items, k, par) => { const teeTip = (it) => it.k === "tee" || (it.k === "surprise" && /^Surprise: drives/.test(it.t)); return (items || []).filter((it) => (!k ? true : k === 1 && par >= 4 ? teeTip(it) : it.k === "layup" ? par >= 5 && k === 2 : !teeTip(it))); };

/** A hole's heatmap as a picture: cropped to where it's played, the scoring zones over it (shot k's results), the pin, Cal's targets. */
async function holeMap(img, hm, H, P, par, k, learnKey, crop, tips, rot = false) { /* (rot: a wide hole turned upright, as the phone shows it) */
  const pin = pinForShot(P, k);
  if (!pin?.rows?.length) return null;
  const Z = zonesOf(pin, par, null, { toGo: true, yards: H.yards || null, dense: true, played: k || null });
  if (!Z.zones.length) return null;
  keyZones(Z, false);
  const ov = buildOverlay(img, Z, { W: hm.w, H: hm.h, par, mode: "score", res: 1400, learn: learnOf(H), learnKey });
  const C = crop || { x0: 0, y0: 0, w: hm.w, h: hm.h };
  const s = Math.min(1150 / C.w, 1150 / C.h, 2.5), cw = Math.round(C.w * s), ch = Math.round(C.h * s);
  const c = document.createElement("canvas"); c.width = cw; c.height = ch;
  const g = c.getContext("2d"); g.imageSmoothingQuality = "high";
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, ow = ov.canvas.width, oh = ov.canvas.height;
  g.drawImage(img, (C.x0 * iw) / hm.w, (C.y0 * ih) / hm.h, (C.w * iw) / hm.w, (C.h * ih) / hm.h, 0, 0, cw, ch);
  g.drawImage(ov.canvas, (C.x0 * ow) / hm.w, (C.y0 * oh) / hm.h, (C.w * ow) / hm.w, (C.h * oh) / hm.h, 0, 0, cw, ch);
  const T = (x, y) => [(x - C.x0) * s, (y - C.y0) * s], u = Math.max(1, Math.max(cw, ch) / 650);
  // Cal's targets: the outline round where those shots finished (or the circle), dashed, with a faint dark edge under it
  const key = new Map();
  for (const it of tips || []) for (const [x, y, r, tone, hull] of it.at || []) {
    const [col, fill] = TONE[it.k === "layup" ? "layup" : tone] || TONE.ok;
    const path = () => { g.beginPath();
      if (hull?.length >= 3) { const Q = hull.map(([hx, hy]) => T(hx, hy)), n = Q.length, q = (i) => Q[(i + n) % n]; g.moveTo(Q[0][0], Q[0][1]);
        for (let i = 0; i < n; i++) { const p0 = q(i - 1), p1 = q(i), p2 = q(i + 1), p3 = q(i + 2); g.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]); }
        g.closePath(); }
      else { const [cx, cy] = T(x, y); g.arc(cx, cy, r * s, 0, Math.PI * 2); } };
    g.setLineDash([8 * u, 6 * u]);
    path(); g.fillStyle = fill; g.fill(); g.strokeStyle = "rgba(0,0,0,0.45)"; g.lineWidth = 4 * u; g.stroke();
    path(); g.strokeStyle = col; g.lineWidth = 2.1 * u; g.stroke();
    g.setLineDash([]);
    const nm = NAME[it.k]?.[tone] || (it.h && it.h !== "Surprise" ? it.h : null); if (nm && !key.has(nm)) key.set(nm, it.k === "layup" ? "layup" : tone || "ok");
  }
  if (P.x != null) { const [px, py] = T(P.x, P.y), r = Math.max(6, cw / 70); g.fillStyle = "#ffd60a"; g.strokeStyle = "#111"; g.lineWidth = 1.8; g.beginPath(); g.moveTo(px, py - r); g.lineTo(px + r, py); g.lineTo(px, py + r); g.lineTo(px - r, py); g.closePath(); g.fill(); g.stroke(); }
  let out = c;
  if (rot) { out = document.createElement("canvas"); out.width = ch; out.height = cw; const g2 = out.getContext("2d"); g2.translate(0, cw); g2.rotate(-Math.PI / 2); g2.drawImage(c, 0, 0); c.width = 0; c.height = 0; } // ((x, y) to (y, W - x), as Strategy Maps turns it)
  const url = out.toDataURL("image/jpeg", 0.82), tall = out.height > out.width * 1.08; out.width = 0; out.height = 0; if (out !== c) { c.width = 0; c.height = 0; }
  return { url, tall, key: [...key] };
}

/** (update 1063) the expected shots on one hole, as Course Insights' Hole by Hole works them out (the hole played 2,000 times) */
function expectedOn(Hm, sim, h, I, S, pinfo, who) {
  const Hs = sim?.holes?.[h];
  if (!Hs?.par || !Hs?.y) return { rows: [], why: "Not ready for this hole yet: the course maps need rebuilding once (Upload Data › Strategy Maps › Rebuild maps)." };
  const ROWS = [">220 yds", "200-220 yds", "180-200 yds", "160-180 yds", "140-160 yds", "120-140 yds", "100-120 yds", "50-100 yds", "30-50 yds", "<30 yds", ">25 ft", "20-25 ft", "15-20 ft", "10-15 ft", "5-10 ft", "3-5 ft", "<3 ft", "Holed"];
  const cols = Hs.par >= 5 ? [2, 3, 4] : Hs.par === 4 ? [2, 3] : [2];
  const fR0 = Hm.simulateRound(sim, Hm.skillOf(sim), 2000, 7, h), mR0 = pinfo ? Hm.simulateRound(sim, Hm.skillOf(sim, pinfo), 2000, 7, h) : null;
  const P = (mR0 || fR0).byShot || {}, act = I.holes?.[h]?.toOut || null, simTo = fR0.toOut || {};
  const fieldTo = (b) => (act ? act[b] ?? null : simTo[b] ?? null);
  const adjOf = (b) => { if (!pinfo || !S || S.field) return null; const n = S.attempts?.[b] || 0, gg = S.sg?.[b]; return n && gg != null ? gg / (n + 20) : null; };
  const rows = ROWS.map((b) => { const f = fieldTo(b), aj = adjOf(b); return { b, p: cols.map((k) => P[k]?.[b] || 0), to: f == null ? null : aj != null ? f - aj : f }; }).filter((x) => x.p.some((v) => v >= 0.005));
  return { cols, rows, who: pinfo ? who : "the field" };
}

/** The whole report (an HTML document). */
export async function buildCourseReport(course, who, onStatus = () => {}) {
  const meta = course.heat;
  onStatus("Loading the course…");
  const raw = await heatData(meta), data = withMerges(meta, raw);
  let I = data?.insights;
  if (!I) throw new Error("this course has no insights yet: rebuild its maps on Upload Data");
  // (update 509) maps built before update 508 have no numbers for each pin: worked out here from the course's saved shots
  // (not saved; Rebuild maps on Upload Data saves them)
  if (meta.rawChunks && Object.values(I.holes || {}).some((x) => !x.pinStats)) {
    try {
      onStatus("Working out each pin from the saved shots…");
      const [{ loadRaw, RAW_COLS }, { shotAggregator }] = await Promise.all([import("./courseRaw.js"), import("./courseShots.js")]);
      const rows = await loadRaw(meta), agg = shotAggregator();
      for (let i = 0; i < rows.length; i += 100000) agg.add({ columns: meta.rawCols || RAW_COLS, rows: rows.slice(i, i + 100000) });
      const fresh = agg.finish().sort((x, y) => y.players.size - x.players.size)[0]?.data?.insights;
      if (fresh?.holes) I = { ...I, holes: Object.fromEntries(Object.entries(I.holes).map(([h, x]) => [h, x.pinStats || !fresh.holes[h]?.pinStats ? x : { ...x, pinStats: fresh.holes[h].pinStats }])) };
    } catch (err) { console.warn("pin numbers", err); }
  }
  const [{ subject, holeFacts, targetMix }, all] = await Promise.all([import("./views/coursePrepInsights.js"), listHeatCourses().catch(() => [])]);
  let mine = null;
  if (who) { const tr = await playerTrails(meta, who.key).catch(() => null); mine = tr?.trails?.length ? tr.trails : null; }
  const S = subject(I, mine, mine ? who.key : null), first = mine ? who.label.split(" ").filter((w) => w && !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w)).at(-1) : "the field";
  const holeNums = Object.keys(I.holes).map(Number).sort((a, b) => a - b);
  const yardsOf = (h) => data.holes?.[h]?.yards || meta.yards?.[h - 1] || null;
  const HF = holeFacts(I, holeNums, yardsOf, S);
  const logo = await dataUrlOf("media/logo.png").catch(() => dataUrlOf("icons/icon-192.png")).catch(() => null);
  const ev = I.events, events = course.mapEvents || ev.map((e) => e.y).join(", ");
  const pages = [];
  const page = (kicker, body, cls = "") => pages.push(pageHtml(logo, kicker, body, cls));
  const av = (k) => { const v = ev.map((e) => e[k]).filter((x) => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
  // the player's stats file (their history here, and Cal's aim moved for their game, as Strategy Maps does)
  let pd = null, prof = null;
  if (who) {
    try { const { playerData } = await import("./views/coursePrepExtras.js"); onStatus("Loading the player’s stats…"); pd = await race(playerData(who.key), 15000); if (pd?.rounds) prof = await playerProfileFrom(pd.rounds, who.label).catch(() => null); }
    catch (err) { console.warn("player data", err); }
  }

  // 1. the cover: the scores to beat, every hole, the game plan
  const tone = (v) => { if (v == null) return "#f1f3f5"; const t = Math.max(-1, Math.min(1, v / 0.35)); return t < 0 ? `rgba(61,156,255,${0.18 + 0.55 * -t})` : `rgba(255,${Math.round(159 - 90 * t)},${Math.round(67 - 9 * t)},${0.18 + 0.6 * t})`; };
  const top3 = (list, key, min = -Infinity) => list.filter((x) => x[key] != null && x[key] > min).sort((a, b) => b[key] - a[key]).slice(0, 3);
  const agg = HF.map((x) => ({ ...x, ix: x.birdie - x.bogey }));
  const card = (x, big, unit, note) => ({ h: x.h, par: x.par, big, unit, note });
  const blocks = [
    ["ATTACK", "pos", top3(agg, "ix", 0).map((x) => card(x, `${Math.round(x.birdie)}%`, "birdies", `${Math.round(x.bogey)}% bogeys`))],
    ["PLAY SAFE", "neg", agg.filter((x) => x.ix < 0).sort((a, b) => a.ix - b.ix).slice(0, 3).map((x) => card(x, `${Math.round(x.bogey)}%`, "bogeys", `${Math.round(x.birdie)}% birdies`))],
    ["FAIRWAYS MATTER", "", top3(HF, "fwy", 0.05).map((x) => card(x, x.fwy.toFixed(2), "strokes", "missing the fairway"))],
    ["GREENS MATTER", "", top3(HF, "gir", 0.05).map((x) => card(x, x.gir.toFixed(2), "strokes", "missing the green"))],
    ["GO FOR IT", "pos", top3(HF, "go", 0.05).map((x) => card(x, x.go.toFixed(2), "strokes", "saved going for it"))],
    ["TEE MISS TO AVOID", "neg", HF.filter((x) => x.miss && x.miss.by >= 0.1).sort((a, b) => b.miss.by - a.miss.by).slice(0, 3).map((x) => card(x, x.miss.worse === "left" ? "Left" : "Right", "miss", `+${x.miss.by.toFixed(2)} vs the other side`))],
  ].filter(([, , l]) => l.length);
  page("Course strategy report", coverHtml({
    course: course.name,
    sub: `${esc(events)} · ${mine ? `Prepared for <b>${esc(who.label)}</b>` : who ? `${esc(who.label)} has never played here: <b>field averages</b>` : "<b>Field averages</b>"}`,
    scores: [["Make the cut", av("cut"), "#c8372d"], ["Top 25", av("top25"), "#e07a1f"], ["Top 10", av("top10"), "#c99a00"], ["Win", av("win"), "#1e8a4c"]].filter(([, v]) => v != null),
    stripNote: `${mine ? `${first}’s` : "the field’s"} scoring to par a hole (blue under par, orange over) and how hard it plays`,
    strip: HF.map((x) => { const v = x.me?.n ? x.me.sum / x.me.n : null; return { h: x.h, par: x.par, v, hcp: x.hcp, bg: tone(v) }; }),
    blocks, foot: `Scores to beat: the week, to par, the average of ${ev.length} ${ev.length === 1 ? "event" : "events"} here.` }), "cov");

  // 2. (update 1063) the course page: Historical SG/Round vs Top 10 (the player's shots here, else the field's) and the optimal approach distribution
  const holesV = HF.map((x) => { const a = x.me?.n ? x.me.sum / x.me.n : null, t = x.top?.n ? x.top.sum / x.top.n : null; return { k: `Hole ${x.h}`, v: a != null && t != null ? t - a : null }; }).filter((x) => x.v != null);
  const skills = skillsOf(S.sg, S.topSg).map((b) => { const me = S.rounds ? (S.sg[b] || 0) / S.rounds : null, tp = S.topRounds ? (S.topSg[b] || 0) / S.topRounds : null; return { k: b, v: me != null && tp != null ? me - tp : null }; }).filter((x) => x.v != null && (S.sg[x.k] != null || S.topSg[x.k] != null));
  const sim = meta?.fit?.sim || I?.fit?.sim;
  let dist = null;
  try { if (sim?.holes) { const M = targetMix(I, sim, meta, raw); if (M?.app) {
    const R = ["30-50 yds", "50-100 yds", "100-120 yds", "120-140 yds", "140-160 yds", "160-180 yds", "180-200 yds", "200-220 yds", ">220 yds"], v = R.map((k) => M.app[k] || 0);
    const tc = all.map((c) => { const n = R.map((k) => c.attempts?.[k] || 0), t = n.reduce((a, b) => a + b, 0); return t >= 200 ? n.map((x) => (100 * x) / t) : null; }).filter(Boolean);
    const pN = mine ? R.map((k) => S.attempts?.[k] || 0) : null, pT = pN ? pN.reduce((a, b) => a + b, 0) : 0;
    dist = { R, v, avg: tc.length >= 2 ? R.map((_, i) => tc.reduce((a, c) => a + c[i], 0) / tc.length) : null, nAvg: tc.length, mine: pT >= 20 ? pN.map((x) => (100 * x) / pT) : null, nMine: pT, last: first,
      sub: `following optimal tee shots (Cal’s Aim), over ${M.nH} hole${M.nH === 1 ? "" : "s"}; share of approach shots from each distance (adds to 100%)` }; } } }
  catch (err) { console.warn("approach distribution", err); }
  page("The course", courseHtml({ course: course.name, holes: holesV, skills, dist,
    vsSub: mine ? `${who.label}, from their shots here` : who ? `${who.label} has never played here: the field average` : "the field average" }), "cp");
  // 2b. (update 1066) Home's Course Strategy, from this course's shots: talking points, player outlook, skill importance, hole strategy
  try { const { courseStrategy } = await import("./courseStrategy.js");
    const G = courseStrategy({ I, H: HF, S, who: mine ? who : null, course: course.name, pinName: (h, p) => pinLabel(meta, h, p) }), sub0 = mine ? `${who.label} against the field` : "the field";
    /* (update 1067) three pages: Talking Points (the aggressiveness table in full, ⚠ blow-up holes); Player Outlook and Skill Importance; Hole Strategy */
    for (const ids of [["talk"], ["hole"]]) /* (update 1068: no Player Outlook or Skill Importance) */ if (ids.some((k) => G[k].length)) page("Course strategy", stratPageHtml(course.name, G, ids, sub0), "sp"); }
  catch (err) { console.warn("course strategy", err); }

  // 3. (update 507) the player's history at this course, from their stats: only when they have rounds here
  if (who && pd) {
    try {
      const { sameCourse } = await import("./sg.js"), d = pd;
      const rounds = d?.rounds || [], here = rounds.filter((rd) => sameCourse(rd.course, course.name));
      if (here.length) {
        const elsewhere = rounds.filter((rd) => !sameCourse(rd.course, course.name));
        const per = (rs, cat = null, dist2 = null) => (rs.length ? rs.reduce((t, rd) => t + rd.shots.reduce((u, x) => u + ((!cat || x.cat === cat) && (!dist2 || x.dist === dist2) ? x.sg || 0 : 0), 0), 0) / rs.length : null);
        const CATS = [[null, "Total"], ["OTT", "Off the tee"], ["APP", "Approach"], ["ARG", "Around the green"], ["PUTT", "Putting"]], CN = { OTT: "Off the tee", APP: "Approach", ARG: "Around the green", PUTT: "Putting" };
        const evs = new Map(); for (const rd of here) { const k = `${rd.event}|${rd.year}`; (evs.get(k) || evs.set(k, { event: rd.event, year: rd.year, end: rd.date, rs: [] }).get(k)).rs.push(rd); const e = evs.get(k); if (String(rd.date) > String(e.end)) e.end = rd.date; }
        const cls = (v) => (v == null ? "" : v > 0.005 ? "pos" : v < -0.005 ? "neg" : "");
        const shotsAt = (rs, cat, dd) => rs.reduce((t, rd) => t + rd.shots.reduce((u, x) => u + (x.cat === cat && x.dist === dd ? x.w || 1 : 0), 0), 0);
        const dl = []; const seen = new Set(); for (const rd of here) for (const x of rd.shots) { if (!x.cat || !x.dist) continue; const k = `${x.cat}|${x.dist}`; if (seen.has(k)) continue; seen.add(k); if (shotsAt(here, x.cat, x.dist) < 4) continue; const a = per(here, x.cat, x.dist), b = per(elsewhere, x.cat, x.dist); if (a != null && b != null) dl.push({ cat: x.cat, dist: x.dist, d: a - b, a, b }); }
        const gains = dl.filter((x) => x.d > 0.005).sort((a, b) => b.d - a.d).slice(0, 6), losses = dl.filter((x) => x.d < -0.005).sort((a, b) => a.d - b.d).slice(0, 6);
        const sorted = [...here].sort((a, b) => per([b]) - per([a])), best = sorted[0], worst = sorted.at(-1);
        const ph = per(here), pe = per(elsewhere);
        const catMax = Math.max(0.05, ...CATS.flatMap(([k]) => [Math.abs(per(here, k) || 0), Math.abs(per(elsewhere, k) || 0)]));
        const hbar = (v, c) => `<div class="hb"><i class="${c}" style="${v < 0 ? "right:50%" : "left:50%"};width:${(Math.min(1, Math.abs(v || 0) / catMax) * 50).toFixed(1)}%"></i></div>`;
        const field = d?.field || [];
        const finish = (e) => {
          const played = field.map((p) => ({ p, rs: p.rounds.filter((rd) => rd.event === e.event && String(rd.year) === String(e.year)) })).filter((x) => x.rs.length);
          if (!played.length) return "—";
          const cntR = ((rs) => (rs.some((r) => r.eventLevel) ? Infinity : new Set(rs.map((r) => r.roundNo || r.date)).size)), most = ((cs) => { const f = cs.filter(Number.isFinite).sort((a, b) => b - a); return f.length ? f[Math.min(f.length - 1, Math.max(3, Math.ceil(f.length * 0.1)) - 1)] : 0; })(played.map((x) => cntR(x.rs)));
          const list = played.filter((x) => cntR(x.rs) >= most).map((x) => ({ key: x.p.key, v: per(x.rs) })).sort((a, b) => b.v - a.v);
          const i = list.findIndex((x) => x.key === who.key);
          return i < 0 ? (e.rs.length < most ? "MC" : "—") : `${i + 1} of ${list.length}`;
        };
        const rdName = (rd) => esc(`${rd.event || ""} ${rd.year || ""}${rd.roundNo ? ` · Round ${rd.roundNo}` : ""}`);
        const tbl = (hd, rows, empty) => `<table><thead><tr>${hd.map((h, i2) => `<th${i2 ? ' class="n"' : ""}>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("") || `<tr><td colspan="${hd.length}" class="muted">${empty}</td></tr>`}</tbody></table>`;
        const dRow2 = (x) => `<tr><td>${CN[x.cat] || x.cat} · ${esc(x.dist)}</td><td class="n ${cls(x.a)}">${sgn(x.a)}</td><td class="n ${cls(x.b)}">${sgn(x.b)}</td><td class="n ${cls(x.d)}"><b>${sgn(x.d)}</b></td></tr>`;
        page("Course history", `<div class="hist"><h2 class="h">COURSE HISTORY <small>${esc(who.label)} at ${esc(course.name)} against elsewhere (their rounds at other courses), from the stats</small></h2>
          <div class="scores s6"><div class="sc"><span>Rounds here</span><b>${here.length}</b><small>${evs.size} ${evs.size === 1 ? "tournament" : "tournaments"}</small></div><div class="sc"><span>SG per round here</span><b class="${cls(ph)}">${sgn(ph)}</b><small>strokes gained</small></div><div class="sc"><span>Elsewhere</span><b class="${cls(pe)}">${sgn(pe)}</b><small>${elsewhere.length} rounds</small></div><div class="sc"><span>Here vs else</span><b class="${cls(ph - pe)}">${sgn(ph - pe)}</b><small>per round</small></div>
            <div class="sc"><span>Best round here</span><b class="${cls(per([best]))}">${sgn(per([best]))}</b><small>${rdName(best)}</small></div><div class="sc"><span>Toughest here</span><b class="${cls(per([worst]))}">${sgn(per([worst]))}</b><small>${rdName(worst)}</small></div></div>
          <div class="hrow"><div><h3>HERE AGAINST ELSEWHERE <small>strokes gained per round</small></h3>
              <div class="hcat"><div class="hk"><div>Category</div><div><span class="hlg"><i class="here"></i>Here</span> <span class="hlg"><i class="else"></i>Elsewhere</span></div><div class="n">Here / else</div><div class="n">Diff</div></div>
              ${CATS.map(([k, l]) => { const h0 = per(here, k), a0 = per(elsewhere, k); return `<div class="hc${k ? "" : " tot"}"><span class="l">${l}</span><div class="bars">${hbar(h0, "here")}${hbar(a0, "else")}</div><span class="v"><b class="${cls(h0)}">${sgn(h0)}</b><em class="${cls(a0)}">${sgn(a0)}</em></span><span class="n ${cls(h0 - a0)}"><b>${sgn(h0 - a0)}</b></span></div>`; }).join("")}</div></div>
            <div><h3>TOURNAMENTS HERE</h3>${tbl(["Tournament", "Rounds", "SG / round", "Finish"], [...evs.values()].sort((a, b) => String(b.end).localeCompare(String(a.end))).slice(0, 8).map((e) => `<tr><td>${esc(e.event)} ${esc(e.year || "")}</td><td class="n">${e.rs.length}</td><td class="n ${cls(per(e.rs))}"><b>${sgn(per(e.rs))}</b></td><td class="n"><b>${esc(finish(e))}</b></td></tr>`), "None")}</div></div>
          <div class="hrow r2">
            <div><h3>BETTER HERE <small>per round</small></h3>${tbl(["Shot", "Here", "Else", "Diff"], gains.map(dRow2), "None")}</div>
            <div><h3>WORSE HERE <small>per round</small></h3>${tbl(["Shot", "Here", "Else", "Diff"], losses.map(dRow2), "None")}</div>
          </div></div>`, "hpage");
      }
    } catch (err) { console.warn("course history", err); }
  }

  // 4. a page for every pin on every hole: its maps (Cal's targets on them), scoring, tee misses, up & down, expected shots
  let Hm = null, pinfo = null;
  if (sim?.holes) { try { Hm = await import("./holeSim.js"); } catch (err) { console.warn("hole simulation", err); } }
  if (Hm && mine) { // the player's game from every course with shot data (their length, how close they finish, putts holed), as Course Insights
    try { onStatus(`Working out ${who.label}’s game…`);
      const cs = all.filter((c) => c.fit?.sim && c.players?.[who.key]);
      const lists = await race(Promise.all(cs.map((c) => race(playerTrails(c, who.key), 15000).then((tr) => ({ sim: c.fit.sim, trails: tr?.trails || [] })).catch(() => null))), 45000);
      if (lists) pinfo = Hm.playerSim(lists.filter(Boolean)); } catch (err) { console.warn("player's game", err); }
  }
  const expMemo = new Map(), expFor = (h) => { if (!Hm) return null; if (!expMemo.has(h)) { try { expMemo.set(h, expectedOn(Hm, sim, h, I, S, pinfo, who?.label)); } catch (err) { console.warn("expected shots", h, err); expMemo.set(h, { rows: [], why: "The simulation couldn’t run for this hole." }); } } return expMemo.get(h); };
  const mixRow = (label, o, par) => { if (!o?.n) return ""; const ks = ["e", "b", "p", "g"].filter((k) => o[k] > 0); return `<div class="mix"><span>${esc(label)}<small>${o.n} rds</small></span><i>${ks.map((k) => { const p = (100 * o[k]) / o.n; return `<b style="width:${p}%;background:${SCC[k]}">${p >= 14 ? `${Math.round(p)}%` : ""}</b>`; }).join("")}</i><em>${(par + o.sum / o.n).toFixed(2)}</em></div>`; };
  const fromHist = (h) => { const o = { n: 0, sum: 0, e: 0, b: 0, p: 0, g: 0 }; for (const [k, v] of Object.entries(h || {})) { const s2 = Number(k); o.n += v; o.sum += s2 * v; o[s2 <= -2 ? "e" : s2 === -1 ? "b" : s2 === 0 ? "p" : "g"] += v; } return o; };
  const fromTrails = (ts) => { const o = { n: 0, sum: 0, e: 0, b: 0, p: 0, g: 0 }; for (const t of ts) { if (t.s == null) continue; o.n++; o.sum += t.s; o[t.s <= -2 ? "e" : t.s === -1 ? "b" : t.s === 0 ? "p" : "g"]++; } return o; };
  const total = HF.reduce((t, x) => t + pinsOn(meta, data, x.h).length, 0); let done = 0;
  for (const x of HF) {
    const X = I.holes[x.h], H = data.holes?.[x.h] || { pins: {} }, hm = meta.holes?.[x.h], par = x.par;
    const pinAvg = (p) => { const o = fromHist(H.pins?.[p]?.hist); return o.n ? { avg: par + o.sum / o.n, n: o.n } : null; };
    const pins = pinsOn(meta, data, x.h).sort((a, b) => (pinAvg(b)?.avg ?? -9) - (pinAvg(a)?.avg ?? -9)); // (hardest first)
    let img = null; if (hm) { try { img = await loadImg(await heatImage(meta, x.h)); } catch (err) { console.warn("hole image", x.h, err); } }
    const crop = hm ? cropOf(H, hm.w, hm.h) : null, cw0 = crop ? crop.w : hm?.w || 0, ch0 = crop ? crop.h : hm?.h || 0;
    const rot = cw0 > ch0 * 1.25; // (update 1063) a wide hole turned upright: the page is portrait, the maps side by side
    for (const pid of pins) {
      onStatus(`Drawing hole ${x.h}, ${pinLabel(meta, x.h, pid)} (${++done} of ${total})…`);
      await new Promise((r) => setTimeout(r, 0));
      const P = H.pins[pid], ids = P?.merged || [pid], maps = [];
      let read = readFor(X.strategy, ids); if (read && prof) { try { read = playerAim(read, prof); } catch { /* (the field's aim) */ } }
      if (img && P) {
        const ks = P.byShot ? (par <= 3 ? [1] : [1, par - 2]) : [0];
        for (const k of ks) { try { const m = await holeMap(img, hm, H, P, par, k, `${meta.id}|${x.h}`, crop, tipsFor(read?.r?.items, k, par), rot); if (m) maps.push({ ...m, cap: k === 0 ? "EVERY SHOT" : k === 1 && par >= 4 ? "TEE SHOT · WHERE TEE SHOTS FINISH" : "APPROACH · WHERE APPROACHES FINISH" }); } catch (err) { console.warn("hole map", x.h, pid, err); } }
      }
      // this pin's tee misses and up & down (a combined pin: its pins added up; older builds: the hole's)
      const D = {}; for (const o of X.drivePins ? ids.map((id) => X.drivePins[id]).filter(Boolean) : [X.drive]) for (const [k, a] of Object.entries(o || {})) { const b = (D[k] ||= [0, 0]); b[0] += a[0]; b[1] += a[1]; }
      const U = {}; for (const id of ids) for (const [side, lies] of Object.entries(X.udPins?.[id] || {})) for (const [lie, a] of Object.entries(lies)) { const o = (U[side] ||= {}), b = (o[lie] ||= [0, 0]); b[0] += a[0]; b[1] += a[1]; }
      const okD = (o) => o && o[0] >= 5, dAvg = (o) => (okD(o) ? par + o[1] / o[0] : null);
      const worse = okD(D.L) && okD(D.R) ? (dAvg(D.L) > dAvg(D.R) ? "L" : "R") : null;
      const cell = (side) => {
        const o = U[side] || {}, t = Object.values(o).reduce((a, b) => [a[0] + b[0], a[1] + b[1]], [0, 0]), p = t[0] ? Math.round((100 * t[1]) / t[0]) : null;
        const lies = [["Fairway", "Fwy"], ["Rough", "Rgh"], ["Bunker", "Bnk"]].filter(([l]) => o[l]?.[0]).map(([l, sh]) => `<em class="${o[l][0] < 5 ? "few" : ""}">${sh} ${Math.round((100 * o[l][1]) / o[l][0])}% <small>(${o[l][0]})</small></em>`).join("");
        return `<div class="u ${udCls(p)}${t[0] && t[0] < 5 ? " few" : ""}"><span>${side.replace("-", " ")}</span><b>${p == null ? "—" : `${p}%`}</b>${lies || "<small></small>"}</div>`;
      };
      const PSs = ids.map((id) => X.pinStats?.[id]).filter(Boolean), sum2 = (k) => { const o = {}; for (const P0 of PSs) for (const [kk, a] of Object.entries(P0[k] || {})) { const b = (o[kk] ||= [0, 0]); b[0] += a[0]; b[1] += a[1]; } return o; };
      const m2 = (a) => (a && a[0] ? a[1] / a[0] : null);
      const valOf = (o, k) => { if (k === "go") { const g = o.go, l = o.lay; return g && l && g[0] >= 3 && l[0] >= 3 ? m2(l) - m2(g) : null; } const h = o.hit, m = o.miss; return h && m && h[0] >= 3 && m[0] >= 3 ? m2(m) - m2(h) : null; };
      const pv = PSs.length ? { fwy: par >= 4 ? valOf(sum2("fwy"), "fwy") : null, gir: valOf(sum2("gir"), "gir"), go: par >= 4 ? valOf(sum2("go"), "go") : null, widths: Object.entries(PSs[0].widths || {}).map(([c, w]) => [Number(c), w]).sort((a, b) => a[0] - b[0]) } : { fwy: x.fwy, gir: x.gir, go: x.go, widths: x.widths };
      const sumSc = (k) => { const o = { n: 0, sum: 0, e: 0, b: 0, p: 0, g: 0 }; for (const P0 of PSs) for (const kk of Object.keys(o)) o[kk] += P0[k]?.[kk] || 0; return o; };
      if (par >= 4 && okD(D.C) && (okD(D.L) || okD(D.R))) { const L0 = D.L || [0, 0], R0 = D.R || [0, 0]; pv.fwy = (L0[1] + R0[1]) / (L0[0] + R0[0]) - D.C[1] / D.C[0]; }
      const facts = [];
      if (pv.fwy != null) facts.push(`<b>Fairway</b> missing it costs ${pv.fwy.toFixed(2)}`);
      if (pv.gir != null) facts.push(`<b>Green in regulation</b> missing it costs ${pv.gir.toFixed(2)}`);
      if (pv.go != null) facts.push(`<b>Going for it</b> ${pv.go >= 0 ? `saves ${pv.go.toFixed(2)}` : `costs ${Math.abs(pv.go).toFixed(2)}`} on laying up`);
      if (pv.widths.length) facts.push(`<b>Fairway width</b> about ${Math.min(...pv.widths.map((w) => w[1]))}–${Math.max(...pv.widths.map((w) => w[1]))} yds where drives land`);
      const myPin = mine ? fromTrails(mine.filter((t) => Number(t.h) === x.h && ids.includes(String(t.p)))) : null, pl = pinLabel(meta, x.h, pid);
      page(`Hole ${x.h} · ${pl}`, holeHtml({ h: x.h, pin: pl, maps,
        blow: X?.field?.n >= 20 && (X.dbl?.[0] || 0) / X.field.n >= 0.06 ? `${Math.round((100 * X.dbl[0]) / X.field.n)}% double bogey or worse` : null, /* (update 1067) */
        sub: `Par ${par}${x.yds ? ` · ${x.yds} yds` : ""} · ${ord(x.hcp)} hardest hole${pins.length > 1 ? ` · ${ord(pins.indexOf(pid) + 1)} hardest of its ${pins.length} pins` : ""}`,
        scoring: `<div class="sec"><h3>SCORING <small>this pin</small></h3>${mine && myPin?.n ? mixRow(first, myPin, par) : ""}${mixRow("Field", PSs.length ? sumSc("field") : fromHist(P?.hist), par)}${PSs.length ? mixRow("Top 10", sumSc("top"), par) : ""}</div>`,
        tee: par >= 4 && (okD(D.L) || okD(D.R)) ? `<div class="sec"><h3>OFF THE TEE <small>average score after</small></h3><div class="tee">${[["L", "Left miss", dAvg(D.L)], ["C", "Fairway", dAvg(D.C)], ["R", "Right miss", dAvg(D.R)]].map(([k, l, v]) => `<div class="${worse === k ? "worse" : ""}"><span>${l}</span><b>${v == null ? "—" : v.toFixed(2)}</b></div>`).join("")}</div></div>` : "",
        ud: Object.keys(U).length ? `<div class="sec"><h3>UP &amp; DOWN BY MISS <small>within 30 yds</small></h3><div class="ud">${cell("Long-Left")}${cell("Long")}${cell("Long-Right")}${cell("Left")}<div class="u gr"><i></i></div>${cell("Right")}${cell("Short-Left")}${cell("Short")}${cell("Short-Right")}</div></div>` : "",
        facts: facts.length ? `<div class="sec"><h3>WHAT MATTERS <small>${PSs.length ? "this pin" : "the hole"}</small></h3><ul class="facts">${facts.map((f) => `<li>${f}</li>`).join("")}</ul></div>` : "",
        exp: expHtml(expFor(x.h)) }), "holep");
    }
  }

  const title = `${course.name} · Course Strategy Report${mine ? ` · ${who.label}` : ""}`;
  return shell(title, pages);
}
