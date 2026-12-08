/*
 * (update 461) Simulate Round on a course with Strategy Maps: the hole's own image in place of the strip down the hole.
 * The ball, the pin, the line between them and every shot so far are drawn on it; tap where the shot finished and the
 * distance, how far offline (from the line to the pin) and the lie (read from the image: fairway, rough, sand, green)
 * fill in. Tee shots show the whole hole; after that the picture closes in on the ball and the pin.
 * Yards on the image: from the scoring file (each zone's distance from the pin against its pixels from the pin).
 */
import { svgEl } from "../practice/scene.js";
import { el } from "../ui.js";
import { sameCourse } from "../sg.js";
import { readFor } from "../calRead.js"; // (update 1063: Cal's targets on the picture)

const cache = new Map(); // course name → Promise<{ meta, data } | null>
const imgs = new Map(); // `${id}|${hole}` → { url, w, h }
const lieMaps = new Map(); // `${id}|${hole}|${pin}` → { cls, lies, s, gw, gh } | null

/** The course's Strategy Maps, if it has them (loaded once). */
export function simHeat(name, id = null) {
  if (!name) return Promise.resolve(null);
  const ck = `${name}|${id || ""}`;
  if (!cache.has(ck)) cache.set(ck, (async () => {
    const { listHeatCourses, heatData, withMerges } = await import("../courseHeat.js");
    // (update 486) the round's own map (a course with two events has two), else the course's
    const list = (await listHeatCourses()).filter((c) => c.dataChunks);
    const meta = (id && list.find((c) => c.id === id)) || list.find((c) => sameCourse(c.name, name));
    if (!meta) return null;
    return { meta, data: withMerges(meta, await heatData(meta)) }; // (update 468: the admin's combined pins too)
  })().catch(() => null));
  return cache.get(ck);
}
/** Loads it, then calls back once (to draw the round again with the picture). */
export function readyFor(name, id, then) {
  if (typeof id === "function") { then = id; id = null; }
  const p = simHeat(name, id);
  if (p.__v !== undefined) return p.__v;
  p.then((v) => { p.__v = v; if (v) then(); });
  return undefined;
}

const lieOf = (s) => { const t = String(s || "").toLowerCase(); return /green/.test(t) && !/fringe/.test(t) ? "green" : /tee/.test(t) ? "tee" : /bunker|sand/.test(t) ? "bunker" : /fringe|fairway|fwy/.test(t) ? "fairway" : /rough|other|native|primary|intermediate/.test(t) ? "rough" : t; };
/** A hole's geometry on its image: the pin, the tee, and pixels a yard. */
function geoOf(heat, n, pinId) {
  const H = heat.data.holes?.[n], pin = H?.pins?.[pinId];
  if (!pin || pin.x == null) return null;
  const rows = pin.rows;
  const tees = rows.filter((r) => lieOf(r.lie) === "tee");
  const tee = tees.length ? { x: tees.reduce((t, r) => t + r.x, 0) / tees.length, y: tees.reduce((t, r) => t + r.y, 0) / tees.length } : (() => { const far = [...rows].sort((a, b) => Math.hypot(b.x - pin.x, b.y - pin.y) - Math.hypot(a.x - pin.x, a.y - pin.y))[0]; return far ? { x: far.x, y: far.y } : null; })();
  const ratios = rows.filter((r) => r.dist > 15 && lieOf(r.lie) !== "green").map((r) => Math.hypot(r.x - pin.x, r.y - pin.y) / r.dist).sort((a, b) => a - b);
  let ppy = ratios.length ? ratios[Math.floor(ratios.length / 2)] : null;
  if (!ppy && tee && H.yards) ppy = Math.hypot(tee.x - pin.x, tee.y - pin.y) / H.yards;
  if (!tee || !ppy) return null;
  return { pin: { x: pin.x, y: pin.y }, tee, ppy, rows };
}
/** The hole's pin for this round (one picked for each hole, kept with the round). */
function pinFor(s, heat, n, key = n) {
  const off = new Set(heat.meta.pinsOff || []); // (update 463: not the pins the admin deleted)
  const inMerge = new Set((heat.meta.pinMerges || []).filter((m) => String(m.hole) === String(n)).flatMap((m) => m.of));
  const pins = Object.keys(heat.data.holes?.[n]?.pins || {}).filter((p) => !off.has(`${n}|${p}`) && !inMerge.has(p));
  if (!pins.length) return null;
  s.simPins ||= {};
  if (!pins.includes(s.simPins[key])) s.simPins[key] = pins[Math.floor(Math.random() * pins.length)];
  return s.simPins[key];
}
/** Where the ball is after the shots so far (image pixels), from each shot's hit and offline along the line to the pin. */
function ballAt(g, shots) {
  let cur = { ...g.tee };
  for (const x of shots) {
    const r = x.result; if (!r) break;
    if (r.lie === "Holed") { cur = { ...g.pin }; continue; }
    if (r.penalty === "ob") continue;
    // (update 468) along the line to where they aimed (tapped first), else to the pin
    const to = x.imgAim && x.unit !== "ft" ? x.imgAim : g.pin;
    const dx = to.x - cur.x, dy = to.y - cur.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    const k = (x.unit === "ft" ? 1 / 3 : 1) * g.ppy;
    if (r.penalty || r.hit == null) { const px = g.pin.x - cur.x, py = g.pin.y - cur.y, pd = Math.hypot(px, py) || 1, left = (r.unit === "ft" ? r.dist / 3 : r.dist) * g.ppy; cur = { x: g.pin.x - (px / pd) * left, y: g.pin.y - (py / pd) * left }; continue; }
    const h = r.hit * k, off = (r.off || 0) * k;
    cur = { x: cur.x + ux * h - uy * off, y: cur.y + uy * h + ux * off }; // (right of the line: + off)
  }
  return cur;
}
async function imageOf(heat, n) {
  const k = `${heat.meta.id}|${n}`;
  if (!imgs.has(k)) {
    const { heatImage } = await import("../courseHeat.js");
    const url = await heatImage(heat.meta, n); const hm = heat.meta.holes?.[n];
    imgs.set(k, url && hm ? { url, w: hm.w, h: hm.h } : null);
  }
  return imgs.get(k);
}
/** The lie under a pixel (from the image, as Strategy Maps reads it), or null. */
async function lieAt(heat, n, pinId, x, y, im) {
  const k = `${heat.meta.id}|${n}|${pinId}`;
  if (!lieMaps.has(k)) {
    const { zonesOf, keyZones, buildOverlay } = await import("../courseHeat.js");
    const img = new Image(); img.src = im.url; await img.decode().catch(() => {});
    const Z = zonesOf(heat.data.holes[n].pins[pinId], heat.data.holes[n].par || 4); keyZones(Z);
    const { learnOf } = await import("../courseHeat.js");
    const ov = buildOverlay(img.naturalWidth ? img : null, Z, { W: im.w, H: im.h, par: 4, mode: "score", res: 1200, learn: learnOf(heat.data.holes[n]) });
    lieMaps.set(k, ov.map ? { ...ov.map, s: ov.s, gw: ov.gw, gh: ov.gh } : null);
  }
  const m = lieMaps.get(k); if (!m) return null;
  const i = Math.round(x * m.s), j = Math.round(y * m.s);
  if (i < 0 || j < 0 || i >= m.gw || j >= m.gh) return null;
  const c = m.cls[j * m.gw + i];
  return c >= 0 ? m.lies[c] : null;
}
const CHIP = { fairway: "Fairway", rough: "Rough", bunker: "Bunker", green: "Green" };

/* (update 1063) the default aim off the tee (par 4s and 5s): the middle of the fairway at the median drive on this hole
   (from where tee shots finished to this pin; else every fairway spot on the hole). Else null (aim at the pin). */
function teeAim(g, P, par, yards) {
  if (!P || par < 4) return null;
  const dOf = (r) => Math.hypot(r.x - g.tee.x, r.y - g.tee.y) / g.ppy, full = Math.hypot(g.pin.x - g.tee.x, g.pin.y - g.tee.y) / g.ppy;
  const drives = (P.byShot?.[1] || []).filter((r) => r.x != null && lieOf(r.lie) !== "tee" && dOf(r) > 120);
  let med = null;
  if (drives.length) { const L = drives.map((r) => [dOf(r), r.n || 1]).sort((a, b) => a[0] - b[0]), tot = L.reduce((t, x) => t + x[1], 0); let c = 0; for (const [d, w] of L) { c += w; if (c >= tot / 2) { med = d; break; } } }
  if (med == null) med = Math.min(285, full * 0.65);
  med = Math.min(med, full - 25);
  if (med < 120) return null;
  const fw = (P.byShot?.[1] || P.rows || []).filter((r) => r.x != null && lieOf(r.lie) === "fairway");
  let band = fw.filter((r) => Math.abs(dOf(r) - med) <= 12);
  if (band.length < 3) band = fw.filter((r) => Math.abs(dOf(r) - med) <= 25);
  const ux0 = (g.pin.x - g.tee.x) / (full * g.ppy), uy0 = (g.pin.y - g.tee.y) / (full * g.ppy);
  if (!band.length) return { x: g.tee.x + ux0 * med * g.ppy, y: g.tee.y + uy0 * med * g.ppy };
  // the line from the tee through the middle of those spots; across it, halfway between the fairway's edges
  const mx = band.reduce((t, r) => t + r.x, 0) / band.length, my = band.reduce((t, r) => t + r.y, 0) / band.length;
  const dd = Math.hypot(mx - g.tee.x, my - g.tee.y) || 1, ux = (mx - g.tee.x) / dd, uy = (my - g.tee.y) / dd;
  const lat = band.map((r) => -(r.x - g.tee.x) * uy + (r.y - g.tee.y) * ux).sort((a, b) => a - b), q = (f) => lat[Math.min(lat.length - 1, Math.max(0, Math.round(f * (lat.length - 1))))];
  const mid = (q(0.05) + q(0.95)) / 2, along = med * g.ppy;
  return { x: g.tee.x + ux * along - uy * mid, y: g.tee.y + uy * along + ux * mid };
}
/* (update 1063) Cal's targets for this shot (as Strategy Maps shows them): the tee shot, its aim and what to avoid; after
   that, the misses (a par 5's 2nd: the lay-up spot too) */
const CAL_TONE = { good: ["#a3e635", "rgba(163,230,53,0.10)"], ok: ["#ffd60a", "rgba(255,214,10,0.10)"], bad: ["#ff453a", "rgba(255,69,58,0.10)"], layup: ["#bf5af2", "rgba(191,90,242,0.12)"] };
const CAL_NAME = { tee: { good: "Aim", bad: "Avoid" }, miss: { good: "Best miss", ok: "2nd best miss", bad: "Worst miss" }, layup: { good: "Lay-up spot" } };
function calTips(heat, n, ids, k, par) {
  const read = readFor(heat.data.insights?.holes?.[n]?.strategy, ids);
  const teeTip = (it) => it.k === "tee" || (it.k === "surprise" && /^Surprise: drives/.test(it.t));
  return (read?.r?.items || []).filter((it) => it.at?.length && (k === 1 && par >= 4 ? teeTip(it) : it.k === "layup" ? par >= 5 && k === 2 : !teeTip(it)));
}
const smooth = (P) => { const m = P.length, q = (i) => P[(i + m) % m]; let d = `M${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}`;
  for (let i = 0; i < m; i++) { const p0 = q(i - 1), p1 = q(i), p2 = q(i + 1), p3 = q(i + 2);
    d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`; }
  return `${d} Z`; };
/* (update 1063) the Heatmap and Cal's targets switches, remembered on this device */
const SHOW_KEY = "ta.sim.show";
const showGet = () => { try { return JSON.parse(localStorage.getItem(SHOW_KEY) || "{}") || {}; } catch { return {}; } };
const showSet = (o) => { try { localStorage.setItem(SHOW_KEY, JSON.stringify(o)); } catch { /* (not kept) */ } };

/**
 * The picture for this shot, or null when the course has no Strategy Maps (or not for this hole). getEntry: the shot's
 * entry panel (its __place(hit, off) and __setLie(lie)).
 */
/* (update 522) opts.n: the hole's number on that course (a random course of your own holes: hole 3 of the round can be
   hole 12 of a course); opts.overlay: its scoring heatmap over the picture, as Strategy Maps shows it */
const overlays = new Map(); // `${id}|${hole}|${pin}` → Promise<data URL | null> (a few kept)
async function heatOverlay(heat, n, pinId, im) {
  const k = `${heat.meta.id}|${n}|${pinId}`;
  if (!overlays.has(k)) {
    if (overlays.size > 6) overlays.delete(overlays.keys().next().value);
    overlays.set(k, (async () => {
      const { zonesOf, keyZones, buildOverlay, learnOf } = await import("../courseHeat.js");
      const img = new Image(); img.src = im.url; await img.decode().catch(() => {});
      const H = heat.data.holes[n], Z = zonesOf(H.pins[pinId], H.par || 4); keyZones(Z);
      const ov = buildOverlay(img.naturalWidth ? img : null, Z, { W: im.w, H: im.h, par: H.par || 4, mode: "score", res: 1000, learn: learnOf(H), learnKey: `${heat.meta.id}|${n}` });
      const url = ov?.canvas?.width ? ov.canvas.toDataURL("image/png") : null;
      if (ov?.canvas) { ov.canvas.width = 0; ov.canvas.height = 0; } // (the picture's memory back)
      return url;
    })().catch(() => null));
  }
  return overlays.get(k);
}
export function simImage(ctx, s, hole, shot, getEntry, heat, opts = {}) {
  if (!heat) return null;
  const n = opts.n ?? hole.n, pinId = pinFor(s, heat, n, opts.n != null ? `${heat.meta.id}|${n}|${hole.n}` : n), g = pinId ? geoOf(heat, n, pinId) : null, hm = heat.meta.holes?.[n];
  if (!g || !hm) return null;
  const idx = hole.shots.indexOf(shot), before = hole.shots.slice(0, idx < 0 ? hole.shots.length : idx);
  const ball = ballAt(g, before);
  const putt = shot.unit === "ft", tee = before.length === 0;
  // the view: the whole hole off the tee; else the ball and the pin, with room around them
  const W = hm.w, H = hm.h;
  let vb;
  if (tee) vb = [0, 0, W, H];
  else {
    const pad = Math.max(putt ? 18 : 40, Math.hypot(g.pin.x - ball.x, g.pin.y - ball.y) * 0.45) + g.ppy * (putt ? 4 : 12);
    const x0 = Math.min(ball.x, g.pin.x) - pad, x1 = Math.max(ball.x, g.pin.x) + pad, y0 = Math.min(ball.y, g.pin.y) - pad, y1 = Math.max(ball.y, g.pin.y) + pad;
    let w = x1 - x0, h = y1 - y0; const ar = W / H; // (the image's own shape, so it isn't stretched)
    if (w / h < ar) { const nw = h * ar; vb = [x0 - (nw - w) / 2, y0, nw, h]; } else { const nh = w / ar; vb = [x0, y0 - (nh - h) / 2, w, nh]; }
    vb[2] = Math.min(vb[2], W); vb[3] = Math.min(vb[3], H); vb[0] = Math.max(0, Math.min(W - vb[2], vb[0])); vb[1] = Math.max(0, Math.min(H - vb[3], vb[1]));
  }
  // a wide view on a phone: turned upright, tee at the bottom (image (x, y) shows at (y, −x))
  const rot = matchMedia("(max-width: 600px)").matches && vb[2] > vb[3] * 1.15;
  const svg = svgEl("svg", { viewBox: (rot ? [vb[1], -(vb[0] + vb[2]), vb[3], vb[2]] : vb).join(" "), class: "pr-svg pr-himg", role: "img", "aria-label": `Hole ${n}: tap where your shot finished` });
  const root = svgEl("g", rot ? { transform: "rotate(-90)" } : {});
  svg.appendChild(root);
  const image = svgEl("image", { x: 0, y: 0, width: W, height: H, preserveAspectRatio: "none" });
  root.appendChild(image);
  // (update 1063) the heatmap and Cal's targets, each switched on or off (remembered; the heatmap's default as before)
  const show = { heat: !!opts.overlay, cal: false, ...showGet() };
  const heatImg = svgEl("image", { x: 0, y: 0, width: W, height: H, preserveAspectRatio: "none", opacity: 0.8, visibility: show.heat ? "visible" : "hidden" });
  root.appendChild(heatImg);
  let heatAsked = false;
  const loadHeat = () => { if (heatAsked || !pinId) return; heatAsked = true; imageOf(heat, n).then((im) => { if (im) heatOverlay(heat, n, pinId, im).then((url) => { if (url) heatImg.setAttribute("href", url); }); }); };
  imageOf(heat, n).then((im) => { if (!im) return; image.setAttribute("href", im.url); if (show.heat) loadHeat(); });
  const u = (rot ? vb[3] : vb[2]) / 300; // (a size that looks the same however close the view)
  const par = heat.data.holes?.[n]?.par || 4, P = heat.data.holes?.[n]?.pins?.[pinId];
  const tips = putt ? [] : calTips(heat, n, P?.merged || [pinId], before.length + 1, par);
  const calG = svgEl("g", { visibility: show.cal ? "visible" : "hidden", "pointer-events": "none" });
  const calKey = [];
  { const seen = new Map();
    for (const it of tips) for (const a of it.at) {
      const [x, y, r, tone, hull] = a, [c, f] = CAL_TONE[it.k === "layup" ? "layup" : tone] || CAL_TONE.ok;
      const shape = (at) => (hull?.length >= 3 ? svgEl("path", { d: smooth(hull), ...at }) : svgEl("circle", { cx: x, cy: y, r, ...at }));
      calG.appendChild(shape({ fill: f, stroke: "#000", "stroke-opacity": 0.35, "stroke-width": u * 1.4, "stroke-dasharray": `${u * 3} ${u * 2.2}` }));
      calG.appendChild(shape({ fill: "none", stroke: c, "stroke-width": u * 0.75, "stroke-dasharray": `${u * 3} ${u * 2.2}` }));
      const nm = CAL_NAME[it.k]?.[tone] || (it.h && it.h !== "Surprise" ? it.h : null); if (nm && !seen.has(nm)) seen.set(nm, c);
    }
    for (const [nm, c] of seen) calKey.push(el("span", {}, [el("i", { style: `border-color:${c}` }), nm]));
  }
  root.appendChild(calG);
  // the shots so far, the line to the pin, the ball and the pin
  let cur = { ...g.tee };
  before.forEach((x, i) => { const nx = ballAt(g, before.slice(0, i + 1)); root.appendChild(svgEl("line", { x1: cur.x, y1: cur.y, x2: nx.x, y2: nx.y, stroke: "#fff", "stroke-width": u * 0.9, opacity: 0.85 })); root.appendChild(svgEl("circle", { cx: nx.x, cy: nx.y, r: u * 1.6, fill: "#fff", stroke: "#111", "stroke-width": u * 0.4 })); cur = nx; });
  // (update 468) where they aim: tapped first (the pin until then, for a putt always), then where it finished
  // (update 505: no dashed line from the ball to the pin)
  const aimLine = svgEl("line", { x1: ball.x, y1: ball.y, stroke: "#d4b483", "stroke-width": u * 0.8, "stroke-dasharray": `${u * 3} ${u * 2}`, visibility: "hidden" });
  const aimMark = svgEl("g", { visibility: "hidden", class: "pr-aim-mark" }, [svgEl("circle", { r: u * 6, fill: "transparent" }), svgEl("circle", { r: u * 3.2, fill: "none", stroke: "#d4b483", "stroke-width": u * 0.8 }), svgEl("circle", { r: u * 0.9, fill: "#d4b483" })]); // (update 505: a wider grip, to drag it)
  root.appendChild(aimLine);
  const s5 = u * 3;
  root.appendChild(svgEl("path", { d: `M${g.pin.x} ${g.pin.y - s5}L${g.pin.x + s5} ${g.pin.y}L${g.pin.x} ${g.pin.y + s5}L${g.pin.x - s5} ${g.pin.y}Z`, fill: "#ffd60a", stroke: "#111", "stroke-width": u * 0.5 }));
  root.appendChild(aimMark);
  root.appendChild(svgEl("circle", { cx: ball.x, cy: ball.y, r: u * 2.4, fill: "#fff", stroke: "#111", "stroke-width": u * 0.7 }));
  const mark = svgEl("circle", { r: u * 2.6, fill: "#ff453a", stroke: "#fff", "stroke-width": u * 0.7, visibility: "hidden" });
  root.appendChild(mark);
  const caption = el("p", { class: "muted small pr-target" });
  const moveAim = el("button", { type: "button", class: "link small", hidden: true }, "Move aim");
  // (update 1063) a starting aim: off the tee of a par 4 or 5, the middle of the fairway at the median drive here; else the pin
  if (!putt && !shot.imgAim) shot.imgAim = (tee && teeAim(g, P, par, heat.data.holes?.[n]?.yards)) || { ...g.pin };
  const aimOf = () => (putt ? g.pin : shot.imgAim || null);
  const showAim = () => {
    const a = aimOf();
    if (a && !putt) { aimLine.setAttribute("x2", a.x); aimLine.setAttribute("y2", a.y); aimLine.setAttribute("visibility", "visible"); aimMark.setAttribute("transform", `translate(${a.x} ${a.y})`); aimMark.setAttribute("visibility", "visible"); }
    else { aimLine.setAttribute("visibility", "hidden"); aimMark.setAttribute("visibility", "hidden"); }
    moveAim.hidden = putt || !shot.imgAim;
    const yd = a ? Math.round(Math.hypot(a.x - ball.x, a.y - ball.y) / g.ppy) : null;
    caption.textContent = putt ? "Tap where the putt finished." : !a ? "First tap where you’re aiming." : `Aiming ${yd} yds (gold; drag it or tap Move aim to change). Tap where the shot finished: the distance, offline from your aim line and the lie fill in.`;
  };
  let aiming = false; // (update 1063: there's always an aim to start from)
  moveAim.addEventListener("click", () => { aiming = true; caption.textContent = "Tap where you’re aiming."; });
  showAim();
  // a tap: the aim first; then where it finished. Hit: along the aim line; offline: off it (right is plus); what's left:
  // from there to the pin, on the image; the lie from the image
  // (update 505) the aim, once placed, dragged to a new spot (press on the gold ring and move)
  const imgPt = (e) => { const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; const m = root.getScreenCTM(); return m ? pt.matrixTransform(m.inverse()) : null; };
  let drag = null, skipClick = false;
  aimMark.addEventListener("pointerdown", (e) => { if (putt || !shot.imgAim) return; drag = { moved: false }; e.preventDefault(); e.stopPropagation(); try { aimMark.setPointerCapture(e.pointerId); } catch { /* */ } });
  aimMark.addEventListener("pointermove", (e) => { if (!drag) return; const p = imgPt(e); if (!p) return; drag.moved = true; shot.imgAim = { x: p.x, y: p.y }; showAim(); });
  const endDrag = () => { if (!drag) return; if (drag.moved) { skipClick = true; ctx?.save?.(s); getEntry()?.__update?.(); setTimeout(() => { skipClick = false; }, 0); } drag = null; };
  aimMark.addEventListener("pointerup", endDrag); aimMark.addEventListener("pointercancel", endDrag);
  svg.addEventListener("click", async (e) => {
    if (skipClick) { skipClick = false; return; }
    const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const m = root.getScreenCTM(); if (!m) return; // (the image's own pixels, turned or not)
    const p = pt.matrixTransform(m.inverse());
    if (aiming) { shot.imgAim = { x: p.x, y: p.y }; aiming = false; ctx?.save?.(s); showAim(); getEntry()?.__update?.(); return; }
    const a = aimOf(); if (!a) return;
    mark.setAttribute("cx", p.x); mark.setAttribute("cy", p.y); mark.setAttribute("visibility", "visible");
    const dx = a.x - ball.x, dy = a.y - ball.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    const vx = p.x - ball.x, vy = p.y - ball.y, k = putt ? g.ppy / 3 : g.ppy;
    const along = (vx * ux + vy * uy) / k, off = (-vx * uy + vy * ux) / k;
    const left = Math.hypot(g.pin.x - p.x, g.pin.y - p.y) / g.ppy;
    const entry = getEntry();
    if (!putt) { const im = imgs.get(`${heat.meta.id}|${n}`); const L = im ? await lieAt(heat, n, pinId, p.x, p.y, im).catch((err) => { console.warn("lie", err); return null; }) : null; if (L && CHIP[L]) entry?.__setLie?.(CHIP[L]); }
    entry?.__place?.(Math.max(0.1, along), off, putt ? null : left);
  });
  // (update 1063) the switches: the heatmap, Cal's targets (with their key when on)
  const keyBox = el("div", { class: "pr-cal-key", hidden: !show.cal || !calKey.length }, calKey);
  const tog = (k, label, apply) => { const b = el("button", { type: "button", class: "pr-tog", "aria-pressed": String(!!show[k]) }, label);
    b.addEventListener("click", (e) => { e.stopPropagation(); show[k] = !show[k]; showSet({ heat: show.heat, cal: show.cal }); b.setAttribute("aria-pressed", String(show[k])); apply(show[k]); }); return b; };
  const tHeat = tog("heat", "Heatmap", (on) => { heatImg.setAttribute("visibility", on ? "visible" : "hidden"); if (on) loadHeat(); });
  const tCal = tog("cal", tips.length ? "Cal’s targets" : "Cal’s targets (none for this shot)", (on) => { calG.setAttribute("visibility", on ? "visible" : "hidden"); keyBox.hidden = !on || !calKey.length; });
  return el("div", { class: "pr-himg-box" }, [el("div", { class: "pr-togs" }, [tHeat, tCal]), svg, keyBox, el("div", { class: "pr-himg-cap" }, [caption, moveAim])]);
}

/* (update 1251) for the new Simulate Round (simRound.js): the hole's geometry, picture, lies and Cal's tips, and the
   hole's shots drawn on its picture when it's done */
export { geoOf, imageOf, lieAt, calTips, ballAt, pinFor, CAL_TONE, smooth };
export function holeTrail(s, hole, heat, opts = {}) {
  if (!heat) return null;
  const n = opts.n ?? hole.n, pinId = s.simPins?.[opts.n != null ? `${heat.meta.id}|${n}|${hole.n}` : n], g = pinId ? geoOf(heat, n, pinId) : null, hm = heat.meta.holes?.[n];
  if (!g || !hm) return null;
  const pts = [{ ...g.tee }]; hole.shots.forEach((_, i) => pts.push(ballAt(g, hole.shots.slice(0, i + 1))));
  const xs = [...pts.map((p) => p.x), g.pin.x], ys = [...pts.map((p) => p.y), g.pin.y], pad = 22 * g.ppy;
  let x0 = Math.max(0, Math.min(...xs) - pad), y0 = Math.max(0, Math.min(...ys) - pad), x1 = Math.min(hm.w, Math.max(...xs) + pad), y1 = Math.min(hm.h, Math.max(...ys) + pad);
  const rot = matchMedia("(max-width: 600px)").matches && x1 - x0 > (y1 - y0) * 1.15;
  const vb = [x0, y0, x1 - x0, y1 - y0], u = Math.max(vb[2], vb[3]) / 300;
  const svg = svgEl("svg", { viewBox: (rot ? [vb[1], -(vb[0] + vb[2]), vb[3], vb[2]] : vb).join(" "), class: "pr-svg sx-trail-svg", role: "img", "aria-label": `Hole ${n}, every shot` });
  const root = svgEl("g", rot ? { transform: "rotate(-90)" } : {}); svg.appendChild(root);
  const image = svgEl("image", { x: 0, y: 0, width: hm.w, height: hm.h, preserveAspectRatio: "none" }); root.appendChild(image);
  imageOf(heat, n).then((im) => { if (im) image.setAttribute("href", im.url); });
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    root.appendChild(svgEl("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: "#000", "stroke-opacity": 0.45, "stroke-width": u * 2.2, "stroke-linecap": "round" }));
    root.appendChild(svgEl("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, pathLength: 1, stroke: "#fff", "stroke-width": u * 1.1, "stroke-linecap": "round", class: "sx-trail-seg", style: `animation-delay:${(i - 1) * 0.35}s` }));
  }
  const s5 = u * 3.4;
  root.appendChild(svgEl("path", { d: `M${g.pin.x} ${g.pin.y - s5}L${g.pin.x + s5} ${g.pin.y}L${g.pin.x} ${g.pin.y + s5}L${g.pin.x - s5} ${g.pin.y}Z`, fill: "#ffd60a", stroke: "#111", "stroke-width": u * 0.5 }));
  pts.forEach((p, i) => { if (!i) return; const c = svgEl("g", { class: "sx-trail-dot", style: `animation-delay:${i * 0.35}s` }, [svgEl("circle", { cx: p.x, cy: p.y, r: u * 3.2, fill: "#fff", stroke: "#111", "stroke-width": u * 0.5 }), svgEl("text", { x: p.x, y: p.y + u * 1.25, "text-anchor": "middle", "font-size": u * 3.6, "font-weight": 700, fill: "#111" }, [String(i)])]); root.appendChild(c); });
  return el("div", { class: "sx-trail" }, svg);
}
export const lieMapOf = (heat, n, pinId) => lieMaps.get(`${heat.meta.id}|${n}|${pinId}`) || null;
