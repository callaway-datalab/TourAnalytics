// (update 1004) Page addresses that match the menu labels: #/rankings, #/player-stats, #/course-edge, #/comparisons,
// #/scouting, #/historical, #/whats-in-the-bag, #/practice-goals, #/enter-new-round. One address per page for everyone.
// Inside, the pages still run on their old routes (the admin's #/admin/analyze and #/admin/player-stats, a player's
// #/dashboard and #/leaderboards, a coach's #/player-stats, Stats' ?view=), so:
//   toInternal: a label address -> the old route this person uses (the router routes on that)
//   toPretty:   an old route -> its label address (shown in the address bar; old links and bookmarks still work)
//   internalHash(): the address bar, read as the old route (for code that reads ?view= or the path)
// Nothing here throws: an address it doesn't know is passed through as it is.

// Stats' views and their addresses
export const VIEW_PATHS = { full: "player-stats", fit: "course-edge", compare: "comparisons", scout: "scouting", equip: "equipment", bag: "whats-in-the-bag", practice: "practice-goals", results: "historical" };
const PATH_VIEWS = Object.fromEntries(Object.entries(VIEW_PATHS).map(([v, p]) => [p, v]));
const STATS_BASES = ["/admin/player-stats", "/dashboard", "/player-stats"];
const RANK_BASES = ["/admin/analyze", "/leaderboards"];
// the standalone Comparisons page (opened with a question, a pick or products): it keeps #/comparisons with those
const CMP_PAGE_KEYS = ["ask", "pick", "prods", "plan", "tour"];

const split = (raw) => { const s = String(raw || ""), i = s.indexOf("?"); return [i < 0 ? s : s.slice(0, i), new URLSearchParams(i < 0 ? "" : s.slice(i + 1))]; };
const join = (path, q) => { const s = q.toString(); return s ? `${path}?${s}` : path; };

/** the old routes this person uses: { stats, rank } (set by the router once it knows who's signed in) */
export const bases = () => window.__taBases || { stats: "/dashboard", rank: "/leaderboards" };
export function setBases(b) { window.__taBases = b; }

/** "/course-edge?player=x" -> "/admin/player-stats?view=fit&player=x" (for the admin); anything else as it is */
export function toInternal(raw, b = bases()) {
  const [path, q] = split(raw), p = path.replace(/\/+$/, "") || path;
  if (p === "/rankings") { q.delete("view"); return join(b.rank, q); }
  if (p === "/enter-new-round") return join("/entry", q);
  if (p === "/historical") {
    // (a player picked: their Tournament Results on Stats; none: Rankings' Historical, every tournament. The pages
    // themselves switch between the two when a player is picked, as before)
    const q2 = new URLSearchParams(q); q2.set("view", "results"); return join(b.rank, q2);
  }
  if (p === "/comparisons" && CMP_PAGE_KEYS.some((k) => q.has(k))) return raw; // the standalone page, as before
  // (#/player-stats is also a coach's own route, with ?view=: an old link like that keeps its view)
  const v = p === "/player-stats" && q.get("view") ? q.get("view") : PATH_VIEWS[p.slice(1)];
  if (v && p !== "/historical") { const q2 = new URLSearchParams(q); q2.delete("view"); return join(b.stats, new URLSearchParams([["view", v], ...q2])); }
  return raw;
}

/** "/admin/player-stats?view=fit&player=x" -> "/course-edge?player=x"; anything else as it is */
export function toPretty(raw) {
  const [path, q] = split(raw);
  if (RANK_BASES.includes(path)) { const r = q.get("view") === "results"; q.delete("view"); return join(r ? "/historical" : "/rankings", q); }
  if (STATS_BASES.includes(path)) {
    const v = q.get("view") || "full", p = VIEW_PATHS[v];
    if (!p) return raw; // (a view without an address of its own: as it is)
    q.delete("view"); return join(`/${p}`, q);
  }
  if (path === "/entry") return join("/enter-new-round", q);
  return raw;
}

/** the address bar as the old route ("#/admin/player-stats?view=fit"), for code that reads ?view= or the path */
export const internalHash = () => { try { const h = location.hash.slice(1); return h ? `#${toInternal(h)}` : ""; } catch { return location.hash; } };
/** ?view= of the page showing (null when none) */
export const hashViewOf = () => new URLSearchParams(internalHash().split("?")[1] || "").get("view");
/** show an old route as its label address, without reloading the page */
export function showPretty(internalRaw) {
  try { const p = `#${toPretty(String(internalRaw).replace(/^#/, ""))}`; if (location.hash !== p) history.replaceState(history.state, "", p); } catch { /* */ }
}
