/*
 * Practice (update 136): plan a session, play it shot by shot, and see how it went.
 *
 *   Categories: Off the Tee, Approach, Around the Green, Putting (pills at the top).
 *   Plan:       how many shots, how they're split across distances (with your on-course strokes gained for each,
 *               from the Stats data), and the mix of lies / pins / fairway widths / breaks. Then a random order.
 *   Play:       each shot on a made-up hole or green, with a heat map of where to aim (from the strokes-gained
 *               baseline and your own shot pattern once there's enough of it). Enter the result by tapping where
 *               it finished, typing, saying it, or loading a launch monitor file.
 *   Results:    strokes gained against the Tour baselines (the same as Enter New Round), by distance, the key numbers
 *               for the category, your pattern, and how practice compares with the course.
 */
import { el, mount, confirmAction } from "../ui.js";
import { getState } from "../auth.js";
import { CATS, CAT_ORDER, BUCKETS, MIXES, generateShots, distribute, scoreShot, spreadFor, withFall, fallOf, fallText, FALL_SEV, myAimText } from "../practice/model.js";
import { trendSvg } from "../practice/draw.js";
import { summarize, scored, personalSpread, courseByBucket, readLaunchMonitor, resultFromMonitor } from "../practice/analysis.js";
import { listSessions, saveSession, deleteSession, newSessionId, practiceOwner, listSpots, saveSpot, deleteSpot } from "../practice/store.js";
import { bagPatterns, clubFor, normClub } from "../practice/clubs.js";
import { gameProgress, personalBest, fmtGameScore, pointsFor, passedIt, targetText, scoringOf, isLow, gameOf } from "../practice/games.js";
import { SG, sgCls, tile, shotTitle, resultText, keyTiles, bucketTable, patternPanel, shotCard } from "./practiceShot.js";
import { myEntryKey, myName } from "./dataEntry.js";
import { effectiveTeam } from "../preview.js";
import { teamLabels } from "../names.js";
import { playerPicker } from "../playerPicker.js";

const LS_CAT = "ta:practice:cat";
// The tools beside the four categories (update 138)
const LS_TOOL = "ta:practice:tool";
// (update 157) no Games tab: Course Prep's filters cover it (old games still open from your history)
// (update 160) Course Prep is its own page under Play (#/course-prep); Practice is Custom and Launch Monitor Data
// (update 342) Plan: the drills added from Stats, ready to start
const TOOLS = { PLAN: "Plan", CUSTOM: "Custom", PREP: "Course Prep", BAG: "Launch Monitor Data" };
const TOOL_ORDER = ["PLAN", "CUSTOM", "BAG"];

const DEF_TOTAL = { OTT: 14, APP: 20, ARG: 20, PUTT: 24 };

export async function render(main, { flash, coursePrep = false, previewClient = null }) {
  const state = getState();
  const uid = state.user.uid;
  let owner = practiceOwner(state);
  let playerKey = state.profile?.clientKey || null;
  let label = state.profile?.name || myName(state);
  const q = new URLSearchParams(location.hash.split("?")[1] || "");
  // (update 187) anyone with players (a coach, a caddie, an analyst, the admin) can look at a player's practice
  // and launch monitor data: type their name above the tabs. Theirs is shown as it is (nothing to start or delete).
  let players = [];
  if (!coursePrep) {
    const team = effectiveTeam(state);
    if (state.isAdmin && !team.preview) { try { players = [...(await (await import("../store.js")).adminAllClients()).labels]; } catch { players = []; } }
    else if (team.isTeam) players = [...teamLabels(team.teamAccess)];
  }
  const viewKey = q.get("player") && players.some(([k]) => k === q.get("player")) ? q.get("player") : null;
  const viewing = viewKey ? players.find(([k]) => k === viewKey)[1] : null;
  if (viewKey) { owner = viewKey; playerKey = viewKey; label = viewing; }
  const whoBox = players.length ? (() => {
    const ME = "__mine";
    const go = (key) => { const h = key ? `#/practice?player=${encodeURIComponent(key)}` : "#/practice"; if (location.hash !== h) location.hash = h; };
    const pp = playerPicker(new Map([[ME, "My practice"], ...players]), (p) => go(p && p.key !== ME ? p.key : null), new Map([[ME, " "]]), ME);
    const inp = pp.node.querySelector("input");
    if (inp) inp.placeholder = "My practice \u00b7 type a player\u2019s name\u2026";
    if (viewKey) pp.preset(viewKey);
    inp?.addEventListener("focus", () => { if (inp.value) { inp.value = ""; inp.dispatchEvent(new Event("input")); } });
    inp?.addEventListener("blur", () => setTimeout(() => { if (!inp.value && viewKey) pp.preset(viewKey); }, 300));
    return el("div", { class: "pr-who" }, [pp.node, viewing ? el("p", { class: "muted small pr-who-note" }, `${viewing}\u2019s practice and launch monitor data, to look at. Their Plan tab shows the drills sent to them from Stats.`) : null]);
  })() : null;
  const ls = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  let cat = q.get("cat") || ls(LS_CAT) || "APP";
  if (!CATS[cat]) cat = "APP";
  let tool = q.get("tool") || ls(LS_TOOL) || "CUSTOM";
  // (an old link to Course Prep, or Sim Round, inside Practice: its own page now)
  if (!coursePrep && ["PREP", "ROUND"].includes(q.get("tool"))) { location.hash = "#/course-prep"; return; }
  if (coursePrep) tool = "PREP";
  else if (!TOOL_ORDER.includes(tool)) tool = "CUSTOM";
  let sessions = [];
  let view = { name: "home" }; // home | plan | play | summary (sessions and games) · round | roundEnd (rounds) · tool pages
  let lastKey = "";
  let saveTimer = null;
  let showHeat = true;
  const courseCache = new Map(); // cat -> { bucketId: { sgPer, n } }
  let roundsP = null;

  // Custom · Course Prep · Games · Launch Monitor Data (update 139); Custom has the four categories inside it
  const tools = el("nav", { class: "pr-tabs", "aria-label": "Practice" });
  const pills = el("div", { class: "seg pr-catseg", role: "group", "aria-label": "Category" });
  const body = el("div", { class: "pr-body" });
  /* (update 1214) Course Prep: Course Reports | Course Edges at the top (Course Edge moved here from Stats) */
  let prepTab = coursePrep && q.get("tab") === "edge" ? "edge" : "reports";
  const prepSeg = coursePrep ? el("div", { class: "pp-tabs prc-seg", role: "group", "aria-label": "Course Prep" }) : null;
  const drawPrepSeg = () => { if (!prepSeg) return; prepSeg.hidden = view.name !== "home";
    mount(prepSeg, [["reports", "Course Reports"], ["edge", "Course Edges"]].map(([v, l]) => { const b = el("button", { type: "button", class: `pp-tab${v === prepTab ? " on" : ""}`, "aria-pressed": String(v === prepTab) }, l);
      b.addEventListener("click", () => { if (v === prepTab) return; prepTab = v; lastKey = ""; draw(); }); return b; })); };
  mount(main, [el("div", { class: "pr-wrap" }, [whoBox, coursePrep ? prepSeg : tools, body])]);
  const pickTool = (t) => { tool = t; try { localStorage.setItem(LS_TOOL, t); } catch { /* */ } view = { name: "home" }; drawPills(); draw(); window.scrollTo(0, 0); };
  const pick = (c) => { cat = c; try { localStorage.setItem(LS_CAT, c); } catch { /* */ } view = { name: "home" }; drawPills(); draw(); };
  const drawPills = () => {
    mount(tools, TOOL_ORDER.map((t) => {
      const a = el("button", { type: "button", class: `pr-tab${t === tool ? " on" : ""}`, "aria-current": t === tool ? "page" : null }, TOOLS[t]);
      a.addEventListener("click", () => pickTool(t));
      return a;
    }));
    mount(pills, CAT_ORDER.map((c) => {
      const a = el("button", { type: "button", class: `seg-btn${c === cat ? " on" : ""}`, "aria-pressed": c === cat ? "true" : "false" }, [el("span", { class: "pr-pl-full" }, CATS[c].label), el("span", { class: "pr-pl-short", "aria-hidden": "true" }, { OTT: "Tee", APP: "Approach", ARG: "Short game", PUTT: "Putting" }[c])]);
      a.addEventListener("click", () => pick(c));
      return a;
    }));
  };

  // your rounds (the Tour Events file and your entered rounds), for "on course" by bucket
  const courseFor = async (c) => {
    if (courseCache.has(c)) return courseCache.get(c);
    roundsP ||= (async () => {
      const { loadSource } = await import("../reportGen.js");
      const [tour, entered] = await Promise.all([
        playerKey ? loadSource("tour", playerKey, label, { detail: false }).catch(() => null) : null,
        loadSource("entered", viewKey || myEntryKey(state), label).catch(() => null),
      ]);
      return [...(tour?.me?.rounds || []), ...(entered?.me?.rounds || [])];
    })();
    const res = courseByBucket(c, await roundsP);
    courseCache.set(c, res);
    return res;
  };

  let saveFor = null; // the session a save is waiting for
  function save(s, now = false) {
    if (viewKey) return Promise.resolve(); // (someone else's: look, don't change)
    clearTimeout(saveTimer);
    saveFor = s.id;
    const run = () => saveSession(owner, s).catch((err) => { console.error(err); flash?.("Couldn't save just now. It'll try again with the next shot.", "error"); });
    if (now) return run();
    saveTimer = setTimeout(run, 700);
  }

  /** Where the aim map's spread comes from: your club's pattern (Launch Monitor Data), else your practice pattern, else a typical one. */
  function aimFor(shot) {
    if (shot.kind === "putt") return null;
    const pats = bagPatterns(sessions, { min: 8 });
    if (shot.kind === "tee") {
      const club = shot.club === "Driver" ? "Driver" : shot.club === "3 wood" ? "3w" : null, p = club && pats[club];
      if (p?.carrySd != null) return { spread: { sx: Math.max(4, p.offlineSd), sy: Math.max(4, p.carrySd) }, label: `Aim map uses your ${club} pattern (${p.n} shots).` };
      const ps = personalSpread("OTT", sessions, shot.club);
      return ps ? { spread: ps, label: `Aim map uses your pattern (${ps.n} shots).` } : { spread: spreadFor(shot) };
    }
    if (shot.startDist > 50 && shot.startLie !== "Bunker") {
      const c = clubFor(pats, shot.startDist);
      if (c) return { spread: c, label: `Aim map uses your ${c.club} pattern (${c.n} shots).` };
    }
    const p = personalSpread(shot.startDist <= 50 ? "ARG" : "APP", sessions);
    if (p) return { spread: { sx: p.fx * shot.startDist, sy: p.fy * shot.startDist }, label: `Aim map uses your pattern (${p.n} shots).` };
    return { spread: spreadFor(shot) };
  }

  // what the tool pages get to work with
  const ctx = {
    body, uid, owner, state, flash, label, playerKey, save, coursePrep, previewClient,
    get sessions() { return sessions; },
    readOnly: !!viewKey, viewing,
    add(s) { sessions = [s, ...sessions.filter((x) => x.id !== s.id)]; },
    async remove(id) {
      if (viewKey) return false;
      // (if it doesn't delete, say so, rather than hiding it until the next visit)
      if (saveFor === id) { clearTimeout(saveTimer); saveFor = null; } // (a save still waiting would bring it back)
      try { await deleteSession(owner, id); } catch (err) { console.error(err); flash?.(`Couldn't delete that (${err.code || err.message}). If you haven't yet, republish the Firestore rules from the latest update.`, "error"); return false; }
      sessions = sessions.filter((x) => x.id !== id); return true;
    },
    /** A session row with a delete button beside it. */
    rowWithDelete(row, s, what = "session") {
      if (viewKey) return row;
      const del = el("button", { type: "button", class: "entry-del pr-sess-del", "aria-label": `Delete this ${what}`, title: `Delete this ${what}` }, "\u2715");
      del.addEventListener("click", async (e) => { e.stopPropagation(); if (!confirmAction(`Delete this ${what}? It can't be undone.`)) return; if (await ctx.remove(s.id)) draw(); });
      return el("div", { class: "pr-sess-wrap" }, [row, del]);
    },
    aimFor, newId: newSessionId,
    heat: { get on() { return showHeat; }, set(v) { showHeat = v; } },
    go(v) { view = v; draw(); window.scrollTo(0, 0); }, home() { view = { name: "home" }; draw(); window.scrollTo(0, 0); }, // (update 476: a new page starts at the top)
    get view() { return view; },
    playSession(s) { sessions = [s, ...sessions.filter((x) => x.id !== s.id)]; view = { name: "play", session: s, at: Math.max(0, s.shots.findIndex((x) => !x.result)) }; draw(); },
    showSummary(s) { view = { name: "summary", session: s }; draw(); },
    courseFor,
  };

  drawPills(); mount(body, el("p", { class: "muted pr-loading ta-loading" }, "Loading your practice\u2026"));
  // your clubs for the Club picker on each shot: your WITB bag, else the usual set (update 145)
  ctx.clubs = ["Driver", "3w", "5w", "4H", "4i", "5i", "6i", "7i", "8i", "9i", "PW", "50\u00b0", "54\u00b0", "58\u00b0"];
  // how far each club carries (course prep's target, update 153): Launch Monitor Data launch data, else your WITB stock yardage, else a typical carry
  const TYPICAL = { Driver: 275, "2w": 255, "3w": 245, "4w": 235, "5w": 225, "7w": 210, "2H": 230, "3H": 220, "4H": 210, "5H": 200, "6H": 190, "2i": 225, "3i": 215, "4i": 205, "5i": 195, "6i": 183, "7i": 172, "8i": 160, "9i": 148, PW: 136, AW: 124, GW: 120, SW: 100, LW: 85 };
  const stock = {};
  ctx.carryFor = (label) => {
    const t = normClub(label) || label;
    const pat = bagPatterns(sessions)[t];
    if (pat?.n >= 3 && pat.carry) return Math.round(pat.carry);
    if (stock[label]) return stock[label];
    if (TYPICAL[t]) return TYPICAL[t];
    const deg = parseFloat(String(t)); // a wedge by loft: 46° ~ 125 … 60° ~ 80
    return deg >= 44 && deg <= 64 ? Math.round(125 - (deg - 46) * 3.2) : null;
  };
  // (update 318) the club a shot of this length most likely is: the one whose carry (your launch data, else your
  // WITB stock yardage, else a typical carry) is nearest. Fills the Club picker in before you touch it.
  ctx.clubFor = (yds) => {
    const d = Number(yds);
    if (!(d > 0) || !ctx.clubs?.length) return null;
    let best = null;
    for (const c of ctx.clubs) { const carry = ctx.carryFor(c); if (!carry) continue; const gap = Math.abs(carry - d); if (!best || gap < best.gap) best = { c, gap }; }
    return best?.c || null;
  };
  /** A shot's club, filled in from its distance when none is picked yet (not putts). */
  ctx.prefillClub = (shot) => {
    if (!shot || shot.clubUsed || shot.unit === "ft" || shot.kind === "putt") return;
    const d = shot.startDist ?? (shot.kind === "tee" ? shot.carry || shot.hole : null);
    const c = ctx.clubFor(d);
    if (c) shot.clubUsed = c;
  };
  import("../bag.js").then(async (m) => { const bag = await m.getBag(uid); if (bag?.length) { ctx.clubs = [...bag].sort((a, b) => m.clubRank(m.clubLabel(a)) - m.clubRank(m.clubLabel(b))).map((c) => m.clubLabel(c)).filter((x) => x && !/putter/i.test(x)); for (const c of bag) { const y = Number(c.yards); if (y > 0) stock[m.clubLabel(c)] = y; } } }).catch(() => {});
  try { sessions = await listSessions(owner, { oldUid: !viewKey && owner !== uid ? uid : null }); } catch (err) { console.error(err); flash?.("Couldn't load your practice sessions. Check your connection.", "error"); }
  drawPills(); draw();

  async function draw() {
    // a new page starts at the top; the next shot (or hole) keeps you where you are (update 152)
    const key = `${view.name}:${view.session?.id ?? ""}:${cat}:${tool}`;
    if (key !== lastKey) { lastKey = key; try { window.scrollTo({ top: 0 }); } catch { /* */ } }
    if (view.name === "play") return drawPlay();
    if (view.name === "monitorUpload") return drawMonitorUpload(view.session);
    if (view.name === "summary") return drawSummary(view.session);
    drawPrepSeg();
    if (coursePrep && prepTab === "edge" && view.name === "home") return drawEdges();
    if (["round", "roundEnd", "prepCourse", "prepNew", "prepRandom", "prepMenu", "prepMaps", "prepHistory", "prepHeat", "prepInsights", "simLab", "simZones", "simPlay"].includes(view.name) || (tool === "PREP" && view.name === "home")) {
      const m = await import("./practiceRound.js");
      return m.render(ctx);
    }
    if (view.name.startsWith("game")) { const m = await import("./practiceGames.js"); return m.render(ctx); }
    if (tool === "BAG" || view.name.startsWith("bag")) { const m = await import("./practiceClubs.js"); return m.render(ctx); }
    if (view.name.startsWith("drill") || (tool === "PLAN" && view.name === "home")) { const m = await import("./practicePlan.js"); return m.render(ctx); }
    if (view.name === "plan") return drawPlan();
    return drawHome();
  }

  /* (update 1214) Course Edges: the header's player (else your own) */
  let edgeSub = null;
  async function drawEdges() {
    const { currentPlayer, onCurrent } = await import("../current.js");
    if (!edgeSub) edgeSub = onCurrent(() => { if (!body.isConnected) { edgeSub?.(); edgeSub = null; return; } if (prepTab === "edge" && view.name === "home") draw(); });
    const p = currentPlayer() || (playerKey ? { key: playerKey, label } : null);
    if (!p) { mount(body, el("section", { class: "panel prc-panel prc-v2" }, el("p", { class: "muted" }, "Pick a player at the top of the page to see where they gain the most on the field."))); return; }
    const box = el("section", { class: "panel prc-panel prc-v2 prc-edge" }); mount(body, box);
    try { await (await import("./courseFit.js")).fitTab(box, p.key, p.label || p.key.replace(/^c_/, "")); }
    catch (e) { console.error(e); mount(box, el("p", { class: "muted" }, "Couldn\u2019t load the course edges just now.")); }
  }

  /* =============================================== home: your practice in this category =============================================== */
  async function drawHome() {
    const mine = sessions.filter((s) => s.cat === cat);
    const done = mine.filter((s) => s.status === "done"), actives = mine.filter((s) => s.status === "active");
    const startBtn = el("button", { type: "button", class: "btn pr-start" }, "＋  Start new practice session");
    startBtn.addEventListener("click", () => { view = { name: "plan" }; draw(); });
    const head = el("section", { class: "panel pr-hero" }, [
      el("div", { class: "pr-hero-main" }, [el("p", { class: "pr-eyebrow" }, viewKey ? `${viewing} \u00b7 Custom practice` : "Custom practice"), pills, el("h1", {}, CATS[cat].label), viewKey ? null : el("p", { class: "muted pr-lede" }, LEDE[cat])]),
      viewKey ? null : startBtn,
    ]);
    const resume = viewKey ? [] : actives.map((active) => {
      const left = active.shots.filter((s) => !s.result).length;
      const b = el("button", { type: "button", class: "btn ghost" }, "Resume");
      b.addEventListener("click", () => ctx.playSession(active));
      const x = el("button", { type: "button", class: "link danger" }, "Discard");
      x.addEventListener("click", async () => { if (!confirmAction("Discard this unfinished session?")) return; if (await ctx.remove(active.id)) draw(); });
      return el("section", { class: "panel pr-resume" }, [el("div", {}, [el("strong", {}, "Session in progress"), el("span", { class: "muted" }, ` \u00b7 ${active.shots.length - left} of ${active.shots.length} shots \u00b7 ${new Date(active.startedAt).toLocaleDateString()}`)]), el("div", { class: "pr-row" }, [b, x])]);
    });
    if (!done.length) {
      mount(body, [head, ...resume, viewKey ? el("section", { class: "panel pr-empty" }, el("p", { class: "muted" }, `${viewing} hasn\u2019t finished any ${CATS[cat].label.toLowerCase()} practice yet.`)) : el("section", { class: "panel pr-empty" }, [
        el("h2", {}, "How it works"),
        el("ol", {}, HOW[cat].map((t) => el("li", {}, t))),
      ])]);
      return;
    }
    const allShots = done.flatMap((s) => s.shots || []);
    const all = summarize(cat, allShots);
    const recent = done.filter((s) => Date.now() - Date.parse(s.startedAt) < 30 * 864e5);
    const recentSum = summarize(cat, recent.flatMap((s) => s.shots || []));
    const tiles = el("div", { class: "pr-tiles" }, [
      tile("Sessions", String(done.length)), tile("Shots", String(all.n)),
      tile("SG / shot", SG(all.sgPer), sgCls(all.sgPer), "all time, vs Tour baselines"), tile("Last 30 days", SG(recentSum.sgPer), sgCls(recentSum.sgPer), `${recentSum.n} shots`),
      ...keyTiles(cat, all),
    ]);
    const trend = [...done].reverse().map((s) => ({ label: new Date(s.startedAt).toLocaleDateString(), v: s.summary?.sgPer ?? summarize(cat, s.shots).sgPer ?? 0 }));
    const course = await courseFor(cat).catch(() => ({}));
    if (view.name !== "home") return;
    const table = bucketTable(cat, all.byBucket, course);
    const list = el("div", { class: "pr-sessions" }, done.map((s) => {
      const sm = s.summary || summarize(cat, s.shots);
      const g = gameOf(s);
      const row = el("button", { type: "button", class: "pr-sess" }, [
        el("span", { class: "pr-sess-d" }, [new Date(s.startedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }), g ? el("span", { class: "pr-sess-tag" }, g.title) : null]),
        el("span", { class: "muted" }, `${sm.n} shots`),
        el("strong", { class: sgCls(sm.sg) }, SG(sm.sg, 1)),
        el("span", { class: `pr-sess-per ${sgCls(sm.sgPer)}` }, `${SG(sm.sgPer)} / shot`),
      ]);
      row.addEventListener("click", () => { view = { name: "summary", session: s }; draw(); });
      return ctx.rowWithDelete(row, s, g ? "game" : "session");
    }));
    mount(body, [head, ...resume,
      el("section", { class: "panel" }, [el("h2", {}, viewKey ? `${viewing}\u2019s practice` : "Your practice"), tiles, trend.length > 1 ? el("div", { class: "pr-chart" }, [el("p", { class: "pr-cap" }, "Strokes gained per shot, session by session"), trendSvg(trend)]) : null]),
      el("section", { class: "panel" }, [el("h2", {}, "By distance"), el("p", { class: "muted small" }, "Practice against your strokes gained per shot on the course (Tour Events and Enter New Round), on the same baseline."), table]),
      patternPanel(cat, allShots.filter((s) => s.result).slice(-150), "Your pattern (last 150 shots)"),
      el("section", { class: "panel" }, [el("h2", {}, "Sessions"), list]),
    ]);
  }

  /* =============================================== plan a session =============================================== */
  async function drawPlan() {
    const buckets = BUCKETS[cat];
    const course = await courseFor(cat).catch(() => ({}));
    const pastAll = summarize(cat, sessions.filter((s) => s.cat === cat && s.status === "done").flatMap((s) => s.shots || []));
    let total = DEF_TOTAL[cat];
    let mode = "even"; // even | focus | custom
    let counts = {};
    // (update 376) Focus on weak spots: only the distances where you lose strokes (on course, else in practice), more
    // shots the more you lose; none losing (or no numbers yet): even
    const sgAt = (b) => (course[b.id]?.n >= 8 ? course[b.id].sgPer : pastAll.byBucket.find((x) => x.id === b.id)?.sgPer);
    const weightsFor = (m) => {
      if (m !== "focus") return buckets.map(() => 1);
      const w = buckets.map((b) => { const v = sgAt(b); return v != null && v < -0.0005 && !off.has(b.id) ? -v : 0; });
      return w.some((v) => v > 0) ? w : buckets.map(() => 1);
    };
    // (update 160) tick a club / distance off and its shots go to the ones still on (225-250 starts off)
    const off = new Set(buckets.filter((b) => cat === "APP" && b.lo >= 225).map((b) => b.id));
    const reflow = () => {
      const w = weightsFor(mode).map((v, i) => (off.has(buckets[i].id) ? 0 : v));
      if (!w.some((v) => v > 0)) { buckets.forEach((b) => { counts[b.id] = 0; }); return; }
      distribute(total, w).forEach((n, i) => { counts[buckets[i].id] = n; });
    };
    const toggleRow = (b, on) => {
      if (on) off.delete(b.id); else off.add(b.id);
      if (mode === "custom" && !on) {
        // keep the counts you set, and share this one's out across the rest by how many each has
        const n = counts[b.id] || 0, rest = buckets.filter((x) => !off.has(x.id));
        counts[b.id] = 0;
        if (rest.length) distribute(n, rest.map((x) => (counts[x.id] || 0) + 0.01)).forEach((k, i) => { counts[rest[i].id] = (counts[rest[i].id] || 0) + k; });
      } else { if (mode === "custom") mode = "even"; reflow(); }
      drawRows(); drawModes();
    };
    reflow();
    const mixes = Object.fromEntries((MIXES[cat] || []).map((m) => [m.id, Object.fromEntries(m.options.map(([k, , d]) => [k, d]))]));
    let stimp = 11;

    const totalVal = el("strong", { class: "pr-total-v" }, String(total));
    const stepBtn = (txt, fn, label) => { const b = el("button", { type: "button", class: "pr-step", "aria-label": label }, txt); b.addEventListener("click", fn); return b; };
    const setTotal = (v) => { total = Math.max(1, Math.min(150, v)); totalVal.textContent = String(total); if (mode === "custom") mode = "even"; reflow(); drawRows(); drawModes(); };
    const totalBox = el("div", { class: "pr-total" }, [el("span", { class: "rd-label" }, "Shots"), el("div", { class: "pr-stepper" }, [stepBtn("−", () => setTotal(total - (total > 20 ? 5 : 1)), "Fewer shots"), totalVal, stepBtn("+", () => setTotal(total + (total >= 20 ? 5 : 1)), "More shots")])]);
    const modes = el("div", { class: "seg seg-sm pr-modes", role: "group", "aria-label": "Spread the shots" });
    const drawModes = () => mount(modes, [["even", "Even"], ["focus", "Focus on weak spots"]].map(([m, l]) => {
      const b = el("button", { type: "button", class: `seg-btn${mode === m ? " on" : ""}` }, l);
      b.addEventListener("click", () => {
        mode = m; reflow(); drawRows(); drawModes();
        if (m === "focus" && !buckets.some((x) => { const v = sgAt(x); return v != null && v < -0.0005 && !off.has(x.id); })) flash?.("No distances where you\u2019re losing strokes yet, so the shots are spread evenly.", "ok");
      });
      return b;
    }));
    const rows = el("div", { class: "pr-brows" });
    const drawRows = () => {
      const max = Math.max(1, ...buckets.map((b) => counts[b.id] || 0));
      mount(rows, [
        el("div", { class: "pr-brow head" }, [el("span", {}, cat === "OTT" ? "Club" : "Distance"), el("span", {}, "Course"), el("span", {}, "Practice"), el("span", {}, "Shots")]),
        ...buckets.map((b) => {
          const c = course[b.id], pr = pastAll.byBucket.find((x) => x.id === b.id);
          const v = el("span", { class: "pr-cnt" }, String(counts[b.id] || 0));
          const set = (d) => { if (off.has(b.id)) off.delete(b.id); counts[b.id] = Math.max(0, (counts[b.id] || 0) + d); mode = "custom"; total = buckets.reduce((t, x) => t + (counts[x.id] || 0), 0); totalVal.textContent = String(total); drawRows(); drawModes(); };
          const cb = el("input", { type: "checkbox", class: "pr-bon", checked: !off.has(b.id), "aria-label": `Practice ${b.label}` });
          cb.addEventListener("change", () => toggleRow(b, cb.checked));
          return el("div", { class: `pr-brow${off.has(b.id) ? " off" : ""}` }, [
            el("label", { class: "pr-bl" }, [el("span", { class: "pr-bl-t" }, [cb, b.label]), el("i", { class: "pr-bbar", style: `--w:${((counts[b.id] || 0) / max) * 100}%` })]),
            el("span", { class: `pr-bv ${sgCls(c?.sgPer)}`, title: c?.n ? `${Math.round(c.n)} shots on course` : "No shots on course yet" }, c?.n ? SG(c.sgPer) : "—"),
            el("span", { class: `pr-bv ${sgCls(pr?.sgPer)}`, title: pr?.n ? `${pr.n} practice shots` : "Not practiced yet" }, pr?.n ? SG(pr.sgPer) : "—"),
            el("span", { class: "pr-stepper sm" }, [stepBtn("−", () => set(-1), `Fewer at ${b.label}`), v, stepBtn("+", () => set(1), `More at ${b.label}`)]),
          ]);
        }),
      ]);
    };
    drawRows(); drawModes();
    const mixBox = el("div", { class: "pr-mixes" }, (MIXES[cat] || []).map((m) => {
      const box = el("div", { class: "pr-mix" });
      const drawMix = () => {
        const sum = Object.values(mixes[m.id]).reduce((a, b) => a + b, 0) || 1;
        mount(box, [el("span", { class: "rd-label" }, m.label), ...m.options.map(([k, l, d0]) => {
          const val = el("span", { class: "pr-cnt" }, `${Math.round((mixes[m.id][k] / sum) * 100)}%`);
          const set = (d) => { mixes[m.id][k] = Math.max(0, mixes[m.id][k] + d); drawMix(); };
          // (update 376) untick a choice to leave it out (its share goes to the rest); tick it again for its usual share
          const on = mixes[m.id][k] > 0;
          const cb = el("input", { type: "checkbox", class: "pr-bon", checked: on, "aria-label": `Include ${l}` });
          cb.addEventListener("change", () => {
            if (!cb.checked && Object.entries(mixes[m.id]).filter(([kk, v]) => kk !== k && v > 0).length === 0) { cb.checked = true; flash?.(`Keep at least one ${m.label.toLowerCase()}.`, "error"); return; }
            mixes[m.id][k] = cb.checked ? (d0 || 10) : 0; drawMix();
          });
          return el("div", { class: `pr-mixrow${on ? "" : " off"}` }, [el("label", { class: "pr-bl-t" }, [cb, l]), el("span", { class: "pr-stepper sm" }, [stepBtn("−", () => set(-5), `Less ${l}`), val, stepBtn("+", () => set(5), `More ${l}`)])]);
        })]);
      };
      drawMix();
      return box;
    }));
    const stimpIn = cat === "PUTT" ? el("input", { type: "number", inputmode: "decimal", min: 7, max: 15, step: 0.5, value: stimp, "aria-label": "Green speed (stimp)" }) : null;
    stimpIn?.addEventListener("input", () => { stimp = Number(stimpIn.value) || 11; });
    // a launch monitor: hit the shots, load its file at the end (update 145)
    const monCb = null, monRow = null; // (update 152: no launch monitor sessions; that's Launch Monitor Data)
    const go = el("button", { type: "button", class: "btn pr-go" }, "Build my session \u25B6");
    go.addEventListener("click", async () => {
      const plan = { cat, counts: { ...counts }, mixes, stimp };
      const shots = generateShots(plan);
      if (!shots.length) { flash?.("Add some shots first.", "error"); return; }
      const s = { id: newSessionId(), cat, status: "active", startedAt: new Date().toISOString(), plan: { counts: plan.counts, mixes, stimp, total: shots.length }, shots, playerKey: playerKey || myEntryKey(state), playerLabel: label, ...(monCb?.checked ? { monitor: true } : {}) };
      save(s);
      ctx.playSession(s);
    });
    const back = el("button", { type: "button", class: "link" }, "← Back");
    back.addEventListener("click", () => { view = { name: "home" }; draw(); });
    mount(body, [
      el("p", { class: "crumb" }, back),
      el("section", { class: "panel pr-plan" }, [
        el("div", { class: "pr-plan-head" }, [el("div", {}, [el("p", { class: "pr-eyebrow" }, `New session · ${CATS[cat].label}`), el("h1", {}, "Plan your session")]), totalBox]),
        el("div", { class: "pr-plan-grid" }, [
          el("div", {}, [el("div", { class: "pr-sub" }, [el("h2", {}, cat === "OTT" ? "Clubs" : "Distances"), modes]), rows,
            el("p", { class: "muted small" }, `Untick a ${cat === "OTT" ? "club" : "distance"} to leave it out: its shots go to the rest. On course and practice: strokes gained per shot against the Tour baselines (0.00). “Focus on weak spots” puts the shots only where you lose strokes, more where you lose the most.`)]),
          el("div", {}, [el("h2", {}, "Mix"), mixBox, stimpIn ? el("label", { class: "pr-stimp" }, [el("span", { class: "rd-label" }, "Green speed (stimp)"), stimpIn]) : null,
            el("p", { class: "muted small" }, "Every shot is drawn at random from this plan, in a random order, so no two in a row are the same.")]),
        ]),
        monRow, go,
      ]),
      cat === "PUTT" ? spotsPanel() : null,
    ]);
  }

  /* ---------------- your own putting spots (update 151): real putts you can get to, with your aim ---------------- */
  function spotsPanel() {
    const box = el("section", { class: "panel pr-spots" });
    let spots = null, perSpot = 3;
    const picked = new Set();
    const stepBtn = (txt, fn, lbl) => { const b = el("button", { type: "button", class: "pr-step", "aria-label": lbl }, txt); b.addEventListener("click", fn); return b; };
    const num = (attrs) => el("input", { type: "number", inputmode: "decimal", step: 0.5, ...attrs });
    const sel = (vals, cur, lbl) => el("select", { "aria-label": lbl }, vals.map(([v, l]) => el("option", { value: String(v), selected: v === cur }, l)));
    // (update 157) the fall line: a clock time (6 o'clock: straight uphill) and how severe
    const CLK = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((v) => [v, `${v} o'clock${v === 12 ? " (downhill)" : v === 6 ? " (uphill)" : ""}`]);
    const SEVS = [0, 1, 2, 3].map((v) => [v, FALL_SEV[v]]);
    const spotFall = (sp) => (sp?.fall ? sp.fall : sp ? fallOf({ side: sp.side, fwd: sp.fwd }) : { clock: 12, sev: 0 });
    function form(sp = null) {
      const name = el("input", { maxLength: 40, placeholder: "e.g. Practice green, back left", value: sp?.name || "" });
      const dist = num({ min: 1, max: 90, value: sp?.dist ?? "", placeholder: "ft" });
      const f0 = spotFall(sp), clk = sel(CLK, f0.clock, "Fall line"), sevSel = sel(SEVS, Math.min(3, Math.round(f0.sev)), "Slope");
      const ok = el("button", { type: "submit", class: "btn" }, sp ? "Save spot" : "Add spot");
      const cancel = el("button", { type: "button", class: "link" }, "Cancel");
      cancel.addEventListener("click", () => drawList());
      return el("form", { class: "stack pr-spot-form", onSubmit: async (e) => {
        e.preventDefault();
        const d = Number(dist.value);
        if (!(d > 0)) { flash?.("Enter how long the putt is (feet).", "error"); dist.focus(); return; }
        const next = { id: sp?.id || newSessionId(), name: name.value.trim(), dist: d, ...(() => { const f = withFall({}, Number(clk.value), Number(sevSel.value)); return { side: f.side, fwd: f.fwd, fall: f.fall }; })(), createdAt: sp?.createdAt || new Date().toISOString() };
        ok.disabled = true;
        try { await saveSpot(owner, next); spots = [...spots.filter((x) => x.id !== next.id), next]; picked.add(next.id); drawList(); }
        catch (err) { console.error(err); ok.disabled = false; flash?.("Couldn't save that spot. Check your connection.", "error"); }
      } }, [
        el("div", { class: "inline-form" }, [el("label", {}, ["Name (optional)", name]), el("label", {}, ["Length (ft)", dist])]),
        el("div", { class: "inline-form" }, [el("label", {}, ["Fall line", clk]), el("label", {}, ["Slope", sevSel])]),
        el("div", { class: "thread-actions" }, [ok, cancel]),
      ]);
    }
    function drawList(editing = null) {
      if (!spots) return;
      const list = el("ul", { class: "pr-spot-list" }, spots.map((sp) => {
        if (editing === sp.id) return el("li", {}, form(sp));
        const cb = el("input", { type: "checkbox", checked: picked.has(sp.id), "aria-label": `Practice ${sp.name || `${sp.dist} ft`}` });
        cb.addEventListener("change", () => { if (cb.checked) picked.add(sp.id); else picked.delete(sp.id); drawGo(); });
        const ed = el("button", { type: "button", class: "link" }, "Edit");
        ed.addEventListener("click", () => drawList(sp.id));
        const del = el("button", { type: "button", class: "link danger", "aria-label": "Delete this spot" }, "\u2715");
        del.addEventListener("click", async () => {
          if (!confirmAction(`Delete ${sp.name || "this spot"}?`)) return;
          try { await deleteSpot(owner, sp.id); spots = spots.filter((x) => x.id !== sp.id); picked.delete(sp.id); drawList(); } catch { flash?.("Couldn't delete it.", "error"); }
        });
        return el("li", { class: "pr-spot" }, [cb, el("div", {}, [el("strong", {}, `${sp.dist} ft${sp.name ? ` \u00b7 ${sp.name}` : ""}`),
          el("p", { class: "muted small" }, `Fall line: ${fallText({ side: sp.side, fwd: sp.fwd, fall: sp.fall })}`)]), el("span", { class: "row-actions" }, [ed, del])]);
      }));
      const add = el("button", { type: "button", class: "btn ghost" }, "\uFF0B  Add a spot");
      add.addEventListener("click", () => mount(adder, form()));
      const adder = el("div", {}, editing ? null : add);
      mount(box, [
        el("div", { class: "pr-sub" }, [el("div", {}, [el("h2", {}, "My putting spots"), el("p", { class: "muted small" }, "Real putts you can get to: how long, and which way they fall and how much. Then practice them, as many times each as you like.")])]),
        spots.length ? list : el("p", { class: "muted" }, "No spots yet."), adder, goRow,
      ]);
      drawGo();
    }
    const perVal = el("strong", { class: "pr-cnt" });
    const goBtn = el("button", { type: "button", class: "btn pr-go" }, "Practice my spots \u25B6");
    const goRow = el("div", { class: "pr-spot-go" }, [el("span", { class: "rd-label" }, "Putts at each"), el("span", { class: "pr-stepper sm" }, [stepBtn("\u2212", () => { perSpot = Math.max(1, perSpot - 1); drawGo(); }, "Fewer"), perVal, stepBtn("+", () => { perSpot = Math.min(20, perSpot + 1); drawGo(); }, "More")]), goBtn]);
    const drawGo = () => { perVal.textContent = String(perSpot); goRow.hidden = !spots?.length; goBtn.disabled = !picked.size; };
    goBtn.addEventListener("click", () => {
      const use = spots.filter((x) => picked.has(x.id));
      if (!use.length) return;
      // every spot in turn, round and round (spot 1, 2, 3, then 1, 2, 3 again…)
      const shots = [];
      for (let k = 0; k < perSpot; k++) for (const sp of use) { const f = spotFall(sp); shots.push(withFall({ kind: "putt", startLie: "Green", startDist: sp.dist, spot: sp.name || "", spotId: sp.id, i: shots.length + 1 }, f.clock, f.sev)); }
      const s = { id: newSessionId(), cat: "PUTT", status: "active", startedAt: new Date().toISOString(), plan: { counts: {}, mixes: {}, stimp: 11, total: shots.length, spots: use.map((x) => x.id) }, shots, playerKey: playerKey || myEntryKey(state), playerLabel: label };
      save(s);
      ctx.playSession(s);
    });
    mount(box, el("p", { class: "muted ta-loading" }, "Loading your spots\u2026"));
    listSpots(owner).then((list) => { spots = list; list.forEach((x) => picked.add(x.id)); drawList(); }).catch((err) => { console.error(err); spots = []; drawList(); });
    return box;
  }

  /* =============================================== play a session (or a game) =============================================== */
  function drawPlay() {
    const s = view.session, shots = s.shots, game = gameOf(s);
    const at = Math.max(0, Math.min(shots.length - 1, view.at ?? 0));
    const shot = shots[at];
    const go = (i) => { view.at = Math.max(0, Math.min(shots.length - 1, i)); draw(); };
    const count = el("span", { class: "muted pr-count" });
    const prog = el("i");
    const right = el("strong", { class: "pr-sgsum" });
    const live = game ? el("div", { class: "pr-game-live", "aria-live": "polite" }) : null;
    const update = () => {
      const doneN = shots.filter((x) => x.result).length;
      count.textContent = `${doneN} / ${shots.length}`;
      prog.style.setProperty("--w", `${(doneN / shots.length) * 100}%`);
      if (game) {
        const g = gameProgress(game, s), pb = personalBest(game, sessions);
        right.textContent = `${fmtGameScore(game, g.score)} ${scoringOf(game).sg ? "SG" : scoringOf(game).unit === "makes" ? "made" : "pts"}`;
        live.className = `pr-game-live ${g.status}`;
        mount(live, [el("span", {}, [el("strong", {}, targetText(game)), pb != null ? ` \u00b7 Best ${fmtGameScore(game, pb)}` : ""]), el("span", {}, g.need || "")]);
      } else right.textContent = SG(scored(shots).reduce((t, x) => t + x.sg, 0));
    };
    const finish = el("button", { type: "button", class: "btn ghost pr-finish" }, "Finish");
    finish.addEventListener("click", () => finishSession(s));
    const monitor = (shot.kind === "tee" || shot.kind === "green") && s.cat !== "ARG" ? monitorButton(s, at, (n) => { flash?.(`Filled ${n} shot${n === 1 ? "" : "s"} from the file.`, "ok"); draw(); }) : null;
    if (!game) ctx.prefillClub(shot); // (update 318)
    const card = shotCard({
      // a game (update 153): aim straight down the middle (or at the pin), the club the game says, no aim map
      shot, stimp: s.plan?.stimp || 11, aim: game ? null : aimFor(shot), fixedAim: !!game, eyebrow: `${game ? `${game.title} \u00b7 ` : ""}Shot ${at + 1} of ${shots.length}`,
      onPrev: at > 0 ? () => go(at - 1) : null, onNext: at < shots.length - 1 ? () => go(at + 1) : null,
      onResult: (r) => { shot.result = r || undefined; shot.sg = r ? scoreShot(shot) : null; save(s); update(); },
      next: at === shots.length - 1
        ? { label: s.monitor ? "Done \u2014 load the file \u203A" : game ? "Finish game \u2713" : "Finish session \u2713", onClick: () => finishSession(s), always: !!s.monitor }
        : { label: "Next shot \u203A", onClick: () => go(at + 1), always: !!s.monitor },
      more: [finish], heat: ctx.heat,
      clubs: game ? null : ctx.clubs, onClub: () => save(s), monitor: !!s.monitor,
      onStimp: (v) => { s.plan = { ...(s.plan || {}), stimp: v }; save(s); },
    });
    const bar = el("div", { class: "pr-bar" }, [
      el("div", { class: "pr-bar-l" }, [el("strong", {}, game ? game.title : CATS[s.cat].label), count]),
      el("div", { class: "pr-prog" }, prog),
      el("div", { class: "pr-bar-r" }, [el("span", { class: "muted small" }, game ? "Score" : "Session"), right]),
    ]);
    const list = el("details", { class: "panel pr-list" }, [el("summary", {}, "Shot list"), el("ol", {}, shots.map((x, i) => {
      const li = el("li", { class: i === at ? "on" : "" }, [el("span", {}, shotTitle(x)), el("span", { class: sgCls(x.sg) }, x.result ? (game && !scoringOf(game).sg ? `${pointsFor(game, x)} pt` : SG(x.sg)) : "")]);
      li.addEventListener("click", () => go(i));
      return li;
    }))]);
    update();
    mount(body, [bar, live, card, list]);
  }

  async function finishSession(s, { afterFile = false } = {}) {
    // a launch monitor session: load the file first (it fills the shots in order)
    if (s.monitor && !afterFile && s.shots.some((x) => !x.result)) { view = { name: "monitorUpload", session: s }; draw(); return; }
    const game = gameOf(s);
    const done = s.shots.filter((x) => x.result);
    if (!done.length) {
      if (!confirmAction(`No shots entered yet. Discard this ${game ? "game" : "session"}?`)) return;
      await ctx.remove(s.id);
      view = { name: "home" }; draw(); return;
    }
    const partial = done.length < s.shots.length;
    if (partial && !confirmAction(game ? `Finish with ${done.length} of ${s.shots.length} shots? An unfinished game doesn't count for your best.` : `Finish with ${done.length} of ${s.shots.length} shots? The rest are left out.`)) return;
    if (game) {
      const before = personalBest(game, sessions.filter((x) => x.id !== s.id));
      const g = gameProgress(game, s);
      s.game = { score: g.score, target: game.target, passed: !partial && passedIt(game, g.score), complete: !partial,
        best: !partial && (before == null || (isLow(game) ? g.score < before : g.score > before)) };
    }
    s.shots = done;
    s.status = "done";
    s.finishedAt = new Date().toISOString();
    const sm = summarize(s.cat, s.shots);
    s.summary = { n: sm.n, sg: sm.sg, sgPer: sm.sgPer };
    await save(s, true);
    view = { name: "summary", session: s }; draw();
  }

  /* =============================================== a session's (or game's) results =============================================== */
  async function drawSummary(s) {
    const game = gameOf(s);
    const sm = summarize(s.cat, s.shots);
    const course = await courseFor(s.cat).catch(() => ({}));
    const back = el("button", { type: "button", class: "link" }, "\u2190 Back");
    back.addEventListener("click", () => { view = { name: "home" }; draw(); });
    const del = viewKey ? null : el("button", { type: "button", class: "link danger" }, game ? "Delete game" : "Delete session");
    del?.addEventListener("click", async () => { if (!confirmAction("Delete this? It can't be undone.")) return; await ctx.remove(s.id); view = { name: "home" }; draw(); });
    const again = el("button", { type: "button", class: "btn" }, game ? "\u21BB  Play again" : "\uFF0B  New session");
    again.addEventListener("click", async () => {
      if (game) { const m = await import("./practiceGames.js"); m.startGame(ctx, game); return; }
      view = { name: "plan" }; draw();
    });
    const shotRows = scored(s.shots).map((x) => el("tr", {}, [
      el("td", { class: "num" }, String(x.i)), el("td", {}, shotTitle(x)), el("td", { class: `num ${sgCls(x.sg)}` }, SG(x.sg)), el("td", {}, resultText(x)),
      game && !scoringOf(game).sg ? el("td", { class: "num" }, String(pointsFor(game, x))) : null,
    ]));
    const date = new Date(s.startedAt).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
    const hero = game
      ? el("section", { class: `panel pr-sum-hero pr-game-hero ${s.game?.passed ? "passed" : "failed"}` }, [
        el("div", {}, [el("p", { class: "pr-eyebrow" }, `${game.title} \u00b7 ${date}`),
          el("div", { class: "pr-big" }, [el("strong", {}, fmtGameScore(game, s.game?.score)), el("span", {}, scoringOf(game).sg ? "strokes gained" : scoringOf(game).unit)]),
          el("p", { class: "pr-verdict" }, [s.game?.passed ? "\u2713 Target beaten" : s.game?.complete === false ? "Unfinished" : "Target missed", ` (${targetText(game).toLowerCase()})`, s.game?.best ? el("span", { class: "pr-pb" }, "New personal best") : ""]),
          el("p", { class: "muted" }, `${sm.n} shots \u00b7 ${SG(sm.sg)} strokes gained vs Tour baselines`)]),
        again])
      : el("section", { class: "panel pr-sum-hero" }, [
        el("div", {}, [el("p", { class: "pr-eyebrow" }, `${CATS[s.cat].label} \u00b7 ${date}`),
          el("div", { class: "pr-big" }, [el("strong", { class: sgCls(sm.sg) }, SG(sm.sg, 2)), el("span", {}, "strokes gained vs Tour baselines")]),
          el("p", { class: "muted" }, `${sm.n} shots \u00b7 ${SG(sm.sgPer)} a shot`)]),
        again]);
    mount(body, [
      el("p", { class: "crumb pr-crumb" }, [back, del]),
      hero,
      el("section", { class: "panel" }, [el("div", { class: "pr-tiles" }, keyTiles(s.cat, sm))]),
      game ? null : el("section", { class: "panel" }, [el("h2", {}, "By distance"), bucketTable(s.cat, sm.byBucket, course, true)]),
      patternPanel(s.cat, scored(s.shots), "Where they finished"),
      el("section", { class: "panel" }, [el("h2", {}, "Shot by shot"), el("div", { class: "table-scroll" }, el("table", { class: "plain pr-shots" }, [
        el("thead", {}, el("tr", {}, [el("th", { class: "num" }, "#"), el("th", {}, "Shot"), el("th", { class: "num" }, "SG"), el("th", {}, "Result"), game && !scoringOf(game).sg ? el("th", { class: "num" }, "Pts") : null])), el("tbody", {}, shotRows)]))]),
    ]);
  }

  /* --------------------------------------------- a launch monitor session: its file, at the end --------------------------------------------- */
  function drawMonitorUpload(s) {
    const n = s.shots.length, game = gameOf(s);
    const input = el("input", { type: "file", accept: ".csv,text/csv", class: "visually-hidden" });
    const status = el("p", { class: "muted", role: "status" });
    input.addEventListener("change", async () => {
      const f = input.files[0]; input.value = "";
      if (!f) return;
      try {
        const rows = readLaunchMonitor(await f.text());
        // the file's shots, in order, fill this session's shots, in order
        const k = Math.min(rows.length, n);
        for (let i = 0; i < k; i++) { const sh = s.shots[i]; sh.result = resultFromMonitor(sh, rows[i]); sh.sg = scoreShot(sh); if (rows[i].club && !sh.clubUsed) sh.clubUsed = rows[i].club; }
        status.textContent = rows.length === n ? `All ${n} shots matched.` : rows.length > n ? `The file has ${rows.length} shots; the first ${n} were used.` : `The file has ${rows.length} of the ${n} shots; the rest are left out.`;
        await save(s, true);
        finishSession(s, { afterFile: true });
      } catch (err) { status.textContent = err.message || "Couldn't read that file."; }
    });
    const back = el("button", { type: "button", class: "link" }, "\u2190 Back to the shots");
    back.addEventListener("click", () => { view = { name: "play", session: s, at: n - 1 }; draw(); });
    mount(body, [el("p", { class: "crumb" }, back), el("section", { class: "panel pr-plan" }, [
      el("p", { class: "pr-eyebrow" }, game ? game.title : CATS[s.cat].label), el("h1", {}, "Load your launch monitor file"),
      el("p", {}, `This ${game ? "game" : "session"} had ${n} shots. Export this session's shots from your launch monitor as a CSV (Carry, Total, and Side or Offline columns) and load it: the first shot in the file fills shot 1, the second shot 2, and so on.`),
      el("label", { class: "btn pr-go pr-file" }, ["\u21E7  Load the file", input]),
      status,
    ])]);
  }

  /* --------------------------------------------- pieces --------------------------------------------- */
  function monitorButton(s, at, done) {
    const input = el("input", { type: "file", accept: ".csv,text/csv", class: "visually-hidden" });
    input.addEventListener("change", async () => {
      const f = input.files[0]; input.value = "";
      if (!f) return;
      try {
        const rows = readLaunchMonitor(await f.text());
        // fill the shots without a result, in order, from this one on
        let k = 0;
        for (let i = at; i < s.shots.length && k < rows.length; i++) {
          const sh = s.shots[i];
          if (sh.result) continue;
          sh.result = resultFromMonitor(sh, rows[k++]); sh.sg = scoreShot(sh);
        }
        save(s, true);
        view.at = Math.min(s.shots.length - 1, at + k);
        done(k);
      } catch (err) { flash?.(err.message || "Couldn't read that file.", "error"); }
    });
    return el("label", { class: "btn ghost pr-monitor", title: "A CSV export from your launch monitor: Carry / Total and Side or Offline columns" }, ["Launch monitor file", input]);
  }
}

/* ===================================================== text ===================================================== */
const LEDE = {
  OTT: "Made-up holes with real trouble: a hard side, an easier side, fairway bunkers, and fairways from 24 to 40 yards wide.",
  APP: "Random distances and lies into greens with pins, bunkers and water, scored with strokes gained, with a map of where to aim.",
  ARG: "Chips, pitches and bunker shots to tucked and open pins, scored by how many strokes it leaves you.",
  PUTT: "Distances, breaks and slopes at random, or your own real putts, scored by makes and the putt you leave.",
};
const HOW = {
  OTT: ["Pick how many drives, with which clubs, and the mix of fairway widths and trouble.", "Each tee shot gets its own hole. The aim map shows where the fewest strokes are, for your pattern.", "Tap where it finished, type the distance and how far off line, say it, or load a launch monitor file.", "See your fairways, misses, penalties and strokes gained against the Tour baselines."],
  APP: ["Pick how many shots and how they're split across distances. Your on-course strokes gained shows for each.", "Mix in rough and bunker lies, and middle, corner and tucked pins.", "Tap where the ball finished on the green, type it, say it (“14 feet short”), or load a launch monitor file.", "See proximity, greens hit, strokes gained by distance and your pattern round the pin."],
  ARG: ["Pick how many shots, the distances and the mix of lies (fringe, rough, bunker).", "Pins range from lots of green to short-sided.", "Tap where it stopped, type it or say it.", "See proximity, up-and-down chances and strokes gained by distance."],
  PUTT: ["Pick how many putts, the distances, and the mix of breaks and slopes. Set the green speed.", "Set each putt's break and slope to match the one in front of you, or practice your own spots with your aim.", "Tap where it stopped (or Made), type the leave or say it (“2 feet long”).", "See make %, speed, the putts you leave and the “pro side” on breaking putts."],
};
