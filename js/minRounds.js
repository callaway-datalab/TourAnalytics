// (update 1260) Min. rounds, one rule for the whole site: the Stats page's box sets it (kept on this device), and Home, the
// PDF reports and the Stats page all use it. Until it's set: 33% of the most rounds anyone has, down to a 5 (under 15 at
// most: 33% of it, at least 1). Once set: the same share of the most rounds as when it was set (10 of 40 is 5 of 20).
import { defaultMinRounds } from "./sg.js";
const KEY = "ta.minRounds";
export const minDefault = (most) => (most >= 15 ? defaultMinRounds(most) : Math.max(1, Math.floor(most * 0.33)));
/** the value picked on the Stats page: { set, at } (at: the most rounds anyone had then), or null (Auto) */
export function savedMin() {
  try { const o = JSON.parse(localStorage.getItem(KEY) || "null"); return o && Number(o.set) >= 1 ? { set: Math.round(Number(o.set)), at: Number(o.at) || 0 } : null; } catch { return null; }
}
export function saveMin(set, at) {
  try { if (set == null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, JSON.stringify({ set, at })); } catch { /* private mode: this page only */ }
}
/** the Min. rounds for a group whose most rounds is `most` */
export function minFor(most, saved = savedMin()) {
  if (!saved) return minDefault(most);
  const v = saved.at > 0 && most > 0 && saved.at !== most ? Math.round((saved.set * most) / saved.at) : saved.set;
  return Math.max(1, Math.min(v, Math.max(1, most)));
}
/** a short key that changes when the value picked does (for caches) */
export const minKey = () => { const s = savedMin(); return s ? `${s.set}/${s.at}` : "auto"; };
