/*
 * (update 496) A course's raw shots, kept on the site so its maps can be rebuilt here whenever the analysis changes
 * (Upload Data › Strategy Maps › Rebuild maps), with no re-upload. Each map (a courseNum, or a course name without one)
 * keeps its shots in courseHeat/{id}/chunks/raw_{i}: packed, gzipped rows, as the stats files are kept. On the course:
 * rawChunks, rawRows, rawBytes, rawCols, rawAt and needsBuild; builtVersion and builtAt once built.
 * course_upload.py (Python) only sends these. Every number on the maps (zones, history, past shots, Course Insights) is
 * worked out here, in the browser, by courseShots.js.
 */
import { doc, getDoc, setDoc, updateDoc, deleteDoc, Bytes } from "https://www.gstatic.com/firebasejs/12.12.1/firebase-firestore.js";
import { db } from "./firebase-init.js";
import { chunkRowsZ, readChunk } from "./data.js";
import { listHeatCourses, resetHeatList, cornerFit } from "./courseHeat.js";
import { shotColumns, shotAggregator, uploadShotCourses, mapIdFor } from "./courseShots.js";

/** Bumped when the analysis changes: maps built by an older version are offered a rebuild. */
export const BUILD_VERSION = 787; // (787: every miss round the green within 50 yds of the pin, a par 5's Shot 2 too) // (786: every Cal circle 10+ shots, 6+ in one lie) // (785: the misses round the green placed by the heatmap's scoring) // (784: the tee aim at most 5% off the fairway) // (783: the tee Avoid on the heatmap's worst rough or bunker spot, scored the same way) // (782: the tee aim on the heatmap's bluest fairway spot, scored the same way) // (781: tee aim and avoid: no lower limit, up to the 98th percentile of this hole's drives) // (780: tee aim to the 95th percentile of this hole's drives; miss circles up to 40% green; runners-up fill a dropped miss) // (779: Cal's tee aim and avoid judged on their own lie's shots, ranked on their average) // (778: the fairway and green edges fitted from the shots' lies) // (777: the 5% rules read the lie from the shots nearby) // (776: Cal's miss circles round the green all 8 yds)
export const BUILD_VERSION_775 = 775; // (775: Cal's targets made final at the rebuild, one set for every page) (774: where shots were played from, by pin, for the course report) (773: each round's real approach distances (shot 2, a par 5's shot 3), for the strategy score shot by shot) // (772: each hole's shot origins (shots 2-4) and each player's approach ranges by round, for Course Insights' shot table and strategy score) // (771: strokes gained by part of the game saved, one rule for Home, Course Insights and the PDF; a par 3's tee shot is an approach) // (770: a corners json with x and y swapped is used; a hole's shots that land on another hole's image said) // (769: each event's hole-by-hole scores saved, for the majors' clutch numbers; 768: each hole's strokes to hole out from each range, as played; 767: a tee Avoid can be fairway; a fringe spot can be the best miss; 766: the hole-by-hole simulation tables for Shots you'll face; 765: tee targets within the middle 80% of drive lengths (10th-90th percentile); 764: Cal's targets judged on every shot inside the circle, whatever its lie; 763: rows wider than their column list read as RAW_COLS; 762: the off-image check says where the shots are; 761: the approach tab within 50 yds of the pin; 760: the built maps saved gzipped; 759: each hole checked against its image (placed); 758: a Shot tab leaves out re-tees and drops back where shot k is played from; 757: miss circles of different lies may overlap; 756: Cal's best misses ranked on the average shown, the nudge a safety check; 755: Course Fit's summary: attempts by range, doubles, each player's misses; 754: no par 5 go-for-it lines by distance and lie; 753: 753: smaller miss spots (5+) before misses grouped by side; 752: 752: a miss spot judged on the misses, not the putts on the green beside it; 747: 747: every shot from a spot, whatever its stroke, as in regulation; a par 5 read as Shot 1 and Shot 2; 745: 745: a miss with no side named by its lie alone, never "null"; 725: miss circles kept apart (2 yds of overlap at most) whichever way they were found; 724: the worst miss the worst of every spot with 8+ misses (weighed by its size); spots can share a name when apart; 723: best, 2nd best and worst miss always in order of their averages, each strictly better; 722: approach miss spots from the circle tool's shots (every round's approach-shot result, its own lie), sides from the data or the pin; 720: strategy target circles only 8 or 10 yds; 719: the best, 2nd best and worst miss circles overlap by 2 yds at most; 718: targets of 10+ shots when possible, ranked on the circle nudged 3 yds each way so a cluster just outside it counts; 717: strategy circles only 8, 10, 15 or 20 yds; 716: the strategy fast enough for a whole course (a grid, a sample to search, exact counts) and worked out a hole at a time; 715: tee aim and avoid within the 25th-75th percentile of drive lengths (a player: their 10th-90th, from the circles kept); circles counted from the centre as drawn; 714: every strategy circle a size the circle tool has (5-50 yds); the tee aim and avoid are circles, said with the drives inside them; approach spots also tried right on a miss, 5-20 yds; 683: a miss spot sits on the misses of its lie and must be mostly that lie (60%+); 658: a miss spot counts only the lie in its name; 657: a miss spot is the circle drawn (8 to 15 yds), counting every miss inside it; 656: approach miss spots 8 to 15 yds too; 655: tee targets (aim, avoid) 8 to 15 yds across each way from the middle; 635: a lucky lie or unsafe spot only in front of a bunker (the bunker behind it, farther from the green); 634: lucky lies and unsafe spots by a bunker judged more narrowly; 631: each miss spot one patch (misses within 5 yds of each other); tighter target outlines; 625: spots at every circle size; ranked with small samples pulled toward the average; 619: spots stay on one side of the green; lucky lies by a bunker left out; 618: a best or 2nd best miss must be safe to aim at (not a sliver by a bunker); 617: miss spots from each cluster's centre, judged on all its misses; 616: rounded oval targets; thin strips by a bunker left out; 614: target outlines round the shots; a worst miss from a smaller spot; green vs miss always; 610: miss spots as circles (10-15 yds, re-centred), each with a lie and 8+ samples; 604: surprises against the best fairway miss; directions hyphenated; 602: the fringe found from the green's outline; 601: Cal's Read leaves out misses to the fringe right by the green; 597: Cal's Read tips: just the value and the count, "(3.78, only 9 samples)"; 595: going for it or laying up from the shot itself; Cal's Read tips each with its own header and value; 594: Cal's Read: each fairway spot by distance and each lay-up distance, for a player's own aim; 592: Cal's Read: an approach read for every pin with 3+ samples, and its spots to circle on the map; 590: Cal's Read: every place against every other, and an approach read always; 588: strategy insights for every hole and pin; 561: each pin named from where it sits on the green; 560: each drive miss's side from the fairway beside it; one side empty: the fairway drives farthest apart; 559: the up & down line from the drive misses: the nearer half, the innermost left and right; 558: the up & down line from halfway between where the left and right misses were hit from; 557: the up & down line also from the fairway short of the green; 555: 555: the up & down line from the fairway nearest the green; 537: 537: strokes gained and distances by true_distance; 526: each past shot's true_distance; 512: the distance_range column, each shot's skill; 502: up & down along the line fairway centre → pin; 503: its middle square 40 x 40 ft; 508: each pin's own scoring, values and widths)
/** The columns kept, in order (also what course_upload.py sends). */
export const RAW_COLS = ["year", "courseNum", "course", "player", "playerID", "round", "hole", "par", "pin_id", "lie", "strokes", "shot_for", "hole_out", "x", "y", "scoring_avg", "pin_x", "pin_y", "distance", "tournament", "distance_range", "true_distance", "x_pix", "y_pix", "pin_x_pix", "pin_y_pix"]; // (update 979: the _pix columns)
const KEYS = ["year", "courseNum", "course", "player", "playerID", "round", "hole", "par", "pin", "lie", "strokes", "shotFor", "holeOut", "x", "y", "v", "pinX", "pinY", "dist", "event", "skill", "trueDist", "xPix", "yPix", "pinXPix", "pinYPix"];
const clean = (v) => { if (v == null || v === "") return null; if (typeof v === "bigint") return Number(v); if (typeof v === "number") return Number.isFinite(v) ? v : null; const t = String(v).trim(); return t === "" ? null : t; };
const cnOf = (v) => { const c = clean(v); if (c == null) return null; const n = Number(c); return Number.isFinite(n) ? String(n) : String(c); };

/** Gathers a shot file's rows (a slice at a time) by map: a courseNum each (a course name when there's none). */
export function rawCollector() {
  const groups = new Map();
  let ix = null, n = 0;
  return {
    get rows() { return n; },
    add({ columns, rows }) {
      ix ||= shotColumns(columns);
      const need = ["course", "hole", "x", "y", "strokes", "holeOut"].filter((k) => ix[k] == null);
      if (need.length) throw new Error(`The shot file is missing ${need.join(", ")}.`);
      for (const r of rows) {
        const name = String(r[ix.course] ?? "").trim(); if (!name) continue;
        const cn = ix.courseNum != null ? cnOf(r[ix.courseNum]) : null, key = cn ? `#${cn}` : `@${name.toLowerCase()}`;
        const g = groups.get(key) || groups.set(key, { courseNum: cn, names: new Map(), rows: [] }).get(key);
        g.names.set(name, (g.names.get(name) || 0) + 1);
        g.rows.push(KEYS.map((k) => (ix[k] != null ? clean(r[ix[k]]) : null)));
        n++;
      }
    },
    get courses() { return [...groups.values()].map((g) => ({ courseNum: g.courseNum, name: [...g.names].sort((a, b) => b[1] - a[1])[0][0], rows: g.rows })); },
  };
}

/** Saves a map's raw shots (replacing what it had) and marks it for building. Returns its id. */
export async function saveRaw(c, onStatus = () => {}) {
  const existing = await listHeatCourses(true);
  const { old, id } = mapIdFor(c.courseNum, c.name, existing);
  onStatus(`Packing ${c.name}’s ${c.rows.length.toLocaleString()} shots…`);
  const chunks = await chunkRowsZ(c.rows);
  for (const [i, z] of chunks.entries()) {
    onStatus(`Saving ${c.name}’s shots (${i + 1} of ${chunks.length})…`);
    await setDoc(doc(db, "courseHeat", id, "chunks", `raw_${i}`), { z: Bytes.fromUint8Array(z) });
  }
  for (let i = chunks.length; i < (old?.rawChunks || 0); i++) await deleteDoc(doc(db, "courseHeat", id, "chunks", `raw_${i}`)).catch(() => {});
  await setDoc(doc(db, "courseHeat", id), { name: c.name, ...(c.courseNum != null ? { courseNum: String(c.courseNum) } : {}), rawChunks: chunks.length, rawRows: c.rows.length, rawBytes: chunks.reduce((t, z) => t + z.length, 0), rawCols: RAW_COLS, rawAt: new Date(), needsBuild: true }, { merge: true });
  resetHeatList();
  return id;
}

/** A map's raw shots back (rows in RAW_COLS order). */
// (update 814) a course's shots kept on the device (IndexedDB) for each upload of them: read from Firestore once, then
// straight from the device (Home's Next Event, Tournament Results and Strategy Maps all ask for them); 3 courses kept
const IDB = "ta-courseRaw", idbP = () => new Promise((ok, no) => { try { const r = indexedDB.open(IDB, 1); r.onupgradeneeded = () => r.result.createObjectStore("raw"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); } catch (e) { no(e); } });
const idbDo = async (mode, fn) => { const dbi = await idbP(); return new Promise((ok, no) => { const tx = dbi.transaction("raw", mode), st = tx.objectStore("raw"), q = fn(st); tx.oncomplete = () => ok(q?.result); tx.onerror = () => no(tx.error); }); };
const stamp = (meta) => `${meta.id}|${meta.rawAt?.toMillis?.() ?? meta.dataAt?.toMillis?.() ?? meta.rawAt ?? meta.dataAt ?? ""}|${meta.rawChunks || 0}`;
const rawMemo = new Map();
/**
 * (update 971) Shots in feet put on the hole images: a hole whose image came with its 4 corners (the json beside it) has its
 * shots' x, y and pin_x, pin_y turned into pixels on that image. A hole without corners is left as it is (x, y already pixels,
 * as before). A check: if the shots land on the image better as they were than turned, they're left as they were (and said).
 * rows.corners: { done: [holes], off: [holes] }.
 */
const jX0 = (cols) => cols.indexOf("x_pix");
const cornerSig = (meta) => Object.entries(meta.holes || {}).filter(([, H]) => H?.corners).map(([h, H]) => `${h}:${H.w}x${H.h}:${Object.values(H.corners).flat().map((v) => Math.round(v * 100)).join(",")}`).join(";");
function toPixels(meta, rows) {
  // (update 992) the rows' own width: rows longer than the saved column list (the list is RAW_COLS' start) are read as RAW_COLS
  let cols = meta.rawCols || RAW_COLS; const wid = rows.reduce((m, r, i) => (i < 2000 ? Math.max(m, r.length) : m), 0);
  if (wid > cols.length && cols.every((c, i) => RAW_COLS[i] === c)) cols = RAW_COLS.slice(0, wid);
  const at = (n) => cols.indexOf(n), iH = at("hole"), iX = at("x"), iY = at("y"), iPX = at("pin_x"), iPY = at("pin_y");
  const jX = at("x_pix"), jY = at("y_pix"), jPX = at("pin_x_pix"), jPY = at("pin_y_pix"); // (update 979)
  const info = { done: [], off: [], pix: [], cols: cols.length, width: wid, pixVals: jX0(cols) < 0 ? 0 : rows.reduce((n, r) => n + (r[jX0(cols)] != null && r[jX0(cols)] !== "" ? 1 : 0), 0), rows: rows.length };
  if (iH < 0 || iX < 0 || iY < 0) return info;
  const byHole = new Map(), offS = new Map(); info.swap = []; info.match = {};
  for (const r of rows) { const h = Number(r[iH]); (byHole.get(h) || byHole.set(h, []).get(h)).push(r); }
  // (update 979) a hole without corners (or whose corners don't fit): the file's own pixels (x_pix, y_pix, pin_x_pix,
  // pin_y_pix) where it has them, else x, y as they are (already pixels, as before)
  const usePix = (h, rs) => {
    if (jX < 0 || jY < 0 || !rs.some((r) => r[jX] != null && r[jY] != null)) return false;
    for (const r of rs) {
      if (r[jX] != null && r[jY] != null) { r[iX] = Number(r[jX]); r[iY] = Number(r[jY]); } else { r[iX] = null; r[iY] = null; } // (no pixels: not placed, rather than placed in feet)
      if (iPX >= 0 && iPY >= 0) { if (jPX >= 0 && jPY >= 0 && r[jPX] != null && r[jPY] != null) { r[iPX] = Number(r[jPX]); r[iPY] = Number(r[jPY]); } else { r[iPX] = null; r[iPY] = null; } }
    }
    info.pix.push(h); return true;
  };
  for (const [h, rs] of byHole) {
    const H = meta.holes?.[h], f = H?.corners ? cornerFit(H.corners, H.w, H.h) : null;
    if (!H?.corners) { usePix(h, rs); continue; }
    if (!f) { info.off.push(h); usePix(h, rs); continue; }
    const inside = ([x, y]) => x >= -0.05 * H.w && x <= 1.05 * H.w && y >= -0.05 * H.h && y <= 1.05 * H.h;
    const sample = rs.filter((r, i) => i % Math.max(1, Math.floor(rs.length / 400)) === 0 && r[iX] != null && r[iY] != null);
    const asIs = sample.filter((r) => inside([Number(r[iX]), Number(r[iY])])).length, turned = sample.filter((r) => inside(f(Number(r[iX]), Number(r[iY])))).length;
    // (update 1073) a corners json with x and y the other way round to the shots' (The Cliffs at Walnut Cove): the shots
    // turned with x and y swapped, when that lands them on the image and the usual way doesn't
    const swapped = sample.filter((r) => inside(f(Number(r[iY]), Number(r[iX])))).length;
    const sw = (!sample.length || turned < 0.5 * sample.length || turned < asIs) && sample.length && swapped >= 0.5 * sample.length && swapped > asIs;
    if (!sw && (!sample.length || turned < 0.5 * sample.length || turned < asIs)) { info.off.push(h); offS.set(h, sample.map((r) => [Number(r[iX]), Number(r[iY])])); usePix(h, rs); continue; }
    const g = sw ? (x, y) => f(y, x) : f;
    for (const r of rs) {
      if (r[iX] != null && r[iY] != null) { const [u, v] = g(Number(r[iX]), Number(r[iY])); r[iX] = u; r[iY] = v; }
      if (iPX >= 0 && iPY >= 0 && r[iPX] != null && r[iPY] != null) { const [u, v] = g(Number(r[iPX]), Number(r[iPY])); r[iPX] = u; r[iPY] = v; }
    }
    info.done.push(h); if (sw) info.swap.push(h);
  }
  // (update 1073) a hole whose shots miss its own image: the other holes' images they land on (a picture or json named
  // with the wrong hole number), said on Upload Data
  for (const [h, pts] of offS) { if (!pts.length) continue;
    for (const [h2, H2] of Object.entries(meta.holes || {})) { if (Number(h2) === h || !H2?.corners) continue; const f2 = cornerFit(H2.corners, H2.w, H2.h); if (!f2) continue;
      const inn = ([x, y]) => x >= -0.05 * H2.w && x <= 1.05 * H2.w && y >= -0.05 * H2.h && y <= 1.05 * H2.h;
      for (const swp of [false, true]) { const k = pts.filter(([x, y]) => inn(swp ? f2(y, x) : f2(x, y))).length; if (k >= 0.6 * pts.length && (!info.match[h] || k > info.match[h].n)) info.match[h] = { hole: Number(h2), swap: swp, n: k }; } } }
  // (update 984) after placing: each hole's shots checked against its image (most should land on it)
  info.offImage = []; info.noImage = []; info.asIs = [];
  for (const [h, rs] of byHole) {
    const H = meta.holes?.[h]; if (!info.done.includes(h) && !info.pix.includes(h)) info.asIs.push(h);
    if (!H?.w || !H?.h) { info.noImage.push(h); continue; }
    const pts = rs.filter((r, i) => i % Math.max(1, Math.floor(rs.length / 400)) === 0 && r[iX] != null && r[iY] != null);
    const on = pts.filter((r) => r[iX] >= -0.05 * H.w && r[iX] <= 1.05 * H.w && r[iY] >= -0.05 * H.h && r[iY] <= 1.05 * H.h).length;
    if (!pts.length || on < 0.5 * pts.length) { info.offImage.push(h);
      // (update 988) where they are, against the image's size, for the first such hole (shown on Upload Data)
      if (!info.offAt && pts.length) { const xs = pts.map((r) => Number(r[iX])).sort((a, b) => a - b), ys = pts.map((r) => Number(r[iY])).sort((a, b) => a - b), q = (a, f) => Math.round(a[Math.floor(f * (a.length - 1))]);
        info.offAt = { hole: h, how: info.done.includes(h) ? "corners" : info.pix.includes(h) ? "x_pix" : "x, y", x: [q(xs, 0.05), q(xs, 0.95)], y: [q(ys, 0.05), q(ys, 0.95)], w: H.w, h: H.h }; } }
  }
  for (const k of ["done", "off", "pix", "offImage", "noImage", "asIs", "swap"]) info[k].sort((a, b) => a - b);
  if (info.off.length) console.warn(`${meta.name}: holes ${info.off.join(", ")} have corners, but the shots don't land on the image with them, so the file's pixels (or x, y as they were) were used`);
  return info;
}
/** (update 1047) let go of the raw rows kept (Tournament Results is done with them) */
export function freeRaw() { rawMemo.clear(); }
import("./memory.js").then((m) => m.onFree("maps", "a course's raw shots", () => { if (!rawMemo.size) return false; rawMemo.clear(); })).catch(() => {});
export async function loadRaw(meta) {
  const sig = cornerSig(meta), mk = `${stamp(meta)}#${sig}`; if (rawMemo.has(mk)) return rawMemo.get(mk);
  // (the rows are a fresh copy each read, so the device's copy stays in feet)
  const p = loadRawFeet(meta).then((rows) => { rows.corners = toPixels(meta, rows); return rows; }); // (update 984: always, for the check)
  rawMemo.set(mk, p); p.catch(() => rawMemo.delete(mk)); if (rawMemo.size > 1) rawMemo.delete(rawMemo.keys().next().value); return p;
}
async function loadRawFeet(meta) {
  const sk = stamp(meta);
  const p = (async () => {
    try { const hit = await idbDo("readonly", (st) => st.get(sk)); if (hit?.rows?.length) return hit.rows; } catch { /* (no IndexedDB here) */ }
    const snaps = await Promise.all(Array.from({ length: meta.rawChunks || 0 }, (_, i) => getDoc(doc(db, "courseHeat", meta.id, "chunks", `raw_${i}`))));
    const out = [];
    for (const s of snaps) { if (!s.exists()) continue; for (const r of await readChunk(s.data())) out.push(r); }
    try { await idbDo("readwrite", (st) => st.put({ rows: out, at: Date.now() }, sk));
      const keys = await idbDo("readonly", (st) => st.getAllKeys()); const mine = (keys || []).filter((k) => String(k).startsWith(`${meta.id}|`) && k !== sk); for (const k of mine) await idbDo("readwrite", (st) => st.delete(k));
      const all = (await idbDo("readonly", (st) => st.getAllKeys())) || []; const keepN = typeof navigator !== "undefined" && /iphone|ipad|ipod|android/i.test(navigator.userAgent || "") ? 4 : 8; /* (update 1548: the last 8 courses kept on the device (4 on a phone), was 3: opening a fourth downloaded every shot again) */ if (all.length > keepN) for (const k of all.slice(0, all.length - keepN)) if (k !== sk) await idbDo("readwrite", (st) => st.delete(k)); } catch { /* */ }
    return out; })();
  return p;
}

/** Does a map need building (raw shots newer than its maps, or maps from an older version of the analysis)? */
export const needsBuild = (c) => !!c.rawChunks && (!!c.needsBuild || c.builtVersion !== BUILD_VERSION);

/** Builds one map from its raw shots: the zones, history, past shots and Course Insights, saved on it. */
/* (update 1339) held while a course builds: the browser doesn't freeze a background tab that holds a lock, so a build keeps going
   on another tab or with the screen locked (the computer going to sleep still stops it) */
export async function buildCourse(meta, onStatus = () => {}) {
  if (typeof navigator !== "undefined" && navigator.locks?.request) return navigator.locks.request(`ta-build-${meta.id}`, () => buildCourse0(meta, onStatus));
  return buildCourse0(meta, onStatus);
}
async function buildCourse0(meta, onStatus) {
  onStatus(`Reading ${meta.name}’s shots…`);
  const rows = await loadRaw(meta);
  if (!rows.length) throw new Error(`No shots saved for ${meta.name}: upload them again.`);
  onStatus(`Working out ${meta.name} (${rows.length.toLocaleString()} shots)…`);
  if (!document.hidden) await new Promise((r) => setTimeout(r, 20)); /* (update 1339: no wait in a hidden tab) */
  const agg = shotAggregator(), cols = meta.rawCols || RAW_COLS;
  // (update 1291) the years left out (a redesigned hole, or course): skipYears { "*": every hole, "15": hole 15 }
  const sk = meta.skipYears || {}; let use = rows;
  if (Object.values(sk).some((a) => a?.length)) { const iY = cols.indexOf("year"), iH = cols.indexOf("hole"), all = (sk["*"] || []).map(String);
    use = rows.filter((r) => { const y = String(r[iY] ?? ""); return !all.includes(y) && !(sk[String(Number(r[iH]))] || []).map(String).includes(y); });
    onStatus(`Working out ${meta.name} (${use.length.toLocaleString()} shots, ${(rows.length - use.length).toLocaleString()} left out by year)…`); }
  if (!use.length) throw new Error(`Every shot of ${meta.name} is in a year left out.`);
  for (let i = 0; i < use.length; i += 100000) agg.add({ columns: cols, rows: use.slice(i, i + 100000) });
  const list = agg.finish().sort((a, b) => b.players.size - a.players.size);
  if (!list.length) throw new Error(`No usable shots for ${meta.name}.`);
  const [name] = await uploadShotCourses(list.slice(0, 1), onStatus, { into: meta.id, finalize: { meta, rows: use } }); // (update 1512: Cal's targets made final)
  // (update 984) how each hole's shots were put on its image, and the holes where they miss it (shown on Upload Data)
  const ci = rows.corners || {}, placed = { corners: ci.done || [], pixels: ci.pix || [], asIs: ci.asIs || [], badCorners: ci.off || [], offImage: ci.offImage || [], noImage: ci.noImage || [], offAt: ci.offAt || null, swapped: ci.swap || [], match: ci.match || {}, hasPixCols: (meta.rawCols || RAW_COLS).includes("x_pix") || ci.width > (meta.rawCols || RAW_COLS).length,
    saved: { cols: (meta.rawCols || RAW_COLS).length, width: ci.width ?? null, pixVals: ci.pixVals ?? null, rows: ci.rows ?? null } }; // (update 992: what the saved shots hold)
  await setDoc(doc(db, "courseHeat", meta.id), { builtVersion: BUILD_VERSION, builtAt: new Date(), needsBuild: false, placed }, { merge: true });
  resetHeatList();
  return name;
}

/** (update 1291) a hole's shots by year, from the raw shots: [{ year, shots, pins: Map(pin id → shots), events: Set }], newest first */
export async function yearsOnHole(meta, hole) {
  const rows = await loadRaw(meta), cols = meta.rawCols || RAW_COLS, iY = cols.indexOf("year"), iH = cols.indexOf("hole"), iP = cols.indexOf("pin_id"), iE = cols.indexOf("tournament"), iR = cols.indexOf("round"), by = new Map();
  for (const r of rows) { if (Number(r[iH]) !== Number(hole)) continue; const y = iY >= 0 && r[iY] != null ? String(r[iY]) : "?";
    const o = by.get(y) || by.set(y, { year: y, shots: 0, pins: new Map(), events: new Set(), rounds: new Map() }).get(y); o.shots++;
    const p = iP >= 0 ? String(r[iP] ?? "1").trim() || "1" : "1"; o.pins.set(p, (o.pins.get(p) || 0) + 1); if (iE >= 0 && r[iE]) o.events.add(String(r[iE]));
    // (update 1296) the pin each round was played to (its event and round number; the pin with the most shots that round)
    if (iR >= 0 && r[iR] != null) { const rk = `${iE >= 0 ? r[iE] ?? "" : ""}|${r[iR]}`, m = o.rounds.get(rk) || o.rounds.set(rk, { event: iE >= 0 ? String(r[iE] ?? "") : "", round: String(r[iR]), pins: new Map() }).get(rk); m.pins.set(p, (m.pins.get(p) || 0) + 1); } }
  for (const o of by.values()) o.rounds = [...o.rounds.values()].map((m) => ({ event: m.event, round: m.round, pin: [...m.pins].sort((a, b) => b[1] - a[1])[0][0], shots: [...m.pins.values()].reduce((t, v) => t + v, 0) }))
    .sort((a, b) => a.event.localeCompare(b.event) || (Number(a.round) || 0) - (Number(b.round) || 0) || a.round.localeCompare(b.round));
  return [...by.values()].sort((a, b) => b.year.localeCompare(a.year));
}
/** (update 1291) saves the years left out ({ "*": [...], "15": [...] }) and marks the course for a rebuild */
export async function setSkipYears(meta, skip) {
  const clean0 = Object.fromEntries(Object.entries(skip).map(([k, a]) => [k, [...new Set((a || []).map(String))].sort()]).filter(([, a]) => a.length));
  await updateDoc(doc(db, "courseHeat", meta.id), { skipYears: clean0, needsBuild: true }); meta.skipYears = clean0; resetHeatList(); return clean0;
}

/** Builds every map that needs it (or all, with force), one after another. Returns their names. */
export async function buildAll(onStatus = () => {}, { force = false, onPlan = null, onStep = null } = {}) {
  /* (update 1097) A to Z (the order the admin's checklist shows); onPlan gets the list, onStep each course as it starts and ends */
  const todo = (await listHeatCourses(true)).filter((c) => c.rawChunks && (force || needsBuild(c))).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  onPlan?.(todo.map((c) => ({ id: c.id, name: c.name })));
  const done = [];
  for (const [i, c] of todo.entries()) { onStep?.(c.id, "on");
    try { done.push(await buildCourse(c, (t) => onStatus(`${i + 1} of ${todo.length}: ${t}`))); } catch (e) { onStep?.(c.id, "fail"); throw e; }
    onStep?.(c.id, "done"); }
  return done;
}
