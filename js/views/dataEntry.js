// Data Entry, for everyone (players, coaches, caddies, analysts, the admin).
//   #/entry                    your rounds + "Start a new round"
//   #/entry/new                round details, then the scorecard (typed in, or read from a photo)
//   #/entry/:player/:round     shot-by-shot entry, one hole at a time; then a summary
// Built phone-first: one column, big tap targets, chip pickers instead of dropdowns, number keypads,
// a sticky bottom bar, and every change saved automatically.
import { el, mount, formatWhen, confirmAction, calAllowed } from "../ui.js";
import { getState } from "../auth.js";
import { UserError } from "../store.js";
import { createRound, saveHole, saveQuickHole, updateRound, deleteRound, watchRound, watchPlayerRounds, watchMyRounds, soon, localRounds } from "../rounds.js";
import { roundRecap } from "../roundRecap.js";
import { LIES, END_LIES, unitFor, strokesGained, holeScore, roundHoleScore, roundToPrepared, categoryOf } from "../roundCalc.js";
import { readScorecard, readScorecardFromTaps, rotateImage, analyzeCard } from "../scorecardReader.js";
import { detectCardGrid, gridValues, splitRow } from "../cardGrid.js";
import { tesseractEngine } from "../scorecardReader.js";
import { courseCombobox, courseHistory } from "../courseSearch.js";
import { myCourseCards, saveCourseCard, deleteCourseCard } from "../courseCards.js";
import { getBag, bagOwnerOf, clubLabel, clubRank, clubMake, shaftText, isGenericClub } from "../bag.js";
import { effectiveTeam } from "../preview.js";
import { parseShots, golfFix, golfScore, suggestFromBag } from "../voiceShots.js";
import { listener, isIOS, whyNothing, canListen } from "../listen.js";
import { curHole, markHole } from "../caddie.js";
import { fmtSG, sgColor, CATEGORIES } from "../sg.js";

// Short lie names for the narrow shot bands (the full words are in the band's label).
const SHORT_LIE = { "Tee box": "Tee", Fairway: "Fwy", Rough: "Rgh", Bunker: "Bkr", Recovery: "Rec", Green: "Grn", Penalty: "Pen" };
const todayISO = () => new Date().toISOString().slice(0, 10);
const toPar = (n) => (n === 0 ? "E" : n > 0 ? `+${n}` : `\u2212${-n}`); // (update 615: a true minus)

export async function render(main, { params, routeId, flash, previewClient }) {
  // Inside someone's portal (a preview), Data Entry is theirs: their rounds, and new rounds are theirs.
  // (only the admin's portal view; a coach looking at a player keeps their own Data Entry)
  // (update 1580) a user's portal looked at by the admin (a team preview, "Previewing X's portal"): theirs too, by their own key
  const state = getState(), team = effectiveTeam(state);
  const pc = previewClient && !previewClient.self ? previewClient : state.isAdmin && team.preview ? { key: team.selfKey || null, label: team.name || "", portal: true } : null;
  const viewing = state.isAdmin && pc ? pc : null;
  if (viewing && !viewing.key) { mount(main, [el("header", { class: "page-head" }, el("h1", {}, "Enter New Round")), el("p", { class: "empty" }, `${viewing.label || "This user"} has no player key of their own, so there are no entered rounds to show here.`)]); return; }
  if (routeId === "entry-new") return renderNew(main, flash, viewing);
  if (routeId === "entry-round") return renderRound(main, params, flash, viewing || previewClient);
  return renderList(main, viewing);
}

/* ================================== whose rounds ================================== */
// Rounds are always the signed-in person's own: a player's, a coach's, an analyst's, or the admin's.
// Players and team members use their own key; the admin (who has no player key) gets "a_<uid>".
/* (update 957) Letting people find Cal the caddie where they'd use it, a little at a time:
   - the new-round form: "next time, just tell Cal" (the first 5 times)
   - a round on screen: a tip card (the first 5 rounds, or until closed), with Try it
   - entering holes by hand: after 3 holes, once ever (and never once Cal has saved anything), a nudge to just say it */
const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } };
const calUsed = () => !!lsGet("ta.calUsed", false);
const openCal = () => import("../callie.js").then((m) => m.openCallie()).catch(() => {});
function calNewHint() {
  const n = lsGet("ta.calNewHint", 0); if (n >= 5 || calUsed()) return null; lsSet("ta.calNewHint", n + 1);
  return el("p", { class: "cal-tip-line" }, [el("span", { "aria-hidden": "true" }, "\uD83C\uDF99\uFE0F "), "Next time, just tell Cal: hold the ", el("b", {}, "Cal"), " button and say \u201cstart a round at\u201d and the course."]);
}
function calTipCard(roundId) {
  const T = lsGet("ta.calTip", { off: false, seen: [] }); if (T.off) return null;
  if (!T.seen.includes(roundId)) { if (T.seen.length >= 5) return null; T.seen.push(roundId); lsSet("ta.calTip", T); }
  const x = el("button", { type: "button", class: "cal-tip-x", "aria-label": "Don\u2019t show this again" }, "\u2715");
  const tryIt = el("button", { type: "button", class: "btn small cal-tip-go" }, "Try it");
  const card = el("div", { class: "cal-tip" }, [el("div", { class: "cal-tip-txt" }, [el("b", {}, "Talk instead of tapping. "), "Hold the Cal button and say \u201cbogey\u201d, \u201c7 iron to the green, 20 feet\u201d or \u201cwhat club from 150?\u201d. Your card fills in as you go, and Cal answers out loud."]), el("div", { class: "cal-tip-act" }, [tryIt, x])]);
  x.addEventListener("click", () => { lsSet("ta.calTip", { ...lsGet("ta.calTip", { seen: [] }), off: true }); card.remove(); });
  tryIt.addEventListener("click", openCal);
  return card;
}
let handSaves = 0;
function calNudge() {
  if (++handSaves !== 3 || calUsed() || lsGet("ta.calNudged", false)) return;
  lsSet("ta.calNudged", true);
  import("../caddie.js").then((m) => m.toast("Tip: you can just say it. Hold the **Cal** button and say \u201cpar\u201d or \u201cdriver to the fairway, 150 left\u201d, and Cal fills in the hole.", 9000)).catch(() => {});
}
export function myEntryKey(state = getState()) {
  return state.isAdmin && !state.profile?.clientKey ? `a_${state.user.uid}` : state.profile?.clientKey;
}
export const myName = (state = getState()) => state.profile?.name || state.user?.displayName || state.user?.email?.split("@")[0] || "Me";

/* (update 616) swipe a card left to show what's behind it (the trash can); a tap while it's open closes it; one open at a time */
let swOpen = null;
function swipeToReveal(wrap, card, W = 92) {
  let x0 = 0, y0 = 0, base = 0, dx = 0, on = false, moved = false, axis = null;
  const set = (v, anim) => { card.style.transition = anim ? "transform 0.2s ease" : "none"; card.style.transform = v ? `translateX(${v}px)` : ""; wrap.classList.toggle("open", v < 0); };
  const close = () => { set(0, true); if (swOpen === close) swOpen = null; };
  card.setAttribute("draggable", "false"); card.addEventListener("dragstart", (e) => e.preventDefault());
  card.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse" && e.button !== 0) return; on = true; moved = false; axis = null; x0 = e.clientX; y0 = e.clientY; base = wrap.classList.contains("open") ? -W : 0; dx = 0; });
  card.addEventListener("pointermove", (e) => {
    if (!on) return;
    const mx = e.clientX - x0, my = e.clientY - y0;
    if (!axis && Math.abs(mx) + Math.abs(my) > 6) axis = Math.abs(mx) > Math.abs(my) ? "x" : "y";
    if (axis !== "x") return;
    moved = true; dx = mx; set(Math.max(-W - 24, Math.min(0, base + dx)), false);
    try { card.setPointerCapture(e.pointerId); } catch { /* */ }
  });
  const end = () => {
    if (!on) return; on = false;
    if (axis !== "x") return;
    const v = base + dx;
    if (v < -W / 2) { if (swOpen && swOpen !== close) swOpen(); set(-W, true); swOpen = close; } else close();
  };
  card.addEventListener("pointerup", end); card.addEventListener("pointercancel", end);
  card.addEventListener("click", (e) => { if (moved || wrap.classList.contains("open")) { e.preventDefault(); e.stopPropagation(); if (!moved) close(); moved = false; } }, true);
}

/* ======================================== round list ======================================== */
function renderList(main, viewing = null) {
  const state = getState();
  const myKey = viewing ? viewing.key : myEntryKey(state);
  const list = el("div", { class: "entry-list" });
  // (update 863) the admin's own rounds: 10 sample rounds at the tour's courses (to try the pages with), and a way to take them out
  const sampleBox = el("div", { class: "ent-sample", hidden: !(state.isAdmin && !viewing) }), sampleMsg = el("p", { class: "muted small", role: "status" }); let busy = false, lastRounds = []; /* (update 870: declared before it's first read) */
  const drawSample = () => { if (sampleBox.hidden) return; const nS = lastRounds.filter((r) => r.sample).length;
    const add = el("button", { type: "button", class: "btn ghost small" }, "Add 10 sample rounds"), rem = nS ? el("button", { type: "button", class: "btn ghost small" }, `Remove the ${nS} sample round${nS === 1 ? "" : "s"}`) : null;
    add.disabled = busy; if (rem) rem.disabled = busy;
    add.addEventListener("click", async () => { busy = true; add.disabled = true;
      try { const [{ listHeatCourses }, S] = await Promise.all([import("../courseHeat.js"), import("../sampleRounds.js")]);
        const n = await S.addSampleRounds({ playerKey: myKey, playerLabel: myName(state), ownerUid: state.user.uid, ownerName: state.profile?.name || state.user.email || "", metas: await listHeatCourses(true), onStatus: (t) => { sampleMsg.textContent = t; } });
        sampleMsg.textContent = `Added ${n} sample rounds (Tour tees). They're marked as samples, so you can take them out again here.`; busy = false; drawSample(); }
      catch (e) { console.error(e); sampleMsg.textContent = e.message || "Couldn\u2019t add the sample rounds."; busy = false; drawSample(); } });
    rem?.addEventListener("click", async () => { busy = true; rem.disabled = true; try { const S = await import("../sampleRounds.js"); const n = await S.removeSampleRounds(myKey, lastRounds); sampleMsg.textContent = `Removed ${n} sample rounds.`; } catch (e) { console.error(e); sampleMsg.textContent = "Couldn\u2019t remove them just now."; } busy = false; drawSample(); });
    mount(sampleBox, [el("div", { class: "ent-sample-btns" }, [add, rem]), sampleMsg]); };
  drawSample();
  mount(main, [
    // (update 615) a hero tile to start a round: a flag on a green, a line on what it does, a big gold +
    (() => { const a = el("a", { class: "ent-hero", href: "#/entry/new" }, [
      el("span", { class: "ent-art", "aria-hidden": "true" }),
      el("span", { class: "ent-txt" }, [el("span", { class: "ent-k" }, "ENTER NEW ROUND"), el("b", {}, "Start a new round"), el("span", {}, "Score it shot by shot: tap or speak. Every round sharpens your numbers.")]),
      el("span", { class: "ent-plus", "aria-hidden": "true" }, "+")]);
      a.querySelector(".ent-art").innerHTML = '<svg viewBox="0 0 120 120"><ellipse cx="60" cy="96" rx="46" ry="13" fill="#3e8e3a"/><ellipse cx="60" cy="94" rx="40" ry="10" fill="#5fae4d"/><path d="M60 92 V22" stroke="#f5f5f7" stroke-width="3" stroke-linecap="round"/><path d="M61 23 l30 11 -30 11 z" fill="#d4b483"/><circle cx="60" cy="93" r="3.5" fill="#0b0b0d"/></svg>';
      return a; })(),
    list, sampleBox,
  ]);
  const draw = (rounds) => { lastRounds = rounds; drawSample();
    if (!rounds.length) { mount(list, el("p", { class: "empty center" }, "No rounds yet. Start one above \u2014 it takes a minute to set up.")); return; }
    const row = (r) => {
      const { score, thru, par } = roundTotals(r);
      // ✕ deletes the round, only for rounds you entered yourself.
      // (inside someone's portal you're acting as them: their rounds can be deleted there)
      // (update 616) not a ✕: swipe the card left (like an email) and a trash can shows behind it
      const del = r.ownerUid === state.user.uid || (viewing && state.isAdmin) ? el("button", { type: "button", class: "ent-trash", "aria-label": `Delete round at ${r.course || "this course"} on ${r.date}`, title: "Delete round" }) : null;
      if (del) del.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>';
      del?.addEventListener("click", async (e) => {
        e.preventDefault(); e.stopPropagation();
        if (!confirmAction(`Delete your round at ${r.course || "this course"} on ${r.date}, and every shot in it? This can't be undone.`)) return;
        del.disabled = true;
        try { await soon(deleteRound(r.playerKey, r.id)); } catch { del.disabled = false; alert("Couldn't delete that round. Try again."); }
      });
      // (update 615) a card: a bar in the score's colour, the course, chips (date, type, place), a progress bar while it's
      // being played, and the score to par in a big badge
      const done0 = r.status === "complete", rel = done0 ? score - par : thru ? score - parThru(r) : null, nH = r.holes?.length || 18;
      const tone = rel == null ? "even" : rel < 0 ? "under" : rel > 0 ? "over" : "even";
      const chip = (t) => (t ? el("span", { class: "ent-chip" }, t) : null);
      const card = el("a", { class: `entry-card ent-card ${tone}`, href: `#/entry/${encodeURIComponent(r.playerKey)}/${r.id}` }, [
        el("div", { class: "entry-card-main" }, [
          el("strong", {}, r.course || "Round"),
          el("span", { class: "ent-chips" }, [chip(r.date), chip(r.tour || (r.type ? (r.type === "tournament" ? "Tournament" : "Practice") : "")), chip(r.location)]),
          done0 ? null : el("span", { class: "ent-prog", title: `${thru} of ${nH} holes` }, [el("i", { style: `width:${Math.round((100 * thru) / nH)}%` }), el("em", {}, thru ? `Thru ${thru} of ${nH}` : "Not started")]),
        ]),
        el("div", { class: "entry-card-score ent-badge" }, done0
          ? [el("strong", {}, toPar(score - par)), el("span", {}, `${score} total`)]
          : [el("strong", {}, thru ? toPar(score - parThru(r)) : "\u2014"), el("span", {}, thru ? "to par" : "")]),
      ]);
      if (!del) return el("div", { class: "entry-row" }, [card]);
      const wrap = el("div", { class: "entry-row ent-sw" }, [del, card]);
      swipeToReveal(wrap, card);
      return wrap;
    };
    const live = rounds.filter((r) => r.status !== "complete"), done = rounds.filter((r) => r.status === "complete");
    mount(list, [
      live.length ? el("h2", { class: "ent-h" }, [el("i", { class: "ent-live", "aria-hidden": "true" }), "In progress"]) : null, ...live.map(row),
      done.length ? el("h2", { class: "ent-h" }, "Completed") : null, ...done.map(row),
    ]);
  };
  return watchPlayerRounds(myKey, draw); // your own rounds (or, inside someone's portal, theirs)
}

function roundTotals(r) {
  let score = 0, thru = 0, par = 0;
  for (const h of r.holes || []) {
    par += h.par;
    const hs = roundHoleScore(r, h);
    if (hs.done) { score += hs.strokes; thru++; }
  }
  return { score, thru, par };
}
const parThru = (r) => (r.holes || []).filter((h) => roundHoleScore(r, h).done).reduce((a, h) => a + h.par, 0);

/* ======================================== new round ======================================== */
async function renderNew(main, flash, viewing = null) {
  const state = getState();
  // your own round, or (inside someone's portal) theirs
  const player = viewing ? { key: viewing.key, label: viewing.label } : { key: myEntryKey(state), label: myName(state) };
  let holesCount = 18;
  let holes = blankHoles(18);

  // --- details ---
  const date = el("input", { type: "date", value: todayISO(), required: true });
  const course = el("input", { required: true, placeholder: "Start typing a course\u2026", autocomplete: "off", maxLength: 80, enterkeyhint: "next" });
  const locationIn = el("input", { placeholder: "City, State", autocomplete: "off", maxLength: 80 });
  // Tees: also tells the scorecard reader which row of yardages to use.
  const teesIn = el("input", { list: "tee-names", placeholder: "e.g. Blue", autocomplete: "off", maxLength: 30, enterkeyhint: "done" });
  const teeNames = el("datalist", { id: "tee-names" }, ["Black", "Blue", "White", "Gold", "Green", "Red", "Silver", "Championship", "Tournament", "Back", "Middle", "Forward"].map((t) => el("option", { value: t })));
  let lastCard = null; // the photo, so changing Tees can re-read that tee's yardages
  // (update 223) the Tour: Practice, PGA, Korn Ferry, DPWT, or Other (type its name). It's the round's tour everywhere
  // (Stats, Compare, the Watchlist), next to the tour data uploaded for the player.
  let tourPick = "Practice";
  const TOUR_OPTS = ["Practice", "Other"]; // (update 224: just these two; Other: type the tour)
  const typePills = el("div", { class: "seg seg-wrap", role: "radiogroup", "aria-label": "Tour" });
  // Quick (score, putts, fairway, green in regulation) or full shot-by-shot detail
  let entryMode = "full";
  const modePills = el("div", { class: "seg", role: "radiogroup", "aria-label": "How much to enter" });
  const modeNote = el("p", { class: "muted small" });
  const drawMode = () => {
    mount(modePills, [["quick", "Quick"], ["full", "Full shots"]].map(([v, l]) => {
      const b = el("button", { type: "button", role: "radio", class: `seg-btn${entryMode === v ? " on" : ""}`, "aria-checked": entryMode === v ? "true" : "false" }, l);
      b.addEventListener("click", () => { entryMode = v; drawMode(); });
      return b;
    }));
    modeNote.textContent = entryMode === "quick" ? "Score, putts, fairway and green in regulation for each hole. You can add shot detail to any hole." : "Every shot, for strokes gained.";
  };
  drawMode();
  const tournamentIn = el("input", { placeholder: "e.g. Club Championship", autocomplete: "off", maxLength: 80, enterkeyhint: "next" });
  const tournamentField = el("label", { hidden: true, class: "rd-tname" }, [el("span", { class: "rd-label" }, ["Tournament name ", el("em", {}, "optional")]), tournamentIn]);
  // "Other": the tour's own name
  const tourIn = el("input", { placeholder: "e.g. PGA, Korn Ferry, Club league", autocomplete: "off", maxLength: 60, enterkeyhint: "next" });
  const tourOther = el("label", { class: "rd-tour", hidden: true }, [el("span", { class: "rd-label" }, "Tour name"), tourIn]);
  const roundTour = () => (tourPick === "Other" ? tourIn.value.trim() : tourPick);
  // (update 1326) Optimal Targets: on a practice round at a course with the tour's maps and Cal's targets, the hole picture
  // shows Cal's targets (On) or just the hole (Off)
  /* (update 1454) only once a saved scorecard is picked whose course has the tour's maps (typing a course name doesn't show it) */
  let targetsOn = true, targetsOk = false, targetsTok = 0, fromSaved = null;
  const targetPills = el("div", { class: "seg", role: "radiogroup", "aria-label": "Show Optimal Targets" });
  const targetsField = el("div", { class: "field rd-targets", hidden: true }, [el("span", { class: "rd-label" }, "Show Optimal Targets"), targetPills,
    el("p", { class: "muted small" }, "Cal\u2019s targets on each hole\u2019s picture as you enter shots (practice rounds only).")]);
  const drawTargets = () => {
    targetsField.hidden = !(targetsOk && tourPick === "Practice");
    mount(targetPills, [[true, "On"], [false, "Off"]].map(([v, l]) => { const b = el("button", { type: "button", role: "radio", class: `seg-btn${targetsOn === v ? " on" : ""}`, "aria-checked": String(targetsOn === v) }, l); b.addEventListener("click", () => { targetsOn = v; drawTargets(); }); return b; }));
  };
  const checkTargets = () => { const nm = course.value.trim(), tok = ++targetsTok;
    if (!nm || nm !== fromSaved) { targetsOk = false; drawTargets(); return; }
    import("../holeMini.js").then((m) => m.courseHasTargets(nm)).then((ok) => { if (tok === targetsTok) { targetsOk = !!ok; drawTargets(); } }).catch(() => {}); };
  let targetsT = null; course.addEventListener("input", () => { clearTimeout(targetsT); targetsT = setTimeout(checkTargets, 400); });
  course.addEventListener("change", checkTargets);
  const drawType = () => {
    drawTargets();
    typePills.querySelectorAll(".seg-btn").forEach((b) => { const on = b.dataset.v === tourPick; b.classList.toggle("on", on); b.setAttribute("aria-checked", on ? "true" : "false"); });
    tourOther.hidden = tourPick !== "Other";
    tournamentField.hidden = tourPick === "Practice";
  };
  mount(typePills, TOUR_OPTS.map((v) => {
    const b = el("button", { type: "button", role: "radio", class: "seg-btn", "data-v": v, "aria-checked": "false" }, v);
    b.addEventListener("click", () => { tourPick = v; drawType(); if (v === "Other") tourIn.focus({ preventScroll: true }); });
    return b;
  }));
  drawType();

  // --- scorecard ---
  const grid = el("div", { class: "sc" });
  const totals = el("div", { class: "sc-totals" });
  const photoStatus = el("p", { class: "muted center", role: "status" });
  // Photos: the whole card, or (for a big card or a tricky photo) the front 9 and the back 9 separately.
  const photo = el("input", { type: "file", accept: "image/*", capture: "environment", class: "visually-hidden" });
  const photoFront = el("input", { type: "file", accept: "image/*", capture: "environment", class: "visually-hidden" });
  const photoBack = el("input", { type: "file", accept: "image/*", capture: "environment", class: "visually-hidden" });
  const camIcon = () => { const sp = el("span", { class: "sc-cam", "aria-hidden": "true" }); sp.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 8h3l1.6-2.2h6.8L17 8h3v11H4z"/><circle cx="12" cy="13.2" r="3.6"/></svg>'; return sp; };
  const photoBtn = el("div", { class: "sc-photos", role: "group", "aria-label": "Read a photo of the card" }, [
    el("label", { class: "sc-photo main" }, [camIcon(), el("span", {}, "Photo of card"), photo]),
    el("label", { class: "sc-photo" }, [el("span", {}, "Front 9"), photoFront]),
    el("label", { class: "sc-photo" }, [el("span", {}, "Back 9"), photoBack]),
  ]);
  const tapBtn = el("button", { type: "button", class: "link tap-btn", hidden: true }, "\uD83D\uDC46 Check the rows on the photo");
  // Tees: a dropdown of the tees found on the card (each fills its yardages), or type your own.
  let cardTees = []; // [{ name, yards }] from the last photo
  const teeSelect = el("select", { "aria-label": "Tees from the card", hidden: true });
  const teesBox = el("div", { class: "tees-box" }, [teeSelect, teesIn, teeNames]);
  const drawTeeSelect = () => {
    teeSelect.hidden = !cardTees.length;
    teesIn.hidden = !!cardTees.length && teeSelect.value !== "__own";
    if (!cardTees.length) return;
    const cur = teeSelect.value;
    mount(teeSelect, [
      el("option", { value: "" }, "Pick your tees\u2026"),
      ...cardTees.map((t, i) => el("option", { value: String(i), selected: cur === String(i) }, `${t.name} \u00b7 ${t.yards.reduce((a, v) => a + (v || 0), 0).toLocaleString()} yds`)),
      el("option", { value: "__own", selected: cur === "__own" }, "Other (type them)"),
    ]);
  };
  const applyTee = (i) => {
    const t = cardTees[i];
    if (!t) return;
    teesIn.value = t.name;
    holes = holes.map((h, j) => ({ ...h, yards: t.yards[j] ?? h.yards }));
    drawGrid();
    cardChanged();
  };
  teeSelect.addEventListener("change", () => {
    if (teeSelect.value === "__own") { teesIn.value = ""; drawTeeSelect(); teesIn.focus(); return; }
    applyTee(Number(teeSelect.value)); drawTeeSelect();
  });
  const countPills = el("div", { class: "seg seg-sm sc-count", role: "group", "aria-label": "Holes" });

  const drawCount = () => mount(countPills, [18, 9].map((n) => {
    const b = el("button", { type: "button", class: "seg-btn" + (holesCount === n ? " on" : ""), "aria-pressed": holesCount === n ? "true" : "false" }, String(n));
    b.addEventListener("click", () => { holesCount = n; holes = blankHoles(n).map((h, i) => ({ ...h, ...(holes[i] || {}), n: i + 1 })); drawCount(); drawGrid(); });
    return b;
  }));
  // The scorecard, laid out like the card itself: a table per nine (Hole / Yards / Par / Hcp, with OUT and IN),
  // and the round's totals under it. Par is a tap (blank → 4 → 5 → 3 → 4 …); yards and handicap are typed.
  const sumOf = (from, to, k) => holes.slice(from, to).reduce((a, h) => a + (Number(h[k]) || 0), 0);
  const fmtSum = (v) => (v ? String(v) : "–"); // (no thousands comma: the OUT / IN box is narrow)
  const drawTotals = () => {
    for (const cell of grid.querySelectorAll("[data-sum]")) {
      const [k, from, to] = cell.dataset.sum.split(":");
      cell.textContent = fmtSum(sumOf(Number(from), Number(to), k));
    }
    const par = sumOf(0, holes.length, "par"), yds = sumOf(0, holes.length, "yards");
    totals.replaceChildren(
      el("span", { class: "sc-tot-label" }, holesCount === 18 ? "Total" : "9 holes"),
      el("span", { class: "sc-tot-val" }, ["Par ", el("strong", {}, par ? String(par) : "–")]),
      el("span", { class: "sc-tot-val" }, [el("strong", {}, yds ? yds.toLocaleString() : "–"), " yds"]));
  };
  const teeLabel = () => "Yds"; // (update 1320: always Yds, not the tee name)
  // Enter / "next" on a phone keyboard: the next box along the row (then the same row on the next nine)
  const nextBox = (input, step = 1) => {
    const row = input.dataset.row, all = [...grid.querySelectorAll(`input[data-row="${row}"]`)];
    const i = all.indexOf(input), to = all[i + step] || null;
    if (to) { to.focus(); to.select?.(); } else if (step > 0) input.blur();
  };
  /*
   * (update 163) Phones: the number pad has no Next key, so while a yardage or handicap box has the keyboard up, a bar
   * sits just above it: ‹ Prev, Next hole ›, Done. Tapping it keeps the keyboard up (the box keeps focus).
   */
  // (update 268) not on an iPhone or iPad: Safari puts its own ‹ › ✓ bar above every keyboard, and two bars (with
  // Safari's address bar between them) crowded the screen. There, ✓ is Done, › the next box, and a full yardage moves on by itself.
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const touchOnly = !isIOS && (() => { try { return matchMedia("(pointer: coarse)").matches; } catch { return false; } })();
  let barFor = null;
  const kbBar = (() => {
    const btn = (label, cls, fn) => {
      const b = el("button", { type: "button", class: `sc-kb-btn ${cls}` }, label);
      // (pointerdown, not click: the box keeps focus, so the keyboard stays up)
      b.addEventListener("pointerdown", (e) => { e.preventDefault(); fn(); });
      b.addEventListener("click", (e) => e.preventDefault());
      return b;
    };
    const label = el("span", { class: "sc-kb-label" });
    const bar = el("div", { class: "sc-kb-bar", role: "toolbar", "aria-label": "Scorecard" }, [
      btn("\u2039 Prev", "prev", () => barFor && nextBox(barFor, -1)), label,
      btn("Next hole \u203A", "next", () => barFor && nextBox(barFor, 1)), btn("Done", "done", () => barFor?.blur()),
    ]);
    const place = () => {
      const vv = window.visualViewport;
      if (!vv) { bar.style.top = ""; bar.style.bottom = "0px"; return; }
      // (update 166) pinned by its top only: with bottom: 0 as well, an iPhone (whose page doesn't shrink for the
      // keyboard) stretched the bar down behind the keyboard and its buttons sat out of sight
      bar.style.bottom = "auto";
      bar.style.top = `${Math.max(0, vv.offsetTop + vv.height - bar.offsetHeight)}px`;
    };
    return { bar, label, place };
  })();
  const showBar = (input) => {
    if (!touchOnly) return;
    barFor = input;
    kbBar.label.textContent = input.getAttribute("aria-label") || "";
    if (!kbBar.bar.isConnected) {
      document.body.appendChild(kbBar.bar);
      window.visualViewport?.addEventListener("resize", kbBar.place); window.visualViewport?.addEventListener("scroll", kbBar.place);
    }
    requestAnimationFrame(kbBar.place); setTimeout(kbBar.place, 300); // (after the keyboard slides up)
  };
  const hideBar = () => {
    setTimeout(() => {
      if (grid.contains(document.activeElement) && document.activeElement.classList.contains("sc-in")) return; // (moved to the next box)
      barFor = null; kbBar.bar.remove();
      window.visualViewport?.removeEventListener("resize", kbBar.place); window.visualViewport?.removeEventListener("scroll", kbBar.place);
    }, 120);
  };
  const drawGrid = () => {
    const nines = holesCount === 9 ? [[0, 9, "Out"]] : [[0, 9, "Out"], [9, 18, "In"]];
    mount(grid, nines.map(([from, to, sumName]) => {
      const hs = holes.slice(from, to);
      const numIn = (h, i, k, max, label) => {
        // (update 271) just inputmode, as in keyboard test N: nothing above the number pad (the length is trimmed here)
        const inp = el("input", { type: "text", inputmode: "numeric",
          value: h[k] ?? "", "aria-label": `Hole ${h.n} ${label}`, "data-row": k, class: "sc-in" });
        inp.addEventListener("input", (e) => {
          inp.value = inp.value.replace(/\D/g, "").slice(0, k === "yards" ? 3 : 2);
          const v = inp.value === "" ? null : Math.min(max, Number(inp.value));
          holes[i][k] = v;
          drawTotals(); cardChanged();
          // (update 163) a full yardage (3 digits) or handicap (2 digits, or 2-9) moves on to the next hole
          const full = k === "yards" ? inp.value.length >= 3 : inp.value.length >= 2 || /^[2-9]$/.test(inp.value);
          if (full && e.inputType?.startsWith("insert") && inp.selectionStart === inp.value.length) nextBox(inp);
        });
        inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); nextBox(inp); } });
        inp.addEventListener("focus", () => { showBar(inp); inp.select?.(); });
        inp.addEventListener("blur", hideBar);
        return inp;
      };
      // Par: 4 to start with; ▲ / ▼ above and below it change it (3 to 5; 6 by typing it on a computer)
      const parBtn = (h, i) => {
        const val = el("span", { class: "sc-par-v", "aria-live": "polite" }, String(h.par || 4));
        const up = el("button", { type: "button", class: "sc-step up", "aria-label": `Hole ${h.n}: par up` }, "\u25B2");
        const down = el("button", { type: "button", class: "sc-step down", "aria-label": `Hole ${h.n}: par down` }, "\u25BC");
        const box = el("div", { class: "sc-par", role: "group", tabindex: "0", "aria-label": `Hole ${h.n} par` }, [up, val, down]);
        const set = (p) => {
          holes[i].par = p;
          val.textContent = String(p);
          box.classList.toggle("odd", p !== 4);
          up.disabled = p >= 5; down.disabled = p <= 3;
          drawTotals(); cardChanged();
        };
        up.addEventListener("click", () => set(Math.min(5, (holes[i].par || 4) + 1)));
        down.addEventListener("click", () => set(Math.max(3, (holes[i].par || 4) - 1)));
        box.addEventListener("keydown", (e) => {
          if (["3", "4", "5", "6"].includes(e.key)) { e.preventDefault(); set(Number(e.key)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); set(Math.min(5, (holes[i].par || 4) + 1)); }
          else if (e.key === "ArrowDown") { e.preventDefault(); set(Math.max(3, (holes[i].par || 4) - 1)); }
        });
        box.classList.toggle("odd", (h.par || 4) !== 4);
        up.disabled = (h.par || 4) >= 5; down.disabled = (h.par || 4) <= 3;
        return box;
      };
      const row = (cls, label, cells, sum) => el("tr", { class: cls }, [el("th", { scope: "row" }, label), ...cells.map((c) => el("td", {}, c)), el("td", { class: "sc-sum", ...(sum ? { "data-sum": sum } : {}) }, "")]);
      return el("div", { class: "sc-nine" }, el("table", { class: "sc-table" }, [
        el("colgroup", {}, [el("col", { class: "sc-c-label" }), ...hs.map(() => el("col", {})), el("col", { class: "sc-c-sum" })]),
        el("thead", {}, el("tr", { class: "sc-holes" }, [el("th", { scope: "col" }, "Hole"), ...hs.map((h) => el("th", { scope: "col" }, String(h.n))), el("th", { scope: "col", class: "sc-sum" }, sumName)])),
        el("tbody", {}, [
          row("sc-yards", el("span", { class: "sc-tee" }, teeLabel()), hs.map((h, j) => numIn(h, from + j, "yards", 750, "yards")), `yards:${from}:${to}`),
          row("sc-parrow", "Par", hs.map((h, j) => parBtn(h, from + j)), `par:${from}:${to}`),
          row("sc-hcp", "Hcp", hs.map((h, j) => numIn(h, from + j, "hcp", 18, "handicap")), null),
        ]),
      ]));
    }));
    drawTotals();
  };

  // Course: type-ahead from your past courses and OpenStreetMap; picking one fills the location, and a
  // course you've played before also refills its scorecard.
  const [pastRounds, savedCards, tourMetas] = await Promise.all([
    new Promise((res) => { const un = watchPlayerRounds(player.key, (r) => { res(r); setTimeout(() => un(), 0); }); }),
    myCourseCards(state.user?.uid),
    Promise.race([import("../courseHeat.js").then((m) => m.listHeatCourses()), new Promise((r) => setTimeout(() => r([]), 6000))]).catch(() => []), // (update 863: the tour's courses) (update 1228: at most 6 s, weak signal)
  ]);
  // (update 863) every tour course with a full scorecard (par for each hole, yards from the shot data), its tees "Tour"
  const tourCourses = await import("../sampleRounds.js").then((S) => S.tourCards(tourMetas).map((c) => ({ name: c.name, location: "", tees: "Tour", tourCard: true, note: c.events.slice(0, 2).join(", "),
    saved: { tees: { Tour: c.holes.map((h) => h.yards ?? null) }, lastTees: "Tour" }, holes: c.holes }))).catch(() => []);
  // your saved scorecards first (they keep every set of tees you've entered), then courses from your rounds
  const fromCards = savedCards.map((c) => ({ name: c.name, location: c.location || "", tees: c.lastTees || "", saved: c,
    holes: Array.from({ length: c.holes || 18 }, (_, i) => ({ n: i + 1, par: c.par?.[i] ?? 4, hcp: c.hcp?.[i] ?? null, yards: (c.tees?.[c.lastTees] || [])[i] ?? null })) }));
  const seen = new Set(fromCards.map((c) => c.name.trim().toLowerCase()));
  const courseHist = [...fromCards, ...courseHistory(pastRounds).filter((c) => !seen.has(c.name.trim().toLowerCase()))];
  const pickCourse = (c) => {
    setTimeout(checkTargets, 0); // (update 1326)
      if (c.location) locationIn.value = c.location;
      if (c.tees && !teesIn.value) teesIn.value = c.tees;
      if (c.holes?.length) {
        holesCount = c.holes.length === 9 ? 9 : 18;
        holes = blankHoles(holesCount).map((h, i) => ({ ...h, ...(c.holes[i] || {}), n: i + 1 }));
        // a saved card: each set of tees you've entered goes in the Tees dropdown
        cardTees = c.saved ? Object.entries(c.saved.tees || {}).map(([name, yards]) => ({ name, yards: [...yards] })) : [];
        teeSelect.value = "";
        drawTeeSelect();
        const pick = cardTees.findIndex((t) => t.name === (c.saved?.lastTees || c.tees));
        if (pick >= 0) { teeSelect.value = String(pick); applyTee(pick); drawTeeSelect(); }
        drawCount(); drawGrid();
        photoStatus.textContent = c.tourCard ? "Scorecard filled from the tour's course (par and the Tour tees' yards from its shot data). Check it before you start." : c.saved ? `Scorecard filled from your saved card${cardTees.length > 1 ? `: ${cardTees.length} sets of tees, pick yours above` : ""}. Check it's still right.`
          : `Scorecard filled from your round here on ${c.date}. Check it's the same tees.`;
        lastSavedKey = cardKey(); // (nothing new to save yet)
      }
  };
  const courseBox = courseCombobox(course, { noNear: true, /* (update 1219: no Courses near me) */
    history: courseHist, // (update 270: the same list, so a deleted card leaves the suggestions at once)
    tour: tourCourses,
    onPick: pickCourse,
  });
  // (update 955) a round Cal was asked to start ("start a round at Torrey Pines North using my saved scorecard, blue tees"):
  // the course found among the saved scorecards (first), the courses of past rounds and the tour's, and picked as a tap on it
  // would; then the tees, the date and 9 or 18 holes from what was said. What isn't found is left to fill in, and said.
  { let pf = null; try { pf = JSON.parse(sessionStorage.getItem("cal.round") || "null"); sessionStorage.removeItem("cal.round"); } catch { /* */ }
    if (pf && Date.now() - (pf.at || 0) < 120000) {
      const GEN = new Set(["golf", "course", "club", "gc", "cc", "country", "the", "links", "resort", "and", "at", "of"]);
      const toks = (x) => String(x || "").toLowerCase().replace(/&/g, " ").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w && !GEN.has(w));
      const want = toks(pf.course), said = [];
      const score = (c) => { const have = new Set(toks(c.name)); const hit = want.filter((w) => have.has(w)).length; return hit === want.length ? 10 + (c.saved && !c.tourCard ? 2 : 0) - have.size * 0.01 : hit / Math.max(1, want.length); };
      const pool = pf.saved ? [...fromCards, ...courseHist, ...tourCourses] : [...courseHist, ...tourCourses];
      const best = want.length ? pool.map((c) => ({ c, s: score(c) })).sort((a, b) => b.s - a.s)[0] : null;
      if (best && best.s >= 10) { course.value = best.c.name; pickCourse(best.c); said.push(`the course (${best.c.name}${best.c.saved && !best.c.tourCard ? ", from your saved scorecard" : best.c.tourCard ? ", from the tour's card" : ""})`); }
      else if (pf.course) { course.value = pf.course.replace(/\b\w/g, (m) => m.toUpperCase()); said.push(`the course name (no saved scorecard matched \u201c${pf.course}\u201d${pf.saved ? "" : ""}: pick it from the list to fill the card)`); }
      if (pf.tees) { const tw = String(pf.tees).toLowerCase(), i = cardTees.findIndex((t) => t.name.toLowerCase().includes(tw));
        if (i >= 0) { teeSelect.value = String(i); applyTee(i); drawTeeSelect(); said.push(`the ${cardTees[i].name} tees`); } else { teesIn.value = pf.tees.replace(/^\w/, (m) => m.toUpperCase()); said.push("the tees"); } }
      if (pf.date) { date.value = pf.date; said.push("the date"); }
      if (pf.holes === 9 && holesCount !== 9) { holesCount = 9; holes = blankHoles(9).map((h, i) => ({ ...h, ...(holes[i] || {}), n: i + 1 })); drawCount(); drawGrid(); said.push("9 holes"); }
      if (said.length) photoStatus.textContent = `Cal filled in ${said.join(", ")}. ${photoStatus.textContent || "Check it before you start."}`;
    } }

  // (update 270) Your saved scorecards, to delete any you don't want (a course you won't play again, one entered wrong)
  const savedBox = el("div", { class: "rd-saved" });
  let savedOpen = false, asking = null;
  const drawSaved = () => {
    const cards = fromCards.map((c) => c.saved);
    if (!cards.length) { mount(savedBox, null); return; }
    const toggle = el("button", { type: "button", class: "link small rd-saved-toggle", "aria-expanded": String(savedOpen) }, `${savedOpen ? "\u25be" : "\u25b8"} Saved scorecards (${cards.length})`);
    toggle.addEventListener("click", () => { savedOpen = !savedOpen; asking = null; drawSaved(); });
    const list = savedOpen ? el("ul", { class: "rd-saved-list" }, cards.map((c) => {
      const tees = Object.keys(c.tees || {});
      const sure = asking === c.id;
      const del = el("button", { type: "button", class: `btn ghost small rd-saved-del${sure ? " sure" : ""}`, "aria-label": `Delete the saved scorecard for ${c.name}` }, sure ? "Yes, delete" : "Delete");
      del.addEventListener("click", async () => {
        if (!sure) { asking = c.id; drawSaved(); return; }
        del.disabled = true; del.textContent = "Deleting\u2026";
        try {
          await deleteCourseCard(state.user?.uid, c.id);
          const i = fromCards.findIndex((x) => x.saved.id === c.id); if (i >= 0) fromCards.splice(i, 1);
          const j = courseHist.findIndex((x) => x.saved?.id === c.id); if (j >= 0) courseHist.splice(j, 1);
          asking = null; flash(`Deleted the saved scorecard for ${c.name}.`, "success");
        } catch { flash("Couldn\u2019t delete it. Check your connection and try again.", "error"); asking = null; }
        drawSaved();
      });
      const no = sure ? el("button", { type: "button", class: "link small" }, "Cancel") : null;
      no?.addEventListener("click", () => { asking = null; drawSaved(); });
      /* (update 1100) tap a saved card: it fills the course, location, tees and the whole scorecard */
      const what = el("button", { type: "button", class: "rd-saved-what", title: `Fill this round from ${c.name}` }, [el("strong", {}, c.name), el("span", { class: "muted small" }, [c.location, `${c.holes || 18} holes`, tees.length ? `${tees.length} set${tees.length === 1 ? "" : "s"} of tees` : null].filter(Boolean).join(" \u00b7 "))]);
      what.addEventListener("click", () => {
        const f = fromCards.find((x) => x.saved.id === c.id); if (!f) return;
        course.value = f.name; locationIn.value = f.location || ""; teesIn.value = "";
        pickCourse(f);
        fromSaved = f.name; checkTargets(); // (update 1454: the targets toggle, if this course has the tour's maps)
        savedOpen = false; asking = null; drawSaved();
        flash(`Filled from your saved scorecard for ${f.name}.`, "success");
        course.scrollIntoView?.({ behavior: "smooth", block: "center" });
      });
      return el("li", {}, [what, el("div", { class: "rd-saved-act" }, [no, del])]);
    })) : null;
    mount(savedBox, [toggle, list]);
  };
  drawSaved();

  // Every scorecard you fill in is saved for you in the background (a moment after you stop typing),
  // by course: next time, picking the course fills it in. Only yours; never anyone else's.
  const savedNote = el("span", { class: "sc-saved", "aria-live": "polite" }, "");
  let saveTimer = null, lastSavedKey = "";
  const cardNow = () => {
    const tees = {};
    for (const t of cardTees) tees[t.name] = t.yards;
    const teeName = teesIn.value.trim() || "Tees";
    if (holes.some((h) => h.yards)) tees[teeName] = holes.map((h) => h.yards ?? null);
    return { name: course.value.trim(), location: locationIn.value.trim(), holes: holesCount, par: holes.map((h) => h.par ?? 4), hcp: holes.map((h) => h.hcp ?? null), tees, lastTees: teesIn.value.trim() };
  };
  const cardKey = () => JSON.stringify(cardNow());
  // worth keeping: a course name and something beyond the blank card (yardages, handicaps or a par that isn't 4)
  const worthSaving = (c) => c.name && (Object.keys(c.tees).length || c.hcp.some((v) => v) || c.par.some((p) => p !== 4));
  async function saveNow() {
    clearTimeout(saveTimer); saveTimer = null;
    const c = cardNow(), key = JSON.stringify(c);
    if (!worthSaving(c) || key === lastSavedKey || !state.user?.uid) return;
    try { await saveCourseCard(state.user.uid, c); lastSavedKey = key; savedNote.textContent = "\u2713 Saved to your courses"; }
    catch (err) { console.warn("Couldn't save the scorecard", err); }
  }
  function cardChanged() { savedNote.textContent = ""; clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 1500); }
  for (const inp of [course, locationIn, teesIn]) inp.addEventListener("change", cardChanged);


  // Read the photo: pars, handicaps and every tee row (each tee goes in the Tees dropdown).
  // (window.__scorecardEngine lets a test supply the text reader.)
  let reading = false;
  function applyRead(read) {
    let found = 0;
    holes = holes.map((h, i) => {
      const next = { ...h };
      if (read.par[i]) { next.par = read.par[i]; found++; }
      if (read.hcp[i]) { next.hcp = read.hcp[i]; found++; }
      return next;
    });
    cardTees = (read.tees || []).filter((t) => t.yards.some(Boolean));
    cardChanged();
    found += cardTees.reduce((n, t) => n + t.yards.filter(Boolean).length, 0);
    // keep the tees you'd already typed if the card has them; one tee: pick it
    const typed = teesIn.value.trim().toLowerCase();
    const match = cardTees.findIndex((t) => t.name.toLowerCase() === typed || t.name.toLowerCase().split(" ")[0] === typed);
    const pickI = match >= 0 ? match : cardTees.length === 1 ? 0 : -1;
    drawTeeSelect();
    if (pickI >= 0) { teeSelect.value = String(pickI); applyTee(pickI); drawTeeSelect(); } else drawGrid();
    return found;
  }
  async function runRead(fn, what) {
    if (reading) return;
    reading = true;
    photoStatus.textContent = `${what}\u2026`;
    try {
      const read = await fn((p, label) => { photoStatus.textContent = `${label}\u2026 ${Math.round(p * 100)}%`; });
      if (read.upright) lastUpright = read.upright; // a sideways photo, turned upright: use that for pointing too
      const found = read.found ? applyRead(read) : 0;
      const teeLine = cardTees.length ? ` Found ${cardTees.length} set${cardTees.length > 1 ? "s" : ""} of tees: pick yours in Tees below.` : "";
      photoStatus.textContent = (found
        ? `Filled in ${found} boxes from the photo.${teeLine} Check them and fix anything that's off.`
        : "Couldn't make out the card on its own. Tap \u201cPoint to the rows on the photo\u201d to show it where the rows are, or type the holes in below.")
        + (found && read.notes.length ? ` ${read.notes.join(" ")}` : ""); // (nothing found: the first sentence says it)
    } catch (err) {
      console.error(err);
      photoStatus.textContent = "The scorecard reader isn't available right now. Type the holes in below.";
    } finally { reading = false; }
  }
  let lastAnalysis = null;
  // From the table you confirmed: its numbers as they are, or (after changes) read again from your rows.
  const readFromTable = (taps, src, ready) => runRead(async (onProgress) => {
    if (ready) return ready;
    const read = await readScorecardFromTaps(src, { taps, holes: holesCount, engine: window.__scorecardEngine || null, onProgress });
    // keep the editor's table in step with what was read
    if (lastAnalysis) {
      const par = lastAnalysis.rows.find((r) => r.kind === "par"), hcp = lastAnalysis.rows.find((r) => r.kind === "hcp");
      if (par) { par.values = read.par; par.readAs = "par"; }
      if (hcp) { hcp.values = read.hcp; hcp.readAs = "hcp"; }
      lastAnalysis.rows.filter((r) => r.kind === "tee").forEach((r, i) => { r.values = read.tees[i]?.yards || null; r.readAs = "tee"; });
      lastAnalysis.notes = read.notes;
    }
    return read;
  }, "Reading the rows you confirmed");
  // The grid way: find the card's grid, show it to check, then fill in the holes it covers.
  let enginePromise = null;
  const engineNow = () => window.__scorecardEngine || (enginePromise ||= tesseractEngine());
  // With a vision AI reader set up (config.js scorecardUrl, see functions/scorecard), it reads the photo.
  async function readWithAI(file, nine) {
    const url = window.PORTAL_CONFIG?.scorecardUrl;
    if (!url) return false;
    photoStatus.textContent = "Reading the card\u2026";
    try {
      const big = await createImageBitmap(file).catch(() => null);
      const c = document.createElement("canvas");
      const k = big ? Math.min(1, 1600 / Math.max(big.width, big.height)) : 1;
      if (big) { c.width = Math.round(big.width * k); c.height = Math.round(big.height * k); c.getContext("2d").drawImage(big, 0, 0, c.width, c.height); }
      const image = c.toDataURL("image/jpeg", 0.88).split(",")[1];
      const token = await getState().user?.getIdToken?.();
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ image, nine }) });
      if (!res.ok) return false;
      const r = await res.json();
      const ks = nine === "back" ? Array.from({ length: 9 }, (_, i) => i + 10) : nine === "front" ? Array.from({ length: 9 }, (_, i) => i + 1) : Array.from({ length: holesCount }, (_, i) => i + 1);
      const at = (arr, k) => (Array.isArray(arr) ? arr[k - 1] ?? null : null);
      holes = holes.map((h, i) => (ks.includes(i + 1) ? { ...h, par: at(r.par, i + 1) || h.par, hcp: at(r.hcp, i + 1) || h.hcp } : h));
      for (const t of r.tees || []) {
        const have = cardTees.find((x) => x.name.toLowerCase() === String(t.name).toLowerCase());
        const yards = have ? [...have.yards] : Array(holesCount).fill(null);
        ks.forEach((k) => { const v = at(t.yards, k); if (v) yards[k - 1] = v; });
        if (have) have.yards = yards; else cardTees.push({ name: String(t.name || "Tees"), yards });
      }
      drawTeeSelect(); drawGrid();
      photoStatus.textContent = `Read the card${r.notes ? ` (${r.notes})` : ""}. Pick your tees below and check the numbers.`;
      return true;
    } catch { return false; }
  }
  async function readGrid(file, nine) {
    if (reading) return;
    if (await readWithAI(file, nine)) return; // the AI reader, when set up
    reading = true;
    photoStatus.textContent = "Finding the grid on the card\u2026";
    try {
      const grid = await detectCardGrid(file, { nine, engine: await engineNow(), onProgress: (p, label) => { photoStatus.textContent = `${label}\u2026 ${Math.round(p * 100)}%`; } });
      photoStatus.textContent = "Check the rows and columns on the photo, then tap \u201cUse this\u201d.";
      reading = false;
      openGridEditor(grid, { holes: holesCount, nine, onUse: (vals, ks) => {
        // only the holes this photo covers change
        let found = 0;
        holes = holes.map((h, i) => {
          if (!ks.includes(i + 1)) return h;
          const next = { ...h };
          if (vals.par[i]) { next.par = vals.par[i]; found++; }
          if (vals.hcp[i]) { next.hcp = vals.hcp[i]; found++; }
          return next;
        });
        // tees: by name, this photo's holes added to what's there (the front 9 and back 9 photos combine)
        for (const t of vals.tees) {
          const have = cardTees.find((x) => x.name.toLowerCase() === t.name.toLowerCase());
          const yards = have ? [...have.yards] : Array(holesCount).fill(null);
          ks.forEach((k) => { if (t.yards[k - 1] != null) { yards[k - 1] = t.yards[k - 1]; found++; } });
          if (have) have.yards = yards; else cardTees.push({ name: t.name, yards });
        }
        drawTeeSelect();
        const pick = cardTees.length === 1 ? 0 : cardTees.findIndex((t) => t.name.toLowerCase() === teesIn.value.trim().toLowerCase());
        if (pick >= 0) { teeSelect.value = String(pick); applyTee(pick); drawTeeSelect(); } else drawGrid();
        const which = nine === "front" ? "front 9" : nine === "back" ? "back 9" : "card";
        photoStatus.textContent = `Filled in ${found} boxes from the ${which}.${cardTees.length ? " Pick your tees below." : ""} Check them and fix anything that's off.${nine === "front" ? " Now take the Back 9." : ""}`;
      } });
    } catch (err) {
      console.error(err);
      photoStatus.textContent = "Couldn't read that photo. Try again straight on and in good light, or type the holes in below.";
      reading = false;
    }
  }
  async function readCard(file) {
    if (reading) return;
    reading = true;
    photoStatus.textContent = "Reading everything on the card\u2026";
    try {
      lastAnalysis = await analyzeCard(file, { holes: holesCount, engine: window.__scorecardEngine || null, onProgress: (p, label) => { photoStatus.textContent = `${label}\u2026 ${Math.round(p * 100)}%`; } });
      if (lastAnalysis.rotation) lastUpright = lastAnalysis.src;
      photoStatus.textContent = "Check the rows and columns on the photo, then tap \u201cUse these rows\u201d.";
    } catch (err) { console.error(err); photoStatus.textContent = "The scorecard reader isn't available right now. Type the holes in below."; reading = false; return; }
    reading = false;
    openCardEditor(lastAnalysis, holesCount, readFromTable);
  }
  let lastUpright = null;
  tapBtn.addEventListener("click", () => {
    if (lastAnalysis) openCardEditor(lastAnalysis, holesCount, readFromTable);
    else if (lastCard) openTapper(lastUpright || lastCard, holesCount, (taps, src) => readFromTable(taps, src));
  });
  for (const [input, nine] of [[photo, null], [photoFront, "front"], [photoBack, "back"]]) input.addEventListener("change", async () => {
    const f = input.files[0];
    if (!f) return;
    input.value = "";
    await readGrid(f, nine);
  });

  const start = el("button", { class: "btn entry-big", type: "submit" }, "Start round \u25B6");
  const form = el("form", {
    class: "entry-form rd-new",
    onSubmit: async (e) => {
      e.preventDefault();
      if (tourPick === "Other" && !tourIn.value.trim()) { flash("Type the tour\u2019s name (or pick one).", "error"); tourIn.focus(); return; }
      if (!course.value.trim()) { flash("Enter the course.", "error"); course.focus(); return; }
      const missing = holes.filter((h) => !h.par).map((h) => h.n);
      if (missing.length) {
        flash(`Tap a par for hole${missing.length > 1 ? "s" : ""} ${missing.join(", ")}.`, "error");
        grid.querySelectorAll(".sc-par.empty").forEach((b) => b.classList.add("miss"));
        grid.querySelector(".sc-par.empty")?.focus({ preventScroll: false });
        return;
      }
      start.disabled = true;
      saveNow().catch(() => {});
      try {
        const id = await createRound({
          playerKey: player.key, playerLabel: player.label, ownerUid: state.user.uid, ownerName: state.profile?.name || state.user.email || "",
          date: date.value, course: course.value.trim(), location: locationIn.value.trim(), tees: teesIn.value.trim(), type: tourPick === "Practice" ? "practice" : "tournament", ...(tourPick === "Practice" && targetsOk ? { targets: targetsOn } : {}), tournament: tourPick === "Practice" ? "" : tournamentIn.value.trim(), tour: roundTour(),
          holes: holes.map((h) => ({ n: h.n, par: h.par, yards: h.yards ?? null, hcp: h.hcp ?? null })), mode: entryMode,
        });
        location.hash = `#/entry/${encodeURIComponent(player.key)}/${id}`;
      } catch (err) {
        console.error(err);
        flash(err instanceof UserError ? err.message : "Couldn't create the round. Check your connection and try again.", "error");
        start.disabled = false;
      }
    },
  }, [
    el("section", { class: "entry-section rd-details" }, [
      el("h2", {}, "Round details"),
      el("div", { class: "rd-grid" }, [
        el("label", { class: "course-label rd-course" }, [el("span", { class: "rd-label" }, "Course"), courseBox.node]),
        savedBox, // (update 270)
        el("label", { class: "rd-date" }, [el("span", { class: "rd-label" }, "Date"), date]),
        el("label", { class: "rd-loc" }, [el("span", { class: "rd-label" }, ["Location ", el("em", {}, "optional")]), locationIn]),
        el("div", { class: "field rd-type" }, [el("span", { class: "rd-label" }, "Tour"), typePills]),
        tourOther,
        /* (update 1219: no Quick / Full shots: always full shots) */
        tournamentField,
        targetsField, // (update 1326)
      ]),
    ]),
    el("section", { class: "entry-section rd-card" }, [
      /* (update 1219) one row: the title, the tees and the holes */
      el("div", { class: "sc-head sc-head2" }, [el("h2", {}, "Scorecard"), el("label", { class: "tees-label sc-tees" }, [el("span", { class: "rd-label" }, "Tees"), teesBox]), el("div", { class: "sc-head-r" }, [el("span", { class: "rd-label" }, "Holes"), countPills])]),
      tapBtn,
      photoStatus,
      grid,
      el("div", { class: "sc-foot" }, [el("p", { class: "sc-hint" }, ["Par is 4 unless you change it with \u25B2 \u25BC. ", savedNote]), totals]),
    ]),
    calNewHint(), // (update 957)
    el("div", { class: "entry-bar" }, start),
  ]);
  mount(main, [el("p", { class: "crumb" }, el("a", { href: "#/entry" }, "\u2190 Enter New Round")), form]); form.classList.add("rd-v2"); /* (update 1219: details and scorecard side by side on desktop) */
  drawCount(); drawGrid();
}
const blankHoles = (n) => Array.from({ length: n }, (_, i) => ({ n: i + 1, par: 4, yards: null, hcp: null })); // (par 4 unless changed)

/* ===================================== entering per round ===================================== */
function renderRound(main, params, flash, previewClient) {
  const state = getState();
  const playerKey = decodeURIComponent(params.player);
  const roundId = params.round;
  let round = null;
  let holeIdx = 0;
  let strokes = [];           // the hole on screen, being edited
  let saveTimer = null;
  let firstLoad = true;
  const calTok = {}; window.__calShotPage = calTok;
  // (update 957) Cal the caddie saving into this round while it's on screen: anything typed here is saved first (so it can't
  // overwrite what Cal saves), then the page shows the hole Cal changed (the save comes back from the database and redraws it)
  window.__calRoundPage = { tok: calTok, id: roundId, flush: async () => { await flushSave(); if (quickTimer) { clearTimeout(quickTimer); await quickFlush?.(); } }, show: (n) => { if (!round || window.__calShotPage !== calTok) return; const i = round.holes.findIndex((h) => h.n === n); if (i >= 0 && i !== holeIdx) go(i); } }; // (update 644: only the round page on screen takes a shot from Cal)
  const status = el("span", { class: "save-status", role: "status" });

  // Whoever entered per round can change or delete it. The admin can too, but only from inside that
  // player's portal (a preview), never from the admin's own pages.
  const canEdit = () => round && (round.ownerUid === state.user.uid || (state.isAdmin && previewClient?.key === playerKey));
  // Your clubs (WITB), for the optional Club on each shot.
  let bag = [];
  /* (update 1580) the round's player's bag (the admin in someone's portal: theirs, not the admin's) */
  const bagReady = (playerKey === myEntryKey(state) ? Promise.resolve(state.user.uid) : bagOwnerOf(playerKey)).then((u) => (u ? getBag(u) : [])).catch(() => []).then((clubs = []) => {
    bag = clubs.filter((c) => !isGenericClub(c)).map((c) => ({ id: c.id || null, label: clubLabel(c), model: clubMake(c), note: c.note || "", shaft: shaftText(c), cat: c.cat, type: c.type, yards: Number(c.yards) || null })).filter((c) => c.label).sort((a, b) => clubRank(a.label) - clubRank(b.label));
    if (round && round.holes && strokes.length && holeBox?.isConnected) { chain(); drawHole(); } // (the bag arrived: suggest clubs)
    if (round && holeIdx >= 0 && bag.length) drawHole();
  }).catch(() => {});
  // (update 167) the shot's club in the bag: by its id, else by club and brand / model (older shots)
  const bagIndex = (st) => { const byId = st.clubId ? bag.findIndex((c) => c.id === st.clubId) : -1; return byId >= 0 ? byId : bag.findIndex((c) => c.label === st.club && (c.model || "") === (st.clubMake || "")); };
  // two clubs alike but for a note or shaft: the note (or shaft) tells them apart in the Club list
  const clubText = (c) => {
    const base = c.model ? `${c.label} \u00b7 ${c.model}` : c.label;
    const twins = bag.filter((x) => x.label === c.label && (x.model || "") === (c.model || ""));
    return twins.length < 2 ? base : `${base} (${c.note || c.shaft || `#${twins.indexOf(c) + 1}`})`;
  };
  const hole = () => round.holes[holeIdx];
  const key = (h) => `h${h.n}`;

  let lastQuick = null;
  const unsub = watchRound(playerKey, roundId, (r) => {
    if (!r) { mount(main, el("p", { class: "empty center" }, "That round isn't available.")); return; }
    const editingNow = saveTimer !== null;
    round = r;
    if (firstLoad) {
      firstLoad = false;
      // Open on the hole you're on (update 1446: the one Cal uses too; else the first unfinished)
      const next = r.holes.findIndex((h) => h.n === curHole(r));
      holeIdx = r.status === "complete" ? -1 : Math.max(0, next);
      // (update 1319) opened by Cal for a hole (a shot told, a score, a question about it): that hole
      try { const ch = JSON.parse(sessionStorage.getItem("cal.hole") || "null"); sessionStorage.removeItem("cal.hole");
        if (ch && ch.round === roundId && Date.now() - ch.at < 60000) { const j = r.holes.findIndex((h) => h.n === ch.n); if (j >= 0) holeIdx = j; } } catch { /* */ }
      if (holeIdx >= 0) markHole(roundId, r.holes[holeIdx]?.n); // (update 1446)
      loadHole();
      draw();
      takeCalShot(); // (update 644)
    } else {
      // A save coming back from the database. The database doesn't keep field order, so compare the
      // contents, not the text. Our own save (or anything while you're typing in this hole) only
      // refreshes the score and the hole strip, never the shots on screen.
      if (holeIdx < 0) { draw(); return; }
      const typing = editingNow || (holeBox.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "")); // (update 957: a button tapped last isn't typing)
      const qNow = JSON.stringify(r.quick?.[key(hole())] || null), qChanged = qNow !== lastQuick; lastQuick = qNow; // (update 957: a score Cal saved)
      if (typing || (sameShots(r.shots?.[key(hole())], cleanStrokes()) && !qChanged)) { drawStrip(); updateScore(); return; }
      // Someone else (another device) really changed this hole: update it in place, keeping open shots
      // open and the page where it is.
      const wasOpen = strokes.map((x) => x.open), before = cleanStrokes();
      loadHole();
      /* (update 1448) shots Cal filled in (said on the mic) come in finished, folded, with the next shot ready: only a shot that
         was open and is still the same, or still not finished, stays open (the blank shots were open, so Cal's shots stayed
         open with Next shot to press on each) */
      const after = cleanStrokes(); strokes.forEach((x, j) => { if (wasOpen[j] && (!isComplete(x) || sameShots([before[j]], [after[j]]))) x.open = true; });
      ensureNext();
      drawHole(); updateScore();
    }
  });

  // Same shots, ignoring field order and how numbers were typed ("150" vs 150).
  function sameShots(a = [], b = []) {
    const canon = (list) => JSON.stringify((list || []).map((o) => Object.keys(o).sort()
      .filter((k) => o[k] !== undefined && o[k] !== null && o[k] !== "" && k !== "open")
      .map((k) => [k, /Dist$/.test(k) ? Number(o[k]) : o[k]])));
    return canon(a) === canon(b);
  }

  function loadHole() {
    if (holeIdx < 0) return;
    const h = hole();
    const saved = round.shots?.[key(h)];
    strokes = saved && saved.length ? saved.map((s) => ({ ...s })) : Array.from({ length: h.par }, () => blankStroke());
    if (!strokes[0].startLie) { strokes[0].startLie = "Tee box"; strokes[0].startDist = h.yards ?? ""; }
    chain();
    strokes.forEach((s) => { s.open = !isComplete(s); }); // finished shots start as summary bands
  }
  // A shot is complete once it has where it started, where it finished and how far was left.
  const isComplete = (s) => !!(s.startLie && s.startDist !== "" && s.startDist !== null && s.endLie
    && (s.endLie === "Holed" || (s.endDist !== "" && s.endDist !== null && s.endDist !== undefined)));
  const blankStroke = () => ({ startLie: "", startDist: "", endLie: "", endDist: "" });

  // Each shot starts where the one before it finished (unless it was changed by hand).
  // (update 1309) a shot nothing's been filled in on (a suggested club doesn't count)
  const blankOf = (x) => !x.endLie && (x.endDist === "" || x.endDist == null) && (!x.club || x.clubAuto) && !x.manualStart;
  // (update 1309) a hole that isn't holed always has an empty next shot to fill in (after Remove last shot too)
  function ensureNext() {
    if (!strokes.length) { const h = hole(); strokes = [{ ...blankStroke(), open: true, startLie: "Tee box", startDist: h.yards ?? "" }]; chain(); return; }
    const last = strokes.at(-1);
    if (last.endLie !== "Holed" && isComplete(last) && last.open === false) { strokes.push({ ...blankStroke(), open: true }); chain(); }
  }
  function chain() {
    for (let i = 1; i < strokes.length; i++) {
      const prev = strokes[i - 1], s = strokes[i];
      if (s.manualStart) continue;
      if (prev.endLie && prev.endLie !== "Holed") {
        s.startLie = prev.endLie === "Penalty" ? (s.startLie || "Rough") : prev.endLie;
        /* (update 1498) after a penalty the next shot is played from the drop: the "Dropped, to the pin" distance once it's in
           (it kept the distance the shot was first given, the spot it was hit from) */
        s.startDist = prev.endLie === "Penalty" ? (prev.endDist !== "" && prev.endDist != null ? prev.endDist : (s.startDist || prev.startDist)) : prev.endDist;
      }
    }
    strokes.forEach((s, i) => suggestClub(s, i));
  }
  // typing a distance: show the newly suggested clubs without redrawing (the keyboard stays up)
  function syncClubs() {
    holeBox.querySelectorAll(".shot-card").forEach((card) => {
      const st = strokes[Number(card.dataset.i)], sel = card.querySelector(".club-select");
      if (!st || !sel || !st.clubAuto) return;
      const k = bagIndex(st);
      sel.value = k >= 0 ? String(k) : "";
    });
  }
  // A club to start with (only for shots you haven't picked one for): Driver off the tee on a par 4 or 5,
  // Putter on the green, otherwise the club whose stock yardage (WITB) is closest to the distance left.
  function suggestClub(s, i) {
    if (!bag.length || s.clubPicked || (s.club && !s.clubAuto)) return;
    const h = round?.holes?.[holeIdx];
    const isCat = (c, k) => (c.cat ? c.cat === k : new RegExp(`^${k}`, "i").test(c.label)); // (update 1285: "Non-Driver" isn't a driver)
    let c = s.catOnly ? suggestFromBag(bag, { startLie: s.startLie, startDist: s.startDist, cat: s.catOnly }) : null; // (update 1317: "a wedge": by the distance)
    if (c) { /* */ } else if (s.startLie === "Green") c = bag.find((x) => isCat(x, "Putter"));
    else if (i === 0 && s.startLie === "Tee box" && h && h.par >= 4) c = bag.find((x) => isCat(x, "Driver"));
    if (!c) {
      const d = Number(s.startDist);
      const withYards = bag.filter((x) => x.yards && !isCat(x, "Putter"));
      if (d > 0 && s.startLie !== "Green" && withYards.length) c = withYards.reduce((a, b) => (Math.abs(b.yards - d) < Math.abs(a.yards - d) ? b : a));
    }
    if (c) { s.club = c.label; s.clubMake = c.model || undefined; s.clubCat = c.cat || undefined; s.clubId = c.id || undefined; s.clubAuto = true; }
    else if (s.clubAuto) { s.club = undefined; s.clubMake = undefined; s.clubCat = undefined; s.clubId = undefined; s.clubAuto = false; }
  }

  // Taps (lie chips, add/remove shot) redraw the hole. Typing a distance must NOT redraw, or the phone
  // keyboard would close after every digit, so it only updates the bits that depend on it.
  // the next shot appears as soon as the one before it is complete (without redrawing, so the keyboard stays up)
  function revealNext() {
    const focus = strokes.findIndex((x) => x.open || !isComplete(x)); // (update 1239: not while you're still on the shot before it)
    holeBox.querySelectorAll(".shot-card.shot-later").forEach((c) => { if (focus < 0 || Number(c.dataset.i) <= focus) { c.hidden = false; c.classList.remove("shot-later"); } });
  }
  function changed(redraw = true, anchor = null) {
    queueMicrotask(revealNext);
    chain();
    if (redraw) drawHole(anchor); else { refreshDerived(); syncClubs(); }
    if (!canEdit()) return;
    status.textContent = "Saving\u2026";
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 600);
  }
  const missNum = (v) => (v === "" || v == null || !Number.isFinite(Number(v)) || !Number(v) ? null : Math.round(Number(v) * 10) / 10);
  const cleanStrokes = () => strokes.map(({ startLie, startDist, endLie, endDist, manualStart, club, clubMake, clubCat, clubId, missLong, missOff, teeMiss, said }) => ({
    ...(said && !endLie ? { said: true } : {}), /* (update 1449) a shot told to Cal without its finish yet: kept for the next thing said */
    ...(club ? { club } : {}), ...(club && clubMake ? { clubMake } : {}), ...(club && clubCat ? { clubCat } : {}), ...(club && clubId ? { clubId } : {}),
    startLie, startDist: startDist === "" || startDist === null ? null : Number(startDist), endLie,
    endDist: endLie === "Holed" ? 0 : endDist === "" || endDist === null || endDist === undefined ? null : Number(endDist),
    ...(manualStart ? { manualStart: true } : {}),
    // (update 274) the miss, optional: long (+) / short (−) and offline right (+) / left (−), in the "distance left" unit
    ...(endLie !== "Holed" && missNum(missLong) != null ? { missLong: missNum(missLong) } : {}),
    ...(endLie !== "Holed" && missNum(missOff) != null ? { missOff: missNum(missOff) } : {}),
    ...((teeMiss === "Left" || teeMiss === "Right") && endLie && endLie !== "Fairway" && endLie !== "Holed" ? { teeMiss } : {}), // (update 1463) a drive that missed the fairway: which side
  }));
  async function save() {
    const h = hole();
    const clean = cleanStrokes();
    // With no signal the save is kept on this phone and sent when the signal is back; the screen carries on.
    const write = saveHole(playerKey, roundId, h.n, clean);
    if (clean.some((x) => x.endLie === "Holed")) calNudge(); // (update 957: a hole finished by hand)
    await settle(write);
  }
  const OFFLINE_MSG = "Saved on this phone \u00b7 will sync";
  async function settle(write) {
    try {
      if (navigator.onLine === false) { write.catch(() => {}); status.textContent = OFFLINE_MSG; return; }
      const ok = await Promise.race([write.then(() => true), new Promise((r) => setTimeout(() => r(false), 4000))]);
      status.textContent = ok ? "Saved \u2713" : OFFLINE_MSG;
    } catch (err) {
      console.error(err);
      status.textContent = "Not saved \u2014 check your connection";
    } finally { saveTimer = null; }
  }
  async function flushSave() { if (saveTimer) { clearTimeout(saveTimer); await save(); } }

  async function go(i) {
    await flushSave();
    const y = window.scrollY;
    holeIdx = i;
    if (i >= 0) markHole(roundId, round?.holes?.[i]?.n); // (update 1446: the hole on screen is the one Cal fills)
    loadHole();
    draw();
    window.scrollTo(0, y);
    // Stay put, unless the new hole's title would be above the screen: then bring just that into view.
    const title = main.querySelector(".hole-title, .round-summary");
    if (title && title.getBoundingClientRect().top < 0) window.scrollTo(0, window.scrollY + title.getBoundingClientRect().top - 12);
  }

  /* ---------- layout ---------- */
  const strip = el("nav", { class: "hole-strip", "aria-label": "Holes" });
  const holeBox = el("div", { class: "hole-box" });
  // (update 1321) the hole's picture beside the shots (courses with strategy maps): the heatmap and Cal's targets for the shot you're on
  const miniBox = el("div", { class: "hole-mini-box", hidden: true });
  let miniKey = null, miniTok = 0;
  function drawMini() {
    const h = hole(); if (!h || !round?.course) return;
    const f = quickNow() ? 0 : strokes.findIndex((x) => x.open || !isComplete(x)), shot = quickNow() ? 1 : (f < 0 ? strokes.length : f + 1);
    const tgt = round.type === "practice" && round.targets !== false; // (update 1326: Optimal Targets, practice rounds only)
    const k = `${round.course}|${h.n}|${h.par}|${tgt}`; // (update 1322: the same picture for every shot) if (k === miniKey) return; miniKey = k;
    const tok = ++miniTok;
    import("../holeMini.js").then((m) => m.holeMini({ course: round.course, n: h.n, par: h.par, shot, targets: tgt, width: window.matchMedia("(max-width: 640px)").matches ? 220 : Math.max(120, Math.min(200, (miniBox.parentElement?.clientWidth || 600) * 0.32)) })) // (update 1322: under the shots on a phone)
      .then((node) => { if (tok !== miniTok) return;
        // (update 1326) a practice round: Optimal Targets on or off, here too
        if (node && round.type === "practice" && canEdit()) { const sw = el("button", { type: "button", class: `hole-mini-tgt${tgt ? " on" : ""}`, "aria-pressed": String(tgt) }, [el("span", {}, "Optimal Targets"), el("b", {}, tgt ? "On" : "Off")]);
          sw.addEventListener("click", () => { round.targets = !tgt; miniKey = null; drawMini(); updateRound(playerKey, roundId, { targets: round.targets }).catch((err) => console.warn("targets", err)); });
          node.prepend(sw); } miniBox.hidden = !node; miniBox.parentElement?.classList.toggle("has-mini", !!node); main.querySelector(".ra")?.classList.toggle("has-mini", !!node); mount(miniBox, node); })
      .catch((err) => { console.warn("hole map", err); if (tok !== miniTok) return; miniKey = null; /* (tried again next time) */
        miniBox.hidden = false; miniBox.parentElement?.classList.add("has-mini"); mount(miniBox, el("p", { class: "hole-mini-why" }, `The hole picture couldn\u2019t load (${err?.code || err?.message || err || "no signal?"}).`)); });
  }
  const bar = el("div", { class: "entry-bar entry-nav" });

  const scoreLine = el("span");
  function updateScore() {
    const { score, thru } = roundTotals(round);
    mount(scoreLine, [el("strong", {}, thru ? toPar(score - parThru(round)) : "E"),
      el("span", { class: "muted" }, thru === round.holes.length ? ` \u00b7 ${score} total` : ` \u00b7 thru ${thru}`)]);
  }
  function draw() {
    updateScore();
    const head = el("header", { class: "round-head ra-top" }, [
      el("div", { class: "ra-topline" }, [el("a", { href: "#/entry", class: "ra-back", "aria-label": "Back to Enter New Round" }, "\u2190"), el("h1", {}, round.course || "Round"), el("p", { class: "round-score" }, [scoreLine, " ", status])]),
      el("p", { class: "muted" }, [round.tour || (round.type === "practice" ? "Practice" : ""), round.tournament ? ` \u00b7 ${round.tournament}` : "", ` \u00b7 ${round.date}`, round.location ? ` \u00b7 ${round.location}` : "", round.tees ? ` \u00b7 ${round.tees} tees` : ""].join("")),
      canEdit() ? null : el("p", { class: "muted small" }, `Entered by ${round.ownerName || "someone else"} \u2014 view only.`),
    ]);
    if (holeIdx < 0) { mount(main, [head, summary()]); return; }
    mount(main, el("div", { class: `ra${miniBox.hidden ? "" : " has-mini"}` }, [head, canEdit() && round.status !== "complete" ? calTipCard(roundId) : null, strip, el("div", { class: `ra-holewrap${miniBox.hidden ? "" : " has-mini"}` }, [holeBox, miniBox]), bar, el("div", { class: "ra-pad", "aria-hidden": "true" })])); // (update 1236: ra-pad, room to scroll) (update 957: the caddie tip) (update 1233: one narrow column)
    drawStrip(); drawHole(); drawBar();
  }

  function drawStrip() {
    let running = 0; // score to par through each hole (finished holes only)
    mount(strip, [...round.holes.map((h, i) => {
      const hs = i === holeIdx && !quickNow() ? holeScore(strokes) : roundHoleScore(round, h);
      const diff = hs.done ? hs.strokes - h.par : null;
      if (hs.done) running += diff;
      // Outline: grey par, green birdie, lime eagle or better, orange bogey, red double bogey or worse.
      const tone = !hs.done ? "" : diff <= -2 ? " eagle" : diff === -1 ? " birdie" : diff === 0 ? " par" : diff === 1 ? " bogey" : " double";
      const b = el("button", { type: "button", class: "hole-chip" + (i === holeIdx ? " on" : "") + (hs.done ? " done" : "") + tone,
        "aria-current": i === holeIdx ? "step" : null, "aria-label": hs.done ? `Hole ${h.n}: ${scoreName(diff)}, ${toPar(running)} through ${h.n}` : `Hole ${h.n}` }, [
        el("span", { class: "hc-n" }, String(h.n)),
        el("small", { class: "hc-res" }, hs.done ? shortScore(diff) : "\u00a0"),
        el("small", { class: "hc-tot" }, hs.done ? toPar(running) : "\u00a0"),
      ]);
      b.addEventListener("click", () => go(i));
      return b;
    }), (() => { const b = el("button", { type: "button", class: "hole-chip sum" }, [el("span", {}, "\u2211"), el("small", {}, "card")]); b.addEventListener("click", () => go(-1)); return b; })()]);
    requestAnimationFrame(() => {
      const on = strip.querySelector(".hole-chip.on");
      if (on) strip.scrollLeft = on.offsetLeft - strip.clientWidth / 2 + on.offsetWidth / 2; // sideways only, never the page
    });
  }

  // Redraw the hole without moving the screen: the shot you're working on (anchor) stays exactly where it
  // was, and the box you were typing in keeps focus.
  /* ---------------- Quick mode: score, putts, fairway, green in regulation ---------------- */
  const detailHoles = new Set(); // holes you've opened up for full shot detail
  /* (update 1498) only a scores-only round shows the score / putts box: on a full-shots round a score Cal saved shows in the
     hole's title and the shots stay open to enter (it was switching that hole to the old box) */
  /* (update 1499) Quick mode is gone (the new-round form only makes full-shots rounds): an old scores-only round opens on the
     shots too, its saved scores in each hole's title */
  const quickNow = () => false; void detailHoles;
  let quickTimer = null, quickFlush = null; // (update 957: Cal saves what's waiting first)
  function quickBox() {
    const h = hole(), ro = !canEdit();
    const q = { score: "", putts: "", fwy: null, gir: null, ...(round.quick?.[key(h)] || {}) };
    const autoGir = () => (q.score !== "" && q.putts !== "" ? Number(q.score) - Number(q.putts) <= h.par - 2 : null);
    const save = () => {
      round.quick = { ...(round.quick || {}), [key(h)]: { ...q } };
      drawStrip(); updateScore();
      if (ro) return;
      status.textContent = "Saving\u2026";
      clearTimeout(quickTimer);
      quickFlush = () => { quickTimer = null; quickFlush = null; if (q.score !== "") calNudge(); return settle(saveQuickHole(playerKey, roundId, h.n, { score: q.score === "" ? null : Number(q.score), putts: q.putts === "" ? null : Number(q.putts), fwy: q.fwy, gir: q.gir })); };
      quickTimer = setTimeout(() => quickFlush?.(), 400);
    };
    const stepper = (label, field, min, max, start) => {
      const val = el("span", { class: "qk-val" }, q[field] === "" || q[field] == null ? "\u2013" : String(q[field]));
      const set = (v) => { q[field] = v; if (field !== "gir" && q.girAuto !== false) q.gir = autoGir(); save(); drawHole(); };
      const minus = el("button", { type: "button", class: "qk-step", "aria-label": `${label}: one less`, disabled: ro }, "\u2212");
      const plus = el("button", { type: "button", class: "qk-step", "aria-label": `${label}: one more`, disabled: ro }, "+");
      minus.addEventListener("click", () => set(Math.max(min, (q[field] === "" || q[field] == null ? start : Number(q[field])) - (q[field] === "" || q[field] == null ? 0 : 1))));
      plus.addEventListener("click", () => set(Math.min(max, (q[field] === "" || q[field] == null ? start : Number(q[field]) + 1))));
      return el("div", { class: "qk-row" }, [el("span", { class: "qk-label" }, label), el("div", { class: "qk-stepper" }, [minus, val, plus])]);
    };
    const choice = (label, field, opts) => el("div", { class: "qk-row" }, [el("span", { class: "qk-label" }, label), el("div", { class: "seg qk-seg" }, opts.map(([v, l]) => {
      const b = el("button", { type: "button", class: `seg-btn${q[field] === v ? " on" : ""}`, disabled: ro }, l);
      b.addEventListener("click", () => { q[field] = q[field] === v ? null : v; if (field === "gir") q.girAuto = false; save(); drawHole(); });
      return b;
    }))]);
    const box = el("div", { class: "quick-box" });
    const redraw = () => {
      if (q.girAuto !== false && q.gir == null) q.gir = autoGir();
      mount(box, [
        stepper("Score", "score", 1, 15, h.par),
        stepper("Putts", "putts", 0, 8, 2),
        h.par >= 4 ? choice("Fairway", "fwy", [[true, "Hit"], [false, "Missed"]]) : el("div", { class: "qk-row muted small" }, [el("span", { class: "qk-label" }, "Fairway"), "Par 3: no fairway"]),
        choice("Green in regulation", "gir", [[true, "Yes"], [false, "No"]]),
        el("p", { class: "muted small qk-note" }, "Green in regulation fills itself in from score and putts; tap to change it."),
      ]);
    };
    redraw();
    const more = ro ? null : el("button", { type: "button", class: "link qk-more" }, "\uFF0B Add shot detail for this hole");
    more?.addEventListener("click", () => { detailHoles.add(h.n); loadHole(); drawHole(); });
    return [box, more];
  }

  function drawHole(anchor = null) {
    const h = hole();
    drawMini();
    const ro = !canEdit();
    if (quickNow()) {
      const q = round.quick?.[key(h)];
      const qs = roundHoleScore(round, h);
      holeBox.style.minHeight = "";
      mount(holeBox, [
        el("div", { class: "hole-title" }, [
          el("h2", {}, `Hole ${h.n}`),
          el("p", {}, [`Par ${h.par}`, h.yards ? ` \u00b7 ${h.yards} yds` : "", h.hcp ? ` \u00b7 Hcp ${h.hcp}` : ""].join("")),
          qs.done ? el("p", { class: "hole-result" }, `${qs.strokes} \u00b7 ${scoreName(qs.strokes - h.par)}`) : null,
        ]),
        ...quickBox(),
      ]);
      return;
    }
    if (!ro) ensureNext();
    const hs = holeScore(strokes);
    const anchorEl = anchor !== null ? holeBox.querySelector(`[data-i="${anchor}"]`) : null;
    const before = anchorEl ? anchorEl.getBoundingClientRect().top : null;
    const y = window.scrollY;
    const act = document.activeElement;
    const actCard = act?.closest?.("[data-i]")?.dataset.i, actRole = act?.dataset?.role;
    holeBox.style.minHeight = `${holeBox.offsetHeight}px`;
    mount(holeBox, [
      el("div", { class: "hole-title ra-title" }, [
        el("div", { class: "ra-tt" }, [el("h2", {}, `Hole ${h.n}`), el("p", {}, [`Par ${h.par}`, h.yards ? ` \u00b7 ${h.yards} yds` : "", h.hcp ? ` \u00b7 Hcp ${h.hcp}` : ""].join(""))]),
        (() => { const t = hs.done ? hs : strokes.some((x) => !blankOf(x)) ? null : roundHoleScore(round, h, []); return t?.done ? el("p", { class: "hole-result" }, `${t.strokes} \u00b7 ${scoreName(t.strokes - h.par)}`) : null; })(),
        ro ? null : calTalks() ? calMic() : voiceToggle(),
      ]),
      ro || calTalks() ? (calNote ? el("p", { class: "voice-start cal-talk-note", role: "status" }, calNote) : null) : !voiceOpen ? null : voiceBox(),
      // one shot at a time: finished shots fold into bands, the shot you're on is open, and untouched
      // shots after it stay out of the way until you get there
      ...(() => {
        const focus = strokes.findIndex((x) => x.open || !isComplete(x)); // (update 1236) the shot you're on: still open, or not finished; the next one shows once you tap Next shot
        const untouched = (x) => !x.endLie && (x.endDist === "" || x.endDist == null) && (!x.club || x.clubAuto) && !x.manualStart; // (update 1239: a suggested club isn't a start)
        return strokes.map((x, i) => {
          const c = strokeCard(x, i, ro);
          if (focus >= 0 && i > focus && untouched(x)) { c.hidden = true; c.classList.add("shot-later"); } // shown when you get there
          return c;
        });
      })(),
      ro ? null : el("div", { class: "shot-tools" }, [
        /* (update 1239: no Add a shot: Next shot on the last shot makes the next one) */
        /* (update 1309) removes the last shot played (not the empty one waiting for the next); an empty next shot comes back */
        strokes.some((x, i) => i > 0 && !blankOf(x)) ? (() => { const b = el("button", { type: "button", class: "link danger" }, "Remove last shot"); b.addEventListener("click", () => {
          while (strokes.length > 1 && blankOf(strokes.at(-1))) strokes.pop();
          if (strokes.length > 1) strokes.pop();
          changed(); }); return b; })() : null,
        resetHoleBtn(), // (update 1233: here, with the other hole tools)
      ]),
    ]);
    const after = anchor !== null ? holeBox.querySelector(`[data-i="${anchor}"]`) : null;
    if (before !== null && after) window.scrollTo(0, y + after.getBoundingClientRect().top - before);
    else window.scrollTo(0, y);
    if (actRole && actCard !== undefined) holeBox.querySelector(`[data-i="${actCard}"] input[data-role="${actRole}"]`)?.focus({ preventScroll: true });
    // If the hole got shorter (shots folded), keep just enough room below that the page can't snap upward.
    /* (update 1236) the room goes under the hole arrows, and only as much as the page needs to stay where it is (it was a gap above them) */
    requestAnimationFrame(() => {
      const pad = holeBox.parentElement?.querySelector(":scope > .ra-pad"); const sy = window.scrollY;
      if (pad) pad.style.height = `${holeBox.offsetHeight}px`;
      holeBox.style.minHeight = "";
      if (pad) { pad.style.height = "0px"; const need = sy + window.innerHeight - document.documentElement.scrollHeight; pad.style.height = `${Math.max(0, Math.ceil(need))}px`; }
      if (window.scrollY !== sy) window.scrollTo(0, sy);
    });
    drawStrip();
  }

  // Fold finished shots (other than the one being worked on) into bands, in place, so the shot you're
  // on doesn't move and its keyboard stays open.
  function collapseOthers(i) {
    const keep = holeBox.querySelector(`[data-i="${i}"]`);
    const before = keep ? keep.getBoundingClientRect().top : null;
    let changedAny = false;
    strokes.forEach((x, j) => {
      if (j === i || !x.open || !isComplete(x)) return;
      x.open = false; changedAny = true;
      holeBox.querySelector(`[data-i="${j}"]`)?.replaceWith(strokeCard(x, j, !canEdit()));
    });
    if (changedAny && keep && before !== null) window.scrollBy(0, keep.getBoundingClientRect().top - before);
  }

  function refreshDerived() {
    holeBox.querySelectorAll(".shot-band").forEach((band) => {
      const j = Number(band.dataset.i);
      if (strokes[j]) band.replaceWith(strokeCard(strokes[j], j, !canEdit()));
    });
    holeBox.querySelectorAll(".shot-card").forEach((card) => {
      const s = strokes[Number(card.dataset.i)];
      if (!s) return;
      const start = card.querySelector('input[data-role="start"]');
      if (start && document.activeElement !== start && String(start.value) !== String(s.startDist ?? "")) start.value = s.startDist ?? "";
      card.querySelector(".from-chips")?.querySelectorAll(".chip").forEach((c) => { // (update 1233: the From chips, when open)
        const on = c.textContent === s.startLie;
        c.classList.toggle("on", on); c.setAttribute("aria-checked", on ? "true" : "false");
      });
      const u0 = card.querySelector(".ra-from .unit"); if (u0) u0.textContent = unitFor(s.startLie);
      const ft = card.querySelector(".ra-from-txt"); if (ft && s.startLie && s.startDist !== "" && s.startDist != null) ft.textContent = `${s.startLie} \u00b7 ${s.startDist} ${unitFor(s.startLie)}`;
      const sg = strokesGained(s);
      const tag = card.querySelector(".shot-sg"); if (!tag) return;
      tag.textContent = sg === null ? "" : `${fmtSG(sg)} SG`;
      tag.style.color = sg === null ? "" : sgColor(sg);
    });
    holeBox.querySelectorAll(".shot-card").forEach((card) => {
      const s = strokes[Number(card.dataset.i)];
      const done = card.querySelector(".done-shot");
      if (s && done) done.disabled = !isComplete(s);
    });
    const hs = holeScore(strokes), h = hole();
    const res = holeBox.querySelector(".hole-result");
    if (res && hs.done) res.textContent = `${hs.strokes} \u00b7 ${scoreName(hs.strokes - h.par)}`;
  }

  // Voice input: say how the hole went; it's written down (your phone's speech recognition, or your
  // keyboard's 🎤 / typing where that isn't available), turned into shots, and fills the hole when you tap Fill in.
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  let voiceOpen = false, voiceText = "", listening = null, hearing = false;
  /* (update 1445) iPhone: Safari's own speech recognition goes deaf after its first use (WebKit 321436: on, but hearing
     nothing), so here, as in Cal, the phone records what you say and a free speech model on the phone writes it down
     (listen.js). Nothing is sent anywhere. The words show once you tap Stop. */
  const ON_IPHONE = isIOS() && !!navigator.mediaDevices?.getUserMedia && !!window.MediaRecorder;
  const canSpeak = () => ON_IPHONE || !!SpeechRec;
  // each finished phrase (you paused) becomes a sentence; of the recognizer's guesses, the most golf-like is kept
  const sentence = (t) => { const x = golfFix(String(t).trim()); return x ? `${x[0].toUpperCase()}${x.slice(1)}${/[.!?]$/.test(x) ? "" : "."}` : ""; };
  // Voice input fills from the first shot that isn't done (folded) yet.
  const voiceStart = () => { const i = strokes.findIndex((s) => s.open !== false || !isComplete(s)); return i < 0 ? strokes.length : i; };
  /* (update 1446) the hole's mic is Cal's: tap, say how the hole went (or the score), tap again; what you said goes to Cal, as
     holding Cal does, and Cal puts it on this hole (the hole on screen is the one Cal fills: caddie.js markHole). Your own round,
     with Cal on: the hole's own Voice input box (below) stays for everyone else. */
  let calTalk = null, calNote = "";
  const calTalks = () => !!round && round.ownerUid === state.user.uid && calAllowed() && canListen();
  const setNote = (t) => { calNote = t; if (main.isConnected && round && holeIdx >= 0) drawHole(); };
  function calMic() {
    const on = !!calTalk;
    const btn = el("button", { type: "button", class: "ra-mic" + (on ? " on" : ""), "aria-pressed": on ? "true" : "false", "aria-label": on ? "Stop and send to Cal" : "Tell Cal how the hole went", title: on ? "Tap when you\u2019re done" : "Tell Cal how the hole went" }, micIcon());
    btn.addEventListener("click", () => { if (calTalk) endCalTalk(); else startCalTalk(); });
    return btn;
  }
  function startCalTalk() { // (straight from the tap: iPhone only opens the microphone from one)
    if (calNote.startsWith("Getting")) return;
    const t = { L: null };
    t.L = listener({
      onText: (x) => { if (calTalk === t && x) setNote(`\u201c${x}\u201d`); },
      onLive: () => { if (calTalk === t && !calNote.startsWith("\u201c")) setNote("Listening\u2026 say how the hole went, then tap the mic"); },
      onCut: (why) => { if (calTalk !== t) return; calTalk = null; setNote(""); flash(`The microphone stopped (${why}). Try again.`, "error"); },
      onBlocked: () => { if (calTalk !== t) return; calTalk = null; setNote(""); flash("Allow the microphone for this site to talk to Cal.", "error"); },
      onPause: (x) => { if (calTalk !== t) return; calTalk = null; toCal(x); }, // (a pause that ends it: what was said goes)
    });
    try { t.L.start(); } catch (err) { console.error(err); flash("The microphone couldn\u2019t start. Try again.", "error"); return; }
    calTalk = t; setNote("Starting the microphone\u2026");
  }
  async function endCalTalk(send = true) {
    const t = calTalk; calTalk = null; if (!t) return;
    if (!send) { t.L.cancel(); setNote(""); return; }
    setNote("Getting your words\u2026");
    const prog = (e) => { if (e.detail?.pct != null && calNote.startsWith("Getting")) setNote(`Getting the speech model (first time only): ${e.detail.pct}%`); };
    window.addEventListener("voice-model", prog);
    let words = ""; try { words = await t.L.stop(); } catch (err) { console.error(err); }
    window.removeEventListener("voice-model", prog);
    toCal(words);
  }
  async function toCal(text) {
    text = String(text || "").trim();
    if (!text) { setNote(""); flash(`I didn\u2019t catch that (${whyNothing()}). Try again.`, "error"); return; }
    setNote(`\u201c${text}\u201d`); setTimeout(() => { if (calNote === `\u201c${text}\u201d`) setNote(""); }, 2500);
    await flushSave().catch(() => {}); // (what's typed here saved first)
    const n = round && holeIdx >= 0 ? round.holes[holeIdx]?.n : null;
    if (n) markHole(roundId, n); // (this hole)
    import("../callie.js").then((m) => m.askHeld(text, { hole: n, shotsOnly: true })).catch((err) => console.error(err)); /* (update 1448) told which hole: the one on screen */
  }
  /* (update 1233) Voice input: a round mic button beside the hole's name */
  function voiceToggle() {
    const btn = el("button", { type: "button", class: "ra-mic" + (voiceOpen ? " on" : ""), "aria-expanded": voiceOpen ? "true" : "false", "aria-label": "Voice input", title: "Voice input: say how the hole went" }, micIcon());
    btn.addEventListener("click", () => { voiceOpen = !voiceOpen; if (!voiceOpen) stopListening(false); drawHole(); if (voiceOpen && canSpeak() && !voiceText) startListening(); });
    return btn;
  }
  /* (update 1458) delete one shot (the × on each shot): the shots after it close up, and the next one starts where the
     shot before it finished (unless you set its start yourself); the first shot gone, the next one starts on the tee */
  function deleteShot(i) {
    const x = strokes[i]; if (!x) return;
    const n = hole().n;
    if (!blankOf(x) && !confirmAction(`Delete shot ${i + 1} on hole ${n}?`)) return;
    strokes.splice(i, 1);
    if (i === 0 && strokes[0]) { const h = hole(); strokes[0].startLie = "Tee box"; strokes[0].startDist = h.yards ?? ""; strokes[0].manualStart = false; }
    if (strokes.length && !strokes.some((y) => y.open || !isComplete(y)) && strokes.at(-1).endLie !== "Holed") strokes.at(-1).open = false; // a new empty shot follows (ensureNext)
    changed(true, Math.max(0, Math.min(i, strokes.length - 1)));
    flash(`Shot ${i + 1} deleted.`, "ok");
  }
  const delShotBtn = (i) => { const b = el("button", { type: "button", class: "shot-del", "aria-label": `Delete shot ${i + 1}`, title: `Delete shot ${i + 1}` }, "\u00D7"); b.addEventListener("click", (e) => { e.stopPropagation(); deleteShot(i); }); return b; };
  // Reset hole: start this hole over (asks first)
  function resetHoleBtn() {
    const reset = el("button", { type: "button", class: "link danger reset-hole" }, "Reset hole");
    reset.addEventListener("click", () => {
      if (!confirmAction(`Clear every shot on hole ${hole().n} and start it again?`)) return;
      const h = hole();
      strokes = Array.from({ length: h.par }, () => ({ ...blankStroke(), open: true }));
      strokes[0].startLie = "Tee box"; strokes[0].startDist = h.yards ?? "";
      markHole(roundId, h.n); /* (update 1447) a hole started again is the one you're on: Cal had moved on past it (holes 10 and 11 reset, Cal still filling 12) */
      voiceOpen = false; voiceText = ""; stopListening(false);
      changed(true);
      flash(`Hole ${h.n} cleared.`, "ok");
    });
    return reset;
  }
  function voiceBox() {
    const text = el("textarea", { class: "voice-text", rows: 4, placeholder: "e.g. Driver to the fairway, 180 left. 6 iron on the green, 15 feet. Missed the putt, 3 feet left, then made it.", "aria-label": "What happened on this hole" }, voiceText);
    text.value = voiceText;
    const preview = el("ol", { class: "voice-preview" });
    const notes = el("p", { class: "muted small voice-notes" });
    const showParse = () => {
      const r = parseShots(text.value, { bag });
      const unit = (lie) => (lie === "Green" ? "ft" : "yds");
      mount(preview, r.shots.map((p) => el("li", {}, [
        el("strong", {}, p.club || p.saidClub || "Shot"), " \u2192 ",
        p.endLie === "Holed" ? "In the hole" : `${p.endLie || "?"}${p.endDist != null ? `, ${p.endDist} ${unit(p.endLie)} left` : ""}`,
      ])));
      notes.textContent = r.notes.join(" ");
      fill.disabled = !r.shots.length;
      return r;
    };
    text.addEventListener("input", () => { voiceText = text.value; showParse(); });
    const mic = canSpeak() ? el("button", { type: "button", class: "btn ghost voice-mic" + (listening ? " on" : ""), disabled: !!hearing }, listening ? "\u25A0 Stop" : [micIcon(), el("span", {}, "Speak")]) : null;
    mic?.addEventListener("click", () => { if (listening) stopListening(); else startListening(); });
    const fill = el("button", { type: "button", class: "btn" }, "Fill in the hole");
    fill.addEventListener("click", () => applyVoice(showParse()));
    const cancel = el("button", { type: "button", class: "link" }, "Close");
    cancel.addEventListener("click", () => { voiceOpen = false; stopListening(false); drawHole(); });
    const box = el("div", { class: "voice open" }, [
      el("p", { class: "muted small" }, canSpeak() ? (hearing ? (hearing === true ? "Getting your words\u2026" : hearing) : listening ? (ON_IPHONE ? "Listening\u2026 say how the hole went, then tap Stop (up to 30 seconds). Your words appear once you stop." : "Listening\u2026 say how the hole went, then tap Stop. No need to say \u201cperiod\u201d: each new club or putt starts a new shot.") : "Tap Speak and say how the hole went, or type it.") : "Type how the hole went, or use your keyboard\u2019s \uD83C\uDF99 to dictate."),
      el("p", { class: "voice-start" }, `Starting at Shot ${voiceStart() + 1}`),
      text, el("div", { class: "voice-actions" }, [mic, fill, cancel]), preview, notes,
    ]);
    queueMicrotask(showParse);
    return box;
  }
  // A red round microphone icon (for Voice input / Speak)
  function micIcon() {
    const span = el("span", { class: "mic-icon", "aria-hidden": "true" });
    span.innerHTML = '<svg viewBox="0 0 40 40" width="22" height="22"><circle cx="20" cy="20" r="20" fill="#e5252a"/><rect x="15.5" y="7.5" width="9" height="16" rx="4.5" fill="#fff"/><path d="M12 19.5a8 8 0 0 0 16 0" fill="none" stroke="#fff" stroke-width="2"/><line x1="20" y1="27.5" x2="20" y2="31.5" stroke="#fff" stroke-width="2"/><line x1="15.5" y1="32" x2="24.5" y2="32" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>';
    return span;
  }
  function startListening() {
    if (ON_IPHONE) { startRecording(); return; }
    if (!SpeechRec || listening) return;
    try { window.dispatchEvent(new CustomEvent("mic-claim", { detail: "entry" })); } catch { /* */ } // (update 1309: Cal lets go of the microphone)
    const rec = new SpeechRec();
    rec.lang = navigator.language || "en-US"; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 5;
    const before = voiceText ? `${voiceText.trim().replace(/[.!?]?$/, ".")} ` : "";
    // each finished phrase (you paused) becomes a sentence; of the recognizer's guesses, keep the most golf-like
    rec.onresult = (e) => {
      const parts = [];
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        let best = r[0];
        for (let j = 1; j < r.length; j++) if (golfScore(r[j].transcript) > golfScore(best.transcript)) best = r[j];
        parts.push(r.isFinal ? sentence(best.transcript) : golfFix(best.transcript.trim()));
      }
      voiceText = before + parts.filter(Boolean).join(" ");
      const ta = holeBox.querySelector(".voice-text");
      if (ta) { ta.value = voiceText; ta.dispatchEvent(new Event("input")); }
    };
    rec.onend = () => { listening = null; if (voiceOpen) drawHole(); };
    rec.onerror = (e) => { listening = null; flash(e.error === "not-allowed" ? "Allow the microphone for this site to use voice input (or type it instead)." : "Voice input stopped. Try again, or type it.", "error"); if (voiceOpen) drawHole(); };
    try { rec.start(); listening = rec; } catch { listening = null; }
    if (voiceOpen) drawHole();
  }
  /* (update 1445) iPhone: recorded, then written down on the phone (listen.js), as Cal does */
  function startRecording() {
    if (listening || hearing) return;
    const before = voiceText ? `${voiceText.trim().replace(/[.!?]?$/, ".")} ` : "";
    const L = listener({
      onBlocked: () => { if (listening !== L) return; listening = null; flash("Allow the microphone for this site to use voice input (or type it instead).", "error"); if (voiceOpen) drawHole(); },
      onCut: (why) => { if (listening !== L) return; listening = null; flash(`The microphone stopped (${why}). Try again, or type it.`, "error"); if (voiceOpen) drawHole(); },
    });
    try { L.start(); } catch (err) { console.error(err); flash("The microphone couldn\u2019t start. Try again, or type it.", "error"); return; } // (in the touch: no await before it)
    listening = L; L.before = before;
    if (voiceOpen) drawHole();
  }
  async function finishRecording(L) {
    hearing = true; if (voiceOpen) drawHole();
    const prog = (e) => { if (e.detail?.pct != null && hearing) { hearing = `Getting the speech model (first time only): ${e.detail.pct}%`; if (voiceOpen) drawHole(); } };
    window.addEventListener("voice-model", prog);
    let t = ""; try { t = await L.stop(); } catch (err) { console.error(err); }
    window.removeEventListener("voice-model", prog); hearing = false;
    if (t) {
      voiceText = L.before + sentence(t);
      if (!main.isConnected) return;
      if (voiceOpen) drawHole();
      const ta = holeBox.querySelector(".voice-text"); if (ta) { ta.value = voiceText; ta.dispatchEvent(new Event("input")); }
    } else { flash(`Nothing heard (${whyNothing()}). Try again, or type it.`, "error"); if (voiceOpen) drawHole(); }
  }
  function stopListening(keep = true) { const r = listening; listening = null;
    if (r && !(r instanceof EventTarget)) { if (keep) finishRecording(r); else r.cancel(); return; } // (iPhone: the recording written down now; Close or Reset: thrown away)
    try { r?.stop(); } catch { /* already stopped */ }
    // (update 1309) one that never says it ended would keep the microphone from Cal: let go of it for good
    if (r) setTimeout(() => { try { r.onend = r.onerror = r.onresult = null; r.abort(); } catch { /* */ } }, 1500); }
  // (update 1309) Cal is about to listen: Voice input here lets go of the microphone first (it was cutting Cal off)
  const onMicClaim = (e) => { if (window.__calShotPage !== calTok) { window.removeEventListener("mic-claim", onMicClaim); return; }
    if (e.detail !== "cal" || !listening) return; const r = listening; listening = null;
    if (!(r instanceof EventTarget)) { r.cancel(); if (voiceOpen) drawHole(); return; } // (update 1445: the iPhone recording)
    try { r.onend = r.onerror = r.onresult = null; r.abort(); } catch { /* */ } if (voiceOpen) drawHole(); };
  window.addEventListener("mic-claim", onMicClaim);
  // (update 644) a shot said to Cal ("I just hit a 5 iron to the green, 25 ft left"): the next shot on the hole you're on
  async function takeCalShot() {
    let p = null; try { p = JSON.parse(sessionStorage.getItem("cal.shot") || "null"); } catch { /* */ }
    if (window.__calShotPage !== calTok || !p || p.round !== roundId || Date.now() - p.at > 120000 || !round || holeIdx < 0 || !canEdit()) return;
    try { sessionStorage.removeItem("cal.shot"); } catch { /* */ }
    await bagReady;
    if (!main.isConnected || holeIdx < 0) return;
    const r = parseShots(golfFix(p.text), { bag });
    if (!r.shots.length) { flash("Cal couldn\u2019t make a shot out of that. Add it here instead.", "error"); return; }
    // (update 686) the hole you're on: this one, or the next unfinished one once this one's holed out
    if (holeHoled()) { const nx = round.holes.findIndex((h, i) => i > holeIdx && !roundHoleScore(round, h).done); if (nx >= 0) await go(nx); }
    continueShots(r, `from what you told Cal (hole ${hole().n})`);
  }
  const holeHoled = () => strokes.some((x) => x.endLie === "Holed");
  /* (update 686) told shot by shot, the way you'd talk through a hole:
       "I hit driver to the fairway"                         → shot 1: Driver, tee (the hole's yards) → Fairway
       "I have 150 yards left, I hit 7 iron to the green"    → shot 1 left 150; shot 2: 7 iron, Fairway 150 → Green
       "I have 20 feet left, I missed the putt by 2 feet"    → shot 2 left 20 ft; shot 3: Putter, Green 20 ft → Green 2 ft
       "I made the putt"                                     → shot 4: Putter, Green 2 ft → Holed
     A distance (or lie) said before any club finishes the last shot told; each club said starts the next shot, from where
     the one before finished. Nothing told before it is changed, and there's always an empty shot ready for the next. */
  function continueShots(r, from) {
    // (update 688) a shot counts as told once it has a result (where it finished): a club on its own (suggested, or picked
    // ahead) is a shot still to be told, filled by the next thing said
    const has = (x) => !!(x && x.endLie);
    let k = -1; strokes.forEach((x, i) => { if (has(x)) k = i; });
    const said = [...r.shots];
    // what was said before any club: how the last shot finished
    while (said.length && !said[0].club && !said[0].saidClub && !said[0].newShot && said[0].endLie !== "Holed") {
      const p0 = said.shift();
      if (k < 0) continue; // (nothing to finish yet)
      const last = strokes[k];
      if (p0.endDist != null) last.endDist = p0.endDist;
      if (p0.endLie && (!last.endLie || last.endLie === p0.endLie || p0.endLie === "Green")) last.endLie = p0.endLie;
    }
    const h = hole(), news = said.map((p1) => ({ ...blankStroke(), open: true, endLie: p1.endLie || "", endDist: p1.endDist ?? "",
      ...(p1.club && !p1.catOnly ? { club: p1.club, clubMake: p1.clubMake, clubCat: p1.clubCat, clubPicked: true, clubAuto: false, ...(p1.clubId ? { clubId: p1.clubId } : {}) } : {}),
      ...(p1.catOnly ? { catOnly: p1.catOnly } : {}) })); // (update 1317: "a wedge": the one the distance suggests)
    // "…hit 7 iron from 160": how far the shot before left
    said.forEach((p1, i) => { const prev = i ? news[i - 1] : strokes[k]; if (p1.startDist != null && prev && (prev.endDist === "" || prev.endDist == null)) prev.endDist = p1.startDist; });
    strokes = [...strokes.slice(0, k + 1), ...news];
    if (!strokes.length) strokes = [{ ...blankStroke(), open: true }];
    strokes[0].startLie = strokes[0].startLie || "Tee box"; if (strokes[0].startDist === "" || strokes[0].startDist == null) strokes[0].startDist = h.yards ?? "";
    if (strokes.at(-1)?.endLie !== "Holed") strokes.push({ ...blankStroke(), open: true }); // (ready for the next shot)
    chain();
    strokes.forEach((x) => { x.open = !isComplete(x); });
    if (strokes.at(-1) && !has(strokes.at(-1))) strokes.at(-1).open = true;
    changed(true);
    const n = news.length, first = k + 2;
    flash(n ? `Added shot${n === 1 ? ` ${first}` : `s ${first}\u2013${first + n - 1}`} ${from}.` : `Updated shot ${k + 1} ${from}.`, "ok");
  }
  const onCalShot = () => { if (window.__calShotPage !== calTok) { window.removeEventListener("cal-shot", onCalShot); return; } takeCalShot(); };
  window.addEventListener("cal-shot", onCalShot);
  function applyVoice(r, from = "from what you said") {
    if (!r.shots.length) return;
    const h = hole();
    const start = voiceStart(); // shots before this are done and stay as they are
    const said = r.shots.map((p, i) => ({
      ...blankStroke(), open: true,
      ...(start + i === 0 ? { startLie: "Tee box", startDist: h.yards ?? "" } : {}),
      endLie: p.endLie || "", endDist: p.endDist ?? "",
      ...(p.club ? { club: p.club, clubMake: p.clubMake, clubCat: p.clubCat, ...(p.clubId ? { clubId: p.clubId } : {}) } : {}),
    }));
    // "…hit 7 iron from 160": that's how far the shot before left you
    const all = [...strokes.slice(0, start), ...said];
    r.shots.forEach((p, i) => { const prev = all[start + i - 1]; if (p.startDist != null && prev && (prev.endDist === "" || prev.endDist == null)) prev.endDist = p.startDist; });
    strokes = all;
    chain();
    // finished shots fold; if the ball isn't in the hole yet, the next shot is ready for next time
    strokes.forEach((s, i) => { if (i >= start && isComplete(s)) s.open = false; });
    if (strokes[strokes.length - 1]?.endLie !== "Holed" && strokes.every((s) => s.open === false)) strokes.push({ ...blankStroke(), open: true });
    stopListening(false); voiceOpen = false; voiceText = "";
    changed(true);
    flash(`Filled in shot${said.length === 1 ? ` ${start + 1}` : `s ${start + 1}\u2013${start + said.length}`} ${from}.`, "ok");
  }

  // Club for a shot: your WITB clubs, or a nudge to fill out WITB.
  function clubPicker(s, ro) {
    if (!bag.length) {
      return s.club ? el("p", { class: "club-note" }, s.club)
        : el("p", { class: "muted small club-note" }, ["Add your clubs in ", el("a", { href: "#/witb" }, "WITB")]); /* (update 1219: shorter) */
    }
    // The shot keeps the club, its brand / model and its group, so stats can sort by any of them.
    const inBag = bagIndex(s);
    const sel = el("select", { class: "club-select", "aria-label": "Club", disabled: ro }, [
      el("option", { value: "" }, "\u2014"),
      ...bag.map((c, i) => el("option", { value: String(i), selected: i === inBag }, clubText(c))),
      ...(s.club && inBag < 0 ? [el("option", { value: "kept", selected: true }, s.clubMake ? `${s.club} \u00b7 ${s.clubMake}` : s.club)] : []),
    ]);
    sel.addEventListener("change", () => {
      if (sel.value === "kept") return;
      const c = bag[Number(sel.value)];
      s.club = c?.label || undefined; s.clubMake = c?.model || undefined; s.clubCat = c?.cat || undefined; s.clubId = c?.id || undefined;
      s.clubPicked = true; s.clubAuto = false; // yours: no more suggestions for this shot
      changed(false);
    });
    return sel;
  }

  const teeMissable = (s, i) => i === 0 && s.startLie === "Tee box" && hole().par >= 4 && !!s.endLie && s.endLie !== "Fairway" && s.endLie !== "Holed";
  const teeSide = (s, i) => (teeMissable(s, i) && (s.teeMiss === "Left" || s.teeMiss === "Right") ? s.teeMiss : null);
  function strokeCard(s, i, ro) {
    const sg = strokesGained(s);
    if (!s.open && isComplete(s)) {
      // Narrow summary band; tap to open it again.
      const u1 = unitFor(s.startLie), u2 = unitFor(s.endLie === "Penalty" ? s.startLie : s.endLie);
      const full = `${s.startLie} ${s.startDist} ${u1} \u2192 ${s.endLie === "Holed" ? "Holed" : `${s.endLie} ${s.endDist} ${u2}`}`;
      const short = (l) => SHORT_LIE[l] || l, su = (u) => (u === "yds" ? "y" : "ft");
      const band = el("button", { type: "button", class: "shot-band", "data-i": String(i), "aria-expanded": "false", "aria-label": `Shot ${i + 1}: ${full}. Tap to edit.`, title: full }, [
        el("span", { class: "band-n" }, String(i + 1)),
        el("span", { class: "band-text" }, `${s.club ? `${s.club} \u00b7 ` : ""}${short(s.startLie)} ${s.startDist}${su(u1)} \u2192 ${s.endLie === "Holed" ? "Holed" : `${short(s.endLie)}${teeSide(s, i) ? ` ${teeSide(s, i).toLowerCase()}` : ""} ${s.endDist}${su(u2)}`}`),
        el("span", { class: "band-sg", style: sg === null ? "" : `color:${sgColor(sg)}` }, sg === null ? "" : fmtSG(sg)),
        el("span", { class: "band-edit", "aria-hidden": "true" }, "\u270E"),
      ]);
      band.addEventListener("click", () => { s.open = true; drawHole(i); });
      return ro ? band : el("div", { class: "shot-bandrow", "data-i": String(i) }, [band, delShotBtn(i)]); // (update 1458) its × beside it
    }
    const chips = (lies, value, onPick, label) => el("div", { class: "chips", role: "radiogroup", "aria-label": label }, lies.map((l) => {
      const b = el("button", { type: "button", role: "radio", "aria-checked": value === l ? "true" : "false", class: "chip" + (value === l ? " on" : "") + (l === "Holed" ? " holed" : l === "Penalty" ? " pen" : ""), disabled: ro }, l);
      b.addEventListener("click", () => onPick(l));
      return b;
    }));
    const distInput = (value, unit, onInput, label, role) => {
      const inp = el("input", { type: "number", inputmode: "decimal", min: 0, step: "any", value: value ?? "", placeholder: "0", disabled: ro, "aria-label": label, "data-role": role, enterkeyhint: "next" });
      inp.addEventListener("input", () => onInput(inp.value));
      // "Next" on the phone keyboard jumps to the next distance box.
      inp.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        const all = [...holeBox.querySelectorAll(".dist input:not([disabled])")];
        const nxt = all[all.indexOf(inp) + 1];
        if (nxt) { nxt.focus(); nxt.select?.(); } else inp.blur();
      });
      return el("div", { class: "dist" }, [inp, el("span", { class: "unit" }, unit)]);
    };
    // (update 274) Approach, Around-the-Green and Putting: which way it missed (optional), long/short and offline
    const missRow = (s, i) => {
      if (s.endLie === "Holed" || !s.startLie || categoryOf(s, i, hole().par) === "OTT") return null;
      const u = unitFor(s.endLie === "Penalty" || !s.endLie ? s.startLie : s.endLie);
      const box = (key, label, minus, plus) => {
        const inp = el("input", { type: "text", inputmode: "decimal", value: s[key] ?? "", placeholder: "0", disabled: ro, "aria-label": `Shot ${i + 1} ${label} (${minus} is minus)` });
        const parse = (v) => { const t = String(v).trim().replace(/[\u2212\u2013]/g, "-").replace(",", "."); const m = new RegExp(`^(?:(${plus[0]})|(${minus[0]}))\\s*([\\d.]+)$|^([\\d.]+)\\s*(?:(${plus[0]})|(${minus[0]}))`, "i").exec(t);
          if (m) return (m[1] || m[5] ? 1 : -1) * Number(m[3] || m[4]); return t === "" ? "" : Number(t); };
        // (update 281) the distance left follows from long/short and offline (a² + b² = c²), unless you've typed your own
        const hyp = () => { const a = Number(s.missLong) || 0, b = Number(s.missOff) || 0; return a || b ? Math.round(Math.hypot(a, b) * 10) / 10 : ""; };
        const set = () => {
          const before = hyp(), n = parse(inp.value);
          s[key] = n === "" || Number.isFinite(n) ? n : s[key];
          const after = hyp(), cur = s.endDist === "" || s.endDist == null ? null : Number(s.endDist);
          if (cur == null || (before !== "" && Math.abs(cur - before) < 0.11)) {
            s.endDist = after;
            const endIn = inp.closest(".shot-card")?.querySelector('input[data-role="end"]');
            if (endIn) endIn.value = after === "" ? "" : String(after);
          }
          changed(false);
        };
        inp.addEventListener("input", set);
        const pm = el("button", { type: "button", class: "pr-pm", disabled: ro, "aria-label": `Switch ${plus} / ${minus}`, title: `${plus} (+) or ${minus} (\u2212)` }, "\u00b1");
        pm.addEventListener("click", () => { const n = parse(inp.value); inp.value = Number.isFinite(n) && n ? String(-n) : inp.value.trim().startsWith("-") ? inp.value.trim().slice(1) : `-${inp.value.trim()}`; set(); inp.focus(); });
        return el("label", { class: "miss-field" }, [el("span", { class: "miss-name" }, label), el("span", { class: "miss-in" }, [inp, el("span", { class: "unit" }, u), pm])]);
      };
      return el("div", { class: "miss-row" }, [
        el("p", { class: "shot-label" }, ["Miss ", el("em", {}, "optional")]),
        el("div", { class: "miss-fields" }, [box("missLong", "Long / Short", "Short", "Long"), box("missOff", "Offline", "Left", "Right")]),
        el("p", { class: "muted small miss-tip" }, "Long / Short: minus is short. Offline: minus is left. \u00b1 flips it. The distance left fills in from these."),
      ]);
    };
    const after = strokes.slice(0, i).some((x) => x.endLie === "Holed");
    /* (update 1233) option A: one compact card. Where it was played from is one line (it follows the last shot; tap to change
       it); then the club, where it finished (two rows of three), the distance left and Next shot */
    const startOk = !!(s.startLie && s.startDist !== "" && s.startDist != null);
    const fromOpen = !ro && (!!s.editFrom || !startOk);
    const fromTxt = startOk ? `${s.startLie} \u00b7 ${s.startDist} ${unitFor(s.startLie)}` : "Where was it played from?";
    const fromBtn = el("button", { type: "button", class: "ra-from-btn", "aria-expanded": String(fromOpen), disabled: ro, title: "Change where this shot was played from" }, [
      el("span", { class: "ra-from-l" }, "From"), el("b", { class: "ra-from-txt" }, fromTxt), ro ? null : el("span", { class: "ra-edit", "aria-hidden": "true" }, fromOpen ? "\u25B4" : "\u270E")]);
    fromBtn.addEventListener("click", () => { s.editFrom = !fromOpen; drawHole(i); });
    const fromEd = fromOpen ? el("div", { class: "ra-from" }, [
      el("div", { class: "ra-row" }, [el("span", { class: "ra-l" }, "Distance"), distInput(s.startDist, unitFor(s.startLie), (v) => { s.startDist = v; s.manualStart = i > 0; changed(false); }, `Shot ${i + 1} starting distance`, "start")]),
      chips(LIES, s.startLie, (l) => { s.startLie = l; s.manualStart = i > 0; changed(true, i); }, `Shot ${i + 1} starting lie`)]) : null;
    if (fromEd) fromEd.querySelector(".chips")?.classList.add("from-chips");
    const uE = unitFor(s.endLie === "Penalty" ? s.startLie : s.endLie);
    const left = s.endLie === "Holed" ? el("p", { class: "holed-note" }, "\u26F3 In the hole")
      : el("div", { class: "ra-row ra-left" }, [el("span", { class: "ra-l" }, s.endLie === "Penalty" ? "Dropped, to the pin" : "Left to the pin"), distInput(s.endDist, uE, (v) => { s.endDist = v; changed(false); }, `Shot ${i + 1} distance left`, "end")]);
    const card = el("section", { class: "shot-card ra-card" + (after ? " after-holed" : ""), "data-i": String(i) }, [
      el("div", { class: "ra-head" }, [
        el("h3", {}, `Shot ${i + 1}`),
        el("span", { class: "shot-sg", style: sg === null ? "" : `color:${sgColor(sg)}`, title: "Strokes gained against the scoring-average baseline" }, sg === null ? "" : `${fmtSG(sg)} SG`),
        ro || blankOf(s) ? null : delShotBtn(i), // (update 1458)
      ]),
      after ? el("p", { class: "muted small" }, "This comes after the ball was holed \u2014 remove it if it's extra.") : null,
      fromBtn, fromEd,
      el("label", { class: "ra-club" }, [el("span", { class: "ra-l" }, "Club"), clubPicker(s, ro)]),
      el("div", { class: "ra-end" }, [el("p", { class: "ra-l" }, "Finished"),
        chips(END_LIES, s.endLie, (l) => {
          s.endLie = l;
          if (l === "Holed") { s.endDist = 0; strokes = strokes.slice(0, i + 1); } // holed: any later shots are removed
          else if (s.endDist === 0) s.endDist = "";
          changed(true, i);
        }, `Shot ${i + 1} result`)]),
      /* (update 1463) a tee shot on a par 4 or 5 that missed the fairway: left or right (optional; tap again to clear) */
      teeMissable(s, i) ? el("div", { class: "ra-end ra-side" }, [el("p", { class: "ra-l" }, ["Missed ", el("em", {}, "optional")]),
        chips(["Left", "Right"], s.teeMiss, (l) => { s.teeMiss = s.teeMiss === l ? undefined : l; changed(true, i); }, `Shot ${i + 1} missed left or right`)]) : null,
      left,
      // Next shot (Done) switches on as soon as the shot has a start, a finish and the distance left
      ro ? null : (() => {
        const d = el("button", { type: "button", class: "btn done-shot ra-next", disabled: !isComplete(s), title: "Fill in where it finished first" }, s.endLie === "Holed" ? "Done \u2713" : "Next shot \u2192");
        d.addEventListener("click", () => {
          if (!isComplete(s)) return;
          /* (update 1239) the last shot and not holed: the next shot is made for you (no Add a shot button) */
          if (s.endLie !== "Holed" && i === strokes.length - 1) { strokes.push({ ...blankStroke(), open: true }); chain(); }
          s.open = false; s.editFrom = false; document.activeElement?.blur?.();
          if (i < strokes.length - 1) changed(true, i); else drawHole(i);
          /* (update 1239) then the next shot is scrolled to the top of the screen, under the top bar (after the hole's own scroll fix) */
          requestAnimationFrame(() => requestAnimationFrame(() => {
            const next = holeBox.querySelector(`[data-i="${i + 1}"]`); if (!next) return;
            const rail = document.querySelector(".rail");
            const pinned = rail && ["sticky", "fixed"].includes(getComputedStyle(rail).position) ? Math.max(0, rail.getBoundingClientRect().bottom) : 0;
            const top = Math.max(0, window.scrollY + next.getBoundingClientRect().top - pinned - 8);
            const pad = holeBox.parentElement?.querySelector(":scope > .ra-pad");
            if (pad) { const room = document.documentElement.scrollHeight - window.innerHeight; if (top > room) pad.style.height = `${pad.offsetHeight + Math.ceil(top - room)}px`; }
            window.scrollTo({ top, behavior: "smooth" });
          }));
        });
        return d;
      })(),
    ]);
    return card; // a shot folds into a band only when you tap Done
  }

  function drawBar() {
    const last = holeIdx === round.holes.length - 1;
    // "◀ Hole 6" / "Hole 8 ▶": no Prev on the first hole; the last hole finishes the round instead.
    const prev = holeIdx === 0 ? el("span", { class: "bar-spacer", "aria-hidden": "true" })
      : el("button", { type: "button", class: "btn ghost" }, `\u25C0 Hole ${round.holes[holeIdx - 1].n}`);
    if (holeIdx > 0) prev.addEventListener("click", () => go(holeIdx - 1));
    const next = el("button", { type: "button", class: "btn" + (last && canEdit() ? " ra-fin" : " ra-nx") }, last ? (canEdit() ? "Finish round \u2713" : "Scorecard") : `Hole ${round.holes[holeIdx + 1].n} \u25B6`); // (update 1233: Finish round stays gold; the hole arrows are plain)
    next.addEventListener("click", async () => {
      if (last && canEdit()) {
        await flushSave();
        const open = round.holes.filter((h, i) => !(i === holeIdx && !quickNow() ? holeScore(strokes) : roundHoleScore(round, h)).done).map((h) => h.n);
        if (open.length && !confirmAction(`Hole${open.length > 1 ? "s" : ""} ${open.join(", ")} ${open.length > 1 ? "aren't" : "isn't"} finished. Finish the round anyway?`)) return;
        try { await soon(updateRound(playerKey, roundId, { status: "complete" })); } catch { /* (update 1228: a weak signal goes on: it's kept on this phone) */ flash("Couldn't finish the round. Try again.", "error"); return; }
        go(-1);
      } else go(last ? -1 : holeIdx + 1);
    });
    mount(bar, [prev, el("span", { class: "bar-mid" }, `${holeIdx + 1} / ${round.holes.length}`), next]);
  }

  function summary() {
    const del = canEdit() ? el("button", { type: "button", class: "link danger" }, "Delete this round") : null;
    del?.addEventListener("click", async () => {
      if (!confirmAction("Delete this round and every shot in it? This can't be undone.")) return;
      try { await soon(deleteRound(playerKey, roundId)); location.hash = "#/entry"; } catch { flash("Couldn't delete the round.", "error"); }
    });
    const reopen = canEdit() && round.status === "complete" ? el("button", { type: "button", class: "btn ghost" }, "Edit shots") : null;
    reopen?.addEventListener("click", async () => { await soon(updateRound(playerKey, roundId, { status: "in-progress" })).catch(() => {}); go(0); });
    return el("div", { class: "round-summary" }, [
      /* (update 1456) the recap: the story, charts and stats (roundRecap.js); your recent rounds from the copies on this device */
      roundRecap({ ...round, id: roundId }, { others: localRounds(playerKey) }),
      el("div", { class: "entry-top" }, [round.status === "complete" ? reopen : (() => { const b = el("button", { type: "button", class: "btn" }, "Back to the holes"); b.addEventListener("click", () => go(Math.max(0, round.holes.findIndex((h) => !holeScore(round.shots?.[key(h)]).done)))); return b; })(), del]),
    ]);
  }

  const onLeave = () => { if (saveTimer) { clearTimeout(saveTimer); save(); } };
  window.addEventListener("pagehide", onLeave);
  return () => { endCalTalk(false); stopListening(false); /* (update 1445: the microphone let go on leaving) */ onLeave(); unsub(); window.removeEventListener("pagehide", onLeave); };
}

// Short names for the hole chips.
const shortScore = (d) => ({ "-3": "Albatross", "-2": "Eagle", "-1": "Birdie", 0: "Par", 1: "Bogey", 2: "Dbl Bogey", 3: "Tpl Bogey" }[d] ?? (d < -3 ? "Condor" : `+${d}`));
const scoreName = (d) => ({ "-3": "Albatross", "-2": "Eagle", "-1": "Birdie", 0: "Par", 1: "Bogey", 2: "Double bogey", 3: "Triple bogey" }[d] ?? (d > 0 ? `+${d}` : String(d)));

/* ======================= pointing to the rows on a scorecard photo ======================= */
// A full-screen view of the photo. You tap the 1, 9, 10 and 18 in the Hole row (1 and 9 for a nine-hole
// card), then the Par row, the Handicap row and each tee row. onDone gets the taps in the photo's own pixels.
function openTapper(source, holes, onDone) {
  let src = source; // a File, or a canvas (a photo already turned upright)
  let url = null;
  const show = async () => {
    if (url) URL.revokeObjectURL(url);
    const blob = src instanceof HTMLCanvasElement ? await new Promise((r) => src.toBlob(r, "image/jpeg", 0.92)) : src;
    url = URL.createObjectURL(blob);
    img.src = url;
  };
  const steps = [
    { key: "h1", say: "Tap the 1 in the Hole row" },
    { key: "h9", say: "Tap the 9 in the Hole row" },
    ...(holes === 18 ? [{ key: "h10", say: "Tap the 10 in the Hole row" }, { key: "h18", say: "Tap the 18 in the Hole row" }] : []),
    { key: "par", say: "Tap anywhere on the Par row" },
    { key: "hcp", say: "Tap anywhere on the Handicap row", optional: true },
    { key: "tees", say: "Tap each tee row you might play from, then Done", many: true },
  ];
  const taps = { tees: [] };
  const order = []; // for Undo
  let i = 0, zoom = 1;
  const say = el("p", { class: "tap-say", role: "status" });
  const img = el("img", { alt: "Your scorecard photo", draggable: "false" });
  const marks = el("div", { class: "tap-marks", "aria-hidden": "true" });
  const stage = el("div", { class: "tap-stage" }, [img, marks]);
  const scroller = el("div", { class: "tap-scroll" }, stage);
  const undo = el("button", { type: "button", class: "btn ghost" }, "Undo");
  const skip = el("button", { type: "button", class: "btn ghost" }, "Skip");
  const done = el("button", { type: "button", class: "btn" }, "Done");
  const cancel = el("button", { type: "button", class: "link", "aria-label": "Close" }, "Cancel");
  const zin = el("button", { type: "button", class: "btn ghost tap-zoom", "aria-label": "Zoom in" }, "+");
  const zout = el("button", { type: "button", class: "btn ghost tap-zoom", "aria-label": "Zoom out" }, "\u2212");
  const rot = el("button", { type: "button", class: "btn ghost", "aria-label": "Turn the photo a quarter turn", title: "Turn the photo" }, "\u27F3 Rotate");
  const overlay = el("div", { class: "tapper", role: "dialog", "aria-modal": "true", "aria-label": "Point to the rows on your scorecard" }, [
    el("div", { class: "tap-top" }, [say, el("div", { class: "tap-actions" }, [rot, zout, zin, undo, skip, done, cancel])]),
    scroller,
  ]);
  const label = { h1: "1", h9: "9", h10: "10", h18: "18", par: "Par", hcp: "Hcp" };
  const draw = () => {
    const st = steps[Math.min(i, steps.length - 1)];
    say.textContent = i >= steps.length ? "All set: tap Done to read the card." : `${i + 1} of ${steps.length}: ${st.say}${st.many && taps.tees.length ? ` (${taps.tees.length} so far)` : ""}`;
    skip.hidden = !(st.optional && i < steps.length);
    done.hidden = !(st.many && taps.tees.length);
    undo.disabled = !order.length;
    stage.style.width = `${zoom * 100}%`;
    const W = img.naturalWidth || 1, H = img.naturalHeight || 1;
    mount(marks, [
      ...["h1", "h9", "h10", "h18", "par", "hcp"].filter((k) => taps[k]).map((k) => el("span", { class: "tap-dot" + (["par", "hcp"].includes(k) ? " row" : ""), style: `left:${(taps[k].x / W) * 100}%;top:${(taps[k].y / H) * 100}%` }, label[k])),
      ...taps.tees.map((t, n) => el("span", { class: "tap-dot row tee", style: `left:${(t.x / W) * 100}%;top:${(t.y / H) * 100}%` }, `Tee ${n + 1}`)),
    ]);
  };
  img.addEventListener("click", (e) => {
    if (i >= steps.length) return;
    const r = img.getBoundingClientRect();
    const p = { x: ((e.clientX - r.left) / r.width) * img.naturalWidth, y: ((e.clientY - r.top) / r.height) * img.naturalHeight };
    const st = steps[i];
    if (st.many) { taps.tees.push(p); order.push("tees"); }
    else { taps[st.key] = p; order.push(st.key); i++; }
    draw();
  });
  undo.addEventListener("click", () => {
    const k = order.pop();
    if (!k) return;
    if (k === "tees") taps.tees.pop();
    else if (k.startsWith("skip:")) i = steps.findIndex((s) => s.key === k.slice(5));
    else { delete taps[k]; i = steps.findIndex((s) => s.key === k); }
    draw();
  });
  skip.addEventListener("click", () => { order.push(`skip:${steps[i].key}`); i++; draw(); });
  // Turn the photo a quarter turn (clockwise); taps start again.
  rot.addEventListener("click", async () => {
    const bmp = src instanceof HTMLCanvasElement ? src : await createImageBitmap(src);
    src = rotateImage(bmp, 90);
    for (const k of Object.keys(taps)) if (k !== "tees") delete taps[k];
    taps.tees.length = 0; order.length = 0; i = 0;
    await show(); draw();
  });
  zin.addEventListener("click", () => { zoom = Math.min(4, zoom * 1.5); draw(); });
  zout.addEventListener("click", () => { zoom = Math.max(1, zoom / 1.5); draw(); });
  const close = () => { overlay.remove(); if (url) URL.revokeObjectURL(url); document.removeEventListener("keydown", onKey); document.body.classList.remove("tapping"); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  cancel.addEventListener("click", close);
  done.addEventListener("click", () => { const t = { ...taps, tees: [...taps.tees] }, used = src; close(); onDone(t, used); });
  img.addEventListener("load", draw);
  document.addEventListener("keydown", onKey);
  document.body.classList.add("tapping");
  document.body.appendChild(overlay);
  show(); draw();
}

/* ======================= checking the card as a table ======================= */
// The photo with the reader's table on top: a band for each row of numbers (labelled Hole, Par,
// Handicap, a tee, or Ignore; tap a label to change it, drag ⇕ to move a row), a guide for each hole
// column (drag the 1, 9, 10 and 18 to move them; the rest follow), and the number read at each crossing.
// If the Hole row wasn't found you first tap the 1, 9, 10 and 18. "Use these rows" hands back taps for
// readScorecardFromTaps (in the photo's own pixels).
const KIND_LABEL = { hole: "Hole", par: "Par", hcp: "Handicap", tee: "Tee", ignore: "Ignore" };
function openCardEditor(an, holes, onConfirm) {
  const W = an.width, H = an.height, slope = an.slope || 0;
  let refX = an.refX || 0, rows = an.rows.map((r, i) => ({ ...r, id: r.id ?? i, readAs: r.readAs ?? (r.values ? r.kind : null) })), anchors = an.anchors ? { ...an.anchors } : null;
  // (on a phone the card starts zoomed in, so the rows and numbers are big enough to tap; scroll sideways)
  let zoom = window.innerWidth < 700 ? 2.5 : 1, showWords = false, adding = false, placing = anchors ? null : 0, menuFor = null, drag = null, colsMoved = false;
  const PLACE = holes === 18 ? ["h1", "h9", "h10", "h18"] : ["h1", "h9"];
  const PLACE_SAY = { h1: "the 1", h9: "the 9", h10: "the 10", h18: "the 18" };
  if (!anchors) anchors = {};
  const yAt = (r, x) => r.y + slope * (x - refX);
  const lerp = (a, b, f) => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
  const colPt = (k) => (k <= 9 ? lerp(anchors.h1, anchors.h9, (k - 1) / 8) : lerp(anchors.h10, anchors.h18, (k - 10) / 8));
  const haveCols = () => PLACE.every((k) => anchors[k]);
  const pct = (x, y) => `left:${(x / W) * 100}%;top:${(y / H) * 100}%`;
  const isNum = (t) => /^\d{1,4}$/.test(t) || /^\d{1,2}\/\d{1,2}$/.test(t);
  const spacing = () => (haveCols() ? Math.hypot(anchors.h9.x - anchors.h1.x, anchors.h9.y - anchors.h1.y) / 8 : an.spacing || W / 30);
  // the number read nearest each crossing (live, so it follows your drags)
  const valueAt = (x, y) => {
    let best = null, bd = Infinity;
    for (const w of an.words) {
      if (!isNum(w.text)) continue;
      const cx = (w.x0 + w.x1) / 2, cy = (w.y0 + w.y1) / 2, d = Math.hypot((cx - x) / spacing(), (cy - y) / (an.rowH * 0.6));
      if (d < bd && Math.abs(cx - x) < spacing() * 0.5 && Math.abs(cy - y) < an.rowH * 0.45) { bd = d; best = w.text.split("/")[0]; }
    }
    return best;
  };

  const url = an.src instanceof HTMLCanvasElement ? null : URL.createObjectURL(an.src);
  const img = el("img", { alt: "Your scorecard", draggable: "false" });
  if (url) img.src = url; else an.src.toBlob((b) => { img.src = URL.createObjectURL(b); }, "image/jpeg", 0.92);
  const layer = el("div", { class: "ce-layer" });
  const stage = el("div", { class: "tap-stage ce-stage" }, [img, layer]);
  const scroller = el("div", { class: "tap-scroll" }, stage);
  const say = el("p", { class: "tap-say", role: "status" });
  const zin = el("button", { type: "button", class: "btn ghost tap-zoom", "aria-label": "Zoom in" }, "+");
  const zout = el("button", { type: "button", class: "btn ghost tap-zoom", "aria-label": "Zoom out" }, "\u2212");
  const wordsBtn = el("button", { type: "button", class: "btn ghost", "aria-pressed": "false" }, "Show all words");
  const addBtn = el("button", { type: "button", class: "btn ghost" }, "+ Add a row");
  const useBtn = el("button", { type: "button", class: "btn" }, "Use these rows");
  const cancel = el("button", { type: "button", class: "link" }, "Cancel");
  const overlay = el("div", { class: "tapper card-editor", role: "dialog", "aria-modal": "true", "aria-label": "Check the rows and columns on your scorecard" }, [
    el("div", { class: "tap-top" }, [say, el("div", { class: "tap-actions" }, [zout, zin, wordsBtn, addBtn, useBtn, cancel])]),
    scroller,
  ]);

  function draw() {
    stage.style.width = `${zoom * 100}%`;
    const parts = [];
    if (placing != null) say.textContent = `The Hole row wasn't found: tap ${PLACE_SAY[PLACE[placing]]} in the Hole row (${placing + 1} of ${PLACE.length}).`;
    else if (adding) say.textContent = "Tap the photo where the new row is.";
    else say.textContent = "Check the rows and columns: tap a label to change it, drag \u21D5 to move a row, drag 1 / 9 / 10 / 18 to line up the columns.";
    useBtn.disabled = placing != null;
    // all the words read (optional)
    if (showWords) for (const w of an.words) parts.push(el("span", { class: "ce-word", style: `${pct(w.x0, w.y0)};width:${((w.x1 - w.x0) / W) * 100}%;height:${((w.y1 - w.y0) / H) * 100}%`, title: w.text }, el("i", {}, w.text)));
    // row bands
    for (const r of rows) {
      const y0 = yAt(r, 0), y1 = yAt(r, W);
      const angle = Math.atan2(y1 - y0, W) * 180 / Math.PI;
      const chip = el("button", { type: "button", class: `ce-chip k-${r.kind}`, "aria-label": `Row: ${r.kind === "tee" ? `Tee ${r.name}` : KIND_LABEL[r.kind]}. Change it` },
        r.kind === "tee" ? `Tee \u00b7 ${r.name || "?"}` : KIND_LABEL[r.kind]);
      chip.addEventListener("click", (e) => { e.stopPropagation(); menuFor = menuFor === r.id ? null : r.id; draw(); });
      const grip = el("span", { class: "ce-grip", title: "Drag to move this row", "aria-hidden": "true" }, "\u21D5");
      grip.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); drag = { type: "row", id: r.id }; grip.setPointerCapture?.(e.pointerId); });
      // the label and its drag handle sit together at the left, so both stay in reach when zoomed in
      const band = el("div", { class: `ce-row k-${r.kind}`, style: `left:0;top:${(y0 / H) * 100}%;height:${(an.rowH / H) * 100}%;transform:translateY(-50%) rotate(${angle}deg)` },
        el("div", { class: "ce-handle" }, [chip, grip]));
      parts.push(band);
      if (menuFor === r.id) parts.push(kindMenu(r, y0));
      // the digital table: the number read at each hole
      if (haveCols() && r.kind !== "ignore") for (let k = 1; k <= holes; k++) {
        const c = colPt(k), yy = yAt(r, c.x);
        const v = r.kind === "hole" ? String(k) : r.values && !colsMoved ? (r.values[k - 1] != null ? String(r.values[k - 1]) : null) : valueAt(c.x, yy);
        parts.push(el("span", { class: "ce-val" + (v ? "" : " missing"), style: pct(c.x, yy) }, v || "?"));
      }
    }
    // hole columns
    if (haveCols()) for (let k = 1; k <= holes; k++) {
      const c = colPt(k), handle = anchors[`h${k}`] && ["h1", "h9", "h10", "h18"].includes(`h${k}`);
      parts.push(el("div", { class: "ce-col", style: `left:${(c.x / W) * 100}%` }));
      const tag = el("span", { class: "ce-hole" + (handle ? " handle" : ""), style: pct(c.x, c.y), title: handle ? "Drag to line up the columns" : "" }, String(k));
      if (handle) tag.addEventListener("pointerdown", (e) => { e.preventDefault(); drag = { type: "anchor", key: `h${k}` }; tag.setPointerCapture?.(e.pointerId); });
      parts.push(tag);
    }
    for (const k of PLACE) if (anchors[k] && !haveCols()) parts.push(el("span", { class: "ce-hole handle", style: pct(anchors[k].x, anchors[k].y) }, k.slice(1)));
    mount(layer, parts);
  }

  function kindMenu(r, y0) {
    const pick = (kind) => {
      if (kind === "hole") rows.forEach((o) => { if (o.kind === "hole") o.kind = "ignore"; });
      if ((kind === "par" || kind === "hcp")) rows.forEach((o) => { if (o.kind === kind && o.id !== r.id) o.kind = "ignore"; });
      if (r.kind !== kind) r.values = kind === r.readAs ? r.values : null; // a new job for this row: read it as that
      r.kind = kind;
      if (kind === "hole" && haveCols()) { // the columns' numbers move to this row
        const dy = (k) => yAt(r, anchors[k].x) - anchors[k].y;
        for (const k of PLACE) anchors[k] = { x: anchors[k].x, y: anchors[k].y + dy(k) };
      }
      menuFor = null; draw();
    };
    const nameIn = el("input", { value: r.name || cleanTee(r.label), placeholder: "Tee name (e.g. Blue)", maxLength: 40, "aria-label": "Tee name" });
    const teeGo = el("button", { type: "button", class: "btn" }, "Tee");
    teeGo.addEventListener("click", () => { r.name = nameIn.value.trim() || "Tees"; pick("tee"); });
    const opts = ["hole", "par", "hcp", "ignore"].map((k) => { const b = el("button", { type: "button", class: `ce-opt k-${k}` }, KIND_LABEL[k]); b.addEventListener("click", () => pick(k)); return b; });
    const del = el("button", { type: "button", class: "link danger" }, "Remove row");
    del.addEventListener("click", () => { rows = rows.filter((o) => o.id !== r.id); menuFor = null; draw(); });
    const m = el("div", { class: "ce-menu", style: `left:1%;top:${((y0 + an.rowH * 0.6) / H) * 100}%` }, [el("div", { class: "ce-opts" }, opts), el("div", { class: "ce-tee" }, [nameIn, teeGo]), del]);
    m.addEventListener("click", (e) => e.stopPropagation());
    return m;
  }
  const cleanTee = (t) => String(t || "").replace(/[^A-Za-z0-9 '&-]/g, " ").replace(/\s+/g, " ").trim();

  // pointer → photo pixels
  const toPhoto = (e) => { const b = img.getBoundingClientRect(); return { x: ((e.clientX - b.left) / b.width) * W, y: ((e.clientY - b.top) / b.height) * H }; };
  stage.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const p = toPhoto(e);
    if (drag.type === "row") { const r = rows.find((o) => o.id === drag.id); if (r) { r.y = p.y - slope * (p.x - refX); r.values = null; } } // moved: read it again
    else { anchors[drag.key] = p; colsMoved = true; }
    draw();
  });
  const endDrag = () => { if (drag) { drag = null; rows.sort((a, b) => a.y - b.y); draw(); } };
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);
  img.addEventListener("click", (e) => {
    const p = toPhoto(e);
    if (placing != null) {
      anchors[PLACE[placing]] = p; placing++;
      if (placing >= PLACE.length) { placing = null; if (!an.anchors) refX = anchors.h1.x; }
      draw(); return;
    }
    if (adding) { rows.push({ id: Date.now(), y: p.y - slope * (p.x - refX), kind: "ignore", name: "", label: "" }); rows.sort((a, b) => a.y - b.y); adding = false; menuFor = rows.find((r) => r.kind === "ignore" && Math.abs(r.y - (p.y - slope * (p.x - refX))) < 1)?.id ?? null; draw(); return; }
    if (menuFor != null) { menuFor = null; draw(); }
  });
  zin.addEventListener("click", () => { zoom = Math.min(4, zoom * 1.5); draw(); });
  zout.addEventListener("click", () => { zoom = Math.max(1, zoom / 1.5); draw(); });
  wordsBtn.addEventListener("click", () => { showWords = !showWords; wordsBtn.setAttribute("aria-pressed", showWords ? "true" : "false"); wordsBtn.textContent = showWords ? "Hide words" : "Show all words"; draw(); });
  addBtn.addEventListener("click", () => { adding = true; draw(); });
  const close = () => { overlay.remove(); if (url) URL.revokeObjectURL(url); document.removeEventListener("keydown", onKey); document.body.classList.remove("tapping"); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  cancel.addEventListener("click", close);
  useBtn.addEventListener("click", () => {
    if (!haveCols()) return;
    const at = (r) => ({ x: anchors.h1.x, y: yAt(r, anchors.h1.x) });
    const par = rows.find((r) => r.kind === "par"), hcp = rows.find((r) => r.kind === "hcp");
    const tees = rows.filter((r) => r.kind === "tee");
    const taps = { ...Object.fromEntries(PLACE.map((k) => [k, anchors[k]])), par: par ? at(par) : null, hcp: hcp ? at(hcp) : null, tees: tees.map((r) => ({ ...at(r), name: r.name || "Tees" })) };
    // Nothing to re-read (every row in use already has its numbers, columns where they were): use them as is.
    const used = rows.filter((r) => ["par", "hcp", "tee"].includes(r.kind));
    const ready = !colsMoved && used.length && used.every((r) => r.values && r.readAs === r.kind);
    const result = ready ? { found: true, notes: an.notes || [], par: par?.values || Array(holes).fill(null), hcp: hcp?.values || Array(holes).fill(null),
      tees: tees.map((r) => ({ name: r.name || "Tees", yards: r.values })) } : null;
    Object.assign(an, { rows, anchors: { ...anchors }, refX }); // reopening shows your changes
    close();
    onConfirm(taps, an.src, result);
  });
  document.addEventListener("keydown", onKey);
  document.body.classList.add("tapping");
  document.body.appendChild(overlay);
  img.addEventListener("load", draw);
  draw();
}

/* ======================= the scorecard as a grid: check it, drag labels, use it ======================= */
// The straightened photo with the grid found on it. Each labelled row (Hole, Par, Handicap, a tee) has a chip
// with a grip: press and hold, drag it to the right row and let go. The 1 and 10 markers do the same for the
// hole columns. Tap a chip (or the ＋ on an unlabelled row) to change what it is. "＋ Add a line" splits a row
// where a line was missed. "Use this" reads any squares still needed and hands back the numbers.
const GRID_KIND = { hole: "Hole", par: "Par", hcp: "Handicap", tee: "Tee", ignore: "Not used" };
function openGridEditor(grid, { holes = 18, nine = null, onUse }) {
  const { W, H } = grid;
  const kNum = nine === "back" ? [10] : nine === "front" ? [1] : holes === 18 ? [1, 10] : [1];
  const ks = nine === "back" ? range(10, 18) : nine === "front" ? range(1, 9) : range(1, holes);
  function range(a, b) { return Array.from({ length: b - a + 1 }, (_, i) => a + i); }
  let zoom = window.innerWidth < 700 ? 3 : 1, menuFor = null, adding = false; // (phones: zoomed in so each row has room)
  // the hole columns from where the 1 and the 10 are
  const startCol = { 1: grid.holeCols[1] ?? grid.holeCols[Math.min(...Object.keys(grid.holeCols).map(Number))] ?? 1, 10: grid.holeCols[10] ?? null };
  if (startCol[10] == null && startCol[1] != null && grid.holeCols[9] != null) startCol[10] = grid.holeCols[9] + 2;
  const holeCols = () => Object.fromEntries(ks.map((k) => [k, k >= 10 && startCol[10] != null ? startCol[10] + (k - 10) : (startCol[k >= 10 ? 1 : 1] ?? 1) + (k - (k >= 10 ? 1 : 1))]));
  const C = grid.cells[0]?.length || 0, R = grid.cells.length;
  const cellAt = (r, c) => grid.cells[r]?.[c];
  const rowMid = (r) => { const c = cellAt(r, Math.floor(C / 2)); return c ? (c.y0 + c.y1) / 2 : 0; };
  const rowOfY = (y) => { let best = 0, bd = Infinity; for (let r = 0; r < R; r++) { const d = Math.abs(rowMid(r) - y); if (d < bd) { bd = d; best = r; } } return best; };
  const colOfX = (x, r) => { let best = 0, bd = Infinity; for (let c = 0; c < C; c++) { const cell = cellAt(r, c); if (!cell) continue; const d = Math.abs((cell.x0 + cell.x1) / 2 - x); if (d < bd) { bd = d; best = c; } } return best; };
  const hasContent = (r) => grid.rowInfo[r]?.added || grid.cells[r].some((c) => c.text); // (rows you split off always get a ＋)
  const tableLeft = () => Math.min(...grid.cells.map((row) => row[0]?.x0 ?? W));

  const url = { v: null };
  const img = el("img", { alt: "Your scorecard", draggable: "false" });
  grid.src.toBlob((b) => { url.v = URL.createObjectURL(b); img.src = url.v; }, "image/jpeg", 0.9);
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("preserveAspectRatio", "none"); svg.setAttribute("class", "ge-svg");
  const chips = el("div", { class: "ge-chips" });
  const stage = el("div", { class: "tap-stage ge-stage" }, [img, svg, chips]);
  const scroller = el("div", { class: "tap-scroll" }, stage);
  const say = el("p", { class: "tap-say", role: "status" });
  const zin = el("button", { type: "button", class: "btn ghost tap-zoom", "aria-label": "Zoom in" }, "+");
  const zout = el("button", { type: "button", class: "btn ghost tap-zoom", "aria-label": "Zoom out" }, "\u2212");
  const addLine = el("button", { type: "button", class: "btn ghost" }, "\uFF0B Add a line");
  const useBtn = el("button", { type: "button", class: "btn" }, "Use this");
  const cancel = el("button", { type: "button", class: "link" }, "Cancel");
  const overlay = el("div", { class: "tapper card-editor grid-editor", role: "dialog", "aria-modal": "true", "aria-label": "Check the rows and columns found on your scorecard" }, [
    el("div", { class: "tap-top" }, [say, el("div", { class: "tap-actions" }, [zout, zin, addLine, useBtn, cancel])]),
    scroller,
  ]);
  const pct = (x, y) => `left:${(x / W) * 100}%;top:${(y / H) * 100}%`;
  const sv = (tag, attrs, text) => { const n = document.createElementNS(svgNS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); if (text != null) n.textContent = text; return n; };
  const KIND_FILL = { hole: "rgba(200,169,126,0.28)", par: "rgba(10,132,255,0.22)", hcp: "rgba(191,90,242,0.22)", tee: "rgba(48,209,88,0.22)" };

  function draw() {
    stage.style.width = `${zoom * 100}%`;
    say.textContent = adding ? "Tap the photo where a row line is missing." : "Drag a label (\u283F) to the right row, or the 1 / 10 to the right column. Tap a label to change it.";
    // the grid
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const hc = holeCols();
    grid.rowInfo.forEach((ri, r) => {
      const row = grid.cells[r];
      if (!row?.length) return;
      if (KIND_FILL[ri.kind]) {
        const a = row[0], b = row[row.length - 1];
        svg.appendChild(sv("polygon", { points: `${a.x0},${a.y0} ${b.x1},${b.y0} ${b.x1},${b.y1} ${a.x0},${a.y1}`, fill: KIND_FILL[ri.kind] }));
      }
    });
    for (const row of grid.cells) for (const c of row) svg.appendChild(sv("rect", { x: c.x0, y: c.y0, width: Math.max(0, c.x1 - c.x0), height: Math.max(0, c.y1 - c.y0), fill: "none", stroke: "rgba(255,214,10,0.45)", "stroke-width": Math.max(1, W / 1400) }));
    // the numbers read, in the labelled rows' hole columns
    grid.rowInfo.forEach((ri, r) => {
      if (!["par", "hcp", "tee", "hole"].includes(ri.kind)) return;
      for (const k of ks) {
        const cell = cellAt(r, hc[k]);
        if (!cell) continue;
        const t = ri.kind === "hole" ? String(k) : (String(cell.text || "").match(/\d{1,4}/)?.[0] || "?");
        const fs = Math.max(9, Math.min((cell.y1 - cell.y0) * 0.42, (cell.x1 - cell.x0) * 0.34)); // fits the square
        const cx = (cell.x0 + cell.x1) / 2, cy = cell.y1 - fs * 0.15;
        svg.appendChild(sv("rect", { x: cx - fs * 0.95, y: cy - fs * 0.9, width: fs * 1.9, height: fs * 1.05, rx: fs * 0.2, fill: t === "?" ? "rgba(255,159,10,0.92)" : "rgba(8,8,10,0.8)" }));
        svg.appendChild(sv("text", { x: cx, y: cy - fs * 0.12, "font-size": fs * 0.85, "font-weight": 700, fill: "#fff", "text-anchor": "middle", "font-family": "Inter, system-ui, sans-serif" }, t));
      }
    });
    // chips: row labels (drag up and down) and the 1 / 10 (drag sideways)
    const parts = [];
    const left = tableLeft();
    grid.rowInfo.forEach((ri, r) => {
      const y = rowMid(r);
      if (ri.kind !== "ignore") {
        const chip = el("button", { type: "button", class: `ge-chip k-${ri.kind}`, style: pct(left, y), "aria-label": `${chipText(ri)}: drag to move, tap to change` }, [el("span", { class: "ge-grip", "aria-hidden": "true" }, "\u283F"), chipText(ri)]);
        dragY(chip, r);
        parts.push(chip);
      } else if (hasContent(r)) {
        // (at the right end of the row, clear of the labels on the left)
        const rowEnd = grid.cells[r][grid.cells[r].length - 1]?.x1 ?? W;
        const plus = el("button", { type: "button", class: "ge-plus", style: pct(Math.min(W * 0.97, rowEnd), y), "aria-label": "Label this row" }, "\uFF0B");
        plus.addEventListener("click", (e) => { e.stopPropagation(); menuFor = r; draw(); });
        parts.push(plus);
      }
      if (menuFor === r) parts.push(kindMenu(r, y));
    });
    const holeR = grid.rowInfo.findIndex((ri) => ri.kind === "hole");
    for (const k of kNum) {
      const c = startCol[k];
      const cell = cellAt(Math.max(0, holeR), c);
      if (!cell) continue;
      const tag = el("button", { type: "button", class: "ge-col", style: pct((cell.x0 + cell.x1) / 2, Math.max(0, cell.y0)), "aria-label": `Hole ${k} column: drag sideways to move` }, [el("span", { class: "ge-grip", "aria-hidden": "true" }, "\u2194"), String(k)]);
      dragX(tag, k, Math.max(0, holeR));
      parts.push(tag);
    }
    mount(chips, parts);
  }
  // (on a phone the tee's name alone, e.g. "Taupe")
  const chipText = (ri) => (ri.kind === "tee" ? (window.innerWidth < 700 ? (ri.name || "Tee").split(" ")[0] : `Tee \u00b7 ${ri.name || "?"}`) : GRID_KIND[ri.kind]);

  // press, hold and drag; let go on the row (or column) you want
  const toPhoto = (e) => { const b = img.getBoundingClientRect(); return { x: ((e.clientX - b.left) / b.width) * W, y: ((e.clientY - b.top) / b.height) * H }; };
  function dragY(chip, r) {
    let start = null, moved = false;
    chip.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); start = { y: e.clientY }; moved = false; chip.setPointerCapture?.(e.pointerId); chip.classList.add("held"); });
    chip.addEventListener("pointermove", (e) => {
      if (!start) return;
      const dy = e.clientY - start.y;
      if (Math.abs(dy) > 6) moved = true;
      if (moved) { chip.style.transform = `translate(0, calc(-50% + ${dy}px))`; highlightRow(rowOfY(toPhoto(e).y)); }
    });
    const end = (e) => {
      if (!start) return;
      chip.classList.remove("held"); start = null; highlightRow(null);
      if (!moved) { menuFor = menuFor === r ? null : r; draw(); return; }
      const to = rowOfY(toPhoto(e).y);
      if (to !== r) { // move the label there (swapping with what was there)
        const a = grid.rowInfo[r], b = grid.rowInfo[to];
        [a.kind, b.kind] = [b.kind, a.kind]; [a.name, b.name] = [b.name, a.name];
      }
      draw();
    };
    chip.addEventListener("pointerup", end); chip.addEventListener("pointercancel", () => { start = null; chip.classList.remove("held"); highlightRow(null); draw(); });
  }
  function dragX(tag, k, holeR) {
    let start = null, moved = false;
    tag.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); start = { x: e.clientX }; moved = false; tag.setPointerCapture?.(e.pointerId); tag.classList.add("held"); });
    tag.addEventListener("pointermove", (e) => { if (!start) return; const dx = e.clientX - start.x; if (Math.abs(dx) > 6) moved = true; if (moved) tag.style.transform = `translate(calc(-50% + ${dx}px), -100%)`; });
    tag.addEventListener("pointerup", (e) => { if (!start) return; start = null; tag.classList.remove("held"); if (moved) startCol[k] = colOfX(toPhoto(e).x, holeR); draw(); });
    tag.addEventListener("pointercancel", () => { start = null; tag.classList.remove("held"); draw(); });
  }
  let hl = null;
  function highlightRow(r) {
    hl?.remove(); hl = null;
    if (r == null) return;
    const row = grid.cells[r]; if (!row?.length) return;
    const a = row[0], b = row[row.length - 1];
    hl = sv("polygon", { points: `${a.x0},${a.y0} ${b.x1},${b.y0} ${b.x1},${b.y1} ${a.x0},${a.y1}`, fill: "rgba(255,214,10,0.25)", stroke: "#ffd60a", "stroke-width": Math.max(2, W / 600) });
    svg.appendChild(hl);
  }
  function kindMenu(r, y) {
    const ri = grid.rowInfo[r];
    const set = (kind) => {
      if (["hole", "par", "hcp"].includes(kind)) grid.rowInfo.forEach((o) => { if (o.kind === kind) o.kind = "ignore"; });
      ri.kind = kind; menuFor = null; draw();
    };
    const nameIn = el("input", { value: ri.name || cleanTee(ri.label), placeholder: "Tee name (e.g. Blue)", maxLength: 40, "aria-label": "Tee name" });
    const teeGo = el("button", { type: "button", class: "btn" }, "Tee");
    teeGo.addEventListener("click", () => { ri.name = nameIn.value.trim() || "Tees"; set("tee"); });
    const opts = ["hole", "par", "hcp", "ignore"].map((k) => { const b = el("button", { type: "button", class: `ce-opt k-${k}` }, GRID_KIND[k]); b.addEventListener("click", () => set(k)); return b; });
    // shown next to where you tapped (in view, even zoomed in)
    const done = el("button", { type: "button", class: "link ce-close" }, "Done");
    done.addEventListener("click", () => { menuFor = null; draw(); });
    const m = el("div", { class: "ce-menu", style: `left:${(tableLeft() / W) * 100}%;top:${((y + 18) / H) * 100}%` }, [el("div", { class: "ce-opts" }, opts), el("div", { class: "ce-tee" }, [nameIn, teeGo]), done]);
    m.addEventListener("click", (e) => e.stopPropagation());
    m.addEventListener("pointerdown", (e) => e.stopPropagation());
    return m;
  }
  const cleanTee = (t) => String(t || "").replace(/[^A-Za-z0-9 '&-]/g, " ").replace(/\s+/g, " ").trim();

  img.addEventListener("click", (e) => {
    const p = toPhoto(e);
    if (adding) {
      // split the row the tap is inside (top and bottom measured where you tapped)
      const at = (r) => { const c = cellAt(r, colOfX(p.x, r)); return c ? [c.y0, c.y1] : [0, 0]; };
      let r = grid.cells.findIndex((_, i) => { const [y0, y1] = at(i); return p.y > y0 + 2 && p.y < y1 - 2; });
      if (r < 0) r = rowOfY(p.y);
      splitRow(grid, r, p.y);
      adding = false; addLine.classList.remove("on"); draw(); return;
    }
    if (menuFor != null) { menuFor = null; draw(); }
  });
  addLine.addEventListener("click", () => { adding = !adding; menuFor = null; addLine.classList.toggle("on", adding); draw(); });
  zin.addEventListener("click", () => { zoom = Math.min(4, zoom * 1.4); draw(); });
  zout.addEventListener("click", () => { zoom = Math.max(1, zoom / 1.4); draw(); });
  const close = () => { overlay.remove(); if (url.v) URL.revokeObjectURL(url.v); document.removeEventListener("keydown", onKey); document.body.classList.remove("tapping"); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  cancel.addEventListener("click", close);
  useBtn.addEventListener("click", async () => {
    useBtn.disabled = true; useBtn.textContent = "Reading\u2026";
    const hc = holeCols();
    grid.holeCols = hc;
    // read any squares still needed (rows split or moved since)
    for (const [r, ri] of grid.rowInfo.entries()) {
      if (!["par", "hcp", "tee"].includes(ri.kind)) continue;
      for (const k of ks) { const cell = cellAt(r, hc[k]); if (cell && !/\d/.test(cell.text || "")) cell.text = await grid.readCell(cell, ri.kind === "hcp"); }
    }
    const vals = gridValues(grid, grid.rowInfo, hc, holes);
    close();
    onUse(vals, ks);
  });
  document.addEventListener("keydown", onKey);
  document.body.classList.add("tapping");
  document.body.appendChild(overlay);
  img.addEventListener("load", draw);
  window.__gridEditor = { grid, draw }; // (for tests)
  draw();
}
