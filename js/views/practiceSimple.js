// (update 690) Practice, made simple. (update 691) Built around practice sessions:
//   Create Practice Session: tick the distance ranges to work on; for each, a number of shots and sets, or a time.
//   The page: In progress, Not yet started, Completed. Open one: tick the ranges for now, Start Practice (a timer starts),
//   then "Set N complete" (the set you're on) or "All sets complete". Honour system, no shot-by-shot detail.
// (update 1656) Timed Sessions: tick the distances to work on; while practicing, pick the distance you're on and the club, and its
//   clock runs; switch to another (distance, club) and back and each picks up where it left off; End session logs the time on each.
//   (update 1657) a list of rows, each a distance and a club (the club from the bag's stock yardages, changeable to any club in
//   the bag or the library); tap a row, Start / Pause, End Session.
//   practice/{owner}/plan/{id}  { type: "session", timed: true, title, createdAt, createdBy, dists: [{ key, cat, label }],
//                                 rows: [{ id, dk, club: { name, cat, type } }], times: { <row id>: secs }, run: { at, row } | null, secs, done }
//   Sessions with sets (drills sent from Stats, and the ones made before) keep their own screen.
// Coaches see their players' practice; a coach with COACHING (Allow coaching, on User Access) can create sessions for them.
//
//   practice/{owner}/plan/{id}  { type: "session", title, createdAt, createdBy, items: [{ key, cat, label, mode: "sets" | "time",
//                                 shots, sets, minutes, setsDone, secs, done }], run: { at, keys } | null, secs }
//                               (the plan collection: a coach with Allow coaching may write there; Stats' "Add to practice"
//                               drills live there too and are offered when creating a session)
//   practice/{owner}/log/{id}   each bit of practice done: { at, minutes, items: [{ key, title, cat, sets }] } (time and the coach view)
import { el, mount } from "../ui.js";
import { getState } from "../auth.js";
import { effectiveTeam } from "../preview.js";
import { teamLabels, plainName } from "../names.js";
import { listPlan, savePlanItem, deletePlanItem, newPlanId, planOwner, goalText, goalSource, removeFromPlan } from "../practice/plan.js";
import { playerPicker } from "../playerPicker.js";

const fsP = () => Promise.all([import("https://www.gstatic.com/firebasejs/12.12.1/firebase-firestore.js"), import("../firebase-init.js")]).then(([f, i]) => ({ ...f, db: i.db }));
async function listLog(owner) {
  if (!owner) return [];
  try { const { getDocs, collection, db } = await fsP(); const s = await getDocs(collection(db, "practice", owner, "log")); return s.docs.map((d) => ({ ...d.data(), id: d.id })).sort((a, b) => String(b.at).localeCompare(String(a.at))); }
  catch (err) { console.error(err); return []; }
}
async function deleteLog(owner, id) { const { deleteDoc, doc, db } = await fsP(); return deleteDoc(doc(db, "practice", owner, "log", id)); }
async function saveLog(owner, entry) { const { setDoc, doc, db } = await fsP(); const { id, ...rest } = entry; return setDoc(doc(db, "practice", owner, "log", id), JSON.parse(JSON.stringify(rest))); }

// the distance ranges used across the site (Additional Stats): each part of the game
const RANGES = [
  ["OTT", "Off the tee", ["Driver", "Non-Driver"]],
  ["APP", "Approach", ["50-75 yds", "75-100 yds", "100-120 yds", "120-140 yds", "140-160 yds", "160-180 yds", "180-200 yds", "200-220 yds", ">220 yds"]], // (update 693: 20-yard buckets, as in the data)
  ["ARG", "Short game", ["<30 yds", "30-50 yds", "Bunker"]],
  ["PUTT", "Putting", ["<5 ft", "5-10 ft", "10-15 ft", "15-20 ft", "20-25 ft", ">25 ft"]],
];
const AREA = { OTT: "Off the tee", APP: "Approach", ARG: "Short game", PUTT: "Putting", OTHER: "Other" };
const fmtMin = (m) => { m = Math.round(Number(m) || 0); if (!m) return "0m"; const h = Math.floor(m / 60), r = m % 60; return h ? `${h}h${r ? ` ${r}m` : ""}` : `${r}m`; };
const fmtClock = (secs) => { const s = Math.max(0, Math.floor(secs)); return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
const dayMs = 864e5, since = (days) => Date.now() - days * dayMs;
const ago = (iso) => { const t = Date.parse(iso); if (!Number.isFinite(t)) return "Never"; const d = Math.floor((Date.now() - t) / dayMs); return d <= 0 ? "Today" : d === 1 ? "Yesterday" : `${d} days ago`; };
const dateTxt = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? new Date(t).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }) : ""; };

const itemDone = (it) => !!it.done || (it.mode !== "time" && (it.setsDone || 0) >= (it.sets || 1)) || (it.mode === "time" && (it.secs || 0) >= (it.minutes || 0) * 60 && (it.minutes || 0) > 0);
const itemStarted = (it) => (it.setsDone || 0) > 0 || (it.secs || 0) > 0 || !!it.done;
const stateOf = (s) => (s.timed ? (s.done ? "done" : s.run || Object.keys(s.times || {}).length ? "prog" : "todo") : s.items?.length && s.items.every(itemDone) ? "done" : s.run || s.items?.some(itemStarted) ? "prog" : "todo");
const itemPlan = (it) => `${it.mode === "time" ? fmtMin(it.minutes) : `${it.shots} shots × ${it.sets} set${it.sets === 1 ? "" : "s"}`}${it.club && !it.byClub ? ` · ${it.club}` : ""}`; // (update 693: with its club)
const itemProgress = (it) => (it.mode === "time" ? `${fmtMin((it.secs || 0) / 60)} of ${fmtMin(it.minutes)}` : `${Math.min(it.setsDone || 0, it.sets)}/${it.sets} sets`);
const sessTitle = (s) => s.title || [...new Set((s.items || []).map((x) => AREA[x.cat] || "Practice"))].join(" + ") || "Practice";
const runSecs = (s) => (s.run?.at ? (Date.now() - Date.parse(s.run.at)) / 1000 : 0);
// (update 699) each range's target for a set ("Hit 7 of 10 fairways", "Average inside 8 ft"): from Stats, the drill's own
// goal (and where it came from: the average proximity to beat …); made here, picked when the session is made
export const TARGET_KIND = (cat, label, club) => { // (update 815: Practice Week uses it too)
  const c = String(club || ""), l = String(label || "");
  if (cat === "OTT" || /^driver$/i.test(c)) return "fairway";
  if (cat === "PUTT" || /putter/i.test(c)) return /(>|\+)\s*25|>25/.test(l) ? "lag" : "make";
  if (cat === "ARG" || /wedge/i.test(c)) return "prox";
  return "green";
};
export const TARGET_DEF = (kind, label) => { if (kind === "fairway") return 7; if (kind === "green") return 6; if (kind === "lag") return 7;
  if (kind === "prox") return /bunker/i.test(label) ? 10 : /30-50/.test(label) ? 12 : 8;
  const ft = Number((String(label).match(/\d+/g) || [])[0] || 5); return /</.test(label) ? 9 : ft < 10 ? 5 : ft < 15 ? 3 : ft < 20 ? 2 : 1; };
const targetText = (t) => (t ? goalText({ kind: t.kind, goal: t.goal, reps: t.reps, unit: t.unit, higher: t.higher, cat: t.cat }) : "");
const itemTarget = (it, drills = []) => { if (it.target) return it.target; const d = String(it.key || "").startsWith("d:") ? drills.find((x) => `d:${x.id}` === it.key) : null;
  return d && d.goal != null ? { kind: d.kind, goal: d.goal, reps: d.reps, unit: d.unit, higher: !!d.higher, cat: d.cat, src: goalSource(d) || "" } : null; };

export async function render(main, { flash = () => {}, previewClient = null, player = null, noPills = false } = {}) { /* (update 1180) noPills: Stats has one whose-switch at the top */ /* (update 1100) player: Stats' header player, for the pills */
  const state = getState(), team = effectiveTeam(state);
  /* (update 1648) Coaching (User Access) checked before the page draws: the router's check can still be on its way */
  if (!state.isAdmin && state.isTeam && !window.__taCoach && state.profile?.inviteCode) { try { window.__taCoach = !!(await (await import("../store.js")).myCoachAccess(state.profile.inviteCode)); } catch { /* not a coach */ } }
  const canCoach = () => !!state.isAdmin || !!window.__taCoach;
  const wrap = el("div", { class: "ps" });
  mount(main, wrap);
  const self = { owner: planOwner(state), key: state.profile?.clientKey || null, label: state.profile?.name || "Me", mine: true };
  let subject = previewClient?.key && !previewClient.self ? { owner: previewClient.key, key: previewClient.key, label: previewClient.label || "Player", mine: false } : self;
  const coachPlayers = !previewClient && (state.isTeam || state.isAdmin) ? (state.isAdmin && !team.preview ? null : [...teamLabels(team.teamAccess || {})].map(([k, l]) => [k, plainName(l)])) : [];
  /* (update 1100) in Stats: pills for the header player's practice and mine, in place of the picker and "‹ My practice" */
  const pillsOn = !!(player?.key && !previewClient && player.key !== self.key && (coachPlayers === null || coachPlayers.some(([k]) => k === player.key)));
  if (pillsOn) subject = { owner: player.key, key: player.key, label: player.label || "Player", mine: false };
  const whosePills = () => (pillsOn && !noPills ? el("div", { class: "pp-tabs st-pg-pills st-pg-sub st-whose", role: "group", "aria-label": "Whose practice", style: "--n:2" }, [[false, `${player.label}\u2019s Practice`], [true, "My Practice"]].map(([v, l]) => { const on = v === !!subject.mine; const b = el("button", { type: "button", class: `pp-tab${on ? " on" : ""}`, "aria-pressed": String(on) }, l); b.addEventListener("click", () => { if (!on) open(v ? self : { owner: player.key, key: player.key, label: player.label || "Player", mine: false }); }); return b; })) : null);
  let sessions = [], drills = [], log = [], alive = true, openId = null, tick = null, tab = /[?&]tab=lm\b/.test(location.hash) ? "lm" : /[?&]tab=sessions\b/.test(location.hash) ? "sessions" : "drills"; /* (update 1656: Drills first) */ // (update 700: Launch Monitor) (update 1646: Drills)
  window.addEventListener("hashchange", () => { alive = false; clearInterval(tick); }, { once: true });
  async function load() {
    const [p, l] = await Promise.all([listPlan(subject.owner), listLog(subject.owner)]);
    sessions = p.filter((x) => x.type === "session"); drills = p.filter((x) => x.type !== "session"); log = l;
    // (update 692) a drill added from Stats is a practice of its own (Not yet started): made once, the drill marked with it
    if (subject.mine || canCoach()) {
      for (const d of drills.filter((x) => !x.sessionId)) {
        const sid = newPlanId(), by = d.sentBy?.name ? { uid: d.sentBy.uid || null, name: d.sentBy.name } : { self: true, name: "you" };
        const sess = { id: sid, type: "session", title: d.title || "Practice", createdAt: d.addedAt || new Date().toISOString(), playerKey: d.playerKey || subject.key || "", fromStats: true, createdBy: by,
          items: [{ key: `d:${d.id}`, cat: d.cat || "OTHER", label: d.title || "Drill", mode: "sets", shots: Number(d.reps) || 10, sets: Number(d.setsAim) || 3, setsDone: 0, secs: 0, done: false,
            ...(d.goal != null ? { target: { kind: d.kind, goal: d.goal, reps: Number(d.reps) || 10, unit: d.unit || null, higher: !!d.higher, cat: d.cat, src: goalSource(d) || "" } } : {}) }], run: null };
        try { await savePlanItem(subject.owner, sess); await savePlanItem(subject.owner, { ...d, sessionId: sid }); sessions.push(sess); d.sessionId = sid; } catch (err) { console.error(err); }
      }
    }
  }
  const save = (s) => savePlanItem(subject.owner, s);
  const creator = () => subject.mine || canCoach();

  /* ---------------- coach view ---------------- */
  const summary = (lg, ss) => { const wk = lg.filter((e) => Date.parse(e.at) >= since(7));
    return { days: new Set(wk.map((e) => String(e.at).slice(0, 10))).size, minutes: wk.reduce((t, e) => t + (Number(e.minutes) || 0), 0), done: ss.filter((s) => stateOf(s) === "done").length, total: ss.length, last: lg[0]?.at || null }; };
  async function coachBox() {
    if (coachPlayers === null) { // the admin: find any player (no box round it)
      const { adminAllClients } = await import("../store.js");
      const all = [...(await adminAllClients().catch(() => ({ labels: new Map() }))).labels].map(([k, l]) => [k, plainName(l)]).sort((a, b) => String(a[1]).localeCompare(String(b[1])));
      // (update 699) the site's own player search (a drop-down as you type, as on every other page)
      const pp = playerPicker(new Map(all), (p) => { if (p) open({ owner: p.key, key: p.key, label: p.label, mine: false }); else if (!subject.mine) open(self); }, new Map(), null, { autoPick: false });
      if (!subject.mine && subject.key) pp.preset?.(subject.key);
      return el("section", { class: "ps-find" }, [el("p", { class: "ps-t" }, "PLAYERS’ PRACTICE"), el("div", { class: "analyze-picker" }, pp.node)]);
    }
    if (!coachPlayers.length) return null;
    const tb = el("tbody", {}, coachPlayers.map(([k, l]) => el("tr", { "data-k": k }, [el("td", {}, l), el("td", { colspan: 4, class: "muted small" }, "Loading…")])));
    const box = el("section", { class: "ps-card" }, [el("p", { class: "ps-t" }, "YOUR PLAYERS · LAST 7 DAYS"),
      el("div", { class: "ps-tw" }, el("table", { class: "ps-coach" }, [el("thead", {}, el("tr", {}, ["Player", "Last practiced", "Days", "Time", "Sessions done"].map((h, i) => el("th", { class: i > 1 ? "n" : "" }, h)))), tb]))]);
    (async () => { for (const [k, l] of coachPlayers) { if (!alive) return;
      const [p, g] = await Promise.all([listPlan(k).catch(() => []), listLog(k).catch(() => [])]), s = summary(g, p.filter((x) => x.type === "session"));
      const age = s.last ? (Date.now() - Date.parse(s.last)) / dayMs : 99, dot = age <= 3 ? "#30d158" : age <= 7 ? "#f5c400" : "#d0342c";
      const tr = tb.querySelector(`tr[data-k="${CSS.escape(k)}"]`); if (!tr) continue;
      tr.classList.add("ps-tap"); tr.tabIndex = 0; tr.addEventListener("click", () => open({ owner: k, key: k, label: l, mine: false }));
      mount(tr, [el("td", {}, [el("i", { class: "ps-dot", style: `background:${dot}` }), l]), el("td", {}, ago(s.last)), el("td", { class: "n" }, String(s.days)), el("td", { class: "n" }, fmtMin(s.minutes)), el("td", { class: "n" }, s.total ? `${s.done}/${s.total}` : "—")]); } })();
    return box;
  }

  /* ---------------- create a session ---------------- */
  // (update 1656) made as Timed Sessions (createTimed). (update 1657) the clubs: the ones in the bag now, then every other club in
  // the library (What's in the Bag's Available Clubs), each { id, name ("7i · Apex TCB"), label, make, cat, type, yards }
  let bagP = null;
  const myClubs = () => (bagP ||= (async () => {
    const uid0 = subject.mine ? state.user?.uid : subject.key; if (!uid0) return { bag: [], other: [] };
    const B = await import("../bag.js"), uid = subject.mine ? (await B.myBagUid(state)) || state.user.uid : (await B.bagOwnerOf(subject.key).catch(() => null)) || `p_${subject.key}`;
    const { getDoc, doc, db } = await fsP(); let d = {}; try { const x = await getDoc(doc(db, "bags", uid)); d = x.exists() ? x.data() : {}; } catch (err) { console.warn("timed: bag", err); }
    const { library, inBag } = B.libraryFrom(d), now = (d.clubs || []).length ? d.clubs : inBag.map((id) => library.find((c) => c.id === id)).filter(Boolean);
    const one = (c) => { const label = B.clubLabel(c), make = B.clubMake(c); return label ? { id: c.id || `${c.cat}|${c.type}|${make}`, name: make ? `${label} \u00b7 ${make}` : label, label, make, cat: c.cat, type: c.type, yards: Number(c.yards) || 0 } : null; };
    const bag = now.map(one).filter(Boolean).sort((x, y) => B.clubRank(x.label) - B.clubRank(y.label)), have = new Set(bag.map((c) => c.name));
    const other = library.filter((c) => !B.isGenericClub(c)).map(one).filter((c) => c && !have.has(c.name) && (have.add(c.name), true)).sort((x, y) => B.clubRank(x.label) - B.clubRank(y.label) || x.name.localeCompare(y.name));
    return { bag, other }; })().catch((err) => { console.warn(err); return { bag: [], other: [] }; }));
  /* ---------------- a session, open ---------------- */
  function sessionView(s) {
    /* (update 1648) a coach (Coaching on User Access) runs a player's session as the player does: ticks, Start, sets, Pause */
    const mine = subject.mine || canCoach(), running = !!s.run;
    const chosen = new Set(running ? s.run.keys : s.items.filter((x) => !itemDone(x)).map((x) => x.key));
    const back = el("button", { type: "button", class: "link" }, "‹ All sessions"); back.addEventListener("click", () => { openId = null; clearInterval(tick); draw(); });
    const sel = () => s.items.filter((x) => chosen.has(x.key) && !itemDone(x));
    const curSet = () => { const xs = sel().filter((x) => x.mode !== "time"); return xs.length ? Math.min(...xs.map((x) => (x.setsDone || 0) + 1)) : null; };
    // time since Start goes to each range being worked on, shared out
    const bank = () => { const secs = runSecs(s), xs = s.items.filter((x) => s.run.keys.includes(x.key)); if (secs > 0 && xs.length) for (const x of xs) x.secs = (x.secs || 0) + secs / xs.length; s.secs = (s.secs || 0) + secs; s.run.at = new Date().toISOString(); return secs; };
    const logIt = (secs, setsBy) => saveLog(subject.owner, { id: newPlanId(), at: new Date().toISOString(), minutes: Math.round(secs / 60), session: s.id,
      items: s.items.filter((x) => s.run?.keys?.includes(x.key) || setsBy?.has(x.key)).map((x) => ({ key: x.key, title: x.label, cat: x.cat, sets: setsBy?.get(x.key) || 0, ...(x.club ? { club: x.club, byClub: !!x.byClub } : {}) })) });
    const rows = s.items.map((x) => {
      const d = itemDone(x), box = el("input", { type: "checkbox", checked: chosen.has(x.key) && !d, disabled: d || running || !mine });
      box.addEventListener("change", () => { if (box.checked) chosen.add(x.key); else chosen.delete(x.key); });
      const tg = itemTarget(x, drills);
      return el("tr", { class: d ? "ps-done" : running && s.run.keys.includes(x.key) ? "ps-now" : "" }, [el("td", {}, mine ? box : null), el("td", {}, x.label), el("td", {}, itemPlan(x)),
        el("td", { class: "ps-tgt" }, tg ? [el("strong", {}, `${targetText(tg)} a set`), tg.src ? el("span", { class: "muted small ps-tgt-src" }, ` (${tg.src})`) : null] : el("span", { class: "muted small" }, "—")),
        el("td", { class: "n" }, d ? "✓ Done" : itemProgress(x))]);
    });
    const clock = el("b", { class: "ps-clock" }, fmtClock((s.secs || 0) + runSecs(s)));
    clearInterval(tick); if (running) tick = setInterval(() => { if (!clock.isConnected) { clearInterval(tick); return; } clock.textContent = fmtClock((s.secs || 0) + runSecs(s)); }, 1000);
    const acts = el("div", { class: "ps-btns" });
    if (mine && !running && stateOf(s) !== "done") {
      const start = el("button", { type: "button", class: "btn ps-big" }, "▶ Start Practice");
      start.addEventListener("click", async () => { const xs = sel(); if (!xs.length) { flash("Tick what you’re working on first.", "error"); return; }
        s.run = { at: new Date().toISOString(), keys: xs.map((x) => x.key) }; await save(s); draw(); });
      acts.appendChild(start);
    }
    if (mine && running) {
      const n = curSet(), xs = s.items.filter((x) => s.run.keys.includes(x.key));
      if (n != null) { const b = el("button", { type: "button", class: "btn ps-big" }, `✓ Set ${n} complete`); b.addEventListener("click", async () => {
        const secs = bank(), by = new Map();
        for (const x of xs) if (x.mode !== "time" && !itemDone(x) && (x.setsDone || 0) + 1 === n) { x.setsDone = (x.setsDone || 0) + 1; by.set(x.key, 1); }
        if (xs.every(itemDone)) s.run = null;
        await logIt(secs, by); await save(s); await load(); flash(s.run ? `Set ${n} done.` : "All done!", "ok"); draw(); }); acts.appendChild(b); }
      const all = el("button", { type: "button", class: `btn ${n != null ? "ghost" : "ps-big"}` }, "✓ All sets complete");
      all.addEventListener("click", async () => { const secs = bank(), by = new Map();
        for (const x of xs) { if (x.mode !== "time") by.set(x.key, Math.max(0, x.sets - (x.setsDone || 0))), x.setsDone = x.sets; x.done = true; }
        s.run = null; await logIt(secs, by); await save(s); await load(); flash("Nice work: those are done.", "ok"); draw(); });
      const pause = el("button", { type: "button", class: "btn ghost" }, "⏸ Pause");
      pause.addEventListener("click", async () => { const secs = bank(); s.run = null; await logIt(secs, new Map()); await save(s); await load(); draw(); });
      acts.append(all, pause);
    }
    if (stateOf(s) === "done" && creator()) { const ag = el("button", { type: "button", class: "btn ps-big" }, "↻ Practice Again"); ag.addEventListener("click", () => practiceAgain(s, ag)); acts.appendChild(ag); }
    const del = (mine || canCoach()) ? el("button", { type: "button", class: "link danger" }, "Delete this session") : null;
    del?.addEventListener("click", () => delSession(s));
    return [back,
      el("header", { class: "ps-head" }, [el("h1", {}, sessTitle(s)), el("p", { class: "muted" }, [`Created ${dateTxt(s.createdAt)} `, byPill(s)])]),
      el("div", { class: "ps-runbox" }, [el("span", { class: "muted small" }, running ? "Practicing" : "Time so far"), clock]),
      el("div", { class: "ps-tw" }, el("table", { class: "ps-sess-t" }, [el("thead", {}, el("tr", {}, [el("th", {}, ""), el("th", {}, "Range"), el("th", {}, "Plan"), el("th", {}, "Target"), el("th", { class: "n" }, "Progress")])), el("tbody", {}, rows)])),
      mine && !running && stateOf(s) !== "done" ? el("p", { class: "muted small" }, "Tick what you’re working on now, then start.") : null,
      acts, del];
  }

  /* ---------------- (update 1656) timed sessions. (update 1657) a list of rows: a distance and a club each ---------------- */
  const whoMade = () => (subject.mine ? { self: true, name: "you" } : { uid: state.user?.uid || null, name: state.profile?.name || (state.isAdmin ? "Callaway" : "Coach") });
  const distOf = (s, dk) => (s.dists || []).find((d) => d.key === dk) || { key: dk, cat: dk.split("|")[0], label: dk.split("|").slice(1).join("|") };
  const timedSecs = (s) => (s.secs || 0) + runSecs(s);
  const rowId = () => Math.random().toString(36).slice(2, 9);
  const clubRef = (c) => (c ? { name: c.name, cat: c.cat || "", type: c.type || "" } : null);
  /* the club for a distance from the bag's stock yardages: the one nearest the middle of the range; the driver off the tee, the
     longest other wood or hybrid for Non-Driver, the putter on the green, the most lofted wedge round the green (else by yards) */
  const midOf = (label) => { const n = String(label).match(/\d+/g)?.map(Number) || []; return /^>/.test(label) ? n[0] + 10 : /^</.test(label) ? n[0] / 2 : n.length > 1 ? (n[0] + n[1]) / 2 : n[0] || null; };
  const loftOf = (c) => Number(String(c.type || "").replace(/[^\d.]/g, "")) || 0;
  function clubFor(cat, label, bag) {
    const is = (c, k) => c.cat === k;
    if (cat === "PUTT") return bag.find((c) => is(c, "Putter")) || null;
    if (cat === "OTT" && /^driver$/i.test(label)) return bag.find((c) => is(c, "Driver")) || null;
    if (cat === "OTT") return bag.filter((c) => ["Fairway Wood", "Hybrid", "Non-Driver"].includes(c.cat)).sort((a, b) => loftOf(a) - loftOf(b))[0] || bag.find((c) => is(c, "Iron")) || null;
    const wedges = bag.filter((c) => is(c, "Wedge")).sort((a, b) => loftOf(b) - loftOf(a));
    if (cat === "ARG" && (/bunker/i.test(label) || !wedges.some((c) => c.yards))) return /bunker/i.test(label) ? wedges.find((c) => loftOf(c) >= 54 && loftOf(c) <= 58) || wedges[0] || null : wedges[0] || null;
    const m = midOf(label), withY = bag.filter((c) => c.yards > 0 && c.cat !== "Putter");
    if (m != null && withY.length) return [...withY].sort((a, b) => Math.abs(a.yards - m) - Math.abs(b.yards - m))[0];
    return cat === "ARG" ? wedges[0] || null : null;
  }
  /* (update 1659) the club for a distance to start with: from the stock yardages. (update 1660) two menus: the club type (every type
     of the player's clubs that suits the category: any iron, wedge, hybrid or wood on an approach distance) and then the brand and
     model of that type (the bag's first) */
  /* the type: from every club's stock yardage (nearest the middle of the range), so a bag short of clubs doesn't put a 7i on 50-75 yds;
     the model: the bag's club of that type when there is one */
  const defClub = (d, clubs) => { const c = clubFor(d.cat, d.label, [...clubs.bag, ...clubs.other]); return c ? clubs.bag.find((x) => typeKey(x) === typeKey(c)) || c : null; };
  const typeKey = (c) => (["Driver", "Non-Driver", "Putter"].includes(c.cat) ? c.cat : `${c.cat}|${c.type}`);
  const SUITS = { "OTT|Driver": ["Driver"], "OTT|Non-Driver": ["Non-Driver", "Fairway Wood", "Hybrid", "Iron"], APP: ["Iron", "Wedge", "Hybrid", "Fairway Wood", "Non-Driver"], ARG: ["Wedge", "Iron"], PUTT: ["Putter"] };
  const typeLabel = (c) => (["Driver", "Non-Driver", "Putter"].includes(c.cat) ? c.cat : c.label || c.name.split(" \u00b7 ")[0]);
  function typesFor(d, clubs) {
    const cats = SUITS[`${d.cat}|${d.label}`] || SUITS[d.cat] || [], by = new Map();
    for (const c of [...clubs.bag, ...clubs.other]) { if (!cats.includes(c.cat) || (c.cat === "Iron" && c.type === "Iron")) continue;
      const k = typeKey(c); if (!by.has(k)) by.set(k, { key: k, label: typeLabel(c), cat: c.cat, models: [] }); by.get(k).models.push(c); }
    const order = (t) => CLUB_ORDER.indexOf(t.cat) * 100 + (t.models.find((m) => m.yards)?.yards ? 99 - Math.min(98, Math.round(t.models.find((m) => m.yards).yards / 4)) : 50);
    return [...by.values()].sort((x, y) => order(x) - order(y) || x.label.localeCompare(y.label, undefined, { numeric: true }));
  }
  const CLUB_ORDER = ["Driver", "Non-Driver", "Fairway Wood", "Hybrid", "Iron", "Wedge", "Putter"];
  /* a session from 1656 (a club picked as you went): its (distance, club) pairs become rows */
  const rowsOf = (s) => { if (Array.isArray(s.rows)) return s.rows;
    const rows = [], times = {}; for (const [k, t] of Object.entries(s.times || {})) { const [dk, club] = k.split("||"), id = rowId(); rows.push({ id, dk, club: club ? { name: club } : null }); times[id] = t; }
    for (const d of s.dists || []) if (!rows.some((r) => r.dk === d.key)) rows.push({ id: rowId(), dk: d.key, club: null });
    s.rows = rows; s.times = times; if (s.run?.combo) { const [dk, club] = s.run.combo.split("||"); s.run = { at: s.run.at, row: rows.find((r) => r.dk === dk && r.club?.name === club)?.id || null }; if (!s.run.row) s.run = null; }
    return rows; };
  /* (update 1659) made straight away with every distance (no picking); each gets its club from the bag's stock yardages */
  async function createTimed(btn) {
    btn.disabled = true;
    const clubs = await myClubs(), dists = RANGES.flatMap(([cat, , bands]) => bands.map((b) => ({ key: `${cat}|${b}`, cat, label: b })));
    const s = { id: newPlanId(), type: "session", timed: true, title: "", createdAt: new Date().toISOString(), playerKey: subject.key || "", createdBy: whoMade(), dists,
      rows: dists.map((d) => ({ id: rowId(), dk: d.key, club: clubRef(defClub(d, clubs)) })), times: {}, run: null, secs: 0, done: false, items: [] };
    try { await save(s); flash("Session created.", "ok"); await load(); openId = s.id; draw(); window.scrollTo(0, 0); }
    catch (err) { console.error(err); btn.disabled = false; flash(err?.code === "permission-denied" ? "Not allowed: ask the admin to tick COACHING for you on User Access." : "Couldn\u2019t create the session.", "error"); }
  }
  function timedCard(s) {
    const st = stateOf(s), rows = rowsOf(s), n = new Set(rows.map((r) => r.dk)).size;
    const b = el("button", { type: "button", class: `ps-scard ${st}` }, [
      el("span", { class: "ps-row" }, [el("strong", {}, s.title || [...new Set((s.dists || []).map((x) => AREA[x.cat] || "Practice"))].join(" + ") || "Timed session"), el("span", { class: "ps-pills" }, [byPill(s), el("span", { class: `ps-pill ${st}` }, st === "done" ? "Completed" : s.run ? "Practicing now" : st === "prog" ? "In progress" : "Not started")])]),
      el("span", { class: "ps-goaltxt" }, `${n} distance${n === 1 ? "" : "s"} \u00b7 ${rows.length} club${rows.length === 1 ? "" : "s"} \u00b7 ${fmtMin(timedSecs(s) / 60)} so far \u00b7 created ${dateTxt(s.createdAt)}`),
      el("span", { class: "ps-bar" }, el("i", { style: `width:${st === "done" ? 100 : st === "prog" ? 50 : 0}%;${st === "done" ? "background:#30d158" : ""}` }))]);
    b.addEventListener("click", () => { openId = s.id; draw(); window.scrollTo(0, 0); });
    if (st !== "done" || !creator()) return withX(s, b);
    const again = el("button", { type: "button", class: "btn ghost ps-again" }, "\u21bb Practice Again"); again.addEventListener("click", () => practiceAgain(s, again));
    return withX(s, el("div", { class: "ps-scard-row" }, [b, again]));
  }
  function timedView(s) {
    const can = creator() && !s.done; let clubs = { bag: [], other: [] };
    rowsOf(s); s.times ||= {};
    let sel = s.run?.row || s.selRow || s.rows[0]?.id || null;
    const back = el("button", { type: "button", class: "link" }, "\u2039 All sessions"); back.addEventListener("click", () => { openId = null; clearInterval(tick); draw(); });
    const rowOf = (id) => s.rows.find((r) => r.id === id);
    const bank = () => { if (!s.run?.at) return; const secs = runSecs(s); if (secs > 0) { s.times[s.run.row] = (s.times[s.run.row] || 0) + secs; s.secs = (s.secs || 0) + secs; } s.run = null; };
    const put = async () => { s.selRow = sel; try { await save(s); } catch (err) { console.error(err); flash("Couldn\u2019t save just now.", "error"); } paint(); };
    const liveOf = (id) => (s.times[id] || 0) + (s.run?.row === id ? runSecs(s) : 0);
    /* tap a row: it's the one being practiced (the clock moves to it if it's running) */
    const pickRow = (id) => { if (sel === id) return; sel = id; if (s.run && can) { bank(); s.run = { at: new Date().toISOString(), row: id }; put(); } else { s.selRow = id; paint(); } };
    /* a club changed: on a row with no time yet, the row's club; on one with time, a new row for the distance with that club (the
       time stays with the club it was spent with) */
    const setClub = (r, c) => { if (!c || c.name === r.club?.name) return;
      const dup = s.rows.find((x) => x.dk === r.dk && x.club?.name === c.name); if (dup) { pickRow(dup.id); paint(); return; }
      if (!liveOf(r.id)) { r.club = clubRef(c); put(); return; }
      const nr = { id: rowId(), dk: r.dk, club: clubRef(c) }; s.rows.splice(s.rows.indexOf(r) + 1, 0, nr); const running = s.run?.row === r.id; sel = nr.id; if (running) { bank(); s.run = { at: new Date().toISOString(), row: nr.id }; } put(); };
    /* + another club: the same distance with the next club type along (the stock-yardage default is only where it starts) */
    const addRow = (r) => { const ts = typesFor(distOf(s, r.dk), clubs), used = new Set(s.rows.filter((x) => x.dk === r.dk).map((x) => rowType(x))), i = ts.findIndex((t) => t.key === rowType(r));
      const t = [...ts.slice(i + 1), ...ts.slice(0, Math.max(0, i))].find((x) => !used.has(x.key)) || ts[i] || null, next = t ? t.models[0] : null;
      const nr = { id: rowId(), dk: r.dk, club: clubRef(next) }; s.rows.splice(s.rows.indexOf(r) + 1, 0, nr); pickRow(nr.id); put(); };
    /* (update 1659) × asks: Delete (the row comes off the session) or Reset (its time back to 0:00:00); either way its time comes off the total */
    const clearTime = (r) => { const wasOn = s.run?.row === r.id; if (wasOn) bank(); s.secs = Math.max(0, (s.secs || 0) - (s.times[r.id] || 0)); delete s.times[r.id]; return wasOn; };
    const dropRow = (r) => { clearTime(r); const i = s.rows.indexOf(r); s.rows.splice(i, 1); if (sel === r.id) sel = s.rows[Math.min(i, s.rows.length - 1)]?.id || null; put(); };
    const resetRow = (r) => { if (clearTime(r)) s.run = { at: new Date().toISOString(), row: r.id }; put(); };
    const askRow = (r) => { const d = distOf(s, r.dk), t = liveOf(r.id), what = `${AREA[d.cat] || ""} \u00b7 ${d.label}${r.club ? ` \u00b7 ${r.club.name.split(" \u00b7 ")[0]}` : ""}`;
      const del = el("button", { type: "button", class: "btn ps-tx-del" }, "Delete"), rs = el("button", { type: "button", class: "btn ghost" }, "Reset"), no = el("button", { type: "button", class: "btn ghost" }, "Cancel");
      const sh = modal(what, [el("p", { class: "muted small" }, `Delete takes this row off the session. Reset keeps it and sets its time back to 0:00:00.${t >= 1 ? ` Either way its ${fmtClock(t)} comes off the total.` : ""}`), el("div", { class: "ps-btns ps-tx-btns" }, [del, rs, no])]);
      rs.disabled = t < 1; no.addEventListener("click", sh.close); del.addEventListener("click", () => { sh.close(); dropRow(r); }); rs.addEventListener("click", () => { sh.close(); resetRow(r); }); };
    const all0 = () => [...clubs.bag, ...clubs.other];
    const rowType = (r) => { if (!r.club) return null; const c = r.club.cat ? r.club : all0().find((x) => x.name === r.club.name); return c?.cat ? typeKey(c) : `name|${r.club.name.split(" \u00b7 ")[0]}`; };
    /* (update 1660) two menus: the club type, then its brand and model; each shown as a box with the menu laid over it */
    const menu = (label, shown, opts, cur, onPick, wide) => {
      const sl = el("select", { class: "ps-tclub ps-tclub-sel", "aria-label": label, disabled: !can }, opts.map(([v, t, grp]) => (grp ? el("optgroup", { label: grp }, t.map(([v2, t2]) => el("option", { value: v2, selected: v2 === cur }, t2))) : el("option", { value: v, selected: v === cur, disabled: v === "" }, t))));
      sl.addEventListener("click", (e) => e.stopPropagation()); sl.addEventListener("change", () => onPick(sl.value));
      return el("span", { class: `ps-tcw${wide ? " ps-tcw-m" : ""}${can ? "" : " off"}` }, [el("span", { class: "ps-tcv" }, [wide ? el("small", {}, shown) : el("b", {}, shown), can && opts.length > 1 ? el("i", { "aria-hidden": "true" }, "\u25be") : null]), sl]);
    };
    const clubSel = (r) => {
      const d = distOf(s, r.dk), ts = typesFor(d, clubs), tk = rowType(r), t = ts.find((x) => x.key === tk);
      const curName = r.club?.name || "", tLabel = t ? t.label : curName ? curName.split(" \u00b7 ")[0] : "Pick a club";
      const tOpts = [...(t || !curName ? [] : [[tk, tLabel]]), ...(!curName ? [["", "Pick a club"]] : []), ...ts.map((x) => [x.key, x.label])];
      if (!ts.length && !curName) return [el("span", { class: "muted small" }, "No clubs for this in What\u2019s in the Bag")];
      const typeM = menu(`Club for ${d.label}`, tLabel, tOpts, tk || "", (v) => { const nt = ts.find((x) => x.key === v); if (nt) setClub(r, nt.models[0]); }, false);
      if (!t) return [typeM];
      const inBag = t.models.filter((c) => clubs.bag.includes(c)), other = t.models.filter((c) => !clubs.bag.includes(c)), mk = (c) => [c.name, c.make || c.name];
      const mOpts = [...(t.models.some((c) => c.name === curName) || !curName ? [] : [[curName, curName.split(" \u00b7 ").slice(1).join(" \u00b7 ") || curName]]),
        ...(inBag.length && other.length ? [[null, inBag.map(mk), "In the bag"], [null, other.map(mk), "My other clubs"]] : t.models.map(mk))];
      const cur = t.models.find((c) => c.name === curName);
      const modelM = menu(`Brand and model of the ${t.label} for ${d.label}`, cur?.make || curName.split(" \u00b7 ").slice(1).join(" \u00b7 ") || "\u2014", mOpts, curName, (v) => { const c = t.models.find((x) => x.name === v); if (c) setClub(r, c); }, true);
      return [el("span", { class: "ps-tpair" }, [typeM, modelM])];
    };
    const box = el("div", {});
    /* (update 1661) the selected row's own controls: Play, Pause and × (no box above the table, no Start / Pause at the bottom) */
    const play = async (r) => { if (!r.club || s.run?.row === r.id) return; bank(); s.run = { at: new Date().toISOString(), row: r.id }; await put(); };
    const pause = async () => { if (!s.run) return; bank(); await put(); };
    const rowBtns = (r, d) => { const live = s.run?.row === r.id, b = (cls, txt, lbl, dis, fn) => { const x = el("button", { type: "button", class: `ps-tbtn ${cls}`, "aria-label": lbl, title: lbl, disabled: dis }, txt); x.addEventListener("click", (e) => { e.stopPropagation(); fn(); }); return x; };
      const what = `${d.label}${r.club ? `, ${r.club.name}` : ""}`;
      return el("span", { class: "ps-tctl" }, [b("ps-tplay", "\u25b6", `Play ${what}`, live || !r.club, () => play(r)), b("ps-tpause", "\u275a\u275a", `Pause ${what}`, !live, pause), b("ps-txb", "\u00d7", `Delete or reset ${what}`, false, () => askRow(r))]); };
    const paint = () => {
      /* (update 1659) farthest to shortest: Driver, Non-Driver, then >220 yds down to 50-75, 30-50, <30, Bunker, >25 ft down to <5 ft */
      const cats = ["OTT", "APP", "ARG", "PUTT", "OTHER"], far = (d) => { const b = RANGES.find((x) => x[0] === d.cat)?.[2] || [], i = b.indexOf(d.label); return i < 0 ? 99 : d.cat === "OTT" || d.label === "Bunker" ? i : b.length - i; };
      const rows = s.rows.map((r, i) => [r, i]).sort(([a, i], [b, j]) => { const x = distOf(s, a.dk), y = distOf(s, b.dk); return cats.indexOf(x.cat) - cats.indexOf(y.cat) || far(x) - far(y) || i - j; }).map(([r]) => r);
      let last = ""; const trs = [];
      for (const r of rows) { const d = distOf(s, r.dk); if (d.cat !== last) { last = d.cat; trs.push(el("tr", { class: "ps-tcat" }, [el("td", { class: "ps-tcc" }), el("td", { colspan: can ? "5" : "4" }, (AREA[d.cat] || "Other").toUpperCase())])); }
        const on = sel === r.id, live = s.run?.row === r.id;
        const tr = el("tr", { class: `ps-trow${on ? " sel" : ""}`, tabindex: can ? "0" : null, "aria-selected": String(on) }, [
          el("td", { class: "ps-trad" }, el("span", { class: "ps-rad", "aria-hidden": "true" })), el("td", { class: "ps-tcc" }, AREA[d.cat] || ""), el("td", { class: "ps-tdist" }, d.label),
          el("td", { class: "ps-tclubc" }, [...clubSel(r), on && can ? (() => { const a = el("button", { type: "button", class: "link ps-tadd" }, "+ another club"); a.addEventListener("click", (e) => { e.stopPropagation(); addRow(r); }); return a; })() : null]),
          el("td", { class: `n${live ? " ps-live" : ""}`, "data-r": r.id }, fmtClock(liveOf(r.id))),
          can ? el("td", { class: "ps-tx" }, on ? rowBtns(r, d) : null) : null]);
        if (can) { tr.addEventListener("click", () => pickRow(r.id)); tr.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pickRow(r.id); } }); }
        trs.push(tr); }
      trs.push(el("tr", { class: "ps-ttot" }, [el("td", {}), el("td", { class: "ps-tcc" }), el("td", { colspan: "2" }, "Total"), el("td", { class: "n" }, fmtClock(timedSecs(s))), can ? el("td", {}) : null]));
      const cur = rowOf(s.run?.row || sel);
      const acts = el("div", { class: "ps-tbtns" });
      if (can) {
        const end = el("button", { type: "button", class: "btn ghost" }, "\u2713 End Session"); end.disabled = !s.run && !Object.values(s.times).some((t) => t >= 1);
        /* (update 1661) ending it drops the rows with no time */
        end.addEventListener("click", async () => { bank(); s.done = true; s.endedAt = new Date().toISOString(); end.disabled = true; const rows0 = s.rows;
          s.rows = s.rows.filter((r) => (s.times[r.id] || 0) >= 1); for (const k of Object.keys(s.times)) if (!s.rows.some((r) => r.id === k)) delete s.times[k];
          const its = s.rows.filter((r) => (s.times[r.id] || 0) >= 1).map((r) => { const d = distOf(s, r.dk), t = s.times[r.id]; return { key: r.dk, title: `${AREA[d.cat] || ""} \u00b7 ${d.label}`, cat: d.cat, club: r.club?.name || "", m: Math.round((t / 60) * 10) / 10, secs: Math.round(t) }; });
          try { if (its.length) await saveLog(subject.owner, { id: newPlanId(), at: new Date().toISOString(), minutes: Math.round((s.secs || 0) / 60), session: s.id, items: its }); await save(s); await load(); flash(`Logged ${fmtMin((s.secs || 0) / 60)} on ${its.length} distance and club${its.length === 1 ? "" : "s"}.`, "ok"); draw(); }
          catch (err) { console.error(err); s.done = false; s.rows = rows0; end.disabled = false; flash("Couldn\u2019t end the session just now. Try again.", "error"); } });
        acts.append(end); }
      mount(box, [
        el("div", { class: "ps-tw" }, el("table", { class: "ps-sess-t ps-timed-t" }, [el("thead", {}, el("tr", {}, [el("th", {}, ""), el("th", { class: "ps-tcc" }, "Category"), el("th", {}, "Distance"), el("th", {}, "Club"), el("th", { class: "n" }, "Time"), can ? el("th", { class: "ps-tx" }, "") : null])), el("tbody", {}, trs)])),
        can && cur && !cur.club ? el("p", { class: "muted small" }, "Pick a club for this row to start.") : null,
        acts]);
    };
    clearInterval(tick); tick = setInterval(() => { if (!box.isConnected) { clearInterval(tick); return; } if (!s.run) return; const td = box.querySelector(`td[data-r="${CSS.escape(s.run.row)}"]`); if (td) td.textContent = fmtClock(liveOf(s.run.row)); const tt = box.querySelector(".ps-ttot .n"); if (tt) tt.textContent = fmtClock(timedSecs(s)); }, 1000);
    myClubs().then((c) => { clubs = c; let ch = false; if (can) for (const r of s.rows) if (!r.club) { const k = defClub(distOf(s, r.dk), c); if (k) { r.club = clubRef(k); ch = true; } } if (ch) put(); else paint(); });
    paint();
    const del = creator() ? el("button", { type: "button", class: "link danger ps-tdel" }, "Delete Session") : null;
    del?.addEventListener("click", () => delSession(s));
    const again = s.done && creator() ? (() => { const b = el("button", { type: "button", class: "btn ps-big" }, "\u21bb Practice Again"); b.addEventListener("click", () => practiceAgain(s, b)); return b; })() : null;
    return [back, el("header", { class: "ps-head ps-head-t" }, [el("h1", {}, s.title || "Timed session"), el("p", { class: "muted" }, [`Created ${dateTxt(s.createdAt)} `, byPill(s)])]), box, again, del];
  }

  /* (update 1660) delete a session (from its page or the × on its card); its logged time goes too */
  async function delSession(s) {
    if (!confirm(`Delete this ${s.timed ? "" : "practice "}session? Its time${s.timed ? "" : " and sets"} come${s.timed ? "s" : ""} out of ${subject.mine ? "your" : `${subject.label}\u2019s`} totals too.`)) return;
    clearInterval(tick);
    // (update 693) its logged practice goes too (Where the time went, the week's totals, the coach view)
    for (const e of log.filter((x) => x.session === s.id)) { try { await deleteLog(subject.owner, e.id); } catch (err) { console.error(err); } }
    // (update 699) a session from Stats takes its drill (and the goal it made) out of the plan, so Stats offers "Add to Practice" again
    for (const dr of drills.filter((x) => x.sessionId === s.id)) { try { await removeFromPlan(state, { drill: dr, playerKey: dr.playerKey || null }); } catch (err) { console.error(err); try { await deletePlanItem(subject.owner, dr.id); } catch { /* */ } } }
    if (drills.some((x) => x.sessionId === s.id)) window.__taPlanChanged = Date.now();
    try { await deletePlanItem(subject.owner, s.id); } catch (err) { console.error(err); flash("Couldn\u2019t delete the session just now.", "error"); return; }
    if (openId === s.id) openId = null; await load(); draw();
  }
  const withX = (s, node) => { if (!creator()) return node;
    const x = el("button", { type: "button", class: "ps-scard-x", "aria-label": `Delete ${s.title || "this session"}`, title: "Delete session" }, "\u00d7"); x.addEventListener("click", () => delSession(s));
    return el("div", { class: "ps-scard-xrow" }, [node, x]); };
  /* ---------------- the list ---------------- */
  // (update 692) who put it on the list: you (or the player), or a coach by name; and whether it came from Stats
  function byPill(s) {
    const c = s.createdBy, you = !c || !!c.self;
    const who = you ? (subject.mine ? "Added by you" : `Added by ${subject.label}`) : `Added by ${c.name || "a coach"}`;
    return el("span", { class: `ps-pill ps-by${you ? "" : " coach"}` }, `${who}${s.fromStats ? " \u00b7 from Stats" : ""}`);
  }
  function card(s) {
    if (s.timed) return timedCard(s);
    const st = stateOf(s), n = s.items.length, d = s.items.filter(itemDone).length;
    const b = el("button", { type: "button", class: `ps-scard ${st}` }, [
      el("span", { class: "ps-row" }, [el("strong", {}, sessTitle(s)), el("span", { class: "ps-pills" }, [byPill(s), el("span", { class: `ps-pill ${st}` }, st === "done" ? "Completed" : st === "prog" ? (s.run ? "Practicing now" : `In progress · ${d}/${n}`) : "Not started")])]),
      el("span", { class: "ps-goaltxt" }, `${n} range${n === 1 ? "" : "s"} · ${fmtMin((s.secs || 0) / 60 + runSecs(s) / 60)} so far · created ${dateTxt(s.createdAt)}`),
      (() => { const ts = s.items.map((x) => itemTarget(x, drills)).filter(Boolean); return ts.length ? el("span", { class: "ps-goaltxt ps-card-tgt" }, `Target: ${n === 1 ? targetText(ts[0]) : `${ts.length} target${ts.length === 1 ? "" : "s"} set`} a set${n === 1 && ts[0].src ? ` (${ts[0].src})` : ""}`) : null; })(),
      el("span", { class: "ps-bar" }, el("i", { style: `width:${n ? (100 * d) / n : 0}%;${st === "done" ? "background:#30d158" : ""}` })),
    ]);
    b.addEventListener("click", () => { openId = s.id; draw(); window.scrollTo(0, 0); });
    // (update 699) a finished session: Practice Again (a fresh copy, Not yet started)
    if (st !== "done" || !creator()) return withX(s, b);
    const again = el("button", { type: "button", class: "btn ghost ps-again" }, "↻ Practice Again");
    again.addEventListener("click", () => practiceAgain(s, again));
    return withX(s, el("div", { class: "ps-scard-row" }, [b, again]));
  }
  async function practiceAgain(s, btn) {
    if (btn) btn.disabled = true;
    if (s.timed) { const c = { ...s, id: newPlanId(), createdAt: new Date().toISOString(), run: null, secs: 0, times: {}, done: false, againOf: s.id, createdBy: whoMade() };
      try { await save(c); flash("A fresh copy is in Not yet started.", "ok"); await load(); openId = c.id; draw(); window.scrollTo(0, 0); } catch (err) { console.error(err); if (btn) btn.disabled = false; flash("Couldn\u2019t copy the session.", "error"); }
      return; }
    const c = { ...s, id: newPlanId(), createdAt: new Date().toISOString(), run: null, secs: 0, againOf: s.id,
      createdBy: subject.mine ? { self: true, name: "you" } : { uid: state.user?.uid || null, name: state.profile?.name || (state.isAdmin ? "Callaway" : "Coach") },
      items: s.items.map((x) => ({ ...x, target: itemTarget(x, drills) || undefined, setsDone: 0, secs: 0, done: false })) };
    if (!c.items.some((x) => x.target)) c.items.forEach((x) => delete x.target);
    try { await save(c); flash("A fresh copy is in Not yet started.", "ok"); await load(); openId = c.id; draw(); window.scrollTo(0, 0); }
    catch (err) { console.error(err); if (btn) btn.disabled = false; flash("Couldn’t copy the session.", "error"); }
  }
  function modal(title, kids) {
    const back = el("div", { class: "ps-modal-back" }), box = el("section", { class: "ps-modal", role: "dialog", "aria-modal": "true", "aria-label": title }, [el("h2", {}, title), ...kids.filter(Boolean)]);
    const w = el("div", { class: "ps-modal-wrap" }, [back, box]);
    const close = () => w.remove();
    back.addEventListener("click", close);
    document.body.appendChild(w);
    return { close };
  }
  async function open(sub) { subject = sub; openId = null; bagP = null; mount(wrap, el("p", { class: "muted" }, "Loading practice…")); await load(); draw(); window.scrollTo(0, 0); }
  let coachEl = null;
  function draw() {
    const s0 = openId && sessions.find((s) => s.id === openId);
    if (s0 && tab === "sessions") { mount(wrap, s0.timed ? timedView(s0) : sessionView(s0)); return; }
    clearInterval(tick);
    // (update 700) two tabs: the practice sessions, and Launch Monitor (TrackMan / GCQuad). (update 1646) and Drills (putting
    // drills for the practice green), as one toggle like From the data / Make your own / Goals
    const TABS = [["drills", "Drills"], ["sessions", "Timed Sessions"], ["lm", "Launch Monitor Uploads"]]; /* (update 1656) Drills first; renamed */
    const tabs = el("div", { class: "pp-tabs ps-tabs2", role: "tablist", style: `--n:${TABS.length}` }, TABS.map(([k, l]) => { const b = el("button", { type: "button", role: "tab", "aria-selected": String(tab === k), class: `pp-tab${tab === k ? " on" : ""}` }, l); b.addEventListener("click", () => { if (tab === k) return; tab = k; draw(); }); return b; }));
    if (tab === "drills") {
      const back = !pillsOn && !subject.mine && (coachPlayers?.length || coachPlayers === null) ? (() => { const b = el("button", { type: "button", class: "link" }, "\u2039 My practice"); b.addEventListener("click", () => open(self)); return b; })() : null;
      const dBox = el("div", {});
      mount(wrap, [pillsOn ? whosePills() : subject.mine ? coachEl : null, back, pillsOn || noPills ? null : el("header", { class: "ps-head" }, el("h1", {}, subject.mine ? "My Practice" : `${subject.label}\u2019s Practice`)), tabs, dBox]);
      import("./practiceDrills.js").then((m) => m.renderDrills(dBox, { owner: subject.owner, canWrite: creator(), flash, who: subject.mine ? "" : subject.label, bag: subject.mine ? { uid: state.user?.uid || null } : { key: subject.key } })).catch((err) => { console.error(err); mount(dBox, el("p", { class: "muted" }, "Couldn\u2019t open Drills.")); });
      return;
    }
    if (tab === "lm") {
      const back = !pillsOn && !subject.mine && (coachPlayers?.length || coachPlayers === null) ? (() => { const b = el("button", { type: "button", class: "link" }, "‹ My practice"); b.addEventListener("click", () => open(self)); return b; })() : null;
      const lmBox = el("div", { class: "lm" });
      mount(wrap, [pillsOn ? whosePills() : subject.mine ? coachEl : null, back, el("header", { class: "ps-head" }, [pillsOn || noPills ? null : el("h1", {}, subject.mine ? "My Practice" : `${subject.label}’s Practice`), el("p", { class: "muted" }, "Launch monitor sessions: TrackMan and GCQuad.")]), tabs, lmBox]);
      import("./practiceLM.js").then((m) => m.renderLM(lmBox, { owner: subject.owner, canWrite: creator(), flash, who: subject.mine ? "" : subject.label })).catch((err) => { console.error(err); mount(lmBox, el("p", { class: "muted" }, "Couldn’t open Launch Monitor.")); });
      return;
    }
    const wk = summary(log, sessions);
    // (update 692) each area, and in it each distance: sets done and time (a stretch's time shared across what was worked on)
    const byArea = new Map();
    for (const e of log.filter((x) => Date.parse(x.at) >= since(30))) { const its = e.items || [], m = Number(e.minutes) || 0; if (!its.length) continue;
      for (const x of its) { const a = AREA[x.cat] || "Other", A = byArea.get(a) || byArea.set(a, { m: 0, items: new Map() }).get(a), nm = x.byClub ? x.club : `${String(x.title || "").split(" \u00b7 ").pop() || "Practice"}${x.club ? ` (${x.club})` : ""}`; // (update 693: club practice by its club)
        const I = A.items.get(nm) || A.items.set(nm, { m: 0, sets: 0 }).get(nm), mm = x.m != null ? Number(x.m) || 0 : m / its.length; /* (update 1656) a timed session's own time on each */ A.m += mm; I.m += mm; I.sets += Number(x.sets) || 0; } }
    const maxA = Math.max(1, ...[...byArea.values()].map((v) => v.m)), order = [...byArea].sort((a, b) => b[1].m - a[1].m);
    const group = (st) => sessions.filter((s) => stateOf(s) === st).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const sec = (title, list, empty) => [el("p", { class: "ps-t" }, `${title} · ${list.length}`), ...(list.length ? list.map(card) : [el("p", { class: "muted small" }, empty)])];
    const back = !pillsOn && !subject.mine && (coachPlayers?.length || coachPlayers === null) ? (() => { const b = el("button", { type: "button", class: "link" }, "‹ My practice"); b.addEventListener("click", () => open(self)); return b; })() : null;
    const create = creator() ? (() => { const b = el("button", { type: "button", class: "btn ps-big" }, subject.mine ? "＋ Create Timed Session" : `＋ Create a timed session for ${subject.label}`); b.addEventListener("click", () => createTimed(b)); return b; })() : null;
    mount(wrap, [
      pillsOn ? whosePills() : subject.mine ? coachEl : null, back,
      el("header", { class: "ps-head" }, [pillsOn || noPills ? null : el("h1", {}, subject.mine ? "My Practice" : `${subject.label}’s Practice`), el("p", { class: "muted" }, [el("a", { class: "ps-week-link", href: `#/practice-week${subject.key ? `?player=${encodeURIComponent(subject.key)}` : ""}` }, "Plan the week from the data →")])]), // (update 815)
      tabs,
      el("div", { class: "ps-tiles" }, [
        el("div", { class: "ps-tile" }, [el("b", {}, String(wk.days)), el("span", {}, `day${wk.days === 1 ? "" : "s"} practiced this week`)]),
        el("div", { class: "ps-tile" }, [el("b", {}, fmtMin(wk.minutes)), el("span", {}, "practiced this week")]),
        el("div", { class: "ps-tile" }, [el("b", {}, `${wk.done} of ${wk.total}`), el("span", {}, "sessions completed")]),
      ]),
      create,
      ...sec("IN PROGRESS", group("prog"), "Nothing on the go."),
      ...sec("NOT YET STARTED", group("todo"), "Nothing waiting."),
      ...sec("COMPLETED", group("done"), "None finished yet."),
      order.length ? el("p", { class: "ps-t" }, "WHERE THE TIME WENT · LAST 30 DAYS") : null,
      ...order.map(([a, v]) => el("details", { class: "ps-hd" }, [el("summary", { class: "ps-hb" }, [el("span", {}, [el("span", { class: "ps-caret", "aria-hidden": "true" }, "\u25B8 "), a]), el("i", { style: `width:${Math.max(4, (v.m / maxA) * 100)}%` }), el("em", {}, fmtMin(v.m))]),
        el("table", { class: "ps-hd-t" }, el("tbody", {}, [...v.items].sort((p, q) => q[1].m - p[1].m || q[1].sets - p[1].sets).map(([nm, I]) => el("tr", {}, [el("td", {}, nm), el("td", { class: "n" }, I.sets ? `${I.sets} set${I.sets === 1 ? "" : "s"}` : ""), el("td", { class: "n" }, fmtMin(I.m))]))))])),
    ]);
  }
  await load();
  coachEl = pillsOn || noPills ? null : await coachBox().catch((err) => { console.error(err); return null; });
  draw();
}
