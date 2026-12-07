// (update 1124) The tour, picked once in the top bar and followed by every page (Home, Player Stats, Rankings, Equipment).
// Kept on the device. A page that can't show the tour picked (a player with no rounds on it) shows the one it can and
// reports it here with showing(), so the top bar always names the tour on screen.
export const ALL_TOURS = "__all";
const LS = "ta.tour", LSO = "ta.tourOpts";
let tour = "PGA", opts = ["PGA", "DPWT"]; const subs = new Set();
try { tour = localStorage.getItem(LS) || "PGA"; } catch { /* */ }
try { const o = JSON.parse(localStorage.getItem(LSO) || "null"); if (Array.isArray(o) && o.length) opts = o.map(String); } catch { /* */ }

/** the tour picked ("PGA", "DPWT" … or ALL_TOURS) */
export const getTour = () => tour;
/** the tours the top bar offers (All is added when there are two or more) */
export const tourOptions = () => opts;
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
  tour = t; try { localStorage.setItem(LS, t); } catch { /* */ }
  for (const f of subs) { if (f.quiet) continue; try { f(tour); } catch (e) { console.warn(e); } }
}
/** a page that knows which tours there are (from its data) */
// (update 1229) the selected player's tours: Practice too (rounds entered in Data Entry), so someone with only entered
// rounds is offered Practice, not tours they have no data on
export function setTourOptions(list) {
  const xs = [...new Set((list || []).map(String).filter((t) => t && t !== ALL_TOURS))];
  if (!xs.length || xs.join("|") === opts.join("|")) return;
  opts = xs; try { localStorage.setItem(LSO, JSON.stringify(xs)); } catch { /* */ }
  for (const f of subs) { if (!f.quiet) continue; try { f(tour); } catch (e) { console.warn(e); } }
}
/** listen; quiet = the top bar's own button (it redraws on showing() and on new options too) */
export const onTour = (f, quiet = false) => { if (quiet) f.quiet = true; subs.add(f); return () => subs.delete(f); };
