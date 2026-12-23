// (update 828) What's in the Bag from the stats data: the clubs a player hit at their latest events (the shot data's own
// club, e.g. "7 Iron", with the brand and model hit most with it there) and their ball. WITB shows it for every player
// (one who has never signed in too), and fills an empty bag with it (their own, or as their caddie).
import * as PI from "./playerInsights.js";
import { gearInfo } from "./sg.js";
// (the club order as bag.js sorts it: driver, woods, hybrids, irons, wedges, putter; kept here so this needs no database)
function clubRank(label) { const t = String(label), n = parseFloat(t.replace(/[^\d.]/g, "")) || 0;
  if (/^driver/i.test(t)) return n / 100; if (/^non\W*driver/i.test(t)) return 0.5; if (/^\d+w$/i.test(t)) return 1 + n / 100; if (/^\d+H$/.test(t)) return 2 + n / 100; if (/^\d+i$/i.test(t)) return 3 + n / 100; if (/^iron$/i.test(t)) return 3.5;
  if (/^PW$/i.test(t)) return 3.98; if (/^AW$/i.test(t)) return 3.99; if (/wedge/i.test(t)) return 4 + n / 1000; if (/putter/i.test(t)) return 5; return 6; }

const deg = (n) => `${n}°`;
const DRIVER_LOFTS = [7, 8, 8.5, 9, 9.5, 10, 10.5, 11, 12], WEDGE_LOFTS = [44, 46, 48, 50, 52, 54, 56, 58, 60, 62, 64];
const near = (list, v) => list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
/** the shot data's club name, and its kind from the model ("Iron|…"), as a WITB club { cat, type } (null: can't tell which) */
export function witbClub(label, kind) {
  const t = String(label || "").toLowerCase().replace(/[-_]/g, " ").trim(), num = (re) => { const m = re.exec(t); return m ? Number(m[1]) : null; };
  if (!t && !kind) return null;
  if (/putt/.test(t) || kind === "Putter") return { cat: "Putter", type: "Putter" };
  if (/driver|^dr$|^1w$/.test(t) || (kind === "Driver" && !/wood|\dw\b/.test(t))) { const l = num(/(\d+(?:\.\d+)?)\s*(?:°|deg)/); return { cat: "Driver", type: l ? deg(near(DRIVER_LOFTS, l)) : "Driver" }; }
  const w = num(/^(\d+)\s*(?:w|wood|fw|fairway)\b/) ?? num(/(\d+)\s*wood/); if (w) return { cat: "Fairway Wood", type: `${w}w` };
  const h = num(/^(\d+)\s*(?:h|hy|hyb|hybrid|rescue)\b/) ?? num(/(\d+)\s*hybrid/); if (h) return { cat: "Hybrid", type: `${h}H` };
  if (/^(pw|p|pitching)\b/.test(t)) /* (update 1575: a whole word: "Paradym" isn't a PW) */ return { cat: "Iron", type: "PW" };
  if (/^(aw|gw|uw|approach|gap)\b/.test(t)) return { cat: "Iron", type: "AW" };
  const i = num(/^(\d+)\s*(?:i|iron)\b/) ?? num(/(\d+)\s*iron/); if (i) return { cat: "Iron", type: `${i}i` };
  const l = num(/(\d{2})\s*(?:°|deg|degree)?\s*(?:wedge|w)?$/) ?? num(/(\d{2})\s*(?:°|deg)/); if (l && l >= 40 && l <= 66) return { cat: "Wedge", type: deg(near(WEDGE_LOFTS, l)) };
  if (/^(sw|sand)/.test(t)) return { cat: "Wedge", type: "Wedge" };
  if (/^(lw|lob)/.test(t)) return { cat: "Wedge", type: "Wedge" };
  /* (update 1571) the data's plain "Iron" and "Wedge" (no number or loft: every iron, or wedge, as one): a club the bag can hold */
  if (/^irons?$/.test(t)) return { cat: "Iron", type: "Iron" };
  if (/^wedges?$/.test(t)) return { cat: "Wedge", type: "Wedge" };
  return null;
}

/** (update 1284) a mini driver, fairway wood or hybrid in the data ({ cat, type }; null: another club). The data can't say
 * which wood a tee shot was hit with (its "Non-Driver"), so these clubs carry no strokes gained or shots; a mini driver
 * is a Driver. The type is read from the club or model ("3 Wood" → 3w), else a guess the player can edit. */
const WOOD_KINDS = new Set(["Non-Driver", "Fairway Wood", "Hybrid"]);
export function woodOf(lbl0, kind, model) { const lbl = /non\W*driver/i.test(String(lbl0 || "")) ? "" : lbl0, t = `${lbl || ""} ${model || ""}`, w = witbClub(lbl, kind === "Non-Driver" ? null : kind), mini = /mini/i.test(t);
  if (!mini && !WOOD_KINDS.has(kind) && w?.cat !== "Fairway Wood" && w?.cat !== "Hybrid") return null;
  if (w && ["Iron", "Wedge", "Putter"].includes(w.cat)) return null; if (/\biron\b|wedge/i.test(t) && !/hybrid|wood/i.test(t)) return null;
  if (mini) return { cat: "Driver", type: "Driver" }; if (w?.cat === "Driver") return null;
  return { cat: "Non-Driver", type: "Non-Driver" }; // (update 1285: one Non-Driver; the player can edit it to a fairway wood or hybrid)
  const n = (re) => { const m = re.exec(t); return m ? `${m[1]}` : null; };
  if (w?.cat === "Hybrid" || kind === "Hybrid" || /hybrid|rescue|\b\d+\s*h\b/i.test(t)) { const h = w?.cat === "Hybrid" ? w.type : n(/\b(\d+)\s*(?:h|hy|hyb|hybrid)\b/i) ? `${n(/\b(\d+)\s*(?:h|hy|hyb|hybrid)\b/i)}H` : null; return { cat: "Hybrid", type: ["2H", "3H", "4H", "5H", "6H", "7H"].includes(h) ? h : "3H" }; }
  const f = w?.cat === "Fairway Wood" ? w.type : n(/\b(\d+)\s*(?:w|wood|fw)\b/i) ? `${n(/\b(\d+)\s*(?:w|wood|fw)\b/i)}w` : null;
  return { cat: "Fairway Wood", type: ["2w", "3w", "4w", "5w", "7w", "9w", "11w"].includes(f) ? f : "3w" }; }
/** { year, tour, events: [names], clubs: [{ label, cat, type, brand, model, rounds, sg }], ball } from the last 3 events */
/* (update 1573) a tour shot's club where the data names none ("Iron", "Wedge": no number or loft): the club of that kind in
   the player's bag whose stock yardage is nearest the distance the shot went (the middle of the data's distance range; an
   approach goes about as far as it had to the pin). null: not such a shot, or no club with a yardage to match */
const distYds = (d) => { if (d == null || d === "") return null; const t = String(d).toLowerCase(); if (/ft|feet|'/.test(t)) return null;
  const n = (t.match(/\d+(\.\d+)?/g) || []).map(Number); if (!n.length) return null;
  if (/<|under|inside|less/.test(t)) return n[0] * 0.7; if (/>|over|\+|plus/.test(t)) return n[0] + 15; return n.length > 1 ? (n[0] + n[1]) / 2 : n[0]; };
/** (update 1578) a make the data lumps together with slashes ("Callaway/Titleist" "Apex MB 26/Vokey SM11"): each brand and model
    ([{ brand, model }]: Callaway Apex MB 26, Titleist Vokey SM11); one make: just it */
export function splitMake(brand, model) {
  const bs = String(brand || "").split("/").map((x) => x.trim()).filter(Boolean), ms = String(model || "").split("/").map((x) => x.trim()).filter(Boolean);
  if (ms.length < 2 && bs.length < 2) return [{ brand: String(brand || "").trim(), model: String(model || "").trim() }];
  if (ms.length >= bs.length) return ms.map((m, i) => ({ brand: bs[i] ?? bs.at(-1) ?? "", model: m }));
  return bs.map((b, i) => ({ brand: b, model: ms[i] ?? ms.at(-1) ?? "" }));
}
const nrmMk = (x) => String(x || "").toLowerCase().replace(/\s+/g, " ").trim();
/* the shot's club: { type, gear } (gear: the bag club's make, for a make the data lumps with slashes; else the data's own) */
export function shotClubEstimator(bag) {
  const yd = (c) => Number(c?.yards) || 0;
  const pool = { Iron: (bag || []).filter((c) => c.cat === "Iron" && c.type && c.type !== "Iron" && yd(c) > 0), Wedge: (bag || []).filter((c) => c.cat === "Wedge" && c.type && c.type !== "Wedge" && yd(c) > 0) };
  if (!pool.Iron.length && !pool.Wedge.length) return () => null;
  const memo = new WeakMap(), mkOf = (c) => nrmMk(`${c.brand || ""} ${c.model || ""}`);
  return (s) => { if (!s || !s.club) return null; if (memo.has(s)) return memo.get(s);
    const kind = s.gear ? String(s.gear).split("|")[0] : null, w = witbClub(s.club, kind);
    let list = w && w.type === w.cat ? pool[w.cat] : null, gear = null;
    /* (update 1578) "Callaway/Titleist Apex MB 26/Vokey SM11": only the bag's clubs of those makes, and the shot takes that club's make */
    const gi = s.gear ? gearInfo(s.gear) : null, parts = gi ? splitMake(gi.brand, gi.model) : [];
    /* (update 1579) the bag's clubs of the shot's own make when it has any (a T100 shot isn't the bag's U505 2i); none: any of the
       bag's (the data's newer clubs); a make lumped with slashes: only those makes */
    if (list?.length && parts.length) { const ks = new Set(parts.map((x) => nrmMk(`${x.brand} ${x.model}`))), same = list.filter((c) => ks.has(mkOf(c)));
      const waiting = (bag || []).some((c) => c.cat === w.cat && c.type === c.cat && ks.has(mkOf(c))); /* (its numbers not picked yet: no guess) */
      list = waiting ? [] : same.length || parts.length > 1 ? same : list; }
    const d = list?.length ? distYds(s.dist) : null;
    const c = d ? list.reduce((a, b) => (Math.abs(yd(b) - d) < Math.abs(yd(a) - d) ? b : a)) : null;
    if (c && parts.length > 1) gear = `${kind || c.cat}|${`${c.brand || ""} ${c.model || ""}`.trim()}`;
    const out = c ? { type: c.type, gear } : null; memo.set(s, out); return out; };
}
/** (update 1573) bag: the player's bag clubs ({ cat, type, yards }): the data's plain "Iron" and "Wedge" shots get a club by yardage (shotClubEstimator) */
/* (update 1631) the admin's picked numbers (lofts) for the data's plain Iron (Wedge) of a make: each a club, its stock yardage spread
   evenly from the long end of those shots' distances (the 90th percentile) to the short end (the 10th), longest club first */
const IRON_ORDER = ["1i", "2i", "3i", "4i", "5i", "6i", "7i", "8i", "9i", "PW", "AW"], loftOf = (t) => parseFloat(String(t)) || 0;
function setBag(rounds, sets) {
  const out = [];
  for (const [gear, types0] of Object.entries(sets || {})) { if (!types0?.length) continue; const cat = String(gear).split("|")[0]; if (cat !== "Iron" && cat !== "Wedge") continue;
    const types = [...types0].sort((a, b) => (cat === "Iron" ? IRON_ORDER.indexOf(a) - IRON_ORDER.indexOf(b) : loftOf(a) - loftOf(b)));
    const ds = []; for (const r of rounds) for (const s of r.shots || []) { if (s.gear !== gear || s.cat !== "APP" || !s.club) continue; const w = witbClub(s.club, cat); if (!w || w.type !== w.cat) continue; const d = distYds(s.dist); if (d) ds.push(d); }
    ds.sort((a, b) => a - b); const q = (p) => ds[Math.min(ds.length - 1, Math.max(0, Math.round(p * (ds.length - 1))))];
    const hi = ds.length ? q(0.9) : null, lo = ds.length ? q(0.1) : null, gi = gearInfo(gear);
    types.forEach((t, i) => out.push({ cat, type: t, brand: gi.brand || "", model: gi.model || "", yards: hi == null ? 0 : Math.round(types.length > 1 ? hi - (i * (hi - lo)) / (types.length - 1) : (hi + lo) / 2), set: true })); }
  return out;
}
export async function tourBag(key, name, have = null, bag = null, sets = null) { // (update 1631) sets: the admin's numbers / lofts for the data's plain Iron / Wedge (a player with no bag of their own) // (update 1439) have: the player's rounds already loaded (no second copy of them)
  if (!key) return null;
  const rounds = have ? have.filter((r) => r.shots?.length) : await PI.loadShots(key, name).catch(() => []); if (!rounds.length) return null;
  const setClubs = !bag && sets ? setBag(rounds, sets) : []; if (setClubs.length) bag = setClubs;
  const est = shotClubEstimator(bag), cl = (s) => est(s)?.type || s.club || null, isEst = (s) => !!est(s), gOf = (s) => est(s)?.gear || s.gear || null;
  const tour = [...new Set(rounds.map((r) => r.tour).filter(Boolean))].sort((a, b) => rounds.filter((r) => r.tour === b).length - rounds.filter((r) => r.tour === a).length)[0] || null;
  const mine = rounds.filter((r) => !tour || r.tour === tour), year = [...new Set(mine.map(PI.yrOf))].sort().at(-1), rs = mine.filter((r) => PI.yrOf(r) === year);
  // the clubs hit at the last 5 events (a club that comes out now and then, a 3-wood or a 60°, still shows); each club's
  // model: the one hit most with it at the latest of those events it was used at
  const evs = PI.eventsOf(rs), recent = evs.slice(-5), recentRs = recent.flatMap((e) => e.rs);
  const by = new Map(); // club label → the latest event's { gear → shots }
  for (const e of recent) for (const r of e.rs) for (const s of r.shots || []) { const lbl = cl(s); if (!lbl) continue;
    let o = by.get(lbl); if (!o || o.ev !== e) { if (!o || evs.indexOf(e) >= evs.indexOf(o.ev)) { o = { ev: e, m: o?.ev === e ? o.m : new Map() }; by.set(lbl, o); } else continue; }
    const g = gOf(s) || ""; o.m.set(g, (o.m.get(g) || 0) + (s.w || 1)); }
  const clubs = [];
  for (const [lbl, { m }] of by) { const g = [...m].sort((a, b) => b[1] - a[1])[0][0], gi = g ? gearInfo(g) : {}, kind = g ? String(g).split("|")[0] : null, w = witbClub(lbl, kind);
    const used = rs.filter((r) => (r.shots || []).some((s) => cl(s) === lbl)), sg = used.reduce((t, r) => t + (r.shots || []).reduce((u, s) => u + (cl(s) === lbl ? s.sg || 0 : 0), 0), 0);
    clubs.push({ label: lbl, cat: w?.cat || null, type: w?.type || null, brand: gi.brand || "", model: gi.model || "", rounds: used.length, sg: used.length ? sg / used.length : null }); }
  clubs.sort((a, b) => clubRank(a.type && a.cat ? (a.cat === "Driver" ? `Driver ${a.type}` : a.cat === "Wedge" ? `${a.type} wedge` : a.type) : a.label) - clubRank(b.type && b.cat ? (b.cat === "Driver" ? `Driver ${b.type}` : b.cat === "Wedge" ? `${b.type} wedge` : b.type) : b.label));
  const bm = new Map(); for (const r of recentRs) for (const s of r.shots || []) if (s.ball) bm.set(s.ball, (bm.get(s.ball) || 0) + 1);
  const ball = [...bm].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  // (update 830) the whole career: every club and model they've hit, on every tour and season on record, each with its
  // seasons, rounds and strokes gained per round; the ones in the bag now (above) marked, and every ball
  const nowKey = new Set(clubs.map((c) => `${c.label}|${c.brand} ${c.model}`.trim()));
  const car = new Map();
  for (const r of rounds) { const seen = new Map(), shotsN = new Map(); for (const s of r.shots || []) { const lbl = cl(s); if (!lbl) continue; const gi = gOf(s) ? gearInfo(gOf(s)) : {}, kind0 = gOf(s) ? String(gOf(s)).split("|")[0] : null,
        wd = woodOf(lbl, kind0, gi.model), kind = wd ? wd.cat : kind0 === "Non-Driver" ? null : kind0, // (update 1284)
        k = wd ? `wood|${wd.cat}|${wd.type}|${`${gi.brand || ""} ${gi.model || ""}`.trim()}` : `${lbl}|${`${gi.brand || ""} ${gi.model || ""}`.trim()}`;
      if (!car.has(k)) { const gen = /non\W*driver/i.test(String(lbl)), w = wd || witbClub(gen ? gi.model : lbl, kind); car.set(k, { label: wd ? wd.type : gen && w?.type ? w.type : lbl, noSg: !!wd, wk: wd ? k : null, est: isEst(s) /* (update 1573: its club worked out by yardage) */, cat: w?.cat || null, type: w?.type || null, kind: kind || null, gear: gOf(s) || null, brand: gi.brand || "", model: gi.model || "", rounds: 0, sg: 0, yrs: new Set(), evs: new Map() }); } // (update 842: gear, the data's own value, for spelling fixes) // (update 831: kind: the data's own kind, e.g. Non-Driver)
      seen.set(k, (seen.get(k) || 0) + (s.sg || 0)); shotsN.set(k, (shotsN.get(k) || 0) + (s.w || 1));
      if (s.cat === "APP") { const d = distYds(s.dist); if (d) { const o = car.get(k); o.dS = (o.dS || 0) + d * (s.w || 1); o.dW = (o.dW || 0) + (s.w || 1); } } } /* (update 1631) its approaches' distances, for a stock yardage */ // (update 1279: a row of the data can stand for several shots)
    for (const [k, v] of seen) { const o = car.get(k); o.rounds++; o.sg += v; o.shots = (o.shots || 0) + (shotsN.get(k) || 0); o.yrs.add(PI.yrOf(r));
      /* (update 1100) each tournament it was used at, for the club's pop-up */ const ek = `${PI.yrOf(r)}|${r.event || ""}`, e = o.evs.get(ek) || o.evs.set(ek, { event: PI.evName(r.event || ""), year: PI.yrOf(r), date: String(r.date || ""), rounds: 0, sg: 0, shots: 0 }).get(ek);
      e.rounds++; e.sg += v; e.shots += shotsN.get(k) || 0; if (String(r.date || "") > e.date) e.date = String(r.date || ""); } }
  // (update 1284) the woods and hybrids in the bag now: the ones hit at the last 5 events
  const woodNow = new Set(); for (const r of recentRs) for (const s of r.shots || []) { if (!s.club) continue; const gi = gOf(s) ? gearInfo(gOf(s)) : {}, wd = woodOf(s.club, gOf(s) ? String(gOf(s)).split("|")[0] : null, gi.model); if (wd) woodNow.add(`wood|${wd.cat}|${wd.type}|${`${gi.brand || ""} ${gi.model || ""}`.trim()}`); }
  /* (update 1631) the stock yardage: off the tee, its Driving Distance; else how far its approaches had to go (the middle of each one's
     distance range, on average); a putter none; a club of the admin's set: its share of the set's distances */
  const drv = new Map(); for (const r of rounds) for (const o of r.obs || []) if (o.k === "drive" && o.gear && Number.isFinite(o.v) && o.v > 100) { const e = drv.get(o.gear) || drv.set(o.gear, { s: 0, w: 0 }).get(o.gear); e.s += o.v * (o.w || 1); e.w += o.w || 1; }
  const setY = new Map(setClubs.map((c) => [`${c.type}|${`${c.brand} ${c.model}`.trim()}`, c.yards]));
  const yardsOf = (o) => { if (o.cat === "Putter" || o.kind === "Putter") return null; const sy = setY.get(`${o.label}|${`${o.brand} ${o.model}`.trim()}`); if (sy) return sy;
    const tee = ["Driver", "Fairway Wood", "Hybrid", "Non-Driver"].includes(o.cat) || o.kind === "Non-Driver" || o.kind === "Driver", dv = tee && o.gear ? drv.get(o.gear) : null;
    if (dv?.w) return Math.round(dv.s / dv.w); return o.dW ? Math.round(o.dS / o.dW) : null; };
  /* (update 1631) every club of the admin's set in the bag, one no shot was matched to too (the data's distance ranges are wide) */
  for (const c of setClubs) { const k = `${c.type}|${`${c.brand} ${c.model}`.trim()}`; if (car.has(k)) { car.get(k).forceBag = true; continue; }
    car.set(k, { label: c.type, noSg: false, wk: null, est: true, cat: c.cat, type: c.type, kind: c.cat, gear: `${c.cat}|${`${c.brand} ${c.model}`.trim()}`, brand: c.brand, model: c.model, rounds: 0, sg: 0, shots: 0, yrs: new Set(), evs: new Map(), forceBag: true }); }
  for (const o of car.values()) o.yards = yardsOf(o);
  const career = [...car.values()].map((o) => { const y = [...o.yrs].sort(); if (o.noSg) { o.shots = 0; o.evs = new Map([...o.evs].map(([k0, e]) => [k0, { ...e, sg: null, shots: 0 }])); }
    return { ...o, sg: o.rounds && !o.noSg ? o.sg / o.rounds : null, seasons: y.length > 1 ? `${y[0]}-${String(y.at(-1)).slice(2)}` : y[0] || "", last: y.at(-1) || "", inBag: o.forceBag ? true : o.wk ? woodNow.has(o.wk) : nowKey.has(`${o.label}|${`${o.brand} ${o.model}`.trim()}`) }; });
  const lblOf = (c) => (c.type && c.cat ? (c.cat === "Driver" ? (c.type === "Driver" ? "Driver" : `Driver ${c.type}`) : c.cat === "Wedge" ? (c.type === "Wedge" ? "Wedge" : `${c.type} wedge`) : c.type) : c.label);
  career.sort((a, b) => clubRank(lblOf(a)) - clubRank(lblOf(b)) || (b.inBag - a.inBag) || String(b.last).localeCompare(String(a.last)) || b.rounds - a.rounds);
  const balls = new Map(); for (const r of rounds) { const s0 = new Set(); for (const s of r.shots || []) if (s.ball) s0.add(s.ball); for (const b of s0) { const o = balls.get(b) || balls.set(b, { model: b, rounds: 0, yrs: new Set(), evs: new Map() }).get(b); o.rounds++; o.yrs.add(PI.yrOf(r)); const ek = `${PI.yrOf(r)}|${r.event || ""}`, e = o.evs.get(ek) || o.evs.set(ek, { event: PI.evName(r.event || ""), year: PI.yrOf(r), date: String(r.date || ""), rounds: 0, sg: null, shots: 0 }).get(ek); e.rounds++; if (String(r.date || "") > e.date) e.date = String(r.date || ""); } }
  const ballList = [...balls.values()].map((o) => { const y = [...o.yrs].sort(); return { model: o.model, gear: `Ball|${o.model}`, evs: o.evs, rounds: o.rounds, seasons: y.length > 1 ? `${y[0]}-${String(y.at(-1)).slice(2)}` : y[0] || "", inBag: o.model === ball }; }).sort((a, b) => b.inBag - a.inBag || b.rounds - a.rounds);
  /* (update 1100) the admin's own call on what's in the bag (What's in the Bag › a club › Put in Bag / Remove from Bag), slot by
     slot (the data's club name, "Ball" for the ball): that model in, every other of that slot out; "" none in */
  const ov = await import("./productEdits.js").then((m) => m.bagOf(key)).catch(() => ({})), mk = (c) => `${c.brand} ${c.model}`.trim();
  for (const c of career) { c.dataInBag = c.inBag; if (Object.prototype.hasOwnProperty.call(ov, c.label)) c.inBag = !!ov[c.label] && ov[c.label] === mk(c); }
  for (const b of ballList) { b.dataInBag = b.inBag; if (Object.prototype.hasOwnProperty.call(ov, "Ball")) b.inBag = !!ov.Ball && ov.Ball === b.model; }
  /* (update 1577) the data's latest round (its date and how many rounds): when it changes, a new round is in, and the bag follows the Active clubs */
  const stamp = `${rounds.reduce((m, r) => (String(r.date || "") > m ? String(r.date || "") : m), "")}|${rounds.length}`;
  return { stamp, year, tour, events: recent.map((e) => `${PI.evName(e.event)} ${e.year}`), clubs, ball, career, balls: ballList, sets: sets || {} };
}
