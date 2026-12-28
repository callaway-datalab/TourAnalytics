// (update 1665) The putting distances the stats data uses (now "<3 ft", then a band for each foot up to 10, then the
// longer ones), learned from the data as it loads and kept on the device, so a putt entered in Data Entry lands in
// the same band as the tour's and can be ranked against it.
const KEY = "ta.puttBands";
let bands = (() => { try { const a = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } })();
const nums = (s) => (String(s).match(/\d+(?:\.\d+)?/g) || []).map(Number);
const lo = (s) => { const t = String(s).trim(), n = nums(t); return !n.length ? 1e9 : /^</.test(t) ? -1 : n[0]; };
/* the top of a band: "<3 ft" 3 (not in it), "3-4 ft" 4 (not in it), "4 ft" 4 (in it: the foot up to 4), ">25 ft" or "25+ ft" none */
const top = (s) => { const t = String(s).trim(), n = nums(t); if (!n.length || /^>|\+/.test(t)) return { v: Infinity, inc: true };
  return /^</.test(t) ? { v: n[0], inc: false } : n.length > 1 ? { v: n[1], inc: false } : { v: n[0], inc: true }; };
/** Note the putting bands one stats file uses (its labels, as they are). */
export function notePuttBands(labels) {
  const ls = [...new Set([...labels].map((x) => String(x).trim()).filter((x) => /ft/i.test(x) && nums(x).length))];
  if (!ls.length) return;
  ls.sort((a, b) => lo(a) - lo(b) || top(a).v - top(b).v);
  if (ls.join("|") === bands.join("|")) return;
  bands = ls; try { localStorage.setItem(KEY, JSON.stringify(ls)); } catch { /* private mode */ }
}
/** The data's band for a putt from d feet, or null while no stats file has been seen. */
export function puttBand(d) {
  if (!bands.length) return null;
  /* a foot each ("4 ft" is 3.01 to 4.00): then "<3 ft" takes 3.00 too */
  const feet = bands.some((b) => /^\d+(?:\.\d+)?\s*ft$/i.test(String(b).trim()));
  for (const b of bands) { const t = top(b), inc = t.inc || (feet && /^</.test(String(b).trim())); if (inc ? d <= t.v : d < t.v) return b; }
  return bands[bands.length - 1];
}
