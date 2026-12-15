// (update 1475) Player types: a level and the parts of the game they're strong in ("tools").
// Level, from their SG: Total rank among the qualified players: Elite (top 10%), Established (top half), Developing (the rest).
// A tool: a part of the game in the tour's top 30% (tour percentile 70+). Checked in order: Complete Player (all four tools), a
// Specialist (one part in the top 10% and 15+ points above every other part), All But (three tools), a pair (two tools), -Led
// (one tool), Grinder (none). (update 1135-1183: types were by shape only: Balanced, Heavy, Light, Mixed pairs.)
export const AX = ["OTT", "APP", "ARG", "PUTT"];
export const TOOL = 70, STAND = 90, STAND_GAP = 15;
const S = (OTT, APP, ARG, PUTT) => ({ OTT, APP, ARG, PUTT });
/* the part names in the type names and the tools line */
export const PART = { OTT: "driver", APP: "irons", ARG: "short game", PUTT: "putter" };
const PAIR = { OTTAPP: ["Ball Striker", "#5b8def"], ARGPUTT: ["Short Game & Putter", "#ff6b9a"], OTTPUTT: ["Driver & Putter", "#ff453a"], OTTARG: ["Driver & Short Game", "#ffd60a"], APPARG: ["Irons & Short Game", "#ac8e68"], APPPUTT: ["Irons & Putter", "#0a84ff"] };
const FULL = { OTT: "off the tee", APP: "approach", ARG: "around the green", PUTT: "putting" };
const COL = { OTT: "#ff9f0a", APP: "#30d158", ARG: "#bf5af2", PUTT: "#64d2ff" };
const DARK = { OTT: "#8a5608", APP: "#1b7a33", ARG: "#6c3290", PUTT: "#2f7591" };
const ex = (hi, lo, on) => S(...AX.map((a) => (on.includes(a) ? hi : lo)));
export const GROUPS = [
  { id: "top", n: "The top tier" },
  { id: "three", n: "Three tools" },
  { id: "two", n: "Two tools" },
  { id: "one", n: "One tool or none" },
];
export const TYPES = [
  { id: "complete", g: "top", n: "Complete Player", c: "#e3b866", s: S(85, 85, 85, 85), rule: "Top 30% on tour in all four parts of the game" },
  ...[["OTT", "Driving Specialist"], ["APP", "Approach Specialist"], ["ARG", "Short-Game Specialist"], ["PUTT", "Putting Specialist"]].map(([a, n]) => ({ id: `sp${a}`, g: "top", n, c: COL[a], s: ex(95, 55, [a]), rule: `${FULL[a][0].toUpperCase()}${FULL[a].slice(1)} in the tour's top 10%, and 15+ percentile points above every other part of their game` })),
  ...AX.map((a) => ({ id: `ab${a}`, g: "three", n: `All But the ${PART[a] === "irons" ? "Irons" : PART[a] === "short game" ? "Short Game" : PART[a] === "driver" ? "Driver" : "Putter"}`, c: DARK[a], s: ex(82, 40, AX.filter((x) => x !== a)), rule: `Top 30% on tour in three parts of the game; not ${FULL[a]}` })),
  ...Object.entries(PAIR).map(([k, [n, c]]) => { const on = AX.filter((a) => k.includes(a)); return { id: `p${k}`, g: "two", n, c, s: ex(82, 40, on), rule: `Top 30% on tour in ${FULL[on[0]]} and ${FULL[on[1]]}, and not the other two` }; }),
  ...[["OTT", "Driving-Led"], ["APP", "Approach-Led"], ["ARG", "Short-Game-Led"], ["PUTT", "Putting-Led"]].map(([a, n]) => ({ id: `ld${a}`, g: "one", n, c: COL[a], s: ex(78, 42, [a]), rule: `Top 30% on tour in ${FULL[a]} only` })),
  { id: "grinder", g: "one", n: "Grinder", c: "#8e8e93", s: S(45, 45, 45, 45), rule: "No part of the game in the tour's top 30%" },
];
export const typeById = (id) => TYPES.find((t) => t.id === id);
/* shape only: each part minus the player's own average, so the level drops out */
const ctr = (P) => { const m = AX.reduce((t, a) => t + P[a], 0) / 4; return Object.fromEntries(AX.map((a) => [a, P[a] - m])); };
/** how close two shapes are, 0–100 (the level ignored) */
export const shapeFit = (P, s) => { const a = ctr(P), b = ctr(s); return Math.round(100 - AX.reduce((t, x) => t + Math.abs(a[x] - b[x]), 0) / 4); };
/** the parts of the game in the tour's top 30%, in AX order */
export const toolsOf = (P) => AX.filter((a) => P[a] >= TOOL);
/** P: { OTT, APP, ARG, PUTT } as tour percentiles (0–100) → a type id */
export function typeOf(P) {
  const t = toolsOf(P);
  if (t.length === 4) return "complete";
  const o = [...AX].sort((a, b) => P[b] - P[a]);
  if (P[o[0]] >= STAND && P[o[0]] - P[o[1]] >= STAND_GAP) return `sp${o[0]}`;
  if (t.length === 3) return `ab${AX.find((a) => !t.includes(a))}`;
  if (t.length === 2) return `p${t.join("")}`;
  if (t.length === 1) return `ld${t[0]}`;
  return "grinder";
}
/** the small line under a type: how many tools, and which ("3 tools · all but the short game") */
export function toolsLine(P) {
  const t = toolsOf(P), n = t.length;
  if (n === 4) return "4 tools · top 30% in every part";
  if (n === 3) return `3 tools · all but the ${PART[AX.find((a) => !t.includes(a))]}`;
  if (n === 2) return `2 tools · ${PART[t[0]]} & ${PART[t[1]]}`;
  if (n === 1) return `1 tool · ${PART[t[0]]}`;
  return "no tools in the top 30%";
}
/* (update 1475) the level, by SG: Total rank among the qualified players */
export const LEVELS = ["Elite", "Established", "Developing"];
export function levelOf(rank, of) {
  if (!rank || !of) return null;
  if (rank <= Math.max(1, Math.ceil(of * 0.1))) return "Elite";
  return rank <= Math.ceil(of / 2) ? "Established" : "Developing";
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
