// (update 1646) Practice › Drills: five putting drills for the practice green, each putt logged with what really happened.
//   Clock            balls round the hole on one ring or more (the distances and how many balls a ring are picked); a miss
//                    starts the circle again (or not, as picked)
//   Gate             two tees a ball's width apart, a foot in front of the ball: through the gate or clipped, then made or not
//   3-6-9            three in a row from 3 ft, then 6, then 9: a miss keeps you at that distance
//   Ladder           putts to tees at 10, 20, 30, 40 ft: finish within 3 ft of each, or short, or long
//   Two-putt circle  lag putts from 20, 30, 40 ft: what the first one left (and short / long, left / right), then the second
// Saved when finished: practice/{owner}/drills/{id} { drill, at, cfg, putts: [...], done }. A drill under way is kept on the
// device (one write a session, not one a putt) and offered again when the page opens.
// A putt: { ft, made?, miss?: "L" | "R" | "S" | "G" (long), pos? (clock hour), gate?: "T" | "L" | "R", zone?: "S" | "Z" | "G",
//   leave? (ft), len?: "S" | "G", line?: "L" | "C" | "R", second?: true | false }
// (update 1647) cfg.club: the club the drill was done with { name, cat?, type?, brand?, model? }: one from the bag, or one typed
// in (offered again next time from the drills done with it); the results can be shown for one club, and compared club by club
import { el, mount } from "../ui.js";
import { expectedStrokes } from "../roundCalc.js";

const fsP = () => Promise.all([import("https://www.gstatic.com/firebasejs/12.12.1/firebase-firestore.js"), import("../firebase-init.js")]).then(([f, i]) => ({ ...f, db: i.db }));
async function listDrills(owner) { const { getDocs, collection, db } = await fsP(); const s = await getDocs(collection(db, "practice", owner, "drills")); return s.docs.map((d) => ({ ...d.data(), id: d.id })).sort((a, b) => String(b.at).localeCompare(String(a.at))); }
async function saveDrill(owner, s) { const { setDoc, doc, db } = await fsP(); const { id, ...rest } = s; return setDoc(doc(db, "practice", owner, "drills", id), JSON.parse(JSON.stringify(rest))); }
async function deleteDrill(owner, id) { const { deleteDoc, doc, db } = await fsP(); return deleteDoc(doc(db, "practice", owner, "drills", id)); }
const newId = () => `dr${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const draftKey = (owner) => `ta-drill-${owner}`;
const readDraft = (owner) => { try { return JSON.parse(localStorage.getItem(draftKey(owner)) || "null"); } catch { return null; } };
const writeDraft = (owner, s) => { try { if (s) localStorage.setItem(draftKey(owner), JSON.stringify(s)); else localStorage.removeItem(draftKey(owner)); } catch { /* (private mode) */ } };

/* the tour's make % from a distance: the app's own putting baseline (average putts to hole out, less one, is the share of
   putts that take two) */
const tourMake = (ft) => Math.max(0, Math.min(1, 2 - expectedStrokes("Green", ft)));
const pct = (n, d) => (d ? `${Math.round((100 * n) / d)}%` : "–");
const ftTxt = (v) => { const ft = Math.floor(v + 1e-9), inch = Math.round((v - ft) * 12); return inch ? (ft ? `${ft} ft ${inch} in` : `${inch} in`) : `${ft} ft`; };
const dTxt = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? new Date(t).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }) : ""; };

const CLOCK4 = [12, 3, 6, 9], CLOCK8 = [12, 1.5, 3, 4.5, 6, 7.5, 9, 10.5];
const hourTxt = (h) => (h % 1 ? `${Math.floor(h)}:30` : `${h} o\u2019clock`);
/* (update 1647) each spot's break, with 12 o'clock straight below the hole (you stand there facing up the slope): from 3 o'clock
   (on your right) the ball falls toward 12, so it breaks right to left; from 9 o'clock, left to right */
const posTxt = (h) => ({ 12: "Uphill", 6: "Downhill", 3: "Right-to-left", 9: "Left-to-right", 1.5: "Uphill, right-to-left", 4.5: "Downhill, right-to-left", 7.5: "Downhill, left-to-right", 10.5: "Uphill, left-to-right" }[h] || hourTxt(h));

export const DRILLS = {
  clock: { name: "Clock", train: "Short putts", kit: "1 hole · balls round it", blurb: "Balls round the hole on one ring or more. Hole them all in a row.",
    setup: ["Pick a hole on a slope. Stand below it: that's 12 o\u2019clock (straight uphill), so 6 o\u2019clock is straight downhill, 3 o\u2019clock (on your right) breaks right to left and 9 o\u2019clock left to right.", "Put a ball at each spot on the first ring, the same distance out.", "Go round the clock. A miss starts the circle again (if you picked that)."],
    cfg: { dists: [3, 5], balls: 4, restart: true } },
  gate: { name: "Gate", train: "Start line", kit: "2 tees", blurb: "Two tees just wider than the ball, a foot in front of it. Roll it through, then see if it drops.",
    setup: ["Pick a straight putt.", "Push two tees in a ball and a half apart, about a foot in front of your ball, on your start line.", "Log each putt: through the gate or which tee it clipped, then made or missed."],
    cfg: { ft: 6, putts: 10 } },
  t369: { name: "3-6-9", train: "Make %", kit: "3 tees", blurb: "Hole three in a row from 3 ft, then 6, then 9. A miss keeps you at that distance.",
    setup: ["Put tees at 3, 6 and 9 ft from the hole, in a line.", "Hole three in a row from each before moving back.", "A miss starts that distance's three again."],
    cfg: { dists: [3, 6, 9], need: 3 } },
  ladder: { name: "Ladder", train: "Speed", kit: "4 tees", blurb: "Putt to tees at 10, 20, 30 and 40 ft. Finish within 3 ft of each.",
    setup: ["Push tees in at 10, 20, 30 and 40 ft (about 3, 7, 10 and 13 paces) from where you putt.", "Putt to each tee in turn, then back down the ladder.", "Log whether it finished within 3 ft of the tee, short or long."],
    cfg: { dists: [10, 20, 30, 40], down: true } },
  lag: { name: "Two-putt circle", train: "Lag · 3-putts", kit: "1 hole", blurb: "Lag putts from 20, 30 and 40 ft. Leave it inside 3 ft, then hole the next one.",
    setup: ["Picture a 3 ft circle round the hole (a club length either side).", "Putt from 20, 30 and 40 ft, three from each.", "Log what the first putt left you, then putt out and log the second."],
    cfg: { dists: [20, 30, 40], each: 3 } },
};
const ORDER = ["clock", "gate", "t369", "ladder", "lag"];

/* the putt the drill is on, from its cfg and the putts so far; null when it's finished */
function nextPutt(s) {
  const c = s.cfg, P = s.putts;
  if (s.drill === "clock") { const H = c.balls === 8 ? CLOCK8 : CLOCK4, all = c.dists.flatMap((ft) => H.map((pos) => ({ ft, pos })));
    let i = 0; for (const p of P) { if (p.made) i++; else if (c.restart) i = 0; else i++; } return i < all.length ? { ...all[i], i, of: all.length } : null; }
  if (s.drill === "gate") return P.length < c.putts ? { ft: c.ft, i: P.length, of: c.putts } : null;
  if (s.drill === "t369") { let k = 0, run = 0; for (const p of P) { if (p.made) { run++; if (run >= c.need) { k++; run = 0; } } else run = 0; } return k < c.dists.length ? { ft: c.dists[k], run, need: c.need, step: k, of: c.dists.length } : null; }
  if (s.drill === "ladder") { const seq = c.down ? [...c.dists, ...c.dists.slice(0, -1).reverse()] : c.dists; return P.length < seq.length ? { ft: seq[P.length], i: P.length, of: seq.length } : null; }
  if (s.drill === "lag") { const seq = c.dists.flatMap((ft) => Array(c.each).fill(ft)); return P.length < seq.length ? { ft: seq[P.length], i: P.length, of: seq.length } : null; }
  return null;
}
/* a session's one-line result, and the number its card compares as "best" (higher is better) */
function result(s) {
  const P = s.putts || [], made = P.filter((p) => p.made).length;
  if (s.drill === "clock") { let run = 0, best = 0; for (const p of P) { run = p.made ? run + 1 : 0; best = Math.max(best, run); } return { txt: `${best} in a row · ${made}/${P.length} made`, best, bestTxt: String(best), bestLbl: "best run" }; }
  if (s.drill === "gate") { const t = P.filter((p) => p.gate === "T").length; return { txt: `${pct(t, P.length)} through · ${made}/${P.length} made`, best: P.length ? t / P.length : 0, bestTxt: pct(t, P.length), bestLbl: "through, best" }; }
  if (s.drill === "t369") { const fin = s.done && !nextPutt(s); return { txt: fin ? `Done in ${P.length} putts` : `${made}/${P.length} made (not finished)`, best: fin ? -P.length : -Infinity, bestTxt: fin ? String(P.length) : "–", bestLbl: "putts, best" }; }
  if (s.drill === "ladder") { const z = P.filter((p) => p.zone === "Z").length; return { txt: `${z}/${P.length} in the zone`, best: P.length ? z / P.length : 0, bestTxt: `${z}/${P.length}`, bestLbl: "in the zone, best" }; }
  if (s.drill === "lag") { const three = P.filter((p) => p.leave > 0 && p.second === false).length, in3 = P.filter((p) => p.leave <= 3).length; return { txt: `${in3}/${P.length} inside 3 ft · ${three} three-putt${three === 1 ? "" : "s"}`, best: P.length === s.cfg.dists.length * s.cfg.each ? -three : -Infinity, bestTxt: P.length === s.cfg.dists.length * s.cfg.each ? String(three) : "–", bestLbl: "3-putts, best" }; }
  return { txt: "", best: -Infinity, bestTxt: "–", bestLbl: "" };
}

/* every putt with a make or a miss at a known distance, from every drill (the lag's second putts from what the first left) */
function makes(list) {
  const out = [];
  for (const s of list) for (const p of s.putts || []) {
    if (p.made != null) out.push({ ft: p.ft, made: !!p.made, miss: p.miss || null });
    if (s.drill === "lag" && p.leave > 0 && p.second != null) out.push({ ft: p.leave, made: !!p.second, miss: null }); }
  return out;
}
const BANDS = [[0, 3.5, "3 ft or less"], [3.5, 4.5, "4 ft"], [4.5, 5.5, "5 ft"], [5.5, 6.5, "6 ft"], [6.5, 8.5, "7–8 ft"], [8.5, 10.5, "9–10 ft"], [10.5, 15.5, "11–15 ft"], [15.5, 999, "Over 15 ft"]];

export async function renderDrills(box, { owner, canWrite = false, flash = () => {}, who = "", bag = null } = {}) { /* (update 1647) bag: { uid } or { key }: whose bag the clubs come from */
  let list = [], run = readDraft(owner), view = run ? "run" : "home", pick = null, gateSel = "T", lagSel = null, bagClubs = [], clubF = null;
  const W = who ? `${who}\u2019s` : "Your";
  const load = async () => { try { list = await listDrills(owner); } catch (e) { console.error(e); list = []; }
    /* (update 1647) the clubs in their bag (putters first) */
    if (bag) try { const B = await import("../bag.js"), uid = bag.uid || (bag.key ? (await B.bagOwnerOf(bag.key).catch(() => null)) || `p_${bag.key}` : null);
      if (uid) bagClubs = (await B.getBag(uid)).filter((c) => c?.cat).map((c) => ({ name: [B.clubLabel(c), B.clubMake(c)].filter(Boolean).join(" \u00b7 ") || c.cat, cat: c.cat, type: c.type || "", brand: c.brand || "", model: c.model || "" }))
        .sort((a, b) => (a.cat === "Putter" ? 0 : 1) - (b.cat === "Putter" ? 0 : 1) || B.clubRank(a.type) - B.clubRank(b.type)); } catch (e) { console.warn("drills: bag", e); } };
  const clubOf = (s) => s?.cfg?.club?.name || "No club given";
  const btn = (txt, cls, on, sub = null) => { const b = el("button", { type: "button", class: `pd-btn${cls ? ` ${cls}` : ""}` }, [txt, sub ? el("small", {}, sub) : null]); b.addEventListener("click", on); return b; };
  const icon = (k) => { const S = { clock: '<circle cx="27" cy="27" r="3.5" fill="#000"/><g fill="#fff"><circle cx="27" cy="11" r="3"/><circle cx="43" cy="27" r="3"/><circle cx="27" cy="43" r="3"/><circle cx="11" cy="27" r="3"/></g>',
      gate: '<circle cx="27" cy="9" r="3.5" fill="#000"/><g stroke="#d9b66f" stroke-width="2.5"><line x1="22" y1="30" x2="22" y2="36"/><line x1="32" y1="30" x2="32" y2="36"/></g><circle cx="27" cy="46" r="3" fill="#fff"/>',
      t369: '<circle cx="27" cy="8" r="3.5" fill="#000"/><g fill="#d9b66f"><circle cx="27" cy="20" r="2"/><circle cx="27" cy="32" r="2"/><circle cx="27" cy="44" r="2"/></g>',
      ladder: '<rect x="6" y="5" width="42" height="7" rx="2" fill="#2b5a36"/><g fill="#d9b66f"><circle cx="27" cy="22" r="2"/><circle cx="27" cy="32" r="2"/><circle cx="27" cy="42" r="2"/></g><circle cx="27" cy="50" r="3" fill="#fff"/>',
      lag: '<circle cx="27" cy="16" r="11" fill="none" stroke="#d9b66f" stroke-width="1.5" stroke-dasharray="3 2"/><circle cx="27" cy="16" r="3.5" fill="#000"/><circle cx="27" cy="48" r="3" fill="#fff"/>' }[k];
    const d = el("span", { class: "pd-ic", "aria-hidden": "true" }); d.innerHTML = `<svg viewBox="0 0 54 54">${S}</svg>`; return d; };

  function draw() { if (view === "run" && run) return drawRun(); if (view === "setup" && pick) return drawSetup(); view = "home"; drawHome(); }

  /* ---------- the drills, the results, the sessions ---------- */
  function drawHome() {
    const cards = ORDER.map((k) => { const D = DRILLS[k], mine = list.filter((s) => s.drill === k).map(result), b = mine.length ? mine.reduce((a, r) => (r.best > a.best ? r : a)) : null;
      const c = el(canWrite ? "button" : "div", { class: "pd-card pd-drill", ...(canWrite ? { type: "button" } : {}) }, [icon(k),
        el("div", {}, [el("h3", {}, D.name), el("p", {}, D.blurb), el("div", { class: "pd-tags" }, [el("span", { class: "pd-tag g" }, D.train), el("span", { class: "pd-tag" }, D.kit)])]),
        el("div", { class: "pd-best" }, b && b.bestTxt !== "–" ? [el("b", {}, b.bestTxt), el("small", {}, b.bestLbl)] : [el("small", {}, mine.length ? "" : "Not tried yet")])]);
      if (canWrite) c.addEventListener("click", () => { pick = k; view = "setup"; draw(); }); return c; });
    /* (update 1647) the parts of the game: Putting's drills for now; the others greyed out until they have drills */
    const cats = el("div", { class: "pp-tabs pd-cats", role: "group", "aria-label": "Part of the game", style: "--n:4" }, [["OTT", "Off\u2011the\u2011Tee"], ["APP", "Approach"], ["ARG", "Around\u2011the\u2011Green"], ["PUTT", "Putting"]] /* (update 1651: hyphens that don't break a name over lines) */.map(([k, l]) => {
      const on = k === "PUTT"; return el("button", { type: "button", class: `pp-tab${on ? " on" : ""}`, "aria-pressed": String(on), disabled: !on, title: on ? null : "Drills coming soon" }, l); }));
    mount(box, [el("div", { class: "pd" }, [cats,
      el("p", { class: "muted small pd-lead" }, canWrite ? "Pick a drill for the practice green. Every putt is logged with what really happened, and adds to the numbers below." : `${W} putting drills.`),
      ...cards, ...results(), ...sessions()])]);
  }
  function results() {
    const recent0 = list.filter((s) => Date.parse(s.at) >= Date.now() - 90 * 864e5); if (!recent0.length) return [];
    const clubs = [...new Set(recent0.map(clubOf))]; if (clubF && !clubs.includes(clubF)) clubF = null;
    const recent = clubF ? recent0.filter((s) => clubOf(s) === clubF) : recent0;
    const filt = clubs.length > 1 ? el("div", { class: "pd-chips pd-clubf", role: "group", "aria-label": "Club" }, [[null, "All clubs"], ...clubs.map((c) => [c, c])].map(([v, l]) => { const b = el("button", { type: "button", class: `pd-chip${clubF === v ? " on" : ""}`, "aria-pressed": String(clubF === v) }, l); b.addEventListener("click", () => { clubF = v; draw(); }); return b; })) : null;
    const byClub = clubs.length > 1 && !clubF ? el("section", { class: "pd-card" }, [el("h3", {}, "By club"), el("table", { class: "pd-t" }, [el("thead", {}, el("tr", {}, [el("th", {}, "Club"), el("th", { class: "n" }, "Drills"), el("th", { class: "n" }, "Made"), el("th", { class: "n" }, "Inside 3 ft"), el("th", { class: "n" }, "Avg leave")])),
      el("tbody", {}, clubs.map((c) => { const S = recent0.filter((s) => clubOf(s) === c), Mk = makes(S), lagP = S.flatMap((s) => (s.drill === "lag" ? s.putts || [] : [])), zone = S.flatMap((s) => (s.drill === "ladder" ? s.putts || [] : []));
        const in3 = lagP.filter((p) => p.leave <= 3).length + zone.filter((p) => p.zone === "Z").length, n3 = lagP.length + zone.length;
        return el("tr", {}, [el("td", {}, c), el("td", { class: "n" }, String(S.length)), el("td", { class: "n" }, Mk.length ? `${pct(Mk.filter((p) => p.made).length, Mk.length)} (${Mk.filter((p) => p.made).length}/${Mk.length})` : "–"),
          el("td", { class: "n" }, n3 ? `${pct(in3, n3)} (${in3}/${n3})` : "–"), el("td", { class: "n" }, lagP.length ? ftTxt(lagP.reduce((t, p) => t + (p.leave || 0), 0) / lagP.length) : "–")]); }))]),
      el("p", { class: "muted small" }, "Made: putts at the hole (Clock, Gate, 3-6-9 and the second putts of the Two-putt circle). Inside 3 ft: the Two-putt circle\u2019s first putts and the Ladder.")]) : null;
    const M = makes(recent), n = recent.reduce((t, s) => t + (s.putts || []).length, 0), out = [el("p", { class: "ps-t" }, `${W.toUpperCase()} PUTTING · LAST 90 DAYS`), filt, el("p", { class: "muted small" }, `${n} putts from ${recent.length} drill${recent.length === 1 ? "" : "s"}${clubF ? ` with ${clubF}` : ""}. The grey line is the tour\u2019s make % from that distance.`), byClub];
    const rows = BANDS.map(([lo, hi, l]) => { const A = M.filter((p) => p.ft > lo && p.ft <= hi); if (!A.length) return null; const m = A.filter((p) => p.made).length, mid = A.reduce((t, p) => t + p.ft, 0) / A.length, tour = tourMake(mid), me = m / A.length;
      return el("tr", {}, [el("td", {}, l), el("td", { class: "n" }, String(A.length)), el("td", { class: "pd-bar-c" }, [el("b", { class: me >= tour ? "pd-pos" : me < tour - 0.1 ? "pd-neg" : "" }, pct(m, A.length)),
        el("span", { class: "pd-bar" }, [el("i", { class: me < tour - 0.1 ? "neg" : "", style: `width:${(me * 100).toFixed(1)}%` }), el("s", { style: `left:${(tour * 100).toFixed(1)}%`, title: `Tour ${Math.round(tour * 100)}%` })])])]); }).filter(Boolean);
    if (rows.length) out.push(el("section", { class: "pd-card" }, [el("h3", {}, "Make % by distance"), el("table", { class: "pd-t" }, [el("thead", {}, el("tr", {}, [el("th", {}, "Distance"), el("th", { class: "n" }, "Putts"), el("th", {}, "Made")])), el("tbody", {}, rows)])]));
    /* (update 1647) each miss is a Speed miss (short or long) or a Read miss (left or right): the split between the two, then
       each one's own split, with the counts */
    const mi = M.filter((p) => p.miss), L = mi.filter((p) => p.miss === "L").length, R = mi.filter((p) => p.miss === "R").length, Sh = mi.filter((p) => p.miss === "S").length, G = mi.filter((p) => p.miss === "G").length;
    const split = (a, b, la, lb) => (a + b ? el("div", { class: "pd-lr" }, [a ? el("i", { style: `width:${(100 * a) / (a + b)}%` }, `${la} ${pct(a, a + b)} (${a})`) : null, b ? el("i", { class: "b", style: `width:${(100 * b) / (a + b)}%` }, `${lb} ${pct(b, a + b)} (${b})`) : null]) : null);
    const mrow = (k, a, b, la, lb) => el("div", { class: "pd-mrow" }, [el("span", { class: "pd-mk" }, [el("b", {}, k), el("small", {}, `${a + b} miss${a + b === 1 ? "" : "es"}`)]), split(a, b, la, lb) || el("span", { class: "muted small" }, "None")]);
    const gate = recent.filter((s) => s.drill === "gate").flatMap((s) => s.putts || []), gT = gate.filter((p) => p.gate === "T").length;
    if (L + R || Sh + G || gate.length) out.push(el("section", { class: "pd-card" }, [el("h3", {}, "How the misses go"),
      L + R + Sh + G ? el("p", { class: "muted small pd-mnote" }, `${L + R + Sh + G} misses from the Clock, Gate and 3-6-9, each logged as short, long, left or right.`) : null,
      L + R + Sh + G ? mrow("Speed vs Read", Sh + G, L + R, "Speed", "Read") : null,
      L + R + Sh + G ? mrow("Speed", Sh, G, "Short", "Long") : null,
      L + R + Sh + G ? mrow("Read", L, R, "Left", "Right") : null,
      gate.length ? el("p", { class: "muted small" }, `Gate: ${pct(gT, gate.length)} through the gate (${gate.filter((p) => p.gate === "L").length} clipped left, ${gate.filter((p) => p.gate === "R").length} right) from ${gate.length} putts.`) : null]));
    const ck = recent.filter((s) => s.drill === "clock").flatMap((s) => s.putts || []);
    if (ck.length) { const dists = [...new Set(ck.map((p) => p.ft))].sort((a, b) => a - b).slice(0, 3), poss = [...new Set(ck.map((p) => p.pos))].sort((a, b) => [12, 1.5, 3, 4.5, 6, 7.5, 9, 10.5].indexOf(a) - [12, 1.5, 3, 4.5, 6, 7.5, 9, 10.5].indexOf(b));
      out.push(el("section", { class: "pd-card" }, [el("h3", {}, "By break (Clock)"), el("table", { class: "pd-t" }, [el("thead", {}, el("tr", {}, [el("th", {}, "Spot"), ...dists.map((d) => el("th", { class: "n" }, `${d} ft`))])),
        el("tbody", {}, poss.map((h) => el("tr", {}, [el("td", {}, posTxt(h)), ...dists.map((d) => { const A = ck.filter((p) => p.pos === h && p.ft === d); return el("td", { class: "n" }, A.length ? `${pct(A.filter((p) => p.made).length, A.length)} (${A.length})` : "–"); })])))])])); }
    const lag = recent.filter((s) => s.drill === "lag").flatMap((s) => s.putts || []), lad = recent.filter((s) => s.drill === "ladder").flatMap((s) => s.putts || []);
    if (lag.length || lad.length) { const dd = [...new Set(lag.map((p) => p.ft))].sort((a, b) => a - b);
      out.push(el("section", { class: "pd-card" }, [el("h3", {}, "Lag and speed"),
        lag.length ? el("table", { class: "pd-t" }, [el("thead", {}, el("tr", {}, [el("th", {}, "From"), el("th", { class: "n" }, "Avg leave"), el("th", { class: "n" }, "Inside 3 ft"), el("th", { class: "n" }, "3-putts")])),
          el("tbody", {}, dd.map((d) => { const A = lag.filter((p) => p.ft === d); return el("tr", {}, [el("td", {}, `${d} ft`), el("td", { class: "n" }, ftTxt(A.reduce((t, p) => t + (p.leave || 0), 0) / A.length)), el("td", { class: "n" }, pct(A.filter((p) => p.leave <= 3).length, A.length)), el("td", { class: "n" }, pct(A.filter((p) => p.leave > 0 && p.second === false).length, A.length))]); }))]) : null,
        lad.length ? el("p", { class: "muted small" }, `Ladder: ${pct(lad.filter((p) => p.zone === "Z").length, lad.length)} within 3 ft of the tee, ${pct(lad.filter((p) => p.zone === "S").length, lad.length)} short, ${pct(lad.filter((p) => p.zone === "G").length, lad.length)} long (${lad.length} putts).`) : null])); }
    return out;
  }
  function sessions() {
    if (!list.length) return [];
    return [el("p", { class: "ps-t" }, `DRILLS DONE · ${list.length}`), ...list.slice(0, 30).map((s) => {
      const del = canWrite ? btn("Delete", "pd-link", async () => { if (!confirm(`Delete this ${DRILLS[s.drill]?.name || "drill"}?`)) return; try { await deleteDrill(owner, s.id); list = list.filter((x) => x.id !== s.id); draw(); } catch (e) { console.error(e); flash("Couldn\u2019t delete it.", "error"); } }) : null;
      return el("div", { class: "pd-row" }, [el("div", {}, [el("b", {}, DRILLS[s.drill]?.name || s.drill), el("span", { class: "muted small" }, ` · ${dTxt(s.at)}`), el("div", { class: "muted small" }, [result(s).txt, s.cfg?.club?.name ? ` · ${s.cfg.club.name}` : ""])]), del]); })];
  }

  /* ---------- set-up ---------- */
  function drawSetup() {
    const D = DRILLS[pick], cfg = JSON.parse(JSON.stringify(D.cfg)), body = el("div", {});
    const chips = (label, opts, isOn, toggle) => el("div", {}, [el("p", { class: "pd-l" }, label), el("div", { class: "pd-chips" }, opts.map(([v, l]) => { const b = el("button", { type: "button", class: `pd-chip${isOn(v) ? " on" : ""}`, "aria-pressed": String(isOn(v)) }, l); b.addEventListener("click", () => { toggle(v); paint(); }); return b; }))]);
    let go = null;
    const paint = () => {
      const opts = [];
      if (pick === "clock") {
        opts.push(chips("Rings (pick one or more)", [2, 3, 4, 5, 6, 7, 8, 10].map((v) => [v, `${v} ft`]), (v) => cfg.dists.includes(v), (v) => { cfg.dists = cfg.dists.includes(v) ? cfg.dists.filter((x) => x !== v) : [...cfg.dists, v].sort((a, b) => a - b); }));
        opts.push(chips("Balls on each ring", [[4, "4 (12, 3, 6, 9)"], [8, "8 (every 1½ hours)"]], (v) => cfg.balls === v, (v) => { cfg.balls = v; }));
        opts.push(chips("A miss", [[true, "Starts the circle again"], [false, "Carry on"]], (v) => cfg.restart === v, (v) => { cfg.restart = v; }));
        opts.push(el("p", { class: "muted small" }, cfg.dists.length ? `${cfg.dists.length} ring${cfg.dists.length === 1 ? "" : "s"} \u00d7 ${cfg.balls} balls = ${cfg.dists.length * cfg.balls} putts to hole in a row.` : "Pick at least one ring."));
      }
      if (pick === "gate") { opts.push(chips("Distance", [4, 5, 6, 8, 10].map((v) => [v, `${v} ft`]), (v) => cfg.ft === v, (v) => { cfg.ft = v; })); opts.push(chips("Putts", [10, 15, 20].map((v) => [v, String(v)]), (v) => cfg.putts === v, (v) => { cfg.putts = v; })); }
      if (pick === "ladder") opts.push(chips("Then", [[true, "Back down the ladder"], [false, "Up only"]], (v) => cfg.down === v, (v) => { cfg.down = v; }));
      if (pick === "lag") { opts.push(chips("Distances", [15, 20, 25, 30, 40, 50].map((v) => [v, `${v} ft`]), (v) => cfg.dists.includes(v), (v) => { cfg.dists = cfg.dists.includes(v) ? cfg.dists.filter((x) => x !== v) : [...cfg.dists, v].sort((a, b) => a - b); }));
        opts.push(chips("Putts from each", [2, 3, 5].map((v) => [v, String(v)]), (v) => cfg.each === v, (v) => { cfg.each = v; })); }
      /* (update 1647) the club: one from the bag, one typed in before, or a new one */
      const past = [...new Map(list.map((s) => s.cfg?.club).filter((c) => c?.name && !bagClubs.some((b) => b.name === c.name)).map((c) => [c.name, c])).values()];
      const opts2 = [...bagClubs, ...past];
      if (cfg.club === undefined) { const last = list.find((s) => s.cfg?.club?.name)?.cfg.club; cfg.club = (last && opts2.find((c) => c.name === last.name)) || opts2.find((c) => c.cat === "Putter") || opts2[0] || null; }
      const newIn = el("input", { type: "text", class: "pd-in", placeholder: "Make and model, e.g. Scotty Cameron Newport 2", value: cfg.club && !opts2.some((c) => c.name === cfg.club.name) ? cfg.club.name : "" });
      newIn.addEventListener("input", () => { const t = newIn.value.trim(); cfg.club = t ? { name: t, cat: "Putter" } : null; go.disabled = !ok(); });
      opts.push(el("div", {}, [el("p", { class: "pd-l" }, "Club"), el("div", { class: "pd-chips" }, [...opts2.map((c) => { const on = cfg.club?.name === c.name, b = el("button", { type: "button", class: `pd-chip${on ? " on" : ""}`, "aria-pressed": String(on) }, c.name); b.addEventListener("click", () => { cfg.club = c; cfg.newClub = false; paint(); }); return b; }),
        (() => { const on = !!cfg.newClub, b = el("button", { type: "button", class: `pd-chip${on ? " on" : ""}`, "aria-pressed": String(on) }, "\uff0b New club"); b.addEventListener("click", () => { cfg.newClub = true; cfg.club = null; paint(); setTimeout(() => box.querySelector(".pd-in")?.focus(), 0); }); return b; })()]),
        cfg.newClub || !opts2.length ? newIn : null, !bagClubs.length ? el("p", { class: "muted small" }, "No clubs in the bag yet: type the one you\u2019re using (or add it in What\u2019s in the Bag).") : null]));
      const ok = () => !(cfg.dists && !cfg.dists.length);
      go = el("button", { type: "button", class: "btn pd-go", disabled: !ok() }, "Start"); go.addEventListener("click", () => { const { newClub, ...cfg1 } = cfg; run = { id: newId(), drill: pick, at: new Date().toISOString(), cfg: { ...cfg1, club: cfg.club || null }, putts: [] }; writeDraft(owner, run); view = "run"; gateSel = "T"; lagSel = null; draw(); });
      mount(body, [...opts, go]);
    };
    const back = btn("\u2039 Drills", "pd-link", () => { view = "home"; draw(); });
    mount(box, el("div", { class: "pd" }, [back, el("p", { class: "pd-kick" }, D.train), el("h2", { class: "pd-h" }, D.name),
      el("section", { class: "pd-card" }, [el("h3", {}, "Set-up"), el("ol", { class: "pd-steps" }, D.setup.map((t) => el("li", {}, t)))]), body]));
    paint();
  }

  /* ---------- a drill under way ---------- */
  const log = (p) => { run.putts.push({ ...nextPutt(run), ...p, i: undefined, of: undefined, run: undefined, need: undefined, step: undefined }); writeDraft(owner, run); gateSel = "T"; lagSel = null; if (!nextPutt(run)) return finish(true); draw(); };
  async function finish(done) {
    if (!run.putts.length) { writeDraft(owner, null); run = null; view = "home"; draw(); return; }
    const s = { ...run, done, endedAt: new Date().toISOString() };
    try { await saveDrill(owner, s); writeDraft(owner, null); list = [{ ...s }, ...list.filter((x) => x.id !== s.id)]; run = null; view = "home"; flash(`${DRILLS[s.drill].name}: ${result(s).txt}`); draw(); }
    catch (e) { console.error(e); flash("Couldn\u2019t save the drill: it\u2019s kept on this device, try Finish again.", "error"); draw(); }
  }
  function drawRun() {
    const D = DRILLS[run.drill], N = nextPutt(run), P = run.putts;
    if (!N) { finish(true); return; }
    const res = result(run), undo = P.length ? btn("Undo last putt", "pd-link", () => { P.pop(); writeDraft(owner, run); draw(); }) : null;
    const end = btn("Finish", "pd-link", () => finish(false)), quit = btn("Throw away", "pd-link pd-quiet", () => { if (!confirm("Throw this drill away?")) return; writeDraft(owner, null); run = null; view = "home"; draw(); });
    let title = "", sub = "", pad = [], pic = null;
    const missBtns = () => [btn("Made \u2713", "pd-made", () => log({ made: true })), btn("Missed left", "", () => log({ made: false, miss: "L" })), btn("Missed right", "", () => log({ made: false, miss: "R" })), btn("Short", "", () => log({ made: false, miss: "S" })), btn("Long", "", () => log({ made: false, miss: "G" }))];
    if (run.drill === "clock") { let r = 0; for (const p of P) r = p.made ? r + 1 : 0;
      const H = run.cfg.balls === 8 ? CLOCK8 : CLOCK4, ring = run.cfg.dists.indexOf(N.ft);
      title = `${N.ft} ft · ${hourTxt(N.pos)}`; sub = `${posTxt(N.pos)}. Ring ${ring + 1} of ${run.cfg.dists.length}, ball ${(N.i % H.length) + 1} of ${H.length}. In a row: ${r} of ${N.of}.`;
      pic = clockPic(H, N, run); pad = missBtns(); }
    if (run.drill === "gate") { title = `Putt ${N.i + 1} of ${N.of} · ${N.ft} ft`; sub = `Through the gate: ${P.filter((p) => p.gate === "T").length} of ${P.length}.`;
      const g = el("div", { class: "pd-chips pd-seg3" }, [["T", "Through"], ["L", "Clipped left"], ["R", "Clipped right"]].map(([v, l]) => { const b = el("button", { type: "button", class: `pd-chip${gateSel === v ? " on" : ""}` }, l); b.addEventListener("click", () => { gateSel = v; draw(); }); return b; }));
      pad = [el("p", { class: "pd-l pd-wide" }, "The gate"), g, el("p", { class: "pd-l pd-wide" }, "The putt"), ...missBtns().map((b, i) => { const p0 = [{ made: true }, { made: false, miss: "L" }, { made: false, miss: "R" }, { made: false, miss: "S" }, { made: false, miss: "G" }][i]; const nb = b.cloneNode(true); nb.addEventListener("click", () => log({ ...p0, gate: gateSel })); return nb; })]; }
    if (run.drill === "t369") { title = `${N.ft} ft · ${N.run} of ${N.need} in a row`; sub = `Distance ${N.step + 1} of ${N.of}. ${P.length} putt${P.length === 1 ? "" : "s"} so far.`; pad = missBtns(); }
    if (run.drill === "ladder") { title = `Putt ${N.i + 1} of ${N.of} · to the ${N.ft} ft tee`; sub = `Within 3 ft of the tee: ${P.filter((p) => p.zone === "Z").length} of ${P.length}.`;
      pad = [btn("Within 3 ft \u2713", "pd-made", () => log({ zone: "Z" })), btn("Short", "", () => log({ zone: "S" }), "more than 3 ft"), btn("Long", "", () => log({ zone: "G" }), "more than 3 ft")]; }
    if (run.drill === "lag") { const L = lagSel || (lagSel = { leave: 3, len: "S", line: "C" });
      title = `Putt ${N.i + 1} of ${N.of} · ${N.ft} ft`; sub = res.txt;
      const step = (d) => { L.leave = Math.max(0, Math.round((L.leave + d) * 2) / 2); draw(); };
      const seg = (opts, k) => el("div", { class: "pd-chips pd-seg3" }, opts.map(([v, l]) => { const b = el("button", { type: "button", class: `pd-chip${L[k] === v ? " on" : ""}` }, l); b.addEventListener("click", () => { L[k] = v; draw(); }); return b; }));
      pad = [el("p", { class: "pd-l pd-wide" }, "First putt: what did it leave you?"),
        el("div", { class: "pd-step pd-wide" }, [btn("\u2212", "pd-sq", () => step(-0.5)), el("b", {}, L.leave ? ftTxt(L.leave) : "Holed"), btn("+", "pd-sq", () => step(0.5))]),
        ...(L.leave ? [seg([["S", "Short"], ["G", "Long"]], "len"), seg([["L", "Left"], ["C", "On line"], ["R", "Right"]], "line"), el("p", { class: "pd-l pd-wide" }, "Second putt"),
          btn("Holed \u2713", "pd-made pd-half", () => log({ made: false, leave: L.leave, len: L.len, line: L.line, second: true })), btn("Missed", "pd-half", () => log({ made: false, leave: L.leave, len: L.len, line: L.line, second: false }), "a 3-putt")]
          : [btn("Holed it \u2713", "pd-made", () => log({ leave: 0, made: true }))])]; }
    const dots = run.drill === "t369" || run.drill === "clock" ? null : el("div", { class: "pd-prog" }, Array.from({ length: N.of }, (_, i) => { const p = P[i]; const ok = p && (p.made || p.zone === "Z" || (p.leave != null && p.leave <= 3)); return el("i", { class: i === P.length ? "now" : p ? (ok ? "m" : "x") : "" }); }));
    mount(box, el("div", { class: "pd" }, [el("p", { class: "pd-kick" }, `${D.name}${run.drill === "clock" && run.cfg.restart ? " · a miss starts again" : ""}${run.cfg.club?.name ? ` · ${run.cfg.club.name}` : ""}`), el("h2", { class: "pd-h" }, title), dots, el("p", { class: "muted small" }, sub), pic,
      el("div", { class: "pd-pad" }, pad), el("div", { class: "pd-foot" }, [undo, end, quit])]));
  }
  function clockPic(H, N, s) {
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"); svg.setAttribute("viewBox", "0 0 300 220"); svg.setAttribute("class", "pd-clock");
    const add = (t, a, txt) => { const n = document.createElementNS(NS, t); for (const [k, v] of Object.entries(a)) n.setAttribute(k, v); if (txt != null) n.textContent = txt; svg.append(n); return n; };
    add("rect", { x: 0, y: 0, width: 300, height: 220, rx: 14, fill: "#1d3b25" });
    const cx = 150, cy = 108, rings = s.cfg.dists, R = (ft) => 28 + (70 * (rings.indexOf(ft) + 1)) / rings.length;
    for (const ft of rings) add("circle", { cx, cy, r: R(ft), fill: "none", stroke: "#3f6e4a", "stroke-dasharray": "4 4" });
    add("circle", { cx, cy, r: 6, fill: "#000" });
    /* what's been holed on this go round (since the last miss when a miss starts again) */
    let streak = []; for (const p of s.putts) { if (p.made) streak.push(p); else if (s.cfg.restart) streak = []; }
    const pos = (h, ft) => { const a = (h / 12) * 2 * Math.PI; return [cx + R(ft) * Math.sin(a), cy + R(ft) * Math.cos(a)]; }; /* 12 o'clock below the hole: you putt up to it */
    for (const ft of rings) for (const h of H) { const [x, y] = pos(h, ft), now = N.ft === ft && N.pos === h, done = streak.some((p) => p.ft === ft && p.pos === h);
      add("circle", { cx: x, cy: y, r: now ? 9 : 6, fill: done ? "#5fd068" : now ? "#fff" : "#3a3a40", stroke: now ? "#d9b66f" : "none", "stroke-width": 3 }); }
    add("text", { x: cx, y: 214, fill: "#9fc7a8", "font-size": 10, "text-anchor": "middle", "font-weight": 700 }, "12 o\u2019clock: below the hole (uphill)");
    return svg;
  }

  mount(box, el("p", { class: "muted" }, "Loading drills\u2026"));
  await load(); draw();
}
