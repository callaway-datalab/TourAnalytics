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
    /* (update 1535) the tee aim: placed on the heatmap's bluest fairway spot (teeAim: the same scoring the heatmap colours by),
       within the 98th percentile of this hole's drives; its numbers the circle tool's fairway row there */
    let src = read.r.items;
    { const ai = src.findIndex((it) => it.k === "tee" && !it.mine && (it.h === "Aim" || /^Aim for/.test(it.t)) && it.at?.length);
      if (ai >= 0 && par >= 4) { const { teeAt, hiY } = teeReach(list, ids, ppyT);
        const zones = tabPool(list, ids, 1, par, ppyT).filter((q) => q.s != null && (!teeAt || Math.hypot(q.x - teeAt[0], q.y - teeAt[1]) / ppyT <= hiY)).map((q) => ({ x: q.x, y: q.y, L: q.lie, v: q.s, field: q.s, px: q.px, py: q.py }));
        const ta = teeAim(zones, { ppy: ppyT, teeAt, reach: hiY, par });
        if (ta) { src = [...src]; src[ai] = { k: "tee", h: "Aim", t: `Aim for ${ta.name} around ${ta.yds} yds off the tee (${ta.v}, ${nTxt(ta.n)}).`, at: [[Math.round(ta.x), Math.round(ta.y), Math.round(ta.R * 10) / 10, "good", 10, false]], fixed: 1 };
          /* (update 1536) and the Avoid the same way (the worst rough or bunker spot as the heatmap colours it); none when nothing is
             worse than the aim by 0.1 */
          const tv = teeAvoid(zones, { ppy: ppyT, teeAt, reach: hiY, par, aim: ta }), vi = src.findIndex((it) => it.k === "tee" && !it.mine && (it.h === "Avoid" || /^Stay out/.test(it.t)));
          const av = tv ? { k: "tee", h: "Avoid", t: `Stay out of ${tv.name} around ${tv.yds} yds off the tee (${tv.v}, ${nTxt(tv.n)}).`, at: [[Math.round(tv.x), Math.round(tv.y), Math.round(tv.R * 10) / 10, "bad", 10, false]], fixed: 1, mainLie: tv.lie } : null;
          if (vi >= 0) { if (av) src[vi] = av; else src.splice(vi, 1); } else if (av) src.splice(ai + 1, 0, av); } } }
    /* (update 1544) the misses round the green placed the same way (greenMisses): best, 2nd best and worst replace the build's */
    let missesPlaced = false;
    { const ROLE0 = /^(Best miss|2nd best miss|Worst miss)( so far)?$/, kkM = k && k > 1 ? k : Math.max(1, Math.min(2, par - 2));
      if (src.some((it) => it.k === "miss" && ROLE0.test(it.h))) {
        const lim = par >= 5 ? 100 : 50, pool = tabPool(list, ids, kkM, par, ppyT).filter((q) => q.s != null && (q.px == null || Math.hypot(q.x - q.px, q.y - q.py) / ppyT <= lim));
        const st0 = list.filter((q) => ids.has(q.pid) && q.st === kkM && q.lie !== "green"), from = st0.length ? [st0.reduce((t, q) => t + q.x, 0) / st0.length, st0.reduce((t, q) => t + q.y, 0) / st0.length] : null;
        const gm = greenMisses(pool, { ppy: ppyT, par, from });
        if (gm?.length) { const at0 = src.findIndex((it) => it.k === "miss" && ROLE0.test(it.h)); src = src.filter((it) => !(it.k === "miss" && ROLE0.test(it.h)));
          const tone = { best: "good", second: "ok", worst: "bad" };
          const mk = gm.map((b) => ({ k: "miss", h: b.role === "best" ? "Best miss" : b.role === "second" ? "2nd best miss" : "Worst miss",
            t: b.role === "best" ? `If you miss the green, miss ${b.lab}: ${b.v} (${nTxt(b.n)}).` : b.role === "second" ? `Second best: ${b.lab} (${b.v}, ${nTxt(b.n)}).` : `Worst: ${b.lab} (${b.v}, ${nTxt(b.n)}).`,
            at: [[Math.round(b.x), Math.round(b.y), Math.round(b.R * 10) / 10, tone[b.role], 8, true]], fixed: 1, mainLie: b.mainLie }));
          src.splice(Math.max(0, Math.min(at0, src.length)), 0, ...mk); missesPlaced = true; } } }
    const fin1 = (it) => { if (it.fixed) { const { fixed: _f, ...o } = it; return o; }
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
      { const capL = it.k === "miss" ? "green" : it.k === "tee" && it.h === "Avoid" ? "fairway" : null, cap = it.k === "miss" ? 0.4 : 0.1 /* (update 1556: a tee Avoid up to 10% fairway) */ /* (update 1509; 1511; 1532: a miss circle at most 40% green, a tee Avoid at most 5% fairway) */, LM = lieMap?.map, li = capL && LM?.lies ? LM.lies.indexOf(capL) : -1;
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
    const items = src.map(fin1).filter(Boolean);
    /* (update 1498/1499) red off the tee: never the fairway; around the green: the fairway or fringe is fine, the green isn't */
    const redOK = (it) => (it.k === "tee" && it.h === "Avoid") ? !/^(fairway|green)$/.test(it.mainLie || "") : it.k === "miss" ? it.mainLie !== "green" : true;
    for (let i = items.length - 1; i >= 0; i--) if (items[i].at?.[0]?.[3] === "bad" && !redOK(items[i])) items.splice(i, 1);
    /* (update 1532) a best, 2nd best or worst left out by the rules above: the next spot in the build's order (missAlt) that
       passes them, and doesn't overlap one kept by more than 2 yds, takes its place */
    { const alts = read.r.missAlt || [], role = (it) => (it.k !== "miss" ? null : /^(Best miss|2nd best miss)( so far)?$/.test(it.h) ? "g" : /^Worst miss( so far)?$/.test(it.h) ? "b" : null);
      let needG = 2 - items.filter((it) => role(it) === "g" && it.at?.length).length, needB = 1 - items.filter((it) => role(it) === "b" && it.at?.length).length;
      const over = (c) => items.some((o) => role(o) && o.at?.[0] && c[2] + o.at[0][2] - Math.hypot(c[0] - o.at[0][0], c[1] - o.at[0][1]) > 2 * ppyT);
      const hasMiss = read.r.items.some((it) => role(it));
      for (const alt of hasMiss && !missesPlaced ? alts : []) { const r0 = role(alt); if (r0 === "g" ? needG <= 0 : needB <= 0) continue;
        const f = fin1(alt); if (!f || !f.at?.[0] || (r0 === "b" && !redOK(f)) || over(f.at[0])) continue;
        items.push(f); if (r0 === "g") needG--; else needB--; if (needG <= 0 && needB <= 0) break; } }
    // (update 723) best, 2nd best and worst kept in order of their numbers after the recount: best lowest, each strictly
    // better than the next (one showing the same average as the one before it is left out); renamed and recoloured to fit
    const ROLE = /^(Best miss|2nd best miss|Worst miss)$/, misses = items.filter((it) => it.k === "miss" && ROLE.test(it.h) && it.at?.length);
    if (misses.length >= 2 && !missesPlaced) { // (update 1544: placed by greenMisses: already in order, on the same scoring as the heatmap)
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

/* ---------------------------------------------------------------------------------------------------------------------
 * (update 1535) ONE way to score a spot, shared by the heatmap (Strategy Maps) and Cal's tee aim (made at the rebuild), so
 * the aim circle always sits on the heatmap's bluest point: a spot is what a circle centred there scores (its own lie's shots
 * inside it, 10 yds off the tee and 8 round the green, as the circle tool counts), pulled toward what that lie scores at about
 * the same distance from the pin as if 3 such shots were in it too.
 * ------------------------------------------------------------------------------------------------------------------- */
/** the shots a Shot tab counts (k: the tab; null: every shot), each scored as if there in k shots: only where shot k really
 *  finishes (a 5 yd square, or the 8 round it, holding a stroke k + 1) and not back where shot k is played from */
export function tabPool(list, ids, k, par, ppy) {
  const A = 5 * (ppy || 3), on = new Set(); if (k) for (const q of list) if (ids.has(q.pid) && q.st === k + 1) on.add(`${Math.floor(q.x / A)}|${Math.floor(q.y / A)}`);
  const inArea = (q) => { const cx = Math.floor(q.x / A), cy = Math.floor(q.y / A); for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (on.has(`${cx + dx}|${cy + dy}`)) return true; return false; };
  const ydOf = (q) => (q.d == null ? null : q.lie === "green" ? q.d / 3 : q.d), yq = (q) => ydOf(q) ?? (q.px != null ? Math.hypot(q.x - q.px, q.y - q.py) / (ppy || 3) : null);
  const back = (() => { if (!k) return Infinity; if (k === Math.max(1, par - 2)) return 50; const ds = list.filter((q) => ids.has(q.pid) && q.st === k).map(yq).filter((y) => y != null).sort((a, b) => a - b); if (ds.length < 5) return Infinity; const m = ds[Math.floor(ds.length / 2)]; return k === 1 ? 0.85 * m : m; })();
  return !k ? list.filter((q) => ids.has(q.pid) && q.v != null) : list.filter((q) => ids.has(q.pid) && q.v != null && q.st >= 2 && inArea(q) && (yq(q) ?? 0) <= back).map((q) => ({ ...q, s: q.s == null ? null : q.s - q.st + k + 1, o: q }));
}
/** where the tee is (the tee shots' middle) and how far a drive goes here at most: the 98th percentile of this hole's drives */
export function teeReach(list, ids, ppy) {
  const tees = list.filter((q) => ids.has(q.pid) && q.st === 1); if (!tees.length) return { teeAt: null, hiY: Infinity };
  const teeAt = [tees.reduce((t, q) => t + q.x, 0) / tees.length, tees.reduce((t, q) => t + q.y, 0) / tees.length];
  const L = list.filter((q) => ids.has(q.pid) && q.st === 2).map((q) => Math.hypot(q.x - teeAt[0], q.y - teeAt[1]) / (ppy || 3)).sort((a, b) => a - b);
  return { teeAt, hiY: L.length >= 10 ? L[Math.min(L.length - 1, Math.floor(0.98 * L.length))] : Infinity };
}
/** what a lie scores at about a distance from the pin: its shots within 15 yds of that distance (in 5 yd steps), pulled toward
 *  the lie's own average as if 5 of its shots were there too (and the lie's toward the hole's, as if 3) */
export function distPrior(zones, ppy) {
  const pz = zones.filter((z) => z.px != null), pin = pz.length ? [pz.reduce((t, z) => t + z.px, 0) / pz.length, pz.reduce((t, z) => t + z.py, 0) / pz.length] : null;
  const all = zones.length ? zones.reduce((t, z) => t + z.v, 0) / zones.length : 0, byL = new Map(), lieM = {}, table = {}, B = 5, Wd = 15;
  const dOf = (x, y) => (pin ? Math.hypot(x - pin[0], y - pin[1]) / (ppy || 3) : 0);
  for (const z of zones) (byL.get(z.L) || byL.set(z.L, []).get(z.L)).push([dOf(z.x, z.y), z.v]);
  for (const [L, a] of byL) { const mL = (a.reduce((t, p) => t + p[1], 0) + 3 * all) / (a.length + 3); lieM[L] = mL;
    const top = Math.ceil(Math.max(...a.map((p) => p[0])) / B) + 4, t = new Float32Array(top + 1);
    for (let b = 0; b <= top; b++) { let s = 0, n = 0; for (const [d, v] of a) if (Math.abs(d - b * B) <= Wd) { s += v; n++; } t[b] = (s + 5 * mL) / (n + 5); }
    table[L] = t; }
  return { pin, at(L, x, y) { const t = table[L]; if (!t) return lieM[L] ?? all; return t[Math.max(0, Math.min(t.length - 1, Math.round(dOf(x, y) / B)))]; } };
}
/** a shot's weight in a circle: whole inside it, fading out over the next tenth of its size (the heatmap's edges stay soft) */
export const discW = (d) => (d <= 1 ? 1 : d < 1.1 ? (1.1 - d) / 0.1 : 0);
/** the best spot for a circle of R yds on a lie's shots: lowest score as the heatmap colours it, with minN or more of that
 *  lie's shots inside; ok(x, y): a spot it may sit on. { x, y, n, avg (the shots' own average, as the circle tool shows), val } */
/** (update 1556) shots bunched on a circle's edge, not spread through it: their middle more than half the radius from its centre,
 *  or under a fifth of them in its inner 60% (it needn't be centred, only not all out on the rim) */
export const offEdge = (offR, innerShare) => offR > 0.5 || innerShare < 0.2;
export function bestAim(zones, { ppy, R = 10, k0 = 3, minN = 10, prior, ok = () => true, lie = "fairway", worst = false }) { // (update 1536: worst, the highest instead: Cal's Avoid)
  const fw = zones.filter((z) => z.L === lie); if (fw.length < minN) return null;
  const rp = R * (ppy || 3), cell = 1.1 * rp, G = new Map();
  for (const z of fw) { const kk = `${Math.floor(z.x / cell)}|${Math.floor(z.y / cell)}`; (G.get(kk) || G.set(kk, []).get(kk)).push(z); }
  const xs = fw.map((z) => z.x), ys = fw.map((z) => z.y), step = 2 * (ppy || 3);
  let best = null;
  for (let y = Math.min(...ys); y <= Math.max(...ys); y += step) for (let x = Math.min(...xs); x <= Math.max(...xs); x += step) {
    let s = 0, w = 0, n = 0, sf = 0, sx = 0, sy = 0, nIn = 0; const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const z of G.get(`${cx + dx}|${cy + dy}`) || []) {
      const d = Math.hypot(z.x - x, z.y - y) / rp, e = discW(d); if (!e) continue; s += e * z.v; w += e; if (d <= 1) { n++; sf += z.field ?? z.v; sx += z.x - x; sy += z.y - y; if (d <= 0.6) nIn++; } }
    if (n < minN) continue;
    if (offEdge(Math.hypot(sx / n, sy / n) / rp, nIn / n)) continue; /* (update 1556: looser, offEdge) */ // (update 1548) the circle sits over its shots: their middle within 30% of the radius of its centre, and a third or more of them in its inner 60% (shots bunched on one edge no longer count)
    if (!ok(x, y)) continue;
    const val = (s + k0 * prior.at(lie, x, y)) / (w + k0);
    const better = worst ? val > (best?.val ?? -Infinity) + 1e-9 : val < (best?.val ?? Infinity) - 1e-9;
    if (!best || better || (Math.abs(val - best.val) <= 1e-9 && n > best.n)) best = { x, y, n, avg: sf / n, val, lie };
  }
  return best;
}
/** the lie of a spot from the nearest shot within 4 yds (null: none near) */
export const lieByShots = (zones, ppy) => { const B = 4 * (ppy || 3), G = new Map(); for (const z of zones) { const kk = `${Math.floor(z.x / B)}|${Math.floor(z.y / B)}`; (G.get(kk) || G.set(kk, []).get(kk)).push(z); }
  return (x, y) => { const bx = Math.floor(x / B), by = Math.floor(y / B); let best = null, bd = B * B; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const z of G.get(`${bx + dx}|${by + dy}`) || []) { const d = (z.x - x) ** 2 + (z.y - y) ** 2; if (d <= bd) { bd = d; best = z.L; } } return best; }; };
/** (update 1545) every Cal circle holds 10 or more shots, 6 or more of them in one lie: lieOf(z) each shot's lie */
export const enoughIn = (zones, x, y, r, lieOf = (z) => z.L) => { let n = 0; const c = new Map(); for (const z of zones) if (Math.hypot(z.x - x, z.y - y) <= r) { n++; const l = lieOf(z); c.set(l, (c.get(l) || 0) + 1); } return n >= 10 && Math.max(0, ...c.values()) >= 6; };
/** (update 1537) how much of a circle (r pixels) is a lie: points through it, each its nearest shot's lie (none near: not counted) */
const RING = (() => { const o = []; for (let r = 0.2; r <= 1.001; r += 0.2) { const m = Math.round(12 * r) + 4; for (let k = 0; k < m; k++) { const a = (2 * Math.PI * k) / m; o.push([r * Math.cos(a), r * Math.sin(a)]); } } return o; })();
export const lieShare = (lieAt, x, y, r, is) => { let c = 0, t = 0; for (const [dx, dy] of RING) { const l = lieAt(x + dx * r, y + dy * r); if (!l) continue; t++; if (is(l)) c++; } return t ? c / t : 0; };
/** Cal's tee aim placed by bestAim: on the fairway, no farther than reach (yds from the tee); named by its third of the
 *  fairway and how far it is. zones: the tee tab's shots ({ x, y, L, v, field, px, py }) */
export function teeAim(zones, { ppy, teeAt, reach = Infinity, par = 4, prior = null }) {
  if (!teeAt) return null;
  const pr = prior || distPrior(zones, ppy), lieAt = lieByShots(zones, ppy), far = (x, y) => Math.hypot(x - teeAt[0], y - teeAt[1]) / (ppy || 3);
  const b = bestAim(zones, { ppy, R: 10, prior: pr, ok: (x, y) => far(x, y) <= reach && lieAt(x, y) === "fairway" && enoughIn(zones, x, y, 10 * (ppy || 3)) && lieShare(lieAt, x, y, 10 * (ppy || 3), (l) => l !== "fairway") <= 0.05 /* (update 1537: at most 5% off the fairway) */ }); if (!b) return null;
  const fw = zones.filter((z) => z.L === "fairway"), mx = fw.reduce((t, z) => t + z.x, 0) / fw.length, my = fw.reduce((t, z) => t + z.y, 0) / fw.length;
  const ux = mx - teeAt[0], uy = my - teeAt[1], ul = Math.hypot(ux, uy) || 1, lat = (x, y) => (ux * (y - teeAt[1]) - uy * (x - teeAt[0])) / ul;
  const ls = fw.map((z) => lat(z.x, z.y)).sort((a, c) => a - c), t1 = ls[Math.floor(ls.length / 3)], t2 = ls[Math.floor((2 * ls.length) / 3)], la = lat(b.x, b.y);
  const name = ls.length < 24 ? "the fairway" : la < t1 ? "the left side of the fairway" : la > t2 ? "the right side of the fairway" : "the middle of the fairway";
  return { ...b, name, yds: Math.round(far(b.x, b.y) / 5) * 5, R: 10 * (ppy || 3), v: (par + b.avg).toFixed(2) };
}

/** (update 1536) Cal's tee Avoid placed the same way: the highest-scoring spot on the rough or the bunkers as the heatmap colours
 *  them, a 10 yd circle with 8 or more of that lie's shots inside, at most 5% of it over the fairway (read from the shots' lies),
 *  no farther than reach, clear of the aim, and worse than the aim by 0.1 or more; named by its side and lie */
export function teeAvoid(zones, { ppy, teeAt, reach = Infinity, par = 4, prior = null, aim = null }) {
  if (!teeAt) return null;
  const pr = prior || distPrior(zones, ppy), lieAt = lieByShots(zones, ppy), far = (x, y) => Math.hypot(x - teeAt[0], y - teeAt[1]) / (ppy || 3), rp = 10 * (ppy || 3);
  const fwShare = (x, y) => lieShare(lieAt, x, y, rp, (l) => l === "fairway");
  const clear = (x, y) => !aim || Math.hypot(x - aim.x, y - aim.y) >= rp + (aim.R || rp) - 2 * (ppy || 3);
  let b = null;
  for (const lie of ["rough", "bunker"]) { const c = bestAim(zones, { ppy, R: 10, minN: 6, prior: pr, lie, worst: true, ok: (x, y) => far(x, y) <= reach && lieAt(x, y) === lie && clear(x, y) && fwShare(x, y) <= 0.1 /* (update 1556: up to 10% over the fairway) */ && enoughIn(zones, x, y, rp) /* (update 1545: 10+ shots, 6+ in one lie) */ }); if (c && (!b || c.val > b.val)) b = c; }
  if (!b || (aim && b.val < aim.val + 0.1)) return null;
  const fw = zones.filter((z) => z.L === "fairway"); if (!fw.length) return null;
  const mx = fw.reduce((t, z) => t + z.x, 0) / fw.length, my = fw.reduce((t, z) => t + z.y, 0) / fw.length, ux = mx - teeAt[0], uy = my - teeAt[1], ul = Math.hypot(ux, uy) || 1;
  const la = (ux * (b.y - teeAt[1]) - uy * (b.x - teeAt[0])) / ul, side = la < 0 ? "left" : "right";
  return { ...b, name: b.lie === "bunker" ? `the ${side} fairway bunkers` : `the ${side} rough`, yds: Math.round(far(b.x, b.y) / 5) * 5, R: rp, v: (par + b.avg).toFixed(2) };
}

/** (update 1544) Cal's best, 2nd best and worst misses round the green placed the same way as the tee targets: each an 8 yd
 *  circle scored on every shot off the green inside it (the circle tool's "All" row), leaning toward what misses score at about
 *  the same distance from the pin. Best: the lowest such spot (8+ shots, at most 40% green, not a thin strip of fringe, not
 *  within 5 yds of water); 2nd best: the next lowest clear of it and no worse than the average miss; worst: the highest (8+
 *  shots, else 5+), clear of both. zones: the approach tab's shots ({ x, y, lie, s, px, py }), green ones included. */
export function greenMisses(pool, { ppy, par = 4, from = null }) {
  const P = ppy || 3, R = 8 * P, all = pool.filter((q) => q.s != null && q.x != null);
  const off = all.filter((q) => q.lie !== "green"), greens = all.filter((q) => q.lie === "green"); if (off.length < 8) return null;
  const pz = all.filter((q) => q.px != null); if (!pz.length) return null;
  const pin = [pz.reduce((t, q) => t + q.px, 0) / pz.length, pz.reduce((t, q) => t + q.py, 0) / pz.length];
  const zones = off.map((q) => ({ x: q.x, y: q.y, L: "miss", v: q.s, field: q.s, px: q.px, py: q.py, lie: q.lie }));
  const pr = distPrior(zones, P), lieAt = lieByShots(all.map((q) => ({ x: q.x, y: q.y, L: q.lie })), P);
  const inside = (x, y) => zones.filter((z) => Math.hypot(z.x - x, z.y - y) <= R);
  const nearGreen = (p) => greens.some((g) => Math.hypot(g.x - p.x, g.y - p.y) <= 3 * P);
  const wet = off.filter((q) => q.lie === "water"), dry = (x, y) => !wet.some((q) => Math.hypot(q.x - x, q.y - y) <= R + 5 * P);
  const green40 = (x, y) => lieShare(lieAt, x, y, R, (l) => l === "green") <= 0.4;
  const apart = (o) => (x, y) => !o || Math.hypot(x - o.x, y - o.y) >= 2 * R - 2 * P;
  const enough = (x, y) => enoughIn(zones, x, y, R, (z) => z.lie); // (update 1545: 10+ shots off the green, 6+ in one lie)
  const safe = (x, y) => enough(x, y) && green40(x, y) && dry(x, y) && !fringeStrip(inside(x, y), P, nearGreen);
  const best = bestAim(zones, { ppy: P, R: 8, minN: 10, prior: pr, lie: "miss", ok: safe }); if (!best) return null;
  const avgMiss = zones.reduce((t, z) => t + z.v, 0) / zones.length;
  let second = bestAim(zones, { ppy: P, R: 8, minN: 10, prior: pr, lie: "miss", ok: (x, y) => apart(best)(x, y) && safe(x, y) }); if (second && second.val > avgMiss) second = null;
  const wOk = (x, y) => enough(x, y) && green40(x, y) && apart(best)(x, y) && apart(second)(x, y);
  let worst = bestAim(zones, { ppy: P, R: 8, minN: 10, prior: pr, lie: "miss", worst: true, ok: wOk });
  if (worst && worst.val <= (second || best).val) worst = null;
  // named by where it sits from the pin (against the way the approach comes in) and the lie most of its shots are in
  const org = from; // (where the approach is played from: long is past the pin that way)
  const fx = org ? pin[0] - org[0] : 0, fy = org ? pin[1] - org[1] : -1, fl = Math.hypot(fx, fy) || 1;
  const DIR = ["long", "long-right", "right", "short-right", "short", "short-left", "left", "long-left"];
  const LI = { fairway: "in the fairway", rough: "in the rough", bunker: "in a bunker", water: "in the water", other: "elsewhere" }, LN = { fairway: "the fairway", rough: "the rough", bunker: "a bunker", water: "the water", other: "other ground" };
  const name = (b) => { const dx = b.x - pin[0], dy = b.y - pin[1], along = (dx * fx + dy * fy) / fl, lat = (fx * dy - fy * dx) / fl;
    const a = ((Math.atan2(lat, along) * 180) / Math.PI + 360) % 360, side = DIR[Math.round(a / 45) % 8];
    const cnt = new Map(); for (const z of inside(b.x, b.y)) cnt.set(z.lie, (cnt.get(z.lie) || 0) + 1); const top = [...cnt].sort((p, q) => q[1] - p[1]);
    const lie = !top.length ? "other" : top[0][1] >= 0.6 * b.n || top.length < 2 ? top[0][0] : `${top[0][0]}+${top[1][0]}`;
    const lieTxt = lie.includes("+") ? `in ${lie.split("+").map((x) => LN[x] || "other ground").join(" or ")}` : LI[lie] || "elsewhere";
    return { lab: `${side} ${lieTxt}`, mainLie: top[0]?.[0] || null }; };
  const out = (b, role) => b && { ...b, ...name(b), role, v: (par + b.avg).toFixed(2), R };
  return [out(best, "best"), out(second, "second"), out(worst, "worst")].filter(Boolean);
}

/** (update 1553) why Cal's tee Avoid is or isn't at a spot: teeAvoid's rules one by one for a circle centred at (x, y), each lie it
 *  can name (rough, bunker), and whether a spot within 6 yds passes them all. For the circle tool (admins), so a spot Cal skipped
 *  says why. zones, ppy, teeAt, reach, aim: as teeAvoid's. Returns [{ lie, fails: [text], val, near: { x, y, val } | null }] */
export function avoidWhyNot(zones, { ppy, teeAt, reach = Infinity, aim = null, prior = null }, x, y) {
  if (!teeAt) return [];
  const P = ppy || 3, rp = 10 * P, pr = prior || distPrior(zones, P), lieAt = lieByShots(zones, P), far = (a, b) => Math.hypot(a - teeAt[0], b - teeAt[1]) / P;
  const test = (lie, cx, cy) => {
    const f = [], own = zones.filter((z) => z.L === lie && Math.hypot(z.x - cx, z.y - cy) <= rp), n = own.length;
    if (far(cx, cy) > reach) f.push(`past reach: ${Math.round(far(cx, cy))} yds, the limit ${Math.round(reach)}`);
    const lc = lieAt(cx, cy); if (lc !== lie) f.push(`its centre reads as ${lc || "no shots within 4 yds"}, not ${lie}`);
    if (aim && Math.hypot(cx - aim.x, cy - aim.y) < rp + (aim.R || rp) - 2 * P) f.push("on top of the aim");
    const fs = lieShare(lieAt, cx, cy, rp, (l) => l === "fairway"); if (fs > 0.1) f.push(`${Math.round(100 * fs)}% of it reads as fairway (10% at most)`);
    if (!enoughIn(zones, cx, cy, rp)) f.push("under 10 shots, or under 6 from one lie");
    if (n < 6) f.push(`${n} ${lie} shots (6 needed)`);
    else { const mx = own.reduce((t, z) => t + z.x - cx, 0) / n, my = own.reduce((t, z) => t + z.y - cy, 0) / n, nIn = own.filter((z) => Math.hypot(z.x - cx, z.y - cy) <= 0.6 * rp).length;
      if (offEdge(Math.hypot(mx, my) / rp, nIn / n)) f.push(`the ${lie} shots are bunched on the circle's edge`); }
    let s = 0, w = 0; for (const z of zones) { if (z.L !== lie) continue; const e = discW(Math.hypot(z.x - cx, z.y - cy) / rp); if (e) { s += e * z.v; w += e; } }
    const val = w ? (s + 3 * pr.at(lie, cx, cy)) / (w + 3) : null;
    if (aim && val != null && val < aim.val + 0.1) f.push("not 0.1 worse than the aim");
    return { fails: f, val };
  };
  return ["rough", "bunker"].map((lie) => { const t = test(lie, x, y); let near = null;
    if (t.fails.length) for (let dy = -6; dy <= 6; dy += 2) for (let dx = -6; dx <= 6; dx += 2) { if (dx * dx + dy * dy > 36) continue; const cx = x + dx * P, cy = y + dy * P, u = test(lie, cx, cy); if (!u.fails.length && (!near || u.val > near.val)) near = { x: cx, y: cy, val: u.val }; }
    return { lie, ...t, near }; }).filter((r) => zones.some((z) => z.L === r.lie && Math.hypot(z.x - x, z.y - y) <= rp));
}
