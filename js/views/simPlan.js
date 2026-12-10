/*
 * (update 1262) Simulate Round, simplified: no scoring, just the shots a round here asks for, in order, with the hole.
 *   Cal's plan   every tee shot to Cal's tee target, a par 5's second to Cal's lay-up spot, every approach from there.
 *   Your plan    hole by hole, drag where you'd aim (a par 5: the second shot too); it shows the tee shot and the approach
 *                it leaves. Kept on this device.
 * Then "Your round, in order": the tee shots and approaches only (no chips or putts), the shot types to leave out, and
 * what the plan gives you by distance. A hole's page: its picture with the targets, the shot, and what's around where
 * it lands (the fairway's width, bunkers and water; the green's size, angle and the pin), read from the hole's lie map.
 * The pictures, lie maps and Cal's targets: prepSimImage.js and Strategy Maps.
 */
import { el, mount } from "../ui.js";
import { svgEl } from "../practice/scene.js";
import { simHeat, geoOf, imageOf, lieAt, lieMapOf, CAL_TONE, smooth } from "./prepSimImage.js";
import { readFor, headOf, samples, playerAim, driveHere, playerProfile, driveFor } from "../calRead.js";
import { pickWho, playerData } from "./coursePrepExtras.js"; /* (update 1276) whose driving distance sets the targets */

const KEY = "ta.simplan";
const store = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch { return {}; } };
const save = (id, mine) => { try { const s = store(); if (mine) s[id] = mine; else delete s[id]; localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* this visit only */ } };
/* (update 1369) several plans a course, each { id, name, who, at, holes: { [h]: { pid, pts } }, complete }; the one plan
   kept before this (the holes straight under the course) becomes "Plan 1" */
const plansOf = (cid) => { const v = store()[cid]; if (!v) return [];
  if (Array.isArray(v.plans)) return v.plans;
  const old = Object.keys(v).length ? [{ id: "p1", name: "Plan 1", who: null, at: Date.now(), holes: v, complete: true }] : []; save(cid, { plans: old }); return old; };
const getPlan = (cid, id) => plansOf(cid).find((x) => x.id === id) || null;
const putPlan = (cid, P) => { const ps = plansOf(cid).filter((x) => x.id !== P.id); ps.push(P); ps.sort((a, b) => a.at - b.at); save(cid, { plans: ps }); };
const delPlan = (cid, id) => save(cid, { plans: plansOf(cid).filter((x) => x.id !== id) });
/** the holes a plan has set up: every hole up to the last one planned (par 3s in between too); all of them once finished */
const setUpOf = (C, P) => { if (!P) return []; if (P.complete) return C.holes; const last = C.holes.reduce((m, H, i) => (P.holes?.[H.h] ? i : m), -1); return C.holes.slice(0, last + 1); };
const isPlan = (route) => route !== "cal";
const MEM = new Map(); // course map id → { wood, iron } (the shot types picked)
const WOOD = 215; // yds: a shot this long or longer is a driver or wood
const yd = (g, a, b) => Math.hypot(a.x - b.x, a.y - b.y) / g.ppy;
const R = (v) => Math.round(v);
const crumb = (ctx, course, t, fn) => { const b = el("button", { type: "button", class: "link" }, `← ${t}`); b.addEventListener("click", fn || (() => ctx.go({ name: "prepMenu", course }))); return b; };
const clubFor = (d, tee) => (tee ? (d >= 250 ? "Driver" : d >= WOOD ? "3-wood" : "Iron") : d >= 235 ? "3-wood" : d >= WOOD ? "5-wood" : null);

/* ---------------------------------------- the course: holes, pins, Cal's targets ---------------------------------------- */
async function courseOf(course, prof = null) {
  const heat = await simHeat(course.name, course.heat?.id);
  if (!heat) return null;
  const { pinsOn, pinLabel } = await import("../courseHeat.js");
  const holes = [];
  for (const h of Object.keys(heat.data.holes || {}).map(Number).sort((a, b) => a - b)) {
    const H = heat.data.holes[h], pins = pinsOn(heat.meta, heat.data, h);
    if (!pins.length) continue;
    // the pin with the most shots to it: the one the plan uses
    const pid = [...pins].sort((a, b) => (H.pins[b]?.rows?.length || 0) - (H.pins[a]?.rows?.length || 0))[0];
    const g = geoOf(heat, h, pid); if (!g) continue;
    const P = H.pins[pid], par = H.par || 4;
    /* (update 1276) a player picked: Cal's tee target from the spots within their driving distance on this hole (their usual
       range, moved by how much farther or shorter than usual the field drives it here) */
    let read = readFor(heat.data.insights?.holes?.[h]?.strategy, P?.merged || [pid]); const range = read?.r && prof?.drive && par >= 4 ? driveHere(read.r, prof) : null;
    if (read && prof) read = playerAim(read, prof);
    const items = (read?.r?.items || []).filter((it) => it.at?.length);
    const good = (l) => { const it = l.find((x) => x.at.some((a) => a[3] === "good")) || null; return it ? { it, z: it.at.find((a) => a[3] === "good") } : null; };
    const tee = good(items.filter((it) => it.k === "tee" || (it.k === "surprise" && /^Surprise: drives/.test(it.t))));
    holes.push({ h, pid, g, par, yards: H.yards || R(yd(g, g.tee, g.pin)), pinName: pinLabel(heat.meta, h, pid), hm: heat.meta.holes?.[h], range,
      cal: { tee, lay: good(items.filter((it) => it.k === "layup")), miss: good(items.filter((it) => it.k === "miss")) } });
  }
  return holes.length ? { heat, holes, prof } : null;
}
/* (update 1276) the player picked (kept for the visit) and their profile: driving distance, the field's usual, "Me": the stock Driver */
const PROFS = new Map();
async function profOf(who) {
  if (!who) return null; if (PROFS.has(who.key)) return PROFS.get(who.key);
  let P = null;
  try { const d = await playerData(who.key); const dayMs = (rd) => Date.parse(String(rd.date || "").slice(0, 10)) || 0, YEAR = 365.25 * 864e5, latest = Math.max(0, ...d.rounds.map(dayMs));
    const rs = d.rounds.filter((rd) => dayMs(rd) >= latest - YEAR); P = await playerProfile(rs, null, who.label).catch(() => null); P = await driveFor(P, who, d).catch(() => P); }
  catch (err) { console.warn("sim player", err); try { P = await driveFor(null, who, null); } catch { P = null; } }
  PROFS.set(who.key, P); return P;
}
/** Cal's aim points for a hole (image pixels): a par 4 the tee target; a par 5 the tee target and the lay-up spot */
function calPoints(H) {
  const { g, par } = H; if (par < 4) return [];
  const along = (from, to, d) => { const L = yd(g, from, to) || 1, f = Math.min(1, d / L); return { x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f }; };
  const t = H.cal.tee ? { x: H.cal.tee.z[0], y: H.cal.tee.z[1] } : along(g.tee, g.pin, Math.min(H.range?.typical || 285, yd(g, g.tee, g.pin) * 0.62));
  if (par === 4) return [t];
  if (H.cal.lay) return [t, { x: H.cal.lay.z[0], y: H.cal.lay.z[1] }];
  const left = yd(g, t, g.pin);
  return left <= 250 ? [t] : [t, along(t, g.pin, left - 100)];
}
/** a hole's shots from its aim points: [{ k: tee|second|approach, from, to, d, wood, club }] */
function shotsOf(H, pts) {
  const all = [H.g.tee, ...pts, H.g.pin];
  return all.slice(0, -1).map((from, i) => {
    const to = all[i + 1], d = R(yd(H.g, from, to)), k = i === all.length - 2 ? "approach" : i === 0 ? "tee" : "second";
    const club = clubFor(d, k === "tee"), wood = (k === "tee" && d >= WOOD) || d >= WOOD;
    return { k, from, to, d, wood, club, h: H.h, par: H.par, i };
  });
}
function planOf(C, route) {
  const P = isPlan(route) ? getPlan(C.heat.meta.id, route) : null, mine = P?.holes || null;
  return (P ? setUpOf(C, P) : C.holes).map((H) => { /* (update 1372: each shot's club) */ const m = mine?.[H.h]; const pts = m && m.pid === H.pid && m.pts?.length === calPoints(H).length ? m.pts.map(([x, y]) => ({ x, y })) : calPoints(H); return { H, pts, shots: dress(C, P, H, shotsOf(H, pts)) }; });
}

/* ---------------------------------------- (update 1372) the club for each shot ----------------------------------------
   The player's clubs (What's in the Bag; else the clubs in their shot data; else a standard set), each with a distance: the
   bag's stock yardage, else the average distance it was hit from in their rounds (approaches from 50 yds or more, 4+ shots),
   else a standard gapping scaled to their driver. A shot gets the club nearest its distance (a par 4 or 5's tee shot the
   driver when it reaches); a club picked for a shot is kept in the plan, per hole. */
const STD = [["Driver", 300], ["3w", 265], ["5w", 245], ["3H", 232], ["4i", 220], ["5i", 208], ["6i", 196], ["7i", 184], ["8i", 172], ["9i", 160], ["PW", 147], ["50° wedge", 134], ["54° wedge", 120], ["58° wedge", 104]];
const STD_Y = new Map([...STD, ["2w", 275], ["4w", 255], ["7w", 230], ["9w", 218], ["2H", 240], ["4H", 222], ["5H", 212], ["6H", 200], ["7H", 190], ["1i", 245], ["2i", 236], ["3i", 228], ["AW", 136],
  ...[44, 46, 48, 50, 52, 54, 56, 58, 60, 62, 64].map((l) => [`${l}° wedge`, Math.round(150 - (l - 44) * 3.6)]), ["Wedge", 110], ["Non-Driver", 255]]);
const WOODISH = new Set(["Driver", "Non-Driver", "Fairway Wood", "Hybrid"]);
const midOf = (t) => { const x = String(t || ""); let m = /(\d+)\s*[-–]\s*(\d+)/.exec(x); if (m) return (Number(m[1]) + Number(m[2])) / 2; m = /^<\s*(\d+)/.exec(x); if (m) return Number(m[1]) * 0.8; m = /^>\s*(\d+)|(\d+)\s*\+/.exec(x); if (m) return Number(m[1] || m[2]) + 10; return null; };
const BOOKS = new Map();
async function bookOf(who, prof) {
  const k = who?.key || ""; if (BOOKS.has(k)) return BOOKS.get(k);
  const B = await (async () => {
    const { clubLabel, clubRank, bagOwnerOf, getBag } = await import("../bag.js"), { witbClub } = await import("../witbData.js");
    const scale = prof?.drive?.stock ? prof.drive.stock / 300 : prof?.drive?.typical ? prof.drive.typical / 290 : 1;
    let bag = [];
    if (who) { try { const uid = await bagOwnerOf(who.key); if (uid) bag = (await getBag(uid)).filter((c) => c.cat && c.type && c.cat !== "Putter"); } catch { /* no bag */ } }
    // the player's own distances with each club, from their rounds
    const seen = new Map();
    if (who) { try { const d = await playerData(who.key);
      for (const rd of d.rounds || []) for (const sh of rd.shots || []) { if (!sh.club) continue; const kind = sh.gear ? String(sh.gear).split("|")[0] : null, w = witbClub(sh.club, kind); if (!w || w.cat === "Putter") continue;
        const lab = clubLabel(w), o = seen.get(lab) || seen.set(lab, { label: lab, cat: w.cat, s: 0, n: 0, all: 0 }).get(lab), x = sh.cat === "APP" || sh.cat === "ARG" ? midOf(sh.dist) : null, ww = sh.w || 1;
        o.all += ww; if (x != null && x >= 50) { o.s += x * ww; o.n += ww; } } } catch { /* no rounds */ } }
    const list = (bag.length ? bag.map((c) => ({ label: clubLabel(c), cat: c.cat, yards: Number(c.yards) || null, model: [c.brand, c.model].filter(Boolean).join(" ") }))
      : seen.size ? [...seen.values()].filter((o) => o.all >= 5).map((o) => ({ label: o.label, cat: o.cat, yards: null }))
      : STD.map(([l]) => ({ label: l, cat: l === "Driver" ? "Driver" : /w$/.test(l) ? "Fairway Wood" : /H$/.test(l) ? "Hybrid" : /wedge/.test(l) ? "Wedge" : "Iron", yards: null })))
      .filter((c, i, a) => c.label && a.findIndex((x) => x.label === c.label) === i);
    for (const c of list) { const o = seen.get(c.label);
      if (c.yards) c.src = "bag"; else if (c.cat === "Driver" && prof?.drive?.typical) { c.yards = prof.drive.typical; c.src = "data"; }
      else if (o && o.n >= 4) { c.yards = Math.round(o.s / o.n); c.src = "data"; }
      else { const y = STD_Y.get(c.label); if (y) { c.yards = Math.round(y * scale); c.src = "est"; } } }
    return list.filter((c) => c.yards).sort((a, b) => clubRank(a.label) - clubRank(b.label) || b.yards - a.yards);
  })().catch((err) => { console.warn("sim clubs", err); return []; });
  BOOKS.set(k, B); return B;
}
/** the suggested club for a shot */
function suggest(book, s) {
  if (!book?.length) return null;
  const dr = book.find((c) => c.cat === "Driver");
  if (s.k === "tee" && s.par >= 4 && dr && s.d >= dr.yards - 25) return dr;
  const xs = book.filter((c) => c.cat !== "Driver" || (s.k === "tee" && s.par >= 4)); if (!xs.length) return dr || null;
  return xs.reduce((a, b) => (Math.abs(b.yards - s.d) < Math.abs(a.yards - s.d) ? b : a));
}
/** a hole's shots with their clubs: the one picked for the shot in the plan, else the suggestion */
function dress(C, P, H, shots) {
  const book = C.book || [], picks = P?.clubs?.[H.h] || {};
  for (const s of shots) { const sg = suggest(book, s), pk = picks[s.i], c = pk ? book.find((x) => x.label === pk) || { label: pk, cat: null } : sg;
    s.sug = sg?.label || null; s.picked = !!pk; if (c) { s.club = c.label; s.wood = c.cat ? WOODISH.has(c.cat) : s.wood; } }
  return shots;
}
const clubNote = (C) => { const b = C.book || [], src = new Set(b.map((c) => c.src));
  return `Suggested from ${[src.has("bag") ? "the stock yardages in What\u2019s in the Bag" : null, src.has("data") ? "how far each club is hit in the rounds on record" : null, src.has("est") ? "a standard gapping for the rest (est.)" : null].filter(Boolean).join(", ")}. Change any shot\u2019s club for this hole.`; };
/** a club menu for one shot of a hole in a plan: the suggestion first; a pick is kept in the plan */
function clubSelect(C, route, H, s, onChange, P0 = null) { /* P0: the plan open on the page (kept in step) */
  const book = C.book || []; if (!book.length || !isPlan(route)) return null;
  const sel = el("select", { class: "sp-club", "aria-label": `Club for the ${KIND[s.k] ? KIND[s.k].toLowerCase() : "shot"}` }, [
    el("option", { value: "" }, `Suggested · ${s.sug || "—"}`), ...book.map((c) => el("option", { value: c.label, selected: s.picked && s.club === c.label }, `${c.label} · ${c.yards} yds${c.src === "est" ? " (est.)" : ""}`))]);
  sel.addEventListener("change", () => { const id = C.heat.meta.id, P = P0 || getPlan(id, route); if (!P) return; P.clubs ||= {}; const m = (P.clubs[H.h] ||= {});
    if (sel.value) m[s.i] = sel.value; else delete m[s.i]; if (!Object.keys(m).length) delete P.clubs[H.h]; putPlan(id, P); onChange?.(); });
  return sel;
}

/* ---------------------------------------- the lie map: the fairway, hazards, the green ---------------------------------------- */
async function lieReader(heat, H) {
  const im = await imageOf(heat, H.h); if (!im) return null;
  await lieAt(heat, H.h, H.pid, H.g.pin.x, H.g.pin.y, im).catch(() => null);
  const m = lieMapOf(heat, H.h, H.pid); if (!m) return null;
  return (x, y) => { const i = Math.round(x * m.s), j = Math.round(y * m.s); if (i < 0 || j < 0 || i >= m.gw || j >= m.gh) return null; const c = m.cls[j * m.gw + i]; return c >= 0 ? String(m.lies[c]).toLowerCase() : null; };
}
const unit = (a, b) => { const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1; return { x: dx / d, y: dy / d }; };
/** where a tee shot or lay-up lands: the lie, the fairway's width there, and the bunkers and water around it */
function landing(lie, g, s) {
  const u = unit(s.from, s.to), r = { x: -u.y, y: u.x }, P = s.to, at = (a, l) => lie(P.x + (u.x * a + r.x * l) * g.ppy, P.y + (u.y * a + r.y * l) * g.ppy);
  const here = lie(P.x, P.y);
  let width = null;
  if (here === "fairway") { let L = 0, Rr = 0; while (L < 70 && at(0, -L - 1) === "fairway") L++; while (Rr < 70 && at(0, Rr + 1) === "fairway") Rr++; width = L + Rr + 1; }
  const hz = new Map();
  for (let a = -40; a <= 40; a += 3) for (let l = -45; l <= 45; l += 3) {
    const v = at(a, l); if (v !== "bunker" && v !== "water") continue;
    const side = Math.abs(l) <= 6 ? (a < 0 ? "short" : "long") : l < 0 ? "left" : "right", k = `${v}|${side}`, d = s.d + a;
    const o = hz.get(k) || hz.set(k, { lie: v, side, lo: d, hi: d, near: Math.abs(l) }).get(k); o.lo = Math.min(o.lo, d); o.hi = Math.max(o.hi, d); o.near = Math.min(o.near, Math.abs(l));
  }
  return { here, width, hazards: [...hz.values()].sort((a, b) => a.near - b.near) };
}
/** the green, seen from where the approach is played: its depth and width, its angle, where the pin is, what's around it */
function greenOf(lie, g, s) {
  const u = unit(s.from, g.pin), r = { x: -u.y, y: u.x }, P = g.pin, at = (a, l) => lie(P.x + (u.x * a + r.x * l) * g.ppy, P.y + (u.y * a + r.y * l) * g.ppy);
  if (lie(P.x, P.y) !== "green") return null;
  const run = (fa, fl) => { let n = 0; while (n < 60 && at(fa * (n + 1), fl * (n + 1)) === "green") n++; return n; };
  const front = run(-1, 0), back = run(1, 0), left = run(0, -1), right = run(0, 1);
  // its long axis, from the green's cells around the pin
  let n = 0, sa = 0, sl = 0, saa = 0, sll = 0, sal = 0;
  for (let a = -front - 2; a <= back + 2; a += 1.5) for (let l = -left - 25; l <= right + 25; l += 1.5) if (at(a, l) === "green") { n++; sa += a; sl += l; saa += a * a; sll += l * l; sal += a * l; }
  let angle = null;
  if (n > 20) {
    const ma = sa / n, ml = sl / n, ca = saa / n - ma * ma, cl = sll / n - ml * ml, cal = sal / n - ma * ml;
    const tr = ca + cl, det = ca * cl - cal * cal, l1 = tr / 2 + Math.sqrt(Math.max(0, (tr * tr) / 4 - det)), l2 = tr - l1;
    const th = (Math.atan2(2 * cal, ca - cl) / 2) * (180 / Math.PI); // the long axis against the line in (0: front to back)
    angle = l1 < l2 * 1.5 ? "Round" : Math.abs(th) < 22 ? "Long: runs front to back" : Math.abs(th) > 68 ? "Wide: runs left to right" : th > 0 ? "Front-left to back-right" : "Front-right to back-left";
  }
  const around = new Map(), DIRS = [[1, 0, "long"], [-1, 0, "short"], [0, -1, "left"], [0, 1, "right"], [-0.7, -0.7, "short-left"], [-0.7, 0.7, "short-right"], [0.7, -0.7, "long-left"], [0.7, 0.7, "long-right"]];
  for (const [fa, fl, name] of DIRS) { let k = 0; while (k < 60 && at(fa * k, fl * k) === "green") k++; for (let e = 0; e < 12; e++) { const v = at(fa * (k + e), fl * (k + e)); if (v === "bunker" || v === "water") { if (!around.has(v)) around.set(v, []); around.get(v).push(name); break; } } }
  return { depth: front + back + 1, width: left + right + 1, front, back, left, right, angle, around: [...around.entries()] };
}

/* ---------------------------------------- the picture ---------------------------------------- */
function holePic(heat, H, shots, { cur = null, drag = null } = {}) {
  const { g, hm } = H; if (!hm) return { node: el("div") };
  const pts = [g.tee, g.pin, ...shots.map((s) => s.to)];
  const cal = [H.cal.tee?.z, H.cal.lay?.z].filter(Boolean);
  /* (update 1264) the hole turned upright: the tee at the bottom, the green at the top. Everything is drawn in the image's own
     coordinates inside a rotated group, the view box is the rotated points' box (at least about half as wide as it is tall) */
  const rot = -90 - (Math.atan2(g.pin.y - g.tee.y, g.pin.x - g.tee.x) * 180) / Math.PI, rr = (rot * Math.PI) / 180, cs = Math.cos(rr), sn = Math.sin(rr);
  const R = (x, y) => [g.tee.x + (x - g.tee.x) * cs - (y - g.tee.y) * sn, g.tee.y + (x - g.tee.x) * sn + (y - g.tee.y) * cs];
  const pad = 30 * g.ppy, rp = [...pts.map((p) => R(p.x, p.y)), ...cal.map((z) => R(z[0], z[1]))];
  const xs = rp.map((p) => p[0]), ys = rp.map((p) => p[1]);
  let x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad; const y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
  const minW = (y1 - y0) * 0.55; if (x1 - x0 < minW) { const m = (x0 + x1) / 2; x0 = m - minW / 2; x1 = m + minW / 2; }
  const vb = [x0, y0, x1 - x0, y1 - y0], u = Math.max(vb[2], vb[3]) / 300;
  const svg = svgEl("svg", { viewBox: vb.join(" "), class: `sp-svg${drag ? " drag" : ""}${vb[2] / vb[3] > 0.8 ? " wide" : ""}`, style: `aspect-ratio: ${vb[2].toFixed(1)} / ${vb[3].toFixed(1)}`, role: "img", "aria-label": `Hole ${H.h}${drag ? ": drag the dot to where you'd aim" : ", with the targets"}` });
  const top = svg; const grp = svgEl("g", { transform: `rotate(${rot} ${g.tee.x} ${g.tee.y})` }); top.appendChild(grp);
  { const svg = grp; // (everything below is drawn into the turned group)
  const image = svgEl("image", { x: 0, y: 0, width: hm.w, height: hm.h, preserveAspectRatio: "none" }); svg.appendChild(image);
  imageOf(heat, H.h).then((im) => { if (im) image.setAttribute("href", im.url); });
  // Cal's zones: the tee target and the lay-up spot (and, for an approach, the best miss)
  const zone = (z, tone, faint) => { const [x, y, r, , hull] = z, [col, fill] = CAL_TONE[tone] || CAL_TONE.ok, at = { fill: faint ? "none" : fill.replace(/0\.1\d?\)/, "0.22)"), stroke: col, "stroke-width": u * 1.1, "stroke-dasharray": faint ? `${u * 3} ${u * 2}` : null };
    svg.appendChild(hull?.length >= 3 ? svgEl("path", { d: smooth(hull), ...at }) : svgEl("circle", { cx: x, cy: y, r, ...at })); };
  /* (update 1276) the player's driving distance on this hole: a band across the hole from the shortest to the longest of their usual drives */
  if (H.range && H.par >= 4 && (drag || !cur || cur.k === "tee")) { const a0 = Math.atan2(g.pin.y - g.tee.y, g.pin.x - g.tee.x), sp = 0.42, r1 = Math.max(1, H.range.lo) * g.ppy, r2 = Math.max(H.range.lo + 1, H.range.hi) * g.ppy;
    const pt = (r, a) => `${(g.tee.x + r * Math.cos(a)).toFixed(1)} ${(g.tee.y + r * Math.sin(a)).toFixed(1)}`;
    svg.appendChild(svgEl("path", { d: `M${pt(r1, a0 - sp)}A${r1} ${r1} 0 0 1 ${pt(r1, a0 + sp)}L${pt(r2, a0 + sp)}A${r2} ${r2} 0 0 0 ${pt(r2, a0 - sp)}Z`, fill: "rgba(95,178,242,0.13)", stroke: "rgba(95,178,242,0.75)", "stroke-width": u * 0.7, "stroke-dasharray": `${u * 2} ${u * 1.5}`, class: "sp-range" })); }
  if (H.cal.tee) zone(H.cal.tee.z, "good", !!drag || (cur && cur.k !== "tee"));
  if (H.cal.lay && H.par >= 5) zone(H.cal.lay.z, "layup", !!drag || (cur && cur.k !== "second"));
  if (cur?.k === "approach" && H.cal.miss) zone(H.cal.miss.z, "good", false);
  const lines = shots.map((s) => { const on = !cur || cur === s || (cur.h === s.h && cur.i === s.i);
    const ln = svgEl("line", { x1: s.from.x, y1: s.from.y, x2: s.to.x, y2: s.to.y, stroke: s.k === "approach" ? "#9fc9ef" : "#fff", "stroke-width": u * (on ? 1.3 : 0.8), "stroke-opacity": on ? 1 : 0.45, "stroke-dasharray": s.k === "approach" ? `${u * 3} ${u * 2}` : null, "stroke-linecap": "round" });
    svg.appendChild(ln); return ln; });
  const s5 = u * 3.2;
  svg.appendChild(svgEl("path", { d: `M${g.pin.x} ${g.pin.y - s5}L${g.pin.x + s5} ${g.pin.y}L${g.pin.x} ${g.pin.y + s5}L${g.pin.x - s5} ${g.pin.y}Z`, fill: "#ffd60a", stroke: "#111", "stroke-width": u * 0.5, transform: `rotate(${-rot} ${g.pin.x} ${g.pin.y})` }));
  svg.appendChild(svgEl("circle", { cx: g.tee.x, cy: g.tee.y, r: u * 2.4, fill: "#fff", stroke: "#111", "stroke-width": u * 0.6 }));
  // a yardage tag on each shot
  const tags = shots.map((s) => { const t = svgEl("text", { "text-anchor": "middle", "font-size": u * 6.2, "font-weight": 800, fill: s.k === "approach" ? "#9fc9ef" : "#fff", stroke: "#000", "stroke-width": u * 1.6, "paint-order": "stroke" }, [""]); svg.appendChild(t); return t; });
  const dots = shots.slice(0, -1).map((s) => { const c = svgEl("circle", { r: u * (drag ? 5 : 3), fill: drag ? "rgba(159,201,239,.35)" : "#e3b964", stroke: drag ? "#9fc9ef" : "#111", "stroke-width": u * (drag ? 1.4 : 0.6), class: drag ? "sp-handle" : null }); svg.appendChild(c); return c; });
  const place = (list) => list.forEach((s, i) => {
    lines[i].setAttribute("x1", s.from.x); lines[i].setAttribute("y1", s.from.y); lines[i].setAttribute("x2", s.to.x); lines[i].setAttribute("y2", s.to.y);
    /* the tag upright on the screen, a little to the right of the line's middle */
    const tx = (s.from.x + s.to.x) / 2 + u * 10 * cs, ty = (s.from.y + s.to.y) / 2 - u * 10 * sn;
    tags[i].setAttribute("x", tx); tags[i].setAttribute("y", ty); tags[i].setAttribute("transform", `rotate(${-rot} ${tx} ${ty})`); tags[i].textContent = `${s.d}`;
    if (dots[i]) { dots[i].setAttribute("cx", s.to.x); dots[i].setAttribute("cy", s.to.y); } });
  place(shots);
  return { node: el("div", { class: "sp-pic" }, top), svg: top, grp, place };
  }
}

/* ---------------------------------------- 1. the routes ---------------------------------------- */
export async function drawStart(ctx, course) {
  const body = el("div", {}, el("p", { class: "muted ta-loading" }, "Loading the course…"));
  /* (update 1276) whose game: a player picked sets the tee targets from their driving distance (as Strategy Maps) */
  const whoBox = el("div", { class: "sp-whobox" });
  mount(ctx.body, [crumb(ctx, course, course.name), el("section", { class: "sx-head" }, [el("p", { class: "sx-kick" }, "Simulate Round"), el("h1", { class: "sx-h1" }, course.name),
    el("p", { class: "sp-sub" }, "Play the course on the range: every tee shot and approach, in order. Nothing to score."), whoBox]), body]);
  if (!ctx.spPick) { try { ctx.spPick = await pickWho(ctx, (p) => { ctx.spWho = p; drawStart(ctx, course); }); if (ctx.spWho === undefined) ctx.spWho = ctx.spPick.who || null; } catch { ctx.spPick = { who: null, node: null }; } }
  const who = ctx.spWho || null, prof = who ? await profOf(who) : null;
  const ck = `${course.name}|${who?.key || ""}`; ctx.spC ||= new Map();
  const C = ctx.spC.get(ck) || await courseOf(course, prof); if (C) { ctx.spC.set(ck, C); C.book ||= await bookOf(who, prof); } /* (update 1372: the clubs) */
  const dr = prof?.drive;
  mount(whoBox, [ctx.spPick?.node || null, el("p", { class: "sp-mut sp-whol" }, !who ? "The field\u2019s targets. Pick a player to set the tee targets from their driving distance."
    : !dr ? `No driving distances for ${who.label} yet${C ? "" : ""}, so the tee targets are the field\u2019s.`
    : [`Tee targets for ${who.label}: `, el("strong", {}, `${dr.p10}\u2013${dr.p90} yds`), ` off the tee normally${dr.stock ? ` (stock Driver ${dr.stock} yds${dr.n ? `, with ${dr.n} drives from their rounds` : ""})` : ""}, moved hole by hole by how much farther or shorter than usual the field drives each one. The blue band on each hole is that range.`])]);
  if (!C) { mount(body, el("section", { class: "sx-panel" }, el("p", { class: "empty" }, "This course has no Strategy Maps yet, so there are no holes to play."))); return; }
  /* (update 1369) no Cal's plan / Your plan boxes: a New plan button and the plans kept on this device (open one: the holes
     set up so far; × deletes it) */
  const cid = C.heat.meta.id;
  for (const P0 of plansOf(cid)) if (!P0.complete && !Object.keys(P0.holes || {}).length) delPlan(cid, P0.id); /* (one started and left before any hole) */
  const plans = plansOf(cid), nTo = C.holes.length;
  const newB = el("button", { type: "button", class: "sx-go sp-new" }, "+ New plan");
  newB.addEventListener("click", () => { const n = plans.reduce((m, x) => Math.max(m, Number(/^Plan (\d+)$/.exec(x.name)?.[1] || 0)), 0) + 1;
    const P = { id: `p${Date.now().toString(36)}`, name: `Plan ${n}`, who: who?.label || null, at: Date.now(), holes: {}, complete: false }; putPlan(cid, P); drawDesign(ctx, course, C, 0, P.id); });
  const row = (P) => { const up = setUpOf(C, P).length, d = new Date(P.at);
    const open = el("button", { type: "button", class: "sp-plan-o" }, [el("span", {}, [el("strong", {}, P.name), P.who ? el("span", { class: "sp-mut" }, ` · ${P.who}`) : null]),
      el("span", { class: "sp-mut" }, `${P.complete || up >= nTo ? `All ${nTo} holes` : `${up} of ${nTo} holes set up`} · ${d.toLocaleDateString(undefined, { month: "short", day: "numeric" })}`), el("span", { class: "sp-plan-go" }, "Open ›")]);
    open.addEventListener("click", () => drawOrder(ctx, course, C, P.id));
    const del = el("button", { type: "button", class: "sp-plan-x", title: `Delete ${P.name}`, "aria-label": `Delete ${P.name}` }, "×");
    del.addEventListener("click", () => { if (!confirm(`Delete ${P.name}? This can\u2019t be undone.`)) return; delPlan(cid, P.id); drawStart(ctx, course); });
    return el("div", { class: "sp-plan" }, [open, del]); };
  mount(body, el("div", { class: "sp-start" }, [
    el("div", { class: "sp-plans-h" }, [el("h2", { class: "sp-h2" }, plans.length ? "Your plans" : "No plans yet"), newB]),
    plans.length ? el("div", { class: "sp-plans" }, plans.map(row)) : el("p", { class: "sp-mut" }, "Start a new plan: go hole by hole and drag where you\u2019d aim (Cal\u2019s targets to start). Plans are kept on this device."),
    el("p", { class: "sp-note" }, [el("strong", {}, "Only full shots. "), "Tee shots and approaches (a par 5\u2019s second shot too); chips and putts are left out. Each hole uses its most-played pin."]),
  ]));
}

/* ---------------------------------------- 2. your round, in order ---------------------------------------- */
function drawOrder(ctx, course, C, route) {
  const id = C.heat.meta.id, T = MEM.get(id) || MEM.set(id, { wood: true, iron: true }).get(id);
  const plan = planOf(C, route);
  const all = plan.flatMap((p) => p.shots), keep = (s) => (s.wood ? T.wood : T.iron);
  const box = el("div", { class: "sp-order" });
  const draw = () => {
    const kept = all.filter(keep), nW = all.filter((s) => s.wood).length, nI = all.length - nW;
    const pill = (k, n, t) => { const b = el("button", { type: "button", class: `sp-pill ${k}${T[k] ? " on" : ""}`, "aria-pressed": String(T[k]) }, [el("span", { class: "sp-box", "aria-hidden": "true" }, T[k] ? "✓" : ""), `${n} ${t}`]);
      b.addEventListener("click", () => { T[k] = !T[k]; draw(); }); return b; };
    // the shots by distance
    const B = [["Tee · driver/wood", null], ["220+ yds", 220], ["190–220", 190], ["160–190", 160], ["130–160", 130], ["100–130", 100], ["Under 100", 0]];
    const cnt = B.map(() => [0, 0]);
    for (const s of kept) { const bi = s.k === "tee" && s.wood ? 0 : B.findIndex(([, lo]) => lo != null && s.d >= lo); cnt[bi][s.wood ? 0 : 1]++; }
    const mx = Math.max(1, ...cnt.map(([a, b]) => a + b));
    const rows = B.map(([t], i) => [t, cnt[i]]).filter(([, c]) => c[0] + c[1]);
    const top = rows.filter(([t]) => !t.startsWith("Tee")).sort((a, b) => b[1][0] + b[1][1] - (a[1][0] + a[1][1]))[0];
    const chip = (s) => el("span", { class: `sp-chip ${s.wood ? "w" : "i"}` }, s.k === "tee" && s.club ? (s.wood ? `${s.club}` : `${s.club} · ${s.d}`) : s.club ? `${s.club} · ${s.d} yds` : `${s.d} yds`);
    const holes = plan.map((p) => { const ks = p.shots.filter(keep);
      const b = el("button", { type: "button", class: `sp-hole${ks.length ? "" : " skip"}`, disabled: !ks.length }, [
        el("span", { class: "sp-hole-n" }, String(p.H.h)), el("span", { class: "sp-hole-p" }, `Par ${p.H.par} · ${p.H.yards} yds`),
        el("span", { class: "sp-chips" }, ks.length ? ks.map(chip) : [el("span", { class: "sp-skip" }, "Skipped")])]);
      b.addEventListener("click", () => drawHole(ctx, course, C, route, all.filter(keep), all.filter(keep).findIndex((s) => s.h === p.H.h)));
      return b; });
    const play = el("button", { type: "button", class: "sx-go", disabled: !kept.length }, kept.length ? `Play in order · ${kept.length} shots` : "Pick a shot type");
    play.addEventListener("click", () => drawHole(ctx, course, C, route, kept, 0));
    const P = isPlan(route) ? getPlan(C.heat.meta.id, route) : null, upN = P ? setUpOf(C, P).length : 0;
    const more = P && !P.complete && upN < C.holes.length, other = el("button", { type: "button", class: "sp-ghost" }, more ? `Keep planning · hole ${C.holes[upN].h}` : "Change this plan");
    other.addEventListener("click", () => drawDesign(ctx, course, C, more ? upN : 0, route));
    mount(box, [
      el("div", { class: "sp-order-main" }, [el("div", { class: "sp-holes" }, holes)]),
      el("aside", { class: "sp-order-side" }, [
        el("div", { class: "sp-card" }, [el("h2", { class: "sp-h2" }, "Shot types"), el("div", { class: "sp-pills" }, [pill("wood", nW, "driver & woods"), pill("iron", nI, "irons & wedges")]), el("p", { class: "sp-mut" }, "Tap to leave a type out.")]),
        el("div", { class: "sp-card" }, [el("div", { class: "sp-card-h" }, [el("h2", { class: "sp-h2" }, "The shots this plan gives you"), el("span", { class: "sp-mut" }, `${kept.length} shots`)]),
          ...rows.map(([t, [w, i]]) => el("div", { class: "sp-dist" }, [el("span", {}, t), el("span", { class: "sp-bar" }, [el("i", { class: "w", style: `width:${(100 * w) / mx}%` }), el("i", { class: "i", style: `width:${(100 * i) / mx}%` })]), el("strong", {}, String(w + i))])),
          el("p", { class: "sp-mut" }, top ? `Most approaches come from ${top[0].replace(" yds", "")} yds: warm up there and finish there.` : "Only tee shots in this plan.")]),
        play, other,
      ]),
    ]);
  };
  draw();
  mount(ctx.body, [crumb(ctx, course, "Simulate Round", () => drawStart(ctx, course)), el("section", { class: "sx-head" }, [el("p", { class: "sx-kick" }, `${planName(C, route)} · ${course.name}`), el("h1", { class: "sx-h1" }, "Your round, in order"),
    el("p", { class: "sp-sub" }, "Play it straight through, or tap any hole to start there.")]), box]);
}

const planName = (C, route) => (isPlan(route) ? getPlan(C.heat.meta.id, route)?.name || "Your plan" : "Cal’s plan");

/* ---------------------------------------- 3. a hole, one shot at a time ---------------------------------------- */
const KIND = { tee: "Tee shot", second: "Second shot", approach: "Approach" };
function drawHole(ctx, course, C, route, list, i) {
  if (i < 0) i = 0;
  if (i >= list.length) return drawDone(ctx, course, C, route, list);
  const s = list[i], P = planOf(C, route).find((p) => p.H.h === s.h), H = P.H, cur = P.shots.find((x) => x.i === s.i) || s;
  const pic = holePic(C.heat, H, P.shots, { cur });
  const cal = cur.k === "tee" ? H.cal.tee : cur.k === "second" ? H.cal.lay : H.cal.miss;
  const title = cur.k === "approach" ? `${cur.d} yds to the ${H.pinName ? `${H.pinName} ` : ""}pin` : cur.k === "tee" ? `${cur.d} yds to ${route === "cal" && H.cal.tee ? "Cal’s target" : "your target"}` : `${cur.d} yds to ${route === "cal" && H.cal.lay ? "Cal’s lay-up spot" : "your lay-up spot"}`;
  const info = el("div", { class: "sp-card sp-land" }, el("p", { class: "sp-mut" }, "Reading the hole…"));
  lieReader(C.heat, H).then((lie) => {
    if (!lie) { mount(info, el("p", { class: "sp-mut" }, "No lie map for this hole.")); return; }
    const tile = (k, v, cls = "") => el("div", { class: "sp-t" }, [el("span", {}, k), el("strong", { class: cls }, v)]);
    const hzT = (z) => `${z.lie === "water" ? "Water" : "Bunker"} ${z.side}${z.side === "left" || z.side === "right" ? ` · ${R(z.lo)}–${R(z.hi)}` : ""}`;
    if (cur.k !== "approach") {
      const L = landing(lie, H.g, cur), lieName = { fairway: "Fairway", rough: "Rough", bunker: "Bunker", water: "Water", green: "Green" }[L.here] || "—";
      mount(info, [el("h3", { class: "sp-h3" }, "Landing zone"), el("div", { class: "sp-tiles" }, [
        tile("The target is in", lieName, L.here === "fairway" || L.here === "green" ? "pos" : L.here === "water" ? "neg" : ""),
        tile(`Fairway width at ${cur.d}`, L.width ? `${L.width} yds` : "—"),
        ...L.hazards.slice(0, 4).map((z) => tile(z.side === "left" || z.side === "right" ? `${z.side[0].toUpperCase()}${z.side.slice(1)} (yds from the ${cur.k === "tee" ? "tee" : "shot"})` : `${z.side[0].toUpperCase()}${z.side.slice(1)} of the target`, hzT(z), z.lie === "water" ? "neg" : "warn"))]),
        L.hazards.length ? null : el("p", { class: "sp-mut" }, "No bunkers or water within 40 yds of the target.")]);
    } else {
      const G = greenOf(lie, H.g, cur);
      if (!G) { mount(info, el("p", { class: "sp-mut" }, "The green couldn’t be read from the picture.")); return; }
      const pinT = `${G.front} on, ${G.back} from the back · ${G.left <= G.right ? `${G.left} from the left` : `${G.right} from the right`}`;
      mount(info, [el("h3", { class: "sp-h3" }, "The green"), el("div", { class: "sp-tiles" }, [
        tile("Size", `${G.depth} deep · ${G.width} wide`), tile("Angle", G.angle || "—"), tile("Pin", pinT),
        tile("Around it", G.around.length ? G.around.map(([v, d]) => `${v === "water" ? "Water" : "Bunker"} ${d.join(", ")}`).join(" · ") : "No bunkers or water", G.around.some(([v]) => v === "water") ? "neg" : G.around.length ? "warn" : "")])]);
    }
  }).catch(() => mount(info, el("p", { class: "sp-mut" }, "The hole couldn’t be read.")));
  const back = el("button", { type: "button", class: "sp-ghost" }, i ? "← Back" : "← Round");
  back.addEventListener("click", () => (i ? drawHole(ctx, course, C, route, list, i - 1) : drawOrder(ctx, course, C, route)));
  const nx = list[i + 1], next = el("button", { type: "button", class: "sx-go sp-next" }, !nx ? "Finish →" : nx.h === s.h ? `Next shot · ${nx.d} yds →` : `Next · hole ${nx.h} →`);
  next.addEventListener("click", () => { drawHole(ctx, course, C, route, list, i + 1); window.scrollTo(0, 0); });
  const rail = el("nav", { class: "sp-rail", "aria-label": "Holes" }, [...new Set(list.map((x) => x.h))].map((h) => { const j = list.findIndex((x) => x.h === h), b = el("button", { type: "button", class: `${h === s.h ? "on" : ""}${j < i && h !== s.h ? " done" : ""}` }, [el("strong", {}, String(h)), el("span", {}, list.filter((x) => x.h === h).map((x) => (x.k === "tee" && x.wood ? x.club : x.d)).join(" · "))]);
    b.addEventListener("click", () => drawHole(ctx, course, C, route, list, j)); return b; }));
  const toRound = el("button", { type: "button", class: "link" }, "☰ Your round"); toRound.addEventListener("click", () => drawOrder(ctx, course, C, route));
  mount(ctx.body, [el("div", { class: "sp-top" }, [toRound, el("span", { class: "sp-mut" }, `${planName(C, route)} · shot ${i + 1} of ${list.length}`)]),
    el("div", { class: "sx-prog-bar sp-prog" }, el("i", { style: `width:${(100 * i) / list.length}%` })),
    el("div", { class: "sp-holepage" }, [rail,
      el("div", { class: "sp-picwrap" }, [el("p", { class: "sp-holeh" }, [el("strong", {}, `Hole ${H.h}`), ` · Par ${H.par} · ${H.yards} yds${H.pinName ? ` · ${H.pinName} pin` : ""}`]), pic.node]),
      el("div", { class: "sp-side" }, [
        el("div", { class: "sp-card" }, [el("p", { class: "sx-kick" }, `${KIND[cur.k]}${cur.club ? ` · ${cur.club}` : ""}`), el("h2", { class: "sp-shot" }, title),
          (() => { const sel = clubSelect(C, route, H, cur, () => { /* (update 1372) a club picked here: this hole's shots again, in place in the list */
            const fresh = planOf(C, route).find((p) => p.H.h === s.h)?.shots || []; for (let j = 0; j < list.length; j++) if (list[j].h === s.h) { const f = fresh.find((x) => x.i === list[j].i); if (f) list[j] = f; }
            drawHole(ctx, course, C, route, list, i); }); return sel ? el("label", { class: "sp-clubrow sp-clubone" }, [el("span", {}, "Club"), sel]) : null; })(),
          cal ? el("p", { class: "sp-tip" }, [el("strong", {}, `${headOf(cal.it)}. `), samples(cal.it.t)]) : el("p", { class: "sp-mut" }, cur.k === "approach" ? "Aim for the middle of the green." : "No Cal tip for this shot.")]),
        info,
        el("div", { class: "sp-btns" }, [back, next]),
      ]),
    ])]);
}
function drawDone(ctx, course, C, route, list) {
  const again = el("button", { type: "button", class: "sx-go" }, "Play it again"); again.addEventListener("click", () => drawHole(ctx, course, C, route, list, 0));
  const back = el("button", { type: "button", class: "sp-ghost" }, "Back to the round"); back.addEventListener("click", () => drawOrder(ctx, course, C, route));
  mount(ctx.body, [el("section", { class: "sx-card sx-end" }, [el("p", { class: "sx-kick" }, "Round done"), el("h1", { class: "sx-h1" }, `${list.length} shots, ${new Set(list.map((s) => s.h)).size} holes`),
    el("p", { class: "sp-sub" }, `${list.filter((s) => s.wood).length} with a driver or wood, ${list.filter((s) => !s.wood).length} with irons and wedges.`), el("div", { class: "sp-btns" }, [back, again])])]);
}

/** (update 1369) Cal's target on a hole being planned: the tee shot's read (a par 5's lay-up too) and the approach's */
function calCard(H) {
  const one = (k, c) => (c?.it ? el("p", { class: "sp-tip" }, [el("strong", {}, `${k}: ${headOf(c.it)}. `), samples(c.it.t)]) : null);
  const xs = [one("Tee shot", H.cal.tee), H.par >= 5 ? one("Lay-up", H.cal.lay) : null, one("Approach", H.cal.miss)].filter(Boolean);
  return el("div", { class: "sp-card sp-calc" }, [el("h3", { class: "sp-h3" }, "Cal\u2019s target"), ...(xs.length ? xs : [el("p", { class: "sp-mut" }, "No Cal tip for this hole yet.")])]);
}

/* ---------------------------------------- 4. your plan: drag where you'd aim ---------------------------------------- */
function drawDesign(ctx, course, C, hi, route) {
  const id = C.heat.meta.id, P = getPlan(id, route); if (!P) return drawStart(ctx, course);
  const mine = P.holes || (P.holes = {}); /* (update 1369: the plan being set up) */
  // a par 3 has nothing to plan: on to the next hole that does
  while (hi < C.holes.length && C.holes[hi].par < 4) hi++;
  if (hi >= C.holes.length) { P.complete = true; putPlan(id, P); return drawOrder(ctx, course, C, route); }
  const H = C.holes[hi], calPts = calPoints(H);
  let pts = (mine[H.h]?.pid === H.pid && mine[H.h].pts?.length === calPts.length ? mine[H.h].pts.map(([x, y]) => ({ x, y })) : calPts.map((p) => ({ ...p })));
  const dr = () => dress(C, P, H, shotsOf(H, pts)); /* (update 1372: with their clubs) */
  let shots = dr();
  const pic = holePic(C.heat, H, shots, { drag: true });
  const out = el("div", { class: "sp-card sp-read" });
  const calApp = shotsOf(H, calPts).at(-1).d;
  let lie = null; lieReader(C.heat, H).then((f) => { lie = f; read(); }).catch(() => {});
  const read = () => {
    const app = shots.at(-1), lies = shots.slice(0, -1).map((s) => (lie ? lie(s.to.x, s.to.y) : null)), diff = app.d - calApp;
    const name = (v) => ({ fairway: "fairway", rough: "rough", bunker: "bunker", water: "water", green: "green" }[v] || "—");
    mount(out, [
      el("p", { class: "sx-kick sp-blue" }, `${shots[0].club || "Tee shot"} ${shots[0].d}${lies[0] ? ` · lands in the ${name(lies[0])}` : ""}`),
      el("div", { class: "sp-big2" }, [...shots.slice(0, -1).map((s, k) => el("div", {}, [el("span", {}, k ? "Second shot" : "Tee shot"), el("strong", {}, [String(s.d), el("small", {}, " yds")])])),
        el("div", { class: "app" }, [el("span", {}, "Approach left"), el("strong", {}, [String(app.d), el("small", {}, " yds")])])]),
      el("div", { class: "sp-tiles" }, [
        ...(shots.length > 2 ? [el("div", { class: "sp-t" }, [el("span", {}, "Second lands in"), el("strong", {}, name(lies[1]))])] : []),
        el("div", { class: "sp-t" }, [el("span", {}, "vs Cal’s approach"), el("strong", {}, Math.abs(diff) < 3 ? "Same" : `${diff > 0 ? "+" : "−"}${Math.abs(diff)} yds`)]),
        /* (update 1276) the player's drive on this hole (the blue band) */
        H.range ? el("div", { class: "sp-t" }, [el("span", {}, `${C.prof?.first || "Their"} drive here`), el("strong", { class: shots[0].d < H.range.lo - 5 || shots[0].d > H.range.hi + 5 ? "neg" : "" }, `${H.range.lo}–${H.range.hi} yds`)]) : null]),
      H.range && Math.abs(H.range.shift) >= 5 ? el("p", { class: "sp-mut" }, `The field drives it ${Math.abs(H.range.shift)} yds ${H.range.shift > 0 ? "farther" : "shorter"} here than usual, so the range moves with it.`) : null,
      H.range && (shots[0].d > H.range.hi + 5) ? el("p", { class: "sp-warn" }, "Past their usual drive here.") : null,
      lies.includes("water") ? el("p", { class: "sp-warn" }, "In the water: a penalty and a drop. Aim somewhere dry.") : lies.includes("bunker") ? el("p", { class: "sp-mut" }, "In a bunker: the next shot comes out of sand.") : null,
      /* (update 1372) each shot's club: the suggestion, or yours for this hole */
      (C.book || []).length ? el("div", { class: "sp-clubs" }, [el("h3", { class: "sp-h3" }, "Clubs"), ...shots.map((sh) => el("div", { class: "sp-clubrow" }, [el("span", {}, [el("strong", {}, KIND[sh.k]), ` · ${sh.d} yds`]),
        clubSelect(C, route, H, sh, () => { shots = dr(); pic.place(shots); read(); }, P)])), el("p", { class: "sp-mut" }, clubNote(C))]) : null,
    ]);
  };
  read();
  // drag: the dot nearest where you press, then follow the finger
  let act = -1;
  const toImg = (e) => { const p = pic.svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; const m = (pic.grp || pic.svg).getScreenCTM(); /* (update 1264) the turned group's, so the point comes back in image coordinates */ return m ? p.matrixTransform(m.inverse()) : null; };
  const move = (e) => { const q = toImg(e); if (!q || act < 0) return; pts[act] = { x: q.x, y: q.y }; shots = dr(); pic.place(shots); read(); };
  pic.svg.addEventListener("pointerdown", (e) => { const q = toImg(e); if (!q) return; act = pts.reduce((b, p, k) => (Math.hypot(p.x - q.x, p.y - q.y) < Math.hypot(pts[b].x - q.x, pts[b].y - q.y) ? k : b), 0); try { pic.svg.setPointerCapture(e.pointerId); } catch { /* */ } move(e); e.preventDefault(); });
  pic.svg.addEventListener("pointermove", (e) => { if (act >= 0) move(e); });
  const up = () => { act = -1; };
  pic.svg.addEventListener("pointerup", up); pic.svg.addEventListener("pointercancel", up);
  const keep = () => { mine[H.h] = { pid: H.pid, pts: pts.map((p) => [R(p.x), R(p.y)]) }; putPlan(id, P); };
  const useCal = el("button", { type: "button", class: "sp-ghost" }, "Use Cal’s"); useCal.addEventListener("click", () => { pts = calPts.map((p) => ({ ...p })); shots = dr(); pic.place(shots); read(); });
  const nextH = C.holes.slice(hi + 1).find((x) => x.par >= 4), next = el("button", { type: "button", class: "sx-go sp-next sp-bluebtn" }, nextH ? `Use this · hole ${nextH.h} →` : "Use this · see your round →");
  next.addEventListener("click", () => { keep(); drawDesign(ctx, course, C, hi + 1, route); window.scrollTo(0, 0); });
  const prevH = [...C.holes.slice(0, hi)].reverse().find((x) => x.par >= 4), prev = el("button", { type: "button", class: "sp-ghost" }, prevH ? `← Hole ${prevH.h}` : "← Plans");
  prev.addEventListener("click", () => { keep(); if (prevH) drawDesign(ctx, course, C, C.holes.indexOf(prevH), route); else drawStart(ctx, course); });
  const nPlan = C.holes.filter((x) => x.par >= 4), at = nPlan.indexOf(H);
  mount(ctx.body, [el("div", { class: "sp-top" }, [crumb(ctx, course, "Plans", () => { keep(); drawStart(ctx, course); }), el("span", { class: "sp-mut" }, `${P.name} · hole ${at + 1} of ${nPlan.length} to plan`)]),
    el("div", { class: "sp-steps" }, nPlan.map((x, k) => el("i", { class: k < at ? "done" : k === at ? "on" : "" }))),
    el("div", { class: "sp-holepage design" }, [
      el("div", { class: "sp-picwrap" }, [el("p", { class: "sp-holeh" }, [el("strong", {}, `Hole ${H.h}`), ` · Par ${H.par} · ${H.yards} yds`]), pic.node,
        el("p", { class: "sp-mut" }, `Press, hold and drag the dot${pts.length > 1 ? "s (the tee shot, then the second)" : ""}. The dashed outline${H.par >= 5 && H.cal.lay ? "s are" : " is"} Cal’s.`)]),
      el("div", { class: "sp-side" }, [out, calCard(H) /* (update 1369) */,
        /* (update 1371) no "Planned so far" */
        el("div", { class: "sp-btns" }, [prev, useCal, next])]),
    ])]);
}
