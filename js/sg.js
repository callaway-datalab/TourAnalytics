import { tieRanks } from "./rankTie.js";
import { notePuttBands } from "./puttBands.js"; // (update 1665) // (update 1398: one tie rule for every rank)
// Strokes-gained analysis for shot-level data (one row per shot), used by Data → Analyze.
// Column names are matched loosely (case, spaces and underscores ignored) so files from different
// sources work without renaming. Anything missing just hides the charts that need it.

export const CATEGORIES = [
  ["OTT", "Off-the-Tee"],
  ["APP", "Approach"],
  ["ARG", "Around-the-Green"],
  ["PUTT", "Putting"],
];

const ALIASES = {
  // The stats file: player / playerID / year / date / tour / tournament / round / category / distance / lie /
  // stat type / stat value / attempts. "stat type" is "strokes gained" (value per attempt) or a round stat
  // such as "driving distance" or "hit fwy %". Tours other than the PGA TOUR have "null" distance and lie.
  statType: ["stattype", "statname", "metric", "stat"],
  successes: ["successes", "success"],
  statValue: ["statvalue", "statval", "metricvalue"],
  tour: ["tour", "tourname", "league"],
  birth: ["birthdate", "birthdata", "dob", "dateofbirth", "birthday", "born", "playerbirthdate"], // (update 396: for the forecaster's age; blank is fine)
  category: ["category", "shotcategory", "sgcategory", "shottype"],
  sg: ["cdsg", "sg", "strokesgained", "sgshot", "sgvalue", "sgtotal"],
  // Aggregated files: strokes gained per attempt, times the number of attempts in that row.
  sgPerAttempt: ["strokesgainedattempt", "strokesgainedperattempt", "sgattempt", "sgperattempt", "sgpershot"],
  attempts: ["attempts", "shots", "numshots", "shotcount"],
  date: ["date", "rounddate", "eventdate"],
  year: ["year", "season"],
  event: ["tournament", "event", "eventname", "tournamentname"],
  course: ["course", "coursename", "venue", "golfcourse"], // (update 160)
  round: ["playerrndname", "roundid", "round", "roundnumber", "rnd"],
  hole: ["hole", "holenumber"],
  distanceRange: ["distancerange", "distancebucket", "distance"],
  lie: ["lie", "startlie"],
  dogleg: ["dogleg"],
  pin: ["pinlocation", "pin", "pinposition"],
  puttBreak: ["putttotalbreak", "puttbreak", "break", "greenbreak"],
  puttMiss: ["puttmisstype", "puttmiss", "puttmissdirection"], // (update 1665) how a putt missed: Short, Long, High Side, Low Side
  missDir: ["fwymissdirection", "missdirection", "fairwaymiss"],
  hitFwy: ["hitfwy", "fairwayhit", "hitfairway"],
  dispersion: ["dispersionleave", "lateralleave", "leftright"],
  distLeave: ["distanceleave", "longshort", "depthleave"],
  proximity: ["endproximity", "proximity", "proximityft", "leave"],
  onGreen: ["endongreen", "hitgreen", "gir", "ongreen"],
  holeOut: ["holeout", "holed", "made"],
  upDown: ["upanddown", "updown", "scrambling"],
  driveDist: ["drivedistance", "drivingdistance", "carrydistance", "totaldistance"],
  startDist: ["startdistance", "distancetopin", "puttlength", "shotdistance"],
  headSpeed: ["headspeed", "clubspeed", "clubheadspeed"],
  ballSpeed: ["ballspeed"],
  smash: ["smashfactor", "smash"],
  launch: ["launchangle", "launch"],
  spin: ["backspin", "spinrate", "spin"],
  club: ["club", "clubused", "clubname"],
  // (update 191) the equipment on each shot: the club's type, brand and model, and the ball's brand and model
  clubType: ["clubtype", "clubcategory", "clubgroup"],
  clubBrand: ["clubbrand", "brand", "manufacturer", "clubmake", "clubmanufacturer"],
  clubModel: ["clubmodel", "model", "productmodel"],
  ballBrand: ["ballbrand", "ballmake", "ballmanufacturer"],
  ballModel: ["ballmodel", "ball", "balltype"],
};

// (update 210) every product seen in the data: "Driver|Callaway Elyte" (or "Ball|Titleist Pro V1") -> { kind, brand, model }
const GEAR = new Map();
export const gearInfo = (v) => GEAR.get(v) || (() => { const [kind, ...r] = String(v).split("|"); const name = r.join("|"); const sp = name.indexOf(" "); return { kind, brand: sp > 0 ? name.slice(0, sp) : name, model: sp > 0 ? name.slice(sp + 1) : "" }; })();
const KIND_SHORT = { Driver: "Driver", "Non-Driver": "Non-Driver", "Non-Driver Iron": "Non-Driver Irons", "Fairway Wood": "Fairway", Hybrid: "Hybrid", Iron: "Irons", Wedge: "Wedges", Putter: "Putter", Ball: "Ball", Other: "Club" };
/** "Callaway Elyte (Driver)" */
export const gearLabel = (v) => { const g = gearInfo(v); return `${g.brand} ${g.model}`.trim() + ` (${KIND_SHORT[g.kind] || g.kind})`; };
/** The products (club models and balls) on some shots: [{ value, label, kind, brand, model, shots, rounds }] */
export function gearList(rounds) {
  const m = new Map();
  for (const rd of rounds) { const seen = new Set(); for (const s of rd.shots) for (const v of [s.gear, s.ball ? `Ball|${s.ball}` : null]) { if (!v) continue; const o = m.get(v) || m.set(v, { value: v, ...gearInfo(v), label: gearLabel(v), shots: 0, rounds: 0, sg: 0 }).get(v); o.shots += s.w || 1; o.sg += s.sg || 0; if (!seen.has(v)) { seen.add(v); o.rounds++; } } }
  return [...m.values()];
}
// A club's bag group from its name ("Driver", "3w"/"3 Wood", "4H"/"4 Hybrid", "7i"/"7 Iron", "56°"/"SW"…).
export function clubGroup(name) {
  const s = String(name).toLowerCase().replace(/\s+/g, "");
  if (/driver|^1w$/.test(s)) return "Driver";
  if (/putter/.test(s)) return "Putter";
  if (/^\d+w$|wood/.test(s)) return "Fairway Wood";
  if (/^\d+h$|hybrid|rescue/.test(s)) return "Hybrid";
  if (/wedge|^(gw|sw|lw|aw|uw)$|°|deg/.test(s)) return "Wedge";
  if (/^\d+i$|iron|^pw$/.test(s)) return "Iron";
  return "Other";
}

// Clubs in bag order: driver, woods, hybrids, irons, wedges, putter.
const clubOrder = (s) => {
  const n = parseFloat(String(s).replace(/[^\d.]/g, "")) || 0;
  return /^driver/i.test(s) ? n / 100 : /^\d+w$/i.test(s) ? 1 + n / 100 : /^\d+H$/.test(s) ? 2 + n / 100 : /^\d+i$/i.test(s) ? 3 + n / 100
    : /^PW$/i.test(s) ? 3.98 : /^AW$/i.test(s) ? 3.99 : /wedge/i.test(s) ? 4 + n / 1000 : /putter/i.test(s) ? 5 : 6;
};
const LIE_ORDER = ["teebox", "tee", "fairway", "firstcut", "rough", "bunker", "sand", "recovery", "fringe", "green"];
const squash = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Map our field names to column indexes in this file. */
export function detectColumns(columns) {
  const names = columns.map((c) => squash(typeof c === "string" ? c : c.name));
  const idx = {};
  for (const [field, aliases] of Object.entries(ALIASES)) {
    const i = aliases.map((a) => names.indexOf(a)).find((n) => n >= 0);
    if (i !== undefined) idx[field] = i;
  }
  return idx;
}

/** Can this file drive the strokes-gained view? */
export const isShotData = (idx) => (idx.statType !== undefined && idx.statValue !== undefined) || (idx.category !== undefined && (idx.sg !== undefined || idx.sgPerAttempt !== undefined));

/** A round stat's key from its "stat type" (driving distance → drive, hit fwy % → fwy …); null = strokes gained. */
const SG_TYPES = ["strokesgained", "sg", "strokesgainedattempt", "strokesgainedperattempt", "sgperattempt"];
const STAT_TYPES = {
  drive: ["drivingdistance", "drivedistance", "avgdrivingdistance", "driving", "drivingdistanceyds"],
  ballSpeed: ["ballspeed", "ballspeedmph", "driverballspeed", "avgballspeed", "ballspeeddriver"], // (update 402)
  // (update 1352) launch numbers off the tee
  backSpin: ["backspin", "backspinrpm", "spinrate", "spin", "spinrpm", "avgbackspin"],
  launchAngle: ["launchangle", "launch", "launchangledeg", "verticallaunch", "vla", "avglaunchangle"],
  sideAngle: ["sideangle", "sideangledeg", "horizontallaunch", "launchdirection", "hla", "sidelaunch"],
  apex: ["apex", "apexheight", "maxheight", "apexft", "apexyds", "avgapex"],
  fwy: ["hitfwy", "hitfairway", "fairwayshit", "fairwayhit", "fwy", "fwyhit", "drivingaccuracy", "fairways"],
  gir: ["gir", "greensinregulation", "hitgir", "girpct"],
  hitGreen: ["hitgreen", "greenshit", "hitgreenpct"],
  putts: ["puttsperround", "putts", "puttsround", "puttsrd"],
  scoring: ["scoringaverage", "scoringavg", "score", "scoring"],
  threePutt: ["3puttavoidance", "threeputtavoidance", "3putt", "threeputt"],
  ud: ["updown", "upanddown", "updownpct", "scrambling"],
  birdie: ["birdiepct", "birdie", "birdiepercentage", "birdies"],
  bogey: ["bogeyavoidance", "bogey"],
  prox: ["proximity", "approachproximity", "proximityft", "proximitytohole", "avgproximity"],
  make: ["make", "makepct", "puttsmade", "makepercentage", "puttmake", "madeputt", "madeputtpct", "madeputts", "puttmade"],
  scramble: [],
  parOrBetter: ["parorbetter", "parorbetterpct"],
  par3: ["par3scoringavg", "par3scoringaverage", "par3scoring", "par3avg", "par3average", "par3scoringavgstrokes"],
  par4: ["par4scoringavg", "par4scoringaverage", "par4scoring", "par4avg", "par4average", "par4scoringavgstrokes"],
  par5: ["par5scoringavg", "par5scoringaverage", "par5scoring", "par5avg", "par5average", "par5scoringavgstrokes"],
  pinHigh: ["pinhigh", "pinhighpct"],
  onLine: ["online", "onlinepct"],
  goodLag: ["goodlag", "goodlagpct", "lag"],
  eagles: ["eaglesround", "eaglesperround"],
  birdiesRd: ["birdiesround", "birdiesperround"],
  parsRd: ["parsround", "parsperround"],
  bogeysRd: ["bogeysround", "bogeysperround"],
  dblBogeysRd: ["dblbogeysround", "doublebogeysround", "dblbogeysperround", "doublebogeysperround", "doublebogeyorworseround"],
  owgr: ["owgr", "worldranking"],
};
// ("up & down" and "scrambling" mean the same thing in most files, so a "scrambling" stat type stays with Up & Down)

/**
 * Every stat the Stats page can show, in the order the Stat Type dropdown lists them. A stat only appears
 * when the loaded data has it. pct: a percentage; higher: true = more is better, false = less is better,
 * null = neither (ranked highest first, no better / worse colouring). help: what it means, under the dropdown.
 */
export const STAT_DEFS = {
  sg: { label: "Strokes Gained", higher: true, dp: 2, help: "Per round." } /* (update 1132: was "Strokes gained against the baseline, per round.") */,
  scoring: { label: "Scoring Avg", higher: false, dp: 2, help: "Strokes per 18 holes. Lower is better." },
  par3: { label: "Par 3 Scoring Avg", higher: false, dp: 2, help: "Average score on par 3s. Lower is better." },
  par4: { label: "Par 4 Scoring Avg", higher: false, dp: 2, help: "Average score on par 4s. Lower is better." },
  par5: { label: "Par 5 Scoring Avg", higher: false, dp: 2, help: "Average score on par 5s. Lower is better." },
  eagles: { label: "Eagles / Round", higher: true, dp: 2, help: "Eagles (or better) per round." },
  birdiesRd: { label: "Birdies / Round", higher: true, dp: 2, help: "Birdies per round." },
  parsRd: { label: "Pars / Round", higher: true, dp: 2, help: "Pars per round. Higher is better." }, // (update 1355: ranked, more is better)
  bogeysRd: { label: "Bogeys / Round", higher: false, dp: 2, help: "Bogeys per round. Lower is better." },
  dblBogeysRd: { label: "Double Bogeys / Round", higher: false, dp: 2, help: "Double bogeys (or worse, as the data file counts them) per round. Lower is better." },
  birdie: { label: "Birdie %", pct: true, higher: true, help: "Holes played in birdie or better." },
  parOrBetter: { label: "Par or Better %", pct: true, higher: true, help: "Holes played in par or better." },
  bogey: { label: "Bogey Avoidance", pct: true, higher: false, help: "Holes with bogey or worse, as a percentage (the PGA TOUR measure). Lower is better." },
  gir: { label: "GIR % (Par 4/5)", pct: true, higher: true, help: "Greens hit in regulation." },
  scramble: { label: "Scrambling %", pct: true, higher: true, help: "Missed the green in regulation and still made par or better." },
  putts: { label: "Putts / Round", higher: false, dp: 2, help: "Putts per 18 holes. Lower is better." },
  fwy: { label: "Hit Fairway %", pct: true, higher: true, help: "Tee shots on par 4s and 5s that finished in the fairway." },
  drive: { label: "Driving Distance", unit: " yds", dp: 1, higher: true, help: "Average tee shot distance in yards." },
  ballSpeed: { label: "Ball Speed", unit: " mph", dp: 1, higher: true, help: "Average ball speed on tee shots with the driver, in mph. Faster is better." }, // (update 402)
  // (update 1352) off the tee, from the launch monitor numbers in the data; none is better or worse on its own
  backSpin: { label: "Back Spin", unit: " rpm", dp: 0, higher: null, help: "Average back spin on tee shots, in rpm." },
  launchAngle: { label: "Launch Angle", unit: "\u00b0", dp: 1, higher: null, help: "Average launch angle on tee shots, in degrees up from the ground." },
  sideAngle: { label: "Side Angle", unit: "\u00b0", dp: 1, higher: null, help: "Average side angle on tee shots, in degrees (left of the target negative, right positive, as the data records it)." },
  apex: { label: "Apex", unit: " ft", dp: 1, higher: null, help: "Average apex (the highest point of the ball's flight) on tee shots, in feet." },
  foulBalls: { label: "Foul Ball %", pct: true, higher: false, dp: 1, help: "Foul balls off the tee (left and right together) out of every tee shot. Lower is better." }, // (update 1407: a %, the total under the name) // (update 1403: the data's Foul Ball Left / Right counts, as one)
  hitGreen: { label: "Hit Green %", pct: true, higher: true, help: "Approach and around-the-green shots that finished on the green (or in the hole)." },
  pinHigh: { label: "Pin-High %", pct: true, higher: true, help: "Shots that finished pin high: within 10 ft short or long of the hole." },
  onLine: { label: "On-Line %", pct: true, higher: true, help: "Shots that finished on line: within 10 ft left or right of the hole." },
  prox: { label: "Proximity", unit: " ft", dp: 1, higher: false, help: "Average distance from the hole, in feet, for shots that finished on the green (holed = 0). Lower is better." },
  ud: { label: "Up & Down %", pct: true, higher: true, help: "From the first shot around the green, holed out in two strokes or fewer." },
  make: { label: "Made Putt %", pct: true, higher: true, help: "Putts holed." },
  goodLag: { label: "Good Lag %", pct: true, higher: true, help: "Long putts left close enough for an easy next putt, as the data file counts them." },
  threePutt: { label: "3-Putt Avoidance", pct: true, higher: false, help: "Holes with three or more putts, as a percentage (the PGA TOUR measure). Lower is better." },
  owgr: { label: "OWGR", higher: false, dp: 0, help: "Official World Golf Ranking. Lower is better." },
};
const STAT_ORDER = Object.keys(STAT_DEFS);
const xLabels = new Map(); // "x:<squashed>" -> the stat type as written in the file, for stats we don't know
/* (update 1404) A percentage written as a fraction (0.62) is made 62. Per group (a player's stat on one tour): when at least
   more than half of its non-zero values are 1 or under, it's written as fractions, and each value of 1 or under is ×100. (It needed
   every value at 1 or under, so a single row above 1, one already written as a percentage, left all of that player's
   others as fractions: Pin-High 0.3% beside the field's 21%.) items: [{ g: group, x }]; get / set read and write a value. */
export function fixFractions(items, get, set) {
  const n = new Map();
  for (const { g, x } of items) { const v = get(x); if (!Number.isFinite(v) || v === 0) continue; const c = n.get(g) || [0, 0]; c[0]++; if (Math.abs(v) <= 1.0001) c[1]++; n.set(g, c); }
  for (const { g, x } of items) { const c = n.get(g); if (!c || c[1] * 2 <= c[0]) continue; const v = get(x); if (Number.isFinite(v) && v !== 0 && Math.abs(v) <= 1.0001) set(x, v * 100); }
}
/** A stat's definition (a stat type we don't know gets its name from the file, with no better / worse). */
export function statDef(key) {
  if (STAT_DEFS[key]) return { key, ...STAT_DEFS[key] };
  const raw = xLabels.get(key) || String(key).replace(/^x:/, "");
  const pct = /%|pct|percent/i.test(raw);
  const label = raw.replace(/\b([a-z])/g, (m) => m.toUpperCase());
  return { key, label, pct, higher: null, dp: 2, help: "From the data file. Higher and lower aren't marked better or worse." };
}
/** Format a stat value (\u2014 for none). */
export function fmtStat(def, v) {
  if (v === null || v === undefined || !Number.isFinite(v)) return "\u2014";
  if (def.key === "sg") return fmtSG(v);
  if (def.pct) return `${(Math.round(v * 10) / 10 || 0).toFixed(1)}%`;
  const dp = def.dp ?? 1, r = Math.round(v * 10 ** dp) / 10 ** dp || 0;
  if (Math.abs(r) >= 1000) return `${r.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp })}${def.unit || ""}`; // (update 1358: 3,048 rpm)
  return `${r.toFixed(dp)}${def.unit || ""}`;
}
/** The stats present in some rounds (prepared or from the field summary), in dropdown order. */
export function statsIn(roundLists) {
  const seen = new Set();
  for (const rounds of roundLists) for (const rd of rounds) {
    if (rd.has) { for (const k of rd.has) seen.add(k); } else if (rd.shots?.length) seen.add("sg");
  }
  return [...STAT_ORDER.filter((k) => seen.has(k)), ...[...seen].filter((k) => !STAT_DEFS[k]).sort()];
}
// Rows repeat the same few values (categories, stat types, lies), so each answer is worked out once per value.
const memo = (fn) => { const m = new Map(); return (v) => { if (m.has(v)) return m.get(v); const r = fn(v); if (m.size < 20000) m.set(v, r); return r; }; };
const statKeyOf = (t) => statKeyMemo(t);
// Names that aren't on the lists above but clearly mean one of these stats: "Scoring Average (Par 3)",
// "Par 3s Scoring Avg", "Par 4 Performance" -> par4; "GIR Percentage", "Greens In Reg %", "GIR % (Par 4/5)" -> gir
// (a par-3-only GIR, "Par 3 GIR %", isn't the par 4 / 5 GIR %, so it keeps its own name)
const looseStatKey = (q) => {
  const par = q.match(/par([345])s?(?!\d)/);
  if (par && /scor|avg|average|perf|strokes/.test(q) && !/gir|greens?inreg|birdie|bogey|eagle|par(or|orbetter)/.test(q)) return `par${par[1]}`;
  if ((/^gir/.test(q) || /gir(pct|percent|percentage)?$/.test(q) || /greens?inreg/.test(q)) && !/par3(?!\d)/.test(q)) return "gir";
  // (update 627) driving distance and fairways by more names: "Driving Distance (Driver)", "Avg Drive", "Fairways Hit %",
  // "Driving Accuracy %", "Fairway %" (not a rank)
  if (!/rank|pos(ition)?$/.test(q)) {
    if (/drivingdist|drivedist|distanceofdrive|^avgdrive|^drivedistance|^drivingdistance/.test(q)) return "drive";
    if (/drivingacc|fairways?hit|hitfairways?|fairways?(pct|percent|percentage)|fwy(hit|pct|percent)/.test(q)) return "fwy";
    // (update 1352) the launch numbers by other names ("Back Spin (rpm)", "Side Angle (deg)", "Apex Height (ft)" …)
    if (/backspin|spinrate/.test(q)) return "backSpin";
    if (/sideangle|sidelaunch|horizontallaunch|launchdirection/.test(q)) return "sideAngle";
    if (/launchangle|verticallaunch/.test(q)) return "launchAngle";
    if (/^apex|apexheight|maxheight/.test(q)) return "apex";
  }
  // (update 478) proximity by any name: "Proximity to Hole (ft)", "Avg Proximity", "Distance to Pin", "Feet from Pin"…
  if (/proxim|^prox|dist(ance)?to(the)?(pin|hole|cup)|(feet|ft)(from|to)(the)?(pin|hole|cup)/.test(q) && !/pct|percent|rank/.test(q)) return "prox";
  return null;
};
const statKeyOfRaw = (t) => { const q = squash(t); if (!q || SG_TYPES.includes(q)) return null; for (const [k, list] of Object.entries(STAT_TYPES)) if (list.includes(q)) return k; const loose = looseStatKey(q); if (loose) return loose; if (!xLabels.has(`x:${q}`)) xLabels.set(`x:${q}`, String(t).trim()); return `x:${q}`; };
const isNullRaw = (v) => v === null || v === undefined || v === "" || ["null", "na", "nan", "none"].includes(squash(v));
const isNullMemo = memo(isNullRaw);
const isNull = (v) => (v === null || v === undefined || v === "" ? true : isNullMemo(v));
const statKeyMemo = memo((t) => statKeyOfRaw(t));

export function normalizeCategory(v) {
  const s = squash(v);
  if (["ott", "offthetee", "tee", "driving", "drive"].includes(s)) return "OTT";
  if (["app", "approach", "approachthegreen", "approachgreen"].includes(s)) return "APP";
  if (["arg", "aroundthegreen", "aroundgreen", "shortgame", "chipping"].includes(s)) return "ARG";
  if (["putt", "putting", "putts"].includes(s)) return "PUTT";
  return null;
}

const catMemo = memo((v) => normalizeCategory(v));
const clubMemo = memo((c) => clubGroup(c));
const num = (v) => (v === null || v === undefined || v === "" || isNaN(Number(v)) ? null : Number(v));
const truthy = (v) => {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "boolean") return v;
  const s = squash(v);
  if (["1", "true", "yes", "y", "hit", "made", "holed"].includes(s)) return true;
  if (["0", "false", "no", "n", "miss", "missed"].includes(s)) return false;
  return null;
};
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
// The number a distance label starts at, for sorting: "<5 ft" comes before "5-10 ft", "30+ ft" after "20-30 ft".
export const distLead = (s) => lead(s); // (update 179: "<5 ft" before "5-10 ft", ">220 yds" after "200-220 yds")
const leadMemo = new Map(); // (update 328: the same few labels, asked about millions of times)
const lead = (s) => { const k = String(s); let v = leadMemo.get(k); if (v === undefined) { v = lead0(k); if (leadMemo.size < 5000) leadMemo.set(k, v); } return v; };
const lead0 = (s) => {
  const t = String(s), m = t.match(/-?\d+(\.\d+)?/);
  if (!m) return Infinity;
  const n = Number(m[0]);
  return /^\s*(<|under|less than|inside)/i.test(t) ? n - 0.5 : /^\s*(>|over|more than)/i.test(t) || new RegExp(`${m[0]}\\s*\\+`).test(t) ? n + 0.5 : n;
};

/** Turn one player's rows into shots grouped by round, oldest round first. */
/** (update 396) A birth date as YYYY-MM-DD, or null (blank, "None", unreadable or not a believable golfer's birth year). */
export function birthOf(v) {
  if (v == null || isNull(v)) return null;
  let s = String(v).trim();
  if (/^\d{8}$/.test(s)) s = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}`;
  if (/^\d+(\.\d+)?$/.test(s) && Number(s) > 20000 && Number(s) < 60000) { const d = new Date(Date.UTC(1899, 11, 30) + Number(s) * 864e5); s = d.toISOString().slice(0, 10); } // (an Excel serial day)
  // "1996-06-21", or written out ("June 21, 1996", "21 Jun 1996", "6/21/1996"): read as that calendar day wherever the
  // computer is (update 397: a written-out date was read at local midnight, a day early east of London)
  let y, mo, da;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) { y = Number(s.slice(0, 4)); mo = Number(s.slice(5, 7)); da = Number(s.slice(8, 10)); }
  else { const d = new Date(s.replace(/\bsept\b/i, "Sep")); if (isNaN(d)) return null; y = d.getFullYear(); mo = d.getMonth() + 1; da = d.getDate(); }
  if (!(mo >= 1 && mo <= 12 && da >= 1 && da <= 31)) return null;
  return y >= 1930 && y <= new Date().getUTCFullYear() - 12 ? `${y}-${String(mo).padStart(2, "0")}-${String(da).padStart(2, "0")}` : null;
}
/** (update 396) A player's birth date from their rounds (the first one given), or null. */
export const birthOfRounds = (rounds) => { for (const rd of rounds || []) if (rd.birth) return rd.birth; return null; };

export function prepare(rows, idx, key = null) { // (update 712) key: the player, for their product edits
  const get = (r, f) => (idx[f] === undefined ? null : r[idx[f]]);
  const shotCols = ["onGreen", "proximity", "upDown", "holeOut", "hitFwy", "missDir", "driveDist"].some((f) => idx[f] !== undefined);
  const rounds = new Map();
  const roundOf = (r) => {
    const date = get(r, "date") ?? "", event = get(r, "event") ?? "", rnd = get(r, "round") ?? "";
    const key = idx.round !== undefined && !isNull(rnd) && isNaN(Number(rnd)) ? String(rnd) : `${date}|${event}|${isNull(rnd) ? "" : rnd}`;
    if (!rounds.has(key)) {
      const d = new Date(date);
      const year = get(r, "year") ?? (isNaN(d) ? "" : d.getFullYear());
      const tour = idx.tour !== undefined && !isNull(get(r, "tour")) ? String(get(r, "tour")) : "";
      const course = idx.course !== undefined && !isNull(get(r, "course")) ? String(get(r, "course")).trim() : "";
      // A row with no round number covers the whole tournament (e.g. Birdies / Round over its rounds): an "event" round.
      const noRound = idx.round !== undefined && isNull(rnd);
      rounds.set(key, { key, date: String(date), event: String(event), roundNo: noRound || isNaN(Number(rnd)) ? "" : String(Number(rnd)), year: String(year ?? ""), tour, ...(course ? { course } : {}), shots: [], ...(noRound ? { eventLevel: true } : {}) });
      const bd = idx.birth !== undefined ? birthOf(get(r, "birth")) : null; // (update 396)
      if (bd) rounds.get(key).birth = bd;
    }
    return rounds.get(key);
  };
  // (update 194) the equipment on a row: the club (or, with no club column, its type), its bag group ("Non-Driver"
  // tee shots kept apart from drivers), the club model ("Iron|Callaway Apex") and the ball. A model counts only
  // when both its brand and model are known (not blank, "None" or "Unknown").
  const known = (v) => (v == null || isNull(v) || /^(unknown|unk|n\/a|-+|\?)$/i.test(String(v).trim()) || String(v).trim() === "" ? null : String(v).trim());
  const equip = (r) => {
    const type = known(get(r, "clubType")), club = known(get(r, "club")) ?? type;
    const src = type || club;
    // (update 1391) a non-driver tee shot with an iron (by its club type, else the tee-shot distance "Non-Driver Irons"):
    // its own kind, so a fairway wood's strokes gained never takes in the irons off the tee
    const ndIron = (t) => /non[\s-]*driver/i.test(t) && /iron/i.test(t);
    // (the shot's own tee-shot distance decides first: a file can name the non-driver club type by its wood on every row)
    const dRange = String(get(r, "distanceRange") ?? ""), dSays = /non[\s-]*driver/i.test(dRange) ? (/iron/i.test(dRange) ? "iron" : /wood|hybrid/i.test(dRange) ? "wood" : null) : null;
    const clubCat = src ? (/non[\s-]*driver/i.test(src) ? ((dSays ? dSays === "iron" : ndIron(src)) ? "Non-Driver Iron" : "Non-Driver") : clubMemo(src)) : null;
    const brand = known(get(r, "clubBrand")), model = known(get(r, "clubModel"));
    const bb = known(get(r, "ballBrand")), bm = known(get(r, "ballModel"));
    const gear = brand && model ? `${clubCat || "Other"}|${brand} ${model}` : null, ball = bb && bm ? `${bb} ${bm}` : null;
    if (gear && !GEAR.has(gear)) GEAR.set(gear, { kind: clubCat || "Other", brand, model });
    if (ball && !GEAR.has(`Ball|${ball}`)) GEAR.set(`Ball|${ball}`, { kind: "Ball", brand: bb, model: bm });
    return { club, clubCat, gear, ball };
  };
  // (update 1325) a putt's break ("Uphill-R2L"), from the puttBreak column: kept on putting rows only
  const brkOf = (r, cat) => { if (idx.puttBreak === undefined || cat !== "PUTT") return null; const v = get(r, "puttBreak"); return v == null || isNull(v) || String(v).trim() === "" ? null : String(v).trim(); };
  /* (update 1665) how a putt missed, from the puttMissType column ("Short", "Long", "High Side", "Low Side"): putting rows only */
  const PM = { short: "Short", long: "Long", highside: "High Side", high: "High Side", amateurside: "Low Side", lowside: "Low Side", low: "Low Side", proside: "High Side" };
  const pmOf = (r, cat) => { if (idx.puttMiss === undefined || cat !== "PUTT") return null; const v = get(r, "puttMiss"); if (v == null || isNull(v)) return null; const t = String(v).trim(); if (!t) return null; return PM[t.toLowerCase().replace(/[^a-z]/g, "")] || t; };
  const hasEquip = ["club", "clubType", "clubBrand", "clubModel", "ballBrand", "ballModel"].some((f) => idx[f] !== undefined);
  for (const r of rows) {
    // the stats file: a round stat (driving distance, hit fwy % …) is kept on its round
    // (any other stat keeps its category, distance and lie, so it can be split the same way as strokes gained)
    let statKey = null;
    if (idx.statType !== undefined) {
      statKey = statKeyOf(get(r, "statType"));
      if (statKey) {
        const aw = idx.attempts !== undefined ? num(get(r, "attempts")) : null;
        let v = num(get(r, "statValue"));
        if (v === null && idx.successes !== undefined) { const sc = num(get(r, "successes")); if (sc !== null && aw) v = sc / aw; } // successes ÷ attempts
        if (v === null) continue;
        const lie = get(r, "lie"), dist = get(r, "distanceRange");
        const rd = roundOf(r);
        const eq = hasEquip ? equip(r) : null;
        const oc = catMemo(get(r, "category")), ob = brkOf(r, oc), opm = pmOf(r, oc);
        (rd.obs ||= []).push({ k: statKey, cat: oc, lie: isNull(lie) ? null : String(lie), dist: isNull(dist) ? null : String(dist), ...(ob ? { brk: ob } : {}), ...(opm ? { pm: opm } : {}),
          v, w: aw !== null && aw > 0 ? aw : 1, file: true, ...(eq?.gear ? { gear: eq.gear } : eq?.clubCat ? { gk: eq.clubCat } : {}), ...(eq?.ball ? { ball: eq.ball } : {}) });
        continue;
      }
    }
    const cat = catMemo(get(r, "category"));
    // One row can stand for several shots ("attempts"); its SG is then per attempt × attempts.
    const w = idx.attempts !== undefined ? num(get(r, "attempts")) : 1;
    const per = idx.statType !== undefined ? num(get(r, "statValue")) : idx.sgPerAttempt !== undefined ? num(get(r, "sgPerAttempt")) : null;
    const sg = per !== null && w !== null ? per * w : num(get(r, "sg"));
    if (!cat || sg === null || w === null || w <= 0) continue;
    const lie = get(r, "lie"), dist = get(r, "distanceRange");
    const eq = hasEquip ? equip(r) : { club: null, clubCat: null, gear: null, ball: null };
    const sb = brkOf(r, cat), spm = pmOf(r, cat);
    const shot = { cat, sg, w, r, lie: isNull(lie) ? null : String(lie), dist: isNull(dist) ? null : String(dist), ...(sb ? { brk: sb } : {}), ...(spm ? { pm: spm } : {}), ...eq, ...(idx.hole !== undefined ? { hole: num(get(r, "hole")) } : {}) }; // (update 514: the hole, for 3-putts by putter)
    const rd = roundOf(r);
    rd.shots.push(shot);
    if (shotCols) shotObs(rd, shot, r, idx);
  }
  const list = [...rounds.values()];
  for (const rd of list) {
    rd.obs ||= [];
    rd.has = new Set(rd.obs.map((o) => o.k));
    if (rd.shots.length) rd.has.add("sg");
  }
  // A percentage written as a fraction (0.62) shows as 62%: per stat, when none of this player's values is above 1.
  // (update 546) per stat and tour: one tour's file can write Hit Fairway % as 0.62 and another's as 62, and a player
  // with both kept their fractions as they were (0.62%)
  /* (update 1404) most of them, not all: see fixFractions() */
  const fItems = []; for (const rd of list) for (const o of rd.obs) if (o.file && statDef(o.k).pct) fItems.push({ g: `${o.k}\u0001${rd.tour || ""}`, x: o });
  if (fItems.length) fixFractions(fItems, (o) => o.v, (o, v) => { o.v = v; });
  if (idx.date !== undefined) list.sort((a, b) => (Date.parse(a.date) || 0) - (Date.parse(b.date) || 0));
  if (hasEquip) fillModels(list);
  if (key) applyProductEdits(key, list);
  /* (update 1665) the data's putting bands, so entered putts are put in the same ones */
  { const pb = new Set(); for (const rd of list) { for (const x of rd.shots) if (x.cat === "PUTT" && x.dist) pb.add(x.dist); for (const o of rd.obs || []) if (o.cat === "PUTT" && o.dist) pb.add(o.dist); } if (pb.size >= 3) notePuttBands(pb); }
  return list;
}
/* (update 712) Product edits (Stats › SG Trends by Product › Edit): a player's product at a tournament put right by hand,
   kept in productEdits/{playerKey} { edits: [{ id, event, year, pk (Driver, Non-Driver, Irons, Wedges, Putters, Balls),
   kinds (its kinds of club), from (the product there before, or null: none recorded), to, label, at, by }] } and applied
   wherever that player's rounds are read (prepare(), the field detail), so they hold through new data. */
const PEDITS = new Map();
export function setProductEdits(map) { PEDITS.clear(); for (const [k, v] of map) if (v?.length) PEDITS.set(k, v); }
export const productEditsOf = (key) => PEDITS.get(key) || [];
export function applyProductEdits(key, rounds) {
  const eds = PEDITS.get(key); if (!eds?.length || !rounds?.length) return;
  const yOf = (rd) => String(rd.year || String(rd.date || "").slice(0, 4));
  const byEv = new Map(); for (const e of eds) { if (e.type === "rename") continue; const k = `${e.event}|${e.year}`; (byEv.get(k) || byEv.set(k, []).get(k)).push(e); }
  const rs = new Map(); for (const rd of rounds) { const k = `${rd.event}|${yOf(rd)}`; if (byEv.has(k)) (rs.get(k) || rs.set(k, []).get(k)).push(rd); }
  for (const [k, list] of rs) for (const e of byEv.get(k)) {
    const ball = e.pk === "Balls", kinds = e.kinds || [];
    const val = (x) => (ball ? (x.ball ? `Ball|${x.ball}` : null) : x.gear || null);
    const put = (x) => { if (ball) x.ball = String(e.to).replace(/^Ball\|/, ""); else x.gear = e.to; };
    const kindOf = (x, isObs) => { const v = val(x); return v ? gearInfo(v).kind : isObs ? null : x.clubCat || null; };
    // the product named before, if it's still there; else (the data changed since) that kind of club at this event
    const hit = e.from != null && list.some((rd) => rd.shots.some((x) => val(x) === e.from));
    const fromKind = e.from ? gearInfo(e.from).kind : null;
    const match = (x, isObs) => {
      if (e.from == null) return !val(x) && !isObs && (ball || kinds.includes(x.clubCat));
      if (hit) return val(x) === e.from;
      const kd = kindOf(x, isObs); return ball ? !!val(x) : kd != null && kd === fromKind;
    };
    for (const rd of list) { for (const x of rd.shots) if (match(x, false)) put(x); for (const o of rd.obs || []) if (val(o) != null && match(o, true)) put(o); }
  }
  // (update 842) a spelling fix: one product renamed at every event ({ type: "rename", from, to }: "Driver|Callaway …" or
  // "Ball|…"), after the tournament changes above, in the order saved
  for (const e of eds) { if (e.type !== "rename" || !e.from || !e.to) continue; const ball = /^Ball\|/.test(e.from);
    for (const rd of rounds) for (const x of [...(rd.shots || []), ...(rd.obs || [])]) {
      if (ball) { if (x.ball && `Ball|${x.ball}` === e.from) x.ball = String(e.to).replace(/^Ball\|/, ""); } else if (x.gear === e.from) x.gear = e.to; } }
}
/**
 * (update 708) A club model left empty in the data ("None"): the model of that kind of club (Driver, Iron …) at the same
 * event (its other rounds), else at the nearest event before it in the same season, else (the first event of a season)
 * the next event that season that has one. Shots and their stats (Driving Distance with that driver …) both.
 */
export function fillModels(list) {
  const yearOf = (rd) => String(rd.year || String(rd.date || "").slice(0, 4));
  const events = [], byKey = new Map();
  for (const rd of list) {
    const k = `${rd.event}|${yearOf(rd)}`, t = Date.parse(rd.date) || 0;
    let e = byKey.get(k); if (!e) { e = { year: yearOf(rd), rounds: [], t }; byKey.set(k, e); events.push(e); }
    e.rounds.push(rd); if (t && (!e.t || t < e.t)) e.t = t;
  }
  events.sort((a, b) => a.t - b.t);
  // a stat's kind of club: kept when it was read (gk), else from its part of the game (tee shots: Driver / Non-Driver; putts)
  const kindOf = (o) => o.gk || (o.cat === "OTT" ? (/non[\s-]*driver/i.test(String(o.dist || "")) ? (/iron/i.test(String(o.dist || "")) ? "Non-Driver Iron" : "Non-Driver") /* (update 1391) */ : /driver/i.test(String(o.dist || "")) ? "Driver" : null) : o.cat === "PUTT" ? "Putter" : null);
  if (!events.some((e) => e.rounds.some((rd) => rd.shots.some((s) => !s.gear && s.clubCat) || (rd.obs || []).some((o) => !o.gear && kindOf(o))))) return;
  for (const e of events) {
    const m = new Map();
    for (const rd of e.rounds) for (const s of rd.shots) if (s.gear && s.clubCat) { const c = m.get(s.clubCat) || m.set(s.clubCat, new Map()).get(s.clubCat); c.set(s.gear, (c.get(s.gear) || 0) + (s.w || 1)); }
    e.models = new Map([...m].map(([k, c]) => [k, [...c].sort((a, b) => b[1] - a[1])[0][0]]));
  }
  events.forEach((e, i) => {
    const memo = new Map();
    const pick = (cat) => {
      if (memo.has(cat)) return memo.get(cat);
      let g = e.models.get(cat) || null;
      for (let j = i - 1; !g && j >= 0; j--) if (events[j].year === e.year) g = events[j].models.get(cat) || null;
      for (let j = i + 1; !g && j < events.length; j++) if (events[j].year === e.year) g = events[j].models.get(cat) || null;
      memo.set(cat, g); return g;
    };
    for (const rd of e.rounds) {
      for (const s of rd.shots) if (!s.gear && s.clubCat) { const g = pick(s.clubCat); if (g) s.gear = g; }
      for (const o of rd.obs || []) if (!o.gear) { const k = kindOf(o); if (k) { const g = pick(k); if (g) o.gear = g; } if (o.gk) delete o.gk; }
    }
  });
}

/** Shot-by-shot files: the per-shot columns (hit green, proximity, up & down, holed, fairway, drive) as stats. */
function shotObs(rd, s, r, idx) {
  const col = (f) => (idx[f] === undefined ? null : r[idx[f]]);
  const add = (k, v) => { if (v !== null && v !== undefined && Number.isFinite(v)) (rd.obs ||= []).push({ k, cat: s.cat, lie: s.lie, dist: s.dist, ...(s.brk ? { brk: s.brk } : {}), v, w: s.w, ...(s.gear ? { gear: s.gear } : s.clubCat ? { gk: s.clubCat } : {}), ...(s.ball ? { ball: s.ball } : {}) }); };
  const holed = truthy(col("holeOut")) === true;
  if (s.cat === "APP" || s.cat === "ARG") {
    const g = truthy(col("onGreen")); if (g !== null) add("hitGreen", g || holed ? 100 : 0);
    const p = num(col("proximity")); if (p !== null && !holed) add("prox", p);
    if (s.cat === "ARG") { const u = truthy(col("upDown")); if (u !== null) add("ud", u ? 100 : 0); }
  }
  if (s.cat === "PUTT") { const h = truthy(col("holeOut")); if (h !== null) add("make", h ? 100 : 0); }
  if (s.cat === "OTT") {
    const f = truthy(col("hitFwy"));
    if (f !== null) add("fwy", f ? 100 : 0);
    else if (idx.missDir !== undefined) { const m = col("missDir"); if (m !== null && m !== "") add("fwy", ["fairway", "hit", "center", "fwy"].includes(squash(m)) ? 100 : 0); }
    add("drive", num(col("driveDist")));
  }
}

/**
 * Rounds for one stat: only rounds that have it. For strokes gained they are the rounds as they are; for any
 * other stat each round's "shots" become that stat's values ({ cat, lie, dist, v, w }), so the same filters
 * (category, lie, distance, year, tournament and so on) work unchanged. Worked out once per rounds list and stat.
 */
const statMemo = new WeakMap();
/** (update 1375) the stats counted a round: a round played counts toward them even with no value for one */
/* (update 1403) the data's foul-ball counts ("x:foulballleft", "x:foulballsright" …) and the one stat made of them */
export const FOUL_BALLS = "foulBalls";
/** (update 1407) Foul balls over tee shots in some (Foul Balls) rounds: { n: foul balls, drives, pct } (pct null with no tee shots) */
export function foulRate(rounds) {
  let n = 0, dr = 0;
  for (const rd of rounds || []) for (const o of rd.shots) { if (o.foul) { if (Number.isFinite(o.v)) n += o.v; } else if (o.drives) dr += o.w || 0; }
  return { n, drives: dr, pct: dr > 0 ? (100 * n) / dr : null }; /* (tee shots and no foul ball: 0%) */
}
export const isFoulKey = (k) => /^x:.*foul.*(left|right)|^x:.*(left|right).*foul/.test(String(k));
export const ROUND_COUNTS = new Set(["eagles", "birdiesRd", "parsRd", "bogeysRd", "dblBogeysRd"]);
/** (update 1375) a round played: one with a score */
export const playedRd = (rd) => !!rd?.has?.has?.("scoring");
/** how many rounds a played round stands for (a whole tournament's row: its score's attempts) */
const playedW = (rd) => { let w = 0; for (const o of rd.obs || []) if (o.k === "scoring" && o.cat == null && (o.dist == null || o.dist === "")) w += o.w || 1; return w || 1; };
const statRoundOf = (rd, key) => ({ ...rd, shots: rd.obs.asStat?.(key)
  || rd.obs.filter((o) => o.k === key).map((o) => ({ cat: o.cat, lie: o.lie, dist: o.dist, v: o.v, w: o.w, sg: 0, club: null, clubCat: null, gear: o.gear, ball: o.ball, ...(o.brk ? { brk: o.brk } : {}) })) });
export function statRounds(rounds, key) {
  if (!rounds) return rounds;
  let m = statMemo.get(rounds);
  if (!m) { m = new Map(); statMemo.set(rounds, m); }
  if (m.has(key)) return m.get(key);
  const has = (rd) => (rd.has ? rd.has.has(key) : key === "sg" && rd.shots?.length > 0);
  /* (update 1403) Foul Balls: every foul-ball count in the round (left and right), off the tee or for the whole round
     (1407) and the round's tee shots, so it's a Foul Ball %: { foul: count } entries and { drives: tee shots } entries, each
     with its distance and lie (so the Distance filter narrows both). Every round with tee shots counts (a round with no foul
     ball row had none), in the seasons and tours the player's file has foul-ball counts for. */
  if (key === FOUL_BALLS) {
    const sk = (rd) => `${rd.year ?? String(rd.date || "").slice(0, 4)}|${rd.tour || ""}`, seasons = new Set();
    for (const rd of rounds) if (rd.has && [...rd.has].some(isFoulKey)) seasons.add(sk(rd));
    const out = [];
    if (seasons.size) for (const rd of rounds) {
      if (!seasons.has(sk(rd))) continue;
      const ks = rd.has ? [...rd.has].filter(isFoulKey) : [];
      const fouls = ks.flatMap((k) => [...statRoundOf(rd, k).shots]).filter((o) => o.cat == null || o.cat === "OTT")
        .map((o) => ({ cat: "OTT", lie: o.lie ?? null, dist: o.dist ?? null, v: o.v, w: 0, foul: true, sg: 0, club: null, clubCat: null, gear: o.gear, ball: o.ball }));
      const dr = new Map(); for (const x of rd.shots || []) if (x.cat === "OTT") { const k = `${x.dist ?? ""}\u0001${x.lie ?? ""}`; const e = dr.get(k) || { cat: "OTT", lie: x.lie ?? null, dist: x.dist ?? null, v: 0, w: 0, drives: true, sg: 0, club: null, clubCat: null }; e.w += x.w || 1; dr.set(k, e); }
      if (!fouls.length && !dr.size) continue;
      out.push({ ...rd, shots: [...fouls, ...dr.values()] });
    }
    m.set(key, out); return out;
  }
  // (update 1375) a count a round (eagles, birdies, pars, bogeys, doubles): every round played counts, one without it as 0
  // (it was only the rounds that had it, so a round missing from that column didn't count as a round)
  if (ROUND_COUNTS.has(key)) {
    const out = rounds.filter((rd) => has(rd) || playedRd(rd)).map((rd) => has(rd) ? statRoundOf(rd, key) : { ...rd, shots: [{ cat: null, lie: null, dist: null, v: 0, w: playedW(rd), sg: 0, club: null, clubCat: null, gear: null, ball: null }] });
    m.set(key, out); return out;
  }
  const out = key === "sg" ? rounds.filter(has)
    : rounds.filter(has).map((rd) => ({ ...rd, shots: rd.obs.asStat?.(key) // (update 327: the field detail's columns: a light list, no object per entry)
      || rd.obs.filter((o) => o.k === key).map((o) => ({ cat: o.cat, lie: o.lie, dist: o.dist, v: o.v, w: o.w, sg: 0, club: null, clubCat: null, gear: o.gear, ball: o.ball, ...(o.brk ? { brk: o.brk } : {}) })) }));
  m.set(key, out);
  return out;
}

/**
 * A (non strokes-gained) stat over some rounds: the attempt-weighted average of its values, so a set of
 * rounds pools to its true rate (62 greens from 100 approaches = 62%). A round's whole-round value
 * (no category) is used when nothing is narrowed; once a category, lie or distance is picked, only values
 * that have one count. Returns { value, w (attempts), rounds (rounds with a value) }.
 */
export function statAgg(rounds, narrowed = false) {
  let s = 0, w = 0, n = 0;
  for (const rd of rounds) {
    let obs = rd.shots;
    if (!obs.length) continue;
    // (update 641) a value split only by distance (GIR % by Driver / Non-Driver: no category) counts as narrowed, not as
    // the whole round (it was dropped from the split, so the report's GIR % by club stayed empty); as the Stats page reads it
    if (narrowed) obs = obs.filter((o) => o.cat != null || (o.dist != null && o.dist !== ""));
    else { const whole = obs.filter((o) => o.cat == null && (o.dist == null || o.dist === "")); if (whole.length) obs = whole; }
    if (!obs.length) continue;
    n++;
    for (const o of obs) { s += o.v * o.w; w += o.w; }
  }
  return { value: w ? s / w : null, w, rounds: n };
}

/** A stat's value within each lie or distance (one category): [{ label, value, w }], in the same order as sgBy. */
export function groupObs(rounds, cat, field) {
  const groups = new Map();
  for (const rd of rounds) for (const o of rd.shots) {
    if (o.cat == null || (cat && o.cat !== cat)) continue;
    const k = field === "lie" ? o.lie : o.dist;
    if (k === null || k === undefined || k === "" || squash(k) === "none") continue;
    const g = groups.get(k) || { label: String(k), s: 0, w: 0 };
    g.s += o.v * o.w; g.w += o.w; groups.set(k, g);
  }
  const out = [...groups.values()].map((g) => ({ label: g.label, value: g.w ? g.s / g.w : null, w: g.w }));
  sortGroups(out, field);
  return out;
}
function sortGroups(out, field) {
  const numeric = out.every((g) => lead(g.label) !== Infinity);
  const lieRank = (l) => { const i = LIE_ORDER.indexOf(squash(l)); return i < 0 ? 99 : i; };
  const lies = field === "lie" && out.some((g) => lieRank(g.label) < 99);
  const clubRank = (l) => (squash(l) === "driver" ? 0 : 1);
  out.sort((a, b) => (numeric ? lead(a.label) - lead(b.label)
    : lies ? lieRank(a.label) - lieRank(b.label)
    : field === "distanceRange" ? clubRank(a.label) - clubRank(b.label) || a.label.localeCompare(b.label)
    : a.label.localeCompare(b.label)));
}

export const lastRounds = (rounds, n) => (n > 0 ? rounds.slice(-n) : rounds);

/** SG per round for each category, plus TOTAL and T2G (tee to green). */
export function sgPerRound(rounds) {
  const n = rounds.length || 1;
  const out = { OTT: 0, APP: 0, ARG: 0, PUTT: 0 };
  for (const rd of rounds) for (const s of rd.shots) out[s.cat] += s.sg;
  for (const k of Object.keys(out)) out[k] /= n;
  out.T2G = out.OTT + out.APP + out.ARG;
  out.TOTAL = out.T2G + out.PUTT;
  out.rounds = rounds.length;
  return out;
}

/** SG per round within each value of a column (e.g. Distance Range), for one category. */
export function sgBy(rounds, idx, cat, field) {
  if (idx[field] === undefined) return null;
  cat = cat || null;
  const n = rounds.length || 1;
  const groups = new Map();
  for (const rd of rounds) for (const s of rd.shots) {
    if (cat && s.cat !== cat) continue;
    const k = field === "lie" ? s.lie : field === "distanceRange" ? s.dist : s.r?.[idx[field]];
    if (k === null || k === undefined || k === "" || squash(k) === "none") continue;
    const g = groups.get(k) || { label: String(k), sg: 0, shots: 0 };
    g.sg += s.sg; g.shots += s.w;
    groups.set(k, g);
  }
  const out = [...groups.values()].map((g) => ({ ...g, perRound: g.sg / n }));
  // Distance-like labels sort by their leading number; lies from tee to green; others by label.
  sortGroups(out, field);
  return out.length ? out : null;
}

/** SG per round for one category, grouped by event, month or year (oldest first). */
/** Compact dates for chart labels: 12/25/26. */
export const shortDate = (d) => `${d.getMonth() + 1}/${d.getDate()}/${String(d.getFullYear()).slice(2)}`;

// (update 328) a round's strokes gained (one category, or all), without making a filtered copy of its shots
const sgSum = (rd, cat) => { let t = 0; for (const s of rd.shots) if (!cat || s.cat === cat) t += s.sg; return t; };
/** (update 404) "2024-04-11" as that day here (new Date() reads it as midnight UTC: the day before, west of London). */
export const localDay = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || "")); return m ? new Date(+m[1], m[2] - 1, +m[3]) : new Date(v); };
export function trend(rounds, cat, by = "event") {
  if (by === "round") {
    // One bar per round, oldest first, labeled with its date (and round number when there is one).
    return rounds.map((rd) => {
      const d = localDay(rd.date);
      const day = isNaN(d) ? rd.date : shortDate(d);
      return { label: `${day}${rd.roundNo ? ` R${rd.roundNo}` : ""}`, value: sgSum(rd, cat), rounds: 1, event: rd.event };
    });
  }
  const groups = new Map();
  for (const rd of rounds) {
    const d = localDay(rd.date);
    const valid = !isNaN(d);
    const key = by === "year" ? (valid ? String(d.getFullYear()) : "Unknown")
      : by === "month" ? (valid ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}` : "Unknown")
      : `${rd.event || rd.date || rd.key}|${valid ? d.getFullYear() : rd.year || ""}`; // (update 404: each year's playing of a tournament its own bar)
    const g = groups.get(key) || { id: key, label: by === "event" ? (rd.event ? `${rd.event} ${valid ? d.getFullYear() : rd.year || ""}`.trim() : rd.date || rd.key) : key, sg: 0, rounds: 0, first: groups.size, date: valid ? d : null };
    g.sg += sgSum(rd, cat);
    g.rounds++;
    groups.set(key, g);
  }
  return [...groups.values()].map((g) => ({ id: g.id, label: by === "month" ? monthLabel(g.label) : g.label, value: g.sg / g.rounds, rounds: g.rounds,
    // a short label for small screens: an event's date (its name is in the tap-up)
    short: by === "event" && g.date ? shortDate(g.date) : null }));
}
const monthLabel = (ym) => {
  const [y, m] = ym.split("-").map(Number);
  return m ? `${m}/${String(y).slice(2)}` : ym; // compact: 4/26
};

/** Stat definitions shown in each category's "Stat Averages" table. */
const STATS = {
  OTT: [
    { label: "SG / Round", kind: "sgPerRound", higher: true, dp: 2 },
    { label: "SG / Attempt", kind: "sgPerAttempt", higher: true, dp: 3 },
    { label: "Attempts / Round", kind: "perRound", higher: null, dp: 1 },
    { label: "Driver Use %", kind: "driverPct", higher: null },
    { label: "Avg Distance (yds)", field: "driveDist", kind: "mean", higher: true, dp: 1 },
    { label: "Hit Fwy %", field: "hitFwy", kind: "pct", higher: true, alt: "fairwayFromMiss" },
    { label: "Head Speed (mph)", field: "headSpeed", kind: "mean", higher: true, dp: 1 },
    { label: "Ball Speed (mph)", field: "ballSpeed", kind: "mean", higher: true, dp: 1 },
    { label: "Smash Factor", field: "smash", kind: "mean", higher: true, dp: 2 },
    { label: "Launch Angle (°)", field: "launch", kind: "mean", higher: null, dp: 1 },
    { label: "Back Spin (rpm)", field: "spin", kind: "mean", higher: null, dp: 0 },
  ],
  APP: [
    { label: "SG / Round", kind: "sgPerRound", higher: true, dp: 2 },
    { label: "SG / Attempt", kind: "sgPerAttempt", higher: true, dp: 3 },
    { label: "Hit Green %", field: "onGreen", kind: "pct", higher: true },
    { label: "Avg Proximity (ft)", field: "proximity", kind: "mean", higher: false, dp: 1, onlyNotHoled: true },
    { label: "Avg Start Distance (yds)", field: "startDist", kind: "mean", higher: null, dp: 1 },
    { label: "Attempts / Round", kind: "perRound", higher: null, dp: 1 },
  ],
  ARG: [
    { label: "SG / Round", kind: "sgPerRound", higher: true, dp: 2 },
    { label: "SG / Attempt", kind: "sgPerAttempt", higher: true, dp: 3 },
    { label: "Up & Down %", field: "upDown", kind: "pct", higher: true },
    { label: "Avg Proximity (ft)", field: "proximity", kind: "mean", higher: false, dp: 1, onlyNotHoled: true },
    { label: "Hole-outs", field: "holeOut", kind: "count", higher: true },
    { label: "Attempts / Round", kind: "perRound", higher: null, dp: 1 },
  ],
  PUTT: [
    { label: "SG / Round", kind: "sgPerRound", higher: true, dp: 2 },
    { label: "SG / Attempt", kind: "sgPerAttempt", higher: true, dp: 3 },
    { label: "Putts / Round", kind: "perRound", higher: false, dp: 1 },
    { label: "1-Putt %", kind: "onePutt", higher: true },
    { label: "3-Putts / Round", kind: "threePutt", higher: false, dp: 2 },
    { label: "Make %", field: "holeOut", kind: "pct", higher: true },
    { label: "Avg Putt Length (ft)", field: "startDist", kind: "mean", higher: null, dp: 1 },
  ],
};

function statValue(def, rounds, idx, cat) {
  const shots = rounds.flatMap((rd) => rd.shots.filter((s) => s.cat === cat).map((s) => ({ ...(s.toJSON ? s.toJSON() : s), rd }))); // (update 327: a shot may be a view over the columns)
  const col = (s, f) => (idx[f] === undefined || !s.r ? null : s.r[idx[f]]);
  switch (def.kind) {
    case "mean": {
      if (idx[def.field] === undefined) return undefined;
      const vals = shots.filter((s) => !def.onlyNotHoled || truthy(col(s, "holeOut")) !== true)
        .map((s) => num(col(s, def.field))).filter((v) => v !== null);
      return vals.length ? mean(vals) : undefined;
    }
    case "pct": {
      let vals;
      if (idx[def.field] !== undefined) vals = shots.map((s) => truthy(col(s, def.field))).filter((v) => v !== null);
      else if (def.alt === "fairwayFromMiss" && idx.missDir !== undefined) {
        vals = shots.map((s) => col(s, "missDir")).filter((v) => v !== null && v !== "").map((v) => ["fairway", "hit", "center", "fwy"].includes(squash(v)));
      } else return undefined;
      return vals.length ? (100 * vals.filter(Boolean).length) / vals.length : undefined;
    }
    case "count":
      if (idx[def.field] === undefined) return undefined;
      return shots.filter((s) => truthy(col(s, def.field)) === true).length;
    case "perRound":
      return rounds.length ? shots.reduce((a, s) => a + s.w, 0) / rounds.length : undefined;
    case "sgPerRound":
      return rounds.length ? shots.reduce((a, s) => a + s.sg, 0) / rounds.length : undefined;
    case "sgPerAttempt": {
      const w = shots.reduce((a, s) => a + s.w, 0);
      return w ? shots.reduce((a, s) => a + s.sg, 0) / w : undefined;
    }
    case "driverPct": {
      if (idx.distanceRange === undefined) return undefined;
      const w = shots.reduce((a, s) => a + s.w, 0);
      const drv = shots.filter((s) => squash(col(s, "distanceRange")) === "driver").reduce((a, s) => a + s.w, 0);
      return w && shots.some((s) => /driver/i.test(String(col(s, "distanceRange")))) ? (100 * drv) / w : undefined;
    }
    case "onePutt":
    case "threePutt": {
      if (idx.hole === undefined) return undefined;
      const perHole = new Map();
      for (const s of shots) { const k = `${s.rd.key}|${col(s, "hole")}`; perHole.set(k, (perHole.get(k) || 0) + 1); }
      const counts = [...perHole.values()];
      if (!counts.length) return undefined;
      return def.kind === "onePutt" ? (100 * counts.filter((c) => c === 1).length) / counts.length
        : counts.filter((c) => c >= 3).length / (rounds.length || 1);
    }
    default: return undefined;
  }
}

/** Rows for the Stat Averages table: this player vs the average of all players. */
export function statTable(cat, playerRounds, fieldRoundsList, idx) {
  return STATS[cat].map((def) => {
    const mine = statValue(def, playerRounds, idx, cat);
    if (mine === undefined) return null;
    const others = fieldRoundsList.map((rs) => statValue(def, rs, idx, cat)).filter((v) => v !== undefined);
    return { ...def, value: mine, field: others.length ? mean(others) : null };
  }).filter(Boolean);
}

/**
 * Stat Averages with more: for each stat, the player's average, their best and worst single round, their
 * rank among the players, everyone's average, and the best player.
 *   field: [{ key, label, rounds }] (include the player); higher: true = more is better, false = less is
 *   better, null = neither (no rank / best / worst).
 */
export function statTableFull(cat, me, field, idx) {
  return STATS[cat].map((def) => {
    const value = statValue(def, me.rounds, idx, cat);
    if (value === undefined) return null;
    const better = (a, b) => (def.higher ? a > b : a < b);
    const perRound = me.rounds.map((rd) => statValue(def, [rd], idx, cat)).filter((v) => v !== undefined && v !== null && Number.isFinite(v));
    let best = null, worst = null;
    if (def.higher !== null && perRound.length) {
      best = perRound.reduce((a, b) => (better(b, a) ? b : a));
      worst = perRound.reduce((a, b) => (better(a, b) ? b : a));
    }
    const others = field.map((p) => ({ key: p.key, label: p.label, v: statValue(def, p.rounds, idx, cat) }))
      .filter((o) => o.v !== undefined && o.v !== null && Number.isFinite(o.v));
    const fieldAvg = others.length ? mean(others.map((o) => o.v)) : null;
    let rank = null, of = null, bestPlayer = null;
    if (def.higher !== null && others.length) {
      const sorted = [...others].sort((a, b) => (def.higher ? b.v - a.v : a.v - b.v));
      of = sorted.length;
      const i = sorted.findIndex((o) => o.key === me.key);
      rank = i >= 0 ? i + 1 : null;
      bestPlayer = { label: sorted[0].label, value: sorted[0].v };
    }
    return { ...def, value, best, worst, field: fieldAvg, rank, of, bestPlayer };
  }).filter(Boolean);
}

/** Fairway miss split for Off-the-Tee: [{ label, pct, count }]. */
export function missSplit(rounds, idx) {
  if (idx.missDir === undefined) return null;
  const counts = new Map();
  let total = 0;
  for (const rd of rounds) for (const s of rd.shots) {
    if (s.cat !== "OTT") continue;
    const v = s.r[idx.missDir];
    if (v === null || v === undefined || v === "") continue;
    const k = ["fairway", "hit", "center", "fwy"].includes(squash(v)) ? "Fairway" : String(v).trim();
    counts.set(k, (counts.get(k) || 0) + 1); total++;
  }
  if (!total) return null;
  const order = (l) => (/^l/i.test(l) ? 0 : l === "Fairway" ? 1 : /^r/i.test(l) ? 2 : 3);
  return [...counts.entries()].map(([label, count]) => ({ label, count, pct: (100 * count) / total }))
    .sort((a, b) => order(a.label) - order(b.label));
}

/** Where shots finished relative to the hole (ft): [{x: left(-)/right(+), y: short(-)/long(+)}]. */
export function leavePoints(rounds, idx, cat) {
  if (idx.dispersion === undefined || idx.distLeave === undefined) return null;
  const pts = [];
  for (const rd of rounds) for (const s of rd.shots) {
    if (s.cat !== cat || truthy(idx.holeOut === undefined ? null : s.r[idx.holeOut]) === true) continue;
    const x = num(s.r[idx.dispersion]), y = num(s.r[idx.distLeave]);
    if (x !== null && y !== null) pts.push({ x, y });
  }
  return pts.length ? pts : null;
}

/** Proximity buckets (ft) when there's no left/right data: [{label, count}]. */
export function leaveHistogram(rounds, idx, cat) {
  if (idx.proximity === undefined) return null;
  const edges = [0, 5, 10, 20, 30, 50, Infinity];
  const counts = edges.slice(0, -1).map(() => 0);
  for (const rd of rounds) for (const s of rd.shots) {
    if (s.cat !== cat) continue;
    const p = num(s.r[idx.proximity]);
    if (p === null || truthy(idx.holeOut === undefined ? null : s.r[idx.holeOut]) === true) continue;
    const i = edges.findIndex((e, j) => p >= e && p < edges[j + 1]);
    if (i >= 0) counts[i]++;
  }
  if (!counts.some(Boolean)) return null;
  return counts.map((count, i) => ({ label: edges[i + 1] === Infinity ? `${edges[i]}+` : `${edges[i]}-${edges[i + 1]}`, count }));
}

/** Min. rounds, until someone types their own: 33% of the most rounds anyone played, rounded down to a 5
 *  (60 → 15, 23 → 5); under 15 → 1. Used by the Stats page and the report. */
export const defaultMinRounds = (mostRounds) => Math.max(1, Math.floor((Math.max(0, Number(mostRounds) || 0) * 0.33) / 5) * 5); // 33% of the most, down to a 5 (update 150)

/** Rank players by a value (higher first). Returns [{ key, label, value, rank }]. */
export function rank(entries) {
  return tieRanks([...entries].sort((a, b) => b.value - a.value).map((e) => ({ ...e })), (e) => e.value); // (update 1398: ties as shown)
}

/** Grade colors from worst to best, by percentile 0..1 (1 = best): a refined red → amber → green ramp. */
const GRADES = ["#ff453a", "#ff6a3d", "#ff9f0a", "#ffb340", "#ffd60a", "#c9d64a", "#8fd45c", "#5ed25f", "#30d158"];
export const gradeColor = (pct) => GRADES[Math.max(0, Math.min(GRADES.length - 1, Math.round(pct * (GRADES.length - 1))))];
export const sgColor = (v) => (v >= 0 ? "#30d158" : "#ff453a");
export const fmtSG = (v) => {
  if (v === null || v === undefined || isNaN(v)) return "\u2014";
  const r = Math.round(v * 100) / 100 || 0; // no "-0.00"
  return `${r >= 0 ? "+" : ""}${r.toFixed(2)}`;
};


/* ======================= Filters (year, tournament, round, category, lie, distance) ======================= */

/** Values present for each filter, for the dropdowns. Lie and distance follow the chosen category. */
export function filterOptions(rounds, cat) {
  const uniq = (vals) => [...new Set(vals.filter((v) => v !== null && v !== undefined && v !== ""))];
  const cats = !cat ? null : Array.isArray(cat) ? (cat.length ? cat : null) : [cat];
  const shots = rounds.flatMap((rd) => [...rd.shots.filter((s) => !cats || cats.includes(s.cat))]); // (update 327: a real array)
  const byNum = (a, b) => lead(a) - lead(b) || a.localeCompare(b);
  const lieRank = (l) => { const i = LIE_ORDER.indexOf(squash(l)); return i < 0 ? 99 : i; };
  const dists = uniq(shots.map((s) => s.dist));
  const clubs = uniq(shots.map((s) => s.club));
  const clubCats = {};
  for (const s of shots) if (s.club && !clubCats[s.club]) clubCats[s.club] = s.clubCat || "Other";
  return {
    club: clubs.sort((a, b) => clubOrder(a) - clubOrder(b) || a.localeCompare(b)),
    gear: uniq(shots.flatMap((s) => [s.gear, s.ball ? `Ball|${s.ball}` : null])), // (update 210)
    clubCats, // club -> its bag group (Driver, Fairway Wood, Hybrid, Iron, Wedge, Putter)
    year: uniq(rounds.map((r) => r.year)).sort().reverse(),
    tour: uniq(rounds.map((r) => r.tour)).sort(),
    event: uniq(rounds.map((r) => r.event)),
    course: uniq(rounds.map((r) => r.course)).sort((a, b) => a.localeCompare(b)),
    roundNo: uniq(rounds.map((r) => r.roundNo)).sort(byNum),
    lie: uniq(shots.map((s) => s.lie)).sort((a, b) => lieRank(a) - lieRank(b) || a.localeCompare(b)),
    dist: dists.every((d) => lead(d) !== Infinity) ? dists.sort(byNum) : dists.sort((a, b) => (squash(a) === "driver" ? -1 : squash(b) === "driver" ? 1 : a.localeCompare(b))),
  };
}

/**
 * The round-level part of the filters (year, tour, tournament, course, round, session, last N months) as a
 * test for one round. The Filters panel uses it to list, for each dropdown, only what the other picks leave
 * (update 166: a tour's courses, a tournament's course, last month's tournaments).
 */
export function roundFilter(f = {}) {
  // Each filter can hold one value or several (any of them matches); empty means "all".
  const set = (v) => { const a = Array.isArray(v) ? v : v ? [v] : []; return a.length ? new Set(a.map(String)) : null; };
  const years = set(f.year), events = set(f.event), roundNos = set(f.roundNo), tours = set(f.tour), ptypes = set(f.ptype), courses = set(f.course);
  // the last N months from today (update 159): "Last Month" on 10/15 looks back to 9/15
  let cut = null;
  if (f.months > 0) {
    const now = new Date(), y = now.getFullYear(), m = now.getMonth() - f.months;
    const last = new Date(y, m + 1, 0).getDate(); // (31 Oct, back a month: 30 Sep)
    cut = Date.UTC(y, m, Math.min(now.getDate(), last));
  }
  const isoDay = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || "")); return m ? Date.UTC(+m[1], m[2] - 1, +m[3]) : null; };
  const from = isoDay(f.from), to = isoDay(f.to);
  const dayOf = (d) => { const s = String(d || ""), iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (iso) return Date.UTC(+iso[1], iso[2] - 1, +iso[3]);
    const t = new Date(s); return isNaN(t) ? NaN : Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()); };
  // (the Tournament filter: an entered round's tournament, or "Practice Rounds"; practice: its kind of session)
  return (rd) => (!years || years.has(String(rd.year))) && (!events || events.has(String(rd.tfilter ?? rd.event))) && (!ptypes || ptypes.has(rd.ptype || ""))
    && (!roundNos || roundNos.has(String(rd.roundNo))) && (!tours || rd.tour === undefined || tours.has(rd.tour || "")) && (!courses || courses.has(rd.course || ""))
    && (cut == null || dayOf(rd.date) >= cut)
    // (update 322) a date range (Personal Peak's "show me those rounds"): from / to, ISO days, both ends kept
    && (!from || dayOf(rd.date) >= from) && (!to || dayOf(rd.date) <= to);
}

/**
 * Apply filters. Year / tournament / round pick which rounds count (the "per round" denominator);
 * category / lie / distance pick which shots count. f = { year, event, roundNo, cats: [...], lie, dist, span }.
 */
export function applyFilters(rounds, f = {}) {
  const set = (v) => { const a = Array.isArray(v) ? v : v ? [v] : []; return a.length ? new Set(a.map(String)) : null; };
  const lies = set(f.lie), clubs = set(f.club), gears = set(f.gear); // (update 210: gear = club models / balls)
  let rs = rounds.filter(roundFilter({ ...f, months: 0 }));
  if (f.span > 0) rs = rs.slice(-f.span);
  if (f.months > 0) rs = rs.filter(roundFilter({ months: f.months }));
  const cats = f.cats?.length ? f.cats : f.cat ? [f.cat] : null; // one or several categories
  // Distances are "CAT|label" pairs. A category with distances picked keeps only those; others are unaffected.
  const dists = Array.isArray(f.dist) ? f.dist : f.dist ? [`${f.cat || ""}|${f.dist}`] : [];
  const byCat = new Map();
  for (const d of dists) { const [c, ...rest] = String(d).split("|"); const l = rest.join("|"); if (!byCat.has(c)) byCat.set(c, new Set()); byCat.get(c).add(l); }
  const distOk = (s) => { if (!byCat.size) return true; const want = byCat.get(s.cat) || byCat.get(""); return !want || want.has(s.dist); };
  const out = rs.map((rd) => ({ ...rd, shots: rd.shots.filter((s) => (!cats || cats.includes(s.cat)) && (!lies || lies.has(s.lie)) && (!clubs || clubs.has(s.club)) && (!gears || gears.has(s.gear) || (s.ball && gears.has(`Ball|${s.ball}`))) && distOk(s)) }));
  // (update 219) a product picked: only the rounds it was used in (so rounds, events, form and every count follow it)
  return gears ? out.filter((rd) => rd.shots.length) : out;
}

/** Strokes gained per round, attempts per round and SG per attempt for a (filtered) set of rounds. */
export function sliceTotals(rounds) {
  const n = rounds.length;
  let sg = 0, w = 0;
  for (const rd of rounds) for (const s of rd.shots) { sg += s.sg; w += s.w; }
  return { rounds: n, sgPerRound: n ? sg / n : null, attemptsPerRound: n ? w / n : null, sgPerAttempt: w ? sg / w : null, attempts: w };
}

/* ======================= Field summary (what players may see of each other) ======================= */
// Per player, per round, per category: total strokes gained and attempts. Enough for rankings by
// year / tournament / round / category, without sharing anyone's lie- or distance-level detail.

export function buildFieldSummary(players) {
  return {
    players: players.map((p) => ({
      key: p.key, name: p.name, ...(birthOfRounds(p.rounds) ? { b: birthOfRounds(p.rounds) } : {}), // (update 396)
      rounds: p.rounds.map((rd) => {
        const c = {};
        for (const s of rd.shots) { const x = (c[s.cat] ||= [0, 0]); x[0] += s.sg; x[1] += s.w; }
        for (const k of Object.keys(c)) c[k] = [Math.round(c[k][0] * 1000) / 1000, c[k][1]];
        // every other stat, per category ("" = whole round): [value × attempts, attempts]
        const sx = {};
        for (const o of rd.obs || []) { const x = ((sx[o.k] ||= {})[o.cat || ""] ||= [0, 0]); x[0] += o.v * o.w; x[1] += o.w; }
        for (const k of Object.keys(sx)) for (const c2 of Object.keys(sx[k])) sx[k][c2] = [Math.round(sx[k][c2][0] * 1000) / 1000, Math.round(sx[k][c2][1] * 1000) / 1000];
        return { d: rd.date, e: rd.event, r: rd.roundNo, y: rd.year, t: rd.tour || "", ...(rd.course ? { co: rd.course } : {}), c, ...(Object.keys(sx).length ? { s: sx } : {}), ...(rd.eventLevel ? { ev: 1 } : {}) };
      }),
    })),
  };
}

/** Turn a published summary back into the { key, name, rounds } shape the dashboard uses. */
// (update 731) built once per summary and shared (a new list each call, the same players): each page building its own
// copy of every player (2,000+) ran phones out of memory (Home reloading itself)
const spMemo = new WeakMap();
export function summaryPlayers(summary) {
  if (!summary || typeof summary !== "object") return [];
  let m = spMemo.get(summary); if (!m) { m = summaryPlayers0(summary); spMemo.set(summary, m); }
  return m.slice();
}
function summaryPlayers0(summary) {
  return (summary?.players || []).map((p) => ({
    key: p.key, name: p.name, summaryOnly: true, birth: p.b || null, // (update 396)
    rounds: p.rounds.map((rd, i) => ({
      key: `${rd.d}|${rd.e}|${rd.r}|${i}`, sum: true /* (update 1098: a summary round: no lie, distance or club) */, date: rd.d, event: rd.e, roundNo: rd.r, year: rd.y, tour: rd.t, ...(rd.co ? { course: rd.co } : {}), ...(rd.ev ? { eventLevel: true } : {}), // (undefined: a summary from before tours were kept)
      shots: Object.entries(rd.c).map(([cat, [sg, w]]) => ({ cat, sg, w, lie: null, dist: null })),
      obs: Object.entries(rd.s || {}).flatMap(([k, byCat]) => Object.entries(byCat).filter(([, [, w]]) => w > 0).map(([cat, [vw, w]]) => ({ k, cat: cat || null, lie: null, dist: null, v: vw / w, w }))),
    })).map((rd) => { rd.has = new Set(rd.obs.map((o) => o.k)); if (rd.shots.length) rd.has.add("sg"); return rd; }),
  }));
}

/** (update 160) A course name, loosely: "Pebble Beach Golf Links" and "Pebble Beach GL" both become "pebble beach". */
export function courseKey(name) {
  return String(name || "").toLowerCase().replace(/&/g, " ").replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/).filter((w) => w && !["golf", "club", "course", "links", "gl", "gc", "cc", "country", "the", "and", "resort", "g", "c"].includes(w)).join(" ");
}
/** Do two course names mean the same course? */
export function sameCourse(a, b) {
  const x = courseKey(a), y = courseKey(b);
  if (!x || !y) return false;
  return x === y || (Math.min(x.length, y.length) >= 5 && (x.includes(y) || y.includes(x)));
}

/* (update 670) The form word, from two changes, each oriented so a plus is better:
     recent  the last 20 rounds against the 20 before (the DP World Tour: 5 events against 5)
     overall the last 50 against the 50 before (20 events against 20); null when there aren't enough: the recent one stands in
   flat: how big an overall change has to be to count as a direction; shift: how far the recent change has to differ
   from the overall one to count as speeding up or easing. Strokes gained: 0.15 and 0.20 per round.
   → [word, tone] with tone "up" | "" | "down" */
// (update 671) each word's colour: yellow in the middle (Steady), to green the better it's going, to red the worse
export const FORM_COLORS = { Surging: "#30d158", Climbing: "#6fd04a", "Heating Up": "#a8d23c", "Levelling Off": "#d6cf2e", Steady: "#f5c400",
  "Pulling Up": "#f5a524", "Cooling Down": "#f08a24", Sliding: "#e8602a", "Sliding Fast": "#d0342c" };
const fw = (w, tone) => [w, tone, FORM_COLORS[w]];
export function formWord(recent, overall = null, { flat = 0.15, shift = 0.2 } = {}) {
  if (recent == null || !Number.isFinite(recent)) return null;
  const L = overall == null || !Number.isFinite(overall) ? recent : overall;
  if (L > flat) return recent >= L + shift ? fw("Surging", "up") : recent <= L - shift || recent < 0 ? fw("Levelling Off", "") : fw("Climbing", "up");
  if (L < -flat) return recent <= L - shift ? fw("Sliding Fast", "down") : recent >= L + shift || recent > 0 ? fw("Pulling Up", "") : fw("Sliding", "down");
  return recent > flat ? fw("Heating Up", "up") : recent < -flat ? fw("Cooling Down", "down") : fw("Steady", "");
}
/** (update 671) what a form word means, in a sentence: n the recent stretch, nL the longer one (null: not enough yet), u "rounds" | "events" */
export function formMeaning(word, { n, nL = null, u = "rounds" } = {}) {
  const L = nL ? `the last ${nL} ${u} against the ${nL} before` : null, R = `the last ${n} ${u} against the ${n} before`;
  const t = {
    Surging: `Getting better, and quickly: up over ${L || R}, and ${L ? `the last ${n} have improved even faster than that` : "by a lot"}.`,
    Climbing: `Getting better at a steady pace: up over ${L || R}${L ? `, and the last ${n} are keeping that pace` : ""}.`,
    "Levelling Off": `Still better than before over ${L || R}, but the gains are slowing: the last ${n} have improved less than that, or slipped back.`,
    "Heating Up": `Level over the longer run, but the last ${n} ${u} are clearly better than the ${n} before: an upswing starting.`,
    Steady: `About the same: no clear change over ${R}${L ? " or over the longer run" : ""}.`,
    "Cooling Down": `Level over the longer run, but the last ${n} ${u} are clearly worse than the ${n} before: a dip starting.`,
    "Pulling Up": `Still down over ${L || R}, but the drop is easing: the last ${n} are better than that trend, or already improving.`,
    Sliding: `Getting worse at a steady pace: down over ${L || R}${L ? `, and the last ${n} are keeping that pace` : ""}.`,
    "Sliding Fast": `Getting worse, and quickly: down over ${L || R}, and ${L ? `the last ${n} have dropped even faster` : "by a lot"}.`,
  }[word] || "";
  return nL ? t : `${t} (Not enough ${u} yet for the longer comparison, so this is ${R} alone.)`;
}

export const brkKey = (v) => String(v || "").toLowerCase().replace(/[^a-z0-9]/g, "");
/** (moved here from yearRecap.js in update 1470) "Uphill-R2L" → { slope: "Uphill", dir: "Right to left", label: "Uphill, right to left" } */
export function breakParts(v) {
  const q = brkKey(v);
  const slope = q.includes("uphill") || q.startsWith("up") ? "Uphill" : q.includes("downhill") || q.startsWith("down") ? "Downhill" : q.includes("level") || q.includes("flat") ? "Level" : null;
  const dir = /r2l|righttoleft|rtl/.test(q) ? "Right to left" : /l2r|lefttoright|ltr/.test(q) ? "Left to right" : /straight|nobreak|none/.test(q) ? "Straight" : /double/.test(q) ? "Double breaking" : null;
  const label = [slope, dir ? (slope ? dir.toLowerCase() : dir) : null].filter(Boolean).join(", ") || String(v);
  return { slope, dir, label };
}
