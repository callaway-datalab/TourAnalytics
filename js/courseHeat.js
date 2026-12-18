/*
 * (update 456) Strategy Maps: a course's hole images with the scoring zones drawn over them, from the admin's two uploads
 * on Upload Data:
 *   the scoring file (CSV): one row per zone (a shot cluster) and lie on a hole and pin:
 *     course, hole, par, pin_id, pin_x, pin_y, x, y, lie, distanceRange, scoring_avg, attempts
 *     (x, y: a cluster's centre in pixels on that hole's image, shotStartX/Y_projected_Hole; pin_x / pin_y: pinX/Y_projected_Hole;
 *     (update 457) no cluster labels or radii: the zones blend into each other, and stop where the lie changes on the image;
 *     scoring_avg: the hole score, or the score to par, of everyone who played from there; yards, category optional)
 *   the images (ZIP): a folder for each course, named as it shows on the site, with an image for each hole named by its
 *     number (1.png, Hole 1.png, 1/Hole.png …). A zip inside the zip, named for the course, works too.
 * Stored in Firestore like the reports (Cloud Storage would need billing): courseHeat/{id} (the course: holes, pars, image
 * sizes, chunk counts) and courseHeat/{id}/chunks/{file_i} (the data as JSON, each image as webp, in pieces).
 */
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, writeBatch, serverTimestamp, Bytes } from "https://www.gstatic.com/firebasejs/12.12.1/firebase-firestore.js";
import { db } from "./firebase-init.js";
import { RADAR_DEG } from "./greenAim.js"; // (update 1513)
import { getDev, putDev, devKey } from "./devCache.js";

import { courseKey, sameCourse } from "./sg.js";

const CH = 900000; // characters a chunk
export const heatId = (name) => String(name || "course").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 120) || "course";

/* ------------------------------------------------ storage ------------------------------------------------ */
let listCache = null;
/** Every course with strategy maps: [{ id, name, par, yards, holes: { "1": { w, h, chunks } }, dataChunks, … }] */
export async function listHeatCourses(fresh = false) {
  if (listCache && !fresh && Date.now() - listCache.at < 60000) return listCache.list;
  let list = [];
  try { const snap = await getDocs(collection(db, "courseHeat")); list = snap.docs.map((d) => ({ ...d.data(), id: d.id })); } catch (err) { console.warn("courseHeat", err); }
  listCache = { at: Date.now(), list };
  return list;
}
export async function writeChunks(id, prefix, str, oldCount = 0) {
  const parts = []; for (let i = 0; i < str.length; i += CH) parts.push(str.slice(i, i + CH));
  for (let i = 0; i < parts.length; i++) await setDoc(doc(db, "courseHeat", id, "chunks", `${prefix}_${i}`), { data: parts[i] });
  for (let i = parts.length; i < oldCount; i++) await deleteDoc(doc(db, "courseHeat", id, "chunks", `${prefix}_${i}`)).catch(() => {});
  return parts.length;
}
/**
 * (update 985) The built maps (a course's zones and Cal's strategy, each player's past shots) saved gzipped: they were plain
 * text and a rebuild of every course took hundreds of MB. Returns { n: chunks, bytes }. readChunks reads either kind.
 */
const CHZ = 900000; // bytes a chunk
const streamBytes = async (u8, tr) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(tr)).arrayBuffer());
export async function writeChunksZ(id, prefix, str, oldCount = 0) {
  const z = await streamBytes(new TextEncoder().encode(str), new CompressionStream("gzip"));
  const n = Math.max(1, Math.ceil(z.length / CHZ));
  for (let i = 0; i < n; i++) await setDoc(doc(db, "courseHeat", id, "chunks", `${prefix}_${i}`), { z: Bytes.fromUint8Array(z.subarray(i * CHZ, (i + 1) * CHZ)) });
  for (let i = n; i < oldCount; i++) await deleteDoc(doc(db, "courseHeat", id, "chunks", `${prefix}_${i}`)).catch(() => {});
  return { n, bytes: z.length };
}
export async function readChunks(id, prefix, n) {
  const snaps = await Promise.all(Array.from({ length: n }, (_, i) => getDoc(doc(db, "courseHeat", id, "chunks", `${prefix}_${i}`))));
  const ds = snaps.map((s) => (s.exists() ? s.data() : null));
  if (ds.some((d) => d?.z != null)) { // (update 985: gzipped)
    const parts = ds.map((d) => (d?.z?.toUint8Array ? d.z.toUint8Array() : d?.z instanceof Uint8Array ? d.z : new Uint8Array(0))), all = new Uint8Array(parts.reduce((t, p) => t + p.length, 0));
    let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
    return new TextDecoder().decode(await streamBytes(all, new DecompressionStream("gzip")));
  }
  return ds.map((d) => d?.data || "").join("");
}
const dataMemo = new Map(), imgMemo = new Map();
import("./memory.js").then((m) => m.onFree("maps", "course maps", () => { dataMemo.clear(); imgMemo.clear(); lieMapMemo.clear(); })).catch(() => {}); // (update 556)
/** The course's zones: { holes: { "1": { par, yards, pins: { id: { x, y, rows: [...] } } } } } */
export async function heatData(meta) {
  const k = `${meta.id}|${meta.dataAt?.toMillis?.() ?? meta.dataAt ?? ""}`;
  // (update 1349) the device's copy of this version when it has one (the text, kept as downloaded)
  const dk = devKey(`map|${meta.id}`, `${k}|${meta.dataChunks || 0}`);
  if (!dataMemo.has(k)) dataMemo.set(k, getDev(dk).then((hit) => hit != null ? hit
    : readChunks(meta.id, "data", meta.dataChunks || 0).then((s) => { if (s) putDev(dk, `map|${meta.id}`, s); return s; }))
    .then((s) => (s ? JSON.parse(s) : { holes: {} })));
  return dataMemo.get(k);
}
/** (update 1017, shared in 1279) where a hole is played, in the picture's own pixels: { x0, y0, w, h }, or null for all of it.
 * Every shot on the hole (all its pins; the outermost 0.5% each way left out as strays), the pins and the tee (always; from
 * the card's yards when the data has none), with a margin of a
 * tenth of the hole's length (25 px at least). Kept whole when that trims little. */
/** (update 1286) the hole's tee boxes, in the picture's pixels: [[x, y], …]. The data's tee rows (ones within 20 px of each
 * other as one, by their shots); with none, one from the hole's length: the pin, back along where the longest shots are
 * played from, by the yards on the card (pixels a yard from the shots' distances to the pin). */
export function holeTees(data, n) { const H = data?.holes?.[n]; if (!H) return [];
  const T = []; for (const P of Object.values(H.pins || {})) for (const r of P?.rows || []) if (lieOf(r.lie) === "tee" && Number.isFinite(r.x) && Number.isFinite(r.y)) {
    const w = r.n || 1, o = T.find((t) => Math.hypot(t.x / t.w - r.x, t.y / t.w - r.y) < 20); if (o) { o.x += r.x * w; o.y += r.y * w; o.w += w; } else T.push({ x: r.x * w, y: r.y * w, w }); }
  if (T.length) return T.sort((a, b) => b.w - a.w).map((t) => [t.x / t.w, t.y / t.w]); // (the most played first)
  const out = []; for (const P of Object.values(H.pins || {})) { if (P?.x == null || !H.yards) continue;
    const R = (P.rows || []).filter((r) => Number.isFinite(r.x) && r.dist > 30 && lieOf(r.lie) !== "green");
    const sc = R.map((r) => Math.hypot(r.x - P.x, r.y - P.y) / r.dist).sort((a, b) => a - b), s0 = sc[Math.floor(sc.length / 2)];
    const far = [...R].sort((a, b) => b.dist - a.dist).slice(0, Math.max(3, Math.ceil(R.length / 10)));
    if (!s0 || !far.length) continue; const cx = far.reduce((t, r) => t + r.x, 0) / far.length - P.x, cy = far.reduce((t, r) => t + r.y, 0) / far.length - P.y, L = Math.hypot(cx, cy);
    if (L > 0) out.push([P.x + (cx / L) * H.yards * s0, P.y + (cy / L) * H.yards * s0]); }
  if (out.length < 2) return out; return [[out.reduce((t, p) => t + p[0], 0) / out.length, out.reduce((t, p) => t + p[1], 0) / out.length]]; }
export function holeCrop(data, n, W, Hh) { const H = data?.holes?.[n]; if (!H || !W || !Hh) return null;
    const xs = [], ys = [], keep = holeTees(data, n).map(([x, y]) => [Math.min(W, Math.max(0, x)), Math.min(Hh, Math.max(0, y))]); // always in: the tee and the pins
    for (const P of Object.values(H.pins || {})) { if (P?.x != null) keep.push([P.x, P.y]);
      for (const r of P?.rows || []) if (Number.isFinite(r.x) && Number.isFinite(r.y) && lieOf(r.lie) !== "tee") { xs.push(r.x); ys.push(r.y); } }
    if (xs.length < 20) return null;
    xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
    const q = (a, f) => a[Math.min(a.length - 1, Math.max(0, Math.round(f * (a.length - 1))))], lo = [q(xs, 0.005), q(ys, 0.005)], hi = [q(xs, 0.995), q(ys, 0.995)];
    for (const [x, y] of keep) { lo[0] = Math.min(lo[0], x); lo[1] = Math.min(lo[1], y); hi[0] = Math.max(hi[0], x); hi[1] = Math.max(hi[1], y); }
    const pad = Math.max(25, 0.1 * Math.hypot(hi[0] - lo[0], hi[1] - lo[1]));
    const x0 = Math.max(0, lo[0] - pad), y0 = Math.max(0, lo[1] - pad), x1 = Math.min(W, hi[0] + pad), y1 = Math.min(Hh, hi[1] + pad);
    if (x1 - x0 < 50 || y1 - y0 < 50 || (x1 - x0) * (y1 - y0) > 0.85 * W * Hh) return null;
    return { x0, y0, w: x1 - x0, h: y1 - y0 }; }
/** A hole's image, as a blob URL (kept for the visit). */
export async function heatImage(meta, hole) {
  const h = meta.holes?.[String(hole)];
  if (!h?.chunks) return null;
  const k = `${meta.id}|${hole}|${meta.imgAt?.toMillis?.() ?? ""}`;
  // (update 1349) the picture kept on the device too (a hole picture is a few MB, downloaded on every visit before)
  const dk = devKey(`img|${meta.id}|${hole}`, `${k}|${h.chunks}`);
  if (!imgMemo.has(k)) imgMemo.set(k, getDev(dk).then((hit) => hit instanceof Blob ? hit : readChunks(meta.id, `h${hole}`, h.chunks).then((b64) => {
    const b = new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: h.type || "image/webp" }); putDev(dk, `img|${meta.id}|${hole}`, b); return b;
  })).then(async (blob0) => {
    let blob = blob0;
    // (update 532) a phone: a big hole image made smaller once (at most 1800 pixels across), so it isn't held in memory
    // at full size; everything on the map is placed by the image's own size (meta), so nothing moves
    if (LOW_MEM && h.w && h.h && Math.max(h.w, h.h) > 1800 && typeof createImageBitmap === "function") {
      try {
        const sc = 1800 / Math.max(h.w, h.h), bmp = await createImageBitmap(blob, { resizeWidth: Math.round(h.w * sc), resizeHeight: Math.round(h.h * sc), resizeQuality: "high" });
        const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height; c.getContext("2d").drawImage(bmp, 0, 0); bmp.close?.();
        const small = await new Promise((res) => c.toBlob(res, "image/jpeg", 0.9)); c.width = 0; c.height = 0;
        if (small) blob = small;
      } catch { /* (the full image, then) */ }
    }
    return URL.createObjectURL(blob);
  }));
  return imgMemo.get(k);
}
/* (update 463) the admin's pin edits: names and deleted pins, kept on the course (so they last through a new scoring
 * file): pinNames { "hole|pin": "name" }, pinsOff ["hole|pin"] */
const pinKey = (hole, pid) => `${hole}|${pid}`;
export const pinOff = (meta, hole, pid) => (meta?.pinsOff || []).includes(pinKey(hole, pid));
// (update 561) a name typed from now on (pinNames2), else the name from where the pin sits (pinAuto, worked out by Rebuild
// maps), else an older typed name, a combined pin's name or the pin's id
export const pinLabel = (meta, hole, pid) => meta?.pinNames2?.[pinKey(hole, pid)] || meta?.pinAuto?.[pinKey(hole, pid)] || meta?.pinNames?.[pinKey(hole, pid)] || mergedOf(meta, hole).find((m) => m.id === pid)?.name || evPin(pid) || (/^\d+$/.test(pid) ? `Pin ${pid}` : String(pid).replace(/[-_]+/g, " "));
// (update 485) a pin id another event used for a different spot: "3_e978" shows as "Pin 3 · course 978"
const evPin = (pid) => { const m = /^(.+)_e([^_]+)$/.exec(String(pid)); return m ? `${/^\d+$/.test(m[1]) ? `Pin ${m[1]}` : m[1].replace(/[-_]+/g, " ")} · course ${m[2]}` : null; };
/* (update 468) combined pins: pinMerges [{ hole, id, name, of: [pin ids] }]. The combined pin sits at the pins' average
 * spot; zones of the same lie at (nearly) the same spot are averaged (by attempts), each one's distance measured again to
 * the new pin. The pins it's made of stop showing while it's there. */
const mergedOf = (meta, hole) => (meta?.pinMerges || []).filter((m) => String(m.hole) === String(hole));
const inMerge = (meta, hole, pid) => mergedOf(meta, hole).some((m) => m.of.includes(pid));
const mergeMemo = new WeakMap();
export function withMerges(meta, data) {
  if (!data || !(meta?.pinMerges || []).length) return data;
  const sig = JSON.stringify(meta.pinMerges), hit = mergeMemo.get(data);
  if (hit && hit.sig === sig) return hit.out;
  const holes = { ...data.holes };
  for (const m of meta.pinMerges) {
    const H = holes[m.hole]; if (!H) continue;
    const pins = m.of.map((id) => H.pins?.[id]).filter(Boolean); if (pins.length < 2) continue;
    const withXY = pins.filter((p) => p.x != null);
    const px = withXY.length ? withXY.reduce((t, p) => t + p.x, 0) / withXY.length : null, py = withXY.length ? withXY.reduce((t, p) => t + p.y, 0) / withXY.length : null;
    // pixels a yard (each zone's pixels from its own pin against its distance), to measure distances to the new pin
    const ratios = pins.flatMap((p) => p.x == null ? [] : p.rows.filter((r) => r.dist > 15 && lieOf(r.lie) !== "green").map((r) => Math.hypot(r.x - p.x, r.y - p.y) / r.dist)).sort((a, b) => a - b);
    const ppy = ratios.length ? ratios[Math.floor(ratios.length / 2)] : null;
    const combine = (all) => {
      const out = [];
      for (const r of all) {
        const L = lieOf(r.lie), w = r.n || 1;
        const near = out.find((o) => o.L === L && Math.hypot(o.x - r.x, o.y - r.y) <= Math.max(4, (ppy || 1) * 2));
        if (near) { const W = near.w + w; near.x = (near.x * near.w + r.x * w) / W; near.y = (near.y * near.w + r.y * w) / W; near.v = (near.v * near.w + r.v * w) / W; near.n = (near.n || 0) + (r.n || 0); near.w = W; }
        else out.push({ ...r, L, w });
      }
      return out.map(({ L, w, ...r }) => { if (ppy && px != null) { const yd = Math.hypot(r.x - px, r.y - py) / ppy, dist = L === "green" ? yd * 3 : yd; return { ...r, dist, d: `${Math.round(dist)} ${L === "green" ? "ft" : "yds"}` }; } return r; });
    };
    const rows = combine(pins.flatMap((p) => p.rows));
    // (update 482) and each shot's results, combined the same way
    const ks = [...new Set(pins.flatMap((p) => Object.keys(p.byShot || {})))];
    const byShot = ks.length ? Object.fromEntries(ks.map((k) => [k, combine(pins.flatMap((p) => p.byShot?.[k] || []))])) : undefined;
    // (update 480) its history: the pins' added up
    const hist = {}; for (const p of pins) for (const [k, n] of Object.entries(p.hist || {})) hist[k] = (hist[k] || 0) + n;
    holes[m.hole] = { ...H, pins: { ...H.pins, [m.id]: { x: px, y: py, rows, merged: m.of, hist, ...(byShot ? { byShot } : {}) } } };
  }
  const res = { ...data, holes };
  mergeMemo.set(data, { sig, out: res });
  return res;
}
/** A hole's pins that show (not deleted, not part of a combined one), in order. */
export const pinsOn = (meta, data, hole) => Object.keys(data?.holes?.[hole]?.pins || {}).filter((p) => !pinOff(meta, hole, p) && !inMerge(meta, hole, p)).sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
export async function mergePins(meta, hole, of, name) {
  const id = `merge-${Date.now().toString(36)}`;
  const pinMerges = [...(meta.pinMerges || []), { hole: String(hole), id, name: String(name || "").trim().slice(0, 60) || "Combined", of: [...of] }];
  await updateDoc(doc(db, "courseHeat", meta.id), { pinMerges });
  meta.pinMerges = pinMerges; listCache = null;
  return id;
}
export async function splitPins(meta, hole, id) {
  const pinMerges = (meta.pinMerges || []).filter((m) => !(String(m.hole) === String(hole) && m.id === id));
  await updateDoc(doc(db, "courseHeat", meta.id), { pinMerges });
  meta.pinMerges = pinMerges; listCache = null;
}
export async function renamePin(meta, hole, pid, name) {
  // (update 561) typed names go in pinNames2 (ahead of the automatic ones); a cleared one falls back to the automatic name
  const pinNames2 = { ...(meta.pinNames2 || {}) }, k = pinKey(hole, pid), t = String(name || "").trim().slice(0, 60);
  if (t) pinNames2[k] = t; else delete pinNames2[k];
  await updateDoc(doc(db, "courseHeat", meta.id), { pinNames2 }); // (the whole map replaced, so a cleared name goes)
  meta.pinNames2 = pinNames2; listCache = null;
}
export async function setPinOff(meta, hole, pid, off) {
  const k = pinKey(hole, pid), cur = new Set(meta.pinsOff || []);
  if (off) cur.add(k); else cur.delete(k);
  const pinsOff = [...cur];
  await updateDoc(doc(db, "courseHeat", meta.id), { pinsOff });
  meta.pinsOff = pinsOff; listCache = null;
}
export async function deleteHeatCourse(id) {
  const snap = await getDocs(collection(db, "courseHeat", id, "chunks"));
  for (let i = 0; i < snap.docs.length; i += 400) { const b = writeBatch(db); snap.docs.slice(i, i + 400).forEach((d) => b.delete(d.ref)); await b.commit(); }
  await deleteDoc(doc(db, "courseHeat", id));
  listCache = null;
}

/* ------------------------------------------------ the scoring file ------------------------------------------------ */
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const COLS = {
  course: ["course", "coursename", "tournamentcourse"], courseNum: ["coursenum", "coursenumber", "courseid", "coursecode"], hole: ["hole", "holenumber", "holeno"], par: ["par", "holepar"], yards: ["yards", "yardage", "holeyards"],
  pin: ["pinid", "pin", "pinlocation", "pinloc", "pinnumber"], pinX: ["pinx", "pinxprojectedhole"], pinY: ["piny", "pinyprojectedhole"],
  cluster: ["shotcluster", "cluster", "clusterid", "zone"], x: ["x", "clusterx", "centerx", "shotstartxprojectedhole"], y: ["y", "clustery", "centery", "shotstartyprojectedhole"],
  r: ["radius", "clusterradius", "r"], lie: ["lie", "clusterlie", "fromlocation"], dist: ["distancerange", "distancebin", "distancebins"], distN: ["distance", "distancetopin", "pindistance", "disttopin", "pindisttostart"], cat: ["category", "sgcategory"],
  v: ["scoringavg", "scoringaverage", "scoreavg", "avgscore", "scoring", "score", "avg"], n: ["attempts", "count", "n", "shots", "numshots"],
};
export function heatColumns(header) {
  const h = header.map(norm), out = {};
  for (const [k, names] of Object.entries(COLS)) { const i = names.map((nm) => h.indexOf(nm)).find((x) => x >= 0); if (i != null && i >= 0) out[k] = i; }
  return out;
}
/** The scoring file's rows → { [course name]: { holes } }. Throws with a plain message when columns are missing. */
export function heatFromRows(rows) {
  const ix = heatColumns(rows[0] || []);
  const need = ["course", "hole", "x", "y", "v"].filter((k) => ix[k] == null);
  if (need.length) throw new Error(`The scoring file is missing ${need.map((k) => ({ course: "course", hole: "hole", x: "x", y: "y", v: "scoring_avg" })[k]).join(", ")}.`);
  const num = (v) => { const t = String(v ?? "").trim(); if (t === "") return null; const x = Number(t); return Number.isFinite(x) ? x : null; };
  const out = {};
  let used = 0;
  for (const r of rows.slice(1)) {
    const name = String(r[ix.course] ?? "").trim(), hole = num(r[ix.hole]), x = num(r[ix.x]), y = num(r[ix.y]), v = num(r[ix.v]);
    if (!name || !hole || x == null || y == null || v == null) continue;
    const c = (out[name] ||= { holes: {}, courseNum: null });
    if (ix.courseNum != null && String(r[ix.courseNum] ?? "").trim()) c.courseNum = String(num(r[ix.courseNum]) ?? String(r[ix.courseNum]).trim());
    const H = (c.holes[hole] ||= { par: null, yards: null, pins: {} });
    if (ix.par != null && num(r[ix.par])) H.par = num(r[ix.par]);
    if (ix.yards != null && num(r[ix.yards])) H.yards = num(r[ix.yards]);
    const pid = ix.pin != null ? String(r[ix.pin] ?? "1").trim() || "1" : "1";
    const P = (H.pins[pid] ||= { x: null, y: null, rows: [] });
    if (ix.pinX != null && num(r[ix.pinX]) != null) { P.x = num(r[ix.pinX]); P.y = num(r[ix.pinY]); }
    const lie = ix.lie != null ? String(r[ix.lie] ?? "").trim() : "";
    // (update 458) the distance from the pin as a number (yards; feet on the green), else a range ("150-175 yds")
    const dn = ix.distN != null ? num(r[ix.distN]) : null, onGreen = lieOf(lie) === "green";
    const d = ix.dist != null && String(r[ix.dist] ?? "").trim() ? String(r[ix.dist]).trim() : dn != null ? `${Math.round(dn)} ${onGreen ? "ft" : "yds"}` : "";
    P.rows.push({ c: ix.cluster != null ? String(r[ix.cluster] ?? "") : "", x, y, lie, d, dist: dn,
      cat: ix.cat != null ? String(r[ix.cat] ?? "").trim() : "", v, n: ix.n != null ? Math.max(0, num(r[ix.n]) || 0) : 1 });
    used++;
  }
  if (!used) throw new Error("No rows with a course, hole, x, y and scoring average in that file.");
  for (const c of Object.values(out)) {
    c.hasN = ix.n != null;
    // (update 458) strokes to hole out (about 2 from the green) or the hole score (par or so from the green)?
    const greens = Object.values(c.holes).flatMap((H) => Object.values(H.pins).flatMap((P) => P.rows.filter((q) => lieOf(q.lie) === "green").map((q) => q.v))).sort((a, b) => a - b);
    c.toGo = greens.length ? greens[Math.floor(greens.length / 2)] < 2.6 : true;
    for (const H of Object.values(c.holes)) {
      const tees = Object.values(H.pins).flatMap((P) => P.rows.filter((q) => lieOf(q.lie) === "tee"));
      if (!H.par && tees.length) H.par = Math.round(tees.reduce((t, q) => t + q.v, 0) / tees.length); // (no par column: the tee's scoring)
      const td = tees.map((q) => q.dist).filter((x) => x != null);
      if (!H.yards && td.length) H.yards = Math.round(td.reduce((t, x) => t + x, 0) / td.length);
    }
  }
  return out;
}
/** Admin: the scoring file. Each course in it replaces that course's zones (its images stay). */
export async function uploadHeatScoring(rows, onStatus = () => {}) {
  const byCourse = heatFromRows(rows);
  const existing = await listHeatCourses(true);
  const names = Object.keys(byCourse);
  for (const [i, name] of names.entries()) {
    onStatus(`Saving ${name} (${i + 1} of ${names.length})…`);
    const data = byCourse[name], cn = data.courseNum;
    // (update 458) the same course: its course number (images in a folder named for it), else its name
    const old = (cn != null && existing.find((c) => String(c.courseNum ?? "") === String(cn))) || existing.find((c) => sameCourse(c.name, name));
    const id = old?.id || (cn != null ? `c${heatId(String(cn))}` : heatId(name));
    const holes = Object.keys(data.holes).map(Number).sort((a, b) => a - b);
    const n = Math.max(holes.at(-1) || 0, Object.keys(old?.holes || {}).length);
    const par = Array.from({ length: n }, (_, k) => data.holes[k + 1]?.par || old?.par?.[k] || null);
    const yards = Array.from({ length: n }, (_, k) => data.holes[k + 1]?.yards || old?.yards?.[k] || null);
    const json = JSON.stringify(data), { n: chunks, bytes: zBytes } = await writeChunksZ(id, "data", json, old?.dataChunks || 0); // (update 985: gzipped)
    await setDoc(doc(db, "courseHeat", id), { name, ...(cn != null ? { courseNum: String(cn) } : {}), par, yards, dataChunks: chunks, dataBytes: zBytes, /* (update 460: for Storage on Users) */ dataAt: serverTimestamp(), zones: Object.values(data.holes).reduce((t, h) => t + Object.values(h.pins).reduce((u, p) => u + p.rows.length, 0), 0) }, { merge: true });
  }
  listCache = null;
  return names;
}

/* ------------------------------------------------ the images (a zip) ------------------------------------------------ */
/** The files in a zip: [{ name, blob() }]. Stored and deflated entries (what every zip tool makes). */
export async function unzip(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  let e = -1; for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error("That isn’t a zip file.");
  const count = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
  if (p === 0xffffffff) throw new Error("That zip is too big to read here (over 4 GB). Split it into a few zips.");
  const dec = new TextDecoder();
  const out = [];
  for (let k = 0; k < count; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    if (name.endsWith("/")) continue;
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
    const raw = u8.subarray(start, start + csize);
    out.push({ name, blob: async () => (method === 0 ? new Blob([raw]) : method === 8 ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob() : (() => { throw new Error(`${name}: an unsupported kind of zip compression`); })()) });
  }
  return out;
}
const IMG = /\.(png|jpe?g|webp)$/i, JSN = /\.json$/i, ORIG = /\.orig\.json$/i; // (update 987: ORIG, a shrunk image's original size)
/**
 * (update 971) A hole image's corners, from the json beside it ({ topLeft: { x, y }, topRight, bottomLeft, bottomRight }, in
 * the shots' own x, y: feet): { tl: [x, y], tr, bl, br }, or null when it isn't that.
 */
export function readCorners(obj) {
  if (!obj || typeof obj !== "object") return null;
  const by = new Map(Object.entries(obj).map(([k, v]) => [String(k).toLowerCase().replace(/[^a-z]/g, ""), v]));
  const pt = (k) => { const v = by.get(k); const x = Number(Array.isArray(v) ? v[0] : v?.x ?? v?.X), y = Number(Array.isArray(v) ? v[1] : v?.y ?? v?.Y); return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null; };
  const c = { tl: pt("topleft"), tr: pt("topright"), bl: pt("bottomleft"), br: pt("bottomright") };
  return c.tl && c.tr && c.bl && c.br ? c : null;
}
/**
 * (update 971) The 4 corners → a function from the shots' x, y (feet) to pixels on the image (w × h, its original size):
 * the exact perspective fit through the 4 corners (so a turned or slightly skewed image is fine). null if they don't fit.
 */
export function cornerFit(c, w, h) {
  if (!c || !w || !h) return null;
  const src = [c.tl, c.tr, c.br, c.bl], dst = [[0, 0], [w, 0], [w, h], [0, h]], A = [];
  for (let i = 0; i < 4; i++) { const [X, Y] = src[i], [u, v] = dst[i]; A.push([X, Y, 1, 0, 0, 0, -u * X, -u * Y, u]); A.push([0, 0, 0, X, Y, 1, -v * X, -v * Y, v]); }
  for (let col = 0; col < 8; col++) { // (Gaussian elimination, with the largest pivot)
    let p = col; for (let r = col + 1; r < 8; r++) if (Math.abs(A[r][col]) > Math.abs(A[p][col])) p = r;
    if (Math.abs(A[p][col]) < 1e-12) return null;
    [A[col], A[p]] = [A[p], A[col]];
    for (let r = 0; r < 8; r++) { if (r === col) continue; const f = A[r][col] / A[col][col]; if (f) for (let k = col; k < 9; k++) A[r][k] -= f * A[col][k]; }
  }
  const H = A.map((r, i) => r[8] / r[i]);
  return (x, y) => { const d = H[6] * x + H[7] * y + 1; return [(H[0] * x + H[1] * y + H[2]) / d, (H[3] * x + H[4] * y + H[5]) / d]; };
}
/** The zip's files → { course name: { hole: { img, json } } } (folders, or a zip per course). (update 971: and each hole's corners json) */
export async function imagesByCourse(entries, zipName = null) { // (update 980: zipName, the course of files not in a course folder)
  // (update 973) p_hole01.jpg: the portrait copy of a hole (the site turns the landscape one itself on a phone), so not used
  const skip = (n) => /(^|\/)(__MACOSX|\.)/.test(n) || /^p[_-]/i.test(n.split("/").pop());
  const out = {};
  // (update 458) a hole: the image's own name (1.png, Hole 1.png) with its course the folder it's in, or a folder named for
  // the hole (1/Hole.png) with the course the folder above. The course folder: a course number or a course name.
  const place = (name, prefix = null) => {
    // (update 973) a folder of its own for the holes inside the course's (23/holes/hole01.jpg): the course is the one above
    const parts = name.split("/").filter((s, i, a) => i === a.length - 1 || !/^(holes?|hole[ _-]?images?|images?|imgs?|pics?|photos?|jpgs?|pngs?)$/i.test(s)), file = parts.at(-1).replace(IMG, "").replace(ORIG, "").replace(JSN, "");
    const m = file.match(/(\d{1,2})(?!.*\d)/);
    let hole = null, course = null;
    if (m && +m[1] >= 1 && +m[1] <= 18 && (parts.length >= 2 || prefix)) { hole = +m[1]; course = parts.length >= 2 ? parts.at(-2) : prefix; }
    else if (parts.length >= 2 && /^\d{1,2}$/.test(parts.at(-2)) && +parts.at(-2) >= 1 && +parts.at(-2) <= 18) { hole = +parts.at(-2); course = parts.length >= 3 ? parts.at(-3) : prefix; }
    return hole && course ? { hole, course: String(course).trim() } : null;
  };
  const put = (course, hole, x) => { const H = ((out[course] ||= {})[hole] ||= {}); H[ORIG.test(x.name) ? "orig" : JSN.test(x.name) ? "json" : "img"] = x; };
  const ok = (q) => (IMG.test(q.name) || JSN.test(q.name)) && !skip(q.name);
  for (const z of entries.filter((x) => /\.zip$/i.test(x.name) && !skip(x.name))) {
    const course = z.name.split("/").pop().replace(/\.zip$/i, "");
    const inner = await unzip(await (await z.blob()).arrayBuffer());
    for (const x of inner.filter(ok)) { const p = place(x.name, course); if (p) put(p.course === course || p.course === "CourseImages" ? course : p.course, p.hole, x); }
  }
  for (const x of entries.filter(ok)) { const p = place(x.name, zipName); if (p) put(p.course, p.hole, x); }
  return out;
}
/** An image file → webp (the same size, up to 2400 wide), as base64, with its original size (the zones' pixels). */
async function toWebp(blob) {
  const bmp = await createImageBitmap(blob);
  const w = bmp.width, h = bmp.height, s = Math.min(1, 2400 / w);
  const cv = document.createElement("canvas"); cv.width = Math.round(w * s); cv.height = Math.round(h * s);
  cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
  const out = await new Promise((res) => cv.toBlob(res, "image/webp", 0.95));
  const type = out?.type === "image/webp" ? "image/webp" : "image/png";
  const b = out?.type === "image/webp" ? out : await new Promise((res) => cv.toBlob(res, "image/png"));
  const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = rej; r.readAsDataURL(b); });
  return { b64, w, h, type };
}
/** Admin: the images zip. Each course in it gets (or replaces) its hole images. */
export async function uploadHeatImages(file, onStatus = () => {}) {
  onStatus("Reading the zip…");
  const byCourse = await imagesByCourse(await unzip(await file.arrayBuffer()), String(file.name || "").replace(/\.zip$/i, "") || null);
  const names = Object.keys(byCourse), shown = [];
  if (!names.length) throw new Error("No hole images found. Put each course in its own folder, with an image for each hole named by its number (1.png, 2.png …).");
  const rebuild = [], cornerNote = []; // (update 971) maps to rebuild (their corners changed); holes whose json couldn't be read
  const existing = await listHeatCourses(true);
  for (const [ci, name] of names.entries()) {
    // (update 458) a folder named with a course number matches that number in the scoring file; else the course's name
    // (update 980) a folder named with its courseNum and a word after it ("232_small", "232 - Albany") is that courseNum
    const numM = /^(\d+)(?:\.0+)?(?:[ _-]+[a-z][^\/]*)?$/i.exec(name), isNum = !!numM, cn = isNum ? String(Number(numM[1])) : null;
    // (update 486) a folder goes to the map with exactly that courseNum (each event keeps its own images), else one that has it
    // (update 487) first the map made for that courseNum (its id, c{courseNum}, which no upload ever relabels), then one with
    // exactly that courseNum
    // (update 977) a map with shots for that courseNum (its courseNum, or one of its courseNums) first: images went to a new,
    // empty "Course 12" when the course's shots were in a map of another id
    const hasNum = (c) => String(c.courseNum ?? "") === cn || (c.courseNums || []).map(String).includes(cn), hasData = (c) => !!(c.dataChunks || c.rawChunks);
    const old = (cn != null ? existing.find((c) => hasData(c) && String(c.courseNum ?? "") === cn) || existing.find((c) => hasData(c) && hasNum(c)) || existing.find((c) => c.id === `c${heatId(cn)}`) || existing.find(hasNum) : null) || (!isNum ? existing.find((c) => sameCourse(c.name, name)) : null);
    const id = old?.id || (cn != null ? `c${heatId(cn)}` : heatId(name));
    const holes = { ...(old?.holes || {}) };
    const nums = Object.keys(byCourse[name]).map(Number).sort((a, b) => a - b);
    let moved = false;
    for (const [k, h] of nums.entries()) {
      onStatus(`${name}: hole ${h} (${k + 1} of ${nums.length}), course ${ci + 1} of ${names.length}…`);
      const E = byCourse[name][h], before = JSON.stringify(holes[h]?.corners ?? null);
      if (E.img) {
        const img = await toWebp(await E.img.blob());
        const chunks = await writeChunks(id, `h${h}`, img.b64, holes[h]?.chunks || 0);
        holes[h] = { w: img.w, h: img.h, chunks, type: img.type, bytes: img.b64.length, ...(holes[h]?.corners && !E.json ? { corners: holes[h].corners } : {}) };
      }
      // (update 987) a shrunk image's original size (its .orig.json): the map works in the original's pixels, so x_pix / y_pix
      // measured on it land in place (the picture is drawn to that size). Only when the shape is the same.
      if (E.orig && holes[h]) {
        try { const o = JSON.parse(await (await E.orig.blob()).text()), W0 = Number(o.originalWidth), H0 = Number(o.originalHeight);
          if (W0 > 0 && H0 > 0 && Math.abs(W0 / H0 - holes[h].w / holes[h].h) < 0.02 * (holes[h].w / holes[h].h)) holes[h] = { ...holes[h], w: W0, h: H0 }; } catch { /* (not json) */ }
      }
      // (update 971) the image's corners (feet), from the json beside it: the shots are put on the image with them
      if (E.json && holes[h]) {
        let c = null; try { c = readCorners(JSON.parse(await (await E.json.blob()).text())); } catch { /* (not json) */ }
        if (c) holes[h] = { ...holes[h], corners: c }; else cornerNote.push(`${name} hole ${h}`);
      }
      if (JSON.stringify(holes[h]?.corners ?? null) !== before) moved = true;
      moved = true; // (update 988) any new image: the course rebuilt, so its check against the pictures is current
    }
    if (moved && old?.rawChunks) rebuild.push(id);
    const n = Math.max(...Object.keys(holes).map(Number));
    const par = Array.from({ length: n }, (_, k) => old?.par?.[k] || null);
    await setDoc(doc(db, "courseHeat", id), { name: old?.name || (isNum ? `Course ${cn}` : name), ...(cn != null ? { courseNum: cn } : {}), holes, par: old?.par?.length ? old.par : par, imgAt: serverTimestamp(), ...(rebuild.includes(id) ? { needsBuild: true } : {}) }, { merge: true });
    shown.push(old?.name || (isNum ? `Course ${cn} (its name comes with the scoring file)` : name));
  }
  listCache = null;
  return Object.assign(shown, { rebuild, cornerNote });
}

/**
 * (update 978) Admin: every course's hole images (and corners) deleted. A course with no shots goes entirely; one with shots
 * keeps them (marked for rebuilding when its shots had been put on the images by corners). Returns how many courses.
 */
export async function deleteAllImages(onStatus = () => {}) {
  const all = (await listHeatCourses(true)).filter((c) => Object.keys(c.holes || {}).length);
  for (const [i, c] of all.entries()) {
    onStatus(`Deleting ${c.name}\u2019s images (${i + 1} of ${all.length})\u2026`);
    if (!c.dataChunks && !c.rawChunks) { await deleteHeatCourse(c.id); continue; }
    for (const [h, H] of Object.entries(c.holes || {})) for (let k = 0; k < (H?.chunks || 0); k++) await deleteDoc(doc(db, "courseHeat", c.id, "chunks", `h${h}_${k}`)).catch(() => {});
    const hadCorners = Object.values(c.holes || {}).some((H) => H?.corners);
    await updateDoc(doc(db, "courseHeat", c.id), { holes: {}, ...(hadCorners && c.rawChunks ? { needsBuild: true } : {}) });
  }
  listCache = null;
  return all.length;
}

/** (update 982) Admin: every Strategy Maps course deleted: its images, corners, shots and maps. Returns how many. */
export async function deleteAllCourses(onStatus = () => {}) {
  const all = await listHeatCourses(true);
  for (const [i, c] of all.entries()) { onStatus(`Deleting ${c.name} (${i + 1} of ${all.length})\u2026`); await deleteHeatCourse(c.id); }
  listCache = null;
  return all.length;
}

/**
 * (update 977) Admin: an "images only" map's hole images (and corners) moved onto the map with that course's shots, and the
 * empty one deleted. The map is marked for rebuilding (its shots put on the images by the corners).
 */
export async function attachImages(fromId, toId, onStatus = () => {}) {
  const all = await listHeatCourses(true), from = all.find((c) => c.id === fromId), to = all.find((c) => c.id === toId);
  if (!from || !to) throw new Error("One of those courses isn\u2019t there any more.");
  const holes = { ...(to.holes || {}) }, nums = Object.keys(from.holes || {}).map(Number).sort((a, b) => a - b);
  for (const [k, h] of nums.entries()) {
    onStatus(`Moving hole ${h} (${k + 1} of ${nums.length})\u2026`);
    const H = from.holes[h], str = await readChunks(fromId, `h${h}`, H.chunks || 0);
    if (!str) continue;
    const chunks = await writeChunks(toId, `h${h}`, str, holes[h]?.chunks || 0);
    holes[h] = { ...H, chunks };
  }
  await setDoc(doc(db, "courseHeat", toId), { holes, imgAt: serverTimestamp(), ...(to.rawChunks ? { needsBuild: true } : {}) }, { merge: true });
  onStatus("Removing the empty one\u2026");
  await deleteHeatCourse(fromId);
  listCache = null;
  return to;
}

/* ------------------------------------------------ the zones ------------------------------------------------ */
const lieOf = (s) => { const t = String(s || "").toLowerCase(); return /green/.test(t) && !/fringe/.test(t) ? "green" : /tee/.test(t) ? "tee" : /bunker|sand/.test(t) ? "bunker" : /fringe|fairway|fwy/.test(t) ? "fairway" : /rough|other|native|primary|intermediate/.test(t) ? "rough" : /water|drop/.test(t) ? "water" : t; };
const rangeOf = (s) => {
  const t = String(s || "").toLowerCase(), unit = /ft|feet/.test(t) ? "ft" : /yd|yard/.test(t) ? "yds" : /tee|driver|wood|iron/.test(t) ? "tee" : "";
  const ns = (t.match(/\d+(\.\d+)?/g) || []).map(Number);
  if (unit === "tee" || !ns.length) return { unit, lo: null, hi: null };
  if (/^\s*[<]|under|inside|less/.test(t)) return { unit, lo: 0, hi: ns[0] };
  if (/^\s*[>]|over|\+/.test(t)) return { unit, lo: ns[0], hi: ns[0] * 1.5 };
  return { unit, lo: ns[0], hi: ns[1] ?? ns[0] };
};
const catOf = (row) => {
  const c = String(row.cat || "").toLowerCase();
  if (c) return /tee/.test(c) ? "OTT" : /putt/.test(c) ? "PUTT" : /around|arg/.test(c) ? "ARG" : "APP";
  const lie = lieOf(row.lie), r = rangeOf(row.d);
  if (lie === "green" || r.unit === "ft") return "PUTT";
  if (lie === "tee" || r.unit === "tee") return "OTT";
  if (r.hi != null && r.hi <= 30) return "ARG";
  return "APP";
};
/** A player's strokes gained a shot, by part of the game, distance and lie (from their stats rounds), for the zones. */
export function skillIndex(rounds) {
  const m = new Map(), add = (k, sg, w) => { const a = m.get(k) || m.set(k, { sg: 0, w: 0 }).get(k); a.sg += sg; a.w += w; };
  const bands = new Map();
  for (const rd of rounds || []) for (const s of rd.shots || []) {
    if (!s.cat) continue;
    const w = s.w || 1, lie = lieOf(s.lie), d = s.dist || "";
    add(`${s.cat}|*|*`, s.sg, w); if (lie) add(`${s.cat}|*|${lie}`, s.sg, w);
    if (d) { add(`${s.cat}|${d}|*`, s.sg, w); if (lie) add(`${s.cat}|${d}|${lie}`, s.sg, w); (bands.get(s.cat) || bands.set(s.cat, new Set()).get(s.cat)).add(d); }
  }
  return { m, bands };
}
/** The player's edge from a zone row: strokes gained a shot there, pulled toward their wider numbers when there are few shots. */
export function skillFor(ix, row) {
  if (!ix) return null;
  const cat = catOf(row), lie = lieOf(row.lie), rr = rangeOf(row.d);
  let band = null;
  if (rr.lo != null) {
    let best = -1;
    for (const b of ix.bands.get(cat) || []) { const q = rangeOf(b); if (q.unit !== rr.unit || q.lo == null) continue; const ov = Math.min(q.hi, rr.hi) - Math.max(q.lo, rr.lo), mid = (rr.lo + rr.hi) / 2; const sc = ov > 0 ? ov : mid >= q.lo && mid <= q.hi ? 0.5 : -1; if (sc > best) { best = sc; band = b; } }
    if (best < 0) band = null;
  } else if (rr.unit === "tee" && row.d) band = [...(ix.bands.get(cat) || [])].find((b) => norm(b) === norm(row.d)) || null;
  const K = 25, get = (k) => ix.m.get(k);
  const chain = [`${cat}|*|*`, lie ? `${cat}|*|${lie}` : null, band ? `${cat}|${band}|*` : null, band && lie ? `${cat}|${band}|${lie}` : null].filter(Boolean);
  let est = 0, shots = 0;
  for (const k of chain) { const a = get(k); if (!a || !a.w) continue; const s = a.sg / a.w; est = (a.w * s + K * est) / (a.w + K); shots = a.w; }
  return { sg: est, shots, cat, band, lie };
}
/** A pin's zones: rows with the same cluster together, each with its scoring (to par; the player's too) and how it compares
 *  with zones the same distance from the pin (what makes a zone one to aim at or to stay away from). */
/*
 * (update 480) A shot-level file's zones are small and each has only a few shots, so their averages jump about (a
 * splotchy map). Smoothed before they're drawn: merged into bigger zones (about 3 yards across by the green, growing to
 * 16 yards far out), then each pulled toward the zones of the same lie around it, the more so the fewer shots it has.
 */
const smoothMemo = new WeakMap();
export function smoothPin(pin) {
  if (smoothMemo.has(pin)) return smoothMemo.get(pin);
  const rows = pin.rows || [];
  if (rows.length < 40 || pin.x == null) { smoothMemo.set(pin, pin); return pin; }
  const ratios = rows.filter((r) => r.dist > 15 && lieOf(r.lie) !== "green").map((r) => Math.hypot(r.x - pin.x, r.y - pin.y) / r.dist).sort((a, b) => a - b);
  const ppy = ratios.length ? ratios[Math.floor(ratios.length / 2)] : 3;
  const ydOf = (r) => (r.dist == null ? Math.hypot(r.x - pin.x, r.y - pin.y) / ppy : lieOf(r.lie) === "green" ? r.dist / 3 : r.dist);
  const bandOf = (yd) => (yd < 15 ? 3 : yd < 40 ? 5 : yd < 90 ? 8 : yd < 170 ? 12 : 16);
  const cells = new Map();
  for (const r of rows) {
    const L = lieOf(r.lie) || "any", yd = ydOf(r), band = bandOf(yd), size = band * ppy, w = r.n || 1;
    const k = `${L}|${band}|${Math.floor(r.x / size)}|${Math.floor(r.y / size)}`;
    const c = cells.get(k) || cells.set(k, { L, lie: r.lie, band, sx: 0, sy: 0, sv: 0, sd: 0, wd: 0, n: 0 }).get(k);
    c.sx += r.x * w; c.sy += r.y * w; c.sv += r.v * w; c.n += w; if (r.dist != null) { c.sd += r.dist * w; c.wd += w; }
  }
  const cs = [...cells.values()].map((c) => ({ ...c, x: c.sx / c.n, y: c.sy / c.n, v: c.sv / c.n, dist: c.wd ? c.sd / c.wd : null }));
  // each pulled toward its neighbours of the same lie (within about two of its own widths), weighted by their shots
  const K = 12;
  const byL = new Map(); for (const c of cs) (byL.get(c.L) || byL.set(c.L, []).get(c.L)).push(c);
  for (const c of cs) {
    const R = c.band * ppy * 2.2; let s0 = 0, w0 = 0;
    for (const o of byL.get(c.L)) { if (o === c) continue; const d = Math.hypot(o.x - c.x, o.y - c.y); if (d > R) continue; const w = o.n * Math.exp(-2 * (d / R) ** 2); s0 += o.v * w; w0 += w; }
    c.vs = w0 ? (c.n * c.v + K * (s0 / w0)) / (c.n + K) : c.v;
  }
  const out = { ...pin, rows: cs.map((c) => ({ x: c.x, y: c.y, lie: c.lie, d: c.dist != null ? `${Math.round(c.dist)} ${c.L === "green" ? "ft" : "yds"}` : "", dist: c.dist, v: c.vs, raw: c.v, n: c.n })) };
  smoothMemo.set(pin, out);
  return out;
}
/**
 * (update 482) Where one shot finished: a pin's zones from the shots played next (shot 2's starting spots are where shot 1
 * finished), coloured by the strokes to hole out from there. k: the shot (1 the tee shot); 0 or none, every shot.
 */
const shotMemo = new WeakMap();
export function pinForShot(pin, k) {
  if (!pin || !k) return pin;
  const m = shotMemo.get(pin) || shotMemo.set(pin, new Map()).get(pin);
  if (!m.has(k)) m.set(k, { x: pin.x, y: pin.y, hist: pin.hist, rows: shotRows(pin, k), shot: k });
  return m.get(k);
}
/* (update 1498) where shot k finished, never back where shot k is played from: a row farther from the pin than nearly every
   spot shot k starts (the 20th percentile of the shot before's map, less 10 yds) is a drop or a punch-out back in the drive
   zone (a par 5's Shot 2 showed the drive zone in red) */
const yd0 = (r) => (r.dist == null ? null : /^green$/i.test(r.lie) ? r.dist / 3 : r.dist);
function shotRows(pin, k) {
  const rows = pin.byShot?.[k] || [], prev = k >= 2 ? pin.byShot?.[k - 1] : null;
  if (!prev?.length) return rows;
  const ds = []; for (const r of prev) { const d = yd0(r); if (d != null) for (let i = 0; i < Math.min(r.n || 1, 50); i++) ds.push(d); }
  if (ds.length < 20) return rows;
  ds.sort((a, b) => a - b); const cut = ds[Math.floor(ds.length * 0.2)] - 10;
  return rows.filter((r) => { const d = yd0(r); return d == null || d <= cut; });
}
/** (update 482) The shots a hole's filter offers: shot 1 on a par 3, 1 and 2 on a par 4, 1 to 3 on a par 5. */
export const shotsFor = (par) => Array.from({ length: Math.max(1, Math.min(2, (par || 4) - 2)) }, (_, i) => i + 1); // (update 747: a par 5 too: Shot 1 and Shot 2)
export function zonesOf(pin0, par, ix = null, { toGo = false, yards = null, dense = false, played = null } = {}) {
  const pin = dense ? smoothPin(pin0) : pin0;
  const toPar = (v) => (v >= 1.5 ? v - par : v);
  // (update 458) strokes to hole out from a spot (the scoring file's usual kind): the hole score from there is the shots
  // already played plus those, taken as in regulation: none from the tee, one from where tee shots finish, on a par 5 two
  // from the lay-up range, and par less two from the green and around it (within 30 yards)
  const yd = (r) => (r.dist == null ? null : lieOf(r.lie) === "green" ? r.dist / 3 : r.dist);
  const shotsIn = (r) => { if (played != null) return played; /* (update 482: one shot's results: exactly that many played) */ const L = lieOf(r.lie), d = yd(r); if (L === "tee") return 0; if (par <= 3) return 1; if (L === "green" || (d != null && d <= 30)) return par - 2; if (par >= 5 && d != null && yards && d < yards - 320) return 2; return 1; };
  // (update 457) a zone: a cluster centre and its lie (rows at the same centre and lie, at different distances, together)
  const by = new Map();
  for (const r of pin.rows) { const L = lieOf(r.lie) || "any", k = `${r.c}|${Math.round(r.x)}|${Math.round(r.y)}|${L}`; const z = by.get(k) || by.set(k, { id: k, L, rows: [], sx: 0, sy: 0, n: 0, k: 0 }).get(k); z.rows.push(r); const w = r.n || 1; z.sx += r.x * w; z.sy += r.y * w; z.k += w; z.n += r.n || 0; }
  const zs = [...by.values()].map((z) => {
    const rows = z.rows.map((r) => { const k = toGo ? shotsIn(r) : null, f = toGo ? r.v + k - par : toPar(r.v), sk = ix ? skillFor(ix, r) : null; return { ...r, k, f, p: sk ? f - sk.sg : null, sk }; });
    const W = rows.reduce((t, r) => t + (r.n || 1), 0) || 1, avg = (g) => rows.reduce((t, r) => t + g(r) * (r.n || 1), 0) / W;
    const field = avg((r) => r.f), player = ix ? avg((r) => r.p) : null;
    // what zones are compared on: strokes to hole out (or the score, when that's what the file has), and the yards out
    const raw = toGo ? avg((r) => r.v) : field, rawP = ix ? raw - (field - player) : null;
    const ds = rows.map(yd).filter((x) => x != null), dy = ds.length ? ds.reduce((t, x) => t + x, 0) / ds.length : null;
    return { id: z.id, L: z.L, x: z.sx / z.k, y: z.sy / z.k, n: z.n, rows, field, player, raw, rawP, dy, toGo, k: toGo ? Math.round(avg((r) => r.k)) : null };
  });
  // how far a zone's colour reaches: past its nearest neighbour (so the zones blend smoothly into each other), and at
  // least the usual spacing between zones on this pin
  const nnOf = (z) => { let nn = Infinity; for (const o of zs) if (o !== z) nn = Math.min(nn, Math.hypot(o.x - z.x, o.y - z.y)); return nn; };
  const nns = zs.map(nnOf).filter(Number.isFinite).sort((a, b) => a - b), med = nns.length ? nns[Math.floor(nns.length / 2)] : 40;
  zs.forEach((z, i) => { const nn = nnOf(z); z.rk = Math.max(med * 1.4, Number.isFinite(nn) ? nn * 1.25 : med * 1.4, 6); z.r = Math.min(z.rk * 0.5, med * 0.7); });
  const hasPin = pin.x != null && pin.y != null;
  // how far from the pin: the file's distance in yards, else measured on the image (pixels, the same for every zone)
  const pxPerYd = (() => { const q = zs.filter((z) => z.dy > 20 && hasPin); if (!q.length) return null; const r = q.map((z) => Math.hypot(z.x - pin.x, z.y - pin.y) / z.dy).sort((a, b) => a - b); return r[Math.floor(r.length / 2)]; })();
  for (const z of zs) z.dp = z.dy != null ? z.dy : hasPin ? Math.hypot(z.x - pin.x, z.y - pin.y) / (pxPerYd || 1) : 0;
  const total = zs.reduce((t, z) => t + (z.n || 1), 0);
  return { zones: zs, total, hasPin: hasPin || zs.some((z) => z.dy != null), hasN: zs.some((z) => (z.n || 0) > 1) };
}
/** Each zone against the zones about as far from the pin (the field's or the player's scoring), and the key ones. */
export function keyZones({ zones, total, hasPin, hasN }, usePlayer = false) {
  // (update 458) each zone against the zones about as far from the pin (within 12%, or 4 yards close in) on strokes to hole
  // out: better than them is somewhere to aim, worse somewhere to stay away from. The tee isn't a zone to aim at.
  const raw = (z) => (usePlayer && z.rawP != null ? z.rawP : z.raw ?? z.field);
  const play = zones.filter((z) => z.L !== "tee");
  const avgAll = play.reduce((t, z) => t + raw(z), 0) / (play.length || 1);
  for (const z of zones) {
    z.v = usePlayer && z.player != null ? z.player : z.field;
    if (z.L === "tee") { z.diff = 0; z.ref = raw(z); continue; }
    let s = 0, w = 0;
    for (const o of play) { if (o === z) continue; const near = hasPin ? Math.abs(o.dp - z.dp) <= Math.max(0.12 * z.dp, 4) : true; if (near) { s += raw(o) * (o.n || 1); w += o.n || 1; } }
    z.ref = w ? s / w : avgAll; z.diff = raw(z) - z.ref;
  }
  const ns = play.map((z) => z.n || 1).sort((a, b) => a - b), minN = hasN ? Math.max(3, 0.25 * (ns[Math.floor(ns.length / 2)] || 0)) : 0; // (enough shots: a quarter of the usual zone's)
  const sig = (z) => Math.abs(z.diff) * (hasN ? Math.sqrt(Math.min(z.n || 1, 200)) : 1);
  const pick = (f) => play.filter((z) => (z.n || 1) >= minN && f(z)).sort((a, b) => sig(b) - sig(a)).slice(0, 3);
  const target = pick((z) => z.diff <= -0.05), avoid = pick((z) => z.diff >= 0.05);
  for (const z of zones) z.key = null;
  target.forEach((z, i) => { z.key = { kind: "target", n: i + 1 }; });
  avoid.forEach((z, i) => { z.key = { kind: "avoid", n: i + 1 }; });
  return { target, avoid };
}

/* ------------------------------------------------ drawing ------------------------------------------------ */
// matplotlib's RdBu_r (blue: birdie, white: par, red: bogey)
const RDBU = [[5, 48, 97], [33, 102, 172], [67, 147, 195], [146, 197, 222], [209, 229, 240], [247, 247, 247], [253, 219, 199], [244, 165, 130], [214, 96, 77], [178, 24, 43], [103, 0, 31]];
const rdbu = (t) => { const x = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0.5)) * (RDBU.length - 1), i = Math.min(RDBU.length - 2, Math.floor(x)), f = x - i; return RDBU[i].map((c, k) => Math.round(c + (RDBU[i + 1][k] - c) * f)); };
/** As in the course report: par 3s and 4s from −0.5 to +0.5, par 5s from −1 to +0.5 (par in the middle of each). */
// (update 947) white at par, full red half a stroke over; (update 948) full blue half a stroke under, or a whole stroke
// under on a par 5 (eagle: 4.0). The colour says which way a spot leans: blue, more birdies (eagles on a par 5) than bogeys
// (update 1529) wider: full blue 0.8 under par (1.3 on a par 5), full red 0.8 over, so 3.3 and 3.5 on a par 4 no longer look the same
export const scoreT = (v, par) => Math.max(0, Math.min(1, v < 0 ? 0.5 + 0.5 * v / (par >= 5 ? 1.3 : 0.8) : 0.5 + 0.5 * v / 0.8));
/** The zones over an image: mode "zones" (aim / avoid against zones as far out) or "score" (the scoring itself). */
// (update 461) a canvas as big as it shows (zoomed in too, so it stays sharp), kept under what phones allow (~16 MP)
// (update 532) a phone: each canvas at most 2.5 million pixels (about 10 MB); a computer 14 million. iPhones reload the
// page when pictures take too much memory, and a zoomed-in map would otherwise ask for several times that
const sizeOf = (canvas) => { const box = canvas.getBoundingClientRect(); let k = Math.min(2, window.devicePixelRatio || 1); const cap = LOW_MEM ? 2.5e6 : 14e6, a = box.width * box.height * k * k; if (a > cap) k *= Math.sqrt(cap / a); return { cw: Math.max(1, Math.round(box.width * k)), ch: Math.max(1, Math.round(box.height * k)), k }; };
// (rot: turned upright for phones, tee at the bottom: the image's (x, y) shows at (y, W − x))
export const toDisp = (x, y, W, rot) => (rot ? [y, W - x] : [x, y]);
export const toImg = (dx, dy, W, rot) => (rot ? [W - dy, dx] : [dx, dy]);
/** The hole image itself on a canvas (turned when rot). */
export function paintBase(canvas, img, { W, H, rot = false }) {
  const { cw, ch } = sizeOf(canvas);
  canvas.width = cw; canvas.height = ch;
  const ctx = canvas.getContext("2d"); ctx.clearRect(0, 0, cw, ch);
  if (!img?.naturalWidth) return;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  // (update 461) shrunk in halves to near the size shown, then the last step: a big drop in one go leaves jagged edges
  const tw = rot ? ch : cw, th = rot ? cw : ch;
  let src = img, sw = img.naturalWidth, sh = img.naturalHeight;
  const tmp = []; // (update 513: the in-between canvases, emptied after: a phone's canvas memory is small)
  while (sw / 2 >= tw * 1.05 && sh / 2 >= th * 1.05) { const c = document.createElement("canvas"); c.width = Math.round(sw / 2); c.height = Math.round(sh / 2); const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(src, 0, 0, c.width, c.height); src = c; sw = c.width; sh = c.height; tmp.push(c); }
  if (rot) { ctx.save(); ctx.translate(0, ch); ctx.rotate(-Math.PI / 2); ctx.drawImage(src, 0, 0, ch, cw); ctx.restore(); }
  else ctx.drawImage(src, 0, 0, cw, ch);
  freeCanvases(tmp);
}
/*
 * (update 457) The lie on the image: every zone's centre shows what its lie looks like on this hole (a few pixels around
 * it: fairway stripes, rough, sand, green…). Each pixel takes the lie of the zone centre it looks most like; pixels that
 * look like none of them (trees, water, paths…) take none. A zone only colours pixels of its own lie, so the colour
 * stops at the edge of the fairway and the rough's starts on the other side.
 */
const pixMemo = new WeakMap();
function pixelsOf(img, gw, gh) {
  const m = pixMemo.get(img);
  if (m && m.gw === gw && m.src === img.src) return m.data;
  const c = document.createElement("canvas"); c.width = gw; c.height = gh;
  const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0, gw, gh);
  let data = null; try { data = g.getImageData(0, 0, gw, gh).data; } catch { data = null; }
  c.width = 0; c.height = 0; // (update 513: its memory back now)
  pixMemo.set(img, { gw, src: img.src, data });
  return data;
}
function lieMap(img, zones, W, gw, gh, learn = null) {
  const px = img?.naturalWidth ? pixelsOf(img, gw, gh) : null;
  // (update 465) what each lie looks like: learned from every pin's zones on the hole (learn), not just this pin's, so a
  // bunker with no shots from it on this pin is still known as a bunker (not taken for the nearest look: fairway)
  if (learn?.length) zones = learn;
  const lies = [...new Set(zones.map((z) => z.L))];
  if (!px || lies.length < 2) return null; // (one lie, or no picture to read: no edges to find)
  const s = gw / W, at = (i, j) => { const o = (j * gw + i) * 4; return [px[o], px[o + 1], px[o + 2], px[o + 3]]; };
  // (update 464) only the course itself: see-through pixels (round the hole) and near-black ones are no lie, and a zone
  // centre sitting on them (out of bounds, "Other") teaches nothing about what a lie looks like
  const blank = (c) => c[3] < 128 || c[0] + c[1] + c[2] < 45;
  // the look of each zone centre: the average of the pixels close around it
  let samples = zones.map((z) => { const ci = Math.round(z.x * s), cj = Math.round(z.y * s); let r = 0, g = 0, b = 0, n = 0;
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) if (i >= 0 && j >= 0 && i < gw && j < gh) { const c = at(i, j); if (blank(c)) continue; r += c[0]; g += c[1]; b += c[2]; n++; }
    return n ? { L: lies.indexOf(z.L), c: [r / n, g / n, b / n], x: z.x, y: z.y } : null; }).filter(Boolean);
  // a centre right on an edge can look like the lie next door: dropped when it's nearer another lie's usual look
  const med = lies.map((_, li) => { const cs = samples.filter((q) => q.L === li).map((q) => q.c); if (!cs.length) return null; return [0, 1, 2].map((k) => cs.map((c) => c[k]).sort((a, b) => a - b)[Math.floor(cs.length / 2)]); });
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  samples = samples.filter((q) => { const own = d2(q.c, med[q.L]); return !med.some((m, li) => m && li !== q.L && d2(q.c, m) + 300 < own); });
  // (update 466) and one that looks unlike most of its own lie (a "rough" centre sitting on sand, say on a bunker's lip):
  // dropped too, so sand, paths and the like aren't learned as that lie (with no bunker shots, nothing else would say so)
  samples = samples.filter((q, _, all) => {
    const own = all.filter((o) => o.L === q.L); if (own.length < 4) return true;
    const ds = own.map((o) => Math.sqrt(d2(o.c, med[q.L]))).sort((a, b) => a - b), mid = ds[Math.floor(ds.length / 2)];
    return Math.sqrt(d2(q.c, med[q.L])) <= Math.max(30, mid * 2.5);
  });
  if (!samples.length) return null;
  // the spread of each lie's own look (how far a pixel can be from it and still count)
  // (update 466) how far a pixel can be from a lie's look and still count: from how much that lie's own centres vary on
  // this hole (flat rough: tight, so a bunker's shading a few shades off isn't rough; striped fairway: looser)
  // (each centre against its three closest-looking centres of the same lie: a lie that looks two ways, green rough and tan
  // rough, keeps a tight tolerance for each look)
  for (const q of samples) {
    const ds = samples.filter((o) => o !== q && o.L === q.L).map((o) => Math.sqrt(d2(o.c, q.c))).sort((a, b) => a - b).slice(0, 3);
    const spread = ds.length ? ds[Math.floor(ds.length / 2)] : 10, t = Math.max(20, Math.min(42, 3 * spread + 12));
    q.tol = t * t;
  }
  const cls = new Int8Array(gw * gh).fill(-1);
  const cache = new Map();
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const o = (j * gw + i) * 4;
    if (px[o + 3] < 128 || px[o] + px[o + 1] + px[o + 2] < 45) { cls[j * gw + i] = -1; continue; }
    const key = ((px[o] >> 2) << 12) | ((px[o + 1] >> 2) << 6) | (px[o + 2] >> 2);
    let L = cache.get(key);
    if (L === undefined) { let bd = Infinity; L = -1; const c = [px[o], px[o + 1], px[o + 2]]; let bq = null; for (const q of samples) { const d = d2(c, q.c); if (d < bd) { bd = d; L = q.L; bq = q; } } if (bq && bd > bq.tol) L = -1; cache.set(key, L); }
    cls[j * gw + i] = L;
  }
  // (update 965) mowing stripes: a fairway's other shade (or the rough's) reads as no lie, as the lie's look is learned from
  // the shots, which mostly sit on one shade; so the heat came out striped. A pixel with no lie, green-looking and not far
  // off that lie's look, between two pixels of the same fairway or rough close by (along its row or its column), is that lie
  { const grassL = lies.map((l, li) => (/^(fairway|rough)$/i.test(String(l)) ? li : -1)).filter((li) => li >= 0);
    if (grassL.length) { const reach = Math.max(4, Math.round(gw * 0.012)), N0 = gw * gh, lo = new Int8Array(N0), ld = new Int16Array(N0), add = [];
      const scan = (len, step, startOf, count) => { for (let a0 = 0; a0 < count; a0++) { const st0 = startOf(a0); let lastL = -1, lastD = 32000;
          for (let t = 0; t < len; t++) { const k = st0 + t * step, c = cls[k]; if (c >= 0) { lastL = c; lastD = 0; } else lastD = Math.min(32000, lastD + 1); lo[k] = lastL; ld[k] = lastD; }
          lastL = -1; let lastR = 32000;
          for (let t = len - 1; t >= 0; t--) { const k = st0 + t * step, c = cls[k]; if (c >= 0) { lastL = c; lastR = 0; continue; } lastR = Math.min(32000, lastR + 1);
            if (lastL >= 0 && lastL === lo[k] && grassL.includes(lastL) && ld[k] + lastR <= 2 * reach) add.push(k, lastL); } } };
      scan(gw, 1, (j0) => j0 * gw, gh); // along each row
      scan(gh, gw, (i0) => i0, gw);     // along each column
      for (let q = 0; q < add.length; q += 2) { const k = add[q], L0 = add[q + 1]; if (cls[k] !== -1) continue; const o = k * 4;
        if (px[o + 3] < 128 || px[o] + px[o + 1] + px[o + 2] < 45 || px[o + 1] < px[o] || px[o + 1] < px[o + 2]) continue; // (green-looking only: not sand, a path or water)
        if (med[L0] && d2([px[o], px[o + 1], px[o + 2]], med[L0]) > 70 * 70) continue;
        cls[k] = L0; } } }
  // tidy: a pixel takes the lie most of its neighbours have (mowing stripes and specks don't make edges)
  const out = new Int8Array(cls.length), cnt = new Int16Array(lies.length + 1);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    cnt.fill(0);
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= gw || y >= gh) continue; cnt[cls[y * gw + x] + 1]++; }
    let best = 0; for (let k = 1; k < cnt.length; k++) if (cnt[k] > cnt[best]) best = k;
    const o = (j * gw + i) * 4;
    out[j * gw + i] = px[o + 3] < 128 || px[o] + px[o + 1] + px[o + 2] < 45 ? -1 : cnt[best] >= 4 ? best - 1 : cls[j * gw + i];
  }
  // (update 466) a lie only where it can be reached from its own zone centres without crossing an edge: each lie spreads out
  // from its centres over pixels that look like it, stopping wherever the colour jumps (against four pixels back too, so a
  // blurred edge or a gradual shade still stops it). A bunker's shaded lip that looks a little like the rough next to it, but sits across the bunker's edge,
  // stays no lie.
  const N = gw * gh, reach = new Int8Array(N).fill(-1), par = new Int32Array(N).fill(-1), queue = new Int32Array(N);
  const cd = (a, b) => { const x = a * 4, y = b * 4; return (px[x] - px[y]) ** 2 + (px[x + 1] - px[y + 1]) ** 2 + (px[x + 2] - px[y + 2]) ** 2; };
  const grassSet = new Set(lies.map((l, li) => (/^(fairway|rough)$/i.test(String(l)) ? li : -1)).filter((li) => li >= 0)); // (update 965)
  const STEP = 26 * 26, STEP4 = 30 * 30; // (one pixel, and four back: a soft edge or a shaded lip adds up over a few pixels)
  for (let li = 0; li < lies.length; li++) {
    let qh = 0, qt = 0;
    for (const q of samples) {
      if (q.L !== li) continue;
      const k = Math.round(q.y * s) * gw + Math.round(q.x * s);
      if (k < 0 || k >= N || out[k] !== li || reach[k] === li) continue;
      reach[k] = li; par[k] = k; queue[qt++] = k;
    }
    while (qh < qt) {
      const k = queue[qh++], i = k % gw, pk = par[par[par[k]]];
      for (const nk of [i > 0 ? k - 1 : -1, i < gw - 1 ? k + 1 : -1, k - gw, k + gw]) {
        if (nk < 0 || nk >= N || reach[nk] === li || out[nk] !== li) continue;
        // (update 965) fairway and rough also cross a mowing stripe: a green-to-green change, moderate (not sand, a path or water)
        if ((cd(k, nk) > STEP || cd(pk, nk) > STEP4) && !(grassSet.has(li) && cd(k, nk) <= 70 * 70 && px[nk * 4 + 1] >= px[nk * 4] && px[nk * 4 + 1] >= px[nk * 4 + 2])) continue;
        reach[nk] = li; par[nk] = k; queue[qt++] = nk;
      }
    }
  }
  for (let k = 0; k < N; k++) if (reach[k] !== out[k]) out[k] = -1;
  // (update 469) small gaps inside a lie (mowing marks, shading, specks on a green) take that lie: a patch of no lie that's
  // small and ringed by one lie, and doesn't look far from it. A bunker, a path or water is bigger, or looks unlike it,
  // so stays out.
  {
    const seen = new Uint8Array(N), comp = new Int32Array(N), MAXA = Math.max(60, Math.round(N * 0.0012));
    const blankAt = (k) => px[k * 4 + 3] < 128 || px[k * 4] + px[k * 4 + 1] + px[k * 4 + 2] < 45;
    const look = lies.map((_, li) => { const cs = samples.filter((q) => q.L === li).map((q) => q.c); return cs.length ? [0, 1, 2].map((c) => cs.reduce((t, x) => t + x[c], 0) / cs.length) : null; });
    for (let k0 = 0; k0 < N; k0++) {
      if (seen[k0] || out[k0] !== -1 || blankAt(k0)) continue;
      let n = 0, qh = 0, big = false; const ring = new Map(); let r = 0, gg = 0, b = 0;
      comp[n++] = k0; seen[k0] = 1;
      while (qh < n) {
        const k = comp[qh++], i = k % gw; r += px[k * 4]; gg += px[k * 4 + 1]; b += px[k * 4 + 2];
        for (const nk of [i > 0 ? k - 1 : -1, i < gw - 1 ? k + 1 : -1, k - gw, k + gw]) {
          if (nk < 0 || nk >= N) { big = true; continue; }
          if (out[nk] >= 0) { ring.set(out[nk], (ring.get(out[nk]) || 0) + 1); continue; }
          if (blankAt(nk)) { big = true; continue; } // (touches the edge of the course: not a hole)
          if (!seen[nk]) { seen[nk] = 1; comp[n++] = nk; } // (the whole patch, however big, so none of it is judged again)
        }
      }
      if (big || n > MAXA || !ring.size) continue;
      const [L, cnt] = [...ring].sort((a, c) => c[1] - a[1])[0], tot = [...ring.values()].reduce((t, v) => t + v, 0);
      if (cnt / tot < 0.85 || !look[L]) continue;
      const m = [r / qh, gg / qh, b / qh];
      if (d2(m, look[L]) > 70 * 70) continue; // (sand inside the rough, say, looks nothing like it)
      for (let t = 0; t < qh; t++) out[comp[t]] = L;
    }
  }
  // (update 993) pinholes in the lie map filled from the lies around them; off the course (see-through or near-black) stays off
  {
    const r = Math.max(2, Math.round(gw * 0.003)), best = new Float32Array(N), sm = new Int8Array(N).fill(-1), m = new Float32Array(N);
    for (let li = 0; li < lies.length; li++) {
      let any = false;
      for (let k = 0; k < N; k++) { const v = out[k] === li ? 1 : 0; m[k] = v; if (v) any = true; }
      if (!any) continue;
      boxBlur(m, gw, gh, r, 3);
      for (let k = 0; k < N; k++) if (m[k] > best[k]) { best[k] = m[k]; sm[k] = li; }
    }
    // (update 994) only pinholes are filled (a pixel with no lie, mostly ringed by one lie): a pixel that has a lie keeps it.
    // 993 let the vote change lies, so striped fairway became rough and took the rough's (worse) colour
    for (let k = 0; k < N; k++) { if (out[k] !== -1) continue; const o = k * 4; if (px[o + 3] < 128 || px[o] + px[o + 1] + px[o + 2] < 45) continue; if (best[k] >= 0.6) out[k] = sm[k]; }
  }
  // (update 995) fairway or rough from the shots, not the picture: on these course images fairway and rough are nearly the
  // same green, so the fairway read as rough (red, with blue specks where a few pixels read as fairway). Near shots, each
  // grass pixel (fairway, rough, or unread but grass-coloured) takes whichever of the two has more shots close by
  // (a soft window about 1.2% of the image's width); away from shots the picture still decides
  {
    const fi = lies.findIndex((l) => /^fairway$/i.test(String(l))), ri = lies.findIndex((l) => /^rough$/i.test(String(l)));
    if (fi >= 0 && ri >= 0) {
      const vf = new Float32Array(N), vr = new Float32Array(N);
      for (const z of zones) { const L = lies.indexOf(z.L); if (L !== fi && L !== ri) continue; const i = Math.round(z.x * s), j = Math.round(z.y * s); if (i < 0 || j < 0 || i >= gw || j >= gh) continue; (L === fi ? vf : vr)[j * gw + i] += 1; }
      const r = Math.max(3, Math.round(gw * 0.012));
      boxBlur(vf, gw, gh, r, 3); boxBlur(vr, gw, gh, r, 3);
      const near = (c, li) => med[li] && d2(c, med[li]) <= 50 * 50;
      for (let k = 0; k < N; k++) {
        const t = vf[k] + vr[k]; if (t < 1e-5) continue;
        const o = k * 4; if (px[o + 3] < 128 || px[o] + px[o + 1] + px[o + 2] < 45) continue;
        if (out[k] !== fi && out[k] !== ri) { if (out[k] !== -1) continue; const c = [px[o], px[o + 1], px[o + 2]]; if (!near(c, fi) && !near(c, ri)) continue; } /* (unread: only when it looks like grass) */
        out[k] = vf[k] >= vr[k] ? fi : ri;
      }
    }
  }
  return { cls: out, lies };
}
/** (update 993) a box blur, done `passes` times (3 is close to a Gaussian), in place on one channel of w x h; zero outside */
function boxBlur(a, w, h, r, passes = 3) {
  const buf = new Float32Array(Math.max(w, h)), inv = 1 / (2 * r + 1);
  const line = (o, step, n) => {
    for (let t = 0; t < n; t++) buf[t] = a[o + t * step];
    let s = 0; for (let t = 0; t < Math.min(r, n); t++) s += buf[t];
    for (let t = 0; t < n; t++) { if (t + r < n) s += buf[t + r]; if (t - r - 1 >= 0) s -= buf[t - r - 1]; a[o + t * step] = s * inv; }
  };
  for (let p = 0; p < passes; p++) { for (let j = 0; j < h; j++) line(j * w, 1, w); for (let i = 0; i < w; i++) line(i, w, h); }
}
/** (update 993) each lie's numbers (chs: same-size arrays) averaged over a soft window of that lie's own pixels only (never
 *  across into another lie): a lone shot's dark dot and the gaps between zones blend in, and the colour still stops at the
 *  lie's edge. cls: each pixel's lie (-1 none); null: one lie everywhere */
function smoothByLie(cls, nLies, gw, gh, r, chs) {
  const pad = 2 * r + 1;
  for (let li = 0; li < Math.max(1, nLies); li++) {
    let x0 = gw, y0 = gh, x1 = -1, y1 = -1;
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const k = j * gw + i; if ((!cls || cls[k] === li) && chs[1][k] > 0) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; } } /* (only where it has colour: chs[1] is the weight) */
    if (x1 < 0) continue;
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(gw - 1, x1 + pad); y1 = Math.min(gh - 1, y1 + pad);
    const rw = x1 - x0 + 1, rh = y1 - y0 + 1, M = new Float32Array(rw * rh), loc = chs.map(() => new Float32Array(rw * rh));
    for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) { const k = (j + y0) * gw + i + x0; if (cls && cls[k] !== li) continue; const q = j * rw + i; M[q] = 1; for (let c = 0; c < chs.length; c++) loc[c][q] = chs[c][k]; }
    boxBlur(M, rw, rh, r, 2); for (const a of loc) boxBlur(a, rw, rh, r, 2); /* (two passes: a soft tent, quicker than three) */
    for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) { const k = (j + y0) * gw + i + x0; if (cls && cls[k] !== li) continue; const q = j * rw + i, m = M[q]; if (m < 1e-6) continue; for (let c = 0; c < chs.length; c++) chs[c][k] = loc[c][q] / m; }
  }
}
/** (update 469) a light blur (two passes of a 3 x 3 box, on colour weighted by alpha): smooth edges, nothing spread far */
function softenRGBA(d, w, h) {
  const n = w * h, a = new Float32Array(n * 4);
  for (let k = 0; k < n; k++) { const al = d[k * 4 + 3] / 255; a[k * 4] = d[k * 4] * al; a[k * 4 + 1] = d[k * 4 + 1] * al; a[k * 4 + 2] = d[k * 4 + 2] * al; a[k * 4 + 3] = al; }
  const tmp = new Float32Array(n * 4);
  const pass = (src, dst, dx, dy) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = (j * w + i) * 4; let c = 0; for (let t = -1; t <= 1; t++) { const x = i + t * dx, y = j + t * dy; if (x < 0 || y < 0 || x >= w || y >= h) continue; const o = (y * w + x) * 4; dst[k] += src[o]; dst[k + 1] += src[o + 1]; dst[k + 2] += src[o + 2]; dst[k + 3] += src[o + 3]; c++; } dst[k] /= c; dst[k + 1] /= c; dst[k + 2] /= c; dst[k + 3] /= c; } };
  for (let it = 0; it < 2; it++) { tmp.fill(0); pass(a, tmp, 1, 0); a.fill(0); pass(tmp, a, 0, 1); }
  for (let k = 0; k < n; k++) { const al = a[k * 4 + 3]; if (al <= 0.002) { d[k * 4 + 3] = 0; continue; } d[k * 4] = a[k * 4] / al; d[k * 4 + 1] = a[k * 4 + 1] / al; d[k * 4 + 2] = a[k * 4 + 2] / al; d[k * 4 + 3] = Math.round(al * 255); }
}
/** (update 482) How strong a spot's colour is, by how many shots were hit from around it: one shot very faint (about a
 *  quarter), five about two thirds, fifteen or more full. */
// (update 484) 1 shot 25%, 3 shots 50%, 5 shots 75%, 8 or more full (straight lines between)
const FAINT_AT = [[0, 0], [1, 0.25], [3, 0.5], [5, 0.75], [8, 1]];
export const FAINT = (n) => { if (n >= 8) return 1; for (let i = 1; i < FAINT_AT.length; i++) { const [n1, a1] = FAINT_AT[i], [n0, a0] = FAINT_AT[i - 1]; if (n <= n1) return a0 + (a1 - a0) * (n - n0) / (n1 - n0); } return 1; };
/** The zones as a picture the size of the hole image (worked out once per pin and view; turned and scaled when drawn). */
/** (update 513) a phone (or tablet): far less memory for pictures, so fewer kept and smaller ones */
export const LOW_MEM = typeof navigator !== "undefined" && (/iphone|ipad|ipod|android/i.test(navigator.userAgent || "") || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
/** (update 513) a canvas's memory handed back straight away (iPhones count canvas memory against a small limit and reload the page past it) */
export const freeCanvases = (list) => { for (const c of list || []) if (c) { c.width = 0; c.height = 0; } };
const lieMapMemo = new Map(); // (update 480) the lie map is the same for every pin on a hole: worked out once
export function buildOverlay(img, { zones, hasN }, { W, H, par, mode = "zones", res = LOW_MEM ? 800 : 1100, learn = null, learnKey = null, ownLie = false, faint = FAINT, cut = 4.84, prior = null, disc = 0 }) { // (update 1535: disc: each shot counted whole within this many pixels (the circle tool's circle), fading over the next tenth; prior.at(lie, x, y): what a spot with few shots leans toward) // (update 1531: cut: how far a shot reaches, in its reach squared; prior: few shots pulled toward the hole's average) // (update 1530: faint: how see-through by the shots nearby) // (update 1529: ownLie: each lie smoothed alone, never filled from the other grass) // (update 513: smaller on a phone; 996: worked out at 800 px wide on a phone, 1100 on a computer, then scaled up smoothly: the heat is soft, so it looks the same and builds about 3 to 5 times faster)
  const gw = Math.max(40, Math.min(res, Math.round(W))), gh = Math.max(1, Math.round(H * gw / W)), s = gw / W;
  const off = document.createElement("canvas"); off.width = gw; off.height = gh;
  if (!zones.length) return { canvas: off, map: null, s };
  const mk = learnKey && img?.src ? `${img.src}|${gw}|${learnKey}` : null;
  let map;
  if (mk && lieMapMemo.has(mk)) map = lieMapMemo.get(mk);
  else { map = lieMap(img, zones, W, gw, gh, learn); if (mk) { if (lieMapMemo.size > (LOW_MEM ? 6 : 30)) lieMapMemo.clear(); lieMapMemo.set(mk, map); } }
  const px = img?.naturalWidth ? pixelsOf(img, gw, gh) : null; // (update 464: nothing outside the hole, even with one lie)
  const N = gw * gh, sum = new Float32Array(N), wt = new Float32Array(N), cov = new Float32Array(N), cnt = new Float32Array(N);
  // (update 965) fairway and rough share where the other has no shots: a fairway's mowing stripes read as bands of fairway and
  // rough on the image, and fairway shots only coloured the fairway bands, so the heat came out striped. A rough-looking
  // band with no rough shots of its own near it takes the fairway's colour (and the other way round); real rough, with its
  // own shots, keeps its own
  const grass = map ? new Set(map.lies.map((l, i) => (/^(fairway|rough)$/i.test(String(l)) ? i : -1)).filter((i) => i >= 0)) : new Set();
  const sum2 = grass.size > 1 && !ownLie ? new Float32Array(N) : null, wt2 = sum2 ? new Float32Array(N) : null, cov2 = sum2 ? new Float32Array(N) : null, cnt2 = sum2 ? new Float32Array(N) : null;
  for (const z of zones) {
    const zl = map ? map.lies.indexOf(z.L) : -1, R = disc ? disc * 1.1 * s : z.rk * 2.2 * s, cx = z.x * s, cy = z.y * s, rk = disc ? disc * s : z.rk * s;
    const val = mode === "zones" ? z.diff : z.v, nw = Math.sqrt(z.n || 1), irk2 = 1 / (rk * rk);
    const i0 = Math.max(0, Math.floor(cx - R)), i1 = Math.min(gw - 1, Math.ceil(cx + R)), j0 = Math.max(0, Math.floor(cy - R)), j1 = Math.min(gh - 1, Math.ceil(cy + R));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dd = ((i - cx) * (i - cx) + (j - cy) * (j - cy)) * irk2; if (disc ? dd > 1.21 : dd > cut) continue; /* (update 996: the distance first, squared: quicker) */
      const k = j * gw + i;
      const other = map && map.cls[k] !== zl;
      if (other ? !(sum2 && grass.has(zl) && grass.has(map.cls[k])) : !map && px && (px[k * 4 + 3] < 128 || px[k * 4] + px[k * 4 + 1] + px[k * 4 + 2] < 45)) continue; // (only its own lie, or the other grass; never off the course)
      const e = disc ? (dd <= 1 ? 1 : (1.1 - Math.sqrt(dd)) / 0.1) : Math.exp(-0.9 * dd);
      if (other) { sum2[k] += e * nw * val; wt2[k] += e * nw; cov2[k] += e; cnt2[k] += e * (z.n || 1); continue; }
      sum[k] += e * nw * val; wt[k] += e * nw; cov[k] += e; cnt[k] += e * (z.n || 1);
    }
  }
  // the other grass's colour only where a pixel has none of its own (its own lie's shots nearby always win)
  // (update 993) smoothed within each lie (about 0.7% of the image's width, a soft window), so no specks or patchy edges
  // (update 994) its own shots only, before the other grass's colour is borrowed (that mixed rough colour into the fairway)
  smoothByLie(map ? map.cls : null, map ? map.lies.length : 1, gw, gh, Math.max(2, Math.round(gw * 0.007)), [sum, wt, cov, cnt]);
  if (sum2) for (let k = 0; k < N; k++) if (cov[k] < 0.02 && wt2[k] && cov2[k] > 0.15) { sum[k] = sum2[k]; wt[k] = wt2[k]; cov[k] = cov2[k]; cnt[k] = cnt2[k]; }
  const g = off.getContext("2d"), im = g.createImageData(gw, gh);
  for (let k = 0; k < N; k++) {
    if (!(wt[k] > 1e-4)) continue;
    if (px && (px[k * 4 + 3] < 128 || px[k * 4] + px[k * 4 + 1] + px[k * 4 + 2] < 45)) continue; /* (update 993: never off the course) */
    const pm = prior ? (prior.at ? prior.at(map ? map.lies[map.cls[k]] : null, (k % gw) / s, Math.floor(k / gw) / s) : prior.by && map ? prior.by[map.lies[map.cls[k]]] ?? prior.m : prior.m) : 0 /* (update 1531: its own lie's average) */, v = prior ? (sum[k] + prior.k0 * pm) / (wt[k] + prior.k0) : sum[k] / wt[k], c = 1 - Math.exp(-(mode === "zones" ? 1.8 : 3) * cov[k]), o = k * 4;
    let rgb, a;
    if (mode === "zones") { const t = Math.min(1, Math.abs(v) / 0.25); rgb = v < 0 ? [48, 209, 88] : [255, 69, 58]; a = (0.12 + 0.68 * t) * c; }
    else { rgb = rdbu(scoreT(v, par)); a = 0.92 * c * (hasN ? faint(cnt[k]) : 1); }
    im.data[o] = rgb[0]; im.data[o + 1] = rgb[1]; im.data[o + 2] = rgb[2]; im.data[o + 3] = Math.round(255 * Math.min(mode === "zones" ? 0.85 : 0.92, a));
  }
  // (update 469) softened by about a pixel (colour and edge), so edges are smooth, not stepped, when zoomed in
  softenRGBA(im.data, gw, gh);
  g.putImageData(im, 0, 0);
  return { canvas: off, map, s, gw, gh };
}
/** The overlay over the image (turned when rot), then the key zones' rings and labels and the pin. */
export function paintHeat(canvas, { zones }, ov, { W, H, pin = null, rot = false, heat = true, under = null }) { // (update 1534: under: Cal's miss circles, drawn here with the green cut out, so they sit under the radar at every zoom) // (update 1508: heat false, the heatmap switched off: the pin alone)
  const { cw, ch: chh, k: dpr } = sizeOf(canvas);
  canvas.width = cw; canvas.height = chh;
  const ctx = canvas.getContext("2d"); ctx.clearRect(0, 0, cw, chh);
  if (!W || !H) return;
  const DW = rot ? H : W, DH = rot ? W : H, sx = cw / DW, sy = chh / DH;
  if (heat && zones.length && ov) {
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  let src = ov.canvas, sw = src.width, sh = src.height; const tw = rot ? chh : cw, th = rot ? cw : chh;
  const tmp = []; // (update 513: the in-between canvases, emptied after: a phone's canvas memory is small)
  while (sw / 2 >= tw * 1.05 && sh / 2 >= th * 1.05) { const c = document.createElement("canvas"); c.width = Math.round(sw / 2); c.height = Math.round(sh / 2); const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(src, 0, 0, c.width, c.height); src = c; sw = c.width; sh = c.height; tmp.push(c); }
  if (rot) { ctx.save(); ctx.translate(0, chh); ctx.rotate(-Math.PI / 2); ctx.drawImage(src, 0, 0, chh, cw); ctx.restore(); }
  else ctx.drawImage(src, 0, 0, cw, chh);
  freeCanvases(tmp);
  }
  if (pin && pin.x != null) { // the pin: a gold diamond (the same size on screen however far in)
    const z = Math.max(1, canvas.getBoundingClientRect().width / (canvas.offsetWidth || 1));
    const [qx, qy] = toDisp(pin.x, pin.y, W, rot), px = qx * sx, py = qy * sy, s = (4 * dpr) * Math.min(z, 2); /* (update 1508: a fifth smaller) */
    ctx.fillStyle = "#ffd60a"; ctx.strokeStyle = "#111"; ctx.lineWidth = 1.5 * dpr;
    ctx.beginPath(); ctx.moveTo(px, py - s); ctx.lineTo(px + s, py); ctx.lineTo(px, py + s); ctx.lineTo(px - s, py); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  // (update 1504; 1505; 1506: Option J) the pin radar on the approach tab: eight directions by three putt lengths round the
  // pin, each segment coloured by the score of aiming there against the best (1507: green, then yellow, orange, red)
  const A = ov?.aim, R = A?.radar;
  if (heat && R && zones.length && pin && pin.x != null) {
    const z = Math.max(1, canvas.getBoundingClientRect().width / (canvas.offsetWidth || 1)), u = dpr * Math.min(z, 2);
    const at = (dx, dy) => { const [qx, qy] = toDisp(pin.x + dx * A.ppy, pin.y + dy * A.ppy, W, rot); return [qx * sx, qy * sy]; };
    const dirAt = (deg, r) => { const a = (deg * Math.PI) / 180; return [(R.f[0] * Math.cos(a) + R.r[0] * Math.sin(a)) * r, (R.f[1] * Math.cos(a) + R.r[1] * Math.sin(a)) * r]; };
    const seg = (sg) => { const r1 = R.radii[sg.band], r2 = R.radii[sg.band + 1], a0 = (sg.dir - 0.5) * RADAR_DEG, pts = []; // (update 1513: sixteen to a ring)
      for (let t = 0; t <= 16; t++) pts.push(at(...dirAt(a0 + (RADAR_DEG * t) / 16, r2))); /* (update 1536: wider sections, smoother arcs) */
      for (let t = 16; t >= 0; t--) pts.push(at(...dirAt(a0 + (RADAR_DEG * t) / 16, r1)));
      g2.beginPath(); pts.forEach(([x, y], i) => (i ? g2.lineTo(x, y) : g2.moveTo(x, y))); g2.closePath(); };
    /* (update 1518) the sections drawn on their own layer, then cut to the green's outline (the green read from the map), so the
       ones running off the green end at its edge */
    const lay = document.createElement("canvas"); lay.width = cw; lay.height = chh; const g2 = lay.getContext("2d"); g2.lineJoin = "round";
    /* (update 1513) each section in the heat map's colours, on the same scale (blue: birdie more likely, white: par, red: bogey
       more likely; sg.e is the score against par) */
    for (const sg of R.segs) { /* (update 1525: each section also edged in its own colour, so no light seams show between them) */ const c = rdbu(sg.m != null ? Math.max(0, Math.min(1, 0.5 + sg.e / 2)) /* (update 1520; 1527: wider: full blue at 1 putt, white at 2, full red at 3, so 1.1 and 1.45 putts no longer look the same) */ : scoreT(sg.e, A.par || 4)); seg(sg); g2.fillStyle = `rgba(${c.join(",")},0.85)`; g2.fill(); g2.strokeStyle = `rgba(${c.join(",")},0.85)`; g2.lineWidth = 1 * u; g2.stroke(); g2.strokeStyle = "rgba(17,17,17,0.07)" /* (update 1517: 75% see-through; 1523; 1525: 10% more) */; g2.lineWidth = 0.75 * u; g2.stroke(); }
    /* (update 1543) the green's outline smooth: the map's green (a grid of cells) softened, then drawn 8 times finer round the
       green alone and cut at the middle of the soft edge, so the edge is a curve, not steps, however far in */
    const clipOf = () => A._clip || (A._clip = (() => { const gw = ov.gw, gh = ov.gh, M = A.mask; let x0 = gw, y0 = gh, x1 = -1, y1 = -1;
        for (let k = 0; k < M.length; k++) if (M[k]) { const i = k % gw, j = (k - i) / gw; if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
        if (x1 < 0) return null; x0 = Math.max(0, x0 - 4); y0 = Math.max(0, y0 - 4); x1 = Math.min(gw - 1, x1 + 4); y1 = Math.min(gh - 1, y1 + 4);
        const bw = x1 - x0 + 1, bh = y1 - y0 + 1; let f = new Float32Array(bw * bh);
        for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) f[j * bw + i] = M[(y0 + j) * gw + x0 + i] ? 1 : 0;
        for (let pass = 0; pass < 2; pass++) { const t = new Float32Array(bw * bh); // a soft edge: a 3-cell average across, then down, twice
          for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) { let a = 0, n = 0; for (let d = -1; d <= 1; d++) { const ii = i + d; if (ii >= 0 && ii < bw) { a += f[j * bw + ii]; n++; } } t[j * bw + i] = a / n; }
          for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) { let a = 0, n = 0; for (let d = -1; d <= 1; d++) { const jj = j + d; if (jj >= 0 && jj < bh) { a += t[jj * bw + i]; n++; } } f[j * bw + i] = a / n; } }
        const S = Math.max(1, Math.min(8, Math.floor(1600 / Math.max(bw, bh)))), W2 = bw * S, H2 = bh * S, m = document.createElement("canvas"); m.width = W2; m.height = H2;
        const mg = m.getContext("2d"), im = mg.createImageData(W2, H2), at = (i, j) => f[Math.max(0, Math.min(bh - 1, j)) * bw + Math.max(0, Math.min(bw - 1, i))];
        for (let J = 0; J < H2; J++) { const v = (J + 0.5) / S - 0.5, j = Math.floor(v), fy = v - j;
          for (let I = 0; I < W2; I++) { const u = (I + 0.5) / S - 0.5, i = Math.floor(u), fx = u - i;
            const val = (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
            const t = Math.max(0, Math.min(1, (val - 0.42) / 0.16)); im.data[(J * W2 + I) * 4 + 3] = Math.round(255 * t * t * (3 - 2 * t)); } }
        mg.putImageData(im, 0, 0); return { c: m, x0, y0, bw, bh }; })());
    // the smooth green drawn where it belongs on the map (turned with it); g's whole canvas is affected by destination-in
    const drawClip = (g, K) => { const gw = ov.gw, gh = ov.gh; if (rot) { g.save(); g.translate(0, chh); g.rotate(-Math.PI / 2); const ax = chh / gw, ay = cw / gh; g.drawImage(K.c, K.x0 * ax, K.y0 * ay, K.bw * ax, K.bh * ay); g.restore(); }
      else { const ax = cw / gw, ay = chh / gh; g.drawImage(K.c, K.x0 * ax, K.y0 * ay, K.bw * ax, K.bh * ay); } };
    /* (update 1534) Cal's miss circles round the green, under the radar: the part over the green cut away */
    if (under?.length && A.mask && ov.gw && ov.gh) { const l3 = document.createElement("canvas"); l3.width = cw; l3.height = chh; const g3 = l3.getContext("2d");
      for (const c0 of under) { const [qx, qy] = toDisp(c0.x, c0.y, W, rot), cx = qx * sx, cy = qy * sy, rr = c0.r * (sx + sy) / 2;
        g3.setLineDash([]); g3.beginPath(); g3.arc(cx, cy, rr, 0, 2 * Math.PI); g3.fillStyle = c0.f; g3.fill();
        g3.setLineDash([8 * u, 6 * u]); g3.strokeStyle = "rgba(0,0,0,0.35)"; g3.lineWidth = 3.5 * u; g3.stroke(); g3.strokeStyle = c0.c; g3.lineWidth = 1.75 * u; g3.stroke(); }
      g3.globalCompositeOperation = "destination-out"; g3.imageSmoothingEnabled = true; const mk3 = clipOf(); if (mk3) drawClip(g3, mk3);
      ctx.drawImage(l3, 0, 0); l3.width = l3.height = 0; }
    if (A.mask && ov.gw && ov.gh) { const mk = clipOf();
      g2.globalCompositeOperation = "destination-in"; g2.imageSmoothingEnabled = true; if (mk) drawClip(g2, mk); else g2.clearRect(0, 0, cw, chh);
      g2.globalCompositeOperation = "source-over"; }
    ctx.drawImage(lay, 0, 0); lay.width = lay.height = 0;
    ctx.save(); ctx.lineJoin = "round";
    /* (update 1514) the best scoring zone (2 x 2 sections) outlined in white, with a dark edge under it so it shows on white sections too */
    if (false && R.box) { /* (update 1528: no best zone outline on the map) */ const B = R.box, r1 = R.radii[B.band], r2 = R.radii[B.band + 2], a0 = (B.dir - 0.5) * RADAR_DEG, pts = [];
      for (let t = 0; t <= 16; t++) pts.push(at(...dirAt(a0 + (2 * RADAR_DEG * t) / 16, r2)));
      for (let t = 16; t >= 0; t--) pts.push(at(...dirAt(a0 + (2 * RADAR_DEG * t) / 16, r1)));
      ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
      ctx.strokeStyle = "rgba(17,17,17,0.7)"; ctx.lineWidth = 2.75 * u; ctx.stroke(); ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5 * u; ctx.stroke(); } /* (update 1523: thinner) */
    ctx.restore();
    // the pin on top
    const [cx, cy] = at(0, 0), s2 = (4 * dpr) * Math.min(z, 2); ctx.fillStyle = "#ffd60a"; ctx.strokeStyle = "#111"; ctx.lineWidth = 1.5 * dpr;
    ctx.beginPath(); ctx.moveTo(cx, cy - s2); ctx.lineTo(cx + s2, cy); ctx.lineTo(cx, cy + s2); ctx.lineTo(cx - s2, cy); ctx.closePath(); ctx.fill(); ctx.stroke();

  }
}
/** The zone under a point (image pixels): the nearest zone of the lie under it (from the overlay's lie map), else the nearest. */
export function zoneAt(zones, x, y, ov = null) {
  // (update 464) the zone that colours this spot most (of the lie under it), as the picture does: close to it, and the
  // more shots the more it counts; nothing when no zone of that lie is near (no colour there)
  let L = null;
  if (ov?.map) { const i = Math.round(x * ov.s), j = Math.round(y * ov.s); if (i >= 0 && j >= 0 && i < ov.gw && j < ov.gh) { const c = ov.map.cls[j * ov.gw + i]; L = c >= 0 ? ov.map.lies[c] : "none"; } }
  if (L === "none") return null;
  if (L && !zones.some((z) => z.L === L)) return { none: true, L }; // (update 465: a lie with no shots from it on this pin)
  let best = null, bw = 0;
  for (const z of zones) { if (L && z.L !== L) continue; const d = Math.hypot(x - z.x, y - z.y) / (z.rk || 1); if (d > 1.2) continue; const w = Math.exp(-0.9 * d * d) * Math.sqrt(z.n || 1); if (w > bw) { bw = w; best = z; } }
  return best;
}
/** (update 1512) a hole picture's lies for the rebuild (Cal's targets' green and fairway limits): { map: { cls, lies }, s, gw, gh }
 *  at 1100 px wide (as a computer's map), or null when the picture shows fewer than two lies */
export function holeLieMap(img, hole, W, H, res = 1100) {
  const learn = learnOf(hole); if (!img?.naturalWidth || !learn.length || !W || !H) return null;
  const gw = Math.max(40, Math.min(res, Math.round(W))), gh = Math.max(1, Math.round(H * gw / W)), map = lieMap(img, learn, W, gw, gh, learn);
  return map ? { map, s: gw / W, gw, gh } : null;
}
/** (update 465) every pin's zone centres on a hole, with their lie: what the lies look like on its image */
export const learnOf = (hole) => Object.values(hole?.pins || {}).flatMap((p) => p.rows.map((r) => ({ x: r.x, y: r.y, L: lieOf(r.lie) || "any" })));
/** (update 464) a zone's part of the game: from the tee, the green, around it (30 yards in) or an approach */
export const zoneCat = (z) => (z.L === "tee" ? "OTT" : z.L === "green" ? "PUTT" : z.dp != null && z.dp <= 30 ? "ARG" : "APP");
export const fmtPar = (v) => (v == null || !Number.isFinite(v) ? "—" : `${v > 0.005 ? "+" : v < -0.005 ? "−" : ""}${Math.abs(v).toFixed(2)}`);
/** (update 479) for courseShots.js: the course list read fresh next time, and the lie names */
export const resetHeatList = () => { listCache = null; };
export const lieName = (s) => lieOf(s);

/** (update 1016) The green to work with from a spot: from the pin to the green's edge, in yards, along the line from the
 * spot to the pin (short: back toward the spot; long: past the pin) and square to it (left and right as the player faces
 * the pin). From the map's lies (each grid cell's lie; cells are 1/s image pixels; ppy image pixels a yard). A gap in the
 * green under 1.5 yds (a shadow, a speck) doesn't end it. null when the pin isn't on a green the map can see. */
export function greenRoom(lieMap, gw, gh, s, spot, pin, ppy) {
  if (!lieMap?.cls || !lieMap.lies || !(ppy > 0) || pin?.x == null || spot?.x == null) return null;
  const gi = lieMap.lies.indexOf("green"); if (gi < 0) return null;
  const isG = (x, y) => { const i = Math.round(x * s), j = Math.round(y * s); return i >= 0 && j >= 0 && i < gw && j < gh && lieMap.cls[j * gw + i] === gi; };
  // the pin itself on the green (or within a yard of it: a pin drawn on the edge)
  // (update 1294) within 3 yds of it: a pin on the edge, or the green read a little short of it from the picture's colours
  const near = [0, 1, 2, 3].some((d) => (d ? Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4) * d, Math.sin((i * Math.PI) / 4) * d]) : [[0, 0]]).some(([a, b]) => isG(pin.x + a * ppy, pin.y + b * ppy))); if (!near) return null;
  const L = Math.hypot(pin.x - spot.x, pin.y - spot.y); if (L < ppy) return null;
  const dx = (pin.x - spot.x) / L, dy = (pin.y - spot.y) / L; // (toward the pin; image y runs down)
  const step = Math.max(0.25, 0.5 / s), gapMax = 1.5 * ppy, cap = 80 * ppy;
  const reach = (ux, uy) => { let last = 0, gap = 0; for (let t = step; t <= cap; t += step) { if (isG(pin.x + ux * t, pin.y + uy * t)) { last = t; gap = 0; } else if ((gap += step) > gapMax) break; } return Math.round((last / ppy) * 10) / 10; };
  return { short: reach(-dx, -dy), long: reach(dx, dy), left: reach(dy, -dx), right: reach(-dy, dx) };
}
