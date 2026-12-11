// (update 1398) One tie rule for every rank on the site: players whose values SHOW the same share a rank (two on +1.38
// are both 4th; the next is 6th). "Shown" is the number as the page prints it: strokes gained to two places unless a
// page passes its own formatter (a stat's own decimals, a percentage, yards).

/** a strokes-gained value as shown: two places */
export const shown2 = (v) => (v == null || !Number.isFinite(v) ? "" : (Math.round(v * 100) / 100).toFixed(2));

/** the rank of v among vals (v itself may be in vals or not): 1 + how many are better AND show differently */
export function tieRank(vals, v, { higher = true, shown = shown2 } = {}) {
  if (v == null || !Number.isFinite(v)) return null;
  const k = shown(v); let n = 0;
  for (const x of vals) if (x != null && Number.isFinite(x) && (higher ? x > v : x < v) && shown(x) !== k) n++;
  return 1 + n;
}

/** in a list already sorted best first: the shared rank of the item at index i (value read with get) */
export function tieAt(list, i, get = (x) => x, shown = shown2) {
  if (i == null || i < 0) return null;
  while (i > 0 && shown(get(list[i - 1])) === shown(get(list[i]))) i--;
  return i + 1;
}

/** every item of a sorted list (best first) given its shared rank: sets item[key] (default "rank") */
export function tieRanks(list, get = (x) => x, { shown = shown2, key = "rank" } = {}) {
  list.forEach((x, i) => { x[key] = i && shown(get(list[i - 1])) === shown(get(x)) ? list[i - 1][key] : i + 1; });
  return list;
}
