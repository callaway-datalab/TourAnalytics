// (update 227) Usage: how long people use the portal and which pages they open, for the admin's At a glance.
// One document per person per day (usage/{uid}_{yyyy-mm-dd}): seconds of active use, and views and seconds by page.
// Active use = the tab is showing and they've touched, clicked, typed or scrolled in the last 2 minutes. Saved about
// once a minute (and when the tab is hidden), with increments, so it costs one small write a minute at most.
import { doc, setDoc, getDocs, collection, query, where, increment, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.12.1/firebase-firestore.js";
import { auth, db, adminUids, actingAs } from "./firebase-init.js";
/* (update 1493) the admin's own use isn't recorded: Usage is everyone else. (1495) Nor the admin's Act as (signed in as
   that account): looking at someone's portal never counts as their use. See their portal stays the admin's own sign-in. */
const off = () => !auth.currentUser || adminUids.includes(auth.currentUser.uid) || !!actingAs;

const IDLE_MS = 2 * 60 * 1000, TICK_MS = 15 * 1000, FLUSH_MS = 60 * 1000, VISIT_GAP = 30 * 60 * 1000;
let page = null, lastInput = Date.now(), lastTick = Date.now(), started = false;
/* (update 1476) more detail, in the same one document per person per day (still one small write a minute at most):
   dev   active seconds by device (phone, tablet, desktop)       hrs   active seconds by hour of their day ("h07")
   visits  visits begun (a visit: activity after 30+ quiet minutes, or a fresh load)
   ev    feature uses ("chip", "cal_ask", "rv_pdf", "filter@compare": a filter or setting changed on a page)
   sec   sections of a page that came on screen, once a page view ("home__fav"); secN their names
   picks players picked in the header chip                      q / qx  searches that found something / nothing
   fr    friction: Back within 10s, rage taps, page errors, slow loads, a form left half-filled ("back10__goals")
   j     each visit's journey: its start, device and pages in order, with the time on each and what was done there */
/* (update 1490) the last save refused by the database (its code), or null once one goes through: Admin › Usage says so,
   so a rules file that's behind the app shows at once instead of the numbers quietly stopping */
export let usageSaveError = null;
let pend = { seconds: 0, pages: {}, pageSec: {}, paths: {}, dev: {}, hrs: {}, visits: 0, ev: {}, sec: {}, secN: {}, picks: {}, q: {}, qx: {}, fr: {} };
const fresh = () => ({ seconds: 0, pages: {}, pageSec: {}, paths: {}, dev: {}, hrs: {}, visits: 0, ev: {}, sec: {}, secN: {}, picks: {}, q: {}, qx: {}, fr: {} });
// (update 816) how people move: "from__to__via" counts (via: menu, submenu, bar = the phone's bottom bar, search, chip = the
// current player's chip, link = anything on a page, back = Back/Forward or a typed address)
let via = null, viaAt = 0;
addEventListener("click", (e) => { const a = e.target?.closest?.("a, button"); if (!a) return; via = a.closest(".pal") ? "search" : a.closest(".botbar") ? "bar" : a.closest(".cur-chip") ? "chip" : a.closest(".subhead, .section-nav") ? "submenu" : a.closest(".rail") ? "menu" : "link"; viaAt = Date.now(); }, { capture: true, passive: true });
const dayOf = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const safe = (k) => String(k || "other").replace(/[^a-z0-9_-]/gi, "_").slice(0, 60);
const bump = (m, k, n = 1) => { m[k] = (m[k] || 0) + n; };
/** phone, tablet or desktop: a touch screen under 600px on its short side is a phone */
export function deviceOf() {
  const coarse = matchMedia?.("(pointer: coarse)")?.matches, short = Math.min(screen?.width || innerWidth, screen?.height || innerHeight);
  return coarse ? (short < 600 ? "phone" : "tablet") : "desktop";
}
const DEV = deviceOf();

/* ---- visits and their journeys ---- */
let visit = null, lastActive = 0, step = null, jDirty = false;
const hhmm = (d = new Date()) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
function newVisit() {
  const d = new Date();
  visit = { id: `v${hhmm(d).replace(":", "")}${Math.random().toString(36).slice(2, 5)}`, day: dayOf(d), t: hhmm(d), d: DEV, s: [] };
  pend.visits++; step = null; if (page) addStep(page, null); jDirty = true;
  /* (update 1607) saved 5 seconds in, not only at the minute, so a visit shows in Last seen at once (1608: and what it
     looked at is saved when the page is hidden or closed, however short the visit) */
  setTimeout(flush, 5000);
}
function addStep(p, how) {
  if (!visit) return;
  if (visit.s.length >= 30) { step = null; return; } // (a long visit: its first 30 pages)
  step = { p, t: 0, v: how || "", x: [] }; visit.s.push(step); jDirty = true;
}
function note(key) { if (step && !step.x.includes(key) && step.x.length < 6) { step.x.push(key); jDirty = true; } }

function tick() {
  const now = Date.now(), dt = Math.min(now - lastTick, TICK_MS * 2);
  lastTick = now;
  if (document.visibilityState !== "visible" || now - lastInput > IDLE_MS || !auth.currentUser) return;
  if (!visit || now - lastActive > VISIT_GAP || visit.day !== dayOf()) newVisit();
  lastActive = now;
  const s = dt / 1000;
  pend.seconds += s;
  if (page) pend.pageSec[page] = (pend.pageSec[page] || 0) + s;
  bump(pend.dev, DEV, s); bump(pend.hrs, `h${String(new Date().getHours()).padStart(2, "0")}`, s);
  if (step) { step.t += s; jDirty = true; }
}
const has = (m) => Object.keys(m).length > 0;
const inc = (m, round = false) => Object.fromEntries(Object.entries(m).map(([k, n]) => [k, round ? Math.round(n) : n]).filter(([, n]) => n > 0).map(([k, n]) => [k, increment(n)]));
/* (update 1608) the save as one batch: what's pending, taken out of pend. null: nothing to save */
function takeBatch() {
  tick();
  const uid = auth.currentUser?.uid;
  if (off()) { pend = fresh(); jDirty = false; return null; }
  const secs = Math.round(pend.seconds), P = pend;
  const extra = P.visits || ["pages", "paths", "ev", "sec", "picks", "q", "qx", "fr"].some((k) => has(P[k]));
  if (!uid || (!secs && !extra && !jDirty)) return null;
  pend = { ...fresh(), seconds: P.seconds - secs };
  const day = dayOf(), maps = {};
  for (const k of ["pages", "paths", "ev", "sec", "picks", "q", "qx", "fr"]) if (has(P[k])) maps[k] = P[k];
  for (const k of ["pageSec", "dev", "hrs"]) { const m = Object.fromEntries(Object.entries(P[k]).map(([x, n]) => [x, Math.round(n)]).filter(([, n]) => n > 0)); if (has(m)) maps[k] = m; }
  const j = jDirty && visit && visit.day === day ? { [visit.id]: { t: visit.t, d: visit.d, s: visit.s.map((x) => ({ p: x.p, t: Math.round(x.t), v: x.v, x: x.x })) } } : null;
  jDirty = false;
  return { uid, day, secs, maps, secN: has(P.secN) ? P.secN : null, visits: P.visits, j };
}
async function flush() {
  const b = takeBatch(); if (!b) return;
  const data = { uid: b.uid, day: b.day, at: serverTimestamp(), seconds: increment(b.secs) };
  for (const [k, m] of Object.entries(b.maps)) data[k] = inc(m);
  if (b.secN) data.secN = b.secN;
  if (b.visits) data.visits = increment(b.visits);
  if (b.j) data.j = b.j;
  try { await setDoc(doc(db, "usage", `${b.uid}_${b.day}`), data, { merge: true }); usageSaveError = null; }
  catch (err) { usageSaveError = err?.code || "error"; console.warn("Usage not saved (republish firestore.rules)", err?.code || err); }
}
/* (update 1608) the save when the page is hidden or closed: a visit of a few seconds (opened, looked at, swiped away) was
   lost, because the page was gone before the database's own save went out. This one goes through Firestore's web API as a
   keepalive request, which the browser finishes after the page has closed. The same record, the same rules, one write.
   It needs the sign-in's token ready beforehand (kept fresh below); until then, the usual save. */
let tok = null;
const freshTok = () => { auth.currentUser?.getIdToken().then((t) => { tok = t; }).catch(() => {}); };
const EMU = new URLSearchParams(location.search).get("emulators") === "1";
const enc = (v) => typeof v === "string" ? { stringValue: v } : typeof v === "number" ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : typeof v === "boolean" ? { booleanValue: v } : v == null ? { nullValue: null } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } }
  : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
const fp = (...a) => a.map((k, i) => (i ? `\`${String(k).replace(/[`\\]/g, "\\$&")}\`` : k)).join(".");
function flushOnLeave() {
  const pid = window.PORTAL_CONFIG?.firebase?.projectId;
  if (EMU || !tok || !pid || typeof fetch !== "function") { flush(); return; }
  const b = takeBatch(); if (!b) return;
  const name = `projects/${pid}/databases/(default)/documents/usage/${b.uid}_${b.day}`;
  const fields = { uid: enc(b.uid), day: enc(b.day) }, mask = ["uid", "day"];
  const incr = (path, n) => ({ fieldPath: path, increment: Number.isInteger(n) ? { integerValue: String(n) } : { doubleValue: n } });
  const tf = [{ fieldPath: "at", setToServerValue: "REQUEST_TIME" }, incr("seconds", b.secs)];
  if (b.visits) tf.push(incr("visits", b.visits));
  for (const [k, m] of Object.entries(b.maps)) for (const [x, n] of Object.entries(m)) if (n > 0) tf.push(incr(fp(k, x), n));
  const put = (k, o) => { if (!o) return; fields[k] = { mapValue: { fields: {} } }; for (const [x, v] of Object.entries(o)) { fields[k].mapValue.fields[x] = enc(v); mask.push(fp(k, x)); } };
  put("secN", b.secN); put("j", b.j);
  const body = JSON.stringify({ writes: [{ update: { name, fields }, updateMask: { fieldPaths: mask }, updateTransforms: tf }] });
  try {
    fetch(`https://firestore.googleapis.com/v1/projects/${pid}/databases/(default)/documents:commit`, { method: "POST", keepalive: true, headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" }, body })
      .then((r) => { usageSaveError = r.ok ? null : r.status === 403 ? "permission-denied" : `http-${r.status}`; if (!r.ok) console.warn("Usage not saved (republish firestore.rules)", r.status); }).catch(() => {});
  } catch { flush(); }
}

/* ---- friction: rage taps, page errors, slow loads, forms left half-filled ---- */
let taps = [], dirtyForm = null, errsHere = 0;
function frictionWatch() {
  addEventListener("click", (e) => { if (!page) return; const now = Date.now(); taps = taps.filter((t) => now - t.at < 2000); taps.push({ at: now, x: e.clientX, y: e.clientY });
    const near = taps.filter((t) => Math.hypot(t.x - e.clientX, t.y - e.clientY) < 40);
    if (near.length === 4) bump(pend.fr, `rage__${page}`); }, { capture: true, passive: true });
  const err = () => { if (page && errsHere++ < 3) bump(pend.fr, `err__${page}`); };
  addEventListener("error", err); addEventListener("unhandledrejection", err);
  addEventListener("input", (e) => { const t = e.target; if (!t?.matches?.("textarea, input:not([type=search]):not([type=checkbox]):not([type=radio]):not([type=range])") || t.closest(".pal")) return; dirtyForm = page; }, { capture: true, passive: true });
  addEventListener("submit", () => { dirtyForm = null; }, { capture: true });
  addEventListener("click", (e) => { if (e.target?.closest?.("button[type=submit], .btn.primary, .btn-primary, .pr-go")) dirtyForm = null; }, { capture: true, passive: true });
  /* a filter or setting changed: a pill menu's option, a segmented button, a select, a box ticked */
  addEventListener("click", (e) => { const o = e.target?.closest?.(".pm-opt:not(.on), .seg-btn:not(.on), .pt-lv:not(.on)"); if (o && !o.closest(".pal, .admin-usage")) trackEvent("filter", { page: true }); }, { capture: true, passive: true });
  addEventListener("change", (e) => { const t = e.target; if (t?.matches?.("select, input[type=checkbox], input[type=radio]") && !t.closest(".pal, .admin-usage, form")) trackEvent("filter", { page: true }); }, { capture: true, passive: true });
}

/* ---- the sections of a page that come on screen (Home's stories and boxes), once a page view ---- */
let secIO = null, secScan = null, seenNow = new Set();
const SEC_SEL = "[data-sec], .td-lead, .pt-card";
const secId = (e) => e.dataset.sec || (e.classList.contains("td-lead") ? "lead" : e.classList.contains("pt-card") ? "types" : null);
const secName = (e) => (e.classList.contains("td-lead") ? "Player Spotlight" : e.classList.contains("pt-card") ? "Player types" : (e.querySelector("h2, h3")?.textContent || e.dataset.sec || "").trim().slice(0, 40));
function watchSections() {
  secIO?.disconnect(); clearInterval(secScan); seenNow = new Set();
  if (typeof IntersectionObserver === "undefined") return;
  const p = page, watched = new WeakSet();
  secIO = new IntersectionObserver((es) => { for (const x of es) { if (!x.isIntersecting || page !== p) continue; const id = secId(x.target); if (!id || seenNow.has(id)) continue;
    seenNow.add(id); const k = `${p}__${safe(id)}`; bump(pend.sec, k); pend.secN[k] = secName(x.target); } }, { threshold: 0.25 });
  let n = 0; const scan = () => { if (page !== p || ++n > 60) { clearInterval(secScan); return; } document.querySelectorAll(SEC_SEL).forEach((e) => { if (!watched.has(e) && !e.parentElement?.closest(SEC_SEL)) { watched.add(e); secIO.observe(e); } }); };
  secScan = setInterval(scan, 1500); setTimeout(scan, 600); /* (not at once: the page before may still be on screen) */
}

function start() {
  if (started) return;
  started = true;
  const seen = () => { lastInput = Date.now(); };
  for (const ev of ["pointerdown", "keydown", "scroll", "wheel", "touchstart"]) window.addEventListener(ev, seen, { passive: true, capture: true });
  setInterval(tick, TICK_MS);
  setInterval(flush, FLUSH_MS);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushOnLeave(); else { lastTick = Date.now(); lastInput = Date.now(); freshTok(); } });
  window.addEventListener("pagehide", flushOnLeave);
  freshTok(); setInterval(freshTok, 10 * 60 * 1000); /* (update 1608) the token for the save on leaving (an hour long: renewed well before) */
  frictionWatch();
  newVisit(); lastActive = Date.now();
}
let pageAt = Date.now();
/** A page was opened (the router calls this on every route). */
export function trackPage(routeId) {
  if (off()) return;
  start();
  tick();
  const from = page, now = Date.now(); page = safe(routeId);
  let how = null;
  if (from && from !== page) { how = via && now - viaAt < 3000 ? via : "back"; const k = `${from}__${page}__${how}`.slice(0, 120); pend.paths[k] = (pend.paths[k] || 0) + 1;
    if (how === "back" && now - pageAt < 10000) bump(pend.fr, `back10__${from}`);
    if (dirtyForm === from) bump(pend.fr, `form__${from}`); }
  if (from !== page) { dirtyForm = null; errsHere = 0; }
  via = null; pageAt = now;
  pend.pages[page] = (pend.pages[page] || 0) + 1;
  lastInput = now;
  if (visit) addStep(page, how);
  watchSections();
  /* a slow load: the page still shows its loading message 4 seconds on */
  const p = page; setTimeout(() => { if (page !== p) return; const l = [...document.querySelectorAll(".ta-loading")].some((x) => x.getClientRects().length); if (l) bump(pend.fr, `slow__${p}__${DEV}`); }, 4000);
}
/** A feature was used: name, or name@page with { page: true }. Counted in the day's record and noted on the visit's page. */
export function trackEvent(name, { page: onPage = false } = {}) {
  if (!auth.currentUser) return;
  if (off()) return; const n = safe(name); bump(pend.ev, onPage && page ? `${n}@${page}` : n); note(n);
}
/** once per browser tab for this id (e.g. one practice round's stages) */
export function trackOnce(name, id) {
  const k = `ta-ev-${name}-${id}`; try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1"); } catch { /* */ }
  trackEvent(name);
}
/** A player was picked in the header chip (or Search). */
export function trackPick(key) { if (off() || !key) return; bump(pend.picks, safe(key)); trackEvent("chip"); }
/** What someone searched for, and whether anything matched (3+ letters; lower case, no punctuation, at most 40 characters) */
export function trackSearch(q, found) {
  if (off()) return;
  const t = String(q || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
  if (t.length < 3) return;
  bump(found ? pend.q : pend.qx, t.replace(/ /g, "_")); trackEvent("search");
}

/** The admin: every usage day since `since` (yyyy-mm-dd; null = all). */
export async function loadUsage(since = null) {
  const q = since ? query(collection(db, "usage"), where("day", ">=", since)) : collection(db, "usage");
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.data());
}
export { dayOf };
