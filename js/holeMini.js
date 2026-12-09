// (update 1321) A small upright picture of the hole you're on (tee at the bottom, the pin at the top) for Data Entry, on
// courses with strategy maps, with Cal's targets for shots 1 and 2. (update 1322: no heatmap)
import { el, mount } from "./ui.js";
import { sameCourse, courseKey } from "./sg.js";
import { listHeatCourses, heatData, withMerges, heatImage, holeTees, pinsOn, pinLabel } from "./courseHeat.js";
import { readFor } from "./calRead.js";

const TONE = { good: "#a3e635", ok: "#ffd60a", bad: "#ff453a", layup: "#bf5af2" };
const NAME = { tee: { good: "Aim", bad: "Avoid" }, miss: { good: "Best miss", ok: "2nd best miss", bad: "Worst miss" }, layup: { good: "Lay-up spot" } };
// (update 1323) a target in a few words, from Cal's tip: "Aim for the right of the fairway around 290 yds off the tee (4.02, 30 samples)." → "Right of the fairway around 290 yds off the tee"
const brief = (t) => { let x = String(t || "").replace(/^(Approach|Surprise): /, "").replace(/\s*\([^)]*\)/g, "")
    .replace(/^(Aim for|Stay out of|If you miss the green, miss|Worst:|Second best:|Laying up,|Off the tee,)\s*/i, "").split(/[:;.](\s|$)/)[0].trim();
  if (x.length > 60) x = `${x.slice(0, 58).replace(/\s+\S*$/, "")}\u2026`;
  return x ? x[0].toUpperCase() + x.slice(1) : ""; };
const pinPick = new Map(); // course|hole → the pin picked
const imgMemo = new Map();

/** The strategy-map course for a round's course name (with a picture of this hole), or null. */
export async function heatMetaFor(course, n) {
  if (!course) return null;
  const list = await listHeatCourses().catch(() => []);
  const has = (m) => !!m?.holes?.[String(n)]?.chunks;
  const k = courseKey(course), words = (x) => new Set(courseKey(x).split(" ").filter(Boolean));
  const all = (a, b) => [...a].every((w) => b.has(w)), wk = words(course);
  // (update 1322) the same name, else alike, else every word of one in the other ("Torrey Pines South" and "Torrey Pines Golf Course (South)")
  const m = list.find((x) => has(x) && courseKey(x.name) === k) || list.find((x) => has(x) && sameCourse(x.name, course))
    || list.find((x) => { const wm = words(x.name); return has(x) && wm.size >= 2 && wk.size >= 2 && (all(wm, wk) || all(wk, wm)); }) || null;
  if (!m) console.warn("hole map: no course pictures for", course, list.filter((x) => x.holes).map((x) => x.name));
  return m;
}

const loadImg = (src) => { if (!imgMemo.has(src)) { if (imgMemo.size > 4) imgMemo.clear();
  imgMemo.set(src, new Promise((res, rej) => { const i = new Image(); i.decoding = "async"; i.onload = () => res(i); i.onerror = rej; i.src = src; })); }
  return imgMemo.get(src); };

/**
 * The hole's picture as an element (or null when the course has none): { course, n, par, shot } where shot is the stroke
 * you're on. Its pin can be changed with the menu under it (remembered for the visit).
 */
/** (update 1326) does a course have the tour's hole pictures and Cal's targets (the strategy maps' data)? */
export async function courseHasTargets(course) {
  if (!course) return false;
  const list = await listHeatCourses().catch(() => []);
  const k = courseKey(course), ok = (m) => m?.dataChunks && Object.values(m.holes || {}).some((h) => h?.chunks);
  return list.some((m) => ok(m) && (courseKey(m.name) === k || sameCourse(m.name, course)));
}
export async function holeMini({ course, n, par, shot = 1, width = 160, targets = true }) { // (update 1326) targets: false: the picture alone
  const meta = await heatMetaFor(course, n);
  if (!meta) return null;
  // (update 1322) the picture first; the shots and Cal's targets only if they load (the picture shows either way)
  const src = await heatImage(meta, n);
  if (!src) return null;
  const img = await loadImg(src);
  let data = { holes: {} }, why = null;
  try { data = withMerges(meta, await heatData(meta)); } catch (err) { console.warn("hole map data", err); why = `Cal\u2019s targets couldn\u2019t load (${err?.code || err?.message || err})`; }
  const H = data.holes?.[n] || data.holes?.[String(n)] || { pins: {} };
  const W = meta.holes[String(n)].w || img.naturalWidth, Hh = meta.holes[String(n)].h || img.naturalHeight;
  const parN = Number(par) || H.par || meta.par?.[n - 1] || 4;
  let pins = []; try { pins = pinsOn(meta, data, n).filter((p) => H.pins?.[p]?.x != null); } catch { /* */ }
  const sk = `${meta.id}|${n}`;
  let pid = pinPick.get(sk);
  if (!pins.includes(pid)) pid = [...pins].sort((a, b) => (H.pins[b].rows?.length || 0) - (H.pins[a].rows?.length || 0))[0] || null;

  const box = el("div", { class: "hole-mini" });
  const draw = () => { try { paint(); } catch (err) { console.warn("hole map", err); why = why || `Cal\u2019s targets couldn\u2019t be drawn (${err?.message || err})`; paint(true); } };
  const paint = (bare = false) => {
    const P = !bare && pid ? H.pins[pid] : null;
    // (update 1322) Cal's targets for shots 1 and 2 together (a par 3: the approach; the lay-up spot on a par 5)
    const teeTip = (it) => it.k === "tee" || (it.k === "surprise" && /^Surprise: drives/.test(it.t));
    const keep = (it) => (parN <= 3 ? !teeTip(it) : it.k === "layup" ? parN >= 5 : true);
    const read = P && !bare && targets ? readFor(data.insights?.holes?.[n]?.strategy, P.merged || [pid]) : null;
    const items = (read?.r?.items || []).filter(keep).filter((it) => it.at?.length);
    // turned so the tee is at the bottom and the pin at the top
    const T = bare ? null : holeTees(data, n)[0];
    const ang = T && P ? -Math.PI / 2 - Math.atan2(P.y - T[1], P.x - T[0]) : W > Hh ? -Math.PI / 2 : 0; // (no tee or pin: a wide picture stood on its end)
    const o = T || (P ? [P.x, P.y] : [W / 2, Hh / 2]), c = Math.cos(ang), s = Math.sin(ang);
    const rot = (x, y) => [(x - o[0]) * c - (y - o[1]) * s, (x - o[0]) * s + (y - o[1]) * c];
    const pts = []; if (T) pts.push(T); if (P) pts.push([P.x, P.y]);
    const xs = [], ys = [];
    if (!bare) for (const q of Object.values(H.pins || {})) for (const r of q?.rows || []) if (Number.isFinite(r.x) && Number.isFinite(r.y)) { const [a, b] = rot(r.x, r.y); xs.push(a); ys.push(b); }
    for (const it of items) for (const [x, y, r] of it.at) { pts.push([x - r, y]); pts.push([x + r, y]); pts.push([x, y - r]); pts.push([x, y + r]); }
    let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    if (xs.length >= 20) { xs.sort((a, b) => a - b); ys.sort((a, b) => a - b); const q = (a, f) => a[Math.round(f * (a.length - 1))];
      lo = [q(xs, 0.01), q(ys, 0.01)]; hi = [q(xs, 0.99), q(ys, 0.99)]; }
    for (const [x, y] of pts) { const [a, b] = rot(x, y); lo = [Math.min(lo[0], a), Math.min(lo[1], b)]; hi = [Math.max(hi[0], a), Math.max(hi[1], b)]; }
    if (!Number.isFinite(lo[0])) { for (const [x, y] of [[0, 0], [W, 0], [0, Hh], [W, Hh]]) { const [a, b] = rot(x, y); lo = [Math.min(lo[0], a), Math.min(lo[1], b)]; hi = [Math.max(hi[0], a), Math.max(hi[1], b)]; } }
    const pad = Math.max(20, 0.06 * (hi[1] - lo[1]));
    lo = [lo[0] - pad, lo[1] - pad]; hi = [hi[0] + pad, hi[1] + pad];
    // an upright shape: between 1.5 and 3 times as tall as it is wide (widened or lengthened about its middle)
    let bw = hi[0] - lo[0], bh = hi[1] - lo[1];
    if (bh / bw > 3) { const m = (lo[0] + hi[0]) / 2; bw = bh / 3; lo[0] = m - bw / 2; hi[0] = m + bw / 2; }
    if (bh / bw < 1.5) { const m = (lo[1] + hi[1]) / 2; bh = bw * 1.5; lo[1] = m - bh / 2; hi[1] = m + bh / 2; }
    const dpr = Math.min(2, window.devicePixelRatio || 1), cw = Math.round(width * dpr), sc = cw / bw, ch = Math.round(bh * sc);
    const cv = el("canvas", { class: "hole-mini-cv", width: cw, height: ch, role: "img", "aria-label": `Hole ${n} map` });
    cv.style.aspectRatio = `${cw} / ${ch}`;
    const g = cv.getContext("2d");
    g.fillStyle = "#0b0d0c"; g.fillRect(0, 0, cw, ch);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
    g.save(); g.scale(sc, sc); g.translate(-lo[0], -lo[1]); g.rotate(ang); g.translate(-o[0], -o[1]);
    g.drawImage(img, 0, 0, W, Hh);
    // Cal's circles (or the outline round where those shots finished), dashed, a dark edge under each
    const smooth = (Q) => { const m = Q.length, q = (i) => Q[(i + m) % m]; g.moveTo(Q[0][0], Q[0][1]);
      for (let i = 0; i < m; i++) { const p0 = q(i - 1), p1 = q(i), p2 = q(i + 1), p3 = q(i + 2);
        g.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]); } g.closePath(); };
    const seen = new Map();
    for (const it of items) for (const [x, y, r, tone, hull] of it.at) {
      const col = TONE[it.k === "layup" ? "layup" : tone] || TONE.ok;
      g.beginPath(); if (hull?.length >= 3) smooth(hull); else g.arc(x, y, r, 0, Math.PI * 2);
      g.fillStyle = col + "22"; g.fill();
      g.setLineDash([5 / sc, 4 / sc]); g.lineWidth = 3.5 / sc; g.strokeStyle = "rgba(0,0,0,0.45)"; g.stroke();
      g.lineWidth = 1.75 / sc; g.strokeStyle = col; g.stroke();
      const nm = NAME[it.k]?.[tone] || (it.h && it.h !== "Surprise" ? it.h : null); if (nm && !seen.has(nm)) seen.set(nm, { tone: it.k === "layup" ? "layup" : tone || "ok", what: brief(it.t) });
    }
    g.restore();
    // the tee and the pin, the same size whatever the scale
    const at = (x, y) => { const [a, b] = rot(x, y); return [(a - lo[0]) * sc, (b - lo[1]) * sc]; };
    if (T) { const [x, y] = at(T[0], T[1]); g.beginPath(); g.arc(x, y, 4 * dpr, 0, Math.PI * 2); g.fillStyle = "#fff"; g.fill(); g.lineWidth = 1.5 * dpr; g.strokeStyle = "#111"; g.stroke(); }
    if (P) { const [x, y] = at(P.x, P.y), z = 5 * dpr; g.beginPath(); g.moveTo(x, y - z); g.lineTo(x + z, y); g.lineTo(x, y + z); g.lineTo(x - z, y); g.closePath();
      g.fillStyle = "#ffd60a"; g.fill(); g.lineWidth = 1.5 * dpr; g.strokeStyle = "#111"; g.stroke(); }
    const sel = pins.length > 1 ? el("select", { class: "hole-mini-pin", "aria-label": "Pin" }, pins.map((p) => el("option", { value: p, selected: p === pid }, pinLabel(meta, n, p)))) : null;
    sel?.addEventListener("change", () => { pid = sel.value; pinPick.set(sk, pid); draw(); });
    mount(box, [cv,
      sel || (pid ? el("p", { class: "hole-mini-pinname" }, pinLabel(meta, n, pid)) : null),
      seen.size ? el("div", { class: "hole-mini-key" }, [
        ...[...seen].map(([nm, { tone, what }]) => el("span", {}, [el("i", { class: `hm-ring t-${tone}` }), el("span", { class: "hm-txt" }, [el("b", {}, nm), what ? el("small", {}, what) : null])]))]) : null,
      why ? el("p", { class: "hole-mini-why" }, why) : null]);
  };
  draw();
  return box;
}
