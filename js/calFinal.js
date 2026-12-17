/*
 * (update 1512) Cal's targets made final, ONCE, when the maps are rebuilt (courseShots.js uploadShotCourses), so every page
 * (Strategy Maps, Course Insights, the course report, the simulator, Optimal Targets…) shows the same circles and numbers.
 * Before, the stored circles were shown first and Strategy Maps re-counted them a moment later, so a circle jumped.
 * The rules (from Strategy Maps' re-count, updates 721-1511): each circle counted again from the shots inside it; a thin miss
 * circle moved up to 3 yds to take in shots just outside it; a miss circle at most 5% green and a tee Avoid at most 5%
 * fairway (moved the shortest way that does it, else left out); never a sliver by water or the fringe; red never on the
 * fairway off the tee or on the green; best / 2nd best / worst re-ranked by their numbers and kept apart.
 * read: one pin's stored read ({ r: { items } }); list: the hole's raw shots ({ pid, x, y, lie, v, st, s }); ids: the pins
 * counted (Set of ids); ppyT: image pixels a yard; par; lieMap: the hole picture's lies ({ map: { cls, lies }, s, gw, gh })
 * or null (no limits then); k: the shot tab (null: the approach shot is par - 2, at most 2).
 */
import { fringeStrip } from "./strategy.js";
import { lieName } from "./courseHeat.js";
import { clientKey } from "./data.js";

/** (update 752; 975) a Cal tip's lie: a miss is never on the green, so from the rest of the text ("miss" when it names none) */
export const lieOfTip = (it) => { const t = String(it.t).replace(/miss(?:ing)? (?:it|the green)/gi, ""); if (it.k === "miss" && !/bunker|rough|fairway/i.test(t)) return "miss"; if (it.k === "tee" && /^Aim/.test(t)) return "fairway"; return /bunker/i.test(t) ? "bunker" : /rough/i.test(t) ? "rough" : /fairway/i.test(t) ? "fairway" : /green/i.test(t) ? "green" : null; };

export function finalizeRead(read, { list, ids, ppyT, par, lieMap = null, k = null }) {
  if (!read?.r?.items?.length) return read;
    // (update 752) a miss is never on the green ("If you miss the green" isn't its lie): its lie from the rest of the text
    const nTxt = (m) => `${m < 15 ? "only " : ""}${m} sample${m === 1 ? "" : "s"}`;
    /* (update 1523) a spot's lie for the 5% rules: the lie of the nearest shot within 4 yds of it (every shot on the hole, any
       pin), else the picture's colours (which read a fairway's lighter stripes or first cut as rough, so a circle passed when
       it plainly sat over the fairway) */
    const B = 4 * ppyT, buck = new Map(); for (const q of list) { if (!q.lie || q.x == null) continue; const kb = `${Math.floor(q.x / B)}|${Math.floor(q.y / B)}`; (buck.get(kb) || buck.set(kb, []).get(kb)).push(q); }
    const lieNear = (x, y) => { const bx = Math.floor(x / B), by = Math.floor(y / B); let best = null, bd = B * B;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const q of buck.get(`${bx + dx}|${by + dy}`) || []) { const d = (q.x - x) ** 2 + (q.y - y) ** 2; if (d <= bd) { bd = d; best = q.lie; } }
      return best; };
    const edgeM = shotEdge(list, ppyT);
    const fin1 = (it) => {
      // (update 738) a miss with no lie named ("miss long"): every shot in its circle that missed the green
      const a = it.at?.[0], L = a ? (it.k === "miss" || it.k === "tee" ? "miss" : lieOfTip(it)) : null; if (!a || !L) return it; /* (update 997: a target counts every shot off the green inside it, whatever its lie) */
      const kk = it.k === "tee" ? 1 : k && k > 1 ? k : Math.max(1, Math.min(2, par - 2)); // (the shot whose results the tip is about; update 747: a par 5's approach is Shot 2)
      const pool = list.filter((q) => ids.has(q.pid) && q.v != null && q.st >= 2).map((q) => ({ ...q, s: q.s == null ? null : q.s - q.st + kk + 1 })); // (update 747: every shot from there, as in regulation)
      const ry = it.k === "miss" ? 8 /* (update 1517: every miss round the green an 8 yd circle) */ : [8, 10].sort((p, q) => Math.abs(p * ppyT - a[2]) - Math.abs(q * ppyT - a[2]))[0], R = ry * ppyT;
      const fits = (q) => q.s != null && (L === "miss" ? q.lie !== "green" : q.lie === L);
      const inAt = (cx, cy) => pool.filter((q) => fits(q) && Math.hypot(q.x - cx, q.y - cy) <= R);
      // (update 738) a thin miss circle (under 10 shots): moved up to 3 yds when that takes in shots sitting just outside it
      let cx = a[0], cy = a[1], mem = inAt(cx, cy);
      if (it.k === "miss" && mem.length < 10) { let best = { n: mem.length, d: 0, x: cx, y: cy };
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const d = Math.hypot(dx, dy); if (!d || d > 3) continue; const x2 = a[0] + dx * ppyT, y2 = a[1] + dy * ppyT, n2 = inAt(x2, y2).length;
          if (n2 > best.n || (n2 === best.n && n2 > mem.length && d < best.d)) best = { n: n2, d, x: x2, y: y2 }; }
        if (best.n > mem.length) { cx = best.x; cy = best.y; mem = inAt(cx, cy); } }
      /* (update 1508; 1509; 1511: 5% each) a miss circle round the green covers at most 5% green, and a tee Avoid circle at most 5% fairway
         (from the map's lies): moved the shortest way that does it (up to its own size, keeping at least 60% of its shots,
         and never fewer than 5), else left out */
      { const capL = it.k === "miss" ? "green" : it.k === "tee" && it.h === "Avoid" ? "fairway" : null, cap = it.k === "miss" ? 0.4 : 0.05 /* (update 1509; 1511; 1532: a miss circle at most 40% green, a tee Avoid at most 5% fairway) */, LM = lieMap?.map, li = capL && LM?.lies ? LM.lies.indexOf(capL) : -1;
        if (capL) { const share = (x, y) => { const e = edgeM.share(x, y, R, capL); if (e != null) return e; /* (update 1524: the edge from the shots' lies) */ let c = 0, t = 0; const st0 = Math.max(0.5, ppyT / 2) ; for (let yy = -R; yy <= R; yy += st0) for (let xx = -R; xx <= R; xx += st0) { if (xx * xx + yy * yy > R * R) continue;
            const nl = lieNear(x + xx, y + yy); if (nl) { t++; if (nl === capL) c++; continue; }
            if (li < 0) continue; const i = Math.round((x + xx) * lieMap.s), j = Math.round((y + yy) * lieMap.s); if (i < 0 || j < 0 || i >= lieMap.gw || j >= lieMap.gh) continue; t++; if (LM.cls[j * lieMap.gw + i] === li) c++; } return t ? c / t : 0; };
          if (share(cx, cy) > cap) { const need = Math.max(5, Math.ceil(0.6 * mem.length)), offs = [];
            for (let dy = -ry; dy <= ry; dy++) for (let dx = -ry; dx <= ry; dx++) { const d = Math.hypot(dx, dy); if (d && d <= ry) offs.push([d, dx, dy]); }
            offs.sort((p, q) => p[0] - q[0]); let moved = false;
            for (const [, dx, dy] of offs) { const x2 = cx + dx * ppyT, y2 = cy + dy * ppyT; if (share(x2, y2) > cap) continue; const m2 = inAt(x2, y2); if (m2.length < need) continue; cx = x2; cy = y2; mem = m2; moved = true; break; }
            if (!moved) return null; } } }
      /* (update 1498) a place to aim a miss is never a sliver by water (a ball in the water or a drop within 5 yds of its
         edge); and the lie most of its shots are in, so a red circle is never the fairway or the green */
      const wetNear = it.k === "miss" && a[3] !== "bad" && list.some((q) => ids.has(q.pid) && q.lie === "water" && Math.hypot(q.x - cx, q.y - cy) <= R + 5 * ppyT);
      const lieCnt = new Map(); for (const q of list) if (ids.has(q.pid) && Math.hypot(q.x - cx, q.y - cy) <= R) lieCnt.set(q.lie, (lieCnt.get(q.lie) || 0) + 1);
      const mainLie = [...lieCnt].sort((p, q) => q[1] - p[1])[0]?.[0] || null;
      if (wetNear) return null;
      /* (update 1502) nor the fringe: the shots in it a thin strip at the green's edge */
      if (it.k === "miss" && a[3] !== "bad") { const gr = list.filter((q) => ids.has(q.pid) && q.lie === "green" && Math.hypot(q.x - cx, q.y - cy) <= R + 4 * ppyT);
        if (fringeStrip(mem, ppyT, (q) => gr.some((g) => Math.hypot(g.x - q.x, g.y - q.y) <= 3 * ppyT))) return null; }
      if (!mem.length) return { ...it, at: [[cx, cy, R, a[3], ry, it.k === "miss"]], recounted: true, mainLie };
      const v = (par + mem.reduce((t, q) => t + q.s, 0) / mem.length).toFixed(2);
      const t = String(it.t).replace(/\((\d+\.\d+), (only )?(\d+) samples?\)/, `(${v}, ${nTxt(mem.length)})`).replace(/: (\d+\.\d+) \((only )?(\d+) samples?\)/, `: ${v} (${nTxt(mem.length)})`);
      // (update 738) enough shots after the recount (10+): no longer "too few to rank" / "so far"
      const firm = mem.length >= 10, t2 = firm ? t.replace(/^Too few misses to rank firmly; so far, /, "If you miss the green, ").replace(/^Worst so far: /, "Worst: ") : t, h2 = firm ? String(it.h).replace(/ so far$/, "") : it.h;
      return { ...it, h: h2, t: t2, at: [[cx, cy, R, a[3], ry, it.k === "miss"], ...(it.at.slice(1))], recounted: true, mainLie }; // (ry: its size in yds; a miss circle: the green left out)
    };
    const items = read.r.items.map(fin1).filter(Boolean);
    /* (update 1498/1499) red off the tee: never the fairway; around the green: the fairway or fringe is fine, the green isn't */
    const redOK = (it) => (it.k === "tee" && it.h === "Avoid") ? !/^(fairway|green)$/.test(it.mainLie || "") : it.k === "miss" ? it.mainLie !== "green" : true;
    for (let i = items.length - 1; i >= 0; i--) if (items[i].at?.[0]?.[3] === "bad" && !redOK(items[i])) items.splice(i, 1);
    /* (update 1532) a best, 2nd best or worst left out by the rules above: the next spot in the build's order (missAlt) that
       passes them, and doesn't overlap one kept by more than 2 yds, takes its place */
    { const alts = read.r.missAlt || [], role = (it) => (it.k !== "miss" ? null : /^(Best miss|2nd best miss)( so far)?$/.test(it.h) ? "g" : /^Worst miss( so far)?$/.test(it.h) ? "b" : null);
      let needG = 2 - items.filter((it) => role(it) === "g" && it.at?.length).length, needB = 1 - items.filter((it) => role(it) === "b" && it.at?.length).length;
      const over = (c) => items.some((o) => role(o) && o.at?.[0] && c[2] + o.at[0][2] - Math.hypot(c[0] - o.at[0][0], c[1] - o.at[0][1]) > 2 * ppyT);
      const hasMiss = read.r.items.some((it) => role(it));
      for (const alt of hasMiss ? alts : []) { const r0 = role(alt); if (r0 === "g" ? needG <= 0 : needB <= 0) continue;
        const f = fin1(alt); if (!f || !f.at?.[0] || (r0 === "b" && !redOK(f)) || over(f.at[0])) continue;
        items.push(f); if (r0 === "g") needG--; else needB--; if (needG <= 0 && needB <= 0) break; } }
    // (update 723) best, 2nd best and worst kept in order of their numbers after the recount: best lowest, each strictly
    // better than the next (one showing the same average as the one before it is left out); renamed and recoloured to fit
    const ROLE = /^(Best miss|2nd best miss|Worst miss)$/, misses = items.filter((it) => it.k === "miss" && ROLE.test(it.h) && it.at?.length);
    if (misses.length >= 2) {
      const val = (it) => { const m = /(?:\(|: )(\d+\.\d{2})[ ,]/.exec(String(it.t)); return m ? Number(m[1]) : null; };
      const place = (it) => (/^If you miss the green, miss (.+?): \d/.exec(it.t) || /^Second best: (.+?) \(/.exec(it.t) || /^Worst: (.+?) \(/.exec(it.t) || [])[1];
      const cnt = (it) => (/\(?(?:\d+\.\d{2})(?:,| \() ?((?:only )?\d+ samples?)\)/.exec(it.t) || [])[1];
      const ok = misses.filter((it) => val(it) != null && place(it) && cnt(it)).sort((a, b) => val(a) - val(b)), keep = [];
      // (update 725) and apart: each circle overlapping every one kept before it by 2 yds at most
      const clash = (it) => keep.some((o) => { const a = it.at[0], b = o.at[0]; return a[2] + b[2] - Math.hypot(a[0] - b[0], a[1] - b[1]) > 2 * ppyT; });
      for (const it of ok) if ((!keep.length || val(it).toFixed(2) !== val(keep.at(-1)).toFixed(2)) && !clash(it)) keep.push(it);
      if (keep.length >= 1) { // (update 725: even one left: the others overlapped it)
        /* (update 1498) the worst is never on the green: such a last spot stays a 2nd best (one of them) */
        const lastRed = redOK(keep.at(-1)); if (!lastRed && keep.length >= 3) keep.pop();
        const v2 = (it) => val(it).toFixed(2), last = keep.length >= 2 && lastRed ? keep.length - 1 : -1;
        const re = keep.map((it, i) => { const tone = i === 0 ? "good" : i === last ? "bad" : "ok", h = i === 0 ? "Best miss" : i === last ? "Worst miss" : "2nd best miss";
          const t = i === 0 ? `If you miss the green, miss ${place(it)}: ${v2(it)} (${cnt(it)}).` : i === last ? `Worst: ${place(it)} (${v2(it)}, ${cnt(it)}).` : `Second best: ${place(it)} (${v2(it)}, ${cnt(it)}).`;
          return { ...it, h, t, at: it.at.map((c) => { const c2 = [...c]; c2[3] = tone; return c2; }) }; });
        const first = items.indexOf(misses[0]), rest = items.filter((it) => !misses.includes(it));
        items.splice(0, items.length, ...rest.slice(0, first), ...re.slice(0, 3).filter((x, i, arr) => arr.length <= 3 || i < 2 || i === arr.length - 1), ...rest.slice(first));
      }
    }
  const { missAlt: _alt, ...r0 } = read.r; // (update 1532: the runners-up used here, not kept)
  return { ...read, r: { ...r0, items }, fin: 1 };
}

/** Image pixels a yard on a hole: the middle ratio of distance on the picture to the file's yards (shots off the green, 15+ yds). */
export function ppyOfShots(list) { const rs = list.filter((q) => q.lie !== "green" && q.d > 15 && q.px != null).slice(0, 4000).map((q) => Math.hypot(q.x - q.px, q.y - q.py) / q.d).sort((a, b) => a - b); return rs.length ? rs[Math.floor(rs.length / 2)] : 3; }

/** (update 1512) the raw rows (RAW_COLS, x and y in the picture's pixels) as each hole's shots: { pid, st, lie, v, d, x, y,
 *  px, py, s } (s: the hole's score to par, from the shot that holed out), as Strategy Maps' raw index reads them */
export function calShots(rows) {
  const by = new Map(), trails = new Map(), num0 = (v) => (v == null || v === "" ? null : Number(v));
  for (const r of rows) {
    const h = num0(r[6]), x = num0(r[13]), y = num0(r[14]); if (!h || x == null || y == null) continue;
    const q = { pid: String(r[8] ?? "1").trim() || "1", st: num0(r[10]), lie: lieName(r[9]) || "other", v: num0(r[15]), d: num0(r[18]), x, y, px: num0(r[16]), py: num0(r[17]), s: null };
    (by.get(h) || by.set(h, []).get(h)).push(q);
    const idv = r[4] != null && r[4] !== "" ? r[4] : r[3], key = idv != null ? clientKey(String(Number.isFinite(Number(idv)) ? Number(idv) : idv)) : null, tk = `${h}|${key}|${r[0]}|${r[5]}`;
    const T = trails.get(tk) || trails.set(tk, { qs: [], s: null }).get(tk); T.qs.push(q);
    if (num0(r[12]) === 1) { const sf = num0(r[11]), par0 = num0(r[7]); T.s = sf != null ? Math.round(sf) : q.st != null && par0 ? q.st - par0 : null; }
  }
  for (const T of trails.values()) for (const q of T.qs) q.s = T.s;
  return by;
}

/** (update 1522) a circle kept to at most `cap` of one lie (from a map's lies: { map: { cls, lies }, s, gw, gh }): moved the
 *  shortest way that does it, up to its own size; null when nowhere within that does (it's left out then). For the circles
 *  made for the player picked (their own Avoid off the tee), which aren't in the targets the rebuild made final. */
export function capCircle(cx, cy, R, lieMap, lie, cap = 0.05, edge = null) { // (update 1524: edge, shotEdge's: the shots' lies first) // (update 1523) lieAt(x, y): a spot's lie from the shots near it (null: none near), before the picture's colours
  const L = lieMap?.map, li = L?.lies ? L.lies.indexOf(lie) : -1; if ((li < 0 && !edge) || !(R > 0)) return [cx, cy];
  const st = Math.max(0.5, R / 12), share = (x, y) => { const e = edge ? edge.share(x, y, R, lie) : null; if (e != null) return e; if (li < 0) return 0; let c = 0, t = 0; for (let yy = -R; yy <= R; yy += st) for (let xx = -R; xx <= R; xx += st) { if (xx * xx + yy * yy > R * R) continue;
    const i = Math.round((x + xx) * lieMap.s), j = Math.round((y + yy) * lieMap.s); if (i < 0 || j < 0 || i >= lieMap.gw || j >= lieMap.gh) continue; t++; if (L.cls[j * lieMap.gw + i] === li) c++; } return t ? c / t : 0; };
  if (share(cx, cy) <= cap) return [cx, cy];
  const offs = []; for (let r = 1; r <= 8; r++) for (let a = 0; a < 16; a++) offs.push([(r * R) / 8, (a * Math.PI) / 8]);
  for (const [d, a] of offs) { const x = cx + d * Math.cos(a), y = cy + d * Math.sin(a); if (share(x, y) <= cap) return [x, y]; }
  return null;
}

/** (update 1524) where a lie's edge runs near a spot, from the shots' own lies: the shots within twice a circle's size of it,
 *  those in the lie against those in any other (the tee left out), with a straight edge fitted between them (a logistic fit,
 *  kept steady); the share of the circle on the lie's side. Too few of either to fit: the nearest shot's lie (within 4 yds)
 *  point by point when the lie's shots are there; null when none of the lie's are near (the picture's colours decide then). */
export function shotEdge(list, ppy) {
  const B = 4 * ppy, buck = new Map(); for (const q of list) { if (!q.lie || q.x == null || q.lie === "tee") continue; const kb = `${Math.floor(q.x / B)}|${Math.floor(q.y / B)}`; (buck.get(kb) || buck.set(kb, []).get(kb)).push(q); }
  const near = (x, y, r) => { const out = [], k = Math.ceil(r / B), bx = Math.floor(x / B), by = Math.floor(y / B);
    for (let dy = -k; dy <= k; dy++) for (let dx = -k; dx <= k; dx++) for (const q of buck.get(`${bx + dx}|${by + dy}`) || []) if ((q.x - x) ** 2 + (q.y - y) ** 2 <= r * r) out.push(q); return out; };
  const lieAt = (x, y) => { let best = null, bd = B * B; for (const q of near(x, y, B)) { const d = (q.x - x) ** 2 + (q.y - y) ** 2; if (d <= bd) { bd = d; best = q.lie; } } return best; };
  const pts = (R) => { const o = [], st = R / 8; for (let yy = -R; yy <= R; yy += st) for (let xx = -R; xx <= R; xx += st) if (xx * xx + yy * yy <= R * R) o.push([xx, yy]); return o; };
  return { lieAt, share(x, y, R, lie) {
    const Q = near(x, y, 2 * R), pos = Q.filter((q) => q.lie === lie), neg = Q.length - pos.length; if (!pos.length) return null;
    const P = pts(R);
    if (pos.length >= 3 && neg >= 3) { // the edge: w0 + w1 u + w2 v > 0 on the lie's side (u, v: in circle sizes from the spot)
      let w = [0, 0, 0]; const X = Q.map((q) => [1, (q.x - x) / R, (q.y - y) / R, q.lie === lie ? 1 : 0]), lam = 0.3;
      for (let it = 0; it < 12; it++) { const H = [[lam, 0, 0], [0, lam, 0], [0, 0, lam]], g = [-lam * w[0], -lam * w[1], -lam * w[2]]; H[0][0] = 1e-6;
        for (const [a, b, c, yv] of X) { const z = w[0] * a + w[1] * b + w[2] * c, p = 1 / (1 + Math.exp(-z)), s = p * (1 - p), f = [a, b, c]; for (let i = 0; i < 3; i++) { g[i] += (yv - p) * f[i]; for (let j = 0; j < 3; j++) H[i][j] += s * f[i] * f[j]; } }
        const d = solve3(H, g); if (!d) break; w = w.map((v, i) => v + d[i]); if (Math.hypot(...d) < 1e-4) break; }
      return P.filter(([u, v]) => w[0] + (w[1] * u) / R + (w[2] * v) / R > 0).length / P.length; }
    let c = 0, t = 0; for (const [u, v] of P) { const l = lieAt(x + u, y + v); if (!l) continue; t++; if (l === lie) c++; } return t ? c / t : null; } };
}
function solve3(A, b) { const M = A.map((r, i) => [...r, b[i]]); for (let i = 0; i < 3; i++) { let p = i; for (let r = i + 1; r < 3; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r; [M[i], M[p]] = [M[p], M[i]]; if (Math.abs(M[i][i]) < 1e-12) return null;
  for (let r = 0; r < 3; r++) if (r !== i) { const f = M[r][i] / M[i][i]; for (let c = i; c < 4; c++) M[r][c] -= f * M[i][c]; } } return [M[0][3] / M[0][0], M[1][3] / M[1][1], M[2][3] / M[2][2]]; }
