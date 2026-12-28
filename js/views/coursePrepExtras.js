/*
 * Play › Course Prep (update 160): the pieces around the course itself.
 *   Course Reports: the PDFs shared with you (or your players), at the top of the page.
 *   A real course:  Course Maps (PDFs uploaded for that course), Course History (the player's numbers at that course,
 *                   from the stats file's Course column) or Simulate Round (the course prep round).
 */
import { tieAt } from "../rankTie.js"; // (update 1398)
import { el, mount, formatWhen, openTabNow } from "../ui.js";
import { reportCategory } from "../data.js";
import { effectiveTeam } from "../preview.js";
import { teamLabels } from "../names.js";
import { CATEGORIES, detectColumns, isShotData, prepare, summaryPlayers, sameCourse, courseKey, fmtSG, distLead } from "../sg.js";
import { tile, SG, sgCls } from "./practiceShot.js";
// (update 951) a phone: the field's lie / distance detail (about 30 MB unpacked) isn't loaded here on top of the course maps; it ran
// the phone out of memory and iPhone reloaded the page. Only the winners' distances column, which needs it, is left out.
const PHONE_951 = (() => { try { return matchMedia("(hover: none) and (pointer: coarse)").matches; } catch { return false; } })();

/* ------------------------------------------------ the documents you can see ------------------------------------------------ */
let docsCache = null; // { at, docs }
/** Every report you can see (the admin: all of them; a coach: their players'; a player: theirs), once. */
export async function courseDocs(ctx) {
  if (docsCache && Date.now() - docsCache.at < 60000) return docsCache.docs;
  const store = await import("../store.js");
  const state = ctx.state, team = effectiveTeam(state);
  const once = (watch) => new Promise((res) => {
    let un = null, done = false;
    const finish = (v) => { if (done) return; done = true; res(v); setTimeout(() => un?.(), 0); };
    try { un = watch((list) => finish(list || [])); } catch { finish([]); }
    setTimeout(() => finish([]), 8000);
  });
  let lists = [];
  if (state.isAdmin && !team.preview) lists = [await once((cb) => store.watchAdminDocuments(cb))];
  else if (team.isTeam) lists = await Promise.all(Object.entries(team.teamAccess).map(([k, a]) => once((cb) => store.watchDocumentsFor(k, a.role || "coach", cb))));
  else if (state.profile?.clientKey) lists = [await once((cb) => store.watchDocumentsFor(state.profile.clientKey, null, cb))];
  const seen = new Map();
  for (const d of lists.flat()) seen.set(d.id, d);
  const docs = [...seen.values()].sort((a, b) => (b.uploadedAt?.toMillis?.() ?? 0) - (a.uploadedAt?.toMillis?.() ?? 0));
  docsCache = { at: Date.now(), docs };
  return docs;
}

async function openDoc(ctx, d, link) {
  if (link.dataset.busy) return;
  link.dataset.busy = "1";
  const isPdf = d.mimeType === "application/pdf";
  const tab = isPdf ? openTabNow() : null; // (on the tap, so phones allow it)
  const was = link.querySelector(".row-title")?.textContent;
  if (was) link.querySelector(".row-title").textContent = "Opening…";
  try {
    const { getDocumentBlobUrl } = await import("../store.js");
    const url = await getDocumentBlobUrl(d);
    if (isPdf) tab.show(url, d.originalName || "report.pdf");
    else { const a = document.createElement("a"); a.href = url; a.download = d.originalName; document.body.appendChild(a); a.click(); a.remove(); }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch { tab?.close(); ctx.flash?.("Couldn't open that file. Try again.", "error"); }
  finally { if (was) link.querySelector(".row-title").textContent = was; delete link.dataset.busy; }
}
const docRow = (ctx, d) => {
  const link = el("a", { class: "row-main", href: "#" }, [el("span", { class: "row-title" }, d.title), d.description ? el("span", { class: "muted" }, d.description) : null]);
  link.addEventListener("click", (e) => { e.preventDefault(); openDoc(ctx, d, link); });
  return el("li", {}, [link, el("span", { class: "row-meta" }, [el("span", { class: "tag" }, d.mimeType === "application/pdf" ? "PDF" : "PowerPoint"), el("br"), el("span", { class: "muted" }, formatWhen(d.uploadedAt))])]);
};

/** (update 162) A course's reports and maps: a Course Map or Course Report for that course, or an older Course Report
 *  (uploaded before reports had a course) whose title or description names it. */
export const forCourse = (d, name) => {
  const cat = reportCategory(d);
  if (cat !== "map" && cat !== "course") return false;
  if (d.course) return sameCourse(d.course, name);
  return cat === "course" && (sameCourse(d.title, name) || [d.title, d.description].some((t) => courseKey(t || "").includes(courseKey(name)) && courseKey(name).length >= 4));
};

/* ------------------------------------------------ a real course: the three choices ------------------------------------------------ */
export function drawPrepMenu(ctx, course) {
  const back = el("button", { type: "button", class: "link" }, "← Course Prep");
  back.addEventListener("click", () => ctx.home());
  const par = course.par.reduce((a, b) => a + (b || 0), 0), yds = course.yards.reduce((a, b) => a + (Number(b) || 0), 0);
  /* (update 1182) in the Stats page's look: a card with a gold top edge, the course's numbers as pills, the choices as rows with an icon and › */
  const ICON = {
    map: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5L9 4Zm0 0v13.5m6-11v13.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    chart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h16M7 16v-5m5 5V6m5 10v-8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    flag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4m0 0h10l-2 3.5 2 3.5H6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/><ellipse cx="9" cy="21" rx="5" ry="1.3" fill="currentColor" opacity=".45"/></svg>',
  };
  const opt = (icon, title, sub, tag, go) => {
    const ic = el("span", { class: "cpm-ic" }); ic.innerHTML = ICON[icon];
    const b = el("button", { type: "button", class: "cpm-row" }, [ic, el("span", { class: "cpm-t" }, [el("strong", {}, title), el("span", {}, sub)]), tag ? el("span", { class: "cpm-tag" }, tag) : null, el("span", { class: "cpm-go", "aria-hidden": "true" }, "›")]);
    b.addEventListener("click", go);
    return b;
  };
  const pills = [course.par.length ? `${course.par.length} holes` : null, par ? `Par ${par}` : null, yds ? `${yds.toLocaleString()} yds` : null].filter(Boolean);
  mount(ctx.body, [el("p", { class: "crumb" }, back), el("section", { class: "cpm" }, [
    el("p", { class: "cpm-kick" }, "Course Report"), el("h1", { class: "cpm-h" }, course.name),
    course.location || course.mapEvents ? el("p", { class: "cpm-sub" }, [course.location, course.mapEvents].filter(Boolean).join(" · ")) : null, /* (update 486: which event's map) */
    pills.length ? el("div", { class: "cpm-pills" }, pills.map((t) => el("span", { class: "cpm-pill" }, t))) : null,
    el("div", { class: "cpm-list" }, [
      course.heat ? opt("map", "Strategy Maps", "Where to aim and what to avoid, every hole and pin", null, () => ctx.go({ name: "prepHeat", course })) : null,
      course.heat?.shotLevel ? opt("chart", "Course Insights", "How it plays, every hole and pin, and your rounds here", null, () => ctx.go({ name: "prepInsights", course })) : null, // (update 488)
      course.heat?.shotLevel ? null : opt("chart", "Course History", "Your numbers at this course, from the stats", null, () => ctx.go({ name: "prepHistory", course })), /* (update 849: in Course Insights when the course has shot data) */
      /* (update 510) a course only from your own rounds (not in the tour data, no hole images): just its history */
      course.heat || course.holeMaps ? opt("flag", "Simulate Round", "Play it on the range, shot by shot", null, () => ctx.go({ name: "prepCourse", course })) : null,
    ]),
    pdfRow(ctx, course),
  ])]);
}
/** (update 506) Generate PDF: the course strategy report (courseReport.js), for a player or the field */
function pdfRow(ctx, course) {
  if (!course.heat?.shotLevel) return null;
  const b = el("button", { type: "button", class: "hero-insights cpm-pdf" }, "\u2728 Generate PDF Report"); /* (update 1182: the Stats page's button) */
  b.addEventListener("click", async () => { const m = await import("../courseReport.js"); m.openReportDialog(ctx, course, b); });
  return el("div", { class: "cpm-pdfrow" }, [b, el("p", { class: "cpm-note" }, "The course insights, then a page a hole: strategy maps, scoring, tee misses and up & down.")]);
}

export async function drawMaps(ctx, course) {
  const back = el("button", { type: "button", class: "link" }, `← ${course.name}`);
  back.addEventListener("click", () => ctx.go({ name: "prepMenu", course }));
  const list = el("ul", { class: "rows" }, el("p", { class: "muted ta-loading" }, "Loading…"));
  const holes = null; // (update 461: the hole pictures are in Strategy Maps)
  mount(ctx.body, [el("p", { class: "crumb" }, back), el("section", { class: "panel" }, [el("p", { class: "pr-eyebrow" }, course.name), el("h1", {}, "Course Reports"), list])]);
  const docs = await courseDocs(ctx).catch(() => []);
  const maps = docs.filter((d) => forCourse(d, course.name));
  mount(list, maps.length ? maps.map((d) => docRow(ctx, d)) : el("p", { class: "empty" }, `No ${holes ? "reports" : "reports or maps"} for ${course.name} yet.${ctx.state.isAdmin ? " Upload one with this course's name in Course." : " Ask your Callaway analyst."}`));
}


/* ------------------------------------------------ Course History ------------------------------------------------ */
const once = (watch) => new Promise((res) => { let un = null, done = false; const fin = (v) => { if (done) return; done = true; res(v); setTimeout(() => un?.(), 0); }; un = watch(fin); setTimeout(() => fin([]), 8000); });
const roundsCache = new Map(); // player key → { rounds, field, ds }
export async function playerData(key) {
  if (roundsCache.has(key)) return roundsCache.get(key);
  const store = await import("../store.js");
  // (update 510) the rounds they entered (Enter New Round) count too, alongside their stats file
  const entered = (async () => {
    try {
      const [{ watchPlayerRounds }, { enteredPlayers }] = await Promise.all([import("../rounds.js"), import("../roundCalc.js")]);
      const rs = await new Promise((res) => { let got = false, un = null; un = watchPlayerRounds(key, (l) => { if (got) return; got = true; res(l || []); setTimeout(() => un?.(), 0); }); setTimeout(() => { if (!got) { got = true; res([]); } }, 6000); });
      return (enteredPlayers(rs.filter((r) => r.course), () => "")[0]?.rounds || []).filter((rd) => rd.shots.length);
    } catch (err) { console.warn("entered rounds", err); return []; }
  })();
  const list = await once((cb) => store.watchClientDatasets(key, cb));
  const ds = (list || []).filter((d) => isShotData(detectColumns(d.columns || []))).sort((a, b) => (b.uploadedAt?.toMillis?.() ?? 0) - (a.uploadedAt?.toMillis?.() ?? 0))[0];
  if (!ds) { const out = { rounds: await entered, field: [], ds: null }; roundsCache.set(key, out); return out; }
  const [rows, summary, ent] = await Promise.all([store.getDatasetRows(key, ds.id, ds.chunkCount), store.getFieldStats(ds.id).catch(() => null), entered]);
  const out = { rounds: [...prepare(rows, detectColumns(ds.columns || []), key).filter((rd) => rd.shots.length), ...ent], field: summaryPlayers(summary).filter((p) => p.rounds.length), ds };
  roundsCache.set(key, out);
  return out;
}
const perRound = (rs, cat = null, dist = null) => (rs.length ? rs.reduce((t, rd) => t + rd.shots.reduce((u, s) => u + ((!cat || s.cat === cat) && (!dist || s.dist === dist) ? s.sg : 0), 0), 0) / rs.length : null);
/** (update 461) a category's distances in these rounds, nearest first */
const distsOf = (rs, cat) => { const m = new Set(); for (const rd of rs) for (const s of rd.shots) if (s.cat === cat && s.dist) m.add(s.dist); return [...m].sort((a, b) => distLead(a) - distLead(b) || a.localeCompare(b)); };
const scoring = (rs) => { let v = 0, w = 0; for (const rd of rs) for (const o of rd.obs || []) if (o.k === "scoring") { v += o.v * o.w; w += o.w; } return w ? v / w : null; };

/** (update 456) Whose numbers. (update 1587) The same for everyone: the top bar's player (the chip), followed when it changes;
    no picker on the page (the admin had a search, a coach a dropdown). A player sees theirs; a team member, one of theirs (else
    their own rounds); the admin, anyone (no one picked: none). */
export async function pickWho(ctx, onPick) {
  const state = ctx.state, team = effectiveTeam(state), adminAll = state.isAdmin && !team.preview;
  const { currentPlayer, onCurrent } = await import("../current.js");
  if (!state.isAdmin && !team.isTeam && state.profile?.clientKey) return { who: { key: state.profile.clientKey, label: state.profile.name || "You" }, node: null };
  let ownKey = null, ownLabel = "Me";
  if (adminAll) { const { myEntryKey } = await import("./dataEntry.js"); ownKey = myEntryKey(state); } else if (team.isTeam) { ownKey = team.selfKey || null; ownLabel = (team.preview ? team.name : state.profile?.name) || "Me"; }
  const names = team.isTeam ? teamLabels(team.teamAccess) : new Map();
  const ok = (k) => !!k && (adminAll || k === ownKey || !!team.teamAccess?.[k]);
  const lab = (c) => (c.key === ownKey ? ownLabel : names.get(c.key) || c.label || c.key);
  const hc = currentPlayer(), keys = Object.keys(team.teamAccess || {});
  const pref = hc && ok(hc.key) ? hc : !adminAll && ctx.previewClient && ok(ctx.previewClient.key) ? ctx.previewClient : !adminAll && keys.length === 1 ? { key: keys[0] } : !adminAll && ownKey && !keys.length ? { key: ownKey } : null;
  const who = pref ? { key: pref.key, label: lab(pref) } : null;
  const node = el("span", { class: "who-follow", hidden: true }); let lastK = who?.key || null, seen = false;
  const off = onCurrent((c) => { if (node.isConnected) seen = true; else if (seen) { off(); return; } if (!c || !ok(c.key) || c.key === lastK) return; lastK = c.key; onPick({ key: c.key, label: lab(c) }); });
  setTimeout(() => { if (!node.isConnected && !seen) seen = true; }, 5000);
  return { who, node };
}
/** Whose history: a player sees theirs; a coach picks one of their players; the admin searches. */
export async function drawHistory(ctx, course) {
  const back = el("button", { type: "button", class: "link" }, `← ${course.name}`);
  back.addEventListener("click", () => ctx.go({ name: "prepMenu", course }));
  const state = ctx.state;
  const out = el("div", { class: "ch-page" }); // (update 468: its own phone sizes)
  let who = null;
  const W = await pickWho(ctx, (p) => { who = p; show(); }); // (update 456: shared with Strategy Maps)
  who = W.who; const picker = W.node;
  mount(ctx.body, [el("p", { class: "crumb" }, back), el("section", { class: "panel" }, [el("p", { class: "pr-eyebrow" }, course.name), el("h1", {}, "Course History"), picker]), out]);

  async function show() {
    if (!who) { mount(out, el("p", { class: "empty center" }, state.isAdmin ? "Pick a player." : "No player yet.")); return; }
    mount(out, el("p", { class: "muted center ta-loading" }, "Loading…"));
    const me = who;
    let data;
    try { data = await playerData(me.key); } catch (err) { console.error(err); mount(out, el("p", { class: "empty center" }, "Couldn't load the stats. Try again.")); return; }
    if (who !== me) return;
    // (update 461) the distances open under each category; the winners' distances need the field's round detail, which
    // loads after (the page shows first, the column fills in when it's here)
    const ui = { open: new Set() };
    const draw = (detail) => mount(out, historyBody(course, me, data, ui, detail, () => draw(detail)));
    draw(null);
    if (false && data.ds && !PHONE_951) /* (update 1030: off: only the Avg Winner columns, now gone, used it) */ import("../fieldStore.js").then((m) => m.getFieldDetail(data.ds.id, data.ds.uploadedAt?.toMillis?.() ?? 0)).then((r) => { if (who === me && r?.players?.length) draw(r.players); }).catch(() => {});
  }
  show();
}

export function historyBody(course, who, { rounds, field, ds }, ui = { open: new Set() }, detail = null, redraw = () => {}, extra = null) { /* (update 1024) extra: a section shown under the first card (the Edge Here) */
  if (!ds && !rounds.length) return el("div", {}, [el("section", { class: "panel" }, el("p", { class: "empty" }, `No stats file or entered rounds for ${who.label} yet.`)), extra]); // (update 511: entered rounds count)
  const anyCourse = rounds.some((rd) => rd.course);
  const here = rounds.filter((rd) => sameCourse(rd.course, course.name));
  if (!here.length) {
    const names = [...new Set(rounds.map((rd) => rd.course).filter(Boolean))].sort();
    return el("div", {}, [el("section", { class: "panel" }, [
      el("p", { class: "empty" }, anyCourse ? `No rounds for ${who.label} at ${course.name} in the stats.` : "The stats file doesn’t have a Course column yet. Add one and re-upload it, and each player’s history at a course shows up here."),
      anyCourse && names.length ? el("p", { class: "muted small" }, `Courses in ${who.label}’s stats: ${names.slice(0, 12).join(", ")}${names.length > 12 ? `, and ${names.length - 12} more` : ""}.`) : null,
    ]), extra]);
  }
  // (update 511) against elsewhere: their rounds at every other course (not every round, this one's too)
  const elsewhere = rounds.filter((rd) => !sameCourse(rd.course, course.name));
  const all = perRound(elsewhere), mine = perRound(here);
  // the field at this course (players with 2 or more rounds here), from the shared summary
  const fieldHere = field.map((p) => ({ p, rs: p.rounds.filter((rd) => sameCourse(rd.course, course.name)) })).filter((x) => x.rs.length >= 2 || x.p.key === who.key);
  const ranked = fieldHere.map((x) => ({ key: x.p.key, v: x.p.key === who.key ? mine : perRound(x.rs), rs: x.rs })).sort((a, b) => b.v - a.v);
  const rank = tieAt(ranked, ranked.findIndex((x) => x.key === who.key), (x) => x.v) ?? 0; // (update 1398: ties as shown)
  const others = ranked.filter((x) => x.key !== who.key);
  const fieldAvg = (cat) => (others.length ? others.reduce((t, x) => t + perRound(x.rs, cat), 0) / others.length : null);
  const events = new Map();
  for (const rd of here) { const k = `${rd.event}|${rd.year}`; (events.get(k) || events.set(k, { event: rd.event, year: rd.year, end: rd.date, rs: [] }).get(k)).rs.push(rd); if (String(rd.date) > String(events.get(k).end)) events.get(k).end = rd.date; }
  // each tournament here: the finish among those who played the most rounds there (from the summary)
  const finish = (e) => {
    const played = field.map((p) => ({ p, rs: p.rounds.filter((rd) => rd.event === e.event && String(rd.year) === String(e.year)) })).filter((x) => x.rs.length);
    if (!played.length) return null;
    const cntR = ((rs) => (rs.some((r) => r.eventLevel) ? Infinity : new Set(rs.map((r) => r.roundNo || r.date)).size)), most = ((cs) => { const f = cs.filter(Number.isFinite).sort((a, b) => b - a); return f.length ? f[Math.min(f.length - 1, Math.max(3, Math.ceil(f.length * 0.1)) - 1)] : 0; })(played.map((x) => cntR(x.rs))); // (update 773: rounds, not rows)
    const list = played.filter((x) => cntR(x.rs) >= most).map((x) => ({ key: x.p.key, v: perRound(x.rs) })).sort((a, b) => b.v - a.v);
    const i = list.findIndex((x) => x.key === who.key);
    return i < 0 ? (e.rs.length < most ? "MC" : null) : `${i + 1} of ${list.length}`;
  };
  // (update 461) the winner of each tournament here (the best strokes gained per round among those who played every round),
  // from the shared summary; their distances from the field's round detail, once it's loaded
  const evHere = new Map();
  for (const p of field) for (const rd of p.rounds) if (rd.event && sameCourse(rd.course, course.name)) { const k = `${rd.event}|${rd.year}`; const e = evHere.get(k) || evHere.set(k, new Map()).get(k); (e.get(p.key) || e.set(p.key, []).get(p.key)).push(rd); }
  const winners = [...evHere].map(([k, byP]) => { const cntR = ((rs) => (rs.some((r) => r.eventLevel) ? Infinity : new Set(rs.map((r) => r.roundNo || r.date)).size)), most = ((cs) => { const f = cs.filter(Number.isFinite).sort((a, b) => b - a); return f.length ? f[Math.min(f.length - 1, Math.max(3, Math.ceil(f.length * 0.1)) - 1)] : 0; })([...byP.values()].map(cntR)); let best = null; for (const [pk, rs] of byP) { if (cntR(rs) < most) continue; const v = perRound(rs); if (v != null && (!best || v > best.v)) best = { key: pk, v, k }; } return best; }).filter(Boolean);
  const detailBy = new Map((detail || []).map((p) => [p.key, p]));
  const winAvg = (cat = null, dist = null) => {
    const vs = winners.map((w) => {
      if (!dist) { const rs = evHere.get(w.k).get(w.key); return perRound(rs, cat); }
      const p = detailBy.get(w.key); if (!p) return null;
      const [ev, yr] = w.k.split("|"); const rs = p.rounds.filter((rd) => rd.event === ev && String(rd.year) === yr);
      return rs.length ? perRound(rs, cat, dist) : null;
    }).filter((v) => v != null);
    return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
  };
  const sc = scoring(here), scAll = scoring(elsewhere);
  // (update 511) as the PDF: the shots (category and distance) they gain and lose most here against elsewhere
  const CN = Object.fromEntries(CATEGORIES), dl = [], seen = new Set();
  const nAt = (rs, c, d) => rs.reduce((t, rd) => t + rd.shots.reduce((u, x) => u + (x.cat === c && x.dist === d ? x.w || 1 : 0), 0), 0);
  for (const rd of here) for (const x of rd.shots) { if (!x.cat || !x.dist) continue; const k = `${x.cat}|${x.dist}`; if (seen.has(k)) continue; seen.add(k); if (nAt(here, x.cat, x.dist) < 4) continue; const a = perRound(here, x.cat, x.dist), b = perRound(elsewhere, x.cat, x.dist); if (a != null && b != null) dl.push({ cat: x.cat, dist: x.dist, d: a - b, a, b }); }
  const gains = dl.filter((x) => x.d > 0.005).sort((a, b) => b.d - a.d).slice(0, 5), losses = dl.filter((x) => x.d < -0.005).sort((a, b) => a.d - b.d).slice(0, 5);
  const shotTable = (title, list) => el("div", {}, [el("h3", {}, title), el("div", { class: "table-scroll" }, el("table", { class: "plain ch-t" }, [
    el("thead", {}, el("tr", {}, [el("th", {}, "Shot"), el("th", { class: "num" }, "Here"), el("th", { class: "num" }, "Elsewhere"), el("th", { class: "num" }, "Diff")])),
    el("tbody", {}, list.length ? list.map((x) => el("tr", {}, [el("td", {}, `${CN[x.cat] || x.cat} \u00b7 ${x.dist}`), el("td", { class: `num ${sgCls(x.a)}` }, fmtSG(x.a)), el("td", { class: `num ${sgCls(x.b)}` }, fmtSG(x.b)), el("td", { class: `num ${sgCls(x.d)}` }, el("strong", {}, fmtSG(x.d)))])) : el("tr", {}, el("td", { colspan: "4", class: "muted" }, "None")))]))]);
  const rdName = (rd) => `${rd.event || ""} ${rd.year || ""}${rd.roundNo ? ` \u00b7 Round ${rd.roundNo}` : ""}`.trim();
  const best = [...here].sort((a, b) => perRound([b]) - perRound([a]));
  const dateTxt = (d) => { const x = new Date(d); return isNaN(x) ? d : x.toLocaleDateString(undefined, { month: "numeric", day: "numeric", year: "2-digit" }); };
  return el("div", {}, [
    extra, /* (update 1025: the Edge Here first) */
    el("section", { class: "panel" }, [
      ui.noName ? null : el("h2", { class: "ch-name" }, who.label), /* (update 1489: inside Course Insights' player section, its title names them) */
      el("div", { class: "pr-tiles" }, [
        tile("Rounds here", String(here.length), "", `${events.size} tournament${events.size === 1 ? "" : "s"}`),
        tile("SG / round here", SG(mine), sgCls(mine), `${SG(all)} elsewhere (${elsewhere.length} round${elsewhere.length === 1 ? "" : "s"})`), // (update 768: no Elsewhere card: its number is here)
        tile("Here vs elsewhere", SG(mine - all), sgCls(mine - all), "strokes per round"), /* (update 1489: every round here against every round elsewhere, all seasons: Course Insights' Course History too) */
        // (update 525) one card: the best round here, and under it the toughest
        (() => { const yr = (rd) => `(${[rd.year || String(rd.date || "").slice(0, 4), rd.roundNo ? `R${rd.roundNo}` : null].filter(Boolean).join(" \u00b7 ")})`;
          const b0 = best[0], w0 = best.at(-1), bv = perRound([b0]), wv = perRound([w0]);
          return el("div", { class: "pr-tile ch-best", title: `${rdName(b0)}${here.length >= 2 ? `; toughest: ${rdName(w0)}` : ""}` }, [el("span", { class: "pr-tile-k" }, "Best round here"),
            el("strong", {}, [el("span", { class: sgCls(bv) }, SG(bv)), " ", el("span", { class: "ch-best-when" }, yr(b0))]),
            here.length >= 2 ? el("span", { class: "pr-tile-s" }, ["Toughest here: ", el("b", { class: sgCls(wv) }, SG(wv)), ` ${yr(w0)}`]) : null]); })(),
        rank && ranked.length > 1 ? tile("Rank here", `${rank} of ${ranked.length}`, "", "players with 2+ rounds here") : null,
        sc != null ? tile("Scoring avg here", sc.toFixed(2), scAll != null ? (sc < scAll ? "pos" : sc > scAll ? "neg" : "") : "", scAll != null ? `${scAll.toFixed(2)} elsewhere` : "") : null,
      ].filter(Boolean)),
  /* (update 1024) the tournaments here in this card */
      el("div", { class: "ch-tourn" }, [/* (update 1027: no heading) */ el("div", { class: "table-scroll" }, el("table", { class: "plain ch-t" }, [
      el("thead", {}, el("tr", {}, [el("th", {}, "Date"), el("th", {}, "Tournament"), el("th", { class: "num" }, "Rds"), el("th", { class: "num" }, "SG / round"), el("th", { class: "num" }, "Finish")])),
      el("tbody", {}, [...events.values()].sort((a, b) => String(b.end).localeCompare(String(a.end))).map((e) => { const v = perRound(e.rs); return el("tr", {}, [el("td", {}, dateTxt(e.end)), el("td", {}, e.event), el("td", { class: "num" }, String(e.rs.length)), el("td", { class: `num ${sgCls(v)}` }, fmtSG(v)), el("td", { class: "num" }, finish(e) || "—")]); })),
    ])),
    ])
    ]),
    el("section", { class: "panel" }, [el("h2", {}, "By category"), el("p", { class: "muted small" }, "Tap a category for its distances." /* (update 1030: no Avg Winner / Diff from Winner columns) */), el("div", { class: "table-scroll" }, el("table", { class: "plain ch-t" }, [
      el("thead", {}, el("tr", {}, [el("th", {}, "Category"), el("th", { class: "num" }, "Here"), el("th", { class: "num" }, "Elsewhere"), el("th", { class: "num" }, "Diff")])), // (update 506)
      el("tbody", {}, [[null, "Total"], ...CATEGORIES].flatMap(([k, l]) => {
        const h = perRound(here, k), a = perRound(elsewhere, k);
        const ds = k ? distsOf(here, k) : [];
        const open = k && ui.open.has(k);
        const tr = el("tr", { class: ds.length ? "sg-tap" : "", ...(ds.length ? { role: "button", tabindex: "0", "aria-expanded": String(!!open) } : {}) }, [
          el("td", {}, [ds.length ? el("span", { class: "sg-exp", "aria-hidden": "true" }, open ? "\u25BE " : "\u25B8 ") : null, l]),
          el("td", { class: `num ${sgCls(h)}` }, fmtSG(h)), el("td", { class: `num ${sgCls(a)}` }, fmtSG(a)), el("td", { class: `num ch-fill ${sgCls(h - a)}` }, fmtSG(h - a))]); /* (update 525: the two differences as filled cells) */
        if (ds.length) { const flip = () => { ui.open.has(k) ? ui.open.delete(k) : ui.open.add(k); redraw(); }; tr.addEventListener("click", flip); tr.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); } }); }
        if (!open) return [tr];
        return [tr, ...ds.map((d) => { const hd = perRound(here, k, d), ad = perRound(elsewhere, k, d);
          return el("tr", { class: "cmp-sub cmp-deep" }, [el("td", {}, d), el("td", { class: `num ${sgCls(hd)}` }, fmtSG(hd)), el("td", { class: `num ${sgCls(ad)}` }, fmtSG(ad)), el("td", { class: `num ch-fill ${sgCls(hd - ad)}` }, fmtSG(hd - ad))]); })];
      })),
    ]))]),
    // (update 511) the shots they're better and worse at here, against elsewhere (per round)
    el("section", { class: "panel" }, [el("h2", {}, "Here against elsewhere, by shot"), el("p", { class: "muted small" }, "Strokes gained per round from each kind of shot (4 or more here), here against their rounds at other courses."),
      el("div", { class: "ch-two" }, [shotTable("Better here", gains), shotTable("Worse here", losses)])]),
  ]);
}

/** (update 1200) Course Insights' player card: each tournament here (the year, the finish), the best finish, the edge here
 *  (strokes gained a round here against elsewhere) and each part of the game a round against the Top 10 finishers here.
 *  null when they have no rounds here. */
export function hereSummary(course, who, { rounds, field }) {
  const here = (rounds || []).filter((rd) => sameCourse(rd.course, course.name)); if (!here.length) return null;
  const elsewhere = rounds.filter((rd) => !sameCourse(rd.course, course.name));
  const cntR = (rs) => (rs.some((r) => r.eventLevel) ? Infinity : new Set(rs.map((r) => r.roundNo || r.date)).size);
  const mostOf = (cs) => { const f = cs.filter(Number.isFinite).sort((a, b) => b - a); return f.length ? f[Math.min(f.length - 1, Math.max(3, Math.ceil(f.length * 0.1)) - 1)] : 0; };
  const byEv = new Map(); for (const p of field || []) for (const rd of p.rounds) if (rd.event && sameCourse(rd.course, course.name)) { const k = `${rd.event}|${rd.year}`, e = byEv.get(k) || byEv.set(k, new Map()).get(k); (e.get(p.key) || e.set(p.key, []).get(p.key)).push(rd); }
  const mine = new Map(); for (const rd of here) { const k = `${rd.event}|${rd.year}`; (mine.get(k) || mine.set(k, { event: rd.event, year: String(rd.year || ""), end: rd.date, rs: [] }).get(k)).rs.push(rd); }
  const top10 = [], evs = [];
  for (const [k, byP] of byEv) { const most = mostOf([...byP.values()].map(cntR)), list = [...byP].filter(([, rs]) => cntR(rs) >= most).map(([key, rs]) => ({ key, rs, v: perRound(rs) })).sort((a, b) => b.v - a.v);
    top10.push(...list.slice(0, 10).flatMap((x) => x.rs));
    const m = mine.get(k); if (!m) continue; const i = list.findIndex((x) => x.key === who.key);
    evs.push({ ...m, pos: i >= 0 ? i + 1 : null, of: list.length, fin: i >= 0 ? `${i + 1}${["th", "st", "nd", "rd"][(i + 1) % 100 >= 11 && (i + 1) % 100 <= 13 ? 0 : (i + 1) % 10] || "th"}` : m.rs.length < most ? "MC" : "—" }); }
  for (const [k, m] of mine) if (!byEv.has(k)) evs.push({ ...m, pos: null, of: 0, fin: "—" });
  evs.sort((a, b) => String(b.year).localeCompare(String(a.year)) || String(b.end).localeCompare(String(a.end)));
  const best = evs.filter((e) => e.pos).sort((a, b) => a.pos - b.pos)[0] || null;
  const cats = CATEGORIES.map(([c, l]) => { const a = perRound(here, c), b = top10.length ? perRound(top10, c) : null; return { k: l, v: a != null && b != null ? a - b : null, me: a, top: b }; }).filter((x) => x.v != null); /* (update 1204: both numbers, for the dumbbells) */
  return { here: here.length, events: evs, best, edge: elsewhere.length ? perRound(here) - perRound(elsewhere) : null, cats, nTop: top10.length };
}

/* (update 1636) the rounds here from the course maps' shot-by-shot data, in the stats file's shape, so the page's player section
   counts the same rounds as Player Outlook. (update 1640) always (not only when the map had more years), and from every map of
   the course (maps: this one and the others of the same course, each tournament set-up's own). Each round's strokes gained: the
   field's average on each hole that round (its map's scorecards) less the score; by part of the game, the player's own shots, the
   others' map averages. null: no shots of theirs. */
export async function mapHerePd(course, pd, maps, { I, trails, meKey, meKeys = new Set([meKey]) }) {
  if (!pd || !trails?.length) return null;
  const [CH, CS] = await Promise.all([import("../courseHeat.js"), import("../courseShots.js")]);
  const cardsOf = new Map(); for (const m of [].concat(maps || [])) { let J = {}; if (m?.cardsChunks) try { J = JSON.parse((await CH.readChunks(m.id, "cards", m.cardsChunks)) || "{}"); } catch (e) { console.warn("map scorecards", m.name, e); } cardsOf.set(m.id, J); }
  const catP = I?.sg?.cat?.p || {}, E = I?.sg?.E || {}, byKey = new Map(), names = new Map();
  /* each stats round's date, by year · tournament · round, for the table */
  const dates = new Map(); for (const p of [{ rounds: pd.rounds || [] }, ...(pd.field || [])]) for (const rd of p.rounds || []) if (rd.year && rd.roundNo && rd.date) dates.set(`${rd.year}|${rd.roundNo}|${String(rd.event || "").toLowerCase()}`, rd.date);
  const dateOf = (y, r, ev) => { const lo = String(ev || "").toLowerCase(); for (const [k, d] of dates) { const [yy, rr, e] = k.split("|"); if (yy === String(y) && rr === String(r) && (e === lo || (e && lo && (e.includes(lo) || lo.includes(e))))) return d; } return String(y); };
  /* the others: their full rounds on the map's scorecards; the field's average on each hole, each round */
  const faOf = new Map(), cardEv = {};
  for (const [mid, J] of cardsOf) for (const [ck, Y] of Object.entries(J || {})) { const y = String(ck).split("|")[0], two = String(ck).includes("|"); cardEv[`${mid}|${y}`] = cardEv[`${mid}|${y}`] || Y.event;
  for (const [r, ps] of Object.entries(Y.rounds || {})) {
    const fa = Array.from({ length: 18 }, (_, h) => { let t = 0, n = 0; for (const a of Object.values(ps)) if (a?.[h] > 0) { t += a[h]; n++; } return n ? t / n : null; });
    faOf.set(`${mid}|${y}|${two ? Y.event : ""}|${r}`, fa); if (!two) faOf.set(`${mid}|${y}||${r}`, fa);
    for (const [k, a] of Object.entries(ps)) { if (meKeys.has(k) || !a || a.length < 18 || a.some((v) => !(v > 0)) || fa.some((v) => v == null)) continue;
      const tot = a.reduce((t, v, h) => t + (fa[h] - v), 0), score = a.reduce((t, v) => t + v, 0), shots = [], cp = catP[k];
      if (cp?.[0]) ["OTT", "APP", "ARG", "PUTT"].forEach((c, i) => shots.push({ cat: c, sg: (cp[i + 1] || 0) / cp[0], w: 1 }));
      shots.push({ cat: null, sg: tot - shots.reduce((t, s) => t + s.sg, 0), w: 0 });
      (byKey.get(k) || byKey.set(k, []).get(k)).push({ course: course.name, event: Y.event || "", year: y, roundNo: Number(r), date: dateOf(y, r, Y.event), shots, obs: [{ k: "scoring", v: score, w: 1 }], fromMap: true });
      if (Y.names?.[k]) names.set(k, Y.names[k]); } } }
  /* (update 1639) theirs: every round of their shots here, grouped as Player Outlook groups them (trailRounds), so the counts agree.
     Strokes gained on the holes they have a score for (the field's average there that round, else on that hole over all the map's
     years); the scoring average only from rounds with all 18 holes scored */
  const holeFa = (h) => { const F = I?.holes?.[h]?.field; return F?.n ? (I.holes[h].par || 0) + F.sum / F.n : null; };
  for (const R of CS.trailRounds(trails).values()) {
    const fa = faOf.get(`${R.m}|${R.y}|${R.e}|${R.r}`) || faOf.get(`${R.m}|${R.y}||${R.r}`) || null, into = {}, byD = {}; let tot = 0, score = 0, n = 0;
    for (const [h, t] of R.holes) { if (t.s == null || !t.par) continue; const f = fa?.[h - 1] ?? holeFa(h); if (f == null) continue;
      const sc = t.par + t.s; tot += f - sc; score += sc; n++; CS.holeCatSG(t, f, sc, E, into, byD); }
    /* (update 1649) each part of the game split by distance band (for Here against elsewhere, by shot, and By category's
       distances); what has no band (tee shots, a shot with no distance) stays on the part of the game, so its total is unchanged */
    const shots = Object.entries(into).flatMap(([c, v]) => { const ds = Object.entries(byD).filter(([k]) => k.startsWith(`${c}|`)).map(([k, o]) => ({ cat: c, dist: k.slice(c.length + 1), sg: o.sg, w: o.n }));
      const rest = v - ds.reduce((t, s) => t + s.sg, 0); return [...ds, ...(ds.length && Math.abs(rest) < 1e-9 ? [] : [{ cat: c, sg: rest, w: ds.length ? 0 : 1 }])]; }); shots.push({ cat: null, sg: tot - shots.reduce((t, s) => t + s.sg, 0), w: 0 });
    const ev = R.e || cardEv[`${R.m}|${R.y}`] || "";
    (byKey.get(meKey) || byKey.set(meKey, []).get(meKey)).push({ course: course.name, event: ev, year: R.y, roundNo: Number(R.r), date: dateOf(R.y, R.r, ev), shots, obs: n === 18 ? [{ k: "scoring", v: score, w: 1 }] : [], fromMap: true }); }
  const mine = byKey.get(meKey) || []; if (!mine.length) return null;
  const away = (rs) => (rs || []).filter((rd) => !sameCourse(rd.course, course.name));
  const field = (pd.field || []).map((p) => ({ ...p, rounds: [...away(p.rounds), ...(byKey.get(p.key) || [])] }));
  const have = new Set(field.map((p) => p.key)); for (const [k, rs] of byKey) if (!have.has(k)) field.push({ key: k, name: names.get(k) || k, rounds: rs });
  return { ...pd, rounds: [...away(pd.rounds), ...mine], field, fromMap: true };
}
