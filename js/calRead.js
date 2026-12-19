// (update 589) Cal's Read (AI Caddy): the strategy insights worked out at Rebuild maps (strategy.js), shown as Cal's card on
// Strategy Maps, Course Insights and in Cal's chat. In the chat Cal answers "give me the hole strategy on hole 2 at Torrey
// Pines South into a back left pin": the course (by name, else the last one asked about), the hole and the pin (by its
// name: Front / Back with Left / Center / Right, or a name the admin gave it), and links to that hole and pin on the map.
import { el, icon } from "./ui.js";

export const BRAND = "Cal’s Way", TAG = "AI CADDIE"; // (update 741: was "Cal’s Strategy"; 602: was "Cal's Read")
export const KIND = { tee: "Off the tee", miss: "Approach", surprise: "Approach", layup: "Second shot" };
// (update 595) each tip's header: its part of the hole and what it is ("Off the tee \u2022 Aim"); a course built before 595
// has no h on its tips: worked out from the words
const hOf = (it) => it.h || (it.k === "tee" ? (/^(Aim for|Off the tee, )/.test(it.t) ? "Aim" : /^Stay out/.test(it.t) ? "Avoid" : "") : it.k === "surprise" ? "Surprise" : it.k === "layup" ? (/^Laying up, leave/.test(it.t) ? "Lay-up distance" : "Go or lay up") : "");
const kindOf = (it) => (it.k === "surprise" && /^Surprise: drives/.test(it.t) ? KIND.tee : KIND[it.k] || "");
export const headOf = (it) => [kindOf(it), hOf(it)].filter(Boolean).join(" \u2022 ");
// (update 591) the counts are samples (past shots from there), not rounds; a course built before 591 says "rounds": said here as samples
export const samples = (t) => String(t).replace(/\b(\d+\+?) rounds?\b/g, (_, n) => `${n} sample${n === "1" ? "" : "s"}`)
  .replace(/\b(long|short|Long|Short) (left|right)\b/g, "$1-$2"); // (update 604) a course built before 604: "short left" said "short-left"
// (update 597) a course built before 597 says more than the tip needs: trimmed to the value and the count, "(3.78, only 9
// samples)" (the list of every other place, "the best of the 6 places...", "Hitting the green: ..." dropped)
const tidy = (t) => samples(t)
  .replace(/, against .*?\.(?=\s|$)/, ".")
  .replace(/, the best of the \d+ places a miss finished \([^)]*\)/, "").replace(/, the best of the misses/, "").replace(/, the worst place drives finished/, "")
  .replace(/ Hitting the green: [\d.]+ \([^)]*\)\./, "")
  .replace(/(\d+) samples?, a small sample/g, "only $1 samples")
  .replace(/^(Aim for|Stay out of|Drives finishing in)(.*?): ([\d.]+) \(([^)]*)\)/, "$1$2 ($3, $4)");
const plain = (t) => tidy(String(t).replace(/^(Approach|Surprise): (.)/, (_, k, c) => c.toUpperCase()));
const nOnly = (n) => `${n < 15 ? "only " : ""}${n} samples`;

/** The read for a pin: its own (a combined pin: its member with the most rounds), else every pin on the hole together. */
// (update 615) a read built before 615 with a best and a 2nd best miss but no worst: the 2nd best is the worst (red)
const twoSpots = (r) => {
  if (!r?.items) return r;
  const has = (h) => r.items.some((it) => it.k === "miss" && it.h === h);
  if (!has("2nd best miss") || has("Worst miss")) return r;
  return { ...r, items: r.items.map((it) => (it.k === "miss" && it.h === "2nd best miss" ? { ...it, h: "Worst miss", t: String(it.t).replace(/^Second best:/, "Worst:"), at: (it.at || []).map((a) => { const b = [...a]; b[3] = "bad"; return b; }) } : it)) };
};
/* (update 1498) off the tee a red circle is never the fairway (an Avoid in the fairway is left out); (update 1499) around the
   green a worst miss can be the fairway or fringe, just never on the green itself (a map built before this had them) */
const onFw = (z) => /^the (?:(?:left|right) side of the |middle of the )?fairway$/.test(String(z || "").trim()) || /^the fairway$/.test(String(z || "").trim());
const notRed = (it) => {
  const h = hOf(it), t = String(it.t || "");
  if (it.k === "tee" && h === "Avoid") { const m = /^Stay out of (.+?) around /.exec(t); return !(m && onFw(m[1])); }
  if (it.k === "miss" && /^Worst/.test(h)) return !/^Worst(?: so far)?: (?:[a-z-]+ )?on the green\b/i.test(t);
  return true;
};
const noRed = (r) => (r?.items ? { ...r, items: r.items.filter(notRed) } : r);
export const redOk = notRed;
/** (update 1512) what readFor does to a stored read first (the rebuild does it once, before making it final) */
export const prepRead = (r) => noRed(twoSpots(r));
export function readFor(S0, ids) {
  const S = Object.fromEntries(Object.entries(S0 || {}).map(([k, r]) => [k, r?.fin ? r : prepRead(r)])); // (update 1512: a read made final at the rebuild is used as it is)
  const r = (ids || []).map((id) => S[id]).filter(Boolean).sort((a, b) => b.n - a.n)[0];
  // (update 592) a pin too thin for its own tee read: the tee shot from every pin on the hole (it hardly depends on the pin)
  if (r) {
    const fromAll = r.items.some((it) => it.k === "tee") ? [] : (S["*"]?.items || []).filter((it) => it.k === "tee" || /^Surprise: drives/.test(it.t)).map((it) => ({ ...it, allPins: true }));
    return { r: fromAll.length ? { ...r, items: [...fromAll, ...r.items] } : r, all: false };
  }
  // (update 590) every pin together keeps only what doesn't depend on the pin: the tee shot and laying up
  const a = S["*"], items = (a?.items || []).filter((it) => it.k === "tee" || it.k === "layup" || /^Surprise: drives/.test(it.t));
  return items.length ? { r: { ...a, items }, all: true } : null;
}

/** Cal's card: { r: { base, n, items }, all }. (update 594) the title names the pin where it's needed ("Cal's Read · Back
 *  Right pin"); the line under it is just the samples; collapsible: a tap on the header folds it (remembered). */
// (update 595) collapsible starts folded when asked (folded: true), and onFold(folded) is told each tap
// (update 600) under the title "AI Caddie" (not the samples); reads: { on, onToggle, can } puts a Strategy switch where the tag
// was (Cal's circles on the map, on or off; it works while the card is folded)
export function readCard(read, where = "", { compact = false, foot = null, collapsible = false, folded = false, onFold = null, reads = null } = {}) {
  const { r } = read;
  let sw = null;
  if (reads) {
    sw = el("button", { type: "button", class: `cal-read-sw${reads.on ? " on" : ""}`, "aria-pressed": String(!!reads.on), disabled: reads.can === false ? "" : null, title: reads.can === false ? "Nothing to circle for this shot" : "Show Cal\u2019s circles on the map" }, [el("i", { "aria-hidden": "true" }), "Targets"]);
    sw.addEventListener("click", (e) => { e.stopPropagation(); const on = !sw.classList.contains("on"); sw.classList.toggle("on", on); sw.setAttribute("aria-pressed", String(on)); reads.onToggle?.(on); });
    sw.addEventListener("keydown", (e) => e.stopPropagation());
  }
  const head = el("div", { class: "cal-read-h" }, [el("span", { class: "cal-read-ava", "aria-hidden": "true" }, icon("calface")) /* (update 659: Cal's head) */,
    el("div", { class: "cal-read-t" }, [el("strong", {}, where ? `${BRAND} \u00b7 ${where}` : BRAND), el("span", {}, "AI Caddie")]),
    sw, collapsible ? el("span", { class: "cal-read-chev", "aria-hidden": "true" }, "\u25BE") : null]);
  const body = el("div", { class: "cal-read-b" }, [
    el("ul", {}, r.items.map((it) => el("li", { class: `cal-read-${it.k}${hOf(it) === "Surprise" ? " cal-read-sur" : ""}` }, [el("span", { class: "cal-read-k" }, [headOf(it), it.allPins ? el("small", {}, "every pin") : it.mine ? el("small", {}, `for ${read.who}`) : null]),
      // (update 595) a ring in the colour of each circle it has on the map
      el("span", {}, [plain(it.t), ...(it.at || []).map((a) => el("i", { class: `cal-read-circ t-${a[3] || "ok"}`, title: "Circled on the map", "aria-label": "circled on the map" }))])]))),
    foot]);
  const card = el("div", { class: `cal-read${compact ? " compact" : ""}${collapsible ? " fold" : ""}` }, [head, body]);
  if (collapsible) {
    const set = (f) => { card.classList.toggle("folded", f); head.setAttribute("aria-expanded", String(!f)); };
    head.setAttribute("role", "button"); head.tabIndex = 0; set(!!folded);
    const flip = () => { const f = !card.classList.contains("folded"); set(f); onFold?.(f); };
    head.addEventListener("click", flip);
    head.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); } });
  }
  return card;
}

/* ---------------------------------------------------------------- (update 594) a player's own aim */
// From their stats (the last 12 months): how far they drive (typical, and the most they can count on: their longer drives),
// and the approach distance they gain the most from. Their aim off the tee: the best fairway spot within their reach,
// leaving their best approach distance when one does; on a par 5, the lay-up distance in that range.
const yRange = (b) => { const t = String(b || "").toLowerCase(), ns = (t.match(/\d+(\.\d+)?/g) || []).map(Number); if (/ft|feet/.test(t) || !ns.length) return null;
  if (/^\s*[<]|under|inside|less/.test(t)) return { lo: 0, hi: ns[0] }; if (/^\s*[>]|over|\+/.test(t)) return { lo: ns[0], hi: ns[0] + 50 }; return { lo: ns[0], hi: ns[1] ?? ns[0] }; };
export async function playerProfile(rounds, ix, label) {
  if (!rounds?.length) return null;
  const { statRounds } = await import("./sg.js");
  const vals = statRounds(rounds, "drive").flatMap((rd) => rd.shots.map((o) => o.v)).filter((v) => v >= 150 && v <= 420).sort((a, b) => a - b);
  const pct = (f) => vals[Math.min(vals.length - 1, Math.floor(f * vals.length))];
  // (update 715) and the 10th to 90th percentile: the range their aim and avoid off the tee are picked in
  const drive = vals.length >= 10 ? { typical: Math.round(pct(0.5)), reach: Math.round(pct(0.85)), p10: Math.round(pct(0.1)), p90: Math.round(pct(0.9)), p95: Math.round(pct(0.95)), p98: Math.round(pct(0.98)), n: vals.length }
    : vals.length ? (() => { const a = vals.reduce((t, v) => t + v, 0) / vals.length; return { typical: Math.round(a), reach: Math.round(a + 12), p10: Math.round(a - 15), p90: Math.round(a + 12), p95: Math.round(a + 18), p98: Math.round(a + 24), n: vals.length }; })() : null;
  let best = null; const app = [];
  for (const b of ix?.bands?.get("APP") || []) {
    const a = ix.m.get(`APP|${b}|*`), rg = yRange(b); if (!a || a.w < 15 || !rg || rg.lo < 50 || rg.hi > 300) continue;
    const sg = a.sg / a.w, o = { ...rg, band: b, sg, n: Math.round(a.w) }; app.push(o); if (!best || sg > best.sg) best = o;
  }
  return drive || best ? { label, first: String(label || "").split(" ").filter((w) => w && !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w)).at(-1) || label, drive, best, app } : null;
}
/** The same from a player's whole stats file: their last 12 months (none: their latest 12 months), as Strategy Maps does. */
export async function playerProfileFrom(rounds, label) {
  if (!rounds?.length) return null;
  const { skillIndex } = await import("./courseHeat.js");
  const dayMs = (rd) => Date.parse(String(rd.date || "").slice(0, 10)) || 0, YEAR = 365.25 * 864e5;
  const latest = Math.max(0, ...rounds.map(dayMs)), from = Date.now() - YEAR;
  const lvl = rounds.filter((rd) => dayMs(rd) >= (latest >= from ? from : latest - YEAR));
  return lvl.length ? playerProfile(lvl, skillIndex(lvl), label) : null;
}
// (update 628) how they play from the distance a spot leaves (their own approach band).
// (update 629) the aim is the spot with the lowest scoring average in their reach; their approach play there is only a
// highlight when it's good, never what picks the spot.
const appAt = (yds, P) => yds == null ? null : (P.app || []).find((b) => yds >= b.lo && yds < b.hi + (b.hi === b.lo ? 1 : 0)) || null;
const goodAt = (yds, P) => { const b = appAt(yds, P); return b && b.sg > 0 ? b : null; };
/* (update 1333) the stock club nearest a leave distance (within 12 yds), from What's in the Bag */
const clubAt = (yds, P) => { if (yds == null || !P?.clubs?.length) return null; const c = [...P.clubs].sort((a, b) => Math.abs(a.yards - yds) - Math.abs(b.yards - yds))[0]; return Math.abs(c.yards - yds) <= 12 ? c : null; };
const leaveTxt = (yds, P) => { const b = goodAt(yds, P), c = clubAt(yds, P); return `; leaves about ${Math.round(yds)} yds${c ? ` (your ${c.name}, stock ${c.yards})` : ""}${b ? `, ${gainTxt(b, P)}` : ""}.`; };
const gainTxt = (b, P) => `${b === P.best ? "your best approach range: " : "a good distance for you: "}you gain ${b.sg.toFixed(2)} a shot from ${b.lo}-${b.hi} yds (${b.n} shots)`;
/* (update 1276) driving distance where they play it: the field's tee shots on a hole against how far that field normally drives
   (a downhill hole where everyone goes 50 yds past their usual: their range moves 50 yds on too) */
export const TOUR_DRIVE = 299; /* (the tour's usual driving distance, when the stats file has none) */
export function fieldDriveNorm(field) {
  let t = 0, w = 0; for (const p of field || []) for (const rd of p.rounds || []) for (const o of rd.obs || []) if (o.k === "drive" && Number.isFinite(o.v) && o.v >= 200 && o.v <= 380) { t += o.v * (o.w || 1); w += o.w || 1; }
  return w >= 50 ? Math.round(t / w) : null;
}
/** the field's typical tee shot here: the hole's own figure (courses read since update 1276), else from its tee spots */
export function fieldDriveHere(r) {
  if (r?.teeLen?.p50) return r.teeLen.p50;
  const os = (r?.teeOpts || []).filter((o) => o.len && o.n); if (os.reduce((t, o) => t + o.n, 0) < 10) return null;
  const xs = os.flatMap((o) => Array(Math.min(o.n, 200)).fill(o.len)).sort((a, b) => a - b); return xs[Math.floor(xs.length / 2)];
}
/** "Me": the stock Driver yardage (What's in the Bag) blended with any drives in their rounds, as a rough range */
export function withStock(P, stock, label) {
  if (!stock) return P;
  const d = P?.drive, n = d?.n || 0, k = 10, typ = Math.round(d ? (stock * k + d.typical * n) / (k + n) : stock);
  const lo = d && n >= 10 ? typ - (d.typical - d.p10) : typ - 18, hi = d && n >= 10 ? typ + ((d.p98 ?? d.p95 ?? d.p90) - d.typical) : typ + 24; // (update 1532: to the 95th percentile; 1534: the 98th)
  const drive = { typical: typ, reach: Math.round(Math.max(typ + 10, d && n >= 10 ? typ + (d.reach - d.typical) : typ + 10)), p10: Math.round(lo), p90: Math.round(hi), p95: Math.round(hi), p98: Math.round(hi), n, stock };
  const first = P?.first || String(label || "You").split(" ").at(-1);
  return { ...(P || { label, first, best: null, app: [] }), drive };
}
/** (update 1276) a picked player's profile with the field's usual drive (from their stats file's field) and, when it's you,
 *  your stock Driver yardage from What's in the Bag blended in */
export async function driveFor(P, who, d) {
  const st = (typeof window !== "undefined" && window.__authState) || {}, uid = st.user?.uid, own = st.profile?.clientKey, mine = !!who && (who.key === own || who.key === `a_${uid}`);
  let out = P;
  if (mine && uid) { try { const { getBag, clubLabel } = await import("./bag.js"), bag = await getBag(uid); const drv = bag.find((c) => c.cat === "Driver" && (c.type === "Driver" || !c.type) && Number(c.yards) > 0) || bag.find((c) => c.cat === "Driver" && Number(c.yards) > 0);
    if (drv) out = withStock(P, Number(drv.yards), who.label);
    /* (update 1333) every stock yardage in the bag: the club a spot leaves you, with no rounds needed */
    const clubs = bag.filter((c) => c.cat !== "Driver" && c.cat !== "Putter" && Number(c.yards) > 0).map((c) => ({ name: clubLabel(c), yards: Number(c.yards) })).sort((a, b) => b.yards - a.yards);
    if (clubs.length) out = { ...(out || { label: who.label, first: String(who.label || "You").split(" ").at(-1), best: null, app: [] }), clubs };
  } catch { /* no bag */ } }
  if (out) out = { ...out, fieldDrive: fieldDriveNorm(d?.field) || null };
  return out;
}
/** (update 1276) their driving range on this hole: their 10th to 90th percentile, moved by the hole's shift */
export function driveHere(r, P) {
  if (!P?.drive) return { lo: 0, hi: 0, shift: 0, typical: null };
  const here = fieldDriveHere(r), norm = P.fieldDrive || TOUR_DRIVE, hole = here ? here - norm : 0;
  /* (update 1550) their own drives on this course: how much farther (or shorter) than their usual they've hit it here, against
     how much the field gains here on average, weighted by how many drives here (10 drives here: half way to their own) */
  const C = P.course, cw = C?.n ? C.n / (C.n + 10) : 0, shift = Math.max(-80, Math.min(80, Math.round(hole + (cw ? cw * (C.delta - (C.field ?? hole)) : 0))));
  return { course: cw ? C : null, lo: (P.drive.p10 ?? 0) + shift, hi: (P.drive.p98 ?? P.drive.p95 ?? P.drive.p90 ?? P.drive.reach + 10) + shift, /* (update 1532: their 95th percentile; 1534: their 98th) */ shift, typical: P.drive.typical + shift, here, norm };
}
export function playerAim(read, P) {
  if (!read?.r || !P) return read;
  const r = read.r, items = [...r.items], f2 = (v) => v.toFixed(2);
  let changed = false;
  // off the tee: the field's aim, swapped for the lowest-scoring spot within their reach
  // (update 715) maps built since 715: circles (aim and avoid) picked within their 10th to 90th percentile driving distance
  /* (update 1276) their range moved by how much farther (or shorter) than usual the field drives it on this hole */
  const { lo, hi, shift, course } = driveHere(r, P), circ = r.teeOpts?.some((o) => o.kind);
  const shiftTxt = Math.abs(shift) >= 5 ? ` (${shift > 0 ? "+" : "\u2212"}${Math.abs(shift)} yds: the field drives it ${shift > 0 ? "farther" : "shorter"} here than usual)` : "";
  if (circ && P.drive) {
    const inR = (o) => o.len <= hi /* (update 1534: no lower limit: they can always hit it shorter) */, by = (o) => o.adj ?? o.avg;
    const aim = r.teeOpts.filter((o) => o.kind === "aim" && inR(o)).sort((a, b) => by(a) - by(b) || b.n - a.n)[0];
    const bad = aim ? r.teeOpts.filter((o) => o.kind === "avoid" && !onFw(o.z) && inR(o) && o.avg >= aim.avg + 0.1 && (!o.at || !aim.at || Math.hypot(o.at[0] - aim.at[0], o.at[1] - aim.at[1]) >= o.at[2] + aim.at[2] - 6)) /* (update 1021: a fairway avoid never on top of the aim) */.sort((a, b) => by(b) - by(a) || b.n - a.n)[0] : null;
    const range = `your driving distance here, ${lo}-${hi} yds${shiftTxt}${P.drive.stock ? `, from your stock Driver ${P.drive.stock} yds${P.drive.n ? " and your rounds" : ""}` : ""}${course ? `; weighted by your ${course.n} drive${course.n === 1 ? "" : "s"} on this course (${course.delta >= 0 ? "+" : "\u2212"}${Math.abs(Math.round(course.delta))} yds against your usual)` : ""}`; /* (update 1550) */
    const ai = items.findIndex((it) => it.k === "tee" && (it.h === "Aim" || /^Aim for/.test(it.t)));
    if (aim) { let t = `Aim for ${aim.z} around ${aim.len} yds off the tee (${f2(aim.avg)}, ${nOnly(aim.n)}). Within ${range}`;
      t += aim.left != null ? leaveTxt(aim.left, P) : ".";
      const mine = { k: "tee", h: "Aim", t, at: aim.at ? [aim.at] : [], mine: true }; if (ai >= 0) items[ai] = mine; else items.unshift(mine); }
    else { const mine = { k: "tee", h: "Aim", t: `No fairway spot here with enough samples is within ${range}.`, mine: true }; if (ai >= 0) items[ai] = mine; else items.unshift(mine); }
    const vi = items.findIndex((it) => it.k === "tee" && (it.h === "Avoid" || /^Stay out/.test(it.t)));
    if (bad) { const mine = { k: "tee", h: "Avoid", t: `Stay out of ${bad.z} around ${bad.len} yds off the tee (${f2(bad.avg)}, ${nOnly(bad.n)}).`, at: bad.at ? [bad.at] : [], mine: true }; if (vi >= 0) items[vi] = mine; else items.splice(Math.max(0, ai) + 1, 0, mine); }
    else if (vi >= 0) items.splice(vi, 1);
    changed = true;
  } else if (r.teeOpts?.length && P.drive) {
    const reach = P.drive.reach + 10 + shift, ok = r.teeOpts.filter((o) => o.len <= reach);
    if (ok.length) {
      const pick = [...ok].sort((a, b) => a.avg - b.avg || b.n - a.n)[0];
      let t = `Aim for ${pick.z} around ${pick.len} yds off the tee (${f2(pick.avg)}, ${nOnly(pick.n)}). Within your reach here (about ${P.drive.typical + shift}, up to ${P.drive.reach + shift}${shiftTxt})`;
      t += pick.left != null ? leaveTxt(pick.left, P) : ".";
      const i = items.findIndex((it) => it.k === "tee" && (it.h === "Aim" || /^Aim for/.test(it.t)));
      const mine = { k: "tee", h: "Aim", t, at: pick.at ? [pick.at] : [], mine: true };
      if (i >= 0) items[i] = mine; else items.unshift(mine);
      changed = true;
    } else {
      items.unshift({ k: "tee", h: "Aim", t: `Every fairway spot here with enough samples is beyond your reach (here you'd drive it about ${P.drive.typical + shift}, up to about ${P.drive.reach + shift}${shiftTxt}): the field's aim doesn't fit your game.`, mine: true });
      changed = true;
    }
  }
  // a par 5's lay-up: the field's (lowest-scoring) lay-up distance stays; a note for them when it's a good distance for them
  const lay = r.layOpts?.length ? [...r.layOpts].sort((a, b) => a.avg - b.avg || b.n - a.n)[0] : null, lb = lay && goodAt(lay.left + 10, P);
  const li = lb ? items.findIndex((it) => it.k === "layup") : -1;
  if (li >= 0) { items[li] = { ...items[li], t: `${items[li].t} For ${P.first}, ${gainTxt(lb, P)}.` }; changed = true; }
  return changed ? { ...read, r: { ...r, items }, who: P.first } : read;
}

/* ---------------------------------------------------------------- in Cal's chat */
export const STRAT_Q = /\b(strateg\w*|game ?plan|how (do|should|would) (i|you|we|he|she|they) play|how to play|where (do|should) (i|we) aim|cal'?s read|aim(ing)? (on|at|for)|play(ing)? hole)\b/i;
// (update 593) a question asked by voice: "whole two", "hole to", "the second", "number eleven" read as digits
const NUM = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen"];
const ORD = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth", "seventeenth", "eighteenth"];
const SFX = (n) => (n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th");
export function spoken(q) {
  // (update 598) what speech to text hears for "hole" before a number: "hold two", "hall 7", "whole 3", "hole's 4"
  const NW = "(?:\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|to|too|for|fore|won|ate)\\b";
  // (update 630) "oh one" / "hole oh one" (a hole said as 01): "hole 1"
  const DW = "(?:\\d{1,2}|one|two|three|four|five|six|seven|eight|nine)\\b";
  q = String(q).replace(new RegExp(`\\bhole\\s+(?:oh|o|zero)\\s+(?=${DW})`, "gi"), "hole ").replace(new RegExp(`(^|[^\\w'’])(?:oh|o)\\s+(?=${DW})`, "gi"), "$1hole ");
  let t = String(q).replace(new RegExp(`\\b(?:hold|holds|hall|haul|hol|hole's|holes|whole|hoe)\\s+(?=${NW})`, "gi"), "hole ").replace(/\bwhole\b/gi, "hole").replace(/\bhole (to|too)\b/gi, "hole 2").replace(/\bhole (for|fore)\b/gi, "hole 4").replace(/\bhole won\b/gi, "hole 1").replace(/\bhole ate\b/gi, "hole 8");
  t = t.replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen)\b/gi, (w) => String(NUM.indexOf(w.toLowerCase())));
  t = t.replace(/\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth)\b/gi, (w) => { const n = ORD.indexOf(w.toLowerCase()); return `${n}${SFX(n)}`; });
  return t.replace(/\bnumber (\d{1,2})\b/gi, "hole $1");
}
export const isStrategyQ = (q0) => { const q = spoken(q0); return STRAT_Q.test(q) && /\bhole\b|\b\d{1,2}(st|nd|rd|th)\b/i.test(q); };
let lastCourse = null, askedPin = null, askedFor = null; // (update 630) askedFor: { q, kind } when Cal asked which course or hole // (update 590) askedPin: { course, hole } when Cal asked "which pin?"
/** "back left" (or "the back left pin") straight after Cal asked which pin */
export const isPinReply = (q) => !!askedPin && /^\s*(the\s+)?((front|back|middle|center|centre|left|right)[\s,-]*){1,3}(pin)?\s*[.!?]*\s*$/i.test(q);
// (update 630) a short answer to Cal's "which hole?" / "which course?": read together with the question it answers
export function isStratReply(q0) {
  if (!askedFor) return false;
  const q = spoken(q0), words = q.trim().split(/\s+/).length;
  if (askedFor.kind === "hole") return words <= 8 && (/^\s*(it'?s\s+|on\s+|the\s+|for\s+)?(hole\s*)?(number\s*|#)?\d{1,2}(st|nd|rd|th)?(\s+hole)?\b/i.test(q) || !!holeIn(q));
  return words <= 8 && !/\?\s*$/.test(q);
}
export const clearStratAsk = () => { askedFor = null; };
export const resetStrategy = () => { askedFor = null; askedPin = null; lastCourse = null; };
const norm = (s) => String(s || "").toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const STOP = new Set(["golf", "club", "course", "country", "the", "gc", "cc", "links", "resort", "and", "at", "of", "tpc"]);

function courseIn(q, list) {
  const words = new Set(norm(q).split(" "));
  const scored = list.map((c) => {
    const toks = norm(c.name).split(" ").filter((t) => t && !STOP.has(t));
    const hit = toks.filter((t) => words.has(t)).length;
    return { c, hit, all: toks.length && hit === toks.length, frac: toks.length ? hit / toks.length : 0 };
  }).filter((x) => x.hit > 0).sort((a, b) => b.hit - a.hit || b.frac - a.frac);
  if (!scored.length) return { none: true };
  const top = scored.filter((x) => x.hit === scored[0].hit && x.frac === scored[0].frac);
  if (top.length === 1) return { c: top[0].c, same: [top[0].c] };
  // (update 600) two uploads under the very same name (another year, another course number): one course to the question,
  // the biggest and newest first (the rest tried in turn when the first has no read for the hole)
  if (new Set(top.map((x) => norm(x.c.name))).size === 1) {
    const ms = (c) => c.dataAt?.toMillis?.() ?? (Date.parse(c.dataAt) || 0);
    const same = top.map((x) => x.c).sort((a, b) => (b.dataBytes || 0) - (a.dataBytes || 0) || ms(b) - ms(a));
    return { c: same[0], same };
  }
  return { many: top.map((x) => x.c) };
}
const holeIn = (q) => { const m = /\bhole\s*(?:no\.?|number|#)?\s*(\d{1,2})\b/i.exec(q) || /\b(\d{1,2})(?:st|nd|rd|th)\s+hole\b/i.exec(q) || /\bthe\s+(\d{1,2})(?:st|nd|rd|th)\b/i.exec(q); return m ? Number(m[1]) : null; };
function pinIn(q, pins) {
  const t = norm(q).replace(/\bmiddle\b/g, "center").replace(/\bcentre\b/g, "center");
  const want = ["front", "back", "left", "right", "center"].filter((w) => new RegExp(`\\b${w}\\b`).test(t));
  let best = null, bestN = 0;
  for (const p of pins) {
    const lw = norm(p.label).split(" ");
    const n = want.filter((w) => lw.includes(w)).length + lw.filter((w) => w.length > 3 && !["front", "back", "left", "right", "center", "pin"].includes(w) && t.includes(w)).length;
    const miss = want.filter((w) => !lw.includes(w)).length;
    if (n > bestN || (n === bestN && n && miss < (best?.miss ?? 9))) { best = { ...p, miss }; bestN = n; }
  }
  return best && bestN ? best : null;
}

/** Cal's answer: { text, read?, go? } */
export async function answerStrategy(question0) {
  const prev = askedFor && isStratReply(question0) ? askedFor.q : null; askedFor = null;
  const question = spoken(prev ? `${prev}, ${question0}` : question0);
  const { listHeatCourses, heatData, withMerges, pinsOn, pinLabel } = await import("./courseHeat.js");
  const list = (await listHeatCourses()).filter((c) => c.name);
  const found = courseIn(question, list);
  let meta = found.c || null;
  if (!meta && found.many) { askedFor = { q: question, kind: "course" }; return { text: `Which course: **${[...new Set(found.many.map((c) => c.name))].slice(0, 4).join("**, **")}**? Ask again with its name, like \u201cTorrey Pines South\u201d.` }; }
  if (!meta && lastCourse) meta = list.find((c) => c.id === lastCourse) || null;
  if (!meta) { askedFor = { q: question, kind: "course" }; return { cant: true, text: "Which course? Put its name in the question, like “the hole strategy on hole 2 at Torrey Pines South into a back left pin”." }; }
  lastCourse = meta.id;
  const h = holeIn(question) || (askedPin && askedPin.course === meta.id ? askedPin.hole : null);
  askedPin = null;
  if (!h) { askedFor = { q: question, kind: "hole" }; return { text: `Which hole at **${meta.name}**? Ask like “hole 2 at ${meta.name}, back left pin”.` }; }
  // (update 600) same-named uploads: the first with a read for this hole
  let raw = await heatData(meta), data = withMerges(meta, raw), X = data?.insights?.holes?.[h];
  for (const alt of (found.same || []).slice(1)) {
    if (X?.strategy && Object.keys(X.strategy).length) break;
    const r2 = await heatData(alt).catch(() => null), d2 = r2 ? withMerges(alt, r2) : null, X2 = d2?.insights?.holes?.[h];
    if (X2?.strategy && Object.keys(X2.strategy).length) { meta = alt; raw = r2; data = d2; X = X2; lastCourse = alt.id; }
  }
  if (!data?.holes?.[h] && !X) return { cant: true, text: `I don’t have a hole ${h} at **${meta.name}**.` };
  const S = X?.strategy;
  if (!S || !Object.keys(S).length) return { cant: true, text: `My read for **${meta.name}** isn’t worked out yet${X && !X.strategy ? ": the course needs **Rebuild maps** on Upload Data" : `: there aren’t enough samples on hole ${h} yet`}.` };
  const pins = pinsOn(meta, data, h).map((id) => ({ id, label: pinLabel(meta, h, id) }));
  const asked = /\b(front|back|left|right|middle|center|centre)\b/i.test(question) || /\bpin\b/i.test(question);
  const pin = pins.length === 1 ? pins[0] : pinIn(question, pins);
  const ids = pin ? data.holes?.[h]?.pins?.[pin.id]?.merged || [pin.id] : [];
  if (!pin && pins.length > 1) askedPin = { course: meta.id, hole: h };
  if (!pin && pins.length > 1) return { text: `**Hole ${h} at ${meta.name}.** Which pin? ${asked ? "I couldn\u2019t match that one. " : ""}The pins here: **${pins.map((p) => p.label).join("**, **")}**. Ask like \u201chole ${h} at ${meta.name}, ${pins[0].label.toLowerCase()} pin\u201d.` };
  const read = pin ? readFor(S, ids) : readFor(S, []);
  if (!read) return { cant: true, text: `I don’t have enough samples on hole ${h} at **${meta.name}** for a read yet (it needs at least 8).` };
  const par = X?.par ? ` (par ${X.par})` : "";
  let text = `**Hole ${h}${par} at ${meta.name}${pin ? `, ${pin.label} pin` : ""}.**`;
  if (read.all) text += ` Too few samples to ${pin ? "that pin" : "any one pin"} for an approach read (it needs 8), so this is the tee shot from every pin on the hole together.`;
  const where = `Hole ${h}${pin ? ` · ${pin.label}` : ""}`;
  return { text, read: { ...read, where }, go: { href: "#/course-prep", label: `Open hole ${h} on Strategy Maps →`, open: { heat: meta.id, hole: h, pin: pin?.id || null } } };
}
