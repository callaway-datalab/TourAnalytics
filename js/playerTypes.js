// (update 1135) Player types by the shape of the Skill Shape chart only, not how good a player is: each part of the game's tour
// percentile (off the tee, approach, around the green, putting) compared with the player's own other parts.
// Checked in order: Balanced (all four within 20 points), a Heavy part (15+ above the next best), a Light part (15+ below the
// next worst) (update 1183: either only when that gap is at least the gap between their top two and bottom two parts), a Mixed pair (any two parts averaging 15+ above the other two; update 1146); a shape that fits none goes to the closest-shaped type (update 1150; it was Mixed).
export const AX = ["OTT", "APP", "ARG", "PUTT"];
export const TYPES = [
  { id: "bal", n: "Balanced", c: "#8e8e93", s: { OTT: 60, APP: 60, ARG: 60, PUTT: 60 }, rule: "All four within 20 percentile points of each other" },
  { id: "hOTT", n: "Tee Heavy", c: "#ff9f0a", s: { OTT: 88, APP: 52, ARG: 52, PUTT: 52 }, rule: "Off the tee 15+ points above their next-best part, and the biggest gap in their shape" },
  { id: "hAPP", n: "Approach Heavy", c: "#30d158", s: { OTT: 52, APP: 88, ARG: 52, PUTT: 52 }, rule: "Approach 15+ points above their next-best part, and the biggest gap in their shape" },
  { id: "hARG", n: "Around-Green Heavy", c: "#bf5af2", s: { OTT: 52, APP: 52, ARG: 88, PUTT: 52 }, rule: "Around the green 15+ points above their next-best part, and the biggest gap in their shape" },
  { id: "hPUTT", n: "Putting Heavy", c: "#64d2ff", s: { OTT: 52, APP: 52, ARG: 52, PUTT: 88 }, rule: "Putting 15+ points above their next-best part, and the biggest gap in their shape" },
  { id: "lOTT", n: "Tee Light", c: "#8a5608", s: { OTT: 30, APP: 72, ARG: 72, PUTT: 72 }, rule: "Off the tee 15+ points below their next-worst part, and the biggest gap in their shape" },
  { id: "lAPP", n: "Approach Light", c: "#1b7a33", s: { OTT: 72, APP: 30, ARG: 72, PUTT: 72 }, rule: "Approach 15+ points below their next-worst part, and the biggest gap in their shape" },
  { id: "lARG", n: "Around-Green Light", c: "#6c3290", s: { OTT: 72, APP: 72, ARG: 30, PUTT: 72 }, rule: "Around the green 15+ points below their next-worst part, and the biggest gap in their shape" },
  { id: "lPUTT", n: "Putting Light", c: "#2f7591", s: { OTT: 72, APP: 72, ARG: 72, PUTT: 30 }, rule: "Putting 15+ points below their next-worst part, and the biggest gap in their shape" },
  { id: "lg", n: "Mixed (OTT & APP)", c: "#5b8def", s: { OTT: 80, APP: 80, ARG: 42, PUTT: 42 }, rule: "Off the tee and approach average 15+ points above around the green and putting" },
  { id: "mOTTARG", n: "Mixed (OTT & ARG)", c: "#ffd60a", s: { OTT: 80, APP: 42, ARG: 80, PUTT: 42 }, rule: "Off the tee and around the green average 15+ points above approach and putting" },
  { id: "mOTTPUTT", n: "Mixed (OTT & PUTT)", c: "#ff453a", s: { OTT: 80, APP: 42, ARG: 42, PUTT: 80 }, rule: "Off the tee and putting average 15+ points above approach and around the green" },
  { id: "mAPPARG", n: "Mixed (APP & ARG)", c: "#ac8e68", s: { OTT: 42, APP: 80, ARG: 80, PUTT: 42 }, rule: "Approach and around the green average 15+ points above off the tee and putting" },
  { id: "mAPPPUTT", n: "Mixed (APP & PUTT)", c: "#0a84ff", s: { OTT: 42, APP: 80, ARG: 42, PUTT: 80 }, rule: "Approach and putting average 15+ points above off the tee and around the green" },
  { id: "sg", n: "Mixed (ARG & PUTT)", c: "#ff6b9a", s: { OTT: 42, APP: 42, ARG: 80, PUTT: 80 }, rule: "Around the green and putting average 15+ points above off the tee and approach" }, /* (update 1146: every pair of parts, after the Heavy and Light types; lg and sg were Long- and Short-Game Heavy) */
];
export const typeById = (id) => TYPES.find((t) => t.id === id);
/* shape only: each part minus the player's own average, so the level drops out */
const ctr = (P) => { const m = AX.reduce((t, a) => t + P[a], 0) / 4; return Object.fromEntries(AX.map((a) => [a, P[a] - m])); };
/** how close two shapes are, 0–100 (the level ignored) */
export const shapeFit = (P, s) => { const a = ctr(P), b = ctr(s); return Math.round(100 - AX.reduce((t, x) => t + Math.abs(a[x] - b[x]), 0) / 4); };
/** P: { OTT, APP, ARG, PUTT } as tour percentiles (0–100) → a type id */
export function typeOf(P) {
  const o = [...AX].sort((a, b) => P[b] - P[a]), long = (P.OTT + P.APP) / 2, short = (P.ARG + P.PUTT) / 2;
  if (P[o[0]] - P[o[3]] <= 20) return "bal";
  /* (update 1183) a Heavy or Light part only when its gap is at least the gap between the top two and bottom two: a 90 / 97 / 38 / 20
     player (two strong, two weak) is a Mixed pair, not Approach Light because approach is 18 under around the green */
  const gH = P[o[0]] - P[o[1]], gM = P[o[1]] - P[o[2]], gL = P[o[2]] - P[o[3]];
  if (gH >= 15 && gH >= gM) return `h${o[0]}`;
  if (gL >= 15 && gL >= gM) return `l${o[3]}`;
  /* (update 1146) the pair of parts furthest above the other two, 15+ points: any of the six pairs */
  const best = [["OTT", "APP"], ["OTT", "ARG"], ["OTT", "PUTT"]].map(([a, b]) => { const r = AX.filter((x) => x !== a && x !== b), g = (P[a] + P[b]) / 2 - (P[r[0]] + P[r[1]]) / 2; return g >= 0 ? { p: [a, b], g } : { p: r, g: -g }; }).sort((x, y) => y.g - x.g)[0];
  if (best.g >= 15) { const k = best.p.join(""); return k === "OTTAPP" ? "lg" : k === "ARGPUTT" ? "sg" : `m${k}`; }
  void long; void short;
  /* (update 1150) no plain "Mixed" box: a shape that fits no rule goes to the type whose example shape it's closest to */
  return TYPES.filter((t) => t.id !== "bal").map((t) => [t.id, shapeFit(P, t.s)]).sort((x, y) => y[1] - x[1])[0][0];
}
/** a small square chart as SVG markup, like Home's Skill Shape: off the tee top left, approach top right, around the green
 * bottom left, putting bottom right; a percentile p sits p/100 of the way out. cls: "on" lights it */
export function shapeSVG(P, { R = 24, on = false } = {}) {
  const W = 2 * R + 6, c = W / 2, D = { OTT: [-1, -1], APP: [1, -1], ARG: [-1, 1], PUTT: [1, 1] };
  const pt = (a, f) => `${(c + D[a][0] * R * f).toFixed(1)},${(c + D[a][1] * R * f).toFixed(1)}`;
  const ring = (f) => `<rect x="${(c - R * f).toFixed(1)}" y="${(c - R * f).toFixed(1)}" width="${(2 * R * f).toFixed(1)}" height="${(2 * R * f).toFixed(1)}" class="pt-ring"/>`;
  const poly = ["OTT", "APP", "PUTT", "ARG"].map((a) => pt(a, Math.max(0.04, Math.min(1, (P[a] ?? 0) / 100)))).join(" ");
  return `<svg viewBox="0 0 ${W} ${W}" width="${W}" height="${W}" class="pt-svg${on ? " on" : ""}" aria-hidden="true">${[0.25, 0.5, 0.75, 1].map(ring).join("")}${AX.map((a) => `<line x1="${c}" y1="${c}" x2="${pt(a, 1).split(",")[0]}" y2="${pt(a, 1).split(",")[1]}" class="pt-ax"/>`).join("")}<polygon points="${poly}" class="pt-shape"/>${on ? AX.map((a) => { const [x, y] = pt(a, Math.max(0.04, Math.min(1, (P[a] ?? 0) / 100))).split(","); return `<circle cx="${x}" cy="${y}" r="2.6" class="pt-dot"/>`; }).join("") : ""}</svg>`;
}
