/*
 * (update 488; redesigned in update 491) Course Prep › Course Insights, from the shot-level data (courseInsights in
 * courseShots.js): the scores to beat, a game plan in plain words (holes to attack and to play safe, where the fairway, the
 * green and going for it matter most, the tee miss to avoid), every hole as a tile (tap for its numbers), the shots this
 * course asks for against an average course, and where the Top 10 finishers gain. Field, or the player picked.
 */
import { el, mount, infoTip } from "../ui.js";
import { readFor, playerProfileFrom } from "../calRead.js"; // (update 589)
import { heatData, listHeatCourses, withMerges, pinsOn, pinLabel, readChunks } from "../courseHeat.js";
import { courseKey, sameCourse as sameCourseName } from "../sg.js"; // (update 1640)
import { clientKey } from "../data.js"; // (update 1641)
import { pickWho, playerData, historyBody, hereSummary, mapHerePd } from "./coursePrepExtras.js";
import { playerTrails, trailSG, bucketOf, skillsOf, trailRounds } from "../courseShots.js";
import { courseStrategy } from "../courseStrategy.js"; // (update 1066: Home's Course Strategy here too)
import { scoresCard, parCard, openHoleCard, playerCard, dblRows, playsCard, winsCard, holesExplorer, setHoleOpener, gainCol } from "./ciCards.js";
import { playsOf } from "../coursePlays.js"; // (update 1598)
import { holeCalls, parScoring } from "../courseCalls.js"; // (update 1200: the new page)
// (update 951) a phone: the field's lie / distance detail (about 30 MB unpacked) isn't loaded here on top of the course maps; it ran
// the phone out of memory and iPhone reloaded the page. Only the winners' distances column, which needs it, is left out.
const PHONE_951 = (() => { try { return matchMedia("(hover: none) and (pointer: coarse)").matches; } catch { return false; } })();

const toPar = (v) => (v == null ? "—" : v > 0 ? `+${v}` : v === 0 ? "E" : `−${Math.abs(v)}`);
const sgn = (v, d = 2) => (v == null || !Number.isFinite(v) ? "—" : `${v > 0.0049 ? "+" : v < -0.0049 ? "−" : ""}${Math.abs(v).toFixed(d)}`);
const lastOf = (label) => String(label || "").split(" ").filter((w) => w && !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w)).at(-1) || label;
const mean2 = (o) => (o && o[0] ? o[1] / o[0] : null);
const st = { hole: null, tab: "over" }; // (the hole open, kept while the app is open)

export async function drawInsights(ctx, course) {
  const meta = course.heat;
  const back = el("button", { type: "button", class: "link" }, `← ${course.name}`);
  back.addEventListener("click", () => ctx.go({ name: "prepMenu", course }));
  const body = el("div", { class: "ci2" }, el("p", { class: "muted ta-loading" }, "Loading the course insights…"));
  let who = null, ready = false;
  const W = await pickWho(ctx, (p) => { who = p; if (ready) draw(); }); // (update 536: a pick during set-up waits for it)
  who = W.who;
  const sub = el("p", { class: "muted small" });
  mount(ctx.body, [el("p", { class: "crumb" }, back), el("section", { class: "panel ci2-head" }, [
    el("p", { class: "pr-eyebrow" }, `${course.name}${course.mapEvents ? ` · ${course.mapEvents}` : ""}`),
    el("div", { class: "sh-title" }, [el("h1", {}, "Course Insights"), infoTip("From every shot hit here (the same data as Strategy Maps). Top 10: those who finished in the top 10 (ties included) of each year’s event, worked out from their scores. Strokes gained are against this course’s own field.")]),
    W.node, sub]), body]);
  let data;
  try { data = await heatData(meta); } catch (err) { console.error(err); mount(body, el("p", { class: "empty" }, "Couldn’t load the course. Try again.")); return; }
  const I = data?.insights;
  if (!I) { mount(body, el("section", { class: "panel" }, el("p", { class: "empty" }, "No insights for this course yet: upload its shot data again (Upload Data › Strategy Maps, or course_upload.py) to work them out."))); return; }
  const all = await listHeatCourses().catch(() => []);
  const holeNums = Object.keys(I.holes).map(Number).sort((a, b) => a - b);
  const yardsOf = (h) => data.holes?.[h]?.yards || meta.yards?.[h - 1] || null;
  st.hole = null; /* (update 1636) each visit's Holes tab starts on hole 1 (a hole tapped on the page still opens it) */

  // (update 999) never a blank page under the header: the course's own sections draw straight away, the player's stats file
  // loads after (30 s at most), each section is built on its own (one that fails says so; the rest still show), and any
  // other error shows a Try again button (it used to stop silently and leave the page empty)
  const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("it took too long")), ms))]);
  const safe = (name, f) => { try { return f(); } catch (err) { console.error(`Course Insights: ${name}`, err); return el("section", { class: "panel" }, el("p", { class: "muted small" }, `${name} couldn\u2019t load (${err?.message || err}).`)); } };
  const retryBox = (msg) => { const b = el("button", { type: "button", class: "btn ghost small" }, "Try again"); b.addEventListener("click", () => draw()); return el("section", { class: "panel ci2-fail" }, [el("p", { class: "muted" }, msg), b]); };
  let drawTok = 0;
  async function draw() {
    const tok = ++drawTok;
    try { await drawIn(tok); }
    catch (err) { console.error("Course Insights", err); if (tok === drawTok) mount(body, retryBox(`Couldn\u2019t finish loading the course insights (${err?.message || err}).`)); }
  }
  async function drawIn(tok) {
    const me = who;
    let mine = null;
    if (me) { const tr = await withTimeout(playerTrails(meta, me.key), 20000).catch(() => null); mine = tr?.trails?.length ? tr.trails : null; }
    /* (update 1640) every round of theirs on this course, whichever map it's on (each tournament's set-up here has its own map, e.g.
       the Genesis at Torrey South in 2025 next to the Farmers): the page's player numbers all come from these. The shot maps and the
       Holes tab's shots stay on this map's own (their spots are on its images). */
    let mineAll = mine ? mine.map((t) => ({ ...t, m: meta.id })) : null; const maps = [meta];
    /* (update 1641) the same course: one name's words all in the other's ("Torrey Pines South" and "Torrey Pines Golf Course
       (South Course)"), not two different courses there (South and North: each has a word the other hasn't); and the player
       found by their id, else their name (a shot file with no player ids keys them by name), else the name on the map's scorecards */
    const meKeys = new Set(me ? [me.key] : []); let mapsNote = null, keysOn = null, usedL = [], seenQ = null;
    if (me) { const W = (n) => new Set(courseKey(n).split(" ").filter(Boolean)), A = W(meta.name || course.name);
      const same = (m) => { const B = W(m.name); if (!A.size || !B.size) return false; const aIn = [...A].every((w) => B.has(w)), bIn = [...B].every((w) => A.has(w)); return aIn || bIn; };
      const nk = (n) => String(n || "").toLowerCase().replace(/[^a-z\s,]/g, "").split(/[\s,]+/).filter(Boolean).sort().join(" "), myNk = nk(me.label);
      /* (update 1642) every key they're under on a map (one shot file keys them by id, another by name: the same map can hold both) */
      keysOn = async (m) => { const ks = new Set([me.key, clientKey(me.label)].filter((k) => m.players?.[k]));
        if (m.cardsChunks) try { const J = JSON.parse((await readChunks(m.id, "cards", m.cardsChunks)) || "{}"); for (const Y of Object.values(J)) for (const [k, n] of Object.entries(Y.names || {})) if (nk(n) === myNk && m.players?.[k]) ks.add(k); } catch (e) { console.warn("map names", m.name, e); }
        if (m.players) for (const k of Object.keys(m.players)) { let d = k; try { d = decodeURIComponent(k.replace(/^c_/, "")); } catch {} if (nk(d) === myNk) ks.add(k); }
        return [...ks]; };
      const sib = (all || []).filter((m) => m.id !== meta.id && m.players && same(m)), used = usedL, seen = seenQ = new Set((mine || []).map((t) => `${meta.id}|${t.y}|${t.e || ""}|${t.r}|${t.h}`));
      for (const m of [meta, ...sib]) { const yrs = new Set();
        for (const k of await keysOn(m)) { if (m.id === meta.id && k === me.key) { for (const t of mine || []) yrs.add(t.y); continue; }
          const tr = await withTimeout(playerTrails(m, k), 20000).catch(() => null); if (!tr?.trails?.length) continue;
          const add = tr.trails.filter((t) => { const q = `${m.id}|${t.y}|${t.e || ""}|${t.r}|${t.h}`; if (seen.has(q)) return false; seen.add(q); return true; });
          if (!add.length) continue; if (!maps.includes(m)) maps.push(m); meKeys.add(k); add.forEach((t) => yrs.add(t.y)); mineAll = [...(mineAll || []), ...add.map((t) => ({ ...t, m: m.id }))]; }
        used.push(`${m.name} [${(m.events || []).map((e) => `${e.name} ${(e.years || []).join("/")}`).join("; ") || (m.years || []).join("/")}]: ${yrs.size ? [...yrs].sort().join(", ") : "none of theirs"}`); }
      console.info(`Course Insights: ${me.label}'s shots by map:\n  ${used.join("\n  ")}`);
      if (ctx.state?.isAdmin) mapsNote = el("p", { class: "muted small" }, [el("b", {}, "Admin · shot data used: "), used.join(" · ")]);
      mapsNote = ctx.state?.isAdmin ? mapsNote : null; /* (update 1642) which maps, and their years of this player's */
      if (!mine && mineAll) mine = mineAll; }
    if (tok !== drawTok) return;
    const name = me && mine ? me.label : "Field", first = me && mine ? me.label.split(" ").filter((w) => w && !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w)).at(-1) : "the field";
    mount(sub, me && !mine ? `No shots for ${me.label} at this course: showing the field.` : `${me && mine ? me.label : "The field"} against the Top 10 finishers${I.events.length ? ` \u00b7 ${I.events.map((e) => e.y).join(", ")}` : ""}`);
    let S = subject(I, mineAll, me && mine ? me.key : null);
    let H = holeFacts(I, holeNums, yardsOf, S);
    const openHole = (h) => openHoleCard(h); /* (update 1200) the hole list on the new page */
    const toMap = (h, pin = null) => ctx.go({ name: "prepHeat", course: { ...course, startHole: h, ...(pin ? { startPin: pin, calCircles: true } : {}) } }); // (update 592: a pin's read: that pin, Cal's circles on)
    // (update 862) how the course is won (better shots or more of them; a few holes or everywhere) and, with a player picked,
    // how their misses from every course on record suit it
    let fitSec = null;
    try { const FS = await import("../courseFitShots.js"), m0 = all.find((x) => x.id === meta.id) || meta;
      if (FS.hasFit(m0)) { const metas = all.filter(FS.hasFit), mp = me ? FS.missProfile(me.key, metas) : null, mf = mp ? FS.missFit(mp, m0.fit, FS.usualExposure(metas)) : null, self = !!(me && /\(me\)$|^You$/.test(me.label));
        const { fitShotsBlock } = await import("./fitShotsView.js"), b = fitShotsBlock(m0, { prof: mp, mf, who: me ? me.label : null, self });
        if (b) fitSec = sec(me ? `${me.label.toUpperCase()}\u2019${/S$/.test(me.label.toUpperCase()) ? "" : "S"} EDGE HERE` : "HOW IT'S WON", [b], me ? null : "Pick a player to see how their misses suit it."); }
      else if (ctx.state?.isAdmin && meta.rawChunks) fitSec = sec("HOW IT'S WON", [el("p", { class: "muted" }, "Press Rebuild maps (Upload Data \u203a Strategy Maps) to work out how this course is won and how each player's misses suit it.")]); } catch (e) { console.warn("fit shots", e); }
    if (tok !== drawTok) return;
    // the page, with the player's file (pd) and their aim (prof) when they've loaded; note: a line above it
    const paint = (prof, pd, note) => {
      // (update 849) Course History is on this page now: the player's own rounds here (their finishes, each part of the game, against the field here)
      let vt = []; try { vt = vsTop(H, S, name, first, openHole); } catch (err) { vt = [safe("Against the Top 10", () => { throw err; })]; }
      /* (update 1200) the player here, as the mock-up: finishes by year, the edge here, each part of the game against the Top 10 here;
         the rounds (and holes, skills against the Top 10) behind a button. No "edge here" notes. */
      let histSec = null;
      let sm = null; /* (update 1489) also Skill Importance's dumbbells */
      if (me && pd) { const ui = { open: new Set(), noName: true }, wrap = el("div", { class: "ci2-hist-more" });
        const redo = () => mount(wrap, [safe("Course history", () => historyBody(course, me, pd, ui, null, redo, null))]);
        sm = (() => { try { return hereSummary(course, me, pd); } catch (e) { console.warn("here summary", e); return null; } })();
        /* (update 1488) the dumbbells: Skill Importance's Totals when the course has shot data and the player has shots in it */
        if (sm && mine) try { const CN = { OTT: "Off-the-Tee", APP: "Approach", ARG: "Around-the-Green", PUTT: "Putting" }, sa = courseStrategy({ I, H, S, who: me, course: course.name }).skillAll || [];
          const rows = sa.map((x) => ({ k: CN[x.c] || x.c, me: x.chart?.rows?.[0]?.b, top: x.chart?.rows?.[0]?.a })).filter((x) => x.me != null && x.top != null);
          if (rows.length) sm.shotCats = rows; } catch (e) { console.warn("skill totals", e); }
        histSec = sm ? playerCard(course, me, sm, () => { redo(); return wrap; }) : el("section", { class: "ci7" }, [safe("Course history", () => historyBody(course, me, pd, ui, null, redo, null))]); }
      /* (update 1598) one page, three tabs: Overview (the course at a glance, How it plays day to day), Holes (a tile for each,
         the one picked on the page with its pins), and the player (or the Field with none): their history, rounds and edge here */
      const pinName = (h, p) => pinLabel(meta, h, p);
      const PL = (() => { try { return playsOf(I); } catch (e) { console.warn("how it plays", e); return null; } })();
      const m0 = all.find((x) => x.id === meta.id) || meta, sws = all.map((x) => x.fit?.sw?.[1]).filter((v) => v != null).sort((p, q) => q - p);
      const rank = m0.fit?.sw && sws.length >= 5 ? [sws.indexOf(m0.fit.sw[1]) + 1, sws.length] : null;
      const S0 = me && mine ? subject(I, null, null) : S, H0 = me && mine ? holeFacts(I, holeNums, yardsOf, S0) : H;
      const G0 = (() => { try { return courseStrategy({ I, H: H0, S: S0, who: null, course: course.name, pinName }); } catch (e) { console.warn("strategy", e); return null; } })();
      const who2 = !me ? "Field" : /\(me\)$|^You$/.test(me.label) ? "You" : lastOf(me.label);
      const TABS = [["over", "Overview"], ["holes", "Holes"], ["who", who2]];
      const bar = el("div", { class: "ci8-tabs", role: "tablist" });
      const overview = () => {
        const talk = (G0?.talk || []).filter((x) => x.kick !== "Talking point"), full = el("div");
        const btn = talk.length || (G0?.skill || []).length ? el("button", { type: "button", class: "ci8-more" }, "All talking points ›") : null;
        if (btn) btn.addEventListener("click", () => { if (full.childElementCount) { mount(full, []); btn.textContent = "All talking points ›"; } else { mount(full, [safe("Summary", () => summarySec(I, H0, S0, null, course, meta, ["talk", "skill"]))]); btn.textContent = "Fewer ‹"; } });
        const pts = (() => { try { return weekLines(I, H0, pinName); } catch (e) { console.warn("week lines", e); return []; } })();
        const top3 = pts.length || btn ? el("section", { class: "ci7 ci8-top3" }, [el("p", { class: "ci7-kick" }, "The week at a glance"), el("ul", { class: "ci8-pts" }, pts.map((x) => el("li", { class: x.warn ? "warn" : null }, x.t))), btn, full]) : null;
        return [top3, safe("Scores", () => scoresCard(I)), safe("How it plays", () => playsCard(PL, { rank })),
          !PL && ctx.state?.isAdmin && meta.rawChunks ? el("section", { class: "ci7" }, [el("p", { class: "ci7-kick" }, "How it plays · day to day"), el("p", { class: "ci7-note" }, "Press Rebuild maps (Upload Data \u203a Strategy Maps) to work out how each round, hole and pin played here.")]) : null,
          safe("Where the scoring is", () => parCard(I)), safe("What wins here", () => winsCard(G0, () => skillSec(I, H0, S0, null, course, meta)))];
      };
      const holes = () => [safe("Holes", () => holesExplorer(I, H, { me: me && mine ? me : null, mine, toMap, pinName, PL, pick: st.hole, onPick: (h) => { st.hole = h; } }))];
      const player = () => {
        if (!me) return [fitSec, ...vt].filter(Boolean).length ? [fitSec, ...vt] : [el("section", { class: "ci7" }, el("p", { class: "ci7-note" }, "Pick a player in the top bar to see their history here."))];
        return [histSec, safe("Player Outlook", () => (mine ? summarySec(I, H, S, me, course, meta, ["player"]) : null)),
          safe("Skill importance", () => (mine || sm ? skillDbl(sm, me, course, mine ? (() => { try { return vsTop(H, S, name, first, openHole, true); } catch (e) { console.warn("vs top", e); return null; } })() : null) : null)),
          histSec ? null : fitSec, ...(histSec || mine ? [] : vt), mapsNote];
      };
      const show = (t) => { st.tab = t; bar.querySelectorAll("button").forEach((b) => { const on = b.dataset.t === t; b.classList.toggle("on", on); b.setAttribute("aria-selected", String(on)); });
        mount(body, [note, bar, ...(t === "holes" ? holes() : t === "who" ? player() : overview()).flat().filter(Boolean)]); }; /* (the cards straight in the page: edge to edge, as before) */
      mount(bar, TABS.map(([t, l]) => { const b = el("button", { type: "button", role: "tab", "data-t": t }, l); b.addEventListener("click", () => { show(t); bar.scrollIntoView?.({ block: "nearest" }); }); return b; }));
      setHoleOpener((h) => { document.querySelector(".ip-popwrap")?.remove(); st.hole = Number(h); show("holes"); bar.scrollIntoView?.({ block: "start", behavior: "smooth" }); });
      show(TABS.some(([t]) => t === st.tab) ? st.tab : "over");
      /* (update 1030) the categories open and close in place (the field file the Avg Winner columns needed isn't loaded any more:
         those columns are gone). Before, the open/close only worked once that file had loaded, so never on a phone. */
    };
    paint(null, null, me ? el("p", { class: "muted small ta-loading" }, `Loading ${me.label}\u2019s stats\u2026`) : null);
    if (!me) return;
    // (update 594) a player picked: Cal's Read aims for their driving and their best approach range
    let pd = null, prof = null;
    try { pd = await withTimeout(playerData(me.key), 30000); prof = await playerProfileFrom(pd.rounds, me.label).catch(() => null); }
    catch (err) { console.warn("player data", err); if (tok !== drawTok) return; paint(null, null, retryBox(`${me.label}\u2019s stats file didn\u2019t load (${err?.message || err}), so their history and aim are left out. The course parts below are complete.`)); return; }
    if (tok !== drawTok) return;
    /* (update 1643) a tournament the stats file has here that no map of this course holds: the map it's on under another course's
       name (the 2025 Genesis, moved to Torrey South from Riviera, can be saved under Riviera). Only that tournament's year of the
       player's shots is taken from it, and Player Outlook is worked out again with them. */
    if (keysOn && pd) { const ev = (n) => String(n || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w && !["the", "open", "championship", "invitational", "classic", "tournament", "presented", "by", "at"].includes(w)).join(" ");
      const evSame = (a, b) => { const x = ev(a), y = ev(b); return !!x && !!y && (x === y || x.includes(y) || y.includes(x)); };
      const have = new Set((mineAll || []).map((t) => String(t.y))), want = new Map();
      for (const rd of pd.rounds || []) { const y = String(rd.year || String(rd.date || "").slice(0, 4)); if (rd.event && y && !have.has(y) && sameCourseName(rd.course, course.name)) want.set(`${y}|${rd.event}`, { y, e: rd.event }); }
      let added = 0;
      for (const { y, e } of want.values()) for (const m of all || []) { if (maps.some((x) => x.id === m.id) || !m.players || !(m.events || []).some((x) => (x.years || []).map(String).includes(y) && evSame(x.name, e))) continue;
        const yrs = new Set();
        for (const k of await keysOn(m)) { const tr = await withTimeout(playerTrails(m, k), 20000).catch(() => null); if (!tr?.trails?.length) continue;
          const add = tr.trails.filter((t) => { if (String(t.y) !== y) return false; const q = `${m.id}|${t.y}|${t.e || ""}|${t.r}|${t.h}`; if (seenQ.has(q)) return false; seenQ.add(q); return true; });
          if (!add.length) continue; if (!maps.some((x) => x.id === m.id)) maps.push({ ...m, onlyY: y }); meKeys.add(k); yrs.add(y); added += add.length; mineAll = [...(mineAll || []), ...add.map((t) => ({ ...t, m: m.id }))]; }
        usedL.push(`${m.name} (${e} ${y}, found by tournament): ${yrs.size ? y : "none of theirs"}`); }
      if (tok !== drawTok) return;
      if (want.size && !added) usedL.push(`not on any map: ${[...want.values()].map((w) => `${w.e} ${w.y}`).join(", ")}`);
      if (mapsNote) mapsNote = el("p", { class: "muted small" }, [el("b", {}, "Admin · shot data used: "), usedL.join(" · ")]);
      if (added) { if (!mine) mine = mineAll; S = subject(I, mineAll, me.key); H = holeFacts(I, holeNums, yardsOf, S); } }
    /* (update 1640) the rounds here always from the shot-by-shot data (every map of this course), as Player Outlook counts them */
    if (mine) { const pm = await mapHerePd(course, pd, maps, { I, trails: mineAll, meKey: me.key, meKeys }).catch((e) => { console.warn("map rounds", e); return null; }); if (tok !== drawTok) return; if (pm) pd = pm; }
    paint(prof, pd, null);
  }
  ready = true;
  await draw();
}

/** (update 1598) the week at a glance: the hole to attack, the one to hold back on, any clear difference between the par 3s, 4s
 * and 5s, and any blow-up holes (6%+ doubles or worse). [{ t, warn }] */
export function weekLines(I, H, pinName = null) {
  const C = holeCalls(I, H, pinName), P = parScoring(I), out = [], pc = (v) => `${Math.round(v * 100)}%`, sg = (v) => `${v > 0.005 ? "+" : v < -0.005 ? "\u2212" : ""}${Math.abs(v).toFixed(2)}`;
  if (C?.holes?.length) {
    const by = [...C.holes].sort((a, b) => b.f - a.f), at = by.find((o) => o.grp === "att"), hb = [...by].reverse().find((o) => o.grp === "hold");
    out.push({ t: at ? `Attack No. ${at.h} (par ${at.par}): ${pc(at.b)} birdie or better against ${pc(at.g)} bogey or worse` : `No hole to attack: the best chance is No. ${by[0].h} (par ${by[0].par}), ${pc(by[0].b)} birdie or better` });
    const lo = by.at(-1);
    out.push({ t: hb ? `Hold back on No. ${hb.h} (par ${hb.par}): ${pc(hb.g)} bogey or worse against ${pc(hb.b)} birdie or better` : `No hole to hold back on: the toughest is No. ${lo.h} (par ${lo.par}), ${pc(lo.g)} bogey or worse` });
  }
  if (P?.rows?.length >= 2) {
    const rs = [...P.rows].sort((a, b) => a.perHole - b.perHole), lo = rs[0], hi = rs.at(-1), nm = (r) => `par ${r.pp}s`;
    if (hi.perHole - lo.perHole >= 0.15) out.push({ t: `The ${nm(lo)} are where the scoring is: ${sg(lo.perHole)} a hole, against ${rs.slice(1).map((r) => `${sg(r.perHole)} on the ${nm(r)}`).join(" and ")}` });
    else out.push({ t: `Par 3s, 4s and 5s play about the same: within ${(hi.perHole - lo.perHole).toFixed(2)} a hole of each other` });
  }
  const blow = (C?.holes || []).filter((o) => o.d2 >= 0.06).sort((a, b) => b.d2 - a.d2);
  if (blow.length) out.push({ warn: true, t: `\u26a0 Blow-up ${blow.length === 1 ? "hole" : "holes"}: ${blow.slice(0, 3).map((o) => `No. ${o.h} (${pc(o.d2)} double or worse)`).join(", ")}` });
  return out;
}

/** (update 1363) the Summary: Home's Talking Points, Player Outlook and Skill Importance as bullet points (each card's headline,
 * then its numbers under it); Hole Strategy stays on Home */
export function summarySec(I, H, S, who, course, meta, only = null) { /* (update 1598) only: the groups to show */
  const G = courseStrategy({ I, H, S, who, course: course.name, pinName: (h, p) => pinLabel(meta, h, p) });
  G.talk = G.talk.filter((x) => x.kick !== "Talking point"); /* (update 1368: "… is an approach play week" repeats Skill Importance) */
  const notes = [];
  const item = (x) => el("li", {}, [el("b", {}, x.title), el("ul", {}, x.lines.filter((l) => { if (/^Index:/.test(l)) { notes.push(l); return false; } return true; }).map((l) => el("li", {}, l)))]);
  const grp = (id, t, empty) => (G[id]?.length || empty ? el("div", { class: "ci-sum-g" }, [el("h3", {}, t), G[id]?.length ? el("ul", { class: "ci-sum-l" }, G[id].map(item)) : el("p", { class: "muted small" }, empty)]) : null);
  const on = (g) => !only || only.includes(g);
  const kids = [on("talk") ? grp("talk", "Talking Points") : null, on("player") ? grp("player", "Player Outlook", who ? null : "Pick a player above to see how the course plays for them.") : null, on("skill") ? grp("skill", "Skill Importance") : null].filter(Boolean);
  if (!kids.length || ((!on("talk") || !G.talk.length) && (!on("skill") || !G.skill.length) && (!on("player") || !G.player.length))) return null;
  return sec(only?.length === 1 && only[0] === "player" ? "PLAYER OUTLOOK" : "SUMMARY", kids, notes.length ? [...new Set(notes)].join(" ") : null, "ci-sum");
}

/** (update 1368) Skill Importance as the old home page drew it: each part of the game, then the deciding parts by distance;
 * two bars a row (the player or the rest of the field, and the Top 10) from a centre line, and the difference */
export function skillSec(I, H, S, who, course, meta) {
  const G = courseStrategy({ I, H, S, who, course: course.name, pinName: (h, p) => pinLabel(meta, h, p) });
  /* (update 1484) four columns side by side, in the game's order: Off the Tee, Approach, Around the Green, Putting; each its
     total, then by distance (by club off the tee); the part that decides it marked on its total */
  /* (update 1487) the colour of each Diff.: the four totals on one scale, every distance (or club) on another */
  const dOf = (r) => (r.a != null && r.b != null ? Math.abs(r.b - r.a) : 0), A = G.skillAll || [];
  const scale = { tot: Math.max(0.001, ...A.map((x) => dOf(x.chart.rows[0] || {}))), row: Math.max(0.001, ...A.flatMap((x) => x.chart.rows.slice(1).map(dOf))) };
  const gOf = (x) => { const r = x.chart?.rows?.[0]; return r && r.a != null && r.b != null ? r.a - r.b : -9; }, gMax = Math.max(...A.map(gOf)); /* (update 1600) Key: the most, and any within 0.05 of it */
  const charts = A.map((x) => skillChart(x.chart, { OTT: "Off the Tee", APP: "Approach", ARG: "Around the Green", PUTT: "Putting" }[x.c], gMax > 0 && gMax - gOf(x) <= 0.05 ? "Total" : null, scale)).filter(Boolean);
  if (!charts.length) return null;
  return sec("WHERE THE TOP 10 GAIN \u00b7 BY DISTANCE AND CLUB", el("div", { class: "ci8-gapw" }, charts), `Each bar: how many more strokes a round the Top 10 finishers gain than ${who ? who.label : "the rest of the field"} at ${course.name}, from that distance (off the tee, with that club). Longer: matters more. The totals share one scale, the distances another. Under each: the two numbers, strokes gained against this course's own field.`, "ci-sk");
}
/* (update 1489) Skill Importance with a player: each part of the game against the Top 10 here (Skill Importance's own Totals when the
   course has shot data, else the stats file's), then the holes and skills */
function skillDbl(sm, who, course, pair) {
  const last = who.label.split(" ").filter((w) => w && !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w)).at(-1) || who.label;
  const rows = sm ? sm.shotCats || sm.cats : null, d = rows?.length ? dblRows(rows.map((c) => ({ k: c.k, me: c.me, top: c.top })), { who: last, minimal: true }) : null;
  if (!d && !pair) return null;
  return sec("SKILL IMPORTANCE \u2013 PERFORMANCE VS TOP 10 FINISHERS", [d ? el("div", { class: "ci2-vcol ci-dparts" }, [el("h3", { class: "ci2-sub" }, "Parts of the game \u00b7 strokes gained a round"), d]) : null, pair].filter(Boolean),
    `${who.label} (filled) against the Top 10 finishers at ${course.name} (hollow), each season’s own Top 10 · strokes gained a round · green: ahead, red: behind · tap a hole to open it`, "ci-sk");
}
function skillChart(c, kick, key = null, scale = null) { /* (update 1598) one bar a row: the gap (how much more the Top 10 gain a round), on a
   scale shared across the four parts (the totals on one, every distance or club on another); the two numbers under the row's name */
  const rows = (c.rows || []).filter((r) => r.a != null && r.b != null); if (!rows.length) return null;
  const f2 = (v) => `${v > 0.004 ? "+" : v < -0.004 ? "\u2212" : ""}${Math.abs(v).toFixed(2)}`, Z = rows.some((r) => r.a - r.b < -0.004) ? 18 : 0; /* the zero line, % from the left: room for a gap the other way only when there is one */
  return el("div", { class: "ci8-gapc" }, [el("p", { class: "ci8-gk" }, kick),
    ...rows.map((r, i) => { const g = r.a - r.b, m = Math.max(0.001, scale ? (i === 0 ? scale.tot : scale.row) : Math.max(...rows.map((x) => Math.abs(x.a - x.b))));
      const w = g >= 0 ? Math.min(100 - Z, ((100 - Z) * g) / m) : Math.min(Z, (Z * -g) / m);
      return el("div", { class: `ci8-gr${i === 0 ? " tot" : ""}${key && r.k === key ? " key" : ""}` }, [
        el("span", { class: "ci8-gl" }, [el("b", {}, r.k), key && r.k === key ? el("em", { class: "ci8-tag" }, "Key") : null]),
        el("b", { class: `ci8-gv num ${g >= 0.005 ? "up" : g <= -0.005 ? "dn" : ""}` }, f2(g)),
        el("span", { class: `ci8-gt${Z ? "" : " z0"}`, style: `--z:${Z}%` }, g >= 0 ? el("i", { class: "gv", style: `left:${Z}%;width:${w.toFixed(1)}%;background:${gainCol(g / m)}` }) : el("i", { class: "neg", style: `left:${(Z - w).toFixed(1)}%;width:${w.toFixed(1)}%` })),
        el("small", { class: "ci8-gn" }, `Top 10 ${f2(r.a)} · ${c.lb === "Rest of the field" ? "field" : c.lb} ${f2(r.b)}`)]); })]);
}


/** The subject's numbers (the field, or the player's own trails here) and the Top 10's (without them). */
export function subject(I, mine, key) {
  const sc = () => ({ n: 0, sum: 0, e: 0, b: 0, p: 0, g: 0 });
  if (!mine) return { holes: Object.fromEntries(Object.entries(I.holes).map(([h, X]) => [h, X.field])), top: Object.fromEntries(Object.entries(I.holes).map(([h, X]) => [h, X.top])), sg: I.sg.field, rounds: I.sg.fieldRounds, topSg: I.sg.top, topRounds: I.sg.topRounds, attempts: I.attempts, field: true };
  const holes = {}, top = {}, sgS = {}, sgMeTop = {}, rs = new Set(), rsTop = new Set(), att = {}, topSet = new Set(I.top || []);
  for (const h of Object.keys(I.holes)) { holes[h] = { ...sc(), d: 0 }; top[h] = { ...I.holes[h].top, ...(I.holes[h].dbl?.[2] != null ? { d: I.holes[h].dbl[2] } : {}) }; } /* (update 1368: doubles or worse counted) */
  const k5 = (s) => (s <= -2 ? "e" : s === -1 ? "b" : s === 0 ? "p" : "g");
  /* (update 1639) their rounds as trailRounds() groups them: the same list the player section above counts */
  const RS = trailRounds(mine), rkOf = new Map(); for (const [k, R] of RS) for (const t of R.holes.values()) rkOf.set(t, k);
  const rk = (t) => rkOf.get(t);
  for (const t of mine) {
    if (!rkOf.has(t)) continue;
    const X = I.holes[t.h]; if (!X) continue;
    const qs = [...t.shots].sort((a, b) => a[0] - b[0]), wasTop = topSet.has(`${key}|${t.y}`);
    for (const q of qs) { const b = bucketOf(q, X.par, false); if (b) att[b] = (att[b] || 0) + 1; }
    const one = {}; trailSG({ ...t, shots: qs }, X.par, I.sg.E, one);
    for (const [b, v] of Object.entries(one)) { sgS[b] = (sgS[b] || 0) + v; if (wasTop) sgMeTop[b] = (sgMeTop[b] || 0) + v; }
    rs.add(rk(t)); if (wasTop) rsTop.add(rk(t));
    if (t.s == null) continue;
    const o = holes[t.h]; o.n++; o.sum += t.s; o[k5(t.s)]++; if (t.s >= 2) o.d++;
    if (wasTop) { const T = top[t.h]; T.n--; T.sum -= t.s; T[k5(t.s)]--; if (t.s >= 2 && T.d != null) T.d--; }
  }
  const topSg = {}; for (const b of new Set([...Object.keys(I.sg.top), ...Object.keys(sgMeTop)])) topSg[b] = (I.sg.top[b] || 0) - (sgMeTop[b] || 0);
  const cp = I.sg?.cat?.p?.[key]; /* (update 1078) their strokes gained by part of the game, as saved at Rebuild maps (Home reads the same) */
  const rdYears = {}; for (const k of rs) { const y = k.split("|")[0]; rdYears[y] = (rdYears[y] || 0) + 1; } /* (update 1635) the map's rounds of theirs, year by year */
  return { holes, top, sg: sgS, rounds: rs.size, rdYears, topSg, topRounds: I.sg.topRounds - rsTop.size, attempts: att, field: false, ...(cp ? { cat: { rds: cp[0], OTT: cp[1], APP: cp[2], ARG: cp[3], PUTT: cp[4] } } : {}) };
}

/** Each hole's facts: scoring (field, subject, Top 10), how hard, what matters, the tee miss, fairway width. */
export function holeFacts(I, holeNums, yardsOf, S) {
  const val = (X, k) => { const o = X[k]; if (!o) return null; if (k === "go") { const g = o.go, l = o.lay; if (!g || !l || g[0] < 5 || l[0] < 5) return null; if (X.par === 4 && g[0] < 0.1 * (X.field.n || 1)) return null; return mean2(l) - mean2(g); } const h = o.hit, m = o.miss; if (!h || !m || h[0] < 5 || m[0] < 5) return null; return mean2(m) - mean2(h); };
  const out = holeNums.map((h) => {
    const X = I.holes[h], f = X.field, n = f.n || 1;
    const L = X.drive?.L, R = X.drive?.R, ok = (o) => o && o[0] >= 5;
    const miss = ok(L) && ok(R) ? { worse: mean2(L) > mean2(R) ? "left" : "right", by: Math.abs(mean2(L) - mean2(R)) } : null;
    const ws = Object.entries(X.widths || {}).map(([c, w]) => [Number(c), w]).sort((a, b) => a[0] - b[0]);
    return { h, par: X.par, yds: yardsOf(h), field: f, me: S.holes[h], top: S.top[h], toPar: f.n ? f.sum / f.n : null,
      birdie: (100 * (f.e + f.b)) / n, eagle: (100 * (f.e || 0)) / n /* (update 1144) */, bogey: (100 * f.g) / n, d2: X.dbl?.[0] != null && f.n ? X.dbl[0] / n : null, /* (update 1134: double or worse, a share) */ fwy: X.par >= 4 ? val(X, "fwy") : null, gir: val(X, "gir"), go: X.par >= 4 ? val(X, "go") : null, miss, widths: ws };
  });
  [...out].sort((a, b) => (b.toPar ?? -9) - (a.toPar ?? -9)).forEach((x, i) => { x.hcp = i + 1; });
  return out;
}

const info = (text) => (text ? el("details", { class: "ci2-info" }, [el("summary", {}, "How it\u2019s worked out"), el("p", { class: "muted small" }, text)]) : null);
const sec = (title, kids, note = null, cls = "") => el("section", { class: `panel ci2-sec ${cls}` }, [el("h2", { class: "ci2-h" }, title), ...[].concat(kids ?? []), /* (update 1023: one element or a list; the Game plan passed one and failed) */ note ? info(note) : null]);

/* ---------------- the scores to beat ---------------- */
function scores(I) {
  const ev = I.events, av = (k) => { const v = ev.map((e) => e[k]).filter((x) => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
  const cards = [["Make the cut", av("cut"), "cut"], ["Top 25", av("top25"), "t25"], ["Top 10", av("top10"), "t10"], ["Win", av("win"), "win"]].filter(([, v]) => v != null);
  if (!cards.length) return null;
  // (update 1028) one row, each card a share of it: the finish, the score to par for the week (large), and what that is a round
  const pr = (v) => { const x = v / 4; return Math.abs(x) < 0.05 ? "E" : `${x > 0 ? "+" : "\u2212"}${Math.abs(x).toFixed(1)}`; };
  return sec("SCORES TO BEAT", [el("div", { class: "ci2-scores ci6-scores", style: `--n:${cards.length}` }, cards.map(([l, v, c]) => el("div", { class: `ci2-score ci6-score ${c}` }, [el("span", { class: "ci6-l" }, l), el("strong", { class: "ci6-v" }, toPar(v))])))],
    `For the week, to par: the average of ${ev.length} ${ev.length === 1 ? "event" : "events"} here (${ev.map((e) => e.y).join(", ")}).`);
}



/* ---------------- every hole as a tile; one open with its numbers ---------------- */
const tone = (v) => { if (v == null) return "rgba(255,255,255,0.05)"; const t = Math.max(-1, Math.min(1, v / 0.35)); return t < 0 ? `rgba(61,156,255,${0.12 + 0.5 * -t})` : `rgba(255,${Math.round(159 - 90 * t)},${Math.round(67 - 9 * t)},${0.12 + 0.55 * t})`; };


/* ---------------- (update 849) the shots you'll face: every distance, in extra (or fewer) shots per round, weighted to the player ----------------
   The course's effect on each distance: the field's shots per round here against the average course with shot data (its
   share of all shots, at this course's number of shots per round). A player's expected shots here: their own usual shots per
   round from each distance (their driving length and their game already in them: a long hitter's approaches are shorter, a
   great iron player has more short putts) times that effect. Tap a distance for the numbers behind it. */
/* (update 1019) If every shot follows Cal's Read: each approach played from the middle of the Aim circle off the tee (par 4s and
   5s; a par 5 from there goes for the green when the field went for it from that far, else a lay-up where the field laid
   up), a par 3's from the tee, and every miss in the middle of the Best miss circle. The share of the approach shots in
   each range and of the shots around the green in each range (each adds to 100%); every hole counts the same, its pins
   shared equally. */
function targetMix(I, sim, meta, data, only = null) {
  const D = withMerges(meta, data), app = {}, arg = {}; let nH = 0, nAim = 0, nMiss = 0, nPin = 0, noAim = 0;
  const ydB = (d) => (d < 50 ? "30-50 yds" : d < 100 ? "50-100 yds" : d < 120 ? "100-120 yds" : d < 140 ? "120-140 yds" : d < 160 ? "140-160 yds" : d < 180 ? "160-180 yds" : d < 200 ? "180-200 yds" : d < 220 ? "200-220 yds" : ">220 yds");
  const argB = (d) => (d < 10 ? "<10 yds" : d < 20 ? "10-20 yds" : d < 30 ? "20-30 yds" : "30-50 yds");
  const mid = (q) => (q && q.length ? q[Math.floor(q.length / 2)] : null), add = (o, b, w) => { o[b] = (o[b] || 0) + w; };
  for (const [h, Hs] of Object.entries(sim.holes || {})) {
    if (only != null && String(h) !== String(only)) continue;
    const par = Hs.par, ppy = Hs.ppy; if (!par || !ppy) continue;
    const pins = pinsOn(meta, D, h).filter((id) => D.holes?.[h]?.pins?.[id]?.x != null); if (!pins.length) continue; nH++;
    for (const id of pins) {
      const P = D.holes[h].pins[id], rd = readFor(I.holes?.[h]?.strategy || {}, P.merged || [id]), items = rd?.r?.items || [], w = 1 / pins.length; nPin++;
      const ringOf = (re) => items.find((it) => re.test(it.h || "") && it.at?.[0])?.at[0];
      const aim = ringOf(/^Aim$/), miss = ringOf(/^Best miss/);
      if (par === 3) { if (Hs.y) add(app, ydB(Hs.y), w); }
      else { let d = aim ? Math.hypot(aim[0] - P.x, aim[1] - P.y) / ppy : null; if (aim) nAim += w; else { noAim += w; d = mid(Hs.rem); }
        if (d != null) { if (d >= 30) add(app, ydB(d), w);
          if (par >= 5 && d > (Hs.goMax ?? 260)) { const l = mid(Hs.lay); if (l != null && l >= 30) add(app, ydB(l), w); } } }
      if (miss) { nMiss += w; const dm = Math.hypot(miss[0] - P.x, miss[1] - P.y) / ppy; if (dm < 50) add(arg, argB(dm), w); }
    }
  }
  const pct = (o) => { const t = Object.values(o).reduce((a, b) => a + b, 0); return t ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, (100 * v) / t])) : null; };
  return { app: pct(app), arg: pct(arg), nH, nAim: Math.round(nAim), noAim: Math.round(noAim), nMiss: Math.round(nMiss) };
}
/* ---------------- (update 1025) the expected shots on one hole, inside its Hole by Hole card ---------------- */
const pinfoMemo = new Map(); // (a player's game from every course with shot data, worked out once while the app is open)
function holeShots(I, all, meta, S, P, h) {
  const sim = meta?.fit?.sim || I?.fit?.sim, Hs = sim?.holes?.[h];
  const wrap = (kids) => el("div", { class: "ci3-faced ci3-hs" }, [el("h4", { class: "ci3-hs-h" }, "Expected shots on this hole"), ...kids]);
  if (!Hs?.par || !Hs?.y) return wrap([el("p", { class: "muted small" }, "Not ready for this hole yet: the course maps need rebuilding once (Upload Data › Strategy Maps › Rebuild maps; no new upload needed).")]);
  const box = el("div", {}, el("p", { class: "muted small ta-loading" }, "Playing the hole…")), f2 = (v) => (v == null ? "—" : v.toFixed(2));
  /* (update 1027) one row per distance (farthest first), one column per shot: the chance that shot is played from there */
  const ROWS = [">220 yds", "200-220 yds", "180-200 yds", "160-180 yds", "140-160 yds", "120-140 yds", "100-120 yds", "50-100 yds", "30-50 yds", "<30 yds", ">25 ft", "20-25 ft", "15-20 ft", "10-15 ft", "5-10 ft", "3-5 ft", "<3 ft", "Holed"];
  const COLS = Hs.par >= 5 ? [2, 3, 4] : Hs.par === 4 ? [2, 3] : [2], ORD = { 2: "2nd", 3: "3rd", 4: "4th" };
  const pc = (v) => (v == null || v < 0.0005 ? "" : v < 0.01 ? "<1%" : `${Math.round(v * 100)}%`);
  const draw = (Hm, who, pinfo) => {
    const fR0 = Hm.simulateRound(sim, Hm.skillOf(sim), 2000, 7, h), mR0 = who ? Hm.simulateRound(sim, Hm.skillOf(sim, pinfo), 2000, 7, h) : null;
    const use = mR0 || fR0, P = use.byShot || {}, PF = fR0.byShot || {}, last = who ? who.split(" ").at(-1) : null;
    // (update 1034) To hole out: the field's actual strokes to finish from each range on this hole (built with the maps), and for a
    // player that less their strokes gained a shot from the range here (pulled toward 0 for a few shots: 20 shots' worth).
    // Until the maps are rebuilt, the simulation's (marked)
    const act = I.holes?.[h]?.toOut || null, actN = I.holes?.[h]?.toOutN || {}, simTo = fR0.toOut || {};
    const fieldTo = (b) => (act ? act[b] ?? null : simTo[b] ?? null);
    const adjOf = (b) => { if (!who || !S || S.field) return null; const n = S.attempts?.[b] || 0, g = S.sg?.[b]; return n && g != null ? { a: g / (n + 20), n } : null; };
    const rows = ROWS.map((b) => { const f = fieldTo(b), aj = adjOf(b); return { b, p: COLS.map((k) => P[k]?.[b] || 0), pf: COLS.map((k) => PF[k]?.[b] || 0), toF: f, aj, to: f == null ? null : aj ? f - aj.a : f }; }).filter((x) => x.p.some((v) => v >= 0.005));
    /* (update 1028) "To hole out" coloured on its own scale for each shot: a row belongs to the shot it's most likely to be
       (2nd, 3rd …), and goes from green (fewest strokes among that shot's rows) through amber to red (most) */
    const shotOf = (x) => x.p.indexOf(Math.max(...x.p));
    const tone = () => "", toneStyle = (x) => { if (x.to == null) return null; const g = rows.filter((y) => y.to != null).map((y) => y.to) /* (update 1030: one scale for every row) */, lo = Math.min(...g), hi = Math.max(...g);
      const t = hi - lo < 0.01 ? 0 : (x.to - lo) / (hi - lo), hue = Math.round(135 - 133 * t);
      return `color:hsl(${hue} 80% var(--to-l, 58%));background:hsl(${hue} 75% 45% / 0.2)`; };
    const colMax = COLS.map((_, i) => Math.max(...rows.filter((y) => y.b !== "Holed").map((y) => y.p[i]), 0.0001));
    const gridCols = `grid-template-columns: var(--hs-k, 7.5em) repeat(${COLS.length}, minmax(0, 1fr)) var(--hs-to, 5.4em)`;
    const list = el("div", { class: "ci3-rows" }); let open = null;
    for (const x of rows) {
      const row = el("button", { type: "button", class: `ci3-row ci5-row${x.b === "Holed" ? " ci5-holed" : ""}`, style: gridCols, "aria-expanded": "false" }, [
        el("span", { class: "ci3-k" }, x.b === "Holed" ? "Holed already" : x.b === "<3 ft" ? "<3 ft (tap-in)" : x.b),
        ...x.p.map((v, i) => { const hue = Math.round(120 * Math.min(1, v / (colMax[i] || 1))); /* (update 1030) 0% red, the column's highest green; (update 1252) yellow halfway, no numbers (tap the row for them) */
          return el("span", { class: "ci5-cell", title: `${pc(v) || "0%"}` }, v < 0.005 ? [] : [el("i", { style: `width:${Math.max(6, Math.min(100, (100 * v) / (colMax[i] || 1))).toFixed(1)}%;background:hsl(${hue} 72% 48%)` })]); }),
        el("span", { class: `ci3-to${tone(x)}`, style: toneStyle(x), title: x.to == null ? null : "Strokes to hole out from here" }, x.to == null ? "" : x.to.toFixed(2))]);
      const det = el("div", { class: "ci3-det" }, [
        ...COLS.map((k, i) => el("div", {}, [el("span", {}, `${ORD[k]} shot from ${x.b === "Holed" ? "(holed already)" : x.b}`), el("b", {}, who ? `${pc(x.p[i]) || "0%"} (field ${pc(x.pf[i]) || "0%"})` : pc(x.p[i]) || "0%")])),
        x.toF != null ? el("div", {}, [el("span", {}, `Strokes to hole out from ${x.b}, the field ${act ? `on this hole (${actN[x.b] || 0} shots)` : "(simulated until the maps are rebuilt)"}`), el("b", {}, x.toF.toFixed(2))]) : null,
        who && x.aj ? el("div", {}, [el("span", {}, `${last} from ${x.b} here: ${x.aj.a >= 0 ? "+" : "\u2212"}${Math.abs(x.aj.a).toFixed(2)} strokes gained a shot (${x.aj.n} shots on this course)`), el("b", {}, x.to.toFixed(2))]) : null]);
      det.hidden = true;
      row.addEventListener("click", () => { const on = det.hidden; if (open && open !== det) { open.hidden = true; open.previousSibling?.setAttribute("aria-expanded", "false"); } det.hidden = !on; row.setAttribute("aria-expanded", String(on)); open = on ? det : null; });
      list.append(row, det);
    }
    const how = who && pinfo ? ` ${who}: ${pinfo.driveN ? `${pinfo.rawDrive >= 0 ? "+" : "−"}${Math.abs(pinfo.rawDrive).toFixed(0)} yds off the tee against the field (${pinfo.driveN} drives; ${pinfo.drive >= 0 ? "+" : "−"}${Math.abs(pinfo.drive).toFixed(0)} used, pulled toward the field's for a small sample)` : "no drives on record, so the field's length"}; how close they finish and how often they hole putts from their own shots on every course with shot data (${pinfo.nApp} shots, ${pinfo.nPutt} putts), pulled toward this course's field where they have few.` : "";
    mount(box, [el("p", { class: "muted small ci5-sub" }, `Probability of where ${who || "the field"} will play each shot from.`), el("div", { class: "ci3-head ci5-head", style: gridCols }, [el("span", {}, "Distance"), ...COLS.map((k) => el("span", {}, `${ORD[k]} shot`)), el("span", {}, "To hole out")]), list,
      info(`The hole played 2,000 times: the tee shot where the field's drives finished${who ? `, moved by ${last}'s extra length` : ""}; a par 5 goes for the green from as far as the field did, else lays up where the field laid up; each shot off the green finishes round the pin as spread out as ${who ? "their" : "the field's"} shots from that distance, and is on the green when it's inside the green's outline${Hs.green ? ` (${Math.round(Hs.green)} sq yds, measured on the map)` : ""}; putts holed as often as ${who ? "they hole" : "the field holes"} them from that length.${how} Each column: the chance that shot is played from each distance (Holed already: the hole was finished before it). No penalties or hole-outs from off the green. To hole out: ${act ? "the field's actual strokes to finish the hole from that distance on this hole (that shot included; a distance with few shots here leans on the whole course's)" + (who ? `, less ${last}'s strokes gained a shot from there on this course (pulled toward 0 when they have few)` : "") : "simulated for now: press Rebuild maps (Upload Data › Strategy Maps) for the actual values"}; green = the fewest strokes, red = the most. Each column's bars: green = that shot's most likely distance, red = 0%. Tap a row for the numbers.`)]);
  };
  import("../holeSim.js").then(async (Hm) => {
    draw(Hm, null, null);
    if (!P?.key) return;
    const mk = `${P.key}|${(all || []).length}`;
    if (!pinfoMemo.has(mk)) pinfoMemo.set(mk, (async () => {
      const cs = (all || []).filter((c) => c.fit?.sim && c.players?.[P.key]);
      const lists = await Promise.all(cs.map((c) => Promise.race([playerTrails(c, P.key), new Promise((r) => setTimeout(() => r(null), 15000))]).then((tr) => ({ sim: c.fit.sim, trails: tr?.trails || [] })).catch(() => null)));
      const pinfo = Hm.playerSim(lists.filter(Boolean)); pinfo.nApp = Hm.tableCount(pinfo.app); pinfo.nPutt = Hm.tableCount(pinfo.putt); return pinfo;
    })().catch((err) => { pinfoMemo.delete(mk); throw err; }));
    box.prepend(el("p", { class: "muted small ta-loading ci3-wait" }, `Working out ${P.label}’s game…`));
    const pinfo = await pinfoMemo.get(mk);
    if (box.isConnected) draw(Hm, P.label, pinfo);
  }).catch((err) => { console.error("Expected shots", err); mount(box, el("p", { class: "muted small" }, `The simulation couldn’t run (${err?.message || err}).`)); });
  return wrap([box]);
}

/* ---------------- (update 1025) the approach distances, if every tee shot goes to Cal's Aim: a bar chart ---------------- */
/* (update 1119) a player's own approach shots on every course on tour, as shares of these ranges, one list a course (20+ shots) */
const APP_R = ["30-50 yds", "50-100 yds", "100-120 yds", "120-140 yds", "140-160 yds", "160-180 yds", "180-200 yds", "200-220 yds", ">220 yds"];
const pAvgMemo = new Map();
function playerAppShares(all, key) {
  const mk = `${key}|${(all || []).length}`;
  if (!pAvgMemo.has(mk)) pAvgMemo.set(mk, Promise.all((all || []).filter((c) => c.players?.[key] && c.fit?.sim?.holes).map((c) =>
    Promise.race([playerTrails(c, key), new Promise((r) => setTimeout(() => r(null), 15000))]).then((tr) => {
      const n = APP_R.map(() => 0); for (const t of tr?.trails || []) { const par = c.fit.sim.holes[t.h]?.par; if (!par) continue;
        for (const q of t.shots || []) { const i = APP_R.indexOf(bucketOf(q, par, false)); if (i >= 0) n[i]++; } }
      const tot = n.reduce((a, b2) => a + b2, 0); return tot >= 20 ? n.map((x) => (100 * x) / tot) : null; }).catch(() => null)))
    .then((l) => l.filter(Boolean)).catch((err) => { pAvgMemo.delete(mk); throw err; }));
  return pAvgMemo.get(mk);
}
function appDist(I, meta, data, all = [], S = null, who = null, pKey = null, pLabel = null, pTc = null) {
  const sim = meta?.fit?.sim || I?.fit?.sim; if (!sim?.holes || !data) return null;
  const M = targetMix(I, sim, meta, data); if (!M?.app) return null;
  const R = APP_R, v = R.map((k) => M.app[k] || 0);
  // (update 1027) the average course on tour: each course's own approach shots (the field's, as played) in these ranges as shares, averaged with every course counting the same
  // (update 1119) with a player picked: their own shots on each course instead (once loaded; 2+ courses with 20+ shots)
  const mineAvg = pTc && pTc.length >= 2, pLast = pLabel ? pLabel.split(" ").at(-1) : "";
  const tc = mineAvg ? pTc : (all || []).map((c) => { const n = R.map((k) => c.attempts?.[k] || 0), t = n.reduce((a, b) => a + b, 0); return t >= 200 ? n.map((x) => (100 * x) / t) : null; }).filter(Boolean);
  const avg = tc.length >= 2 ? R.map((_, i) => tc.reduce((a, c) => a + c[i], 0) / tc.length) : null;
  // (update 1033) the player's own approach shots here, as played (their rounds at this course in the shot data), when there are 20 or more
  const pN = who && S && !S.field ? R.map((k) => S.attempts?.[k] || 0) : null, pT = pN ? pN.reduce((a, b) => a + b, 0) : 0;
  const mine = pT >= 20 ? pN.map((x) => (100 * x) / pT) : null, last = who ? who.split(" ").at(-1) : "";
  const top = Math.max(...v, ...(avg || []), ...(mine || [])), step = top > 40 ? 20 : top > 20 ? 10 : 5, yMax = Math.max(step, Math.ceil(top / step) * step + (top / (Math.ceil(top / step) * step) > 0.9 ? step : 0)) /* (update 1032: room above the tallest bar for its label) */, ticks = []; for (let t = 0; t <= yMax; t += step) ticks.push(t);
  const best = v.indexOf(Math.max(...v)), aTxt = (i) => [avg ? `${mineAvg ? `${pLast}\u2019s average course` : "average course"}: ${avg[i].toFixed(1)}%` : null, mine ? `${last} here: ${mine[i].toFixed(1)}%` : null].filter(Boolean).join("; ").replace(/^(.+)$/, " ($1)");
  const read = el("p", { class: "ci4-read" }, `Most from ${R[best]}: ${Math.round(v[best])}% of approach shots${aTxt(best)}. Tap a bar for its share.`);
  const plot = el("div", { class: "ci4-plot" }, [
    ...ticks.map((t) => el("div", { class: "ci4-grid", style: `bottom:${(t / yMax) * 100}%` }, el("span", {}, `${t}%`))),
    el("div", { class: "ci4-bars" }, R.map((k, i) => { const b = el("button", { type: "button", class: `ci4-bar${i === best ? " top" : ""}`, title: `${k}: ${v[i].toFixed(1)}%${aTxt(i)}`, "aria-label": `${k}: ${Math.round(v[i])}%${aTxt(i)}` }, [
      el("i", { style: `height:${((v[i] / yMax) * 100).toFixed(1)}%` }),
      /* (update 1032) every bar labelled at its end, above the tour-average dash when that's higher */
      el("b", { class: "ci4-lab", style: `bottom:calc(${((v[i] / yMax) * 100).toFixed(1)}% + 3px)` } /* (update 1033: at the bar's end) */, `${v[i] > 0 && v[i] < 0.5 ? "<1" : Math.round(v[i])}%`),
      avg ? el("s", { class: "ci4-avg", style: `bottom:${((avg[i] / yMax) * 100).toFixed(1)}%` }) : null,
      mine ? el("s", { class: "ci4-avg ci4-me", style: `bottom:${((mine[i] / yMax) * 100).toFixed(1)}%` }) : null]);
      const show = () => { read.textContent = `${k}: ${v[i].toFixed(1)}% of approach shots${aTxt(i)}.`; };
      b.addEventListener("click", show); b.addEventListener("mouseenter", show); return b; }))]);
  const xs = el("div", { class: "ci4-x" }, R.map((k) => { const [a, b] = k.replace(" yds", "").split("-"); return el("span", {}, b ? `${a}\u2013${b}` : a); })); /* (update 1028: one line) */
  const node = sec("OPTIMAL APPROACH DISTRIBUTION", [el("p", { class: "muted small" }, `Following optimal tee shots (Cal’s Aim), over ${M.nH} hole${M.nH === 1 ? "" : "s"}. Share of approach shots from each distance (yds); adds to 100%.`),
    el("div", { class: "ci4-chart" }, [el("div", { class: "ci4-ylab" }, "Share of approach shots"), plot, xs, el("div", { class: "ci4-xlab" }, "Distance to the pin (yds)")]),
    el("div", { class: "ci4-key" }, [el("span", {}, [el("i", { class: "ci4-key-bar" }), "This course, off Cal\u2019s Aim"]), avg ? el("span", {}, [el("i", { class: "ci4-key-avg" }), (mineAvg ? `${pLabel}\u2019s average course on tour (${tc.length} courses, their actual shots)` : `Average course on tour (${tc.length} courses, the field\u2019s actual shots)`)]) : null, mine ? el("span", {}, [el("i", { class: "ci4-key-avg ci4-key-me" }), `${who} here (${pT} approach shots, as played)`]) : null]), read],
    `From the middle of Cal's Aim circle to the pin on the map, every pin on a hole shared equally. Par 3s from the tee; a par 5 goes for the green from the Aim when the field went for it from that far, else lays up where the field laid up.${M.noAim ? ` ${M.noAim} par-4/5 pin${M.noAim === 1 ? "" : "s"} with no Aim yet use where the field's drives finished.` : ""}`, "ci4-sec");
  if (pKey && !pTc) playerAppShares(all, pKey).then((l) => { if (!l || l.length < 2 || !node?.isConnected) return; const n2 = appDist(I, meta, data, all, S, who, pKey, pLabel, l); if (n2) node.replaceWith(n2); }).catch(() => {});
  return node;
}

/* ---------------- against the Top 10: where they gain, where the subject holds up ---------------- */
function vsTop(H, S, name, first, openHole, bare = false) { /* (update 1489) bare: the holes and skills pair only (Skill Importance with a player) */
  const holes = H.map((x) => { const a = x.me?.n ? x.me.sum / x.me.n : null, t = x.top?.n ? x.top.sum / x.top.n : null; return { ...x, a, t, v: a != null && t != null ? t - a : null }; }).filter((x) => x.v != null);
  const dists = skillsOf(S.sg, S.topSg).map((b) => { const me = S.rounds ? (S.sg[b] || 0) / S.rounds : null, tp = S.topRounds ? (S.topSg[b] || 0) / S.topRounds : null; return { b, me, tp, v: me != null && tp != null ? me - tp : null }; }).filter((x) => x.v != null && (S.sg[x.b] != null || S.topSg[x.b] != null));
  if (!holes.length && !dists.length) return [];
  const max = Math.max(...holes.map((x) => Math.abs(x.v)), ...dists.map((x) => Math.abs(x.v)), 0.01);
  const row = (k, v, onTap = null, max = 1) => { const r = el(onTap ? "button" : "div", { class: "ci2-vr", ...(onTap ? { type: "button" } : {}) }, [el("span", { class: "ci2-vr-k" }, k), el("span", { class: "ci2-vr-bar" }, el("i", { class: v < 0 ? "neg" : "pos", style: `width:${(Math.abs(v) / max) * 100}%` })), el("strong", { class: v < 0 ? "neg" : "pos" }, sgn(v))]); if (onTap) r.addEventListener("click", onTap); return r; };
  const scale = (list) => Math.max(...list.map((x) => Math.abs(x.v)), 0.01); // (update 493: each card its own scale)
  const lose = (list, k, tap) => list.filter((x) => x.v < -0.005).sort((a, b) => a.v - b.v).slice(0, 5).map((x) => row(k(x), x.v, tap ? () => tap(x) : null, scale(list)));
  const gain = (list, k, tap) => list.filter((x) => x.v > 0.005).sort((a, b) => b.v - a.v).slice(0, 3).map((x) => row(k(x), x.v, tap ? () => tap(x) : null, scale(list)));
  const col = (title, rows) => (rows.length ? el("div", { class: "ci2-vcol" }, [title ? el("h3", {}, title) : null, ...rows]) : null);
  const who = S.field ? "the field" : first;
  // (update 510) one card: every hole, then every skill, from the most strokes lost to the most gained
  const all = (list, k, tap) => [...list].sort((a, b) => a.v - b.v).map((x) => row(k(x), x.v, tap ? () => tap(x) : null, scale(list)));
  // (update 1020) the labels' column as wide as the longest label in it, so none wraps
  const part = (title, rows) => { if (!rows.length) return null; const n = Math.max(4, ...rows.map((r) => (r.querySelector(".ci2-vr-k")?.textContent || "").length));
    return el("div", { class: "ci2-vcol", style: `--vk:${n + 1}ch` }, [el("h3", { class: "ci2-sub" }, title), ...rows]); };
  /* (update 1204) as the Stats page's Getting better or worse: the Top 10 a hollow dot, the player a filled one; most lost first */
  void part; void all;
  const nm = S.field ? "Field" : first;
  /* (update 1362) the holes' averages are already to par (each score is kept as strokes over or under par): par was taken off
     twice, so every dot sat 3 to 5 strokes left of where it belonged */
  const tp = (v) => v;
  const hD = dblRows([...holes].sort((p, q) => p.v - q.v).map((x) => ({ k: `Hole ${x.h}${x.par ? ` · par ${x.par}` : ""}`, me: tp(x.a, x.par), top: tp(x.t, x.par), onTap: () => openHole(x.h) })), { who: nm, low: true, zero: holes.every((x) => x.par), fmt: (v) => (Math.abs(v) < 0.005 ? "E" : sgn(v)) });
  const sD = dblRows([...dists].sort((p, q) => p.v - q.v).map((x) => ({ k: x.b, me: x.me, top: x.tp })), { who: nm });
  const pair = el("div", { class: "ci2-pair2 ci-dpair" }, [hD ? el("div", { class: "ci2-vcol" }, [el("h3", { class: "ci2-sub" }, "Holes \u00b7 average score to par"), hD]) : null, sD ? el("div", { class: "ci2-vcol" }, [el("h3", { class: "ci2-sub" }, "Skills \u00b7 strokes gained a round"), sD]) : null]);
  if (bare) return pair;
  return [sec("AGAINST THE TOP 10 HERE", [pair],
    "The Top 10 here (hollow) against " + (S.field ? "the field" : first) + " (filled) \u00b7 holes: average score to par, even par in the middle, a lower score to the left; the number: strokes more (+) or fewer (\u2212) than the Top 10 \u00b7 skills: strokes gained a round, lowest to highest \u00b7 green: ahead, red: behind \u00b7 tap a hole to open it")];
}
export { holeShots as __holeShots, appDist as __appDist, scores as __scores, targetMix, vsTop as __vsTop, skillDbl as __skillDbl, skillChart as __skillChart }; // (test pages only; targetMix: the course report, update 1063)
