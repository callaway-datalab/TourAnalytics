/*
 * (update 456) Course Prep › Strategy Maps: each hole's image with the scoring zones over it. Pins switch in place (the
 * image stays); Field or the player picked (the zones weighted by their own strokes gained at that distance and lie);
 * the scoring itself, birdie to bogey, as in the course report. Tap a spot for its numbers (a dot marks it). (update 461)
 * Zoom in (pinch, the wheel, or + / −) and drag to look around; the picture is redrawn sharp at each zoom.
 */
import { el, mount, infoTip } from "../ui.js";
import { sameCourse } from "../sg.js";
import { effectiveTeam } from "../preview.js";
const CAT_NAME = { OTT: "Off-the-Tee", APP: "Approach", ARG: "Around-the-Green", PUTT: "Putting" };
import { readFor, readCard, playerProfile, playerAim, driveFor, driveHere, fieldDriveHere, TOUR_DRIVE } from "../calRead.js"; // (update 589; 594: a player's own aim)
// (update 594) the Off the tee misses and Up & down by miss boxes: hidden for now (true brings them back)
const SHOW_MISS_MAPS = false;
import { greenAim, paintAim, isApproachTab, RADAR_FT, RADAR_N, RADAR_DEG } from "../greenAim.js";
import { greenRoom, holeCrop, holeTees, LOW_MEM, freeCanvases, lieName, heatData, heatImage, pinsOn, pinLabel, renamePin, setPinOff, withMerges, mergePins, splitPins, zonesOf, keyZones, skillFor, buildOverlay, paintHeat, paintBase, toDisp, toImg, zoneAt, zoneCat, learnOf, skillIndex, fmtPar, scoreT, pinForShot, shotsFor } from "../courseHeat.js";
import { pickWho, playerData } from "./coursePrepExtras.js";
import { playerTrails, LIE_NAMES, eKey, dOf } from "../courseShots.js"; // (update 479; 503: eKey)
import { BUILD_VERSION } from "../courseRaw.js"; // (update 498)
import { clientKey } from "../data.js"; // (update 500)
import { goOf } from "../strategy.js";
import { lieOfTip, capCircle, shotEdge, tabPool, teeReach, distPrior, teeAim, teeAvoid, avoidWhyNot } from "../calFinal.js"; // (update 747: going for it or laying up, from a tapped spot)

const st = { hole: 1, pin: {}, view: "field", mode: "score", shot: "1", calOn: true /* (update 1199) Cal's targets on by default */ }; // (kept while the app is open)

export async function drawHeat(ctx, course) {
  const meta = course.heat;
  const back = el("button", { type: "button", class: "link" }, `← ${course.name}`);
  back.addEventListener("click", () => ctx.go({ name: "prepMenu", course }));
  const body = el("div", {}, el("p", { class: "muted ta-loading" }, "Loading the zones…"));
  let calUnder = null; // (update 1534) Cal's miss circles for the map to draw under the radar
  let whoLoading = false; // (update 1521) a player picked and their numbers still loading: Cal's circles held till they're in (one set, not the field's then theirs)
  let prof = null, stockOnly = null; // (update 1333: stockOnly, "Me" from the bag alone)
  // (update 594) the player picked: their driving and best approach range, for Cal's Read
  let who = null, ix = null, mineHere = null, trails = null, ready = false; // (trails: the player picked: their rounds here, shot by shot)
  // (update 536) a player picked while the page is still being set up waits for it: loading them straight away reached
  // parts of the page not made yet ("Cannot access 'trails' before initialization") and the page failed
  const W = await pickWho(ctx, (p) => { who = p; if (ready) loadWho(); });
  who = W.who;
  const whoLine = el("p", { class: "muted small sh-who", hidden: true }); /* (update 1182) not shown: the player view line and Course History link at the top */
  mount(ctx.body, [el("p", { class: "crumb" }, back), el("section", { class: "sh sh-bare" /* (update 617: no card round it) */ }, [
    // (update 616) no title block: just the player search
    W.node, whoLine]), body]);
  let data, raw;
  try { raw = await heatData(meta); data = withMerges(meta, raw); /* (update 468: with the admin's combined pins) */ } catch (err) { console.error(err); mount(body, el("p", { class: "empty" }, "Couldn’t load the zones. Try again.")); return; }
  const holeNums = [...new Set([...Object.keys(data.holes || {}), ...Object.keys(meta.holes || {})].map(Number))].filter((n) => n > 0).sort((a, b) => a - b);
  if (!holeNums.length) { mount(body, el("p", { class: "empty" }, "No holes for this course yet.")); return; }
  if (!holeNums.includes(st.hole) || st.course !== meta.id) { st.hole = holeNums[0]; st.course = meta.id; st.pin = {}; }
  if (course.startHole && holeNums.includes(course.startHole)) { st.hole = course.startHole; delete course.startHole; } // (update 491: from Course Insights)
  if (course.startPin) { st.pin[st.hole] = course.startPin; delete course.startPin; } // (update 589: from Cal's Read)
  if (course.calCircles) { st.calOn = true; delete course.calCircles; } // (update 592: Cal's spots circled)

  // the page: holes, then pins and the switches, then the picture
  const holeBar = el("div", { class: "sh-holes", role: "tablist", "aria-label": "Hole" });
  const pinBar = el("div", { class: "sh-pins", role: "group", "aria-label": "Pin" });
  const yrBox = el("div", { class: "sh-yrs", hidden: true }); // (update 1291) the admin's Years panel: the years of a hole's shots, some left out
  // (update 494) the pins hardest first (by their scoring average to par; pins without scores last)
  const pinAvg = (n, p) => { const h = data.holes?.[n]?.pins?.[p]?.hist || {}; let t = 0, c = 0; for (const [k, v] of Object.entries(h)) { t += Number(k) * v; c += v; } return c ? t / c : -Infinity; };
  const pinsByHard = (n) => pinsOn(meta, data, n).map((p, i) => [p, pinAvg(n, p), i]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map((x) => x[0]);
  const isP = () => !!who; // (update 494: no Field / Player switch: a player picked shows the player, else the field)
  const shotSeg = el("div", { class: "seg seg-sm", role: "group", "aria-label": "Which shot" }); // (update 482)
  const shotRow = el("div", { class: "sh-sw sh-shot-row", hidden: true }, shotSeg);
  const head = el("div", { class: "sh-head" });
  const img = new Image(); // (drawn on a canvas, so a phone can show it upright)
  const base = el("canvas", { class: "sh-img", role: "img", "aria-label": "Hole map" });
  const cv = el("canvas", { class: "sh-cv", "aria-hidden": "true" });
  const pop = el("div", { class: "sh-pop", hidden: true, role: "dialog", "aria-label": "Zone" });
  // (update 461) zoom: the picture (and the zones over it) inside a frame that scales and moves; the dot and the popup
  // stay outside it, on top
  // (update 479) the player's past shots on the hole, drawn over the map (inside the zoom, so they zoom with it)
  const NS = "http://www.w3.org/2000/svg", sv = (t, a = {}) => { const e = document.createElementNS(NS, t); for (const [k, v] of Object.entries(a)) if (v != null) e.setAttribute(k, v); return e; };
  const trSvg = sv("svg", { class: "sh-trails", preserveAspectRatio: "none", "aria-hidden": "true" });
  const bdSvg = sv("svg", { class: "sh-trails sh-board", preserveAspectRatio: "none", "aria-hidden": "true" }); // (update 497: the up & down board)
  const spSvg = sv("svg", { class: "sh-trails sh-spot", preserveAspectRatio: "none", "aria-hidden": "true" }); // (update 500: the circle tapped, its shots)
  const msSvg = sv("svg", { class: "sh-trails sh-spot", preserveAspectRatio: "none", "aria-hidden": "true" }); // (update 501: a miss square's shots)
  const calSvg = sv("svg", { class: "sh-trails sh-spot sh-cal", preserveAspectRatio: "none", "aria-hidden": "true" }); // (update 592: Cal's Read: its spots circled)
  // (update 1017) the picture trimmed to the playable hole: the layers sit in a box bigger than the map, shifted so only the
  // trimmed part shows (every tap and drawing still works in the whole picture's coordinates)
  const teeSvg = sv("svg", { class: "sh-trails sh-tee", preserveAspectRatio: "none", "aria-hidden": "true" }); // (update 1286: a dot on each tee box)
  const cropBox = el("div", { class: "sh-crop" }, [base, cv, teeSvg, trSvg, bdSvg, spSvg, msSvg, calSvg]);
  const zoomBox = el("div", { class: "sh-zoom" }, [cropBox]);
  const pastBtn = el("button", { type: "button", class: "sh-past", hidden: true }, "Show Past Shots");
  // (update 997) the heatmap on or off (on to start; kept while the page is open)
  const heatBtn = el("button", { type: "button", class: "sh-heat-btn on", "aria-pressed": "true" }, "Turn Heatmap Off");
  const setHeat = () => { const on = st.heatOn !== false; heatBtn.classList.toggle("on", on); heatBtn.setAttribute("aria-pressed", String(on)); heatBtn.textContent = on ? "Turn Heatmap Off" : "Turn Heatmap On"; /* (update 1510: says what a tap does) */ legend.hidden = !on;
    /* (update 1508) off: the heatmap (and the pin radar) taken off, the pin kept: painted again, not the whole layer hidden */
    drawCal(); /* (update 1534: the miss circles move between the map and the outline layer with the heatmap) */ drawLegend(); /* (update 1538: the radar's ring note goes with it) */ if (Z && size.w) paintHeat(cv, Z, ov, { W: size.w, H: size.h, pin: pinNow, rot, heat: on, under: calUnder }); };
  heatBtn.addEventListener("click", (e) => { e.stopPropagation(); st.heatOn = st.heatOn === false; setHeat(); });
  const hist = el("div", { class: "sh-hist" });
  const trKey = el("div", { class: "sh-legend sh-tr-key", hidden: true }); // (the past shots' colours)
  const dot = el("i", { class: "sh-dot", hidden: true, "aria-hidden": "true" });
  const zIn = el("button", { type: "button", class: "sh-zb", "aria-label": "Zoom in" }, "+"), zOut = el("button", { type: "button", class: "sh-zb", "aria-label": "Zoom out" }, "\u2212"), zFit = el("button", { type: "button", class: "sh-zb sh-zfit", "aria-label": "Whole hole", hidden: true }, "Fit");
  const zGreen = el("button", { type: "button", class: "sh-zb sh-zfit sh-zgreen", "aria-label": "Zoom to the green" }, "Zoom to Green"); // (update 1515)
  // (update 986) a hole with no picture (none uploaded, or it wouldn't load): said, not a blank box
  const imgNote = el("p", { class: "sh-noimg-note", hidden: true });
  const stage = el("div", { class: "sh-stage" }, [zoomBox, dot, imgNote]); // (update 1385: its buttons on the frame, in its corners)
  const sayNoImg = (n, why) => { imgNote.hidden = !why; if (why) imgNote.textContent = why === "none" ? `No image for hole ${n} yet. ${ctx.state?.isAdmin && !effectiveTeam(ctx.state).preview ? `Upload this course\u2019s hole images on Upload Data \u2192 Strategy Maps (a folder named ${meta.courseNum || "with its courseNum"}).` : "It\u2019s on its way."}` : `Hole ${n}\u2019s image couldn\u2019t be loaded. Check your connection and open the hole again.`; };
  /* (update 1331) Cal's targets switched on but none for this shot (too few shots to circle): said on the map */
  const noTgt = el("div", { class: "sh-notgt", hidden: true, role: "status" });
  const frame = el("div", { class: "sh-frame" }, [stage, pastBtn, heatBtn, el("div", { class: "sh-zbar" }, [zGreen, el("div", { class: "sh-zrow" }, [zIn, zOut, zFit])])]); // (update 1383) the map's box the page's width, blank either side of a narrow hole
  const stageWrap = el("div", { class: "sh-stage-wrap", "data-own-taps": "" /* (update 1373: its taps move the circle; not "outside" its pop-up) */ }, [frame, pop, noTgt]); // (update 501: the popup can sit above or below the map)
  const legend = el("div", { class: "sh-legend" });
  queueMicrotask(setHeat); /* (update 997: the button's state once everything's made) */
  const keys = el("div", { class: "sh-keys" });
  const calKey = el("div", { class: "sh-calkey", hidden: true }); // (update 594) what Cal's circles mean, above the map (600: only those drawn for the shot picked)
  const stratBox = el("div", { class: "sh-strat", hidden: true }); // (update 588) the strategy insights for this hole and pin (589: Cal\u2019s Read)
  const teeBox = el("div", { class: "sh-tee", hidden: true }); // (update 492) the left and right tee misses, this pin
  const udBox = el("div", { class: "sh-tee sh-ud3", hidden: true }); // (update 525: laid out as the Off the tee row, its blocks 3 x 3) // (update 491) up & down by where the approach missed, this pin
  const prev = el("button", { type: "button", class: "btn ghost small" }, "← Prev"), next = el("button", { type: "button", class: "btn ghost small" }, "Next →");
  prev.addEventListener("click", () => go(-1)); next.addEventListener("click", () => go(1));
  /* (update 1222) where the shots were played from, at this pin: a button and a pop-up (the course report's table) */
  const fromBtn = el("button", { type: "button", class: "btn ghost small sh-from-btn" }, "Where the shots were played from");
  fromBtn.addEventListener("click", async () => {
    const [{ fromTable, fromOfTrails }, { popup }] = await Promise.all([import("./ciCards.js"), import("./insightPages.js")]);
    const n = st.hole, ids = (pinNow?.merged || [st.pin[n]]).map(String), X = data.insights?.holes?.[n], pr = X?.par || par;
    const own = who ? myTrails().filter((t) => t.s != null) : [];
    let src = null, whoL = "field";
    if (who && own.length >= 8) { src = fromOfTrails(own, pr); whoL = String(who.label || "").split(" ").filter(Boolean).at(-1) || who.label; }
    else { const PF = ids.map((id) => X?.pinStats?.[id]?.from).filter((f) => f?.n); if (PF.length) { src = { n: 0 }; for (const f of PF) { src.n += f.n; for (const [k, o] of Object.entries(f)) { if (k === "n") continue; const c = src[k] || (src[k] = {}); for (const [b, v] of Object.entries(o)) c[b] = (c[b] || 0) + v; } } } }
    const tbl = fromTable(src, pr, whoL, "at this pin", { title: false });
    const pinTxt = pinLabel(meta, n, st.pin[n]) || "this pin";
    popup(`Hole ${n} · ${pinTxt}`, el("div", { class: "ci7 ci7-inpop" }, tbl ? [tbl] : [el("p", { class: "ci7-note" }, ctx.state?.isAdmin ? "Shows once this course’s maps are rebuilt (Upload Data › Strategy Maps › Rebuild maps)." : "Not ready for this course yet.")]), "Where the shots were played from");
    document.querySelector(".ip-popwrap")?.classList.add("ci7-popw");
  });
  mount(body, el("section", { class: "panel sh-panel" }, [holeBar, el("div", { class: "sh-ctl" }, [pinBar]), yrBox, head, hist, /* (update 1344) Cal’s Way, folded small on the right of the Shot 1 / 2 switch and the circles’ key (open: full width under them) */ el("div", { class: "sh-calrow" }, [el("div", { class: "sh-calrow-l" }, [shotRow]), stratBox]), teeBox, udBox, stageWrap, legend, calKey /* (update 1381: Aim / Avoid under the colours) */, el("div", { class: "sh-from-row" }, fromBtn) /* (update 1373: under the map; 1381: under the keys) */, trKey, keys, el("div", { class: "sh-nav" }, [prev, next])]));

  let Z = null, par = 4, size = { w: 0, h: 0 }, pinNow = null, imgFor = null, rot = false;
  // a wide hole on a phone: turned upright, tee at the bottom (as the Course Maps are)
  let tees = []; // (update 1286) the tee boxes, in the picture's pixels
  let crop = null; // (update 1017) the playable part of the picture, in its own pixels: { x0, y0, w, h } (null: all of it)
  const setGeom = () => { const C = size.w && crop ? crop : { x0: 0, y0: 0, w: size.w, h: size.h };
    rot = !!size.w && matchMedia("(max-width: 600px)").matches && C.w > C.h * 1.25;
    // the trimmed part on screen (turned: x across is the picture's y, y down is the picture's width less x)
    const dx0 = rot ? C.y0 : C.x0, dy0 = rot ? size.w - (C.x0 + C.w) : C.y0, dw = rot ? C.h : C.w, dh = rot ? C.w : C.h, DW = rot ? size.h : size.w, DH = rot ? size.w : size.h;
    stage.style.aspectRatio = size.w ? `${dw} / ${dh}` : "16 / 9"; stage.style.setProperty("--ar", size.w ? String(dw / dh) : "1.78"); /* (update 490: the width that keeps the whole hole on the screen) */ stage.classList.toggle("rot", rot);
    Object.assign(cropBox.style, size.w ? { left: `${(-100 * dx0) / dw}%`, top: `${(-100 * dy0) / dh}%`, width: `${(100 * DW) / dw}%`, height: `${(100 * DH) / dh}%` } : { left: "0", top: "0", width: "100%", height: "100%" }); drawTeeDot(); };
  function drawTeeDot() { while (teeSvg.firstChild) teeSvg.removeChild(teeSvg.firstChild); const W = size.w, Hh = size.h;
    if (!W || !tees.length) { teeSvg.style.display = "none"; return; } teeSvg.style.display = "";
    const r = Math.max(W, Hh) / 400; // (update 1287: a shot dot's size)
    teeSvg.setAttribute("viewBox", rot ? `0 0 ${Hh} ${W}` : `0 0 ${W} ${Hh}`);
    const g = sv("g", rot ? { transform: `translate(0 ${W}) rotate(-90)` } : {}); teeSvg.appendChild(g);
    for (const [x, y] of tees) g.append(sv("circle", { cx: x, cy: y, r, fill: "#ffffff", stroke: "#111", "stroke-width": 1.5, "vector-effect": "non-scaling-stroke" })); }
  // (update 1017) where the hole is played: every shot on the hole (all its pins; the outermost 0.5% each way left out as
  // strays) and the pins, with a margin of a tenth of the hole's length (25 px at least). Kept whole when that trims little.
  const cropOf = (n) => holeCrop(data, n, size.w, size.h); // (update 1279: shared with the home page)
  // (update 457) the zones' picture is worked out once (it reads the image for the edges of each lie), then only drawn
  let ov = null;
  // (update 461) worked out at the image's own size (sharp edges where the lie changes), once for each hole, pin and view
  const ovMemo = new Map();
  // (update 513) the painted overlays kept: a few on a phone (each is a picture the size of the hole image, and an iPhone
  // reloads the page when pictures use too much memory), the least recently used let go and its memory handed back
  const MEMO_MAX = LOW_MEM ? 4 : 24;
  const memoPut = (k, o) => {
    ovMemo.delete(k); ovMemo.set(k, o);
    for (const [k0, o0] of ovMemo) { if (ovMemo.size <= MEMO_MAX) break; if (o0 === ov || o0 === o) continue; ovMemo.delete(k0); freeCanvases([o0?.canvas]); }
  };
  // (update 482) the shot picked (where shot 1, 2 or 3 finished), when this hole has it: 0 for every shot
  // (update 484) no All shots: shot 1 unless another is picked (0 only for courses uploaded before update 482)
  const kOf = (n, parN) => { const H = data.holes?.[n]; if (!Object.values(H?.pins || {}).some((p) => p.byShot)) return 0; const k = Number(st.shot) || 1; return shotsFor(parN).includes(k) ? k : 1; };
  const vkOf = () => (isP() && ix ? `p:${who?.key}${prof?.drive ? ":d" : ""}` /* (update 1534: and once their driving is in: Shot 1 is cut at their reach) */ : "f");
  const memoKey = (n, pid, parN, im = 1) => `${n}|${pid}|${vkOf()}|s${kOf(n, parN)}|${im}`;
  // (update 747) a Shot tab's map: every shot played from that shot's area (where shot k usually finishes: the middle 90% of
  // their distances to the pin, 5 yds either way), whatever its stroke number, scored as if you got there in k shots
  const areaMemo = new WeakMap();
  const areaPin = (pin, k) => { const P = pinForShot(pin, k); if (!k || !pin?.rows?.length || !P?.rows?.length) return P;
    const m = areaMemo.get(pin) || areaMemo.set(pin, new Map()).get(pin); if (m.has(k)) return m.get(k);
    const yd = (r) => (r.dist == null ? null : /^green$/i.test(r.lie) ? r.dist / 3 : r.dist), ds = []; for (const r of P.rows) { const d = yd(r); if (d != null) for (let i = 0; i < Math.min(r.n || 1, 50); i++) ds.push(d); }
    if (ds.length < 20) { m.set(k, P); return P; } ds.sort((a, b) => a - b); const lo = ds[Math.floor(ds.length * 0.05)] - 5, hi = ds[Math.floor(ds.length * 0.95)] + 5;
    const out = { ...P, rows: pin.rows.filter((r) => !/^tee$/i.test(r.lie) && yd(r) != null && yd(r) >= lo && yd(r) <= hi) }; m.set(k, out); return out; };
  const zonesFor = (n, pid, parN) => {
    const H = data.holes?.[n] || { pins: {} }, k = kOf(n, parN), p = pinForShot(H.pins[pid], k); // (update 753: where shot k finished, again: the area band took in the drive zone on a par 5's Shot 2)
    const Zs = zonesOf(p, parN, ix, { toGo: !!data.toGo, yards: H.yards || meta.yards?.[n - 1] || course.yards?.[n - 1] || null, dense: !!data.shots || (p.rows?.length || 0) > 600, played: k || null });
    // (update 1508) the approach tab only where approaches finish: within 50 yds of the pin (a par 3's Shot 1, a par 4's
    // Shot 2), 100 on a par 5's Shot 2; nothing back in the fairway
    if (isApproachTab(k, parN)) { const lim = parN >= 5 ? 100 : 50; Zs.zones = Zs.zones.filter((z) => z.dp == null || z.dp <= lim); Zs.total = Zs.zones.reduce((t, z) => t + (z.n || 1), 0); }
    return Zs;
  };
  // (update 1504) on the approach shot's tab the green shows where to aim (greenAim.js), not the heatmap
  /* (update 1519) the approaches that finished on the green at this pin: each spot's hole score against par (the approach in
     regulation, k shots, plus its strokes to hole out from there) */
  /* (update 1520) every putt at this pin (whatever shot it was), each as a birdie putt: its strokes to hole out less 2 (a spot's
     number read as the heatmap reads it: strokes to hole out, a hole score, or already against par in regulation) */
  /* (update 1526) the putts from the raw shots when the course has them (the same ones the pop-up counts, so the radar, its best
     zone and the pop-up agree): each its strokes to hole out less 2; else the map's rows */
  const rawPutts = (n, pid) => { const P = data.holes?.[n]?.pins?.[pid], ids = new Set((P?.merged || [pid]).map(String));
    return (rawBy?.get(n)?.shots || []).filter((q) => ids.has(q.pid) && q.lie === "green" && Number.isFinite(q.v)); };
  const greenShots0 = (P, parN) => (P?.rows || []).filter((r) => r.x != null && lieName(r.lie) === "green" && Number.isFinite(r.v)).map((r) => ({ x: r.x, y: r.y, n: r.n || 1, s: data.toGo ? r.v - 2 : r.v >= 1.5 ? r.v - parN : r.v }));
  const greenShots = (P, parN, n, pid) => (meta.rawChunks ? rawPutts(n, pid).map((q) => ({ x: q.x, y: q.y, n: 1, s: q.v - 2 })) : greenShots0(P, parN));
  let rawWait = null;
  const withAim = (o, Zp, n, pid, parN) => { if (!o || o.aimDone) return o;
    // (update 1526) a course with raw shots: the radar waits for them (it appears once, from the putts the pop-up counts)
    if (meta.rawChunks && !rawBy && isApproachTab(kOf(n, parN), parN)) { o.aimWait = true;
      rawWait ||= rawIndex().catch(() => null).then(() => { if (ov?.aimWait) { ov.aimWait = false; withAim(ov, Z, st.hole, st.pin[st.hole], par); paint(); } });
      return o; }
    o.aimDone = true; o.aimWait = false;
    if (isApproachTab(kOf(n, parN), parN)) { try { const P = data.holes?.[n]?.pins?.[pid], A = greenAim(Zp, o, P, { scale: aimScale(n, P, parN), from: aimFrom(n, P, parN), shots: greenShots(P, parN, n, pid), mAdj: parN - 2 - (kOf(n, parN) || parN - 2) /* (update 1518; 1519: sections where approaches finished on the green, coloured by their scores) */ }); if (A) { A.par = parN; paintAim(o, A); } } catch (err) { console.warn("green aim", err); } }
    return o; };
  // (update 1505) the spread is the field's, scaled by the player picked's approach skill from where the field usually hits
  // its approach (the shot before's finishes; a par 3's yardage): strokes gained a shot s, spread e^(−s / 0.4) times the
  // field's (+0.1 a shot: about a fifth tighter), kept between 0.6 and 1.8 times
  // (update 1506) where the approach is played from, for the radar's long and short: the shot before's usual finish (its
  // spots' centre, weighted by their shots), a par 3's tee
  const aimFrom = (n, P, parN) => { const k = kOf(n, parN);
    if (k >= 2) { const rows = (pinForShot(P, k - 1)?.rows || []).filter((r) => !/^green$/i.test(r.lie || "")); let sx = 0, sy = 0, w = 0; for (const r of rows) { const q = r.n || 1; sx += r.x * q; sy += r.y * q; w += q; } return w ? { x: sx / w, y: sy / w } : null; }
    const T = holeTees(data, n); return T.length ? { x: T[0][0], y: T[0][1] } : null; };
  const aimScale = (n, P, parN) => { if (!isP() || !ix || !P) return 1;
    const k = kOf(n, parN), H = data.holes?.[n] || {};
    let yds = null;
    if (k >= 2) { const rows = pinForShot(P, k - 1)?.rows || [], ds = []; for (const r of rows) { if (r.dist == null || /^green$/i.test(r.lie)) continue; for (let i = 0; i < Math.min(r.n || 1, 50); i++) ds.push(r.dist); } if (ds.length >= 5) { ds.sort((a, b) => a - b); yds = ds[Math.floor(ds.length / 2)]; } }
    else yds = H.yards || meta.yards?.[n - 1] || course.yards?.[n - 1] || null;
    if (!(yds > 30)) return 1;
    const sk = skillFor(ix, { cat: "Approach", lie: k >= 2 ? "fairway" : "tee", d: `${Math.round(yds)} yds` });
    return sk && Number.isFinite(sk.sg) ? Math.max(0.6, Math.min(1.8, Math.exp(-sk.sg / 0.4))) : 1; };
  /* (update 1529) the heatmap from the raw shots, as the circle counts them: each shot its own small spot (about 10 yds of
     reach, as the circle), smoothed within its own lie only (a fairway never takes on a bunker's or the rough's numbers) */
  const rawZones = (Zp, n, pid, parN, kk = null) => { // (update 1535: kk, a tab other than the one showing)
    if (!meta.rawChunks || !rawBy) return Zp;
    const P = data.holes?.[n]?.pins?.[pid], ids = new Set((P?.merged || [pid]).map(String)), k = kk ?? kOf(n, parN), { pool, ppy } = poolFor(n, ids, k, parN);
    const lim = isApproachTab(k, parN) ? (parN >= 5 ? 200 /* (update 1545: a par 5's Shot 2 out to 200 yds, the lay-up too) */ : 50) : Infinity, usePl = isP() && !!ix, rk = 4.5 * (ppy || 3);
    /* (update 1534) Shot 1: nothing past where Cal's aim can go: the 98th percentile of this hole's drives (a player picked:
       theirs, moved by how much farther the field drives it here), so the heatmap's best spot is one Cal can pick */
    let teeAt = null, hiY = Infinity;
    if (k === 1) { ({ teeAt, hiY } = teeReach(rawBy?.get(n)?.shots || [], ids, ppy)); /* (update 1535: the one the rebuild's aim uses) */
      if (teeAt && isP() && prof?.drive) { /* (update 1549: no ix needed: you with stock yardages only, your stock reach, not the field's) */ const rd = readFor(data.insights?.holes?.[n]?.strategy, [...ids]); const h = rd?.r ? driveHere(rd.r, prof).hi : 0; if (h > 0) hiY = h; } }
    const zones = [];
    for (const q of pool) { if (q.s == null) continue; if (teeAt && Math.hypot(q.x - teeAt[0], q.y - teeAt[1]) / (ppy || 3) > hiY) continue; const dp = q.px != null ? Math.hypot(q.x - q.px, q.y - q.py) / (ppy || 3) : null; if (dp != null && dp > lim) continue;
      let v = q.s; if (usePl) { const sk = skillFor(ix, { lie: q.lie, d: q.lie === "green" ? `${Math.round((dp || 0) * 3)} ft` : `${Math.round(q.d ?? dp ?? 0)} yds` }); if (sk && Number.isFinite(sk.sg)) v -= sk.sg; }
      zones.push({ x: q.x, y: q.y, L: q.lie, n: 1, v, field: q.s, rk, dp, px: q.px, py: q.py }); }
    /* (update 1535) each spot scored as a circle centred there would be (10 yds off the tee, 8 round the green, its own lie's
       shots), leaning toward what that lie scores at about the same distance from the pin: the same scoring Cal's tee aim is
       placed by, so the aim sits on the bluest spot */
    const pr = distPrior(zones, ppy);
    return { ...Zp, zones, hasN: true, total: zones.length, raw: true, prior: pr, disc: (isApproachTab(k, parN) ? 8 : 10) * (ppy || 3), teeAt, hiY, ppy };
  };
  let rawKick = false, __rz = null;
  // (update 1530) raw shots count one each: full strength from about 3 nearby (the map's rows needed 8), never under 40%
  const rawFaint = () => (rawBy ? (c) => Math.min(1, 0.2 + 0.08 * c) /* (update 1547: full only with 10 shots in the circle, as Cal's circles need; 1 shot about a quarter, 5 about 60%) */ : undefined);
  /* (update 1531) a raw heatmap's spots: a shot reaches 1.5 times its reach, no further; and a spot's number is pulled toward
     the hole's average as if 3 average shots were there too, so two bad shots in the rough don't paint it full red */
  const rawOpt = (zs) => (zs?.raw ? { faint: rawFaint(), disc: zs.disc, prior: { k0: 3, at: zs.prior.at } } : { faint: rawFaint() });
  const rebuild = () => {
    if (!Z || !size.w) { ov = null; return; }
    if (meta.rawChunks && !rawBy) { ov = null; if (!rawKick) { rawKick = true; rawIndex().catch(() => null).then(() => { rebuild(); drawAll(); drawLegend(); }); } return; } // (update 1529: the heatmap waits for the raw shots: drawn once, from them)
    const k = memoKey(st.hole, st.pin[st.hole], par, img.naturalWidth ? 1 : 0);
    ov = withAim(ovMemo.get(k) || buildOverlay(img.naturalWidth ? img : null, (__rz = rawZones(Z, st.hole, st.pin[st.hole], par)), { ownLie: true /* (update 1529: every lie smoothed on its own) */, ...rawOpt(__rz), W: size.w, H: size.h, par, mode: "score", learn: learnOf(data.holes?.[st.hole]), learnKey: `${meta.id}|${st.hole}` }), Z, st.hole, st.pin[st.hole], par);
    memoPut(k, ov);
    prewarm();
  };
  // (update 480) then the next hole: its picture and its first pin, so Next is quick too
  let warmedHole = null;
  const warmNextHole = async (vk) => {
    const nx = holeNums[holeNums.indexOf(st.hole) + 1], hm = nx ? meta.holes?.[nx] : null, H = nx ? data.holes?.[nx] : null;
    if (!nx || !hm || !H || warmedHole === `${nx}|${vk}`) return;
    warmedHole = `${nx}|${vk}`;
    try {
      const url = await heatImage(meta, nx); if (!url) return;
      const im = new Image(); im.src = url; await im.decode();
      const p0 = st.pin[nx] && pinsByHard(nx).includes(st.pin[nx]) ? st.pin[nx] : pinsByHard(nx)[0];
      const parN = H.par || meta.par?.[nx - 1] || course.par?.[nx - 1] || 4;
      if (!p0 || ovMemo.has(memoKey(nx, p0, parN)) || (meta.rawChunks && !rawBy)) return;
      await new Promise((r) => setTimeout(r, 200));
      const Zp = zonesFor(nx, p0, parN);
      keyZones(Zp, isP() && !!ix);
      memoPut(memoKey(nx, p0, parN), withAim(buildOverlay(im, (__rz = rawZones(Zp, nx, p0, parN)), { ownLie: true /* (update 1529: every lie smoothed on its own) */, ...rawOpt(__rz), W: hm.w, H: hm.h, par: parN, mode: "score", learn: learnOf(H), learnKey: `${meta.id}|${nx}` }), Zp, nx, p0, parN));
    } catch { /* (it's only a head start) */ }
  };
  // (update 480) the hole's other pins worked out while the map is looked at, one at a time, so switching is instant
  let warmT = null;
  const prewarm = () => {
    clearTimeout(warmT);
    if (LOW_MEM) return; // (update 513) not on a phone: each pin worked out ahead is another big picture kept
    warmT = setTimeout(() => {
      if (!img.naturalWidth || !size.w || (meta.rawChunks && !rawBy)) return;
      const n = st.hole, H = data.holes?.[n]; if (!H) return;
      const vk = `${vkOf()}|s${Number(st.shot) || 0}`;
      const next = pinsByHard(n).find((p) => !ovMemo.has(memoKey(n, p, par)));
      if (!next) { warmNextHole(vk); return; }
      const Zp = zonesFor(n, next, par);
      keyZones(Zp, isP() && !!ix);
      memoPut(memoKey(n, next, par), withAim(buildOverlay(img, (__rz = rawZones(Zp, n, next, par)), { ownLie: true /* (update 1529: every lie smoothed on its own) */, ...rawOpt(__rz), W: size.w, H: size.h, par, mode: "score", learn: learnOf(H), learnKey: `${meta.id}|${n}` }), Zp, n, next, par));
      prewarm();
    }, 250);
  };
  const drawAll = () => { drawTrails(); drawBoard(); drawSpot(); drawMisses(); drawCal(); paintBase(base, img, { W: size.w, H: size.h, rot }); if (Z && size.w) paintHeat(cv, Z, ov, { W: size.w, H: size.h, pin: pinNow, rot, heat: st.heatOn !== false, under: calUnder }); placeDot(); };
  img.addEventListener("load", () => { rebuild(); drawAll(); drawLegend(); /* (update 1504: the green's aim key once its picture is in) */ });
  const seg = (box, list, key, onSet) => mount(box, list.map(([v, l, dis]) => { const b = el("button", { type: "button", class: `seg-btn${st[key] === v ? " on" : ""}`, "aria-pressed": String(st[key] === v), disabled: !!dis, title: dis || null }, l); b.addEventListener("click", () => { if (st[key] === v) return; st[key] = v; onSet(); }); return b; }));
  const go = (d) => { const i = holeNums.indexOf(st.hole) + d; if (i >= 0 && i < holeNums.length) { st.hole = holeNums[i]; showHole(); } };
  function drawHoleBar() {
    mount(holeBar, holeNums.map((n) => { const b = el("button", { type: "button", role: "tab", class: `sh-hole${n === st.hole ? " on" : ""}`, "aria-selected": String(n === st.hole) }, String(n)); b.addEventListener("click", () => { if (st.hole !== n) { st.hole = n; showHole(); } }); return b; }));
    { const on = holeBar.querySelector(".on"); if (on) { const hr = holeBar.getBoundingClientRect(), br = on.getBoundingClientRect(); holeBar.scrollLeft += br.left - hr.left - (hr.width - br.width) / 2; } } // (update 1381: sideways only: scrollIntoView scrolled the page up to the hole buttons on every swipe)
  }
  async function showHole() {
    pop.hidden = true; hideDot(); resetZoom(false);
    const n = st.hole, H = data.holes?.[n] || { pins: {} }, hm = meta.holes?.[n] || null;
    if (st.shotHole !== `${meta.id}|${n}`) { st.shotHole = `${meta.id}|${n}`; st.shot = "1"; } // (update 483; 484: a new hole starts on Shot 1)
    par = H.par || meta.par?.[n - 1] || course.par?.[n - 1] || 4;
    const yds = H.yards || meta.yards?.[n - 1] || course.yards?.[n - 1];
    headYds = yds; drawHead(); /* (update 509: with the pin picked) */
    drawHoleBar();
    prev.disabled = holeNums.indexOf(n) <= 0; next.disabled = holeNums.indexOf(n) >= holeNums.length - 1;
    const pins = pinsByHard(n); // (update 463: not the ones the admin deleted)
    if (!pins.includes(st.pin[n])) st.pin[n] = pins[0];
    // the pins: a switch each (the picture stays; only the zones change)
    drawPins(n, pins);
    if (!yrBox.hidden && yrBox.dataset.hole !== String(n)) openYears(n); // (update 1304: an open Years panel follows the hole)
    // the picture: only when the hole changes
    if (hm) {
      size = { w: hm.w, h: hm.h }; tees = holeTees(data, n); crop = cropOf(n); setGeom();
      if (imgFor !== `${meta.id}|${n}`) {
        imgFor = `${meta.id}|${n}`; img.removeAttribute("src"); base.getContext("2d").clearRect(0, 0, base.width, base.height); stage.classList.add("loading");
        const url = await heatImage(meta, n).catch(() => null);
        if (st.hole !== n) return;
        stage.classList.remove("loading");
        if (url) img.src = url;
        sayNoImg(n, url ? null : "failed");
        const nx = holeNums[holeNums.indexOf(n) + 1]; if (nx) heatImage(meta, nx).catch(() => {}); // (the next one, ready)
      }
    } else { size = { w: 0, h: 0 }; crop = null; img.removeAttribute("src"); imgFor = null; setGeom(); base.getContext("2d").clearRect(0, 0, base.width, base.height); }
    if (!hm) sayNoImg(n, "none"); else if (imgFor === `${meta.id}|${n}` && img.getAttribute("src")) sayNoImg(n, null);
    stage.classList.toggle("noimg", !hm);
    paint();
  }
  // (update 463) the pins: a switch each (the picture stays; only the zones change). The admin can rename or delete them
  // (Edit pins); deleted ones can be brought back.
  const isAdmin = ctx.state?.isAdmin && !effectiveTeam(ctx.state).preview;
  // (update 1300) analysts (Callaway Access) edit the pins and the years left out too, as the admin does
  const canEdit = isAdmin || (ctx.state?.profile?.kind === "analyst" && !effectiveTeam(ctx.state).preview);
  let editPins = false, picking = null; // (update 468) picking: the pins ticked to combine
  function drawPins(n, pins) {
    if (picking) { // pick two or more, then Combine
      const tick = pins.map((p) => { const on = picking.has(p); const b = el("button", { type: "button", class: `sh-pin sh-pick${on ? " on" : ""}`, "aria-pressed": String(on) }, [on ? "\u2713 " : "", pinLabel(meta, n, p)]); b.addEventListener("click", () => { on ? picking.delete(p) : picking.add(p); drawPins(n, pins); }); return b; });
      const go = el("button", { type: "button", class: "link small sh-pin-edit", disabled: picking.size < 2 }, `Combine (${picking.size})`);
      go.addEventListener("click", async () => {
        const of = pins.filter((p) => picking.has(p)); if (of.length < 2) return;
        const name = prompt("Name for the combined pin:", of.map((p) => pinLabel(meta, n, p)).join(" + "));
        if (name === null) return;
        let id; try { id = await mergePins(meta, n, of, name); } catch (err) { console.error(err); alert("Couldn\u2019t combine those pins. Try again."); return; }
        picking = null; data = withMerges(meta, raw); ovMemo.clear(); st.pin[n] = id; drawPins(n, pinsByHard(n)); paint();
      });
      const cancel = el("button", { type: "button", class: "link small sh-pin-edit" }, "Cancel"); cancel.addEventListener("click", () => { picking = null; drawPins(n, pins); });
      mount(pinBar, [el("span", { class: "muted small" }, "Pick the pins to combine:"), ...tick, go, cancel]);
      return;
    }
    const items = pins.map((p) => {
      const b = el("button", { type: "button", class: `sh-pin${st.pin[n] === p ? " on" : ""}`, "aria-pressed": String(st.pin[n] === p), title: String(p) }, pinLabel(meta, n, p));
      b.addEventListener("click", () => { if (st.pin[n] === p) return; st.pin[n] = p; [...pinBar.querySelectorAll(".sh-pin")].forEach((x) => { const on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-pressed", String(on)); }); paint(); });
      if (!editPins) return b;
      const ren = el("button", { type: "button", class: "sh-pin-ed", "aria-label": `Rename ${pinLabel(meta, n, p)}`, title: "Rename" }, "\u270E");
      ren.addEventListener("click", () => {
        const inp = el("input", { type: "text", class: "sh-pin-in", value: pinLabel(meta, n, p), maxLength: 60, "aria-label": "Pin name" });
        let done = false;
        const save = async (keep) => { if (done) return; done = true; const v = inp.value.trim(); if (keep && v !== pinLabel(meta, n, p)) { try { await renamePin(meta, n, p, v === p ? "" : v); } catch (err) { console.error(err); alert("Couldn\u2019t rename that pin. Try again."); } } drawPins(n, pinsByHard(n)); };
        inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); save(true); } else if (e.key === "Escape") save(false); });
        inp.addEventListener("blur", () => save(true));
        wrap.replaceWith(inp); inp.focus(); inp.select();
      });
      const merged = !!data.holes?.[n]?.pins?.[p]?.merged;
      const del = el("button", { type: "button", class: "sh-pin-ed del", "aria-label": merged ? `Split ${pinLabel(meta, n, p)}` : `Delete ${pinLabel(meta, n, p)}`, title: merged ? "Split back into its pins" : "Delete" }, "\u2715");
      if (merged) del.addEventListener("click", async () => { // (update 468: a combined pin splits back into its pins)
        if (!confirm(`Split ${pinLabel(meta, n, p)} back into ${data.holes[n].pins[p].merged.map((q) => pinLabel(meta, n, q)).join(", ")}?`)) return;
        try { await splitPins(meta, n, p); } catch (err) { console.error(err); alert("Couldn\u2019t split that pin. Try again."); return; }
        data = withMerges(meta, raw); ovMemo.clear(); st.pin[n] = pinsByHard(n)[0]; drawPins(n, pinsByHard(n)); paint();
      });
      else del.addEventListener("click", async () => {
        if (!confirm(`Delete ${pinLabel(meta, n, p)} on hole ${n}? It stops showing for everyone (in Strategy Maps and Simulate Round). You can bring it back with Edit pins.`)) return;
        try { await setPinOff(meta, n, p, true); } catch (err) { console.error(err); alert("Couldn\u2019t delete that pin. Try again."); return; }
        const left = pinsByHard(n); if (st.pin[n] === p) st.pin[n] = left[0]; drawPins(n, left); paint();
      });
      const wrap = el("span", { class: "sh-pin-wrap" }, [b, ren, del]);
      return wrap;
    });
    const off = canEdit ? Object.keys(data.holes?.[n]?.pins || {}).filter((p) => (meta.pinsOff || []).includes(`${n}|${p}`)) : []; // (deleted ones, not ones in a combined pin)
    // (update 1295) the deleted pins, kept as an archive for the admin: greyed out after the others, tap one to look at it;
    // Edit pins puts a ↺ on each to bring it back. Everyone else never sees them (nor do Course Insights or Simulate Round)
    const restore = off.length ? off.map((p) => { const on = st.pin[n] === p;
      const b = el("button", { type: "button", class: `sh-pin sh-pin-off${on ? " on" : ""}`, "aria-pressed": String(on), title: "Deleted: only admins and analysts see it. Left out of Strategy Maps, Course Insights and Simulate Round; its shots still count in player stats." }, pinLabel(meta, n, p));
      b.addEventListener("click", () => { if (st.pin[n] === p) return; st.pin[n] = p; drawPins(n, pinsByHard(n)); paint(); });
      if (!editPins) return b;
      const back = el("button", { type: "button", class: "sh-pin-ed", "aria-label": `Bring back ${pinLabel(meta, n, p)}`, title: "Bring it back" }, "\u21BA");
      back.addEventListener("click", async () => { try { await setPinOff(meta, n, p, false); } catch (err) { console.error(err); alert("Couldn\u2019t bring that pin back."); return; } drawPins(n, pinsByHard(n)); paint(); });
      return el("span", { class: "sh-pin-wrap" }, [b, back]); }) : [];
    const edit = canEdit ? (() => { const b = el("button", { type: "button", class: "link small sh-pin-edit" }, editPins ? "Done" : "Edit pins"); b.addEventListener("click", () => { editPins = !editPins; drawPins(n, pinsByHard(n)); }); return b; })() : null;
    const combine = canEdit && editPins && pins.length >= 2 ? (() => { const b = el("button", { type: "button", class: "link small sh-pin-edit" }, "Combine pins"); b.addEventListener("click", () => { picking = new Set(); drawPins(n, pins); }); return b; })() : null;
    const yrsBtn = meta.rawChunks ? (() => { const sk = meta.skipYears || {}, k = canEdit ? (sk["*"] || []).length + (sk[String(n)] || []).length : 0; // (update 1299: everyone sees it; the admin leaves years out)
      const b = el("button", { type: "button", class: "link small sh-pin-edit" }, k ? `Years (${k} left out)` : "Years"); b.addEventListener("click", () => (yrBox.hidden ? openYears(n) : (yrBox.hidden = true))); return b; })() : null;
    mount(pinBar, [...(items.length ? items : [el("span", { class: "muted small" }, off.length ? "Every pin on this hole is deleted." : "No zones for this hole yet.")]), ...restore, combine, edit, yrsBtn]);
  }
  // (update 1291) the years this hole's shots come from (with the pins used each year), and which to leave out, on this hole or
  // the whole course (a redesigned green: the old years' shots don't fit the picture). Saving rebuilds the course's maps.
  async function openYears(n) {
    yrBox.hidden = false; yrBox.dataset.hole = String(n); yrBox.dataset.pin = String(st.pin[n]); mount(yrBox, el("p", { class: "muted small" }, "Reading this hole\u2019s shots by year\u2026"));
    let list; try { list = await (await import("../courseRaw.js")).yearsOnHole(meta, n); } catch (err) { console.error(err); mount(yrBox, el("p", { class: "muted small" }, "Couldn\u2019t read the shots.")); return; }
    if (st.hole !== n) return;
    const sk = meta.skipYears || {}, hole = new Set((sk[String(n)] || []).map(String)), all = new Set((sk["*"] || []).map(String));
    const cur = new Set((pinNow?.merged || [st.pin[n]]).map(String));
    // (update 1299) everyone: the years kept, the pin of each round on one line; the admin: every year, and one Leave out
    // column (this hole, or the whole course)
    const rows = list.filter((o) => canEdit || (!hole.has(o.year) && !all.has(o.year))).map((o) => { const pins = [...o.pins].sort((a, b) => b[1] - a[1]), here = pins.some(([p]) => cur.has(p));
      const cb = (set, lbl) => { const c = el("input", { type: "checkbox", checked: set.has(o.year) }); c.addEventListener("change", () => { c.checked ? set.add(o.year) : set.delete(o.year); }); return el("label", { class: "sh-yr-cb" }, [c, lbl]); };
      const rds = o.rounds?.length ? el("span", { class: "sh-yr-rds" }, o.rounds.flatMap((m, i) => [i ? el("span", { class: "sh-yr-sep" }, "\u00b7") : null, el("span", { class: `sh-yr-rd${cur.has(m.pin) ? " here" : ""}`, title: `${m.event ? `${m.event} \u00b7 ` : ""}${m.shots} shots` }, [el("b", {}, `${o.events.size > 1 && m.event ? `${m.event} ` : ""}R${m.round}`), ` ${pinLabel(meta, n, m.pin)}`])]))
        : pins.map(([p]) => pinLabel(meta, n, p)).join(", ");
      return el("tr", { class: here ? "sh-yr-here" : "" }, [el("td", { class: "sh-yr-y" }, o.year), el("td", { class: "num" }, o.shots.toLocaleString()), el("td", { class: "sh-yr-pc" }, rds),
        canEdit ? el("td", { class: "sh-yr-lo" }, [cb(hole, `Hole ${n}`), cb(all, "Whole course")]) : null]); });
    const msg = el("p", { class: "muted small", role: "status" });
    const save = el("button", { type: "button", class: "btn small" }, "Save and rebuild maps"), cancel = el("button", { type: "button", class: "btn ghost small" }, "Close");
    cancel.addEventListener("click", () => { yrBox.hidden = true; });
    save.addEventListener("click", async () => { save.disabled = true; cancel.disabled = true;
      try { const R = await import("../courseRaw.js"); await R.setSkipYears(meta, { ...sk, [String(n)]: [...hole], "*": [...all] });
        await R.buildCourse(meta, (t) => { msg.textContent = t; }); msg.textContent = "Done. Reloading the maps\u2026"; setTimeout(() => location.reload(), 400); }
      catch (err) { console.error(err); msg.textContent = err?.code === "permission-denied" ? "Couldn\u2019t save that: the database doesn\u2019t let this account change course maps yet." : `Couldn\u2019t save that: ${err.message || err}`; save.disabled = false; cancel.disabled = false; } });
    // (update 1304) Close as an ✕ in the top corner; Save (for those who can) under the table, nothing under it otherwise
    const xb = el("button", { type: "button", class: "sh-yrs-x", "aria-label": "Close" }, "\u2715"); xb.addEventListener("click", () => { yrBox.hidden = true; });
    mount(yrBox, [el("div", { class: "sh-yrs-h" }, [el("p", {}, [el("strong", {}, `Hole ${n}: shots by year`), el("span", { class: "muted small" }, " \u00b7 highlighted: years with the pin shown")]), xb]),
      el("div", { class: "table-scroll" }, el("table", { class: "plain sh-yrs-t" }, [el("thead", {}, el("tr", {}, ["Year", "Shots", "Pin each round", ...(canEdit ? ["Leave out"] : [])].map((h, i) => el("th", { class: i === 1 ? "num" : i === 2 ? "sh-yr-pc" : null }, h)))), el("tbody", {}, rows)])),
      canEdit ? el("p", { class: "muted small" }, "Left-out years are taken out of this course\u2019s maps, scoring and insights when they\u2019re rebuilt, and hidden here for everyone else. The shots stay saved, so a year can be brought back.") : null,
      canEdit ? el("div", { class: "cp-btns" }, [save]) : null, canEdit ? msg : null]);
  }
  let paintKey = null, headYds = null;
  function drawHead() { const n = st.hole, pid = st.pin[n], pl = pid != null && data.holes?.[n]?.pins?.[pid] ? pinLabel(meta, n, pid) : null, gone = pid != null && (meta.pinsOff || []).includes(`${n}|${pid}`);
    mount(head, [el("h2", {}, [`Hole ${n}${pl ? ` · ${pl}` : ""} · Par ${par}${headYds ? ` · ${headYds} yds` : ""}`, gone ? el("span", { class: "sh-off-tag" }, "Deleted pin \u00b7 admins and analysts only") : null])]); }
  function paint() {
    // (update 500) the popup closes when the hole, pin or shot picked changes, not when a player's numbers arrive (an open
    // circle is worked out again with them)
    const pk = `${st.hole}|${st.pin[st.hole]}|${st.shot}`, keep = pk === paintKey && spot && !pop.hidden ? { x: spot.x, y: spot.y } : null;
    if (pk !== paintKey) st.udSel = null; // (update 501)
    paintKey = pk;
    pop.hidden = true; hideDot();
    const n = st.hole, H = data.holes?.[n] || { pins: {} }, pin = H.pins?.[st.pin[n]];
    pinNow = pin || null; drawHead();
    // (update 1317) an open Years panel follows the pin picked too (its rounds with that pin highlighted)
    if (!yrBox.hidden && yrBox.dataset.hole === String(n) && yrBox.dataset.pin !== String(st.pin[n])) openYears(n);
    if (keep) setTimeout(() => openSpot(keep.x, keep.y), 0);
    drawHist(); drawTrails(); drawTee(); drawUD(); drawBoard(); drawMisses(); drawStrat(); drawCal(); // (update 588: and the strategy; 592: its spots circled) // (update 479; 491: up & down; 492: tee misses)
    drawShotSeg();
    if (!pin || !size.w) { const c = cv.getContext("2d"); c.clearRect(0, 0, cv.width, cv.height); Z = null; mount(keys, size.w ? null : el("p", { class: "muted small" }, "No image for this hole yet: upload the course’s images zip on Upload Data.")); drawLegend(); return; }
    const usePlayer = isP() && !!ix;
    const Hn = data.holes?.[n] || {};
    Z = zonesFor(n, st.pin[n], par); // (update 458; 480: smoothed when shot by shot, or when there are lots of small zones; 482: or one shot's results)
    const K = keyZones(Z, usePlayer);
    rebuild();
    drawCal(); /* (update 1542) again, now this shot's map (and its green) is in: drawn before it, the misses went on top of the green map */
    paintHeat(cv, Z, ov, { W: size.w, H: size.h, pin, rot, heat: st.heatOn !== false, under: calUnder });
    drawLegend();
    // the key zones in words
    const line = (z) => { const b = el("button", { type: "button", class: `sh-key ${z.key.kind}` }, [el("strong", {}, `${z.key.n}`), ` ${lieList(z)}${z.dp ? ` · ${Math.round(z.dp)} yds out` : ""} · ${z.toGo ? `${z.raw.toFixed(2)} to hole out` : `${fmtPar(z.v)} to par`}`, el("span", { class: "muted" }, ` (${fmtPar(z.diff)} vs zones as far out)`)]); b.addEventListener("click", () => openZone(z)); return b; };
    mount(keys, null); // (update 467: no Aim here / Stay away from lists)
  }
  // (update 482) which shot's results: every shot, or where shot 1 (2, 3) finished. Shot 1 on a par 3, 1-2 on a par 4,
  // 1-3 on a par 5. Only for courses uploaded shot by shot since update 482.
  function drawShotSeg() {
    const H = data.holes?.[st.hole], has = Object.values(H?.pins || {}).some((p) => p.byShot);
    shotRow.hidden = !has;
    if (!has) return;
    const k = kOf(st.hole, par);
    mount(shotSeg, shotsFor(par).map((i) => [String(i), `Shot ${i}`]).map(([v, l]) => {
      const on = Number(v) === k;
      const b = el("button", { type: "button", class: `seg-btn${on ? " on" : ""}`, "aria-pressed": String(on), title: `Where shot ${v} finished: the spots shot ${Number(v) + 1} was hit from` }, l);
      b.addEventListener("click", () => { if (on) return; st.shot = v; if (Number(v) === 1) resetZoom(false); /* (update 1546: Shot 1 back to the whole hole, as Fit) */ paint(); if (Number(v) === 2) zoomGreen(); /* (update 1545: Shot 2 opens on the green) */ });
      return b;
    }));
  }
  function drawLegend() {
    const stops = [0, 0.25, 0.5, 0.75, 1].map((t) => { const v = t < 0.5 ? (t - 0.5) * 2 * (par >= 5 ? 1.3 : 0.8) : (t - 0.5) * 1.6; /* (update 1529: the wider scale) */ return [t, scoreT(v, par)]; });
    const bar = el("i", { class: "sh-grad" }); bar.style.background = `linear-gradient(90deg, ${stops.map(([t]) => `rgb(${rgbAt(t)}) ${t * 100}%`).join(", ")})`;
    // (update 1504; 1505; 1506: Option J) the pin radar's key: the best segment, the colours against it, the pin itself
    const A = ov?.aim, R = A?.radar, sc = (e) => (A.par + e).toFixed(2);
    const ftOf = (b) => `${b ? RADAR_FT[b - 1] : 0}\u2013${RADAR_FT[b]} ft`, ftOf2 = (b) => `${b ? RADAR_FT[b - 1] : 0}\u2013${RADAR_FT[b + 1]} ft`;
    const aimKey = R ? el("span", { class: "sh-lg sh-aim-key" }, [
      el("b", {}, R.box ? `Pin radar: best zone ${ftOf2(R.box.band)} ${R.box.name} (${sc(R.box.e)})` : `Pin radar: best ${ftOf(R.best.band)} ${R.best.name} (${sc(R.best.e)})`), /* (update 1514: the white 2 x 2 zone) */ /* (update 1513: no "at the pin"; the radar in the heat map's colours, so one key below) */]) : null;
    mount(legend, [/* (update 1531: no pin radar line) */ el("span", { class: "sh-lg" }, [par >= 5 ? "Eagle" : "Birdie", bar, "Bogey"]), el("span", { class: "sh-lg sh-ring-note", style: R && st.heatOn !== false ? "" : "visibility:hidden" }, `Green Map: each ring is ${RADAR_FT[0]} ft`) /* (update 1538; 1539: after the colour key; 1540: always there, hidden off the approach, so the colour key sits in the same place on every shot) */]); // (update 1386: no description under it)
  }
  const lieList = (z) => { const m = new Map(); for (const r of z.rows) m.set(r.lie || "Any lie", (m.get(r.lie || "Any lie") || 0) + (r.n || 1)); return [...m].sort((a, b) => b[1] - a[1]).map(([l]) => l).slice(0, 2).join(" / "); };
  // (update 752) a Cal tip's lie: a miss is never on the green ("If you miss the green" isn't its lie), so from the rest of
  // the text ("miss" when it names none). (update 975: here, for the circle tool too)
  // (update 1512: lieOfTip from calFinal.js, the one the rebuild uses)
  // tap: the zone under the finger
  cv.addEventListener("click", (e) => {
    if (!Z || !size.w || zm.moved) { zm.moved = false; return; }
    const r = cv.getBoundingClientRect(), DW = rot ? size.h : size.w, DH = rot ? size.w : size.h;
    const [x, y] = toImg(((e.clientX - r.left) / r.width) * DW, ((e.clientY - r.top) / r.height) * DH, size.w, rot);
    // (update 1516) a tap on a pin radar section: that section's numbers (not a circle and its dots)
    if (meta.rawChunks && st.heatOn !== false) { const sg = radarAt(x, y); if (sg) { st.radTap = { x, y }; openRadar(sg); return; } } // (update 1525: the size picked kept from tap to tap)
    // (update 738) a tap inside one of Cal's circles opens that circle exactly (its centre and size; a miss circle with the
    // green left out), so the numbers are the ones in Cal's text
    if (meta.rawChunks && st.calOn && calRead?.r?.items) {
      const hit = calRead.r.items.flatMap((it) => (it.at || []).map((c) => ({ it, c: it.k === "miss" && missPx() ? [c[0], c[1], missPx(), c[3], 8, ...c.slice(5)] : c }))).filter(({ c }) => Math.hypot(x - c[0], y - c[1]) <= c[2]).sort((p, q) => Math.hypot(x - p.c[0], y - p.c[1]) - Math.hypot(x - q.c[0], y - q.c[1]))[0];
      // (update 754) its size in yds: kept on a recounted circle; else from its radius on the map (one the circle tool has).
      // (A circle that wasn't recounted keeps its outline's points there, which were shown as its size.)
      if (hit) { const miss = hit.it.k === "miss";
        if (typeof hit.c[4] === "number") { st.spotR = hit.c[4]; st.spotOff = new Set(miss || hit.it.k === "tee" ? ["green"] : []); st.spotOnly = null; /* (update 997: every lie, as Cal counts it) */ openSpot(hit.c[0], hit.c[1]); return; }
        rawIndex().then((by) => { const list = by?.get(st.hole)?.shots || [], ppy = ppyOf(st.hole, list) || 3, yd = hit.c[2] / ppy; st.spotR = RAD.reduce((a, b) => (Math.abs(b - yd) < Math.abs(a - yd) ? b : a), RAD[0]); st.spotOff = new Set(miss || hit.it.k === "tee" ? ["green"] : []); st.spotOnly = null; openSpot(hit.c[0], hit.c[1]); });
        return; } }
    if (meta.rawChunks) { openSpot(x, y); return; } // (update 500)
    const z = zoneAt(Z.zones, x, y, ov);
    if (!z) { pop.hidden = true; hideDot(); return; } // (no colour there: nothing to show)
    if (z.none) { // (update 465) a lie with no shots from it for this pin (a bunker no one found): said so
      pop.classList.remove("sh-pop-radar", "sh-pop-spot", "sh-pop-trail");
      tapAt = { x, y };
      const xb = el("button", { type: "button", class: "sh-pop-x", "aria-label": "Close" }, "\u2715"); xb.addEventListener("click", () => { pop.hidden = true; hideDot(); });
      const name = { bunker: "bunker", fairway: "fairway", rough: "rough", green: "green", tee: "tee" }[z.L] || z.L;
      mount(pop, [el("div", { class: "sh-pop-h" }, [el("strong", {}, "This spot"), xb]), el("p", { class: "muted small" }, `No shots from the ${name} near here on this pin.`)]);
      pop.hidden = false; placeDot(); requestAnimationFrame(placeDot); return;
    }
    openZone(z, { x, y });
  });
  // (update 461) the spot tapped: a dot there (it follows zoom and drag), and the popup beside it, never over it
  let tapAt = null;
  const hideDot = () => { tapAt = null; dot.hidden = true; spot = null; drawSpot(); };
  const screenOf = (ix0, iy0) => { const r = cv.getBoundingClientRect(), sr = stage.getBoundingClientRect(), [dx, dy] = toDisp(ix0, iy0, size.w, rot); return [r.left - sr.left + (dx / (rot ? size.h : size.w)) * r.width, r.top - sr.top + (dy / (rot ? size.w : size.h)) * r.height]; };
  function placeDot() {
    if (!tapAt || !size.w) { dot.hidden = true; return; }
    const [px, py] = screenOf(tapAt.x, tapAt.y), sr = stage.getBoundingClientRect();
    const fr = frame.getBoundingClientRect(), inside = px >= fr.left - sr.left && py >= 0 && px <= fr.right - sr.left && py <= sr.height; // (update 1385: the frame's width: the zoomed map spreads into it)
    dot.hidden = !inside || !!spot; dot.style.left = `${px}px`; dot.style.top = `${py}px`; // (update 500: a circle in its place)
    if (!pop.hidden) placePop(px, py);
  }
  function placePop(px, py) {
    // (update 501) clear of the circle tapped: its radius on screen added to the gap
    const sr = stage.getBoundingClientRect(), rs = spot?.R ? (() => { const [a, b] = screenOf(spot.x, spot.y), [c, d] = screenOf(spot.x + spot.R, spot.y); return Math.hypot(c - a, d - b); })() : 0, gap = 16 + rs;
    const pw = pop.classList.contains("sh-pop-radar") ? Math.min(460, window.innerWidth - 16) /* (update 1525: room for the table) */ : pop.classList.contains("sh-pop-spot") || pop.classList.contains("sh-pop-trail") /* (update 1381: a past shot's too: its lines ran out of a pop-up as narrow as the map) */ ? Math.min(360, window.innerWidth - 16) : Math.min(320, sr.width - 16); pop.style.width = `${pw}px`; // (update 504: the circle's popup as wide as the screen allows)
    const ph = pop.offsetHeight || 200;
    let left, top;
    if (sr.width - px - gap >= pw + 8 || px - gap >= pw + 8) { // beside it
      left = sr.width - px - gap >= pw + 8 && (px < sr.width / 2 || px - gap < pw + 8) ? px + gap : px - gap - pw;
      top = Math.max(8, Math.min(Math.max(8, sr.height - ph - 8), py - ph / 2));
    } else { // a narrow screen: above or below it
      left = Math.max(8, Math.min(sr.width - pw - 8, px - pw / 2));
      const below = py + gap, above = py - gap - ph;
      // (update 501) never over the circle: the side with more room, past the map's edge if need be
      top = rs ? (py < sr.height / 2 ? below : above) : py < sr.height / 2 ? (below + ph <= sr.height - 4 || above < 4 ? below : above) : (above >= 4 || below + ph > sr.height ? Math.max(4, above) : below);
    }
    // (update 502) where the user dragged it to, from the circle; and never over the circle
    if (spot?.R && st.popOff) { left = px + st.popOff.dx; top = py + st.popOff.dy; }
    if (rs) for (let it = 0; it < 6; it++) {
      const cx = Math.max(left, Math.min(px, left + pw)), cy = Math.max(top, Math.min(py, top + ph)), d = Math.hypot(px - cx, py - cy), need = rs + 10;
      if (d >= need) break;
      const mx = left + pw / 2 - px, my = top + ph / 2 - py, ml = Math.hypot(mx, my) || 1, k = need - d + 2;
      left += (mx / ml) * k; top += (my / ml) * k;
    }
    // (update 504) a popup wider than the map: kept on the screen
    left = Math.max(8 - sr.left, Math.min(window.innerWidth - sr.left - pw - 8, left));
    pop.style.left = `${left + stage.offsetLeft}px`; pop.style.top = `${top + stage.offsetTop}px`;
  }
  /* (update 500) a tap: a circle there (its size adjustable), every actual shot inside it, and the popup's numbers from
   * just those shots: how many, their average strokes to hole out, by lie, against every shot from about as far out on
   * this pin, and the player's own. The shots are the course's raw shots (kept on the site since update 496), the ones
   * the Shot buttons pick (where shot 1, 2 … finished), on this pin. */
  let spot = null, rawP = null;
  const RAD = [2, 3, 5, 8, 10, 15, 20, 25, 30, 40, 50]; // (update 503: up to 30 yds; 506: 50)
  st.spotR ||= 10; // (update 502: 10 yds to start)
  st.spotOff ||= new Set(); // (update 507: the lies left out of All)
  st.udOff ||= new Set(); // (update 557: the same for an up & down miss square's pop-up)
  const LIE_N = ["tee", "fairway", "rough", "bunker", "green", "water", "other"];
  let rawBy = null; // (update 1523: the raw index once loaded, for the player's own Avoid)
  const rawIndex = () => (rawP ||= Promise.all([import("../courseRaw.js"), import("../courseShots.js")]).then(([R, CS]) => R.loadRaw(meta).then((rows) => {
    const by = new Map(), num0 = (v) => (v == null || v === "" ? null : Number(v)), LI = ["tee", "fairway", "rough", "bunker", "green", "water", "other"];
    const trails = new Map();
    for (const r of rows) {
      const h = num0(r[6]), x = num0(r[13]), y = num0(r[14]); if (!h || x == null || y == null) continue;
      const idv = r[4] != null && r[4] !== "" ? r[4] : r[3], lie = lieName(r[9]) || "other";
      const q = { pid: String(r[8] ?? "1").trim() || "1", st: num0(r[10]), lie, L: Math.max(0, LI.indexOf(lie)) || (LI.includes(lie) ? 0 : 6), v: num0(r[15]), d: num0(r[18]), x, y, px: num0(r[16]), py: num0(r[17]), key: idv != null ? clientKey(String(Number.isFinite(Number(idv)) ? Number(idv) : idv)) : null, s: null };
      const H = by.get(h) || by.set(h, { shots: [], trails: [], par: null }).get(h);
      if (H.par == null && num0(r[7])) H.par = num0(r[7]);
      H.shots.push(q);
      // its trail (a player's hole in a round): the hole's score, from shot_for on the shot that holed out (or strokes less par)
      const tk = `${h}|${q.key}|${r[0]}|${r[5]}`;
      let T = trails.get(tk); if (!T) { T = { h, p: q.pid, key: q.key, qs: [], s: null }; trails.set(tk, T); H.trails.push(T); }
      T.qs.push(q);
      if (num0(r[12]) === 1) { const sf = num0(r[11]), par0 = num0(r[7]); T.s = sf != null ? Math.round(sf) : q.st != null && par0 ? q.st - par0 : null; }
    }
    for (const T of trails.values()) { T.qs.sort((a, b) => (a.st ?? 0) - (b.st ?? 0)); T.qs.forEach((q, i) => { q.s = T.s; q.nx = T.qs[i + 1] || null; }); } // (update 747: nx, the next shot)
    // (update 502) each hole's boards and every trail's approach miss, the same as the build works them out (courseShots.js
    // holeBoards): from the shots as the build keeps them (to a tenth of a pixel and of a yard)
    const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
    for (const [h, H] of by) {
      const pins = new Map(), acc = new Map();
      for (const q of H.shots) if (q.px != null && q.py != null) { const a = acc.get(q.pid) || acc.set(q.pid, [0, 0, 0]).get(q.pid); a[0] += q.px; a[1] += q.py; a[2]++; }
      for (const [pid, a] of acc) pins.set(pid, [a[0] / a[2], a[1] / a[2]]);
      const par0 = num0(H.par) || 4;
      const shots = H.trails.flatMap((T, ti) => T.qs.map((q) => ({ x: r1(q.x), y: r1(q.y), L: q.L, d: r1(q.d), st: q.st, pid: T.p, tr: ti }))); // (update 558: tr, each trail)
      const HB = CS.holeBoards(shots, pins, par0);
      for (const T of H.trails) {
        const arr = T.qs.map((q) => [q.st, r1(q.x), r1(q.y), q.L, r1(q.d), q.v]), m = HB ? CS.approachMiss(arr) : null, side = m ? HB.sideOf(T.p, m.nq) : null;
        if (side) T.miss = { side, x: m.nq[1], y: m.nq[2], lie: m.nq[3], made: m.nq[5] != null && m.nq[5] <= 2 };
      }
    }
    rawBy = by;
    return by;
  })).catch((err) => { console.warn(err); rawP = null; return null; }));
  if (meta.rawChunks) rawIndex(); // (update 1548) the shots start loading as the course opens, alongside the hole's picture (they waited for it)
  const ppyMemo = new Map();
  const ppyOf = (n, list) => { if (ppyMemo.has(n)) return ppyMemo.get(n); const rs = list.filter((q) => q.lie !== "green" && q.d > 15 && q.px != null).slice(0, 4000).map((q) => Math.hypot(q.x - q.px, q.y - q.py) / q.d).sort((a, b) => a - b); const k = rs.length ? rs[Math.floor(rs.length / 2)] : 3; ppyMemo.set(n, k); return k; };
  const ydOf = (q) => (q.d == null ? null : q.lie === "green" ? q.d / 3 : q.d);
  const spotShots = async () => {
    const by = await rawIndex(); if (!by) return null;
    const k = kOf(st.hole, par), P = poolFor(st.hole, new Set(pinNow?.merged || [st.pin[st.hole]]), k, par);
    // (update 1545) a par 5's Shot 2: nothing past 200 yds from the pin, as the heatmap
    if (par >= 5 && isApproachTab(k, par)) P.pool = P.pool.filter((q) => q.px == null || Math.hypot(q.x - q.px, q.y - q.py) / (P.ppy || 3) <= 200);
    return P;
  };
  /* (update 1529) the shots a Shot tab counts (the circle's and, now, the heatmap's), from the raw shots: each scored as if
     there in k shots */
  const poolFor = (n, ids, k, par) => { // (update 1535: the shared one, calFinal.js tabPool, which the rebuild's aim uses too)
    const list = rawBy?.get(n)?.shots || [], ppy = ppyOf(n, list);
    return { pool: tabPool(list, ids, k, par, ppy), ppy };
  };
  function drawSpot() {
    while (spSvg.firstChild) spSvg.removeChild(spSvg.firstChild);
    spSvg.style.display = spot && size.w ? "" : "none";
    if (!spot || !size.w) return;
    const W = size.w, Hh = size.h;
    spSvg.setAttribute("viewBox", rot ? `0 0 ${Hh} ${W}` : `0 0 ${W} ${Hh}`);
    const g = sv("g", rot ? { transform: `translate(0 ${W}) rotate(-90)` } : {}); spSvg.appendChild(g);
    const r0 = Math.max(W, Hh) / 450;
    if (spot.sel) { const A = ov?.aim, R = A?.radar, P = pinNow; if (!R || P?.x == null) return;
      const pt = (deg, rr) => { const a = (deg * Math.PI) / 180, u = (R.f[0] * Math.cos(a) + R.r[0] * Math.sin(a)) * rr * A.ppy, v = (R.f[1] * Math.cos(a) + R.r[1] * Math.sin(a)) * rr * A.ppy; return `${P.x + u},${P.y + v}`; };
      /* (update 1525) the sections picked: one outline round the lot (as the best zone's), no lines or fill inside it */
      { const Bk = spot.sel.block || { d0: spot.sel[0].dir, b0: spot.sel[0].band, s0: 1 }, r1 = R.radii[Bk.b0], r2 = R.radii[Math.min(R.radii.length - 1, Bk.b0 + Bk.s0)], span = Math.min(Bk.s0, RADAR_N) * RADAR_DEG, a0 = (Bk.d0 - 0.5) * RADAR_DEG, nT = 8 * Bk.s0, pts = [];
        for (let t = 0; t <= nT; t++) pts.push(pt(a0 + (span * t) / nT, r2)); if (r1 > 0) for (let t = nT; t >= 0; t--) pts.push(pt(a0 + (span * t) / nT, r1)); else pts.push(pt(0, 0));
        /* (update 1559) the outline cut at the edge of the green, as the Green Map is (its own smooth green shape as a mask) */
        const K = A._clip, mid = K && ov?.s ? (() => { if (!K.w) { const c = document.createElement("canvas"); c.width = K.c.width; c.height = K.c.height; const cg = c.getContext("2d"); cg.drawImage(K.c, 0, 0); cg.globalCompositeOperation = "source-in"; cg.fillStyle = "#fff"; cg.fillRect(0, 0, c.width, c.height); K.w = c.toDataURL(); }
          const m = sv("mask", { id: "sh-sel-green", maskUnits: "userSpaceOnUse", x: 0, y: 0, width: W, height: Hh }); m.appendChild(sv("image", { href: K.w, x: K.x0 / ov.s, y: K.y0 / ov.s, width: K.bw / ov.s, height: K.bh / ov.s, preserveAspectRatio: "none" })); const d = sv("defs"); d.appendChild(m); g.appendChild(d); return "url(#sh-sel-green)"; })() : null;
        g.appendChild(sv("polygon", { points: pts.join(" "), fill: "none", stroke: "#fff", "stroke-width": 1.25, "vector-effect": "non-scaling-stroke", "stroke-linejoin": "round", ...(mid ? { mask: mid } : {}) })); } // (update 1528: one plain thin white line, no dark edge under it)
      if (false) for (const sg of spot.sel) { const r1 = R.radii[sg.band], r2 = R.radii[sg.band + 1], a0 = (sg.dir - 0.5) * RADAR_DEG, pts = [];
        for (let t = 0; t <= 8; t++) pts.push(pt(a0 + (RADAR_DEG * t) / 8, r2)); for (let t = 8; t >= 0; t--) pts.push(pt(a0 + (RADAR_DEG * t) / 8, r1));
        g.appendChild(sv("polygon", { points: pts.join(" "), fill: "rgba(255,255,255,0.28)", stroke: "#fff", "stroke-width": 1.25 /* (update 1523: thinner) */, "vector-effect": "non-scaling-stroke" })); }
      return; } // (update 1516: a radar section picked: it outlined, no dots)
    /* (update 1554) each shot's trail for the rest of the hole: thin, see-through lines from it shot by shot to the hole, in its
       score's colour, under the dots */
    if (par >= 4 && kOf(st.hole, par) === 1) /* (update 1555: Shot 1 on a par 4 or 5 only) */ for (const p0 of spot.inside || []) { if (st.spotOff?.has(p0.lie)) continue; const pts = []; let q = p0.o || p0; const end = q;
      pts.push(`${q.x},${q.y}`); /* (update 1560) the next shot only (Shot 2: where it finished), not the rest of the hole */
      if (q.nx) pts.push(`${q.nx.x},${q.nx.y}`); else if (q.px != null && end.s != null) pts.push(`${q.px},${q.py}`); /* (holed from here: to the pin) */
      if (pts.length > 1) g.appendChild(sv("polyline", { points: pts.join(" "), fill: "none", stroke: p0.s == null ? "#d1d1d6" : scColor(Math.max(-2, Math.min(2, p0.s))), "stroke-width": 1, "stroke-opacity": 0.75 /* (update 1561: every trail 75%, pars too) */, "stroke-linejoin": "round", "vector-effect": "non-scaling-stroke" })); }
    for (const q of spot.inside || []) if (!st.spotOff?.has(q.lie)) g.appendChild(sv("circle", { cx: q.x, cy: q.y, r: r0, fill: q.s == null ? "#8e8e93" : scColor(Math.max(-2, Math.min(2, q.s))), /* (update 501: the hole's score) */ stroke: "#111", "stroke-width": 1, "vector-effect": "non-scaling-stroke", opacity: 0.9 }));
    if (spot.R) {
      g.appendChild(sv("circle", { cx: spot.x, cy: spot.y, r: spot.R, fill: "rgba(255,255,255,0.06)", stroke: "rgba(0,0,0,0.6)", "stroke-width": 4, "vector-effect": "non-scaling-stroke" }));
      g.appendChild(sv("circle", { cx: spot.x, cy: spot.y, r: spot.R, fill: "none", stroke: "#fff", "stroke-width": 2, "vector-effect": "non-scaling-stroke" }));
    }
  }
  async function openSpot(x, y) {
    tapAt = { x, y }; spot = { x, y, R: 0, inside: [] };
    const xb = el("button", { type: "button", class: "sh-pop-x", "aria-label": "Close" }, "\u2715"); xb.addEventListener("click", () => { pop.hidden = true; hideDot(); });
    mount(pop, [el("div", { class: "sh-pop-h" }, [el("strong", {}, "This spot"), xb]), el("p", { class: "muted small" }, "Loading the shots\u2026")]);
    pop.hidden = false; placeDot(); drawSpot();
    const got = await spotShots();
    if (!spot || spot.x !== x || spot.y !== y) return;
    if (!got) { spot = null; drawSpot(); const z = zoneAt(Z.zones, x, y, ov); if (z && !z.none) openZone(z, { x, y }); else { pop.hidden = true; hideDot(); } return; }
    showSpot(got);
  }
  // (update 506) how far the circle's centre is from the pin: feet on the green, yards off it
  const toPin = (ppy) => {
    const P = pinNow; if (!spot || P?.x == null || !ppy) return null;
    let lie = null;
    if (ov?.map) { const i = Math.round(spot.x * ov.s), j = Math.round(spot.y * ov.s); if (i >= 0 && j >= 0 && i < ov.gw && j < ov.gh) { const c = ov.map.cls[j * ov.gw + i]; lie = c >= 0 ? ov.map.lies[c] : null; } }
    const yd = Math.hypot(spot.x - P.x, spot.y - P.y) / ppy;
    // (update 1288) and from the tee above it (the tee box played most)
    const T = tees[0], fromTee = T ? Math.hypot(spot.x - T[0], spot.y - T[1]) / ppy : null;
    return el("span", { class: "sh-topin" }, [fromTee != null ? el("span", { class: "sh-fromtee" }, `${Math.round(fromTee)} yds from tee`) : null,
      el("span", {}, lie === "green" ? `${Math.round(yd * 3)} ft to pin` : `${Math.round(yd)} yds to pin`)]);
  };
  // (update 1016) the green to work with from here: pin to the green's edge short, long, left and right, along the line from
  // this spot to the pin (left and right as you face the pin). Off the green only; from the map's lies, so roughly.
  // (update 1290) a Shot tab's map (a par 5's Shot 1: where drives finish) has no green among its lies, so the green is read
  // from a map of the whole hole, worked out once for the hole and pin
  const fullMemo = new Map();
  const greenMap = () => {
    const n = st.hole, pid = st.pin[n], key = `${n}|${pid}|${size.w}`; if (fullMemo.has(key)) return fullMemo.get(key);
    let o = null; try { const H = data.holes?.[n], pin = H?.pins?.[pid]; if (pin && img.naturalWidth) {
      const Zf = zonesOf(pin, par, ix, { toGo: !!data.toGo, yards: H.yards || meta.yards?.[n - 1] || course.yards?.[n - 1] || null, dense: !!data.shots || (pin.rows?.length || 0) > 600, played: null });
      o = buildOverlay(img, Zf, { W: size.w, H: size.h, par, mode: "score", learn: learnOf(H), learnKey: null }); freeCanvases([o?.canvas]); } } catch (err) { console.warn(err); }
    if (fullMemo.size > 6) fullMemo.clear(); fullMemo.set(key, o); return o; };
  const roomOf = (ppy) => {
    const P = pinNow; if (!spot || P?.x == null || !ppy) return null;
    // (update 1294) the map on show first, then the whole hole's (a par 5's Shot tab map can read the green wrong or not at all)
    const onG = (M) => { const i = Math.round(spot.x * M.s), j = Math.round(spot.y * M.s), c = i >= 0 && j >= 0 && i < M.gw && j < M.gh ? M.map.cls[j * M.gw + i] : -1; return c >= 0 && M.map.lies[c] === "green"; };
    let g = null; for (const M of [ov, greenMap()]) { if (!M?.map?.lies?.includes("green")) continue; if (onG(M)) return null; g = greenRoom(M.map, M.gw, M.gh, M.s, spot, P, ppy); if (g && g.short + g.long > 0) break; g = null; }
    if (!g) return null;
    const y = (v) => `${Math.round(v * 3)}`; /* (update 1017: feet) */
    // (update 1290) the heading on its own line, centred; the numbers under it
    return el("div", { class: "small sh-room", title: "From the pin to the edge of the green, in feet, on the line from this spot to the pin (left and right as you face the pin). Read from the map's colours, so roughly: within a few feet." },
      [el("b", { class: "sh-room-h" }, "Green to work with (ft)"), el("span", { class: "sh-room-v" }, `${y(g.short)} short · ${y(g.long)} long · ${y(g.left)} left · ${y(g.right)} right`)]);
  };
  /* (update 1516) the pin radar: the section a spot is in (dir 0 = long, clockwise as the player looks at the pin; band: its ring) */
  const radarOf = (x, y) => { const A = ov?.aim, R = A?.radar, P = pinNow; if (!R || P?.x == null || !A.ppy) return null;
    const dx = (x - P.x) / A.ppy, dy = (y - P.y) / A.ppy, fw = dx * R.f[0] + dy * R.f[1], rt = dx * R.r[0] + dy * R.r[1], rr = Math.hypot(fw, rt);
    const band = R.radii.findIndex((v, i) => i && rr <= v) - 1; if (band < 0) return null;
    return { dir: ((Math.round(Math.atan2(rt, fw) / ((RADAR_DEG * Math.PI) / 180)) % RADAR_N) + RADAR_N) % RADAR_N, band }; };
  const radarAt = (x, y) => { const A = ov?.aim, i = Math.round(x * (ov?.s || 0)), j = Math.round(y * (ov?.s || 0)); if (!A?.mask || i < 0 || j < 0 || i >= ov.gw || j >= ov.gh || !A.mask[j * ov.gw + i]) return null; /* (update 1518: on the green only, as the sections are drawn) */ const o = radarOf(x, y); return o ? ov.aim.radar.segs.find((sg) => sg.dir === o.dir && sg.band === o.band) || null : null; };
  /* the sections picked: the one tapped, then (+) every section within 1, 2 or 3 steps of it (round the radar and across rings) */
  /* (update 1523) a square of sections: 1, then 2 x 2 (4), 3 x 3 (9), 4 x 4 (16), round the spot tapped (an even square to the side
     of the section nearer the tap; kept inside the rings) */
  const radarSel = (sg0, n) => { const A = ov.aim, R = A.radar, P = pinNow, s0 = n + 1, nb = R.radii.length - 1, T = st.radTap || null;
    let dF = sg0.dir, bF = sg0.band + 0.5;
    if (T && P?.x != null) { const dx = (T.x - P.x) / A.ppy, dy = (T.y - P.y) / A.ppy, fw = dx * R.f[0] + dy * R.f[1], rt = dx * R.r[0] + dy * R.r[1];
      let a = Math.atan2(rt, fw) / ((RADAR_DEG * Math.PI) / 180); while (a - sg0.dir > RADAR_N / 2) a -= RADAR_N; while (sg0.dir - a > RADAR_N / 2) a += RADAR_N; dF = a; bF = Math.hypot(fw, rt) / R.radii[1]; }
    const d0 = Math.round(dF - (s0 - 1) / 2), b0 = Math.max(0, Math.min(nb - s0, Math.round(bF - s0 / 2)));
    const dirs = new Set(Array.from({ length: Math.min(s0, RADAR_N) }, (_, i) => (((d0 + i) % RADAR_N) + RADAR_N) % RADAR_N));
    const out = R.segs.filter((sg) => dirs.has(sg.dir) && sg.band >= b0 && sg.band < b0 + s0); out.block = { d0, b0, s0 }; return out; };
  async function openRadar(sg0) {
    const A = ov.aim, R = A.radar, ftOf = (b) => `${b ? RADAR_FT[b - 1] : 0}\u2013${RADAR_FT[b]} ft`;
    const c = R.radii[sg0.band + 1] * 0.5 + R.radii[sg0.band] * 0.5, a = (sg0.dir * RADAR_DEG * Math.PI) / 180, P = pinNow;
    const cx = P.x + (R.f[0] * Math.cos(a) + R.r[0] * Math.sin(a)) * c * A.ppy, cy = P.y + (R.f[1] * Math.cos(a) + R.r[1] * Math.sin(a)) * c * A.ppy;
    pop.classList.add("sh-pop-spot", "sh-pop-radar"); pop.classList.remove("sh-pop-trail");
    const sel = radarSel(sg0, st.radN || 0); tapAt = { x: cx, y: cy }; spot = { x: cx, y: cy, R: Math.max(...sel.map((q) => R.radii[q.band + 1])) * A.ppy * 0.6, inside: [], sel };
    const xb = el("button", { type: "button", class: "sh-pop-x", "aria-label": "Close" }, "\u2715"); xb.addEventListener("click", () => { pop.hidden = true; hideDot(); });
    const steps = 3, lv = st.radN || 0, less = el("button", { type: "button", class: "sh-zb sh-rad-b", "aria-label": "Fewer sections", disabled: lv <= 0 }, "\u2212"), more = el("button", { type: "button", class: "sh-zb sh-rad-b", "aria-label": "More sections", disabled: lv >= steps }, "+");
    less.addEventListener("click", (e) => { e.stopPropagation(); st.radN = Math.max(0, lv - 1); openRadar(sg0); });
    more.addEventListener("click", (e) => { e.stopPropagation(); st.radN = Math.min(steps, lv + 1); openRadar(sg0); });
    const head = el("div", { class: "sh-pop-h sh-rad-h" }, [el("div", { class: "sh-rad" }, [el("span", { class: "muted small" }, "Sections"), less, el("strong", {}, String(sel.length)), more]), xb]);
    const bands = sel.map((q) => q.band), b0 = Math.min(...bands), b1 = Math.max(...bands);
    const title = el("p", { class: "sh-radar-t" }, [el("b", {}, `${b0 ? RADAR_FT[b0 - 1] : 0}\u2013${RADAR_FT[b1]} ft ${sg0.name}`), sel.length > 1 ? ` (around ${ftOf(sg0.band)} ${sg0.name})` : ""]);
    const sc = (e) => (A.par + e).toFixed(2), eSel = sel.reduce((t, q) => t + q.e, 0) / sel.length, ref = R.box || R.best;
    const nSel = sel.reduce((t, q) => t + (q.n || 0), 0), eW = nSel ? sel.reduce((t, q) => t + q.e * (q.n || 0), 0) / nSel : eSel; /* (update 1519: the putts' own scores, weighted by how many) */
    const pSel = sel.reduce((t, q) => t + (q.e + 2) * ((q.n || 0) + 1), 0) / sel.reduce((t, q) => t + (q.n || 0) + 1, 0); /* (update 1520: as birdie putts: strokes to hole out) */
    /* (update 1525) one number: the putts that finished in the sections (the table's), once loaded; the shading's own number
       (the map's putts there, blended with the green's putting and its neighbours) only said when it differs */
    const shadeLine = (act) => (act == null || Math.abs(act - pSel) >= 0.05 ? el("p", { class: "muted small" }, `Shaded as ${pSel.toFixed(2)}${act == null ? "" : " (few putts here, so blended with the green's putting round it)"}; best zone ${(ref.e + 2).toFixed(2)}.`) : el("p", { class: "muted small" }, `Best zone ${(ref.e + 2).toFixed(2)}.`));
    const aimLine = shadeLine(null);
    mount(pop, [head, title, aimLine, el("p", { class: "muted small" }, "Loading the shots\u2026")]); pop.hidden = false; placeDot(); drawSpot(); requestAnimationFrame(placeDot);
    await rawIndex().catch(() => null); if (!spot || spot.sel !== sel) return;
    // the shots that finished in the sections (as the circle counts them: each as if there in regulation)
    const keys = new Set(sel.map((q) => `${q.dir}|${q.band}`)), inSel = rawPutts(st.hole, st.pin[st.hole]).filter((q) => { const o = radarOf(q.x, q.y); return o && keys.has(`${o.dir}|${o.band}`); }); /* (update 1526: every putt at this pin, as the radar counts them) */
    const act = inSel.length ? inSel.reduce((t, q) => t + q.v, 0) / inSel.length : null;
    const putLine = act == null ? null : el("p", { class: "small" }, [`Putts from here: `, el("b", {}, act.toFixed(2)), ` to hole out (${inSel.length} ${inSel.length === 1 ? "putt" : "putts"})`]);
    /* (update 1526) the putts' own numbers: how many, their average, how often one, two, three or more, and the score that is
       on in regulation (par less 2, plus the putts) */
    const stats = (qs, label) => { const n = qs.length; if (!n) return null; const pct = (f) => `${Math.round((100 * qs.filter(f).length) / n)}%`, avgV = qs.reduce((t, q) => t + q.v, 0) / n;
      return el("tr", {}, [el("td", {}, label), el("td", { class: "num" }, String(n)), el("td", { class: "num" }, avgV.toFixed(2)), el("td", { class: "num" }, pct((q) => q.v <= 1)), el("td", { class: "num" }, pct((q) => q.v === 2)), el("td", { class: "num" }, pct((q) => q.v >= 3)), el("td", { class: "num" }, sc(avgV - 2))]); };
    const mine = who ? inSel.filter((q) => q.key === who.key) : [];
    const rows = [stats(inSel, "All"), mine.length ? stats(mine, String(who.label || "").split(" ").filter(Boolean).at(-1) || "Player") : null].filter(Boolean);
    mount(pop, [head, title, putLine, shadeLine(act), rows.length ? el("table", { class: "plain sh-pop-t sh-radar-tbl" }, [el("thead", {}, el("tr", {}, ["", "Putts", "Avg putts", "1-putt", "2-putt", "3-putt+", "Score on in reg."].map((h, i) => el("th", { class: i ? "num" : null }, h)))), el("tbody", {}, rows)])
      : el("p", { class: "muted small" }, sel.length > 1 ? "No putts from these sections on this pin." : "No putts from this section on this pin. Tap + to take in the sections round it.")]);
    requestAnimationFrame(placeDot);
  }
  function showSpot({ pool, ppy }) {
    spot.pool = pool; spot.ppy = ppy; // (update 502: for dragging the circle)
    pop.classList.remove("sh-pop-radar", "sh-pop-trail"); pop.classList.add("sh-pop-spot"); // (update 504: the circle's compact popup)
    const R = st.spotR * ppy, inside = pool.filter((q) => q.lie !== "green" /* (update 1518: no shots on the green: the pin radar has those) */ && Math.hypot(q.x - spot.x, q.y - spot.y) <= R);
    spot.R = R; spot.inside = inside;
    const avg = (l) => (l.length ? l.reduce((t, q) => t + q.v, 0) / l.length : null);
    const a = avg(inside), fmt = (v, n) => (n === 1 || Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : v.toFixed(2));
    spot.par0 = a != null ? Math.round(a) : null; // (the dots: their own strokes to hole out against the circle's usual)
    // (update 975) a Cal miss circle that names a lie ("miss left in the rough"): only that lie picked, as its numbers are
    // (tap a row for the others); one that names none ("miss long") keeps the green left out
    if (st.spotOnly) { if (st.spotOnly !== "miss" && inside.some((q) => q.lie === st.spotOnly)) st.spotOff = new Set([...new Set(inside.map((q) => q.lie))].filter((l) => l !== st.spotOnly)); st.spotOnly = null; }
    drawSpot();
    const xb = el("button", { type: "button", class: "sh-pop-x", "aria-label": "Close" }, "\u2715"); xb.addEventListener("click", () => { pop.hidden = true; hideDot(); });
    const i = RAD.indexOf(st.spotR), less = el("button", { type: "button", class: "sh-zb sh-rad-b", "aria-label": "Smaller circle", disabled: i <= 0 }, "\u2212"), more = el("button", { type: "button", class: "sh-zb sh-rad-b", "aria-label": "Bigger circle", disabled: i >= RAD.length - 1 }, "+");
    less.addEventListener("click", (e) => { e.stopPropagation(); st.spotR = RAD[Math.max(0, i - 1)]; showSpot({ pool, ppy }); });
    more.addEventListener("click", (e) => { e.stopPropagation(); st.spotR = RAD[Math.min(RAD.length - 1, i + 1)]; showSpot({ pool, ppy }); });
    const radRow = el("div", { class: "sh-rad" }, [el("span", { class: "muted small" }, "Circle"), less, el("strong", {}, `${st.spotR} yds`), more]);
    const k = kOf(st.hole, par), what = k ? `${["", "tee shots", "second shots", "third shots"][k] || `shot ${k}s`} that finished` : "shots played from";
    if (!inside.length) {
      mount(pop, [el("div", { class: "sh-pop-h sh-rad-h" }, [radRow, toPin(ppy), xb]), roomOf(ppy), el("p", { class: "muted small" }, `No ${what} within ${st.spotR} yds of here on this pin. Make the circle bigger.`)]);
      requestAnimationFrame(placeDot); return;
    }
    // against every shot from about as far out on this pin (within a tenth of the distance, 3 yds at least)
    const ds = inside.map(ydOf).filter((v) => v != null), d0 = ds.length ? ds.reduce((t, v) => t + v, 0) / ds.length : null;
    const same = d0 != null ? pool.filter((q) => { const yd = ydOf(q); return yd != null && Math.abs(yd - d0) <= Math.max(3, 0.1 * d0); }) : [];
    const diff = same.length >= 5 ? a - avg(same) : null;
    const lies = new Map(); for (const q of inside) (lies.get(q.lie) || lies.set(q.lie, []).get(q.lie)).push(q);
    const nm = (l) => ({ green: "Green", fairway: "Fairway", rough: "Rough", bunker: "Bunker", tee: "Tee", water: "Water" }[l] || String(l).replace(/^./, (c) => c.toUpperCase()));
    const mine = who ? inside.filter((q) => q.key === who.key && !st.spotOff.has(q.lie)) : []; // (update 946: the lies left out of All are left out of the player's line too)
    const ud = (qs) => `${Math.round((100 * qs.filter((q) => q.v <= 2).length) / qs.length)}%`; // (update 502: holed in two from there)
    // (update 501) a small popup: the circle's size, the player's own shots, and the shots by lie
    const basedOn = null; // (update 1294: no "Every shot played from here" line)
    // (update 747) a par 5: from this spot, going for the green against laying up (the shot played from here: went for it
    // when it finished within 30 yds; laid up when clearly shorter, in a normal lay-up spot), each as the hole would play
    // if you're here in k shots, and which saves strokes
    const goBox = (() => {
      if (par < 5 || !k) return null; const ds0 = inside.map(ydOf).filter((v) => v != null), dMid = ds0.length ? ds0.reduce((t, v) => t + v, 0) / ds0.length : null;
      if (dMid == null || dMid < 150 || dMid > 300) return null; // (update 965: from 150 yds in; at 95 yds every shot "went for it")
      const arr = (q) => [q.st, q.x, q.y, q.L, q.d];
      const go = [], lay = [];
      for (const p0 of inside) { const q = p0.o || p0; if (q.s == null || !q.nx) continue; const g = goOf(arr(q), arr(q.nx), par, ppy); if (!g) continue; (g === "go" ? go : lay).push(par + q.s - q.st + k + 1); }
      // (update 1290) too few of one: what the other did, and that nearly everyone plays it that way
      const mean = (a) => a.reduce((t, v) => t + v, 0) / a.length;
      // (update 1297) too few of either to compare: just each one's count and average for the hole, a line each
      if (go.length < 5 || lay.length < 5) return el("div", { class: "sh-go" }, [
        el("p", { class: "small" }, `Went for it (${go.length}): ${go.length ? `${mean(go).toFixed(2)} for the hole` : "\u2014"}`),
        el("p", { class: "small" }, `Laid up (${lay.length}): ${lay.length ? `${mean(lay).toFixed(2)} for the hole` : "\u2014"}`)]);
      const ga = go.reduce((t, v) => t + v, 0) / go.length, la = lay.reduce((t, v) => t + v, 0) / lay.length, best = ga <= la ? "go" : "lay";
      return el("div", { class: "sh-go" }, [
        el("p", { class: "sh-go-h" }, [el("strong", {}, best === "go" ? "Go for it" : "Lay up"), ` from here: saves ${Math.abs(ga - la).toFixed(2)} a hole`]),
        el("p", { class: `small${best === "go" ? " sh-go-on" : ""}` }, `Went for it (${go.length}): ${ga.toFixed(2)} for the hole`), // (update 1297: a line each)
        el("p", { class: `small${best === "lay" ? " sh-go-on" : ""}` }, `Laid up (${lay.length}): ${la.toFixed(2)} for the hole`),
        /* (update 1294: no explanation line) */]);
    })();
    /* (update 1553) admins, Shot 1: Cal's tee Avoid's rules for this circle, each lie: why it is or isn't Cal's Avoid, as a rebuild
       would place it now */
    const avoidBox = (() => { try {
      if (!isAdmin || par < 4 || kOf(st.hole, par) !== 1 || !rawBy) return null;
      const zs = rawZones(Z, st.hole, st.pin[st.hole], par, 1); if (!zs?.raw || !zs.teeAt) return null;
      const o = { ppy: zs.ppy, teeAt: zs.teeAt, reach: zs.hiY, par, prior: zs.prior }, ta = teeAim(zs.zones, o), tv = teeAvoid(zs.zones, { ...o, aim: ta }), onCal = !!tv && Math.hypot(spot.x - tv.x, spot.y - tv.y) <= 0.5 * tv.R /* (update 1556: a tap on Cal's Avoid circle checks that circle, not the tap a few yds off it) */, rs = avoidWhyNot(zs.zones, { ...o, aim: ta }, onCal ? tv.x : spot.x, onCal ? tv.y : spot.y);
      if (!rs.length) return null; const f2 = (v) => (par + v).toFixed(2);
      return el("div", { class: "small sh-avchk" }, [el("p", {}, [el("strong", {}, "Cal\u2019s Avoid check: "), tv ? `Cal picks ${tv.name} at ${tv.yds} yds (${f2(tv.val)})${onCal ? ": this circle (checked at its centre)" : ""}` : "Cal has no Avoid on this hole"]),
        ...rs.map((r) => el("p", {}, [el("strong", {}, `${r.lie[0].toUpperCase()}${r.lie.slice(1)}${r.val != null ? ` ${f2(r.val)}` : ""}: `), r.fails.length ? `not here: ${r.fails.join("; ")}.${r.near ? ` A spot ${Math.round(Math.hypot(r.near.x - spot.x, r.near.y - spot.y) / zs.ppy)} yds away passes (${f2(r.near.val)}).` : ""}` : "passes every rule."]))]);
    } catch (e) { console.warn(e); return null; } })();
    mount(pop, [el("div", { class: "sh-pop-h sh-rad-h" }, [radRow, toPin(ppy), xb]), roomOf(ppy), basedOn, goBox, avoidBox,
      mine.length ? el("p", { class: "small" }, [`${who.label.split(" ").filter((w) => w && !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w)).at(-1)}: `, el("strong", {}, fmt(avg(mine), mine.length)), ` to hole out (${mine.length} ${mine.length === 1 ? "shot" : "shots"})`]) : null,
      // (update 504) by lie: shots, the average hole score, how the hole was scored (eagle+ to double+; a column that's 0%
      // in every row left out) and up & down
      (() => {
        // (update 506) the lowest average score first
        const avgN = (qs) => { const k = qs.filter((q) => q.s != null); return k.length ? k.reduce((t, q) => t + q.s, 0) / k.length : Infinity; };
        const rowsL = [...lies].sort((x0, y0) => avgN(x0[1]) - avgN(y0[1]) || y0[1].length - x0[1].length);
        const cols = [["Eagle", (q) => q.s <= -2], ["Birdie", (q) => q.s === -1], ["Par", (q) => q.s === 0], ["Bogey", (q) => q.s === 1], ["Dbl+", (q) => q.s >= 2]];
        const pctOf = (qs, f) => { const k = qs.filter((q) => q.s != null); return k.length ? Math.round((100 * k.filter(f).length) / k.length) : null; };
        const keep = cols.filter(([, f]) => [...rowsL.map(([, qs]) => qs), inside].some((qs) => (pctOf(qs, f) || 0) > 0));
        const avgS = (qs) => { const k = qs.filter((q) => q.s != null); return k.length ? (par + k.reduce((t, q) => t + q.s, 0) / k.length).toFixed(2) : "\u2014"; };
        const SCV = { Eagle: -2, Birdie: -1, Par: 0, Bogey: 1, "Dbl+": 2 };
        /* (update 1555) proximity: where the shot played from here finished, from the pin (holed: 0); feet, yds from 100 ft */
        const proxS = (qs) => { let t = 0, n = 0; for (const p0 of qs) { const o = p0.o || p0, nx = o.nx; if (nx) { const px = nx.px ?? o.px, py = nx.py ?? o.py; if (px == null) continue; t += (3 * Math.hypot(nx.x - px, nx.y - py)) / (ppy || 3); n++; } else if (o.s != null) n++; }
          if (!n) return "\u2014"; const ft = t / n; return ft >= 100 ? `${Math.round(ft / 3)} yds` : `${Math.round(ft)} ft`; };
        const row = (label, qs, cls = null) => el("tr", { class: [cls, qs.length < 5 ? "sh-few" : null].filter(Boolean).join(" ") || null, title: qs.length < 5 ? "Fewer than 5 shots" : null }, [ /* (update 506: under 5 shots in italics) */el("td", {}, label), el("td", { class: "num" }, String(qs.length)), el("td", { class: "num" }, avgS(qs)), el("td", { class: "num" }, proxS(qs)), ...keep.map(([h, f]) => el("td", { class: "num", style: `color:${scText(SCV[h])}` }, `${pctOf(qs, f) ?? "\u2014"}%`)), el("td", { class: "num" }, ud(qs))]);
        const SCK = { Eagle: -2, Birdie: -1, Par: 0, Bogey: 1, "Dbl+": 2 }; // (update 505: each score column in its dots' colour)
        return el("table", { class: "plain sh-pop-t sh-spot-t" }, [el("thead", {}, el("tr", {}, ["Lie", "Shots", "Avg", "Prox", ...keep.map(([h]) => h), "U&D"].map((h, j2) => el("th", { class: j2 ? "num" : null, ...(h in SCK ? { style: `color:${scText(SCK[h])}` } : {}) }, h)))),
          // (update 507) a tap on a lie's row greys it out and leaves it out of All (again: back in)
          el("tbody", {}, [...rowsL.map(([l, qs]) => { const off = st.spotOff.has(l), tr = row(el("span", { class: `sh-lie sh-lie-${["green", "fairway", "rough", "bunker"].includes(l) ? l : "other"}` }, nm(l)), qs, off ? "sh-off" : null);
            tr.classList.add("sh-tap-row"); tr.title = off ? "Left out of All: tap to put it back" : "Tap to leave it out of All";
            tr.addEventListener("click", (e) => { e.stopPropagation(); if (st.spotOff.has(l)) st.spotOff.delete(l); else st.spotOff.add(l); showSpot({ pool, ppy }); });
            return tr; }),
            lies.size > 1 ? row(st.spotOff.size ? "All (rest)" : "All", inside.filter((q) => !st.spotOff.has(q.lie)), "sh-pop-tot") : null])]);
      })(),
    ]);
    requestAnimationFrame(placeDot);
  }
  // (update 499) a zone's actual strokes to hole out: its shots' own average (the map's colour is blended with the shots
  // around it where few were hit, so a lone shot doesn't paint a spot on its own)
  const actualOf = (z) => { let t = 0, w = 0; for (const r of z.rows) { const n = r.n || 1; t += (r.raw ?? r.v) * n; w += n; } return w ? t / w : z.raw; };
  const fmtToGo = (v, n) => (n === 1 || Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : v.toFixed(2));
  function openZone(z, at = null) {
    pop.classList.remove("sh-pop-radar", "sh-pop-spot", "sh-pop-trail");
    tapAt = at || { x: z.x, y: z.y };
    const usePlayer = isP() && !!ix;
    const cat = zoneCat(z), catN = Z.zones.filter((o) => zoneCat(o) === cat).reduce((t, o) => t + (o.n || 0), 0);
    const catShare = catN ? Math.round((100 * (z.n || 0)) / catN) : null;
    const x = el("button", { type: "button", class: "sh-pop-x", "aria-label": "Close" }, "✕"); x.addEventListener("click", () => { pop.hidden = true; hideDot(); });
    const ttl = z.key ? (z.key.kind === "target" ? `Aim here (${z.key.n})` : `Stay away (${z.key.n})`) : "This spot";
    const rows = [...z.rows].sort((a, b) => (b.n || 0) - (a.n || 0));
    mount(pop, [el("div", { class: "sh-pop-h" }, [el("strong", { class: z.key?.kind === "target" ? "pos" : z.key?.kind === "avoid" ? "neg" : "" }, ttl), x]),
      // (update 499) the shots' own average (one shot: its own strokes, a whole number), not the map's blended shade
      z.toGo ? el("p", {}, [`Strokes to hole out: `, el("strong", {}, fmtToGo(actualOf(z), z.n)), ...(usePlayer && z.rawP != null ? [` · ${who.label.split(" ").filter((w) => w && !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w)).at(-1)} `, el("strong", {}, z.rawP.toFixed(2))] : [])]) : null,
      z.toGo && Math.abs(actualOf(z) - z.raw) >= 0.05 ? el("p", { class: "muted small" }, `The map\u2019s color here is ${z.raw.toFixed(2)}: blended with the shots around it, as ${z.n ? `only ${z.n} ${z.n === 1 ? "shot was" : "shots were"}` : "few shots were"} hit from this spot.`) : null,
      z.toGo ? null : el("p", {}, [`Scoring from here: `, el("strong", {}, `${(par + z.field).toFixed(2)}`), ` (${fmtPar(z.field)} to par)`]),
      usePlayer && z.player != null && !z.toGo ? el("p", {}, [`${who.label}: `, el("strong", {}, `${(par + z.player).toFixed(2)}`), ` (${fmtPar(z.player)}), from their strokes gained from here`]) : null,
      // (update 464) in plain words: harder or easier than the usual from that far out, and its share of that part of the
      // game's attempts on this hole (this pin)
      el("p", { class: "muted small" }, [z.L === "tee" ? "The tee" : `${Math.abs(z.diff) < 0.005 ? "Plays about average" : `Plays ${Math.abs(z.diff).toFixed(2)} ${Math.abs(z.diff) >= 0.995 && Math.abs(z.diff) < 1.005 ? "stroke" : "strokes"} ${z.diff > 0 ? "harder" : "easier"} than average`} from this distance${z.dp ? ` (${Math.round(z.dp)} yds)` : ""}`,
        Z.hasN && z.n ? (kOf(st.hole, par) ? ` · ${z.n.toLocaleString()} of ${Z.total.toLocaleString()} ${["", "tee shots", "second shots", "third shots"][kOf(st.hole, par)]} finished here (${Math.round((100 * z.n) / (Z.total || 1)) < 1 ? "under 1" : Math.round((100 * z.n) / (Z.total || 1))}%)`
          : ` · ${z.n.toLocaleString()} ${z.n === 1 ? "shot" : "shots"}${catShare != null ? ` (${catShare < 1 ? "under 1" : catShare}% of the ${CAT_NAME[cat]} attempts on this hole)` : ""}`) : ""]),
      el("table", { class: "plain sh-pop-t" }, [el("thead", {}, el("tr", {}, [el("th", {}, "Lie"), el("th", {}, "Distance"), Z.hasN ? el("th", { class: "num" }, "Shots") : null, el("th", { class: "num" }, z.toGo ? "To hole out" : "Tour"), usePlayer ? el("th", { class: "num" }, who.label.split(" ").filter((w) => w && !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w)).at(-1)) : null])),
        el("tbody", {}, rows.map((q) => el("tr", {}, [el("td", {}, q.lie || "—"), el("td", {}, q.d || "—"), Z.hasN ? el("td", { class: "num" }, q.n ? q.n.toLocaleString() : "—") : null, el("td", { class: "num" }, z.toGo ? fmtToGo(q.raw ?? q.v, q.n) : fmtPar(q.f)),
          usePlayer ? el("td", { class: "num", title: q.sk ? `${q.sk.sg >= 0 ? "Gains" : "Loses"} ${Math.abs(q.sk.sg).toFixed(3)} a shot${q.sk.band ? ` at ${q.sk.band}` : ""}${q.sk.lie ? ` from the ${q.sk.lie}` : ""} (${Math.round(q.sk.shots)} shots)` : null }, z.toGo ? (q.v - (q.sk?.sg || 0)).toFixed(2) : fmtPar(q.p)) : null])))]),
    ]);
    pop.hidden = false;
    // a spot off the screen (zoomed in, from the list): brought into view first
    { const [px, py] = screenOf(tapAt.x, tapAt.y), sr = stage.getBoundingClientRect(); if (px < 0 || py < 0 || px > sr.width || py > sr.height) { zm.tx += sr.width / 2 - px; zm.ty += sr.height / 2 - py; clampZoom(); applyZoom(); } }
    placeDot();
    requestAnimationFrame(placeDot);
  }

  // the zones redraw when the picture changes size (a turned phone, a narrower window)
  let rT = null; new ResizeObserver(() => { clearTimeout(rT); rT = setTimeout(() => { const was = rot; setGeom(); if (was !== rot) pop.hidden = true; drawAll(); }, 80); }).observe(stage);
  // (update 461) zoom and drag: pinch (two fingers), the wheel (or a trackpad pinch), + / −; one finger or the mouse drags
  // when zoomed in; at the whole hole a sideways swipe still changes holes and an up-down one scrolls the page
  const zm = { z: 1, tx: 0, ty: 0, moved: false };
  let sharpT = null;
  function clampZoom() { const w = stage.clientWidth, h = stage.clientHeight; zm.z = Math.max(1, Math.min(6, zm.z));
    /* (update 1385) zoomed in, the map spreads into the frame's blank sides (the frame's width, not just the hole's) */
    const o = Math.max(0, (frame.clientWidth - w) / 2), a0 = -o, a1 = w + o - w * zm.z;
    zm.tx = zm.z <= 1.001 ? 0 : Math.min(Math.max(a0, a1), Math.max(Math.min(a0, a1), zm.tx)); zm.ty = Math.min(0, Math.max(h - h * zm.z, zm.ty)); }
  // (update 849) Show / Hide Past Shots in the top corner away from the green (the pin's side of the map), over the dark
  function placePast() { if (pastBtn.hidden || !pinNow || pinNow.x == null) return; try { const [px] = screenOf(pinNow.x, pinNow.y), w = stage.getBoundingClientRect().width; if (!w) return;
    const right = px < w / 2; pastBtn.style.left = right ? "auto" : "8px"; pastBtn.style.right = right ? "8px" : "auto"; } catch { /* */ } }
  function applyZoom(sharpen = true) { requestAnimationFrame(placePast);
    zoomBox.style.transform = `translate(${zm.tx}px, ${zm.ty}px) scale(${zm.z})`;
    stage.classList.toggle("zoomed", zm.z > 1.001); zFit.hidden = zm.z <= 1.001; zOut.disabled = zm.z <= 1.001; zIn.disabled = zm.z >= 6;
    placeDot();
    clearTimeout(sharpT); if (sharpen) sharpT = setTimeout(drawAll, 140); // (redrawn at the new size once it settles: sharp)
  }
  function zoomAt(f, cx, cy) { const nz = Math.max(1, Math.min(6, zm.z * f)), k = nz / zm.z; zm.tx = cx - (cx - zm.tx) * k; zm.ty = cy - (cy - zm.ty) * k; zm.z = nz; clampZoom(); applyZoom(); }
  function resetZoom(draw = true) { zm.z = 1; zm.tx = 0; zm.ty = 0; zoomBox.style.transform = ""; stage.classList.remove("zoomed"); zFit.hidden = true; zOut.disabled = true; zIn.disabled = false; if (draw) drawAll(); }
  const mid = () => [stage.clientWidth / 2, stage.clientHeight / 2];
  /* (update 1515) Zoom to Green: the green (the patch of green the pin sits on, from the map's lies) in the middle, about 60 yds
     of the hole round it on every side (more along the map's longer side); the green unread, 15 yds round the pin */
  function greenBox() { const P = pinNow; if (!P || P.x == null || !size.w) return null;
    const ppy = ov?.aim?.ppy || ppyMemo.get(st.hole) || 3;
    for (const M of [ov, greenMap()]) { const L = M?.map; if (!L?.cls || !L.lies?.includes("green")) continue;
      const gi = L.lies.indexOf("green"), gw = M.gw, gh = M.gh, s0 = M.s, cap = 60 * ppy * s0, pi = Math.round(P.x * s0), pj = Math.round(P.y * s0);
      let seed = -1; for (let r = 0; r <= Math.ceil(3 * ppy * s0) && seed < 0; r++) for (let dj = -r; dj <= r && seed < 0; dj++) for (let di = -r; di <= r; di++) { const i = pi + di, j = pj + dj; if (i >= 0 && j >= 0 && i < gw && j < gh && L.cls[j * gw + i] === gi) { seed = j * gw + i; break; } }
      if (seed < 0) continue;
      const seen = new Uint8Array(gw * gh), q = [seed]; seen[seed] = 1; let x0 = gw, x1 = 0, y0 = gh, y1 = 0;
      while (q.length) { const k = q.pop(), i = k % gw, j = (k - i) / gw; if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j;
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const i2 = i + a, j2 = j + b, k2 = j2 * gw + i2; if (i2 < 0 || j2 < 0 || i2 >= gw || j2 >= gh || seen[k2] || L.cls[k2] !== gi || Math.hypot(i2 - pi, j2 - pj) > cap) continue; seen[k2] = 1; q.push(k2); } }
      /* (update 1517) a green read bigger than greens are (the fringe or a fairway the same colour): at most 20 yds either side of its middle */
      const mx = (x0 + x1 + 1) / 2 / s0, my = (y0 + y1 + 1) / 2 / s0, hx = Math.min(20 * ppy, (x1 + 1 - x0) / 2 / s0), hy = Math.min(20 * ppy, (y1 + 1 - y0) / 2 / s0);
      return { x0: mx - hx, x1: mx + hx, y0: my - hy, y1: my + hy, ppy }; }
    return { x0: P.x - 15 * ppy, x1: P.x + 15 * ppy, y0: P.y - 15 * ppy, y1: P.y + 15 * ppy, ppy }; }
  function zoomGreen() { const G = greenBox(); if (!G) return; const m = 60 * G.ppy;
    /* (update 1545) a par 5: the lay-up spot in view too (its circle and 15 yds round it), the whole box shown */
    const lay = par >= 5 ? (calRead?.r?.items || []).filter((it) => it.k === "layup" && it.at?.length).map((it) => it.at[0]) : [];
    const box = [[G.x0 - m, G.y0 - m], [G.x1 + m, G.y0 - m], [G.x0 - m, G.y1 + m], [G.x1 + m, G.y1 + m]];
    for (const [lx, ly, lr] of lay) { const e = (lr || 0) + 15 * G.ppy; box.push([lx - e, ly - e], [lx + e, ly - e], [lx - e, ly + e], [lx + e, ly + e]); }
    // the box's corners on screen as at the whole hole (screenOf is at the zoom now: undone)
    const pts = box.map(([x, y]) => { const [a, b] = screenOf(x, y); return [(a - zm.tx) / zm.z, (b - zm.ty) / zm.z]; });
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys), cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h || !bw || !bh) return;
    zm.z = Math.max(1, Math.min(6, lay.length ? Math.min(w / bw, h / bh) : Math.max(w / bw, h / bh))); /* (update 1517: the box fills the map: about 60 yds of hole each side along the map's long side, less along its short side) */ zm.tx = w / 2 - cx * zm.z; zm.ty = h / 2 - cy * zm.z; clampZoom(); applyZoom(); }
  zGreen.addEventListener("click", (e) => { e.stopPropagation(); zoomGreen(); });
  zIn.addEventListener("click", (e) => { e.stopPropagation(); zoomAt(1.6, ...mid()); });
  zOut.addEventListener("click", (e) => { e.stopPropagation(); zoomAt(1 / 1.6, ...mid()); });
  zFit.addEventListener("click", (e) => { e.stopPropagation(); resetZoom(); });
  stage.addEventListener("wheel", (e) => {
    if (!e.ctrlKey && zm.z <= 1.001) return; // (at the whole hole the wheel scrolls the page; Ctrl + wheel, or a trackpad pinch, zooms)
    e.preventDefault(); const sr = stage.getBoundingClientRect();
    zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025)), e.clientX - sr.left, e.clientY - sr.top);
  }, { passive: false });
  // the mouse: drag to look around
  let md = null;
  stage.addEventListener("pointerdown", (e) => { if (e.pointerType !== "mouse" || zm.z <= 1.001 || e.target.closest(".sh-pop, .sh-zbar")) return; md = { x: e.clientX, y: e.clientY, tx: zm.tx, ty: zm.ty }; zm.moved = false; });
  window.addEventListener("pointermove", (e) => { if (!md) return; const dx = e.clientX - md.x, dy = e.clientY - md.y; if (Math.abs(dx) + Math.abs(dy) > 4) zm.moved = true; zm.tx = md.tx + dx; zm.ty = md.ty + dy; clampZoom(); applyZoom(false); });
  window.addEventListener("pointerup", () => { if (md) { md = null; if (zm.moved) drawAll(); } });
  // (update 502) drag the circle (press on it and move: its shots follow) and the popup (press on it and move: let go and
  // it keeps that place from the circle)
  let cdrag = null, pdrag = null;
  const imgAt = (cx0, cy0) => { const r = cv.getBoundingClientRect(), DW = rot ? size.h : size.w, DH = rot ? size.w : size.h; return toImg(((cx0 - r.left) / r.width) * DW, ((cy0 - r.top) / r.height) * DH, size.w, rot); };
  stage.addEventListener("pointerdown", (e) => {
    if (!spot?.R || !spot.pool || e.target.closest(".sh-zbar, .sh-pop")) return;
    const sr = stage.getBoundingClientRect(), [px, py] = screenOf(spot.x, spot.y), [ex, ey] = [e.clientX - sr.left, e.clientY - sr.top];
    const [bx, by] = screenOf(spot.x + spot.R, spot.y), rsc = Math.max(Math.hypot(bx - px, by - py), 12);
    // (update 605) press anywhere near the circle (up to 48 px past its edge), not only on it, and drag: it keeps its
    // distance from the finger, so the thumb doesn't hide it. It's a drag once the finger moves; a tap that doesn't move
    // is still a tap (a new spot there).
    const dd = Math.hypot(ex - px, ey - py), on = dd <= rsc + 8;
    if (dd > rsc + 48) return;
    const [ix, iy] = imgAt(e.clientX, e.clientY);
    cdrag = { dx: spot.x - ix, dy: spot.y - iy, moved: false, sx: e.clientX, sy: e.clientY, on };
    if (on) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  pop.addEventListener("pointerdown", (e) => {
    if ((!spot?.R && !pop.classList.contains("sh-pop-trail")) || e.target.closest("button, a, input")) return; /* (update 510: a trail's popup too) */
    pdrag = { x: e.clientX, y: e.clientY, l: pop.offsetLeft, t: pop.offsetTop, moved: false }; e.preventDefault();
  });
  let dragRaf = 0;
  window.addEventListener("pointermove", (e) => {
    if (cdrag) {
      if (!cdrag.moved && Math.hypot(e.clientX - cdrag.sx, e.clientY - cdrag.sy) < 6) return; // (update 605: a drag once it moves)
      const [ix, iy] = imgAt(e.clientX, e.clientY); cdrag.moved = true; zm.moved = true;
      spot.x = ix + cdrag.dx; spot.y = iy + cdrag.dy; tapAt = { x: spot.x, y: spot.y };
      if (!dragRaf) dragRaf = requestAnimationFrame(() => { dragRaf = 0; if (spot?.pool) showSpot({ pool: spot.pool, ppy: spot.ppy }); });
    } else if (pdrag) {
      const dx = e.clientX - pdrag.x, dy = e.clientY - pdrag.y; if (Math.abs(dx) + Math.abs(dy) > 3) pdrag.moved = true;
      pop.style.left = `${pdrag.l + dx}px`; pop.style.top = `${pdrag.t + dy}px`;
    }
  });
  window.addEventListener("pointercancel", () => { cdrag = null; }); // (update 605)
  // (update 1317) letting go of the circle after dragging it isn't a click on what's under it (a past shot's line under the
  // circle opened that shot's popup in its place, and the circle was gone)
  let swallow = false;
  stage.addEventListener("click", (e) => { if (!swallow) return; swallow = false; e.stopPropagation(); e.preventDefault(); }, true);
  window.addEventListener("pointerup", () => {
    if (cdrag) { const mv = cdrag.moved; cdrag = null; if (mv) { setTimeout(() => { zm.moved = false; }, 0); swallow = true; setTimeout(() => { swallow = false; }, 400); } } // (update 605: not moved: the tap goes through)
    if (pdrag) { if (pdrag.moved && spot) { const [px, py] = screenOf(spot.x, spot.y); st.popOff = { dx: pop.offsetLeft - stage.offsetLeft - px, dy: pop.offsetTop - stage.offsetTop - py }; } pdrag = null; }
  });
  // fingers: two to zoom and move (update 1386: one finger no longer moves a zoomed map), one to swipe to the next / previous hole when not zoomed
  let tg = null;
  const dist2 = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  /* (update 1381) a swipe to the next hole leaves the page where it was: the map kept at the same place on the screen while
   * the hole's parts above it redraw (a different height), for a moment, until the finger touches the page again */
  let holdT = 0;
  const holdMap = () => { const top0 = stage.getBoundingClientRect().top, until = performance.now() + 1500, me = ++holdT;
    const step = () => { if (me !== holdT || performance.now() > until || !stage.isConnected) return; const dy = stage.getBoundingClientRect().top - top0; if (Math.abs(dy) > 0.5) window.scrollBy(0, dy); requestAnimationFrame(step); };
    requestAnimationFrame(step); };
  window.addEventListener("touchstart", () => { holdT++; }, { passive: true, capture: true });
  frame.addEventListener("touchstart", (e) => { /* (update 1383: the blank edges too) */
    if (e.target.closest(".sh-pop, .sh-zbar") || cdrag) return;
    const sr = stage.getBoundingClientRect(), t = e.touches;
    if (t.length === 2) tg = { pinch: true, d: dist2(t), z: zm.z, cx: (t[0].clientX + t[1].clientX) / 2 - sr.left, cy: (t[0].clientY + t[1].clientY) / 2 - sr.top, tx: zm.tx, ty: zm.ty };
    else if (t.length === 1) tg = { pinch: false, x: t[0].clientX, y: t[0].clientY, tx: zm.tx, ty: zm.ty, zoomed: zm.z > 1.001 };
    zm.moved = false;
  }, { passive: true });
  frame.addEventListener("touchmove", (e) => { /* (update 1383: the blank edges too) */
    if (cdrag) { e.preventDefault(); return; } // (update 502: dragging the circle, not the page; 605: from near it too)
    if (!tg) return;
    const t = e.touches;
    if (tg.pinch && t.length === 2) {
      e.preventDefault();
      const sr = stage.getBoundingClientRect(), cx = (t[0].clientX + t[1].clientX) / 2 - sr.left, cy = (t[0].clientY + t[1].clientY) / 2 - sr.top;
      const nz = Math.max(1, Math.min(6, tg.z * dist2(t) / tg.d)), k = nz / tg.z;
      zm.z = nz; zm.tx = cx - (tg.cx - tg.tx) * k; zm.ty = cy - (tg.cy - tg.ty) * k; zm.moved = true; clampZoom(); applyZoom(false);
    } // (update 1386) two fingers only zoom and move the map (pinch, and move both); one finger scrolls the page, taps, or swipes to the next hole
  }, { passive: false });
  frame.addEventListener("touchend", (e) => { /* (update 1383: the blank edges too) */
    if (!tg) return;
    if (tg.pinch || tg.zoomed) { if (!e.touches.length) { if (zm.moved) drawAll(); tg = null; } return; }
    const c = e.changedTouches[0], dx = c.clientX - tg.x, dy = c.clientY - tg.y; tg = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) { zm.moved = true; holdMap(); go(dx < 0 ? 1 : -1); }
  });

  /* ---------------- (update 479) hole history and past shots ---------------- */
  const SC = { "-2": "Eagle+", "-1": "Birdie", "0": "Par", "1": "Bogey", "2": "Double+" };
  const scName = (s) => (s <= -2 ? "Eagle or better" : s === -1 ? "Birdie" : s === 0 ? "Par" : s === 1 ? "Bogey" : s === 2 ? "Double bogey" : s > 2 ? `+${s}` : "");
  const scColor = (s) => (s <= -2 ? "#9b4dff" /* (update 1562: eagle purple) */ : s === -1 ? "#1f4fd1" /* (update 1562: birdie the dark blue eagles had) */ : s === 0 ? "#f2f2f2" : s === 1 ? "#ff9f43" : "#ff453a"); // (update 501: eagle dark blue, birdie baby blue, par white, bogey orange, double+ red)
  // (update 490) a row each: who, a bar of how the hole was scored (eagle+ to double+), the average to par; the counts on a
  // tap (or hover), the colours' key once below
  const scText = (s) => (s <= -2 ? "#c9a3ff" : s === -1 ? "#7fa6ff" : scColor(s)); // (update 1562) as text on the dark pop-ups: lighter purple and blue, readable
  const histLine = (label, h, extra = null) => {
    const n = Object.values(h || {}).reduce((t, v) => t + v, 0); if (!n) return null;
    const avg = Object.entries(h).reduce((t, [k, v]) => t + Number(k) * v, 0) / n; // (doubles and worse counted as +2)
    const ks = ["-2", "-1", "0", "1", "2"].filter((k) => h[k]);
    const detail = `${n} ${n === 1 ? "sample" : "samples"} \u00b7 ${ks.map((k) => `${SC[k]} ${h[k]}`).join(", ")}`; // (update 505: no avg)
    const bar = el("span", { class: "sh-hb" }, ks.map((k) => { const p = (100 * h[k]) / n; return el("i", { style: `width:${p}%;background:${scColor(Number(k))}`, class: k === "0" ? "par" : Number(k) < 0 ? "dk" /* (update 1562: white text on the dark blue and purple) */ : null }, p >= 14 ? `${Math.round(p)}%` : ""); }));
    const row = el("button", { type: "button", class: "sh-hl", title: detail, "aria-label": `${label}: ${detail}` }, [
      el("span", { class: "sh-hl-k" }, [label, el("small", {}, `${n} ${n === 1 ? "sample" : "samples"}`)]), bar,
      el("span", { class: `sh-hl-avg ${avg > 0.005 ? "neg" : avg < -0.005 ? "pos" : ""}` }, [el("small", {}, "Avg Score"), el("strong", {}, (par + avg).toFixed(2))])]); // (update 504)
    const more = el("div", { class: "muted small sh-hl-more", hidden: true }, detail);
    row.addEventListener("click", () => { more.hidden = !more.hidden; });
    return el("div", { class: "sh-hl-wrap" }, [row, more, extra]);
  };
  const histKey = () => el("div", { class: "sh-hl-key" }, ["-2", "-1", "0", "1", "2"].map((k) => el("span", {}, [el("i", { style: `background:${scColor(Number(k))}` }), SC[k]])));
  // (update 503) the player's rounds on this hole, to the pin picked (a combined pin: any of its pins)
  const myTrails = () => { const ids = new Set(pinNow?.merged || [st.pin[st.hole]]); return (trails?.trails || []).filter((t) => Number(t.h) === Number(st.hole) && ids.has(String(t.p))); };
  function drawHist() {
    const n = st.hole, H = data.holes?.[n];
    if (!data.shots || !H) { mount(hist, null); pastBtn.hidden = true; return; }
    const pinId = st.pin[n], P = H.pins?.[pinId];
    const pins = Object.keys(H.pins || {}).length;
    const lines = [histLine(pins > 1 ? "This pin" : "Field", P?.hist)]; // (update 494: no All pins line)
    const mine = isP() && who ? myTrails() : [];
    if (mine.length) { const h = {}; for (const t of mine) if (t.s != null) { const k = String(Math.max(-2, Math.min(2, t.s))); h[k] = (h[k] || 0) + 1; } lines.push(histLine(who.label.split(" ").filter((w) => w && !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w)).at(-1) || who.label, h)); }
    // (update 480) Player view with no past shots: say why (not in this course's shot data, or not on this hole)
    if (isP() && who && !mine.length && data.shots) {
      const nP = Object.keys(meta.players || {}).length, inData = !!meta.players?.[who.key];
      const stockNote = prof?.drive?.n ? ` Cal\u2019s targets use your driving distance from your rounds${prof.drive.stock ? " and your stock Driver" : ""}${prof.course ? `, weighted by your ${prof.course.n} drive${prof.course.n === 1 ? "" : "s"} on this course` : ""}.` /* (update 1550: it said stock yardages with rounds behind it) */ : stockOnly ? (stockOnly.drive?.stock ? ` Cal\u2019s targets use your stock yardages.` : ` Add a stock Driver yardage in What\u2019s in the Bag to fit Cal\u2019s tee targets to you.`) : "";
      lines.push(el("p", { class: "muted small sh-hl-none" }, inData ? `No past shots for ${who.label} on this hole.${stockNote}` : stockOnly ? `No past shots for you in this course\u2019s data yet.${stockNote}` : `No shots for ${who.label} in this course\u2019s shot data${nP ? ` (it has ${nP} players, matched by playerID)` : ""}.`));
    }
    const shown = lines.filter(Boolean);
    mount(hist, shown.length ? [...shown, histKey()] : null);
    pastBtn.hidden = !(isP() && mine.length); requestAnimationFrame(placePast); // (update 849)
    pastBtn.textContent = st.showPast ? "Hide Past Shots" : `Show Past Shots (${mine.length})`;
    pastBtn.classList.toggle("on", !!st.showPast);
  }
  pastBtn.addEventListener("click", (e) => { e.stopPropagation(); st.showPast = !st.showPast; drawHist(); drawTrails(); });
  // (update 491) up & down by where the approach missed the green (app_side_loc), for this pin (a combined pin: its pins
  // added up): a grid around the green, each side's share got up and down, then by the lie it left
  // (update 492) off the tee: the scoring after a left miss, the fairway and a right miss (drive_direction), this pin (a
  // combined pin: its pins added up; a course uploaded before update 492: the hole's)
  // (update 588) Strategy: what the shots say to aim for and to avoid on this hole, to this pin (a combined pin: its member
  // with the most rounds; too few rounds to the pin: every pin on the hole together, said so)
  const missPx = () => 8 * (ov?.aim?.ppy || ppyMemo.get(st.hole) || 0); // (update 1525) a miss circle round the green: 8 yds
  let calRead = null, calOpen = false; // (update 595) Cal's Read starts folded each time Strategy Maps opens
  function drawStrat() { // (update 589: as Cal's Read; 592: its spots circled on the map; 594: folds, a player's own aim)
    const n = st.hole;
    let read = readFor(data.insights?.holes?.[n]?.strategy, pinNow?.merged || [st.pin[n]]);
    if (read && prof && who) read = playerAim(read, prof);
    /* (update 1535) their own aim off the tee on the heatmap's bluest fairway spot for them (their reach, their skill), placed
       the same way the rebuild places the field's */
    if (read && prof && who && rawBy && par >= 4) { const ai = read.r.items.findIndex((it) => it.mine && it.k === "tee" && it.h === "Aim" && it.at?.length);
      const zs = ai >= 0 ? rawZones(Z, n, st.pin[n], par, 1) : null, ta = zs?.raw ? teeAim(zs.zones, { ppy: zs.ppy, teeAt: zs.teeAt, reach: zs.hiY, par, prior: zs.prior }) : null;
      if (ta) { const items = [...read.r.items], it = items[ai];
        items[ai] = { ...it, t: String(it.t).replace(/^Aim for .+? around \d+ yds off the tee \([^)]*\)/, `Aim for ${ta.name} around ${ta.yds} yds off the tee (${ta.v}, ${ta.n < 15 ? "only " : ""}${ta.n} samples)`), at: [[Math.round(ta.x), Math.round(ta.y), ta.R, "good"]] };
        /* (update 1536) and their Avoid the same way: the worst rough or bunker spot on their heatmap, at most 5% fairway, clear of
           the aim; none when nothing is 0.1 worse than the aim */
        const vi = items.findIndex((it) => it.mine && it.k === "tee" && it.h === "Avoid"), tv = teeAvoid(zs.zones, { ppy: zs.ppy, teeAt: zs.teeAt, reach: zs.hiY, par, prior: zs.prior, aim: ta });
        const av = tv ? { k: "tee", h: "Avoid", t: `Stay out of ${tv.name} around ${tv.yds} yds off the tee (${tv.v}, ${tv.n < 15 ? "only " : ""}${tv.n} samples).`, at: [[Math.round(tv.x), Math.round(tv.y), tv.R, "bad"]], mine: true, placed: true } : null;
        if (vi >= 0) { if (av) items[vi] = av; else items.splice(vi, 1); } else if (av) items.splice(ai + 1, 0, av);
        read = { ...read, r: { ...read.r, items } }; } }
    // (update 1522) the player's own Avoid off the tee (made here, for them) kept to the same rule as the rest: at most 5% fairway
    if (read?.r?.items?.some((it) => it.mine && it.k === "tee" && it.h === "Avoid" && it.at?.length)) {
      const M = [ov, greenMap()].find((o) => o?.map?.lies?.includes("fairway")), shotsH = rawBy?.get(st.hole)?.shots || [], ppyH = ppyOf(st.hole, shotsH) || 3;
      const edge = shotsH.length ? shotEdge(shotsH, ppyH) : null; // (update 1524: the fairway's edge from the shots' lies)
      if (M || edge) read = { ...read, r: { ...read.r, items: read.r.items.map((it) => { if (!(it.mine && it.k === "tee" && it.h === "Avoid" && it.at?.length) || it.placed) return it; /* (update 1536: one placed by teeAvoid already keeps to 5%) */
        const a = it.at[0], p = capCircle(a[0], a[1], a[2], M, "fairway", 0.1 /* (update 1556: 10%) */, edge);
        /* (update 1524) its outline (drawn in place of the circle) moved with it: before, only the centre moved, so it looked unmoved */
        return p ? { ...it, at: [[p[0], p[1], a[2], a[3], Array.isArray(a[4]) ? a[4].map(([hx, hy]) => [hx + p[0] - a[0], hy + p[1] - a[1]]) : a[4], ...a.slice(5)], ...it.at.slice(1)] } : { ...it, at: [] }; }) } };
    }
    // (update 597) only the tips for the shot picked: Shot 1 on a par 4 or 5, the tee (aim, avoid); the approach shot (a
    // par 3's Shot 1, a par 4's Shot 2, a par 5's Shot 2 and 3), the misses; a par 5's Shot 2, going for it or laying up too
    const k = kOf(n, par), teeTip = (it) => it.k === "tee" || (it.k === "surprise" && /^Surprise: drives/.test(it.t));
    const keep = (it) => (!k ? true : k === 1 && par >= 4 ? teeTip(it) : it.k === "layup" ? par >= 5 && k === 2 : !teeTip(it));
    if (read?.r?.items) { const items = read.r.items.filter(keep); read = { ...read, r: { ...read.r, items: items.length ? items : [{ k: "", h: "", t: `No tips for Shot ${k} on this pin yet.` }] } }; }
    // (update 1512) one set of targets: made final when the maps are rebuilt (calFinal.js), the same everywhere; nothing
    // re-counted or moved here (a course built before update 1512 shows its stored ones until it's rebuilt)
    calRead = read;
    if (!read?.r?.items?.length) { stratBox.hidden = true; mount(stratBox, null); return; }
    mountStrat(read);
  }
  // (update 993) how Cal picks a target, in plain words, folded under the tips
  const calHow = () => el("details", { class: "cal-read-how" }, [el("summary", {}, "How Cal picks a target"), el("ul", {}, [
    "Cal draws a circle 8 or 10 yds from its middle to its edge (16 to 20 yds across).",
    "The circle needs at least 10 shots. If no spot on the hole has 10, 8 will do.",
    "Every shot inside the circle counts, whatever its lie (the green left out). Half rough and half bunker is judged on all of them together.",
    "Off the tee, the circle must also be at a normal driving distance for this hole (the middle 80% of drives).",
    "Missed greens count only within 30 yds of the green.",
    "Under 15 shots, Cal says “only N samples”. Treat those as a rough guide.",
  ].map((t) => el("li", {}, t)))]);
  function mountStrat(read) {
    stratBox.hidden = false;
    const has = read.r.items.some((it) => it.at?.length);
    // (update 600) the Reads switch in the header (no button under the tips): Cal's circles on the map, on or off
    const card = readCard(read, "", { collapsible: true, folded: !calOpen, foot: calHow(), onFold: (f) => { calOpen = !f; }, reads: { on: !!st.calOn && has, can: has, onToggle: (on) => { st.calOn = on; drawCal(); } } });
    mount(stratBox, card);
    whyNoTarget(read, card);
  }
  // (update 993) a shot with no target circle: one line saying why, from the shots themselves (how many, and how many sit
  // in the busiest circle Cal could draw)
  function whyNoTarget(read, card) {
    const n = st.hole, k = kOf(n, par), items = read.r.items;
    const teeShot = par >= 4 && (k === 1 || !k), appShot = !k || !(k === 1 && par >= 4);
    const needTee = teeShot && !items.some((it) => it.k === "tee" && it.at?.length);
    const needApp = appShot && !items.some((it) => it.k === "miss" && it.at?.length);
    if (!needTee && !needApp) return;
    const tok = (whyNoTarget.tok = (whyNoTarget.tok || 0) + 1);
    rawIndex().then((by) => {
      if (tok !== whyNoTarget.tok || !card.isConnected || !by) return;
      const list = by.get(n)?.shots || [], ppyT = ppyOf(n, list) || 3, R = 10 * ppyT;
      const allPins = read.all || items.some((it) => it.allPins), ids = new Set(pinNow?.merged || [st.pin[n]]);
      // the most shots inside a 10 yd circle (centred on each shot in turn; 400 centres at most)
      const busiest = (pts) => { let b = 0; const step = Math.max(1, Math.floor(pts.length / 400));
        for (let i = 0; i < pts.length; i += step) { const c = pts[i]; let m = 0; for (const p of pts) if (Math.abs(p.x - c.x) <= R && Math.abs(p.y - c.y) <= R && Math.hypot(p.x - c.x, p.y - c.y) <= R) m++; if (m > b) b = m; }
        return { b }; };
      const lines = [];
      if (needTee) {
        const drives = list.filter((q) => q.st === 2 && (allPins || ids.has(q.pid)) && q.lie !== "green"), { b } = busiest(drives);
        lines.push(drives.length < 3 ? `Off the tee: only ${drives.length} drives recorded here, too few to circle.`
          : b < 8 ? `Off the tee: ${drives.length} drives, but the busiest 10 yd circle holds only ${b}. Cal needs 8 or more.`
          : `Off the tee: the busiest 10 yd circle holds ${b} drives, but it missed another check (mostly fairway inside it, or a normal driving distance). If this course was built a while ago, try Upload Data → Rebuild maps.`);
      }
      if (needApp) {
        const miss = list.filter((q) => (q.st || 0) >= 2 && ids.has(q.pid) && q.lie !== "green" && q.lie !== "water" && q.d != null && q.d <= 30), { b } = busiest(miss);
        lines.push(miss.length < 8 ? `Approach: only ${miss.length} missed greens within 30 yds recorded to this pin. Cal needs 8 or more in one spot.`
          : b < 8 ? `Approach: ${miss.length} missed greens within 30 yds, but the busiest 10 yd circle holds only ${b}. Cal needs 8 or more.`
          : `Approach: the busiest 10 yd circle holds ${b} misses, but Cal also needs a second spot to compare it with, and a best miss can’t be mostly fringe, sit in front of a bunker, or score 0.35 strokes or more worse 3 yds away. If this course was built a while ago, try Upload Data → Rebuild maps.`);
      }
      const ul = card.querySelector(".cal-read-b > ul"); if (!ul) return;
      for (const t of lines) ul.appendChild(el("li", { class: "cal-read-why" }, [el("span", { class: "cal-read-k" }, "No target"), el("span", {}, t)]));
    }).catch((err) => console.warn("why no target", err));
  }
  // (update 592) Cal's spots circled; (594) lime: where to aim and the best miss, gold: the second best, red: where to stay
  // out of and the worst miss; what they mean in the key above the map (no names on the map)
  function drawCal() {
    calUnder = null;
    while (calSvg.firstChild) calSvg.removeChild(calSvg.firstChild);
    calSvg.style.display = "none"; calKey.hidden = true; noTgt.hidden = true;
    const kS = kOf(st.hole, par), noneMsg = () => { noTgt.textContent = `Not enough shots here for Cal\u2019s targets${kS ? ` on Shot ${kS}` : ""}${pinNow?.merged?.length > 1 || !st.pin[st.hole] ? "" : " to this pin"}.`; noTgt.hidden = false; };
    if (whoLoading) return; // (update 1521: held till the player's numbers are in)
    if (st.calOn && size.w && data.insights?.holes && !calRead?.r?.items?.some((it) => it.at?.length)) { noneMsg(); return; } // (only where the course has Cal's reads at all)
    if (!st.calOn || !calRead || !size.w) return;
    const W = size.w, Hh = size.h;
    calSvg.setAttribute("viewBox", rot ? `0 0 ${Hh} ${W}` : `0 0 ${W} ${Hh}`);
    const TONE = { good: ["#a3e635", "rgba(163,230,53,0.10)"], ok: ["#ffd60a", "rgba(255,214,10,0.10)"] /* (update 617: yellower) */, bad: ["#ff453a", "rgba(255,69,58,0.10)"], layup: ["#bf5af2", "rgba(191,90,242,0.12)"] /* (update 744: the lay-up spot in purple) */ };
    let any = false;
    // (update 614) a smooth closed outline through points (Catmull-Rom as Bezier curves)
    const smooth = (P) => { const n = P.length, g = (i) => P[(i + n) % n]; let d = `M${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}`;
      for (let i = 0; i < n; i++) { const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
        d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`; }
      return `${d} Z`; };
    /* (update 1525) the misses round the green: under the green (and its pin radar): the part of a circle over the green
       hidden, with a mask of the green read from the map */
    let gMask = null; const AA = ov?.aim;
    if (false && AA?.mask && ov.gw && calRead.r.items.some((it) => it.k === "miss" && it.at?.length)) {
      const url = AA._maskUrl || (AA._maskUrl = (() => { const m = document.createElement("canvas"); m.width = ov.gw; m.height = ov.gh; const mg = m.getContext("2d"), im = mg.createImageData(ov.gw, ov.gh);
        for (let k = 0; k < AA.mask.length; k++) if (AA.mask[k]) im.data[k * 4 + 3] = 255; mg.putImageData(im, 0, 0); const u = m.toDataURL("image/png"); m.width = m.height = 0; return u; })());
      const DW = rot ? Hh : W, DH = rot ? W : Hh, mk = sv("mask", { id: "shCalGreen", maskUnits: "userSpaceOnUse", x: 0, y: 0, width: DW, height: DH });
      mk.appendChild(sv("rect", { x: 0, y: 0, width: DW, height: DH, fill: "#fff" }));
      const gg = sv("g", rot ? { transform: `translate(0 ${W}) rotate(-90)` } : {}); gg.appendChild(sv("image", { href: url, x: 0, y: 0, width: W, height: Hh, preserveAspectRatio: "none" })); mk.appendChild(gg);
      const defs = sv("defs"); defs.appendChild(mk); calSvg.appendChild(defs); gMask = "url(#shCalGreen)"; }
    for (const it of calRead.r.items) for (let [x, y, r, tone, hull] of it.at || []) {
      if (it.k === "miss") { const m8 = missPx(); if (m8) { r = m8; hull = null; } } // (update 1525) every miss round the green drawn as an 8 yd circle round its centre
      const [dx, dy] = toDisp(x, y, W, rot), [c, f] = TONE[it.k === "layup" ? "layup" : tone] || TONE.ok;
      /* (update 1534) with the radar showing, a miss round the green is drawn on the map itself, under the radar (the mask here
         wasn't always applied when the whole hole showed) */
      if (it.k === "miss" && AA?.mask && st.heatOn !== false) { (calUnder ||= []).push({ x, y, r, c, f }); any = true; continue; }
      // (update 595) thinner and dashed, 10% see-through, a faint dark edge under it so it shows on any grass
      // (update 614) the outline round where those shots finished when the build has it (a course built before 614: the circle)
      const shape = (attrs) => (hull?.length >= 3 ? sv("path", { d: smooth(hull.map(([hx, hy]) => toDisp(hx, hy, W, rot))), ...attrs }) : sv("circle", { cx: dx, cy: dy, r, ...attrs }));
      const host = it.k === "miss" && gMask ? (() => { const gm = sv("g", { mask: gMask }); calSvg.appendChild(gm); return gm; })() : calSvg;
      host.appendChild(shape({ fill: f, stroke: "#000", "stroke-opacity": 0.35, "stroke-width": 3.5, "stroke-dasharray": "8 6", "vector-effect": "non-scaling-stroke" }));
      host.appendChild(shape({ fill: "none", stroke: c, "stroke-opacity": 1, "stroke-width": 1.75, /* (update 603: fully opaque) */ "stroke-dasharray": "8 6", "vector-effect": "non-scaling-stroke" }));
      any = true;
    }
    if (any) {
      // (update 600) the key: just the circles on the map for this shot (Shot 1: Aim, Avoid; the approach: Best miss, 2nd
      // best miss, Worst miss; a par 5's Shot 2: the lay-up spot too)
      const NAME = { tee: { good: "Aim", bad: "Avoid" }, miss: { good: "Best miss", ok: "2nd best miss", bad: "Worst miss" }, layup: { good: "Lay-up spot" } };
      const seen = new Map();
      for (const it of calRead.r.items) for (const a of it.at || []) { const nm = NAME[it.k]?.[a[3]] || (it.h && it.h !== "Surprise" ? it.h : null); if (nm && !seen.has(nm)) seen.set(nm, it.k === "layup" ? "layup" : a[3] || "ok"); }
      mount(calKey, [...seen].map(([nm, tone]) => el("span", {}, [el("i", { class: `k-${tone}` }), nm])));
      calSvg.style.display = ""; calKey.hidden = !seen.size;
    }
  }
  function drawTee() {
    if (!SHOW_MISS_MAPS) { teeBox.hidden = true; mount(teeBox, null); return; } // (update 594)
    const n = st.hole, X = data.insights?.holes?.[n], pid = st.pin[n];
    const k1 = kOf(n, par); /* (update 509) off the tee with Shot 1 only (up & down takes its place on later shots) */
    if (!X || (X.par || par) < 4 || (k1 && k1 !== 1)) { teeBox.hidden = true; mount(teeBox, null); return; }
    const ids = pinNow?.merged || [pid], D = {};
    const src = X.drivePins ? ids.map((id) => X.drivePins[id]).filter(Boolean) : [X.drive];
    for (const o of src) for (const [k, a] of Object.entries(o || {})) { const b = (D[k] ||= [0, 0]); b[0] += a[0]; b[1] += a[1]; }
    const avg = (k) => (D[k]?.[0] >= 5 ? par + D[k][1] / D[k][0] : null), L = avg("L"), C = avg("C"), R = avg("R");
    if (L == null && R == null) { teeBox.hidden = true; mount(teeBox, null); return; }
    const worse = L != null && R != null && Math.abs(L - R) >= 0.02 ? (L > R ? "L" : "R") : null;
    // (update 494) one compact row under the scoring bar: left miss · fairway · right miss, the worse miss in red
    const chip = (k, label, v) => el("span", { class: `sh-tee-chip${worse === k ? " worse" : ""}`, title: D[k]?.[0] ? `${D[k][0]} tee shots` : null }, [el("small", {}, label), el("strong", {}, v == null ? "\u2014" : v.toFixed(2))]);
    teeBox.hidden = false;
    mount(teeBox, [el("span", { class: "sh-hl-k" }, "Off the tee"), // (update 502: no note under it)
      el("span", { class: "sh-tee-chips" }, [chip("L", "Left", L), chip("C", "Fairway", C), chip("R", "Right", R)])]);
  }
  // (update 497) the up & down board over the green for this pin's usual approach line: the green's front and back edges
  // and its sides, the lines of a tic-tac-toe board (Show on map)
  function drawBoard() {
    while (bdSvg.firstChild) bdSvg.removeChild(bdSvg.firstChild);
    const n = st.hole, ids = pinNow?.merged || [st.pin[n]], B = ids.map((id) => data.insights?.holes?.[n]?.udBoards?.[id]).find(Boolean);
    const show = st.showBoard && B && size.w;
    bdSvg.style.display = show ? "" : "none";
    if (!show) return;
    const W = size.w, Hh = size.h;
    bdSvg.setAttribute("viewBox", rot ? `0 0 ${Hh} ${W}` : `0 0 ${W} ${Hh}`);
    const g = sv("g", rot ? { transform: `translate(0 ${W}) rotate(-90)` } : {}); bdSvg.appendChild(g);
    const P = (al, la) => [B.gx + al * B.ux - la * B.uy, B.gy + al * B.uy + la * B.ux], e = Math.max(1.2 * Math.max(B.a1 - B.a0, B.l1 - B.l0), Math.max(W, Hh) / 18);
    const line = (p, q) => { const d = `M${p[0]} ${p[1]} L${q[0]} ${q[1]}`; g.appendChild(sv("path", { d, stroke: "rgba(0,0,0,0.6)", "stroke-width": 4, "vector-effect": "non-scaling-stroke", fill: "none" })); g.appendChild(sv("path", { d, stroke: "#fff", "stroke-width": 2, "stroke-dasharray": "6 4", "vector-effect": "non-scaling-stroke", fill: "none" })); };
    for (const al of [B.a0, B.a1]) line(P(al, B.l0 - e), P(al, B.l1 + e));
    for (const la of [B.l0, B.l1]) line(P(B.a0 - e, la), P(B.a1 + e, la));
    // the approach's direction: an arrow coming in from short of the green
    const t0 = B.rx != null ? [B.rx, B.ry] : P(B.a0 - e * 1.6, 0), t1 = P(B.a0 - e * 0.25, 0); // (update 502: from the middle of the fairway, or the tee)
    // (update 559) the two drive misses the line was set from: a big black X on each
    for (const m of B.mk || []) { const r = Math.max(W, Hh) / 45, d = `M${m[0] - r} ${m[1] - r} L${m[0] + r} ${m[1] + r} M${m[0] - r} ${m[1] + r} L${m[0] + r} ${m[1] - r}`;
      g.appendChild(sv("path", { d, stroke: "#fff", "stroke-width": 7, "stroke-linecap": "round", "vector-effect": "non-scaling-stroke", fill: "none" }));
      g.appendChild(sv("path", { d, stroke: "#000", "stroke-width": 4, "stroke-linecap": "round", "vector-effect": "non-scaling-stroke", fill: "none" })); }
    g.appendChild(sv("path", { d: `M${t0[0]} ${t0[1]} L${t1[0]} ${t1[1]}`, stroke: "#ffd60a", "stroke-width": 2.5, "vector-effect": "non-scaling-stroke", fill: "none", "marker-end": "url(#sh-arrow)" }));
    const defs = sv("defs"); const m = sv("marker", { id: "sh-arrow", viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 5, markerHeight: 5, orient: "auto-start-reverse" }); m.appendChild(sv("path", { d: "M0 0 L10 5 L0 10 z", fill: "#ffd60a" })); defs.appendChild(m); bdSvg.insertBefore(defs, g);
  }
  // (update 501) a miss square picked: those misses on the hole, a dot each (coloured by the hole's score)
  let missTok = 0;
  async function drawMisses() {
    const tok = ++missTok;
    while (msSvg.firstChild) msSvg.removeChild(msSvg.firstChild);
    msSvg.style.display = "none";
    if (!st.udSel || !size.w || !meta.rawChunks) return;
    const by = await rawIndex(); if (tok !== missTok || !by) return;
    const n = st.hole, ids = new Set(pinNow?.merged || [st.pin[n]]);
    const pts = (by.get(n)?.trails || []).filter((T) => ids.has(T.p) && T.miss?.side === st.udSel && !st.udOff.has(LIE_N[T.miss.lie] || "other")).map((T) => ({ x: T.miss.x, y: T.miss.y, s: T.s }));
    const W = size.w, Hh = size.h;
    msSvg.setAttribute("viewBox", rot ? `0 0 ${Hh} ${W}` : `0 0 ${W} ${Hh}`);
    const g = sv("g", rot ? { transform: `translate(0 ${W}) rotate(-90)` } : {}); msSvg.appendChild(g);
    const r0 = Math.max(W, Hh) / 420;
    for (const q of pts) g.appendChild(sv("circle", { cx: q.x, cy: q.y, r: r0, fill: q.s == null ? "#8e8e93" : scColor(Math.max(-2, Math.min(2, q.s))), stroke: "#111", "stroke-width": 1, "vector-effect": "non-scaling-stroke", opacity: 0.92 }));
    msSvg.style.display = "";
  }
  // (update 526) a miss square's table, from the saved shots: each lie it was missed to (in its colour), the attempts, the
  // average hole score, how the hole was scored (a column that's 0% everywhere left out) and up & down; lowest average first
  function udTable(side, ids) {
    const box = el("div", { class: "sh-ud-tbox" }, el("p", { class: "muted small" }, "Loading the shots\u2026"));
    const n = st.hole, idSet = new Set(ids);
    rawIndex().then((by) => {
      if (!by) { mount(box, el("p", { class: "muted small" }, "The shots behind this aren\u2019t saved on the site yet.")); return; }
      const LI = ["tee", "fairway", "rough", "bunker", "green", "water", "other"];
      const items = (by.get(n)?.trails || []).filter((T) => idSet.has(T.p) && T.miss?.side === side).map((T) => ({ lie: LI[T.miss.lie] || "other", s: T.s, made: !!T.miss.made }));
      if (!items.length) { mount(box, el("p", { class: "muted small" }, "No misses here in the saved shots.")); return; }
      const lies = new Map(); for (const q of items) (lies.get(q.lie) || lies.set(q.lie, []).get(q.lie)).push(q);
      const nm = (l) => ({ green: "Green", fairway: "Fairway", rough: "Rough", bunker: "Bunker", tee: "Tee", water: "Water" }[l] || "Other");
      const avgN = (qs) => { const k = qs.filter((q) => q.s != null); return k.length ? k.reduce((t, q) => t + q.s, 0) / k.length : Infinity; };
      const rowsL = [...lies].sort((a, b) => avgN(a[1]) - avgN(b[1]) || b[1].length - a[1].length);
      const cols = [["Eagle", (q) => q.s <= -2], ["Birdie", (q) => q.s === -1], ["Par", (q) => q.s === 0], ["Bogey", (q) => q.s === 1], ["Dbl+", (q) => q.s >= 2]];
      const SCV = { Eagle: -2, Birdie: -1, Par: 0, Bogey: 1, "Dbl+": 2 };
      const pctOf = (qs, f) => { const k = qs.filter((q) => q.s != null); return k.length ? Math.round((100 * k.filter(f).length) / k.length) : null; };
      const keep = cols.filter(([, f]) => [...rowsL.map(([, qs]) => qs), items].some((qs) => (pctOf(qs, f) || 0) > 0));
      const avgS = (qs) => { const k = qs.filter((q) => q.s != null); return k.length ? (par + k.reduce((t, q) => t + q.s, 0) / k.length).toFixed(2) : "\u2014"; };
      const ud = (qs) => `${Math.round((100 * qs.filter((q) => q.made).length) / qs.length)}%`;
      const row = (label, qs, cls = null) => el("tr", { class: [cls, qs.length < 5 ? "sh-few" : null].filter(Boolean).join(" ") || null, title: qs.length < 5 ? "Fewer than 5 attempts" : null }, [el("td", {}, label), el("td", { class: "num" }, String(qs.length)), el("td", { class: "num" }, avgS(qs)),
        ...keep.map(([h, f]) => el("td", { class: "num", style: `color:${scText(SCV[h])}` }, `${pctOf(qs, f) ?? "\u2014"}%`)), el("td", { class: "num" }, ud(qs))]);
      mount(box, el("table", { class: "plain sh-pop-t sh-spot-t" }, [el("thead", {}, el("tr", {}, ["Lie", "Att", "Avg", ...keep.map(([h]) => h), "U&D"].map((h, j2) => el("th", { class: j2 ? "num" : null, ...(h in SCV ? { style: `color:${scText(SCV[h])}` } : {}) }, h)))),
        // (update 557) a tap on a lie's row greys it out and leaves it out of All, the headline and the map (again: back in)
        el("tbody", {}, [...rowsL.map(([l, qs]) => { const off = st.udOff.has(l), tr = row(el("span", { class: `sh-lie sh-lie-${["green", "fairway", "rough", "bunker"].includes(l) ? l : "other"}` }, nm(l)), qs, off ? "sh-off" : null);
          tr.classList.add("sh-tap-row"); tr.title = off ? "Left out of All: tap to put it back" : "Tap to leave it out of All";
          tr.addEventListener("click", (e) => { e.stopPropagation(); if (st.udOff.has(l)) st.udOff.delete(l); else st.udOff.add(l); drawUD(); drawMisses(); });
          return tr; }), lies.size > 1 ? row(st.udOff.size ? "All (rest)" : "All", items.filter((q) => !st.udOff.has(q.lie)), "sh-pop-tot") : null])]));
    }).catch(() => mount(box, el("p", { class: "muted small" }, "Couldn\u2019t load the shots.")));
    return box;
  }
  function drawUD() {
    if (!SHOW_MISS_MAPS) { udBox.hidden = true; mount(udBox, null); st.udSel = null; return; } // (update 594)
    const n = st.hole, X = data.insights?.holes?.[n], pid = st.pin[n];
    const ids = pinNow?.merged || [pid], U = {};
    for (const id of ids) for (const [side, lies] of Object.entries(X?.udPins?.[id] || {})) for (const [lie, a] of Object.entries(lies)) { const o = (U[side] ||= {}), b = (o[lie] ||= [0, 0]); b[0] += a[0]; b[1] += a[1]; }
    // (update 508) only with the approach picked (par 3: shot 1; par 4: shot 2; par 5: shot 2 or 3), beside the pins
    const k0 = kOf(n, par), appr = !k0 || (par <= 3 ? k0 === 1 : par === 4 ? k0 === 2 : k0 === 2 || k0 === 3);
    if (!appr && st.udSel) { st.udSel = null; drawMisses(); }
    if (!appr && st.showBoard) { st.showBoard = false; drawBoard(); }
    if (!Object.keys(U).length || !appr) { udBox.hidden = true; mount(udBox, null); return; }
    const col = (p) => (p == null ? "" : p >= 75 ? "good" : p >= 50 ? "mid" : "bad");
    const hasB = (pinNow?.merged || [pid]).some((id) => X?.udBoards?.[id]);
    const cell = (side) => {
      const o = U[side] || {}, tot = Object.values(o).reduce((t, a) => [t[0] + a[0], t[1] + a[1]], [0, 0]);
      const p = tot[0] ? Math.round((100 * tot[1]) / tot[0]) : null; /* (update 508) any attempts; under 5 in italics */
      // (update 499) a tap: its lies, attempts and how many got up and down, below the grid
      const SH = { "Long-Left": "Long L", "Long-Right": "Long R", "Short-Left": "Short L", "Short-Right": "Short R" };
      const b = el(tot[0] ? "button" : "div", { class: `sh-tee-chip sh-ud3-c ${col(p)}${st.udSel === side ? " on" : ""}${tot[0] && tot[0] < 5 ? " few" : ""}`, ...(tot[0] ? { type: "button", "aria-pressed": String(st.udSel === side) } : {}), title: tot[0] ? `${side.replace("-", " ")}: ${tot[1]} of ${tot[0]} got up and down` : null }, [
        el("small", {}, SH[side] || side), el("strong", {}, p == null ? "\u2014" : `${p}%`), tot[0] ? el("em", {}, `(${tot[1]}/${tot[0]})`) : null]); // (update 530: and the count) // (update 525: as an Off the tee block; the attempts in its title)
      if (tot[0]) b.addEventListener("click", () => { st.udSel = st.udSel === side ? null : side; drawUD(); drawMisses(); });
      return b;
    };
    // (update 501) the green: a tap draws the board on the hole (as Show on map)
    const greenBtn = el(hasB ? "button" : "div", { class: `sh-tee-chip sh-ud3-green${st.showBoard ? " on" : ""}`, ...(hasB ? { type: "button", "aria-label": st.showBoard ? "Hide the board on the map" : "Show the board on the map", title: "Show the board on the map" } : { "aria-hidden": "true" }) }, el("i"));
    if (hasB) greenBtn.addEventListener("click", () => { st.showBoard = !st.showBoard; drawUD(); drawBoard(); });
    // the square picked: every lie it left, its attempts and how many got up and down
    const sel = st.udSel && U[st.udSel] ? st.udSel : null;
    const detail = sel ? (() => {
      const o = U[sel], tot = Object.entries(o).filter(([lie]) => !st.udOff.has(String(lie).toLowerCase())).map(([, a]) => a).reduce((t, a) => [t[0] + a[0], t[1] + a[1]], [0, 0]); // (update 557: without the lies left out)
      const x = el("button", { type: "button", class: "sh-pop-x", "aria-label": "Close" }, "\u2715"); x.addEventListener("click", () => { st.udSel = null; drawUD(); drawMisses(); });
      return el("div", { class: "sh-ud-det" }, [el("div", { class: "sh-pop-h" }, [el("strong", {}, `Missed ${sel.replace("-", " ").toLowerCase()}`), x]),
        el("p", { class: "small" }, tot[0] ? [el("strong", {}, `${Math.round((100 * tot[1]) / tot[0])}%`), ` got up and down: ${tot[1]} of ${tot[0]} ${tot[0] === 1 ? "miss" : "misses"}${st.udOff.size ? " (the lies left in)" : ""}`] : "Every lie is left out: tap one to put it back."),
        udTable(sel, ids)]); // (update 526: as the circle's popup: each lie in its colour, how the holes were scored, up & down)
    })() : null;
    udBox.hidden = false;
    const tog = hasB ? el("button", { type: "button", class: `link small sh-ud-tog${st.showBoard ? " on" : ""}` }, st.showBoard ? "Hide board" : "Show board") : null;
    tog?.addEventListener("click", () => { st.showBoard = !st.showBoard; drawUD(); drawBoard(); });
    // (update 498) the admin: maps an older version built (the up & down sides worked out the old way) say so
    const stale = isAdmin && meta.builtVersion !== BUILD_VERSION ? el("p", { class: "sh-ud-stale" }, meta.rawChunks ? "These maps were built by an older version. Press Rebuild maps on Upload Data \u203a Strategy Maps to rebuild them from the saved shots." : "No shots saved on the site for this course yet, so its maps can\u2019t be rebuilt: upload it once with the new course_upload.py (update 496), then press Rebuild maps on Upload Data \u203a Strategy Maps.") : null;
    mount(udBox, [el("span", { class: "sh-hl-k", title: "This pin \u00b7 missed within 30 yds \u00b7 italic: under 5 tries" }, ["Up & down by miss"]), // (update 526: no "Show board": the green in the middle does it)
      el("span", { class: "sh-tee-chips sh-ud3-grid" }, [cell("Long-Left"), cell("Long"), cell("Long-Right"), cell("Left"), greenBtn, cell("Right"), cell("Short-Left"), cell("Short"), cell("Short-Right")]), stale, detail]);
  }
  // (update 487) the past shots: only the leg of the shot picked (Shot 1: tee to where it finished), a score's trails from
  // the key (Birdie, Par …: tap to show only those, tap more to add, again to take away), one trail from a tap on it
  const trState = { hole: null, scores: new Set(), one: null };
  const legOf = (t, k, pin) => {
    const pts = t.shots.map((q) => [q[1], q[2], q[0]]);
    if (t.s != null && pin?.x != null) pts.push([pin.x, pin.y, Infinity]); // (the last shot went in)
    if (!k) return pts;
    const a = pts.findIndex((q) => q[2] === k);
    return a < 0 || a + 1 >= pts.length ? null : [pts[a], pts[a + 1]];
  };
  function drawTrails() {
    while (trSvg.firstChild) trSvg.removeChild(trSvg.firstChild);
    const show = st.showPast && isP() && who && size.w;
    trSvg.style.display = show ? "" : "none";
    trKey.hidden = !show;
    if (!show) return;
    if (trState.hole !== `${meta.id}|${st.hole}`) { trState.hole = `${meta.id}|${st.hole}`; trState.scores.clear(); trState.one = null; }
    const W = size.w, Hh = size.h, H = data.holes?.[st.hole], k = kOf(st.hole, par);
    const sc = (t) => Math.max(-2, Math.min(2, t.s ?? 0));
    const all = myTrails().map((t) => ({ t, leg: legOf(t, 0, H?.pins?.[t.p]) })).filter((x) => x.leg && x.leg.length > 1); // (update 494: the whole trail again)
    if (trState.one && !all.some((x) => x.t === trState.one)) trState.one = null;
    const shown = all.filter((x) => (trState.one ? x.t === trState.one : !trState.scores.size || trState.scores.has(sc(x.t))));
    // the key: each score with how many, a button that filters
    const counts = new Map(); for (const x of all) counts.set(sc(x.t), (counts.get(sc(x.t)) || 0) + 1);
    const chips = [-2, -1, 0, 1, 2].filter((v) => counts.get(v)).map((v) => {
      const on = !trState.one && (!trState.scores.size || trState.scores.has(v));
      const b = el("button", { type: "button", class: `sh-lg sh-lg-btn${on ? "" : " off"}`, "aria-pressed": String(trState.scores.has(v)), title: `Only the ${SC[String(v)].toLowerCase()}s (tap more to add)` }, [el("i", { style: `background:${scColor(v)}` }), `${SC[String(v)]} ${counts.get(v)}`]);
      b.addEventListener("click", () => { trState.one = null; if (trState.scores.has(v)) trState.scores.delete(v); else trState.scores.add(v); if (trState.scores.size === counts.size) trState.scores.clear(); pop.hidden = true; drawTrails(); });
      return b;
    });
    const filtered = trState.one || trState.scores.size;
    const allBtn = filtered ? el("button", { type: "button", class: "link small sh-lg-all" }, "Show all") : null;
    allBtn?.addEventListener("click", () => { trState.one = null; trState.scores.clear(); pop.hidden = true; drawTrails(); });
    mount(trKey, [el("span", { class: "muted small" }, "Past shots:"), ...chips, allBtn,
      null]);
    trSvg.setAttribute("viewBox", rot ? `0 0 ${Hh} ${W}` : `0 0 ${W} ${Hh}`);
    const g = sv("g", rot ? { transform: `translate(0 ${W}) rotate(-90)` } : {}); trSvg.appendChild(g);
    const r0 = Math.max(W, Hh) / 400;
    for (const { t, leg } of shown) {
      const d = leg.map((q, i) => `${i ? "L" : "M"}${q[0]} ${q[1]}`).join(" "), col = t.s === 0 ? "#ffffff" : scColor(t.s ?? 0), wide = trState.one === t;
      // (update 494) each trail a little see-through, so two on top of each other show darker
      const tg = sv("g", { opacity: wide || t.s === 0 ? 1 : 0.6 }); g.appendChild(tg); /* (update 510: par trails at full strength, so they read white) */
      tg.appendChild(sv("path", { d, fill: "none", stroke: "rgba(0,0,0,0.55)", "stroke-width": wide ? 6 : 4, "vector-effect": "non-scaling-stroke", "stroke-linejoin": "round" }));
      tg.appendChild(sv("path", { d, fill: "none", stroke: col, "stroke-width": wide ? 3.5 : 2, "vector-effect": "non-scaling-stroke", "stroke-linejoin": "round" }));
      for (const q of leg) if (Number.isFinite(q[2])) tg.appendChild(sv("circle", { cx: q[0], cy: q[1], r: r0, fill: col, stroke: "#111", "stroke-width": 1, "vector-effect": "non-scaling-stroke" }));
      const hit = sv("path", { d, fill: "none", stroke: "transparent", "stroke-width": 14, "vector-effect": "non-scaling-stroke", class: "sh-trail-hit" });
      // (update 503) its popup only on a tap or click on the trail itself (not on hover)
      // a tap: only this one (and its details); tapped again, all of them back
      hit.addEventListener("click", (e) => { e.stopPropagation(); trState.one = trState.one === t ? null : t; drawTrails(); if (trState.one) trailPop(t, e); else pop.hidden = true; });
      g.appendChild(hit);
    }
  }
  // (update 503) each shot's strokes gained, against this course's own field (as Course Insights): the expected strokes
  // from where it was played less those from where it finished (none once holed), less the shot itself
  const sgOf = (t, i) => {
    const E = data.insights?.sg?.E; if (!E) return null;
    const qs = t.shots, q = qs[i], k0 = eKey(q[3], dOf(q)); /* (update 537: true_distance when kept) */ if (k0 == null || E[k0] == null) return null;
    if (i + 1 < qs.length) { const k1 = eKey(qs[i + 1][3], dOf(qs[i + 1])); return k1 == null || E[k1] == null ? null : E[k0] - E[k1] - 1; }
    return t.s != null ? E[k0] - 1 : null;
  };
  function trailPop(t, e) {
    pop.classList.remove("sh-pop-radar", "sh-pop-spot"); pop.classList.add("sh-pop-trail");
    const sr = stage.getBoundingClientRect(), px = e.clientX - sr.left, py = e.clientY - sr.top;
    const x = el("button", { type: "button", class: "sh-pop-x", "aria-label": "Close" }, "\u2715"); x.addEventListener("click", () => { pop.hidden = true; pop.classList.remove("sh-pop-trail"); trState.one = null; drawTrails(); }); /* (update 510: closing it lets the trail go) */
    const pinName = (() => { const b = [...pinBar.querySelectorAll(".sh-pin")].find((q) => q.title === String(t.p)); return b ? b.textContent : String(t.p).replace(/[-_]+/g, " "); })();
    // (update 526) the file's true_distance (kept 8th) when it has it, else its distance
    const fmtD = (q) => { const dd = q[7] != null ? q[7] : q[4]; return dd == null ? "" : `${Math.round(dd)} ${q[3] === 4 ? "ft" : "yds"}`; };
    mount(pop, [el("div", { class: "sh-pop-h" }, [el("strong", { style: `color:${scText(t.s ?? 0)}` }, `${t.s != null ? `${scName(t.s)} (${par + t.s})` : "Unfinished"}`), x]),
      el("p", { class: "muted small" }, `${t.y ? `${t.y} \u00b7 ` : ""}Round ${t.r || "?"} \u00b7 ${pinName}`),
      el("ol", { class: "sh-tr-list" }, [...t.shots.map((q, i) => { const g = sgOf(t, i); return el("li", {}, [ /* (update 526: every step number white) */el("strong", {}, LIE_NAMES[q[3]] || "Shot"), ` ${fmtD(q)}`, q[5] != null ? el("span", { class: "muted" }, ` \u00b7 ${Number(q[5]).toFixed(0)} to hole out`) : null,
        g != null ? el("span", { class: `sh-tr-sg ${g > 0.005 ? "pos" : g < -0.005 ? "neg" : ""}` }, ` SG ${g > 0.005 ? "+" : g < -0.005 ? "\u2212" : ""}${Math.abs(g).toFixed(2)}`) : null]); }),]), t.s != null ? el("p", { class: "sh-tr-in" }, "\u2713 In the hole") : null]);
    pop.hidden = false; tapAt = null; dot.hidden = true;
    requestAnimationFrame(() => placePop(px, py));
  }
  const stockTxt = () => !stockOnly ? "" : stockOnly.drive?.stock ? ` Cal\u2019s targets use your stock yardages from What\u2019s in the Bag (Driver ${stockOnly.drive.stock} yds).` : " Cal\u2019s targets use your stock yardages from What\u2019s in the Bag (add a Driver yardage there to fit the tee shot to you).";
  async function loadWho() { whoLoading = !!who; const me0 = who; try { if (who && meta.rawChunks) await rawIndex().catch(() => null); /* (update 1523: the shots nearby, for their Avoid) */ await loadWho0(); } finally { if (who === me0) { whoLoading = false; paint(); } } }
  async function loadWho0() {
    ix = null; mineHere = null; trails = null; prof = null; stockOnly = null;
    if (!who) { whoLine.textContent = ""; paint(); return; }
    const me = who; whoLine.textContent = `Loading ${who.label}’s stats…`; paint();
    // (update 479) their own shots here first (they don't need a stats file)
    trails = await playerTrails(meta, me.key).catch(() => null);
    if (who !== me) return;
    /* (update 1333) you: Cal's targets from your stock yardages (What's in the Bag) straight away, rounds or not */
    stockOnly = await driveFor(null, me, null).catch(() => null); if (who !== me) return;
    prof = stockOnly;
    paint();
    try {
      const d = await Promise.race([playerData(me.key), new Promise((_, no) => setTimeout(() => no(new Error("slow")), 20000))]);
      if (who !== me) return;
      // (update 539) their level from the last 12 months only (none in that time: their latest 12 months of rounds)
      const dayMs = (rd) => Date.parse(String(rd.date || "").slice(0, 10)) || 0, YEAR = 365.25 * 864e5;
      const latest = Math.max(0, ...d.rounds.map(dayMs)), recentFrom = Date.now() - YEAR;
      const lvlRounds = d.rounds.filter((rd) => dayMs(rd) >= (latest >= recentFrom ? recentFrom : latest - YEAR));
      ix = lvlRounds.length ? skillIndex(lvlRounds) : null;
      prof = await playerProfile(d.rounds, ix, me.label).catch(() => null); if (who !== me) return; // (update 594; 1550: their driving distance from every round they have, their level still the last 12 months)
      prof = (await driveFor(prof, me, d).catch(() => prof)) || stockOnly; if (who !== me) return; /* (update 1276) "Me": the stock Driver too; the field's usual drive */
      mineHere = d.rounds.filter((rd) => sameCourse(rd.course, course.name));
      /* (update 1550) their drives on this course weight their range here: how much farther than their usual they hit it here,
         against how much farther the field hits it here than usual (all its par 4s and 5s) */
      if (prof?.drive && mineHere.length) { try { const { statRounds } = await import("../sg.js"), dv = (rs) => statRounds(rs, "drive").flatMap((rd) => rd.shots.map((o) => o.v)).filter((v) => v >= 150 && v <= 420), mean = (a) => a.reduce((t, v) => t + v, 0) / a.length;
        const here = dv(mineHere), all = dv(d.rounds);
        if (here.length && all.length) { const norm = prof.fieldDrive || TOUR_DRIVE, sh = [];
          for (const [hn, HH] of Object.entries(data.holes || {})) { if ((Number(HH.par || meta.par?.[hn - 1] || course.par?.[hn - 1]) || 4) < 4) continue; const rd0 = readFor(data.insights?.holes?.[hn]?.strategy, Object.keys(HH.pins || {})), f = rd0?.r ? fieldDriveHere(rd0.r) : null; if (f) sh.push(f - norm); }
          prof = { ...prof, course: { n: here.length, delta: mean(here) - mean(all), field: sh.length ? mean(sh) : null } }; } } catch (e) { console.warn(e); } }
      const sgR = mineHere.length ? mineHere.reduce((t, rd) => t + rd.shots.reduce((u, s) => u + s.sg, 0), 0) / mineHere.length : null;
      const link = el("button", { type: "button", class: "link" }, "Course History ›"); link.addEventListener("click", () => ctx.go({ name: "prepHistory", course }));
      // (update 461) one flat list (a list inside it is what made this say it couldn't load their stats)
      mount(whoLine, !d.rounds.length ? `No stats file for ${me.label} yet, so the zones show the field.${stockTxt()}` : [`Player view: the zones weighted by ${me.label}’s strokes gained from each distance and lie over ${latest >= recentFrom ? "the last 12 months" : "their latest 12 months of rounds"} (${lvlRounds.length} ${lvlRounds.length === 1 ? "round" : "rounds"}). `,
        ...(mineHere.length ? [`${mineHere.length} ${mineHere.length === 1 ? "round" : "rounds"} here (${sgR >= 0 ? "+" : "−"}${Math.abs(sgR).toFixed(2)} per round). `, link] : [`No rounds here in the stats yet.`])]);
    } catch (err) { console.error(err); whoLine.textContent = `Couldn’t load their stats, so the zones show the field.${stockTxt()}`; }
    paint();
  }
  ready = true;
  whoLoading = !!who;
  showHole();
  if (who) loadWho();
}
const RD = [[5, 48, 97], [33, 102, 172], [67, 147, 195], [146, 197, 222], [209, 229, 240], [247, 247, 247], [253, 219, 199], [244, 165, 130], [214, 96, 77], [178, 24, 43], [103, 0, 31]];
function rgbAt(t) { const x = Math.max(0, Math.min(1, t)) * (RD.length - 1), i = Math.min(RD.length - 2, Math.floor(x)), f = x - i; return RD[i].map((c, k) => Math.round(c + (RD[i + 1][k] - c) * f)).join(","); }
