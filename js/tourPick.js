// (update 1124) The tour, picked once in the top bar and followed by every page (Home, Player Stats, Rankings, Equipment).
// Kept on the device. A page that can't show the tour picked (a player with no rounds on it) shows the one it can and
// reports it here with showing(), so the top bar always names the tour on screen.
import { currentPlayer, onCurrent } from "./current.js"; // (update 1231)
export const ALL_TOURS = "__all";
const LS = "ta.tour", LSO = "ta.tourOpts";
let tour = "PGA", opts = ["PGA", "DPWT"]; const subs = new Set();
try { tour = localStorage.getItem(LS) || "PGA"; } catch { /* */ }
try { const o = JSON.parse(localStorage.getItem(LSO) || "null"); if (Array.isArray(o) && o.length) opts = o.map(String); } catch { /* */ }

/** the tour picked ("PGA", "DPWT" … or ALL_TOURS) */
export const getTour = () => tour;
/* (update 1231) each player's own tours (their rounds, entered ones as Practice), kept on the device: with a player picked in
   the top bar the menu offers only theirs, on every page (the pages comparing everyone had it offering every tour in the
   data, Korn Ferry for a player who has never played it) */
const LSP = "ta.playerTours";
let pTours = {}; try { pTours = JSON.parse(localStorage.getItem(LSP) || "{}") || {}; } catch { pTours = {}; }
/** a page that has a player's rounds: the tours they're on */
export function setPlayerTours(key, list) {
  const xs = [...new Set((list || []).map(String).filter((t) => t && t !== ALL_TOURS))];
  if (!key || !xs.length || xs.join("|") === (pTours[key] || []).join("|")) return;
  pTours[key] = xs; if (key === currentPlayer()?.key) toTheirs(); /* (update 1584) a player found to have other tours than the one showing (only Practice): theirs */ const ks = Object.keys(pTours); if (ks.length > 200) delete pTours[ks[0]];
  try { localStorage.setItem(LSP, JSON.stringify(pTours)); } catch { /* */ }
}
/** the tours the top bar offers (All is added when there are two or more): the picked player's, once known; else every tour */
// (update 1232) a player picked who isn't in the data at all (and has no entered rounds): none, so the menu offers just All
/* (update 1424) Practice (the rounds entered in Enter New Round) is offered, last, once the player picked has entered a round
   (rounds.js tells it, whenever a player's entered rounds are read or one is started); none entered: no Practice */
const LSE = "ta.hasEntered";
let hasEnt = {}; try { hasEnt = JSON.parse(localStorage.getItem(LSE) || "{}") || {}; } catch { hasEnt = {}; }
export function setHasEntered(key, on) {
  if (!key || hasEnt[key] === !!on) return;
  hasEnt[key] = !!on; const ks = Object.keys(hasEnt); if (ks.length > 300) delete hasEnt[ks[0]];
  try { localStorage.setItem(LSE, JSON.stringify(hasEnt)); } catch { /* */ }
  for (const f of subs) { if (!f.quiet) continue; try { f(tour); } catch (e) { console.warn(e); } } // (the top bar's menu again)
  if (key === currentPlayer()?.key) toTheirs(); /* (update 1435) Practice, for a player found to have none; (update 1581) or to Practice, for one with only entered rounds */
}
const withPractice = (xs, k) => { const base = (xs || []).filter((t) => t !== "Practice"), had = (xs || []).includes("Practice");
  return (k && hasEnt[k]) || (had && !(k && hasEnt[k] === false)) ? [...base, "Practice"] : base; }; /* (update 1425) a page's own data with Practice in it keeps it */
export const tourOptions = () => { const k = currentPlayer()?.key; if (!k || fieldPage) return withPractice(opts, fieldPage ? null : k || window.__taSelfKey || null); /* (no one picked: your own entered rounds) */
  if (pTours[k]?.length) return withPractice(pTours[k], k); if (!lookup) return withPractice(opts, k); return withPractice(lookup(k) || [], k); };
/** (update 1231) the field summary loaded with the app: any player's tours, before a page has their rounds */
let lookup = null;
export function setTourLookup(summary) {
  /* (update 1439) each player's tours, the one they've played most rounds on first */
  const byKey = new Map(); for (const p of summary?.players || []) { if (!p?.key) continue; const ts = new Map(); for (const rd of p.rounds || []) if (rd?.t) ts.set(String(rd.t), (ts.get(String(rd.t)) || 0) + 1); if (ts.size) byKey.set(p.key, [...ts].sort((a, b) => b[1] - a[1]).map(([t]) => t)); }
  if (byKey.size) lookup = (k) => byKey.get(k) || null;
}
export const tourLabel = (t) => (t === ALL_TOURS ? "All" : String(t || ""));
const tell = () => { for (const f of subs) { try { f(tour); } catch (e) { console.warn(e); } } };
/** picked in the top bar: every page follows */
export function setTour(t) {
  t = String(t || "PGA"); if (t === tour) return;
  tour = t; try { localStorage.setItem(LS, t); } catch { /* */ }
  tell();
}
/** a page showing another tour than the one picked (it had to): the top bar follows, without the pages redrawing for it */
export function showing(t) {
  t = String(t || ""); if (!t || t === tour) return;
  if (t === "Practice" && currentPlayer()?.key && !tourOptions().includes("Practice")) return; /* (update 1435) a page still on the last player's Practice can't put it back */
  tour = t; try { localStorage.setItem(LS, t); } catch { /* */ }
  /* (update 1588) only the top bar is told (it is the quiet listener): it was the other way round, so the chip kept the old tour
     (PGA over a page of Practice rounds) and the other pages were told instead */
  for (const f of subs) { if (!f.quiet) continue; try { f(tour); } catch (e) { console.warn(e); } }
}
/** a page that knows which tours there are (from its data) */
// (update 1229) the selected player's tours: Practice too (rounds entered in Data Entry), so someone with only entered
// rounds is offered Practice, not tours they have no data on
// (update 1232) field: the page on screen is about the whole field (Equipment): the menu offers every tour it has, whoever's
// picked; any other page's options, or a new page, end that
let fieldPage = false;
try { addEventListener("hashchange", () => { fieldPage = false; }); } catch { /* */ }
export function setTourOptions(list, { field = false } = {}) {
  const xs = [...new Set((list || []).map(String).filter((t) => t && t !== ALL_TOURS))];
  if (xs.length) fieldPage = field;
  if (!xs.length || xs.join("|") === opts.join("|")) return;
  opts = xs; try { localStorage.setItem(LSO, JSON.stringify(xs)); } catch { /* */ }
  for (const f of subs) { if (!f.quiet) continue; try { f(tour); } catch (e) { console.warn(e); } }
}
/** listen; quiet = the top bar's own button (it redraws on showing() and on new options too) */
export const onTour = (f, quiet = false) => { if (quiet) f.quiet = true; subs.add(f); return () => subs.delete(f); };

/* (update 1439) a player picked who has no rounds on the tour picked (Practice included: update 1435): the tour moves to the one
   they've played most rounds on (their tours come most-played first: setPlayerTours, or the field summary, setTourLookup).
   (update 1440) Only at the switch itself, before the pages redraw for the new player (they read getTour() as they do), and
   quietly: just the top bar is told. In 1439 it also ran on every page's redraw and told every page, so the stats page started a
   second tour's lie / distance load on top of the first, which ran a phone out of memory and left the page on Loading Data. */
function toTheirs() {
  const k = currentPlayer()?.key; if (!k || fieldPage || tour === ALL_TOURS) return;
  if (!pTours[k]?.length && !(lookup && lookup(k)?.length) && !(tour === "Practice" && hasEnt[k] === false) && !hasEnt[k]) return; /* (update 1581: only entered rounds: Practice) */
  const xs = tourOptions(); if (!xs.length || xs.includes(tour)) return;
  const to = xs.find((t) => t !== "Practice") || xs[0]; if (!to || to === tour) return;
  tour = to; try { localStorage.setItem(LS, to); } catch { /* */ }
  for (const f of subs) { if (!f.quiet) continue; try { f(tour); } catch (e) { console.warn(e); } }
}
try { onCurrent(toTheirs); } catch { /* */ }
