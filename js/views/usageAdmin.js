// (update 1476) The admin's Usage, in four tabs: Overview (who's using it, and when), Features (what they actually do),
// Journeys (where people finish, and where they give up) and People (each person's own story).
// Reads the usage/{uid}_{day} documents (one a person a day; see usage.js). The fields added in update 1476 (device, hours,
// visits, features, sections, searches, friction, journeys) are counted from that update on: before it, those parts say so.
import { el, mount } from "../ui.js";
import * as U from "../usage.js"; /* (update 1490) a refused save: the warning above the numbers */

const DAY = 864e5;
const pd = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const ds = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addD = (s, n) => ds(new Date(pd(s).getTime() + n * DAY));
const between = (a, b) => Math.round((pd(b) - pd(a)) / DAY);
const sum = (o) => Object.values(o || {}).reduce((t, v) => t + (Number(v) || 0), 0);
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const median = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const NS = "http://www.w3.org/2000/svg";
const sv = (tag, a = {}, kids = []) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) if (v != null) e.setAttribute(k, v); for (const c of [].concat(kids)) if (c != null) e.append(c instanceof Node ? c : document.createTextNode(String(c))); return e; };
const tip = (t) => sv("title", {}, t);
const fmtDay = (s) => pd(s).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const fmtDayW = (s) => pd(s).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
const t12 = (hm) => { if (!hm) return ""; const [h, m] = hm.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };

export const GROUPS = [["all", "Everyone"], ["player", "Players"], ["coach", "Coaches & caddies"], ["staff", "Staff"], ["other", "Others"]];
const GROUP1 = { player: "Player", coach: "Coach", staff: "Staff", other: "Other" };
const GROUPN = { player: "players", coach: "coaches", staff: "staff", other: "others" };
const DEVS = [["phone", "Phone"], ["desktop", "Desktop"], ["tablet", "Tablet"]];
/* feature names (usage.js's trackEvent keys) */
const EV = { chip: "Change player (chip)", search: "Search", cal_ask: "Ask Cal · question", rv_open: "Season review · open", rv_present: "Season review · present", rv_pdf: "Season review · export PDF",
  pr_start: "Practice round · start", pr_save: "Practice round · finish", recap_open: "Round recap · open", types_tap: "Player Types · tap",
  rv_past3: "Season review · past slide 3", rv_last: "Season review · last slide", pr_hole: "Practice round · a hole done", pr_all: "Practice round · every hole" };
const FUNNEL_ONLY = new Set(["rv_past3", "rv_last", "pr_hole", "pr_all"]);
/* pages counted as features (opened) */
const PAGE_FEATS = { comparisons: "Compare · open", "course-prep": "Course Prep · open", practice: "Practice · open", goals: "Goals · open", witb: "WITB · open", leaderboards: "Leaderboards · open", "player-stats": "Player Stats · open" };
const CAL_T = { gear: "Equipment", compare: "Comparing players", course: "Course strategy", explain: "How a stat works", round: "A round or event", other: "Other" };
const FR = { back10: "Back within 10s", rage: "Rage taps (4+ in 2s)", err: "Page error", slow: "Slow load (4s+)", form: "Left a form half-filled" };
const NOTE = { chip: "picked a player", search: "searched", cal_ask: "asked Cal", filter: "changed a filter", rv_open: "opened the season review", rv_present: "presented", rv_pdf: "exported a PDF",
  pr_start: "started a practice round", pr_save: "finished a practice round", recap_open: "opened a round recap", types_tap: "tapped a player type", pr_hole: "finished a hole", pr_all: "finished every hole", rv_past3: "", rv_last: "reached the last slide" };

/**
 * load(since): the usage documents since that day (yyyy-mm-dd; null: all), the usage reset already applied
 * who(): { nameOf(uid), typeOf(uid) → player | coach | staff | other, labels: Map(player key → name) }
 * sortTable(id, cols, rows, redraw, def, opts): the admin's sortable table; pageName(id), dur(seconds), HOW: how people move
 */
export function usageDash({ load, who, sortTable, pageName, dur, HOW }) {
  const box = el("section", { class: "usage-box admin-usage" }, el("p", { class: "muted small ta-loading" }, "Loading usage…"));
  const S = { span: "30", group: "all", tab: "overview", person: null, fr: null, kpi: null }; // (update 1572) kpi: the person's card opened for its detail
  const cache = new Map();
  const today = ds(new Date());
  const spanDays = () => ({ "7": 7, "30": 30, "90": 90 }[S.span] || null);
  async function docsFor() {
    const n = spanDays(), back = n == null ? null : Math.max(2 * n, 91); /* (the span, the one before it, and at least 13 weeks for return rates and Gone quiet) */
    const key = back == null ? "all" : String(back);
    if (!cache.has(key)) cache.set(key, await load(back == null ? null : addD(today, -(back - 1))));
    return cache.get(key);
  }
  const seg = (opts, cur, pick, cls = "") => el("div", { class: `seg small ${cls}` }, opts.map(([v, l]) => { const b = el("button", { type: "button", class: `seg-btn${cur === v ? " on" : ""}`, "aria-pressed": String(cur === v) }, l); b.addEventListener("click", () => { if (cur !== v) pick(v); }); return b; }));
  const kpi = (label, value, sub, cls = "") => el("div", { class: "ua-kpi" }, [el("dt", {}, label), el("dd", { class: cls }, value), sub ? el("small", {}, sub) : null]);
  /* (update 1572) a player key by name: a player's, else a team account's (a coach, caddie or staff), "(self)" for the person's own */
  const keyName = (W, k, own = null) => { const n = W.labels.get(k) || W.keyNames?.get(k) || k.replace(/^c_/, ""); return k === own ? `${n} (self)` : n; };
  /* (update 1572) a person's card that opens its detail underneath (tap again to close) */
  const kpiTap = (id, label, value, sub) => { const b = el("button", { type: "button", class: `ua-kpi ua-kpi-tap${S.kpi === id ? " on" : ""}`, "aria-expanded": String(S.kpi === id) }, [el("dt", {}, label), el("dd", {}, value), sub ? el("small", {}, sub) : null, el("span", { class: "ua-kpi-more", "aria-hidden": "true" }, S.kpi === id ? "\u25B4" : "\u25BE")]);
    b.addEventListener("click", () => { S.kpi = S.kpi === id ? null : id; draw(); }); return b; };
  const card = (title, sub, body, cls = "") => el("div", { class: `ua-card ${cls}` }, [el("h4", {}, title), sub ? el("p", { class: "ua-sub" }, sub) : null, ...[].concat(body)]);
  const since1476 = (what) => el("p", { class: "muted small ua-empty" }, `No ${what} recorded yet: it's counted from update 1476 on.`);

  async function draw() {
    let all = [], W;
    try { [all, W] = await Promise.all([docsFor(), who()]); }
    catch (err) { mount(box, el("p", { class: "muted small" }, `Couldn’t load usage (${err?.code || "error"}).`)); return; }
    const typeOf = (uid) => W.typeOf(uid) || "other";
    const inG = (d) => S.group === "all" || typeOf(d.uid) === S.group;
    const G = all.filter(inG); // the loaded days, this group
    const n = spanDays();
    const first = G.reduce((m, d) => (d.day < m ? d.day : m), today);
    const start = n ? addD(today, -(n - 1)) : first, prevStart = n ? addD(start, -n) : null;
    const cur = G.filter((d) => d.day >= start), prev = n ? G.filter((d) => d.day >= prevStart && d.day < start) : [];
    const days = Math.max(1, between(start, today) + 1);
    const X = { all, G, cur, prev, start, prevStart, days, typeOf, W };
    const top = el("div", { class: "usage-top" }, [el("h3", {}, "Usage"), seg([["7", "7 days"], ["30", "30 days"], ["90", "90 days"], ["all", "All time"]], S.span, (v) => { S.span = v; draw(); })]);
    const bar = el("div", { class: "ua-bar" }, [
      seg([["overview", "Overview"], ["features", "Features"], ["journeys", "Journeys"], ["people", "People"]], S.tab, (v) => { S.tab = v; S.person = null; draw(); }, "ua-tabs"),
      seg(GROUPS, S.group, (v) => { S.group = v; draw(); }, "ua-groups")]);
    let body;
    try { body = S.person ? personView(X, S.person) : { overview, features, journeys, people }[S.tab](X); }
    catch (e) { console.warn("usage", e); body = el("p", { class: "muted small" }, "Couldn’t draw this part of Usage."); }
    const refused = U.usageSaveError ? el("p", { class: "ua-warn" }, U.usageSaveError === "permission-denied"
      ? "Usage isn’t being saved: the database refused this browser’s last save. Publish the firestore.rules from the latest update (Firebase › Firestore › Rules), then reload."
      : `Usage isn’t being saved (${U.usageSaveError}): this browser’s last save failed.`) : null;
    mount(box, [refused, top, bar, !cur.length ? el("p", { class: "muted small" }, "No usage recorded for this period.") : body]);
  }

  /* ======================= 1 · Overview: who's using it, and when ======================= */
  function overview({ G, cur, prev, start, days, typeOf, W }) {
    const ppl = new Set(cur.map((d) => d.uid)), prevP = new Set(prev.map((d) => d.uid));
    const dPeople = spanDays() ? ppl.size - prevP.size : null;
    /* weekly regulars: active in 3 or more of the last four 7-day weeks */
    const wk = (d) => Math.floor(between(d.day, today) / 7);
    const weeksOf = new Map(); for (const d of G) { const w = wk(d); if (w < 4) (weeksOf.get(d.uid) || weeksOf.set(d.uid, new Set()).get(d.uid)).add(w); }
    const regulars = [...weeksOf.values()].filter((s) => s.size >= 3).length;
    /* stickiness: the average day's people over the period's people */
    const perDay = new Map(); for (const d of cur) perDay.set(d.day, (perDay.get(d.day) || 0) + 1);
    const avgDay = sum(Object.fromEntries(perDay)) / days, sticky = ppl.size ? Math.round((100 * avgDay) / ppl.size) : 0;
    /* visits and their length (from update 1476) */
    const vDocs = cur.filter((d) => d.visits), vPeople = new Set(vDocs.map((d) => d.uid)), vN = vDocs.reduce((t, d) => t + d.visits, 0);
    const vPer = vPeople.size ? vN / vPeople.size / Math.max(1, days / 7) : null;
    const vLens = cur.flatMap((d) => Object.values(d.j || {}).map((v) => (v.s || []).reduce((t, x) => t + (x.t || 0), 0))).filter((x) => x > 0);
    const vMed = median(vLens);
    const prevVDocs = prev.filter((d) => d.visits), prevVP = new Set(prevVDocs.map((d) => d.uid));
    const prevVPer = prevVP.size ? prevVDocs.reduce((t, d) => t + d.visits, 0) / prevVP.size / Math.max(1, (spanDays() || 7) / 7) : null;
    /* gone quiet: 3+ days of use before the last 21 days, none in them */
    const cut = addD(today, -20), byP = new Map();
    for (const d of G) { const p = byP.get(d.uid) || byP.set(d.uid, { days: new Set(), last: "" }).get(d.uid); p.days.add(d.day); if (d.day > p.last) p.last = d.day; }
    const quiet = [...byP].filter(([, p]) => p.last < cut && [...p.days].length >= 3).map(([uid, p]) => ({ uid, last: p.last })).sort((a, b) => b.last.localeCompare(a.last));
    const delta = (v, unit = "") => (v == null ? null : el("span", { class: v > 0 ? "ua-up" : v < 0 ? "ua-dn" : "" }, `${v > 0 ? "▲ " : v < 0 ? "▼ " : ""}${Math.abs(Math.round(v * 10) / 10)}${unit}`));
    return [
      el("dl", { class: "ua-kpis" }, [
        kpi("Active people", String(ppl.size), dPeople == null ? "in all" : el("span", {}, [delta(dPeople), " vs the period before"])),
        kpi("Weekly regulars", String(regulars), "used it 3+ of the last 4 weeks"),
        kpi("Stickiness", `${sticky}%`, "the average day's people ÷ the period's"),
        kpi("Visits a person", vPer == null ? "—" : `${(Math.round(vPer * 10) / 10).toFixed(1)} /wk`, vPer == null ? "counted from update 1476" : prevVPer != null ? el("span", {}, [delta(vPer - prevVPer), " vs before"]) : "a week"),
        kpi("Typical visit", vMed == null ? "—" : dur(vMed), vMed == null ? "counted from update 1476" : "median active time"),
        kpi("Gone quiet", String(quiet.length), "used it, nothing in 21 days", quiet.length ? "ua-dn" : ""),
      ]),
      el("div", { class: "ua-grid ua-g2" }, [
        card("People each day", "Different people active each day", dailyChart(cur, start, days)),
        card("When people use it", "Active time by day and hour (their own time)", heatmap(cur)),
      ]),
      el("div", { class: "ua-grid ua-g3" }, [
        card("Device", "Share of active time", deviceChart(cur)),
        card("New vs returning", `People each week: first visit${spanDays() ? " in 90+ days" : ""} vs back again`, newReturning(G)),
        card("Gone quiet", "Used it on 3+ days, nothing in the last 21", quiet.length ? el("div", { class: "table-scroll five-rows" }, el("table", { class: "plain ua-t" }, [
          el("thead", {}, el("tr", {}, [el("th", {}, "Who"), el("th", {}, "Type"), el("th", { class: "num" }, "Last seen")])),
          el("tbody", {}, quiet.map((q) => { const r = el("tr", { class: "ua-click", tabindex: "0" }, [el("td", {}, W.nameOf(q.uid)), el("td", {}, el("span", { class: "ua-tag" }, GROUP1[typeOf(q.uid)])), el("td", { class: "num" }, fmtDay(q.last))]);
            r.addEventListener("click", () => { S.person = q.uid; draw(); }); return r; }))])) : el("p", { class: "muted small" }, "Nobody: everyone who used it regularly still does.")),
      ]),
    ];
  }
  function dailyChart(cur, start, days) {
    const nD = Math.min(days, 120), s0 = days > nD ? addD(today, -(nD - 1)) : start;
    const by = new Map(); for (const d of cur) if (d.day >= s0) by.set(d.day, (by.get(d.day) || new Set()).add(d.uid));
    const v = Array.from({ length: nD }, (_, i) => { const k = addD(s0, i); return { k, n: by.get(k)?.size || 0 }; });
    const Wd = 640, H = 220, L = 32, B = 24, T = 14, mx = Math.max(4, ...v.map((x) => x.n)), step = mx <= 5 ? 1 : mx <= 12 ? 2 : mx <= 30 ? 5 : 10, top = Math.ceil(mx / step) * step;
    const x = (i) => L + (nD === 1 ? 0 : (i * (Wd - L - 10)) / (nD - 1)), y = (q) => T + (H - T - B) * (1 - q / top);
    const g = sv("svg", { viewBox: `0 0 ${Wd} ${H}`, class: "ua-svg", role: "img", "aria-label": `People each day, ${fmtDay(s0)} to today` });
    for (let q = 0; q <= top; q += step) g.append(sv("line", { x1: L, x2: Wd, y1: y(q), y2: y(q), class: "ua-grid" }), sv("text", { x: L - 6, y: y(q) + 4, "text-anchor": "end", class: "ua-ax" }, q));
    const ticks = Math.min(5, nD); for (let t = 0; t < ticks; t++) { const i = Math.round((t * (nD - 1)) / Math.max(1, ticks - 1)); g.append(sv("text", { x: x(i), y: H - 6, "text-anchor": t === 0 ? "start" : t === ticks - 1 ? "end" : "middle", class: "ua-ax" }, fmtDay(v[i].k))); }
    g.append(sv("path", { d: v.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.n).toFixed(1)}`).join(""), class: "ua-line" }));
    const last = v[nD - 1]; g.append(sv("circle", { cx: x(nD - 1), cy: y(last.n), r: 4, class: "ua-dot" }), sv("text", { x: x(nD - 1) - 8, y: y(last.n) - 9, "text-anchor": "end", class: "ua-lab" }, `${last.n} today`));
    const w = (Wd - L) / nD; v.forEach((p, i) => g.append(sv("rect", { x: x(i) - w / 2, y: T, width: w, height: H - T - B, class: "ua-hit" }, tip(`${fmtDayW(p.k)}: ${p.n} ${p.n === 1 ? "person" : "people"}`))));
    return g;
  }
  function heatmap(cur) {
    const m = Array.from({ length: 7 }, () => Array(24).fill(0)); let any = false;
    for (const d of cur) for (const [h, s] of Object.entries(d.hrs || {})) { const dow = (pd(d.day).getDay() + 6) % 7; m[dow][Number(h.slice(1))] += s; any = true; }
    if (!any) return since1476("hours");
    const mx = Math.max(...m.flat()), D = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], L = 34, T = 4, cw = 17, ch = 24;
    const g = sv("svg", { viewBox: `0 0 ${L + 24 * cw + 4} ${T + 7 * ch + 22}`, class: "ua-svg", role: "img", "aria-label": "Active time by weekday and hour" });
    for (let d = 0; d < 7; d++) { g.append(sv("text", { x: L - 6, y: T + d * ch + 16, "text-anchor": "end", class: "ua-ax" }, D[d]));
      for (let h = 0; h < 24; h++) { const f = mx ? m[d][h] / mx : 0; g.append(sv("rect", { x: L + h * cw, y: T + d * ch, width: cw - 2, height: ch - 2, rx: 2, class: f ? "ua-cell" : "ua-cell0", style: f ? `--f:${Math.round(10 + f * 90)}%` : null },
        tip(`${D[d]} ${((h + 11) % 12) + 1}${h < 12 ? "am" : "pm"}: ${dur(m[d][h])}`))); } }
    [[0, "12a"], [6, "6a"], [12, "12p"], [18, "6p"], [23, "11p"]].forEach(([h, l]) => g.append(sv("text", { x: L + h * cw + 7, y: T + 7 * ch + 14, "text-anchor": "middle", class: "ua-ax" }, l)));
    return g;
  }
  function deviceChart(cur) {
    const t = { phone: 0, desktop: 0, tablet: 0 }; for (const d of cur) for (const [k, v] of Object.entries(d.dev || {})) t[k] = (t[k] || 0) + v;
    const tot = sum(t); if (!tot) return since1476("devices");
    const g = sv("svg", { viewBox: "0 0 360 34", class: "ua-svg", role: "img", "aria-label": "Share of active time by device" }); let x0 = 0;
    for (const [k, l] of DEVS) { const w = (360 * t[k]) / tot; if (w > 0) g.append(sv("rect", { x: x0, y: 4, width: Math.max(0, w - 2), height: 26, rx: 3, class: `ua-dev-${k}` }, tip(`${l}: ${pct(t[k], tot)}% (${dur(t[k])})`))); x0 += w; }
    return [g, el("ul", { class: "ua-legend" }, DEVS.map(([k, l]) => el("li", {}, [el("i", { class: `ua-dev-${k}` }), el("span", {}, l), el("b", {}, `${pct(t[k], tot)}%`)])))];
  }
  function newReturning(G) {
    const firstOf = new Map(); for (const d of G) if (!firstOf.has(d.uid) || d.day < firstOf.get(d.uid)) firstOf.set(d.uid, d.day);
    const loadedFrom = G.reduce((m, d) => (d.day < m ? d.day : m), today);
    const W8 = []; for (let w = 7; w >= 0; w--) { const e = addD(today, -7 * w), s = addD(e, -6); if (s < loadedFrom) continue; const who = new Set(G.filter((d) => d.day >= s && d.day <= e).map((d) => d.uid)); let nw = 0; for (const u of who) if (firstOf.get(u) >= s) nw++; W8.push({ s, e, n: nw, r: who.size - nw }); }
    if (!W8.length) return el("p", { class: "muted small" }, "Not enough days loaded yet.");
    const mx = Math.max(1, ...W8.map((w) => w.n + w.r)), H = 96, bw = 28, gap = 10, sc = (H - 8) / mx;
    const g = sv("svg", { viewBox: `0 0 ${Math.max(8, W8.length) * (bw + gap)} ${H + 20}`, class: "ua-svg ua-nr" /* (update 1600: always 8 weeks wide, so a week or two loaded aren't stretched to fill it) */, role: "img", "aria-label": "New and returning people each week" });
    W8.forEach((w, i) => { const x = i * (bw + gap), hr = w.r * sc, hn = w.n * sc;
      g.append(sv("g", {}, [tip(`${fmtDay(w.s)}–${fmtDay(w.e)}: ${w.n} new, ${w.r} returning`), sv("rect", { x, y: H - hr, width: bw, height: hr, rx: 2, class: "ua-ret" }), hn ? sv("rect", { x, y: H - hr - hn - (hr ? 2 : 0), width: bw, height: hn, rx: 2, class: "ua-new" }) : null]),
        sv("text", { x: x + bw / 2, y: H + 15, "text-anchor": "middle", class: "ua-ax" }, fmtDay(w.s))); });
    return [g, el("ul", { class: "ua-legend ua-legend-row" }, [el("li", {}, [el("i", { class: "ua-new" }), el("span", {}, "New")]), el("li", {}, [el("i", { class: "ua-ret" }), el("span", {}, "Returning")])])];
  }

  /* ======================= 2 · Features: what they actually do ======================= */
  function featureRows({ cur, prev, typeOf }) {
    const act = (docs) => { const by = { all: new Set() }; for (const d of docs) { by.all.add(d.uid); (by[typeOf(d.uid)] ||= new Set()).add(d.uid); } return by; };
    const A = act(cur), Ap = act(prev);
    const use = (docs) => { const m = new Map(); const add = (k, uid, nn) => { const f = m.get(k) || m.set(k, { uses: 0, who: new Set() }).get(k); f.uses += nn; f.who.add(uid); };
      for (const d of docs) { for (const [k, nn] of Object.entries(d.ev || {})) if (!k.startsWith("calt_") && !FUNNEL_ONLY.has(k)) add(k, d.uid, nn); for (const p of Object.keys(PAGE_FEATS)) if (d.pages?.[p]) add(`page:${p}`, d.uid, d.pages[p]); } return m; };
    const U = use(cur), Up = use(prev);
    const label = (k) => (k.startsWith("page:") ? PAGE_FEATS[k.slice(5)] : k.startsWith("filter@") ? `Filters · ${pageName(k.slice(7))}` : EV[k] || k.replace(/_/g, " "));
    return { A, rows: [...U].map(([k, f]) => { const share = (g) => (A[g]?.size ? pct([...f.who].filter((u) => g === "all" || typeOf(u) === g).length, A[g].size) : null);
      const p0 = Up.get(k); const was = Ap.all.size && p0 ? pct(p0.who.size, Ap.all.size) : null;
      return { k, name: label(k), uses: f.uses, who: f.who, p: share("all"), player: share("player"), coach: share("coach"), staff: share("staff"), d: spanDays() && Ap.all.size ? (was == null ? "new" : share("all") - was) : null }; }) };
  }
  function features(X) {
    const { cur, W } = X, { A, rows } = featureRows(X);
    const pc = (v) => (v == null ? "—" : `${v}%`);
    const cols = [{ key: "name", label: "Feature", get: (r) => r.name },
      { key: "p", label: "People", num: 1, get: (r) => r.p, show: (r) => el("span", { class: "ua-mb" }, [el("i", { style: `width:${Math.max(2, r.p)}%` }), `${r.p}%`]) },
      { key: "uses", label: "Uses", num: 1, get: (r) => r.uses, show: (r) => r.uses.toLocaleString() },
      ...(S.group === "all" ? [["player", "Players"], ["coach", "Coaches"], ["staff", "Staff"]].filter(([g]) => A[g]?.size).map(([g, l]) => ({ key: g, label: l, num: 1, get: (r) => r[g] ?? -1, show: (r) => pc(r[g]) })) : []),
      ...(rows.some((r) => r.d != null) ? [{ key: "d", label: "vs before", num: 1, get: (r) => (typeof r.d === "number" ? r.d : 999), show: (r) => (r.d == null ? "" : r.d === "new" ? "new" : el("span", { class: r.d > 0 ? "ua-up" : r.d < 0 ? "ua-dn" : "" }, `${r.d > 0 ? "▲ " : r.d < 0 ? "▼ " : ""}${Math.abs(r.d)} pts`)) }] : [])];
    /* worth a look: a page most people open but few change anything on; Player types seen but not tapped */
    const tips = [];
    const R = new Map(rows.map((r) => [r.k, r]));
    const hasFilters = new Set(X.G.flatMap((d) => Object.keys(d.ev || {}).filter((k) => k.startsWith("filter@")).map((k) => k.slice(7)))); /* (only pages where a filter change has ever been seen) */
    for (const [p, l] of Object.entries(PAGE_FEATS)) { const o = R.get(`page:${p}`), f = R.get(`filter@${p}`); if (hasFilters.has(p) && o && o.p >= 30 && (!f || f.p <= o.p / 2)) tips.push(`${o.p}% of people open ${l.replace(" · open", "")}, but only ${f ? f.p : 0}% change its filters.`); }
    const home = homeDepth(cur), ty = home?.find((h) => h.id === "types"), tt = R.get("types_tap");
    if (ty && ty.p >= 20) tips.push(`Player types is seen in ${ty.p}% of Home visits; ${tt ? tt.p : 0}% of people have tapped a type.`);
    /* players picked, searches, Ask Cal topics */
    const picks = new Map(); for (const d of cur) for (const [k, nn] of Object.entries(d.picks || {})) { const p = picks.get(k) || picks.set(k, { k, n: 0, who: new Set() }).get(k); p.n += nn; p.who.add(d.uid); }
    const qs = new Map(); for (const d of cur) for (const [m, ok] of [[d.q, true], [d.qx, false]]) for (const [k, nn] of Object.entries(m || {})) { const t = k.replace(/_/g, " "), q = qs.get(t) || qs.set(t, { t, n: 0, hit: 0 }).get(t); q.n += nn; if (ok) q.hit += nn; }
    const cal = {}; for (const d of cur) for (const [k, nn] of Object.entries(d.ev || {})) if (k.startsWith("calt_")) cal[k.slice(5)] = (cal[k.slice(5)] || 0) + nn;
    return [
      tips.length ? el("div", { class: "ua-callout" }, [el("b", {}, "Worth a look: "), tips.slice(0, 2).join(" ")]) : null,
      el("div", { class: "ua-grid" }, [
        card("Feature use", "People who used each feature at least once in this period (share of those active)", rows.length ? sortTable("ua-feat", cols, rows, draw, { key: "p", dir: -1 }, { cls: "ua-feat" }) : since1476("feature use")),
      ]),
      el("div", { class: "ua-grid ua-g2e" }, [
        card("How far down Home people get", "Share of Home visits where each part came on screen", home ? hbars(home.map((h) => [h.name, h.p, `${h.name}: ${h.p}% of ${h.views} Home visits`]), { unit: "%", max: 100 }) : since1476("sections")),
        card("Ask Cal", "Questions asked, by topic", sum(cal) ? hbars(Object.entries(cal).sort((a, b) => b[1] - a[1]).map(([k, v]) => [CAL_T[k] || k, v, `${CAL_T[k] || k}: ${v} questions`])) : since1476("Ask Cal questions")),
      ]),
      el("div", { class: "ua-grid ua-g2e" }, [
        card("Players people look at", "Most picked in the header chip and Search", picks.size ? sortTable("ua-picks", [{ key: "name", label: "Player", get: (p) => keyName(W, p.k) || p.k.replace(/^c_/, "") },
          { key: "n", label: "Picks", num: 1, get: (p) => p.n }, { key: "who", label: "People", num: 1, get: (p) => p.who.size }], [...picks.values()], draw, { key: "n", dir: -1 }) : since1476("player picks")),
        card("Search", "What people typed (3+ letters), and what found nothing", qs.size ? sortTable("ua-q", [{ key: "t", label: "Search", get: (q) => q.t },
          { key: "n", label: "Times", num: 1, get: (q) => q.n }, { key: "hit", label: "Found", num: 1, get: (q) => (q.hit ? 1 : 0), show: (q) => (q.hit ? "✓" : el("span", { class: "ua-dn" }, "✕ none")) }], [...qs.values()], draw, { key: "n", dir: -1 }) : since1476("searches")),
      ]),
    ];
  }
  function homeDepth(cur) {
    const ds0 = cur.filter((d) => d.sec && Object.keys(d.sec).some((k) => k.startsWith("home__")));
    const views = ds0.reduce((t, d) => t + (d.pages?.home || 0), 0); if (!views) return null;
    const m = new Map(); for (const d of ds0) for (const [k, nn] of Object.entries(d.sec)) if (k.startsWith("home__")) { const id = k.slice(6), s = m.get(id) || m.set(id, { id, n: 0, name: d.secN?.[k] || id }).get(id); s.n += nn; if (d.secN?.[k]) s.name = d.secN[k]; }
    return [...m.values()].map((s) => ({ ...s, views, p: Math.min(100, pct(s.n, views)) })).sort((a, b) => b.p - a.p).slice(0, 12);
  }
  /* horizontal bars, one colour (gold), the value at the end */
  function hbars(rows, { unit = "", max = null } = {}) {
    const mx = max || Math.max(1, ...rows.map((r) => r[1]));
    return el("div", { class: "ua-hbars" }, rows.map(([l, v, t]) => el("div", { class: "ua-hb", title: t || `${l}: ${v}${unit}` }, [el("span", {}, l), el("span", { class: "ua-hb-t" }, el("i", { style: `width:${Math.max(1, (100 * v) / mx)}%` })), el("b", {}, `${v}${unit}`)])));
  }

  /* ======================= 3 · Journeys: where people finish, and where they give up ======================= */
  function journeys({ G, cur, W, typeOf }) {
    /* a funnel step: the people who did it and every step before it, in this period */
    const did = (k) => new Set(cur.filter((d) => d.ev?.[k]).map((d) => d.uid));
    const funnel = (steps) => { let keep = null; const v = steps.map(([k, l]) => { const w = did(k); keep = keep ? new Set([...keep].filter((u) => w.has(u))) : w; return [l, keep.size]; }); if (!v[0][1]) return null; return el("div", { class: "ua-funnel" }, v.map(([l, nn], i) => { const drop = i && v[i - 1][1] ? Math.round(100 * (1 - nn / v[i - 1][1])) : null;
      return el("div", { class: "ua-fs", title: `${l}: ${nn} ${nn === 1 ? "person" : "people"}` }, [el("span", {}, l), el("span", { class: "ua-hb-t" }, el("i", { style: `width:${Math.max(1, (100 * nn) / v[0][1])}%; opacity:${1 - i * 0.14}` })), el("b", {}, String(nn)), el("em", { class: drop >= 30 ? "ua-dn" : "" }, drop == null ? "" : `−${drop}%`)]); })); };
    const f1 = funnel([["pr_start", "Started a round"], ["pr_hole", "Finished a hole"], ["pr_all", "Finished every hole"], ["pr_save", "Saved it"]]);
    const f2 = funnel([["rv_open", "Opened the review"], ["rv_past3", "Went past slide 3"], ["rv_last", "Reached the last slide"], ["rv_present", "Presented full screen"], ["rv_pdf", "Exported a PDF"]]);
    /* return rates by the week people started (their first visit in the loaded days) */
    const firstOf = new Map(), act = new Map(); for (const d of G) { if (!firstOf.has(d.uid) || d.day < firstOf.get(d.uid)) firstOf.set(d.uid, d.day); (act.get(d.uid) || act.set(d.uid, new Set()).get(d.uid)).add(d.day); }
    const loadedFrom = G.reduce((m, d) => (d.day < m ? d.day : m), today);
    const coh = []; for (let w = 7; w >= 0; w--) { const e = addD(today, -7 * w), s = addD(e, -6); if (between(loadedFrom, s) < 28) continue; const who = [...firstOf].filter(([, f]) => f >= s && f <= e).map(([u]) => u); if (who.length) coh.push({ s, who, wks: w }); }
    const ret = coh.length ? el("div", { class: "ua-scrollx" }, retGrid(coh, act)) : el("p", { class: "muted small" }, "Not enough weeks loaded yet: return rates need a month of usage before the first week shown.");
    /* friction */
    const fr = new Map(); for (const d of cur) for (const [k, nn] of Object.entries(d.fr || {})) { const [t, p, dv] = k.split("__"), f = fr.get(k) || fr.set(k, { k, t, p, dv, n: 0, who: new Map() }).get(k); f.n += nn; const w = f.who.get(d.uid) || f.who.set(d.uid, []).get(d.uid); w.push(d.day); }
    const frRows = [...fr.values()];
    const sel = S.fr && fr.get(S.fr);
    /* the page tables from before (update 227/816) */
    const pages = new Map(), paths = new Map(), hows = new Map();
    for (const d of cur) { for (const [k, nn] of Object.entries(d.pages || {})) { const g = pages.get(k) || pages.set(k, { views: 0, sec: 0, who: new Set() }).get(k); g.views += nn; g.who.add(d.uid); }
      for (const [k, v] of Object.entries(d.pageSec || {})) { const g = pages.get(k) || pages.set(k, { views: 0, sec: 0, who: new Set() }).get(k); g.sec += v; g.who.add(d.uid); }
      for (const [k, nn] of Object.entries(d.paths || {})) { const [a, b, h] = k.split("__"), pk = `${a}__${b}`, g = paths.get(pk) || paths.set(pk, { a, b, n: 0, how: new Map() }).get(pk); g.n += nn; g.how.set(h, (g.how.get(h) || 0) + nn); hows.set(h, (hows.get(h) || 0) + nn); } }
    const tHow = [...hows.values()].reduce((a, b) => a + b, 0);
    void typeOf;
    return [
      el("div", { class: "ua-grid ua-g2e" }, [
        card("Entering a practice round", "People reaching each step in this period", f1 || since1476("practice rounds")),
        card("Season review", "People reaching each step in this period", f2 || since1476("season reviews")),
      ]),
      el("div", { class: "ua-grid ua-g2" }, [
        card("Do they come back?", "By the week people first used it: the share active in each week after", ret),
        card("Friction", "Signs a page let someone down. Tap one for who and when.", [frRows.length ? sortTable("ua-fr", [
          { key: "t", label: "Signal", get: (f) => FR[f.t] || f.t }, { key: "p", label: "Where", get: (f) => `${pageName(f.p)}${f.dv ? ` · ${f.dv}` : ""}` },
          { key: "n", label: "Times", num: 1, get: (f) => f.n }, { key: "who", label: "People", num: 1, get: (f) => f.who.size }], frRows, draw, { key: "n", dir: -1 }, { onRow: (f) => { S.fr = S.fr === f.k ? null : f.k; draw(); } }) : since1476("friction"),
          sel ? el("div", { class: "ua-frwho" }, [el("p", { class: "ua-sub" }, `${FR[sel.t] || sel.t} · ${pageName(sel.p)}${sel.dv ? ` · ${sel.dv}` : ""}`),
            ...[...sel.who].map(([u, dd]) => { const a = el("button", { type: "button", class: "linklike" }, W.nameOf(u)); a.addEventListener("click", () => { S.person = u; draw(); }); return el("div", {}, [a, el("span", { class: "muted" }, ` · ${[...new Set(dd)].sort().map(fmtDay).join(", ")}`)]); })]) : null]),
      ]),
      el("div", { class: "usage-cols" }, [
        el("div", {}, [el("h4", {}, "Most visited pages"), sortTable("pages", [
          { key: "page", label: "Page", get: (r) => pageName(r[0]) }, { key: "views", label: "Views", num: 1, get: (r) => r[1].views, show: (r) => r[1].views.toLocaleString() },
          { key: "sec", label: "Time", num: 1, get: (r) => r[1].sec, show: (r) => dur(r[1].sec) }, { key: "who", label: "People", num: 1, get: (r) => r[1].who.size }], [...pages], draw, { key: "views", dir: -1 })]),
        el("div", {}, [el("h4", {}, "Most common moves"), sortTable("paths", [
          { key: "from", label: "From", get: (r) => pageName(r.a) }, { key: "to", label: "To", get: (r) => pageName(r.b) }, { key: "n", label: "Times", num: 1, get: (r) => r.n },
          { key: "how", label: "Mostly by", get: (r) => { const t = [...r.how].sort((x, y) => y[1] - x[1])[0]; return t ? HOW[t[0]] || t[0] : "—"; } }], [...paths.values()], draw, { key: "n", dir: -1 }),
          el("table", { class: "usage-how" }, el("tbody", {}, [...hows].sort((a, b) => b[1] - a[1]).map(([h, nn]) => el("tr", {}, [el("td", {}, HOW[h] || h), el("td", { class: "num" }, nn.toLocaleString()), el("td", { class: "num muted" }, `${pct(nn, tHow)}%`)])))),
          el("p", { class: "muted small" }, "Back means Back/Forward or a typed address. Lots of Back after a page can mean it was a dead end.")]),
      ]),
    ];
  }
  function retGrid(coh, act) {
    const L = 108, T = 22, cw = 58, ch = 26, cols = 8;
    const g = sv("svg", { viewBox: `0 0 ${L + cols * cw} ${T + coh.length * ch + 4}`, class: "ua-svg", role: "img", "aria-label": "Share of each week's new people still active each week after" });
    for (let k = 0; k < cols; k++) g.append(sv("text", { x: L + k * cw + cw / 2, y: 13, "text-anchor": "middle", class: "ua-ax" }, k ? `Wk ${k}` : "Start"));
    coh.forEach((c, r) => { g.append(sv("text", { x: L - 8, y: T + r * ch + 17, "text-anchor": "end", class: "ua-ax" }, `${fmtDay(c.s)} · ${c.who.length}`));
      for (let k = 0; k <= Math.min(cols - 1, c.wks); k++) { const s = addD(c.s, 7 * k), e = addD(s, 6), nn = c.who.filter((u) => [...act.get(u)].some((d) => d >= s && d <= e)).length, p = pct(nn, c.who.length);
        g.append(sv("g", {}, [tip(`Started the week of ${fmtDay(c.s)}: ${nn} of ${c.who.length} active in week ${k}`), sv("rect", { x: L + k * cw, y: T + r * ch, width: cw - 2, height: ch - 2, rx: 2, class: "ua-cell", style: `--f:${Math.round(10 + p * 0.9)}%` }),
          sv("text", { x: L + k * cw + cw / 2 - 1, y: T + r * ch + 17, "text-anchor": "middle", class: p > 55 ? "ua-cv dark" : "ua-cv" }, `${p}%`)])); } });
    return g;
  }

  /* ======================= 4 · People ======================= */
  function people({ cur, W, typeOf }) {
    const P = new Map();
    for (const d of cur) { const p = P.get(d.uid) || P.set(d.uid, { uid: d.uid, name: W.nameOf(d.uid), type: typeOf(d.uid), days: 0, sec: 0, views: 0, pages: new Map(), dev: {}, last: "" }).get(d.uid);
      p.days++; p.sec += d.seconds || 0; if (d.day > p.last) p.last = d.day; for (const [k, nn] of Object.entries(d.pages || {})) { p.views += nn; p.pages.set(k, (p.pages.get(k) || 0) + nn); }
      for (const [k, v] of Object.entries(d.dev || {})) p.dev[k] = (p.dev[k] || 0) + v; }
    const mostly = (p) => { const t = Object.entries(p.dev).sort((a, b) => b[1] - a[1])[0]; return t ? DEVS.find(([k]) => k === t[0])?.[1] || t[0] : "—"; };
    return [el("p", { class: "ua-sub" }, "Tap anyone for their own story: when they come, what they use, and what they've never found."),
      sortTable("people", [
        { key: "name", label: "Who", get: (p) => p.name }, { key: "type", label: "Type", get: (p) => GROUP1[p.type] }, { key: "days", label: "Days", num: 1, get: (p) => p.days },
        { key: "sec", label: "Total time", num: 1, get: (p) => p.sec, show: (p) => dur(p.sec) }, { key: "avg", label: "Avg a day", num: 1, get: (p) => p.sec / p.days, show: (p) => dur(p.sec / p.days) },
        { key: "views", label: "Views", num: 1, get: (p) => p.views }, { key: "dev", label: "Mostly on", get: mostly },
        { key: "top", label: "Most used", get: (p) => { const t = [...p.pages].sort((a, b) => b[1] - a[1])[0]; return t ? pageName(t[0]) : "—"; } },
        { key: "last", label: "Last", date: 1, get: (p) => p.last }], [...P.values()], draw, { key: "sec", dir: -1 }, { cls: "usage-people", onRow: (p) => { S.person = p.uid; draw(); } })];
  }
  function personView(X, uid) {
    const { cur, W, typeOf } = X, mine = cur.filter((d) => d.uid === uid), type = typeOf(uid);
    const back = el("button", { type: "button", class: "linklike ua-back" }, "← Everyone"); back.addEventListener("click", () => { S.person = null; S.kpi = null; draw(); });
    const head = el("div", { class: "ua-phead" }, [back, el("h3", {}, [W.nameOf(uid), " ", el("span", { class: "ua-tag" }, GROUP1[type])])]);
    if (!mine.length) return [head, el("p", { class: "muted small" }, "No usage from them in this period. Try a longer one.")];
    const secs = mine.reduce((t, d) => t + (d.seconds || 0), 0), dev = {}, pageSec = {}, picks = {}, ev = {};
    for (const d of mine) { for (const [k, v] of Object.entries(d.dev || {})) dev[k] = (dev[k] || 0) + v; for (const [k, v] of Object.entries(d.pageSec || {})) pageSec[k] = (pageSec[k] || 0) + v;
      for (const [k, v] of Object.entries(d.picks || {})) picks[k] = (picks[k] || 0) + v; for (const [k, v] of Object.entries(d.ev || {})) if (!k.startsWith("calt_")) ev[k] = (ev[k] || 0) + v; }
    const visits = mine.flatMap((d) => Object.values(d.j || {}).map((v) => ({ ...v, day: d.day }))).sort((a, b) => (b.day + b.t).localeCompare(a.day + a.t));
    const lens = visits.map((v) => (v.s || []).reduce((t, x) => t + (x.t || 0), 0)).filter((x) => x > 0);
    const lastDay = mine.reduce((m, d) => (d.day > m ? d.day : m), ""), lastV = visits.find((v) => v.day === lastDay);
    const devTop = Object.entries(dev).sort((a, b) => b[1] - a[1])[0], pgTop = Object.entries(pageSec).sort((a, b) => b[1] - a[1])[0], pkTop = Object.entries(picks).sort((a, b) => b[1] - a[1])[0];
    const devName = (k) => DEVS.find(([x]) => x === k)?.[1] || k;
    /* features their peers use (30%+ of the active people of their type) that they never have, in the loaded days */
    const { A, rows } = featureRows(X);
    const everMine = new Set(X.G.filter((d) => d.uid === uid).flatMap((d) => [...Object.keys(d.ev || {}), ...Object.keys(PAGE_FEATS).filter((p) => d.pages?.[p]).map((p) => `page:${p}`)]));
    const never = rows.filter((r) => !everMine.has(r.k) && (r[type] ?? r.p) >= 30 && (A[type]?.size || 0) > 1).sort((a, b) => (b[type] ?? b.p) - (a[type] ?? a.p)).slice(0, 5);
    /* (update 1572) each card's detail: what its number is made of */
    const own = W.keyOf?.(uid) || null;
    const tbl = (heads, rows) => rows.length ? el("table", { class: "plain ua-t" }, [el("thead", {}, el("tr", {}, heads.map((h, i) => el("th", { class: i ? "num" : null }, h)))), el("tbody", {}, rows.map((r) => el("tr", {}, r.map((v, i) => el("td", { class: i ? "num" : null }, v))))) ]) : el("p", { class: "muted small" }, "Nothing recorded in this period.");
    const byShare = (o) => Object.entries(o).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    const kpiDetail = () => { if (!S.kpi) return null; const days = [...mine].sort((a, b) => b.day.localeCompare(a.day));
      const visitsOn = (day) => visits.filter((v) => v.day === day);
      const D = {
        last: ["Their latest visits", "When each visit started, on what, and for how long", tbl(["Visit", "Device", "Length"], visits.slice(0, 15).map((v) => [`${fmtDayW(v.day)} · ${t12(v.t)}`, devName(v.d), dur((v.s || []).reduce((t, x) => t + (x.t || 0), 0))]))],
        days: ["The days they were active", "Each day in this period they used the site", tbl(["Day", "Visits", "Time"], days.map((d) => [fmtDayW(d.day), String(visitsOn(d.day).length || "\u2014"), dur(d.seconds || 0)]))],
        time: ["Where the time went", "Active time each day, and its longest visit", tbl(["Day", "Time", "Longest visit"], days.map((d) => { const L = visitsOn(d.day).map((v) => (v.s || []).reduce((t, x) => t + (x.t || 0), 0)); return [fmtDayW(d.day), dur(d.seconds || 0), L.length ? dur(Math.max(...L)) : "\u2014"]; }))],
        dev: ["Devices", "Their active time on each kind of device", tbl(["Device", "Time", "Share"], byShare(dev).map(([k, v]) => [devName(k), dur(v), `${pct(v, sum(dev))}%`]))],
        page: ["Pages", "Their time on each page", tbl(["Page", "Time", "Share"], byShare(pageSec).map(([k, v]) => [pageName(k), dur(v), `${pct(v, sum(pageSec))}%`]))],
        picks: ["Players they picked", "Each player picked in the header chip or Search, and how often", tbl(["Player", "Times", "Share"], byShare(picks).map(([k, v]) => [keyName(W, k, own), String(v), `${pct(v, sum(picks))}%`]))],
      }[S.kpi];
      return D ? card(D[0], D[1], D[2], "ua-kpi-detail") : null; };
    const label = (k) => (k.startsWith("filter@") ? `Filters · ${pageName(k.slice(7))}` : EV[k] || k);
    const flow = (v) => el("div", { class: "ua-visit" }, [el("p", { class: "ua-sub" }, `${fmtDayW(v.day)} · ${t12(v.t)} · ${devName(v.d)} · ${dur((v.s || []).reduce((t, x) => t + (x.t || 0), 0))}`),
      el("div", { class: "ua-flow" }, (v.s || []).flatMap((x, i) => [i ? el("span", { class: "ua-arr" }, `${x.v ? `${x.v} ` : ""}→`) : null,
        el("span", { class: "ua-step" }, [el("b", {}, pageName(x.p)), el("small", {}, [dur(x.t), ...(x.x || []).map((e) => NOTE[e] || label(e)).filter(Boolean).map((t) => ` · ${t}`)].join(""))])]).filter(Boolean))]);
    return [head,
      el("div", { class: "ua-kpis" }, [
        kpiTap("last", "Last seen", fmtDay(lastDay), lastV ? `${devName(lastV.d)} · ${t12(lastV.t)}` : ""),
        kpiTap("days", "Days active", String(mine.length), `of the last ${X.days}`),
        kpiTap("time", "Active time", dur(secs), lens.length ? `median visit ${dur(median(lens))}` : ""),
        kpiTap("dev", "Mostly", devTop ? devName(devTop[0]) : "—", devTop ? `${pct(devTop[1], sum(dev))}% of time` : "counted from update 1476"),
        kpiTap("page", "Favorite page", pgTop ? pageName(pgTop[0]) : "—", pgTop ? `${pct(pgTop[1], sum(pageSec))}% of time` : ""),
        kpiTap("picks", "Players picked", String(Object.keys(picks).length), pkTop ? `${keyName(W, pkTop[0], own)} most` : "counted from update 1476"),
      ]),
      kpiDetail(),
      el("div", { class: "ua-grid ua-g2" }, [
        card("Their last visits", "Each visit, page by page: how they got there, the time on each, and what they did", visits.length ? visits.slice(0, 6).map(flow) : since1476("visits")),
        card("Features", "Used in this period, and what their peers use that they never have", [
          Object.keys(ev).length ? el("table", { class: "plain ua-t" }, [el("thead", {}, el("tr", {}, [el("th", {}, "Used"), el("th", { class: "num" }, "Times")])),
            el("tbody", {}, Object.entries(ev).filter(([k]) => !FUNNEL_ONLY.has(k)).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => el("tr", {}, [el("td", {}, label(k)), el("td", { class: "num" }, String(v))])))]) : since1476("feature use"),
          never.length ? el("table", { class: "plain ua-t ua-never" }, [el("thead", {}, el("tr", {}, [el("th", {}, "Never used"), el("th", {}, "Who else does")])),
            el("tbody", {}, never.map((r) => el("tr", {}, [el("td", {}, r.name), el("td", {}, `${r[type] ?? r.p}% of ${S.group === "all" || S.group === type ? GROUPN[type] : "people"}`)])))]) : null,
          never.length ? el("p", { class: "muted small" }, "Features their peers use that they haven't found: worth a nudge.") : null]),
      ])];
  }

  draw();
  return box;
}
