import { getPreviewTeam, setPreviewTeam, effectiveTeam } from "./preview.js";
import { isTeamKey, rosterByEmail } from "./data.js";
import { teamLabels } from "./names.js";
import { getUserProfile, getTeamRoster, fetchInvite } from "./store.js";
import { whenReady, getState, subscribe } from "./auth.js";
import { renderShell, sectionNav, flash, placeSubhead } from "./ui.js";
import { toInternal, showPretty, setBases, bases } from "./pageUrls.js"; // (update 1004)

// [pattern, guard, loader, routeId] — routeId drives which nav item is "current".
const ROUTES = [
  ["/login", "public", () => import("./views/login.js"), "login"],
  ["/signup", "public", () => import("./views/signup.js"), "signup"],
  ["/dashboard", "client", () => import("./views/dashboard.js"), "dashboard"],
  ["/home", "signed-in", () => import("./views/home.js"), "home"],
  ["/bulk-reports", "signed-in", () => import("./views/bulkReports.js"), "bulk-reports"], // (update 668: the admin and analysts)
  ["/year-end-recap", "admin", () => import("./views/yearRecap.js"), "year-end-recap"], // (update 1387: the admin only)
  // (update 645) a link straight to Cal (for an iPhone shortcut): Home, with Cal's chat open
  ["/cal", "signed-in", () => import("./views/home.js").then((m) => ({ render: async (main, ctx) => { const c = await m.render(main, ctx);
    try { history.replaceState(null, "", "#/home"); } catch { /* */ } import("./callie.js").then((x) => x.openCallie()).catch(() => {}); return c; } })), "home"], // (update 609: everyone's first page)
  ["/watchlist", "signed-in", () => import("./views/watchlist.js"), "watchlist"], // (update 609: off the menu for now; still opens by its link)
  // Analyze → Leaderboards and Player Stats (update 158; My Stats for a player is /dashboard)
  ["/leaderboards", "client", () => import("./views/leaderboards.js"), "leaderboards"],
  ["/player-stats", "client", () => import("./views/playerStats.js"), "player-stats"],
  ["/data/:id", "client", () => import("./views/dataset.js"), "dataset"],
  ["/goals", "client", () => import("./views/goals.js"), "goals"],
  ["/course-prep", "signed-in", () => import("./views/practice.js").then((m) => ({ render: (main, ctx) => m.render(main, { ...ctx, coursePrep: true }) })), "course-prep"],
  ["/live", "signed-in", () => import("./views/live.js"), "live"], // (update 259: the latest tournaments, round by round)
  ["/comparisons", "signed-in", () => import("./views/comparisons.js"), "comparisons"], // (update 188)
  ["/dossier", "signed-in", () => import("./views/dossier.js"), "dossier"], // (update 815: one page per player)
  ["/course-fit", "signed-in", () => import("./views/courseFit.js"), "course-fit"], // (update 815: who suits a course)
  ["/course-edge", "signed-in", () => import("./views/courseFit.js"), "course-fit"], // (update 958: Course Edge, the new name; the old address still works)
  ["/practice-week", "signed-in", () => import("./current.js").then((m) => ({ render: () => { const k = /[?&]player=([^&]+)/.exec(location.hash); if (k) m.setCurrent({ key: decodeURIComponent(k[1]) }); m.openStatsTab("practice", "week"); } })), "practice-week"], // (update 817: a tab on Stats) // (update 815: a week of practice from the data)
  ["/practice", "signed-in", () => import("./views/practiceSimple.js"), "practice"], // (update 690: the simple practice tracker in place of the shot-by-shot one)
  // Chat (Questions before update 101: its old links open Chat)
  ["/questions", "client", () => import("./views/chat.js"), "questions"],
  ["/questions/new", "client", () => import("./views/chat.js"), "question-new"],
  ["/questions/:id", "client", () => import("./views/chat.js"), "thread"],
  ["/account", "signed-in", () => import("./views/account.js"), "account"],
  ["/witb-page", "signed-in", () => import("./views/witb.js"), "witb"],
  ["/witb", "signed-in", () => import("./current.js").then((m) => ({ render: () => { const k = /[?&]player=([^&]+)/.exec(location.hash); if (k) m.setCurrent({ key: decodeURIComponent(k[1]) }); m.openStatsTab("bag"); } })), "witb"], // (update 829: a tab on Stats)
  ["/entry", "signed-in", () => import("./views/dataEntry.js"), "entry"],
  ["/entry/new", "signed-in", () => import("./views/dataEntry.js"), "entry-new"],
  ["/entry/:player/:round", "signed-in", () => import("./views/dataEntry.js"), "entry-round"],
  ["/team", "team", () => import("./views/teamHome.js"), "team"],
  ["/admin", "admin", () => import("./views/adminClients.js"), "admin-clients"], // Player Access is the admin's home
  ["/admin/datasets", "admin", () => import("./views/adminDatasets.js"), "admin-datasets"],
  ["/admin/analyze", "admin", () => import("./views/adminAnalyze.js"), "admin-analyze"], // Leaderboards
  ["/admin/player-stats", "admin", () => import("./views/adminAnalyze.js"), "admin-player-stats"],
  ["/admin/goals", "admin", () => import("./views/adminGoals.js"), "admin-goals"],
  ["/admin/clients", "admin", () => import("./views/adminClients.js"), "admin-clients"],
  ["/admin/documents", "admin", () => import("./views/adminDocuments.js"), "admin-documents"],
  ["/admin/reports/view", "admin", () => import("./views/adminReportsView.js"), "admin-reports-view"],
  ["/admin/questions", "admin", () => import("./views/chat.js"), "admin-questions"],
  ["/admin/questions/:id", "admin", () => import("./views/chat.js"), "admin-thread"],
];

let currentCleanup = null;
// The player being looked at by someone else: the admin previewing, or a team member viewing one
// of their players. { key, label, role? }. Set by #/view-as/:key, cleared by #/exit-preview.
// This only decides what the screen shows; the Firestore rules decide what can actually be read.
let previewClient = null;
let lastTeamPlayer = null; // the player a team member last looked at
// Pages that show one player's data and need to know which player.
const PLAYER_PAGES = ["dashboard", "dataset", "documents", "course-reports"];
// (update 164) everyone's home: the Watchlist (Home for a player)
const homeFor = (state) => (!state.user ? "/login" : "/home"); // (update 609: Home, not the Watchlist)

function match(path) {
  for (const [pattern, guard, loader, routeId] of ROUTES) {
    const parts = pattern.split("/").filter(Boolean);
    const given = path.split("/").filter(Boolean);
    if (parts.length !== given.length) continue;
    const params = {};
    let ok = true;
    parts.forEach((p, i) => {
      if (p.startsWith(":")) params[p.slice(1)] = decodeURIComponent(given[i]);
      else if (p !== given[i]) ok = false;
    });
    if (ok) return { guard, loader, routeId, params };
  }
  return null;
}

export function navigate(hash) { location.hash = hash; }
/* (update 1496) the admin's own player (the header's), put aside while they look at someone's portal (that person's pages
   open on that person's players, not on the admin's) and back when they leave it */
const AWAY = "ta.adminCur";
async function previewIn(pick = null) {
  const C = await import("./current.js");
  try { if (sessionStorage.getItem(AWAY) == null) sessionStorage.setItem(AWAY, JSON.stringify(C.currentPlayer() || null)); } catch { /* */ }
  C.setCurrent(pick);
}
async function previewOut() {
  let was; try { was = sessionStorage.getItem(AWAY); sessionStorage.removeItem(AWAY); } catch { was = null; }
  if (was == null) return;
  const C = await import("./current.js"); try { C.setCurrent(JSON.parse(was)); } catch { C.setCurrent(null); }
}

/* (update 1581) the top bar's player on a team member's stats pages (and the admin in their portal): picked there, the page
   opens on them; cleared, back to Player Stats (pick a player) */
let teamChipOn = false;
function hookTeamChip() { if (teamChipOn) return; teamChipOn = true;
  import("./current.js").then((C) => C.onCurrent((c) => { const st = getState(), team = effectiveTeam(st);
    if (!team.isTeam) return;
    /* (update 1582) any other page (Home …): the page's player becomes the one picked (it kept the last one's name) */
    if (!["dashboard", "player-stats", "documents"].includes(window.__routeId)) { const pc = window.__previewClient;
      if ((c?.key || null) === (pc?.key || null)) return;
      if (c && c.key !== team.selfKey && !team.teamAccess?.[c.key]) return;
      previewClient = !c ? null : c.key === team.selfKey ? (team.preview ? { key: c.key, label: team.name || "Them", teamSelf: true } : { key: c.key, label: st.profile?.name || "Me", self: true }) : { key: c.key, label: teamLabels(team.teamAccess).get(c.key) || c.label || c.key, role: team.teamAccess[c.key].role };
      window.__previewClient = previewClient; window.dispatchEvent(new HashChangeEvent("hashchange")); return; }
    if (!c) { if (window.__routeId !== "player-stats") { previewClient = null; navigate("/player-stats"); } return; }
    if (c.key === window.__previewClient?.key) return;
    if (c.key !== team.selfKey && !team.teamAccess?.[c.key]) return;
    navigate(`/view-as/${encodeURIComponent(c.key)}?label=${encodeURIComponent(c.label || c.key)}&to=${window.__routeId === "documents" ? "/documents" : "/dashboard"}`); })).catch(() => {}); }

// Each render gets a number; a render that's been overtaken by a newer one (e.g. signing in while
// the log-in page is still loading) stops instead of drawing the wrong page over the right one.
let renderGen = 0;

let renderedFor; // (update 291)
let bootDark = false; /* (update 1104) the loading screen shown dark in the light theme */
let warmFor = null, warmP = null; // (update 312)
/* (update 1143) The Loading Data screen stays up (as a cover over the page) until the first page has fully drawn: Home
 * until its stories are in (no half-built page), any other page once it has drawn. At most 25 s, so it can't stick. */
let bootMsg = null, bootCover = null, coverTimer = 0;
/* (update 1146) one loading screen: the full-screen cover is up from the start of Loading Data (timed: the 25 s limit
 * starts once the data is in) */
function coverOn(timed = true) {
  if (bootCover) { if (timed && !coverTimer) coverTimer = setTimeout(coverOff, 25000); return; }
  if (!bootMsg) return;
  const c = document.createElement("div"); c.className = "boot-cover"; c.setAttribute("aria-busy", "true");
  const bg = document.createElement("div"); bg.className = "boot-cover-bg";
  c.append(bg, bootMsg); document.body.append(c); bootCover = c; bootMsg = null;
  if (timed) coverTimer = setTimeout(coverOff, 25000);
}
function coverOff() {
  if (!bootCover) return;
  const c = bootCover; bootCover = null; clearTimeout(coverTimer); coverTimer = 0;
  requestAnimationFrame(() => requestAnimationFrame(() => { c.classList.add("out"); setTimeout(() => c.remove(), 300); }));
}
/* after a page has drawn: Home's stories still being put together (its "Putting today's edition together" line) keep
 * the cover up until that line is replaced */
function coverAfter(main) {
  if (!bootCover) return;
  const wait = main.querySelector(".td-feed > .td-wait, .boot-wait"); /* (update 1412) and the Stats page on a phone, until its detail is in */
  if (!wait) { coverOff(); return; }
  const mo = new MutationObserver(() => { if (!wait.isConnected || !wait.matches(".td-wait, .boot-wait")) { mo.disconnect(); coverOff(); } });
  mo.observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  setTimeout(() => mo.disconnect(), 25000);
}
/* (update 1228) Loading Data can't stick on weak signal: each try has 20 s. Still not in: one more try (the screen says
 * so). Still not in: a lighter version (the summary only, no lie / distance detail; pages work as on a phone), and a
 * note at the top says so. Data Entry, and no signal at all, skip the loading entirely: rounds are entered on this
 * phone and sent once the signal is back. */
const within = (p, ms, fb) => Promise.race([Promise.resolve(p).catch(() => fb), new Promise((r) => setTimeout(() => r(fb), ms))]);
async function bootLoad(state, raw, step, sub) {
  const log = (t) => import("./perf.js").then((p) => p.bootLog(t)).catch(() => {});
  if (/^\/entry(\/|$|\?)/.test(raw) || navigator.onLine === false) { log("loading skipped (Data Entry or no signal)"); return; }
  let m; try { m = await within(import("./preload.js"), 20000, null); } catch { m = null; }
  if (!m) { liteOn("The app couldn\u2019t finish loading on this signal."); return; }
  const full = (lite) => m.warmUp(state, step, { lite }).then(() => true);
  if (await within(full(false), 20000, false)) return;
  log("loading: 20 s, trying again");
  step("Still loading\u2026 trying again"); sub.textContent = "The signal looks weak";
  if (await within(full(false), 20000, false)) return;
  log("loading: 40 s, the lighter version");
  step("Loading a lighter version\u2026"); sub.textContent = "Weak signal: loading less data so the app opens";
  liteOn("Weak signal: you\u2019re on a lighter version of the app (less detail on the stats pages).");
  await within(full(true), 20000, false);
}
/** the lighter version: pages load as on a phone (fieldCache.isLiteDevice), for this visit, with a note at the top */
function liteOn(why) {
  try { sessionStorage.setItem("ta.lite", "1"); } catch { /* */ }
  if (document.querySelector(".lite-note")) return;
  const n = document.createElement("div"); n.className = "lite-note"; n.setAttribute("role", "status");
  const t = document.createElement("span"); t.textContent = why;
  const b = document.createElement("button"); b.type = "button"; b.textContent = "Load the full version";
  b.addEventListener("click", () => { try { sessionStorage.removeItem("ta.lite"); } catch { /* */ } location.reload(); });
  const x = document.createElement("button"); x.type = "button"; x.className = "lite-x"; x.setAttribute("aria-label", "Hide"); x.textContent = "\u00d7";
  x.addEventListener("click", () => n.remove());
  n.append(t, b, x); document.body.append(n);
}
let lastRaw = null;
// (update 816) Back (or Forward) returns to where you were on that page: each history entry gets an id the first time
// it's drawn and its scroll is kept against it; arriving at an entry that already has one is a Back/Forward
const scrollMem = (() => { try { return JSON.parse(sessionStorage.getItem("ta.scroll") || "{}"); } catch { return {}; } })();
let scrollId = null, scrollT = 0;
addEventListener("scroll", () => { if (!scrollId) return; clearTimeout(scrollT); scrollT = setTimeout(() => { scrollMem[scrollId] = Math.round(scrollY); const ks = Object.keys(scrollMem); if (ks.length > 60) delete scrollMem[ks[0]]; try { sessionStorage.setItem("ta.scroll", JSON.stringify(scrollMem)); } catch { /* */ } }, 120); }, { passive: true });
function backTo() {
  clearTimeout(scrollT); if (scrollId) scrollMem[scrollId] = Math.round(scrollY); // (the page being left, as it stands)
  const st = history.state, seen = st && st.taId;
  scrollId = seen ? st.taId : `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  if (!seen) { try { history.replaceState({ ...(st || {}), taId: scrollId }, ""); } catch { /* */ } return null; }
  return scrollMem[scrollId] || null;
}
function restoreScroll(y) { if (!y) return; const t0 = Date.now(); const tryIt = () => { if (document.documentElement.scrollHeight - innerHeight >= y - 4) { scrollTo(0, y); return; } if (Date.now() - t0 < 4000) setTimeout(tryIt, 120); else scrollTo(0, y); }; requestAnimationFrame(tryIt); }
async function render() {
  const gen = ++renderGen;
  const t0 = performance.now(); // (update 325: how long the page took, for the Performance readout)
  const raw = location.hash.slice(1) || "/login";
  // (update 476) a new page starts at the top (the same page drawn again keeps its place)
  let backY = null;
  if (raw !== lastRaw) { try { if (lastRaw && !/^\/(questions|admin\/questions)/.test(lastRaw)) sessionStorage.setItem("ta.prevPage", `#${lastRaw}`.slice(0, 120)); } catch { /* */ } lastRaw = raw; try { history.scrollRestoration = "manual"; } catch { /* */ } const sid = scrollId; backY = backTo(); if (sid !== scrollId) window.scrollTo(0, 0); }

  const state = await whenReady();
  if (gen !== renderGen) return;
  renderedFor = state.user?.uid ?? null; // (update 291: the sign-in this page was drawn for)
  // (update 312) the first page after signing in (or opening the app): load the data every page uses first, on the
  // loading screen, so the pages afterwards open without waiting
  if (state.user && (state.isAdmin || state.profile) && !raw.startsWith("/login")) {
    if (warmFor !== state.user.uid) {
      warmFor = state.user.uid;
      const root = document.getElementById("app");
      const sub = document.createElement("span"); sub.className = "boot-sub"; sub.textContent = "This may take a few seconds";
      const line = document.createElement("span"); line.className = "boot-line"; line.textContent = "Loading Data\u2026";
      const msg = document.createElement("p"); msg.className = "boot-msg ta-loading boot-data"; msg.append(line, sub);
      /* (update 1104) the Loading Data screen looks the same in both themes: the dark one, while it shows */
      /* (update 1147) no longer switched to dark while loading: the light theme has its own Loading Data screen (daily.css) */
      root.replaceChildren(); bootMsg = msg; coverOn(false); /* (update 1146: the full-screen cover from the start) */
      const step = (t) => { if (t) line.textContent = t; };
      const tb = performance.now();
      warmP = bootLoad(state, raw, step, sub)
        .then(() => import("./perf.js").then((p) => p.markBoot(performance.now() - tb)).catch(() => {}));
    }
    await warmP;
    if (bootDark) { bootDark = false; document.documentElement.setAttribute("data-theme", window.taTheme?.get?.() || "light"); } /* (update 1104) back to the theme picked */
    coverOn(); /* (update 1143) */
    document.documentElement.classList.add("ta-booted"); // (update 318: after this, pages change without any loading signs)
    if (gen !== renderGen) return;
  }
  const team = effectiveTeam(state); // a real team member, or the admin previewing one

  // Admin: preview any account's portal. Players go to their own view; team members and
  // Callaway analysts go to their My players page.
  if (raw.startsWith("/view-as-member/")) {
    if (!state.isAdmin) { navigate(homeFor(state)); return; }
    const u = await getUserProfile(decodeURIComponent(raw.slice("/view-as-member/".length).split("?")[0])).catch(() => null);
    if (!u) { navigate(homeFor(state)); return; }
    if (isTeamKey(u.clientKey)) {
      setPreviewTeam({ uid: u.uid, name: u.name, email: u.email, kind: u.kind || null, access: u.access || {}, clientKey: u.clientKey, allPlayers: !!u.allPlayers /* (update 1552) */ }); // (update 307: clientKey, their own rounds)
      previewClient = null; lastTeamPlayer = null;
      await previewIn(null);
      navigate("/team");
    } else {
      setPreviewTeam(null);
      previewClient = { key: u.clientKey, label: u.clientLabel };
      await previewIn({ key: u.clientKey, label: u.clientLabel });
      navigate("/dashboard");
    }
    return;
  }
  // Admin: preview a roster team member or a Callaway Access code before (or without) them signing up,
  // using the players the roster / code gives them.
  if (raw.startsWith("/view-as-roster/") || raw.startsWith("/view-as-code/")) {
    if (!state.isAdmin) { navigate(homeFor(state)); return; }
    const id = decodeURIComponent(raw.split("/")[2].split("?")[0]);
    let t = null;
    if (raw.startsWith("/view-as-roster/")) {
      const { entries = [] } = await getTeamRoster().catch(() => ({}));
      const person = rosterByEmail(entries).get(id);
      if (person) t = { uid: null, name: person.name, email: id, kind: null, access: person.access };
    } else {
      const inv = await fetchInvite(id).catch(() => null);
      if (inv) t = { uid: null, name: inv.clientLabel || "this person", email: inv.email || null, kind: inv.kind || null, access: inv.access || {}, clientKey: inv.clientKey || null, allPlayers: !!inv.allPlayers /* (update 1552) */ };
    }
    if (!t) { navigate(homeFor(state)); return; }
    setPreviewTeam(t);
    previewClient = null; lastTeamPlayer = null;
    await previewIn(null);
    navigate("/team");
    return;
  }
  if (raw === "/back-to-players") { previewClient = null; navigate(team.isTeam ? "/team" : homeFor(state)); return; }

  if (raw.startsWith("/view-as/")) {
    const [keyPart, queryPart] = raw.slice("/view-as/".length).split("?");
    const key = decodeURIComponent(keyPart);
    const qs = new URLSearchParams(queryPart || "");
    const label = qs.get("label") || key;
    // Optional page to land on (the player dropdown keeps you on Data or Reports).
    const to = ["/dashboard", "/documents", "/course-reports"].includes(qs.get("to")) ? qs.get("to") : "/dashboard";
    if (!team.preview && state.isTeam && key === state.profile?.clientKey) {
      previewClient = { key, label: state.profile?.name || "Me", self: true }; // a team member's own entered rounds
    } else if (team.preview && team.selfKey && key === team.selfKey) {
      previewClient = { key, label: team.name || label, teamSelf: true }; // (update 307) the admin, in their portal: their own rounds
    } else if (team.isTeam && team.teamAccess[key]) {
      previewClient = { key, label: teamLabels(team.teamAccess).get(key) || label, role: team.teamAccess[key].role };
    } else if (state.isAdmin) {
      setPreviewTeam(null); // "See their portal" on a player: a plain player preview
      previewClient = { key, label };
      await previewIn({ key, label });
    } else {
      previewClient = null;
      navigate(homeFor(state));
      return;
    }
    navigate(to);
    return;
  }
  if (raw === "/exit-preview") {
    previewClient = null;
    lastTeamPlayer = null;
    setPreviewTeam(null);
    await previewOut();
    navigate(homeFor(state));
    return;
  }
  // A team member whose access to this player was just removed goes back to their list.
  if (previewClient && !previewClient.self && !previewClient.teamSelf && team.isTeam && !team.teamAccess[previewClient.key]) previewClient = null;
  /* (update 1499) What's in the Bag and Practice & Goals never need a player picked: a team member with none picked gets
     their own (for those two pages only; Player Stats still starts with the player search) */
  { const [p0, q0] = [raw.split("?")[0].replace(/\/+$/, ""), new URLSearchParams(raw.split("?")[1] || "")];
    const own = /^\/(whats-in-the-bag|practice-goals|witb|practice-week)$/.test(p0) || (/^\/(player-stats|dashboard)$/.test(p0) && /^(bag|practice)$/.test(q0.get("view") || ""));
    if (own && team.isTeam && team.selfKey && !previewClient) previewClient = { ...(team.preview ? { key: team.selfKey, label: team.name || "Them", teamSelf: true } : { key: team.selfKey, label: state.profile?.name || "Me", self: true }), auto: true };
    else if (!own && previewClient?.auto && !/^\/(view-as|exit-preview|back-to-players)/.test(p0)) previewClient = null; }
  // (update 1004) the label addresses (#/rankings, #/course-edge, …): routed on the old route this person uses, and every
  // old route shown as its label address (old links and bookmarks still work)
  { const adminFam = !!(state.isAdmin && !previewClient && !getPreviewTeam());
    /* (update 1494) the admin in a team member's portal too (See their portal): their Player Stats, as theirs. It was the
       player's /dashboard, which sends a team member with no player picked back to /team, and /team on to Player Stats:
       round and round (the page froze on #/team) */
    setBases({ stats: adminFam ? "/admin/player-stats" : (team.isTeam && !previewClient) ? "/player-stats" : "/dashboard", rank: adminFam ? "/admin/analyze" : "/leaderboards" }); }
  const innerRaw = toInternal(raw);
  const path = innerRaw.split("?")[0];
  const found = match(path);

  if (!found) { navigate(homeFor(state)); return; }
  const { guard, loader, routeId, params } = found;

  if (guard !== "public" && !state.user) { navigate(`/login?next=${encodeURIComponent(raw)}`); return; }
  if (guard === "public" && state.user) { navigate(homeFor(state)); return; }
  if (guard === "team" && !team.isTeam) { navigate(homeFor(state)); return; }
  // Team members (and the admin previewing one) skip the players list. One player: open their stats straight
  // away. More than one (update 158): Player Stats, which starts with just the player search. Only someone
  // with no players yet sees the /team page, which explains that.
  const teamKeys = () => Object.keys(team.teamAccess).sort((a, b) =>
    (team.teamAccess[a].label || a).localeCompare(team.teamAccess[b].label || b));
  const teamPick = (keys) => {
    const key = lastTeamPlayer && team.teamAccess[lastTeamPlayer] ? lastTeamPlayer : keys[0];
    previewClient = { key, label: teamLabels(team.teamAccess).get(key) || key.replace(/^c_/, ""), role: team.teamAccess[key].role };
  };
  // (update 297) Course Prep and Practice are the admin's only, for now
  // (update 298) and not in someone's portal you're looking at as the admin (it shows what they'd see)
  // (update 342) whether Practice is open to whoever's looking (Stats offers "Add to practice plan" only then)
  window.__taCanPractice = !!(state.isAdmin && !previewClient && !getPreviewTeam());
  // (update 371) who may send practice plans from Stats: the admin to anyone; a team member with Allow coaching, to the
  // players they work with; your own stats go to your own plan
  window.__taSelfKey = !previewClient && !getPreviewTeam() ? state.profile?.clientKey || null : null;
  window.__taTeamKeys = !getPreviewTeam() && state.isTeam ? Object.keys(state.teamAccess || {}) : [];
  if (state.isTeam && !getPreviewTeam() && state.profile?.inviteCode && window.__taCoachFor !== state.user?.uid) {
    window.__taCoachFor = state.user?.uid; window.__taCoach = false;
    import("./store.js").then((m) => m.myCoachAccess(state.profile.inviteCode)).then((on) => { window.__taCoach = !!on; }).catch(() => {});
  }
  // (update 895) an analyst: an Employee with Analyst ticked on User Access (or the old Analyst type); checked once per sign-in
  if (window.__taStaffFor !== state.user?.uid) { window.__taStaffFor = state.user?.uid;
    window.__taStaff = state.profile?.kind === "analyst" || ((state.profile?.kind === "employee" && state.profile?.inviteCode) ? await within(import("./store.js").then((m) => m.myStaffAccess(state.profile.inviteCode)), 5000, false) : false); }
  // (update 891) Scouting: the admin (not while looking at someone's portal: it shows what they'd see), and anyone whose
  // access code has Scouting ticked on User Access; checked once per sign-in
  { const pv = !!(previewClient || getPreviewTeam());
    if (state.isAdmin && !pv) window.__taScout = true;
    else if (pv) window.__taScout = false;
    else if (window.__taScoutFor !== state.user?.uid) { window.__taScoutFor = state.user?.uid;
      window.__taScout = state.profile?.inviteCode ? await within(import("./store.js").then((m) => m.myScoutAccess(state.profile.inviteCode)), 5000, false) : false; } }
  // (update 1049) Equipment: the same, with its own tick on User Access
  { const pv = !!(previewClient || getPreviewTeam());
    if (state.isAdmin && !pv) window.__taEquip = true;
    else if (pv) window.__taEquip = false;
    else if (window.__taEquipFor !== state.user?.uid) { window.__taEquipFor = state.user?.uid;
      window.__taEquip = state.profile?.inviteCode ? await within(import("./store.js").then((m) => m.myEquipAccess(state.profile.inviteCode)), 5000, false) : false; } }
  // (update 1418) Stat Evaluations (Rankings and Comparisons): the same, with its own tick on User Access
  { const pv = !!(previewClient || getPreviewTeam());
    if (state.isAdmin && !pv) window.__taEvals = true;
    else if (pv) window.__taEvals = false;
    else if (window.__taEvalsFor !== state.user?.uid) { window.__taEvalsFor = state.user?.uid;
      window.__taEvals = state.profile?.inviteCode ? await within(import("./store.js").then((m) => m.myEvalsAccess(state.profile.inviteCode)), 5000, false) : false; } }
  // (update 1421) Questions: may they ask Callaway's analysts a question on Chat & support (the "Questions" tick on User
  // Access, off unless turned on); everyone can report an issue or request a feature. The admin and the analysts always.
  { const pv = !!(previewClient || getPreviewTeam());
    if ((state.isAdmin && !pv) || window.__taStaff || state.profile?.kind === "analyst") window.__taQuestions = true;
    else if (pv) window.__taQuestions = false;
    else if (window.__taQuestionsFor !== state.user?.uid) { window.__taQuestionsFor = state.user?.uid;
      window.__taQuestions = state.profile?.inviteCode ? await within(import("./store.js").then((m) => m.myQuestionsAccess(state.profile.inviteCode)), 5000, false) : false; } }
  /* without it: Rankings and Comparisons (old links, bookmarks, buttons on other pages) open Player Stats instead */
  if (!window.__taEvals) {
    const q0 = new URLSearchParams(innerRaw.split("?")[1] || ""), v0 = q0.get("view");
    if ((routeId === "leaderboards" && v0 !== "results") || routeId === "comparisons" || (v0 === "compare" && ["dashboard", "dataset", "player-stats", "admin-player-stats"].includes(routeId))) { navigate(bases().stats); return; }
  }
  // (update 1423) a team member with no players sees only their own data: no tour leaderboards or Live
  if (team.isTeam && !Object.keys(team.teamAccess || {}).length && ["leaderboards", "live"].includes(routeId)) { navigate(homeFor(state)); return; }
  // (update 522) Course Prep is open to everyone too
  if (routeId === "team") {
    const keys = teamKeys();
    // (update 307) their own entered rounds count as one more to pick from; with no players, it's just theirs
    if (keys.length + (team.selfKey ? 1 : 0) > 1) { navigate("/player-stats"); return; }
    if (keys.length) { teamPick(keys); navigate("/dashboard"); return; }
    if (team.selfKey) { previewClient = team.preview ? { key: team.selfKey, label: team.name || "Them", teamSelf: true } : { key: team.selfKey, label: state.profile?.name || "Me", self: true }; navigate("/dashboard"); return; }
  }
  if (previewClient?.role) lastTeamPlayer = previewClient.key;
  /* (update 1581) a team member's player (or the admin in their portal): the top bar's chip shows them, and a pick there (or its ×)
     switches the page; the old search bar on Player Stats is gone */
  if (team.isTeam && previewClient?.key && !previewClient.auto) { window.__previewClient = previewClient; const C = await import("./current.js"); if (C.currentPlayer()?.key !== previewClient.key) C.setCurrent({ key: previewClient.key, label: previewClient.label }); }
  hookTeamChip();
  if (guard === "client" && team.isTeam && !previewClient && PLAYER_PAGES.includes(routeId)) {
    // (Performance Reports and the like before a player was picked: the last one, or the first)
    const keys = teamKeys();
    if (routeId !== "dashboard" && keys.length) teamPick(keys);
    else { navigate("/team"); return; }
  }
  if (guard === "admin" && !state.isAdmin) { navigate("/dashboard"); return; }
  // Going back to an admin page (e.g. opening a question from a preview) ends any preview.
  if (guard === "admin" && (previewClient || getPreviewTeam())) { previewClient = null; lastTeamPlayer = null; setPreviewTeam(null); }
  if (guard === "admin") await previewOut(); /* (update 1496) back on the admin's pages: their own player again (also after a reload mid-preview) */
  if (guard === "client" && state.isAdmin && !previewClient && !team.preview) { navigate("/admin/clients"); return; }
  if (guard === "client" && !state.isAdmin && !state.profile && state.status === "ready") {
    // Signed in, but no profile doc: a sign-up that stopped half way (the login made, the access code never linked), or access
    // removed by the admin. (update 1602) Not a dead end: the access code links this login now (a removed account needs a new code).
    const { el: E, mount: M } = await import("./ui.js"), S = await import("./store.js"), { normalizeCode } = await import("./data.js");
    const code = E("input", { class: "code-input", autocomplete: "off", spellcheck: false, required: true, placeholder: "ABCDE-FGHJK" });
    code.addEventListener("input", () => { code.value = code.value.toUpperCase(); });
    const nm = E("input", { autocomplete: "name", required: true, value: state.user?.displayName || "" }), err = E("div"), go = E("button", { class: "btn", type: "submit" }, "Link my account");
    const out = E("button", { type: "button", class: "btn ghost" }, "Log out"); out.addEventListener("click", () => import("./auth.js").then((A) => A.signOut()).then(() => { location.hash = "#/login"; }));
    const form = E("form", { onSubmit: async (e) => { e.preventDefault(); M(err, []); go.disabled = true; go.textContent = "Linking\u2026";
      try { await S.claimInvite({ uid: state.user.uid, code: normalizeCode(code.value), name: nm.value.trim(), email: String(state.user.email || "").toLowerCase() }); location.reload(); }
      catch (x) { console.error("claim invite", x); M(err, E("p", { class: "flash error", role: "alert" }, x instanceof S.UserError ? x.message : S.claimFailText(x))); }
      finally { go.disabled = false; go.textContent = "Link my account"; } } }, [E("label", {}, ["Access code", code]), E("label", {}, ["Your name", nm]), go]);
    M(document.getElementById("app"), E("div", { class: "auth" }, [
      E("section", { class: "auth-intro" }, [E("h1", {}, "Finish setting up your account"),
        E("p", {}, `You're logged in as ${state.user?.email || "this account"}, but it isn't linked to the portal yet. This happens when sign-up stopped part way, or if Callaway Analysts removed your access.`),
        E("p", {}, "Enter the access code you were sent to link it. If the code says it's been used or isn't valid, ask Callaway Analysts for a new one.")]),
      E("section", { class: "auth-form" }, [E("h2", {}, "Link your account"), err, form, out])]));
    return;
  }

  showPretty(innerRaw); // (update 1004: before the page draws: pages read the address through pageUrls.internalHash)
  if (currentCleanup) { try { currentCleanup(); } catch { /* noop */ } currentCleanup = null; }

  const root = document.getElementById("app");
  let main;
  if (guard === "public") {
    root.textContent = "";
    main = root;
  } else {
    main = renderShell(root, { previewClient, currentRoute: routeId });
    // (the admin in someone's portal also sees the bar on Data Entry, which shows that player's rounds)
    const adminEntry = state.isAdmin && ["entry", "entry-new", "entry-round", "witb"].includes(routeId); // (and WITB: theirs)
    if ((previewClient && !previewClient.self && (PLAYER_PAGES.includes(routeId) || adminEntry || (state.isAdmin && guard === "client"))) || (team.preview && guard !== "admin")) {
      // The bar goes INSIDE <main> (placing it beside <main> breaks the two-column layout and
      // pushes the page off-screen). Views clear their container, so give them an inner one.
      const inner = document.createElement("div");
      main.append(el_previewBar(), inner);
      main = inner;
    }
  }

  // the row of pages under the current header (Stats / Performance Reports / WITB / …)
  if (guard !== "public") {
    // (update 139: a sub-header that hangs from the top bar, under Analyze / Play, rather than pills on the page)
    const sub = sectionNav(routeId);
    const rail = document.querySelector(".rail");
    sub?.classList.add("subhead");
    if (rail) placeSubhead(rail, sub); // (update 281: kept when it's the same row)
  }

  try {
    try { (await import("./memory.js")).freeFor(routeId); } catch { /* */ } // (update 556: what the last pages kept and this one doesn't use)
    const mod = await loader();
    // (update 712) the product edits, before any page reads a player's data (at most 4 s; without them the page still opens)
    if (guard !== "public") { try { const pe = await import("./productEdits.js"); await Promise.race([pe.editsReady(), new Promise((r) => setTimeout(r, 4000))]); } catch { /* */ } }
    if (gen !== renderGen) return;
    import("./usage.js").then((u) => u.trackPage(routeId)).catch(() => {}); // (update 227: page views and time, for At a glance)
    import("./perf.js").then((p) => p.bootLog(`page ${routeId}: drawing`)).catch(() => {}); // (update 535)
    const cleanup = await mod.render(main, { params, previewClient, routeId, flash: (msg, type) => flash(main, msg, type) });
    // (update 726) a question asked on Home: how Cal answers it, once (unless "Don't show again")
    if (guard !== "public" && routeId !== "home") import("./askExplain.js").then((m) => m.showExplain()).catch(() => {});
    import("./perf.js").then((p) => p.bootLog(`page ${routeId}: drawn${performance?.memory ? ` \u00b7 ${Math.round(performance.memory.usedJSHeapSize / 1048576)} MB` : ""}`)).catch(() => {}); // (update 556: memory, where the browser says)
    if (gen !== renderGen) { if (typeof cleanup === "function") cleanup(); return; }
    currentCleanup = cleanup;
    coverAfter(main); /* (update 1143) */
    if (["admin-analyze", "leaderboards", "live"].includes(routeId)) import("./highlight.js").then((m) => m.highlightPlayer(main)).catch(() => {}); // (update 818: the header's player lit on the leaderboards)
    restoreScroll(backY); // (update 816: Back keeps your place)
    // (after the page has drawn: the next frame)
    requestAnimationFrame(() => import("./perf.js").then((p) => p.markPage(`#${raw.split("?")[0]}`, performance.now() - t0)).catch(() => {}));
  } catch (err) {
    console.error(err);
    coverOff(); /* (update 1143) */
    main.textContent = "Something went wrong loading this page. Reloading the page usually fixes it.";
    /* (update 1228) no signal (or a weak one): this page isn't saved on the phone; Data Entry is */
    if (guard !== "public" && !routeId.startsWith("entry")) {
      const p = document.createElement("p"); p.className = "offline-page";
      const a = document.createElement("a"); a.href = "#/entry/new"; a.className = "btn"; a.textContent = "Enter a new round";
      p.append("No signal? This page needs a connection, but you can still enter a round: it\u2019s saved on this phone and sent when you\u2019re back in service. ", a);
      main.append(p);
    }
  }
}

function el_previewBar() {
  const bar = document.createElement("div");
  bar.className = "preview-bar";
  bar.setAttribute("role", "status");
  const span = document.createElement("span");
  const link = document.createElement("a");
  link.href = "#/exit-preview";
  const pt = getPreviewTeam();
  if (pt) {
    // Admin previewing a coach / caddy / analyst.
    const kind = pt.kind === "analyst" ? "Callaway Access" : "team member";
    span.append("Previewing ", Object.assign(document.createElement("strong"), { textContent: pt.name }), `'s portal (${kind})`);
    if (previewClient) span.append(" \u00b7 viewing ", Object.assign(document.createElement("strong"), { textContent: previewClient.label }));
    span.append(".");
    const links = document.createElement("span");
    links.className = "thread-actions";
    link.textContent = "Exit preview";
    links.append(link);
    bar.append(span, links);
    return bar;
  }
  const who = Object.assign(document.createElement("strong"), { textContent: previewClient.label });
  if (previewClient.role) {
    span.append("Viewing ", who, previewClient.role === "analyst" ? "'s portal with Callaway Access. View only." : `'s portal as their ${previewClient.role}. View only.`);
    bar.append(span);
    return bar;
  } else {
    span.append("Previewing what ", who, " sees.");
    link.textContent = "Exit preview";
  }
  bar.append(span, link);
  return bar;
}

export function startRouter() {
  // (update 616) an app added to the home screen before Home existed opens on #/watchlist: the first page is Home
  if (/^#\/watchlist\/?$/.test(location.hash)) history.replaceState(null, "", "#/home");
  window.addEventListener("hashchange", render);
  let lastUid; // re-run the current route's guard when sign-in/out happens without a hash change
  subscribe((state) => {
    if (state.status === "loading") return;
    const uid = state.user?.uid ?? null;
    // (update 291) the first news from sign-in, for the person the page was already drawn for, isn't a reason to draw
    // it again (that second draw was the page "refreshing by itself" a moment after it opened)
    if (lastUid === undefined && uid === renderedFor) { lastUid = uid; return; }
    if (uid !== lastUid) {
      if (lastUid !== undefined && uid !== lastUid) { previewClient = null; lastTeamPlayer = null; setPreviewTeam(null); } // different person
      lastUid = uid;
      render();
    }
  });
  render();
}

export function getPreviewClient() { return previewClient; }
