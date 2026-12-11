// (update 1049) Stats › Equipment: three pages, each by product type (Driver, Fairway, Hybrid, Irons, Wedges, Putter, Ball):
//   • Product Count: every brand's players in the dates picked, each model's active players (in play at their latest event),
//     players who tried it, retention and market share, and who uses what
//   • Product Changes: at one tournament, who switched into a brand and who switched out of it (against each player's
//     previous event with that product type), and model changes within the brand
//   • Entry List: a coming tournament's field (the live feed's entry lists) with what each player has in play now
// From the stats file's equipment on every shot (each shot's club type, brand and model, and the ball). Who may open it:
// the admin, and anyone with Equipment ticked on User Access.
import { el, mount, byTour } from "../ui.js";
import { gearInfo, statDef, fmtStat } from "../sg.js";
import { currentPlayer, onCurrent } from "../current.js";
import * as TP from "../tourPick.js"; // (update 1124: the top bar's tour)
import { pmSel } from "../sgPremium.js"; // (update 1232: the season and tournament pills, as on Stats)
import { bootLog } from "../perf.js"; /* (update 1114) the steps after the shot detail is read, for the Performance readout (a phone reloaded there) */

const KINDS = [["Driver", "Driver"], ["Fairway Wood", "Fairway"], ["Hybrid", "Hybrid"], ["Non-Driver", "Non-Driver"], ["Non-Driver Iron", "Non-Dr. Irons"] /* (update 1391) */, ["Iron", "Irons"], ["Wedge", "Wedges"], ["Putter", "Putter"], ["Ball", "Ball"]];
const PAGES = [["count", "Product Count"], ["changes", "Product Changes"], ["entry", "Entry List"]];
const LS = "ta.equip";
// (1051) the stats shown for each type of product (only those in the data): driving yds and fairways, greens and proximity, up & downs, putts made
const KSTATS = { Driver: ["drive", "fwy"], "Non-Driver": ["drive", "fwy"], "Non-Driver Iron": ["drive", "fwy"], "Fairway Wood": ["drive", "fwy", "hitGreen", "prox"], Hybrid: ["hitGreen", "prox"], Iron: ["hitGreen", "prox"], Wedge: ["hitGreen", "prox", "ud"], Putter: ["make"], Ball: ["drive", "fwy"] };
const STAT_KEYS = new Set(Object.values(KSTATS).flat());
const phone = () => { try { return matchMedia("(hover: none) and (pointer: coarse)").matches; } catch { return false; } };
const pct = (v) => (v == null || !Number.isFinite(v) ? "—" : `${(v * 100).toFixed(v > 0 && v < 0.1 ? 1 : 0)}%`);
const dTxt = (d) => { const t = Date.parse(`${String(d || "").slice(0, 10)}T12:00:00`); return Number.isFinite(t) ? new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "2-digit" }) : "—"; };
const last = (n) => String(n || "").replace(/\s*\(.*\)\s*$/, "").trim();
const nk = (n) => String(n || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s*\(.*\)\s*$/, "").replace(/[^a-z0-9\s,]/g, "").split(/[\s,]+/).filter(Boolean).sort().join(" ");

let ST = { page: "count", kind: "Driver", brand: null, tour: null, year: null, ev: null, fev: null, model: null, fbrand: null };
try { ST = { ...ST, ...JSON.parse(localStorage.getItem(LS) || "{}") }; } catch { /* */ }
const save = () => { try { localStorage.setItem(LS, JSON.stringify({ page: ST.page, kind: ST.kind, brand: ST.brand, tour: ST.tour, cview: ST.cview })); } catch { /* */ } };

// ---- the data: each player's product of each type at each event (the model on most of their shots that week) ----
const memo = new Map();
async function newestDs() {
  const { watchNewestDataset } = await import("../fieldSummary.js");
  return new Promise((resolve) => { let done = false, stop = () => {}; stop = watchNewestDataset((d) => { if (done) return; done = true; setTimeout(() => stop(), 0); resolve(d); }); });
}
async function loadData(tour) {
  const ds = await newestDs(); if (!ds) return { why: "No stats file yet." };
  const at = ds.uploadedAt?.toMillis?.() ?? 0, FS = await import("../fieldStore.js");
  const info = await FS.detailTours(ds.id), tours = info?.tours || [];
  const T = tour && tours.includes(tour) ? tour : tours.length > 1 && phone() ? tours[0] : tours.length > 1 ? "all" : undefined;
  const mk = `${ds.id}|${at}|${T ?? ""}`; if (memo.has(mk)) return memo.get(mk);
  memo.clear(); // (one copy: a different tour lets the last one go)
  const p = (async () => {
    const res = await FS.getFieldDetail(ds.id, at, { ...(T !== undefined ? { tour: T } : {}), newest: phone() ? 1 : 3 });
    if (!res?.players?.length) return { why: res?.why === "phone" ? "The shot detail is too big for this phone. Open Equipment on a computer." : "The stats file has no shot detail with equipment yet.", tours };
    bootLog(`equipment: adding up ${res.players.length} players`);
    const events = new Map(), players = new Map(), kinds = new Set();
    for (const p0 of res.players) {
      const P = { key: p0.key, name: p0.name || p0.key, uses: new Map(), prod: new Map() }, by = new Map(); // by: evKey -> Map(val -> shots)
      // (1051) each product's usage and performance: events, rounds, shots, strokes gained on its shots, and its stats (yds, %, ft)
      const PO = (v, ek, d) => { const pm = P.prod.get(v) || P.prod.set(v, new Map()).get(v), o = pm.get(ek) || pm.set(ek, { rds: 0, shots: 0, sg: 0, sgN: 0, first: d, last: d, st: {} }).get(ek); if (d && (!o.first || d < o.first)) o.first = d; if (d && (!o.last || d > o.last)) o.last = d; return o; };
      for (const rd of p0.rounds) {
        const y = String(rd.year || String(rd.date || "").slice(0, 4)), ek = `${rd.event}|${y}`, d = String(rd.date || "").slice(0, 10);
        const E = events.get(ek) || events.set(ek, { key: ek, name: rd.event, year: y, start: d, end: d, tour: rd.tour || "" }).get(ek); if (d && d > E.end) E.end = d; if (d && d < E.start) E.start = d;
        const m = by.get(ek) || by.set(ek, new Map()).get(ek);
        const add = (v) => { if (v) m.set(v, (m.get(v) || 0) + 1); };
        for (const s of rd.shots) { add(s.gear); if (s.ball) add(`Ball|${s.ball}`); }
        for (const o of rd.obs || []) { add(o.gear); if (o.ball) add(`Ball|${o.ball}`); }
        const inRd = new Set();
        for (const s of rd.shots) for (const v of [s.gear, s.ball ? `Ball|${s.ball}` : null]) { if (!v) continue; const o = PO(v, ek, d); inRd.add(o); o.shots += s.w || 1; if (Number.isFinite(s.sg)) { o.sg += s.sg; o.sgN += s.w || 1; } }
        for (const x of rd.obs || []) for (const v of [x.gear, x.ball ? `Ball|${x.ball}` : null]) { if (!v || !Number.isFinite(x.v) || !STAT_KEYS.has(x.k)) continue; const o = PO(v, ek, d); inRd.add(o); const a = o.st[x.k] || (o.st[x.k] = [0, 0]), w = x.w || 1; a[0] += x.v * w; a[1] += w; }
        for (const o of inRd) o.rds++;
      }
      for (const [ek, m] of by) {
        const best = new Map(); // kind -> [val, n]
        for (const [v, n] of m) { const k = gearInfo(v).kind; if (!k) continue; const b = best.get(k); if (!b || n > b[1]) best.set(k, [v, n]); }
        for (const [k, [v]] of best) { kinds.add(k); (P.uses.get(k) || P.uses.set(k, []).get(k)).push({ ek, val: v }); }
      }
      for (const L of P.uses.values()) L.sort((a, b) => String(events.get(a.ek).end).localeCompare(String(events.get(b.ek).end)));
      if (P.uses.size) players.set(P.key, P);
    }
    bootLog(`equipment: added up (${players.size} players with equipment, ${events.size} events)`);
    const years = [...new Set([...events.values()].map((e) => e.year))].sort().reverse();
    const byName = new Map(); for (const P of players.values()) byName.set(nk(P.name), P);
    return { events, players, kinds, years, tours, tour: T, byName };
  })().catch((e) => { memo.delete(mk); console.warn("equipment", e); return { why: `Couldn’t read the shot detail (${e?.message || e}).`, tours }; });
  memo.set(mk, p); return p;
}
import("../memory.js").then((m) => m.onFree("stats", "equipment", () => { if (!memo.size) return false; memo.clear(); })).catch(() => {});

const brandOf = (v) => gearInfo(v).brand || "—", modelOf = (v) => gearInfo(v).model || gearInfo(v).brand || "—";
const prodTxt = (v) => `${brandOf(v)} ${modelOf(v) === brandOf(v) ? "" : modelOf(v)}`.trim();

// ---- the page ----
export function equipTab(box, me = null) {
  const root = el("div", { class: "eq" }); mount(box, root);
  // (1059) the player is the main menu bar's only (Stats' own player search is hidden here); none: no player card
  me = currentPlayer() || null;
  const unCur = onCurrent((p) => { if (!root.isConnected) { unCur(); return; } me = p || null; draw(); });
  for (const x of document.querySelectorAll(".analyze-picker")) x.style.display = "none"; /* (Stats shows it again on its other views) */
  const head = el("div", { class: "eq-head" }), body = el("div", { class: "eq-body" }, el("p", { class: "muted ta-loading" }, "Reading every player’s equipment…"));
  mount(root, [head, body]);
  let D = null;
  const seg = (items, cur, on, label, cls = "") => { const s = el("div", { class: `seg small eq-seg ${cls}`, role: "group", "aria-label": label });
    mount(s, items.map(([k, t]) => { const b = el("button", { type: "button", class: `seg-btn${cur === k ? " on" : ""}`, "aria-pressed": String(cur === k) }, t); b.addEventListener("click", () => { if (cur !== k) on(k); }); return b; })); return s; };
  const drawHead = () => {
    /* (1055) before the data is read: the types it had last time (no flash of types it doesn't have); none remembered: no toggle yet */
    let seen = null; try { seen = JSON.parse(localStorage.getItem("ta.equip.kinds") || "null"); } catch { /* */ }
    if (D?.kinds) { seen = KINDS.filter(([k]) => D.kinds.has(k)).map(([k]) => k); try { localStorage.setItem("ta.equip.kinds", JSON.stringify(seen)); } catch { /* */ } }
    const kinds = Array.isArray(seen) ? KINDS.filter(([k]) => seen.includes(k)) : [];
    if (D?.kinds && !D.kinds.has(ST.kind)) ST.kind = kinds[0]?.[0] || "Driver";
    /* (update 1100) the tours: at the top, the same segmented style as the other filters */
    const tourPills = null && D?.tours?.length > 1 ? seg([...[...D.tours].sort(byTour()).map((t) => [t, t]), ...(phone() ? [] : [["all", "All"]])], D.tour ?? "all", (v) => { ST.tour = v; save(); load(); }, "Tour", "eq-tours") : null;
    mount(head, [
      el("div", { class: "eq-top" }, [el("p", { class: "fx-eyebrow" }, "Equipment"), el("h2", { class: "eq-title" }, PAGES.find(([k]) => k === ST.page)[1])]),
      tourPills,
      seg(PAGES, ST.page, (k) => { ST.page = k; save(); drawHead(); draw(); }, "Page", "eq-pages"),
      kinds.length ? el("div", { class: "eq-kinds-wrap" }, seg(kinds, ST.kind, (k) => { ST.kind = k; ST.model = null; save(); drawHead(); draw(); }, "Product type", "eq-kinds")) : el("div", { class: "eq-kinds-ph", "aria-hidden": "true" }),
      fbox]);
  };
  const fbox = el("div", { class: "eq-filters eq-topf" });
  /* (update 1124) the top bar's tour (All is "all" here; a phone reads one tour at a time, so the first); the tour read goes back to the top bar */
  const load = async () => { mount(body, el("p", { class: "muted ta-loading" }, "Reading every player’s equipment…")); const g = TP.getTour(); ST.tour = g === TP.ALL_TOURS ? "all" : g; D = await loadData(ST.tour); if (!root.isConnected) return;
    if (D?.tours?.length) TP.setTourOptions(D.tours, { field: true }); if (D?.tour) TP.showing(D.tour === "all" ? TP.ALL_TOURS : D.tour); drawHead(); draw(); }; // (update 1232: every tour in the data, whoever's picked: this page is the whole field)
  { const offT = TP.onTour(() => { if (!root.isConnected) { offT(); return; } load(); }); }
  const draw = () => { fm = null; if (!D) return; if (!D.why) drawFilters(); if (D.why) { mount(body, el("div", { class: "panel eq-panel" }, el("p", { class: "muted" }, D.why))); return; }
    try { bootLog(`equipment: drawing ${ST.page}`); mount(body, ST.page === "changes" ? changesPage() : ST.page === "entry" ? entryPage() : [playerPanel(), countPage()]); bootLog(`equipment: drawn (${body.getElementsByTagName("*").length} elements)`); /* (1054) the player's products on Product Count only */ } catch (e) { console.error(e); mount(body, el("p", { class: "muted" }, `This couldn’t be drawn (${e?.message || e}).`)); } };
  const meP = () => (me ? D?.players?.get(me.key) || D?.byName?.get(nk(me.label || String(me.key || "").replace(/^c_/, ""))) || null : null);
  const isMe = (P) => P && meP() === P;
  const sel = () => meP(); /* (1052) the site's player (top right) only */
  const tap = (tr) => tr;

  // (1053) the filters at the top: season and tournament (Count and Changes); the entry list's tournament (Entry List)
  let fm = null; /* (1057) the filters worked out once a drawing, not on every product of every player */
  const kindEvs = () => fm?.evs || (fm = { ...(fm || {}), evs: [...new Set([...D.players.values()].flatMap((P) => (P.uses.get(ST.kind) || []).map((u) => u.ek)))].filter(inYear).map((ek) => D.events.get(ek)).sort((a, b) => String(b.end).localeCompare(String(a.end))) }).evs;
  const evNow = () => { if (fm && "ev" in fm) return fm.ev; if (ST.page === "entry") return null; const evs = kindEvs(); if (ST.ev && !evs.some((e) => e.key === ST.ev)) ST.ev = null; fm.ev = ST.ev || (ST.page === "changes" ? evs[0]?.key || null : null); return fm.ev; };
  const okEk = (ek) => { if (ST.page === "entry") return true; const e = evNow(); return e ? ek === e : inYear(ek); };
  let entrySel = null;
  const drawFilters = () => {
    if (ST.page === "entry") { mount(fbox, entrySel || []); return; }
    const evs = kindEvs(), cur = evNow();
    /* (update 1232) the tournament: a pill menu in the same style as Stats' (outlined, like its Filters pill) */
    const es = pmSel("Tournament", "ghost eq-evpill", [...(ST.page === "changes" ? [] : [["", "All tournaments"]]), ...evs.map((e) => [e.key, `${e.name} · ${dTxt(e.end)}`])], cur || "", (v) => { ST.ev = v || null; ST.model = null; draw(); });
    mount(fbox, el("div", { class: "pm-pills eq-pills" }, [yearSel(), evs.length ? es : null].filter(Boolean)));
  };
  // the season picker (shared by Count and Changes)
  const yearSel = () => { if (!ST.year || !(ST.year === "all" || D.years.includes(ST.year))) ST.year = D.years[0] || "all";
    /* (update 1232) the season: the gold year pill, as on Stats and Rankings */
    return pmSel("Season", "on eq-yrpill", [...D.years.map((y) => [y, y]), ["all", "All seasons"]], ST.year, (v) => { ST.year = v; ST.ev = null; ST.model = null; draw(); }); };
  const inYear = (ek) => { if (!ST.year || !(ST.year === "all" || D.years.includes(ST.year))) ST.year = D.years[0] || "all"; return ST.year === "all" || D.events.get(ek)?.year === ST.year; };
  const tile = (label, big, sub, cls = "") => el("div", { class: `tr-sc-card eq-kpi ${cls}` }, [el("span", { class: "tr-sc-l" }, label), el("b", {}, big), sub ? el("small", {}, sub) : null]);
  const table = (heads, rows, numFrom = 99, cls = "") => el("div", { class: "tr-lb-wrap eq-tw" }, el("table", { class: `tr-lb-t eq-t ${cls}` }, [el("thead", {}, el("tr", {}, heads.map((h, i) => el("th", { class: i >= numFrom ? "num" : null }, h)))),
    el("tbody", {}, rows.length ? rows : [el("tr", {}, el("td", { colspan: String(heads.length), class: "muted" }, "None."))])]));
  const brandPick = (brands, onPick) => { // brands: [[brand, count, share]]
    const mx = Math.max(1, ...brands.map((b) => b[1]));
    return el("div", { class: "eq-brands", role: "list" }, brands.map(([b, n, sh]) => { const on = ST.brand === b, btn = el("button", { type: "button", class: `eq-brand${on ? " on" : ""}`, "aria-pressed": String(on), role: "listitem" }, [
      el("span", { class: "eq-bn" }, b), el("span", { class: "eq-bbar" }, el("i", { style: `width:${((n / mx) * 100).toFixed(1)}%` })), el("span", { class: "eq-bv" }, [String(n), sh != null ? el("small", {}, typeof sh === "string" ? ` ${sh}` : ` ${pct(sh)}`) : null])]);
      btn.addEventListener("click", () => onPick(b)); return btn; })); };

  // ---- (1051) the player picked: every product they've used, with its usage and performance ----
  const filt = (cap) => { const e = evNow(), t = ST.page === "entry" ? "in every season loaded" : e ? `at ${D.events.get(e).name}` : ST.year === "all" ? "in every season loaded" : `in ${ST.year}`; return cap ? t[0].toUpperCase() + t.slice(1) : t; };

  // (1058) tables sorted by tapping a column's header (again: the other way), and rows that open to show more under them
  const SORT = {}, OPEN = {};
  function stable(id, cols, items, { key, expand = null, cls = "", rowCls = null, title = "" } = {}) {
    const wrap = el("div", { class: "tr-lb-wrap eq-tw" });
    const render = () => {
      const s = SORT[id], list = s ? [...items].sort((a, b) => { const x = cols[s.i].v(a), y = cols[s.i].v(b); if (x == null || x === "") return y == null || y === "" ? 0 : 1; if (y == null || y === "") return -1; return (typeof x === "string" ? x.localeCompare(y) : x - y) * s.dir; }) : items;
      const ths = cols.map((c, i) => { const on = s?.i === i, th = el("th", { class: `eq-sort${c.num ? " num" : ""}${c.hide ? " eq-hide-s" : ""}${on ? " on" : ""}`, tabindex: "0", "aria-sort": on ? (s.dir > 0 ? "ascending" : "descending") : "none", title: "Sort" }, [c.h, el("span", { class: "eq-arr", "aria-hidden": "true" }, on ? (s.dir > 0 ? " ▲" : " ▼") : "")]);
        const go = () => { SORT[id] = on ? { i, dir: -s.dir } : { i, dir: c.num ? -1 : 1 }; render(); }; th.addEventListener("click", go); th.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); }); return th; });
      const body = [];
      for (const it of list) { const k = key(it), open = expand && OPEN[id] === k;
        const tr = el("tr", { class: `${expand ? "eq-row" : ""}${open ? " on" : ""} ${rowCls?.(it) || ""}`.trim() || null, ...(expand ? { tabindex: "0", "aria-expanded": String(open), title } : {}) }, cols.map((c) => el("td", { class: `${c.num ? "num " : ""}${c.hide ? "eq-hide-s " : ""}${c.tdCls?.(it) || ""}`.trim() || null }, c.td(it))));
        if (expand) { const go = () => { OPEN[id] = open ? null : k; render(); }; tr.addEventListener("click", go); tr.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); }); }
        body.push(tr); if (open) body.push(el("tr", { class: "eq-exp" }, el("td", { colspan: String(cols.length) }, expand(it)))); }
      mount(wrap, el("table", { class: `tr-lb-t eq-t ${cls}` }, [el("thead", {}, el("tr", {}, ths)), el("tbody", {}, body.length ? body : [el("tr", {}, el("td", { colspan: String(cols.length), class: "muted" }, "None."))])]));
    };
    render(); return wrap;
  }

  // (1058) a player's products of one type, in the season / tournament picked: usage and performance
  function prodList(P, K) {
    const list = [];
    if (P) for (const [v, pm] of P.prod) { if (gearInfo(v).kind !== K) continue; const o = { val: v, evs: new Set(), rds: 0, shots: 0, sg: 0, sgN: 0, first: null, last: null, st: {} };
      for (const [ek, x] of pm) { if (!okEk(ek)) continue; o.evs.add(ek); o.rds += x.rds; o.shots += x.shots; o.sg += x.sg; o.sgN += x.sgN; if (x.first && (!o.first || x.first < o.first)) o.first = x.first; if (x.last && (!o.last || x.last > o.last)) o.last = x.last;
        for (const [k, a] of Object.entries(x.st)) { const b = o.st[k] || (o.st[k] = [0, 0]); b[0] += a[0]; b[1] += a[1]; } }
      if (o.evs.size) { o.rd = o.rds && o.sgN ? o.sg / o.rds : null; o.sh = o.sgN ? o.sg / o.sgN : null; list.push(o); } }
    const nowV = P ? (P.uses.get(K) || []).filter((u) => okEk(u.ek)).at(-1)?.val || null : null;
    list.sort((a, b) => Number(b.val === nowV) - Number(a.val === nowV) || String(b.last).localeCompare(String(a.last)));
    return { list, nowV, keys: (KSTATS[K] || []).filter((k) => list.some((o) => o.st[k]?.[1])) };
  }
  const sgF = (v) => (v == null ? "—" : fmtStat({ key: "sg" }, v));
  function prodTable(id, P, K, cls = "eq-pt") {
    const { list, nowV, keys } = prodList(P, K);
    const stv = (o, k) => (o.st[k]?.[1] ? o.st[k][0] / o.st[k][1] : null);
    return { n: list.length, el: stable(id, [
      { h: "Product", v: (o) => `${brandOf(o.val)} ${modelOf(o.val)}`, td: (o) => [el("small", { class: "eq-br" }, brandOf(o.val)), " ", el("b", {}, modelOf(o.val)), o.val === nowV ? el("span", { class: "eq-tag on eq-intag" }, "In play") : null] },
      { h: "Events", num: 1, hide: 1, v: (o) => o.evs.size, td: (o) => String(o.evs.size) },
      { h: "Rounds", num: 1, v: (o) => o.rds, td: (o) => String(o.rds) },
      { h: "Shots", num: 1, hide: 1, v: (o) => o.shots, td: (o) => String(Math.round(o.shots)) },
      { h: "Used", num: 1, hide: 1, v: (o) => (o.last ? Date.parse(o.last) : null), td: (o) => `${dTxt(o.first)} – ${dTxt(o.last)}`, tdCls: () => "muted" },
      { h: "SG / rd", num: 1, v: (o) => o.rd, td: (o) => sgF(o.rd), tdCls: (o) => `strong ${o.rd >= 0.005 ? "pos" : o.rd <= -0.005 ? "neg" : ""}` },
      { h: "SG / shot", num: 1, hide: 1, v: (o) => o.sh, td: (o) => sgF(o.sh) },
      ...keys.map((k) => ({ h: statDef(k).label, num: 1, v: (o) => (stv(o, k) == null ? null : statDef(k).higher === false ? -stv(o, k) : stv(o, k)), td: (o) => (stv(o, k) == null ? "—" : fmtStat(statDef(k), stv(o, k))) }))],
      list, { key: (o) => o.val, cls, rowCls: (o) => (o.val === nowV ? "eq-now" : "") }) };
  }

  function playerPanel() { /* (1052) the site's player only (top right), the product type picked only */
    if (!me) return null;
    const P = sel(), K = ST.kind, kT = KINDS.find(([k]) => k === K)?.[1] || K, nm = P?.name || me.label || "This player";
    const head = el("div", { class: "eq-pp-top" }, el("div", {}, [el("p", { class: "fx-eyebrow" }, `Every ${kT.toLowerCase()} used`), el("h3", { class: "eq-pp-nm" }, nm)]));
    const T = prodTable("pp", P, K);
    if (!T.n) return el("section", { class: "panel eq-panel eq-pp" }, [head, el("p", { class: "muted" }, `No ${kT.toLowerCase()} on record for ${nm} ${filt()}.`)]);
    return el("section", { class: "panel eq-panel eq-pp" }, [head, el("p", { class: "eq-h" }, `${T.n} used`), T.el]);
  }

  // ---- Product Count ----
  function countPage() {
    const K = ST.kind, per = []; // [P, uses in the dates]
    const evK = evNow(), evE = evK ? D.events.get(evK) : null;
    for (const P of D.players.values()) { const L = (P.uses.get(K) || []).filter((u) => okEk(u.ek)); if (L.length) per.push([P, L]); }
    const nP = per.length, B = new Map(); // brand -> { active:Set, users:Set, models: Map(model -> { active:Set, users:Set, events }) }
    for (const [P, L] of per) { const act = L.at(-1).val;
      for (const u of L) { const b = brandOf(u.val), m = modelOf(u.val), o = B.get(b) || B.set(b, { active: new Set(), users: new Set(), models: new Map() }).get(b), mo = o.models.get(m) || o.models.set(m, { active: new Set(), users: new Set(), events: 0, val: u.val }).get(m);
        o.users.add(P.key); mo.users.add(P.key); mo.events++; }
      const ob = B.get(brandOf(act)); ob.active.add(P.key); ob.models.get(modelOf(act)).active.add(P.key); }
    const brands = [...B.entries()].sort((a, b) => b[1].active.size - a[1].active.size || b[1].users.size - a[1].users.size);
    if (!ST.brand || !B.has(ST.brand)) ST.brand = B.has("Callaway") ? "Callaway" : brands[0]?.[0] || null;
    const o = B.get(ST.brand), kindT = KINDS.find(([k]) => k === K)?.[1] || K;
    if (!o) return el("section", { class: "panel eq-panel" }, el("p", { class: "muted" }, `No ${kindT.toLowerCase()} on record ${evE ? `at ${evE.name}` : ST.year === "all" ? "" : `in ${ST.year}`}.`));
    // each player who used the brand: their latest model of it, active or now in something else
    const usersOf = (match) => per.filter(([, L]) => L.some((u) => match(u.val))).map(([P, L]) => { const mine = L.filter((u) => match(u.val)), act = L.at(-1).val;
      return { P, val: mine.at(-1).val, active: match(act), now: act, n: mine.length, lastD: D.events.get(mine.at(-1).ek)?.end }; })
      .sort((a, b) => Number(b.active) - Number(a.active) || String(b.lastD).localeCompare(String(a.lastD)) || a.P.name.localeCompare(b.P.name));
    const status = (u) => (u.active ? el("span", { class: "eq-tag on" }, "Active") : el("span", { class: "eq-tag" }, ["Now ", el("b", {}, prodTxt(u.now))]));
    const sid = `${K}|${ST.brand}|${ST.year}|${evK || ""}`;
    const models = [...o.models.entries()].map(([m, x]) => ({ m, x, act: x.active.size, tried: x.users.size - x.active.size, ret: x.active.size / x.users.size, share: x.active.size / nP, bshare: o.active.size ? x.active.size / o.active.size : null, ev: x.events }))
      .sort((a, b) => b.act - a.act || b.x.users.size - a.x.users.size);
    const users = usersOf((v) => brandOf(v) === ST.brand);
    const mTable = () => stable(`m|${sid}`, [
      { h: "Model", v: (r) => r.m, td: (r) => el("span", { class: "eq-nm" }, r.m) },
      { h: "Active", num: 1, v: (r) => r.act, td: (r) => String(r.act), tdCls: () => "strong" }, { h: "Tried", num: 1, v: (r) => r.tried, td: (r) => String(r.tried) },
      { h: "Retention", num: 1, v: (r) => r.ret, td: (r) => pct(r.ret) }, { h: "Market Share", num: 1, v: (r) => r.share, td: (r) => pct(r.share) }, { h: "Brand Share", num: 1, v: (r) => r.bshare, td: (r) => pct(r.bshare) }, /* (1062) */
      { h: "Events", num: 1, hide: 1, v: (r) => r.ev, td: (r) => String(r.ev), tdCls: () => "muted" }],
      models, { key: (r) => r.m, cls: "eq-models2", title: "Show its players",
        expand: (r) => { const us = usersOf((v) => brandOf(v) === ST.brand && modelOf(v) === r.m);
          return el("div", { class: "eq-sub-t" }, [el("p", { class: "eq-h" }, `${ST.brand} ${r.m} · ${us.filter((u) => u.active).length} active, ${us.filter((u) => !u.active).length} tried`),
            stable(`mp|${sid}|${r.m}`, [
              { h: "Player", v: (u) => u.P.name, td: (u) => el("span", { class: "eq-nm" }, u.P.name) }, { h: "Status", v: (u) => (u.active ? 0 : 1), td: status, tdCls: () => "eq-st" },
              { h: "Events", num: 1, v: (u) => u.n, td: (u) => String(u.n) }, { h: "Last used", num: 1, hide: 1, v: (u) => Date.parse(u.lastD) || null, td: (u) => dTxt(u.lastD), tdCls: () => "muted" }],
              us, { key: (u) => u.P.key, rowCls: (u) => (isMe(u.P) ? "eq-me" : "") })]); } });
    const uTable = () => stable(`u|${sid}`, [
      { h: "Player", v: (u) => u.P.name, td: (u) => el("span", { class: "eq-nm" }, u.P.name) }, { h: "Model", hide: 1, v: (u) => modelOf(u.val), td: (u) => modelOf(u.val) },
      { h: "Status", v: (u) => (u.active ? 0 : 1), td: status, tdCls: () => "eq-st" }, { h: "Events", num: 1, v: (u) => u.n, td: (u) => String(u.n) },
      { h: "Last used", num: 1, hide: 1, v: (u) => Date.parse(u.lastD) || null, td: (u) => dTxt(u.lastD), tdCls: () => "muted" }],
      users, { key: (u) => u.P.key, cls: "eq-users2", title: "Show all their models", rowCls: (u) => (isMe(u.P) ? "eq-me" : ""),
        expand: (u) => { const T = prodTable(`up|${sid}|${u.P.key}`, u.P, K, "eq-pt eq-pt-in"); return el("div", { class: "eq-sub-t" }, [el("p", { class: "eq-h" }, `${u.P.name} · every ${kindT.toLowerCase()} ${filt()} · ${T.n}`), T.el]); } });
    if (!["models", "players"].includes(ST.cview)) ST.cview = "models";
    const tBox = el("div", { class: "eq-tbox" }, ST.cview === "players" ? uTable() : mTable());
    const viewSeg = seg([["models", `Models · ${models.length}`], ["players", `Players · ${users.length}`]], ST.cview, (k) => { ST.cview = k; save(); draw(); }, "Show", "eq-cview");
    const duo = el("div", { class: "eq-duo" }); /* (update 1409) the brands and the models / players side by side, both on screen */
    const page = el("div", { class: "eq-page" }, [
      el("section", { class: "panel eq-panel eq-bpanel" }, [el("p", { class: "muted small eq-sub" }, `${nP} player${nP === 1 ? "" : "s"} with a ${kindT.toLowerCase()} on record ${evE ? `at ${evE.name}` : ST.year === "all" ? "" : `in ${ST.year}`}`),
        el("div", { class: "tr-sc-cards eq-kpis" }, [tile("Players", String(nP), "with this product on record"), tile(`${ST.brand} active`, String(o.active.size), evE ? "in play at this tournament" : "in play at their latest event"),
          tile("Market share", pct(o.active.size / nP), "of the players' active products"), tile("Retention", pct(o.active.size / o.users.size), `${o.active.size} of the ${o.users.size} who used ${ST.brand}`), tile("Tried", String(o.users.size - o.active.size), "used it, now in something else")]),
        el("p", { class: "eq-h" }, "Brands · active players, tap one"), brandPick(brands.map(([b, x]) => [b, x.active.size, x.active.size / nP]), (b) => { ST.brand = b; save(); draw(); })]),
      el("section", { class: "panel eq-panel eq-tpanel" }, [el("div", { class: "eq-tbar" }, [viewSeg, el("span", { class: "muted small" }, ST.cview === "players" ? `${ST.brand} · tap a player for all their models` : `${ST.brand} · tap a model for its players`)]), tBox]),
      el("p", { class: "muted small eq-note" }, `Active: the ${kindT.toLowerCase()} on most of their shots at their latest event in the season picked (with a tournament picked: at that tournament). Tried: they used it at another event but have something else in play now. Retention: active ÷ everyone who used it. Market Share: active ÷ every player with a ${kindT.toLowerCase()} on record. Brand Share: active ÷ every active ${ST.brand} player. Events: player-events with it. Tap a column's header to sort by it. From the stats file's equipment on every shot.`)]);
    { const [b1, b2] = page.children; duo.append(b1, b2); } page.prepend(duo); fitDuo(duo);
    return page;
  }

  /* (update 1409) on a computer the two panels side by side, as tall as the brands panel but never taller than the screen under the
     top bar: the brands list and the models / players table scroll inside them */
  function fitDuo(duo) {
    const fit = () => {
      if (!duo.isConnected) { removeEventListener("resize", fit); return; }
      duo.style.removeProperty("--eq-h");
      if (!matchMedia("(min-width: 1000px)").matches) return;
      const bp = duo.querySelector(".eq-bpanel"); if (!bp) return;
      const natural = bp.offsetHeight;
      const rail = document.querySelector(".rail"), top = rail && /sticky|fixed/.test(getComputedStyle(rail).position) ? rail.getBoundingClientRect().bottom : 0;
      const room = Math.max(320, Math.round(innerHeight - Math.max(0, top) - 24));
      duo.style.setProperty("--eq-h", `${Math.min(natural, room)}px`);
    };
    requestAnimationFrame(fit); addEventListener("resize", fit);
  }

  // ---- Product Changes ----
  function changesPage() {
    const K = ST.kind, kindT = KINDS.find(([k]) => k === K)?.[1] || K;
    const EV = evNow();
    if (!EV) return el("section", { class: "panel eq-panel" }, el("p", { class: "muted" }, "No tournaments with this product on record."));
    const ch = []; // { P, from, to }
    for (const P of D.players.values()) { const L = P.uses.get(K) || [], i = L.findIndex((u) => u.ek === EV); if (i <= 0) continue; const from = L[i - 1].val, to = L[i].val; if (from !== to) ch.push({ P, from, to, fromEv: D.events.get(L[i - 1].ek) }); }
    const nAt = [...D.players.values()].filter((P) => (P.uses.get(K) || []).some((u) => u.ek === EV)).length;
    const bset = new Map(), bwin = new Map(); /* (1050) each player counted once per brand: in or out of it; a new model of the same brand counted apart */
    for (const c of ch) { const f = brandOf(c.from), t = brandOf(c.to); if (f === t) { bwin.set(f, (bwin.get(f) || 0) + 1); if (!bset.has(f)) bset.set(f, 0); } else for (const b of [f, t]) bset.set(b, (bset.get(b) || 0) + 1); }
    if (!ST.brand || !bset.has(ST.brand)) ST.brand = bset.has("Callaway") ? "Callaway" : [...bset.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || ST.brand;
    const Bn = ST.brand, inn = ch.filter((c) => brandOf(c.to) === Bn && brandOf(c.from) !== Bn), out = ch.filter((c) => brandOf(c.from) === Bn && brandOf(c.to) !== Bn), within = ch.filter((c) => brandOf(c.from) === Bn && brandOf(c.to) === Bn);
    const prod = (v) => el("span", {}, [el("small", { class: "eq-br" }, brandOf(v)), " ", modelOf(v)]);
    const row = (c) => tap(el("tr", { class: isMe(c.P) ? "eq-me" : null }, [el("td", { class: "eq-nm" }, c.P.name), el("td", {}, prod(c.from)), el("td", { class: "eq-arrow", "aria-hidden": "true" }, "→"), el("td", {}, prod(c.to))]), c.P);
    const counts = (list, f) => { const m = new Map(); for (const c of list) { const k = modelOf(f(c)); m.set(k, (m.get(k) || 0) + 1); } return [...m.entries()].sort((a, b) => b[1] - a[1]); };
    const cList = (title, xs, tot) => el("div", { class: "eq-cnt" }, [el("p", { class: "eq-h" }, title), xs.length ? el("ul", { class: "eq-cl" }, [...xs.map(([m, n]) => el("li", {}, [el("span", {}, m), el("b", {}, String(n))])), el("li", { class: "eq-tot" }, [el("span", {}, "Total"), el("b", {}, String(tot))])]) : el("p", { class: "muted small" }, "None.")]);
    const brandList = [...bset.entries()].sort((a, b) => b[1] - a[1] || (bwin.get(b[0]) || 0) - (bwin.get(a[0]) || 0)).map(([b, n]) => [b, n, bwin.get(b) ? `+${bwin.get(b)} new model` : null]);
    return el("div", { class: "eq-page" }, [
      el("section", { class: "panel eq-panel" }, [el("p", { class: "muted small eq-sub" }, `${D.events.get(EV).name} · ${dTxt(D.events.get(EV).end)}`),
        el("div", { class: "tr-sc-cards eq-kpis" }, [tile("Switched in", String(inn.length), `to ${Bn}`, inn.length ? "pos" : ""), tile("Switched out", String(out.length), `from ${Bn}`, out.length ? "neg" : ""), tile("Net", `${inn.length - out.length > 0 ? "+" : inn.length - out.length < 0 ? "−" : ""}${Math.abs(inn.length - out.length)}`, `${Bn} players`, inn.length - out.length > 0 ? "pos" : inn.length - out.length < 0 ? "neg" : ""),
          tile(`New ${Bn} model`, String(within.length), `stayed with ${Bn}`), tile("Any change", String(ch.length), `of ${nAt} players there`)]),
        el("p", { class: "eq-h" }, "Brand · players switching in or out (+ new model, same brand), tap one"), brandPick(brandList, (b) => { ST.brand = b; save(); draw(); })]),
      el("div", { class: "eq-two" }, [
        el("section", { class: "panel eq-panel" }, [el("p", { class: "eq-h pos" }, `Switched in to ${Bn} · ${inn.length}`), table(["Player", "Before", "", "Now"], inn.map(row), 99, "eq-ch"), cList(`New ${Bn} models`, counts(inn, (c) => c.to), inn.length)]),
        el("section", { class: "panel eq-panel" }, [el("p", { class: "eq-h neg" }, `Switched out of ${Bn} · ${out.length}`), table(["Player", "Before", "", "Now"], out.map(row), 99, "eq-ch"), cList(`${Bn} models left`, counts(out, (c) => c.from), out.length)])]),
      within.length ? el("section", { class: "panel eq-panel" }, [el("p", { class: "eq-h" }, `New ${Bn} model, same brand · ${within.length}`), table(["Player", "Before", "", "Now"], within.map(row), 99, "eq-ch")]) : null,
      el("p", { class: "muted small eq-note" }, `Each player's ${kindT.toLowerCase()} at this tournament (the one on most of their shots) against their previous tournament with one on record (any season the file has). A player whose first event with it on record is this one isn't counted.`)].filter(Boolean));
  }

  // ---- Entry List ----
  function entryPage() {
    const K = ST.kind, kindT = KINDS.find(([k]) => k === K)?.[1] || K, F = entryF;
    if (!F) { import("../playerInsights.js").then((PI) => PI.ensureFields().then(() => { entryF = PI.fieldsAll() || { tours: {} }; if (root.isConnected && ST.page === "entry") draw(); })).catch(() => { entryF = { tours: {} }; draw(); }); return el("section", { class: "panel eq-panel" }, el("p", { class: "muted ta-loading" }, "Reading the entry lists…")); }
    const TN = { R: "PGA TOUR", H: "Korn Ferry" }, evs = Object.entries(F.tours || {}).flatMap(([t, o]) => Object.entries(o || {}).map(([tid, e]) => ({ ...e, tid, t }))).filter((e) => e.players?.length).sort((a, b) => String(a.start).localeCompare(String(b.start)) || (a.t === "R" ? -1 : 1));
    if (!evs.length) return el("section", { class: "panel eq-panel" }, el("p", { class: "muted" }, "No entry lists saved yet: the live feed saves them for tournaments starting within three weeks."));
    if (!ST.fev || !evs.some((e) => e.tid === ST.fev)) ST.fev = evs[0].tid;
    const E = evs.find((e) => e.tid === ST.fev), sel = el("div", { class: "pm-pills eq-pills" }, pmSel("Tournament", "ghost eq-evpill", evs.map((e) => [e.tid, `${e.name} · ${TN[e.t] || e.t} · ${dTxt(e.start)}`]), ST.fev, (v) => { ST.fev = v; ST.fbrand = null; draw(); })); // (update 1232: a pill, as above)
    if (entrySel !== sel) { entrySel = sel; mount(fbox, sel); }
    const rows0 = E.players.map((p, i) => { const P = D.byName.get(nk(p.name)), L = P?.uses.get(K) || [], cur = L.at(-1) || null;
      let since = null; if (cur) { let j = L.length - 1; while (j > 0 && L[j - 1].val === cur.val) j--; since = D.events.get(L[j].ek); }
      return { i: i + 1, name: p.name, P, cur, since, lastEv: cur ? D.events.get(cur.ek) : null }; });
    const bc = new Map(); for (const r of rows0) { const b = r.cur ? brandOf(r.cur.val) : "No data"; bc.set(b, (bc.get(b) || 0) + 1); }
    if (ST.fbrand && !bc.has(ST.fbrand)) ST.fbrand = null;
    const rows = rows0.filter((r) => !ST.fbrand || (r.cur ? brandOf(r.cur.val) : "No data") === ST.fbrand).sort((a, b) => Number(!a.cur) - Number(!b.cur) || a.i - b.i);
    const chips = el("div", { class: "eq-chips" }, [["", `All · ${rows0.length}`], ...[...bc.entries()].sort((a, b) => (a[0] === "No data") - (b[0] === "No data") || b[1] - a[1]).map(([b, n]) => [b, `${b} · ${n}`])].map(([b, t]) => { const on = (ST.fbrand || "") === b, x = el("button", { type: "button", class: `eq-pill${on ? " on" : ""}`, "aria-pressed": String(on) }, t); x.addEventListener("click", () => { ST.fbrand = b || null; draw(); }); return x; }));
    const tr = rows.map((r) => tap(el("tr", { class: `${isMe(r.P) ? "eq-me" : ""}${r.cur ? "" : " eq-none"}` }, [el("td", { class: "num muted" }, String(r.i)), el("td", { class: "eq-nm" }, last(r.name)),
      el("td", {}, r.cur ? [el("small", { class: "eq-br" }, brandOf(r.cur.val)), " ", modelOf(r.cur.val)] : el("span", { class: "muted" }, "No data")),
      el("td", { class: "eq-since muted small" }, r.since ? dTxt(r.since.start) : ""), el("td", { class: "muted small" }, r.lastEv ? `${r.lastEv.name} · ${dTxt(r.lastEv.end)}` : "")]), r.P));
    const nKnown = rows0.filter((r) => r.cur).length;
    return el("div", { class: "eq-page" }, [
      el("section", { class: "panel eq-panel" }, [el("div", { class: "eq-filters" }, [el("span", { class: "muted small" }, `${E.course ? `${E.course} · ` : ""}${E.players.length} entered · ${nKnown} with a ${kindT.toLowerCase()} on record`)]), chips]),
      el("section", { class: "panel eq-panel" }, table(["#", "Player", `${kindT} in play`, "Since", "Last seen"], tr, 99, "eq-entry")),
      el("p", { class: "muted small eq-note" }, `In play: the ${kindT.toLowerCase()} on most of their shots at their latest tournament in the stats file; since: the first tournament of that run. Players are matched to the stats file by name; No data: none on record (not in the file, or no equipment recorded). The entry list is the live feed's (tournaments starting within three weeks).`)]);
  }
  let entryF = null;
  drawHead(); load();
}
