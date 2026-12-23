// WITB: every club you've ever played, and your bag.
//   Add a club at the top. Tap a club in the list to put it in (or take it out of) your bag: clubs in the
//   bag are highlighted and listed under "Your bag" at the bottom (up to 14). Each club shows how many
//   entered rounds it was used in, its attempts per round and its strokes gained per attempt.
// Your bag becomes the Club choice on each shot in Data Entry.
import { el, mount, confirmAction } from "../ui.js";
import { getState } from "../auth.js";
import { teamLabels } from "../names.js";
import { playerPicker } from "../playerPicker.js";
import { watchBagDoc, bagOwnerOf, saveLibrary, libraryFrom, newClubId, CLUB_TYPES, CLUB_CATS, MAX_CLUBS, clubLabel, clubRank, clubMake, shotUsesClub, shaftText, FLEXES, sameClub } from "../bag.js";
import { watchPlayerRounds } from "../rounds.js";
import { strokesGained } from "../roundCalc.js";
import { sgColor } from "../sg.js";
import { myEntryKey } from "./dataEntry.js";
import { effectiveTeam } from "../preview.js";
import { uidForClient, getUserProfile } from "../store.js";
import { tourBag, splitMake } from "../witbData.js"; // (update 828: the bag from the stats data)

/* (update 1100) a club's pop-up: its numbers and every tournament it was used at, with Put in Bag / Remove from Bag */
const sgF = (v, d = 2) => (v == null || !Number.isFinite(v) ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(d)}`);
export async function clubPop({ kicker, title, make, inBag, tiles = [], rows = null, evs = null, evNote = "", action = null, extra = null, rename = null, top = [], own = null }) { /* (update 1631) top: buttons beside the name (Edit, Remove, Put in / Remove from Bag all up there); own: the entered rounds with it */ /* (update 1630) rename: the admin's Edit, its new name saved at every event */ // (update 1571) rows: [[label, tiles]], one above the other, column for column
  const { popup } = await import("./insightPages.js");
  const list = evs ? [...evs].sort((a, b) => String(b.date || b.year).localeCompare(String(a.date || a.year))) : [];
  const btn = action ? el("button", { type: "button", class: `btn${inBag ? " ghost" : ""} cp-act` }, inBag ? "Remove from Bag" : "Put in Bag") : null, msg = el("p", { class: "muted small", role: "status" });
  const edBtn = el("button", { type: "button", class: "btn ghost cp-act" }, "Edit"), edBox = el("div", { class: "cp-ren", hidden: "" });
  /* (update 1631) the entered rounds it was used in: the course, the date, its attempts and strokes gained per attempt */
  const ownBox = own?.length ? el("div", { class: "ip-tw cp-own" }, el("table", { class: "ip-t cp-evs" }, [el("thead", {}, el("tr", {}, ["Course", "Date", "Attempts", "SG / Attempt"].map((h, i) => el("th", { class: i >= 1 ? "num" : null }, h)))),
    el("tbody", {}, [...own].sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))).map((o) => { const v = o.n ? o.sg / o.n : null; return el("tr", {}, [el("td", {}, o.course || "\u2014"), el("td", { class: "num" }, o.date ? String(o.date).slice(0, 10) : "\u2014"), el("td", { class: "num" }, String(o.shots)), el("td", { class: `num ${v == null ? "" : v >= 0 ? "pos" : "neg"}` }, v == null ? "\u2014" : sgF(v, 3))]); }))])) : null;
  /* (update 1575) a club played in more than one year: a year filter; a year shows that year's tour numbers (from its
     tournaments) in place of the career's, and only that year's tournaments */
  const years = [...new Set(list.map((e) => String(e.year || "")).filter(Boolean))].sort().reverse();
  let yr = null;
  const topBox = el("div"), evBox = el("div");
  const yearTiles = (xs) => { const n = xs.reduce((t, e) => t + (e.rounds || 0), 0), sgs = xs.filter((e) => e.sg != null), sh = sgs.reduce((t, e) => t + (e.shots || 0), 0), sg = sgs.reduce((t, e) => t + e.sg, 0), rn = sgs.reduce((t, e) => t + (e.rounds || 0), 0);
    const pn = (v, dp) => [v == null ? "\u2014" : sgF(v, dp), v == null ? "" : v >= 0 ? "pos" : "neg"];
    return [["Season", yr], ["Rounds", String(n)], ["SG / Round", ...pn(rn ? sg / rn : null, 2)], ["SG / Attempt", ...pn(sh ? sg / sh : null, 3)]]; };
  const drawTop = () => {
    const ls = yr ? list.filter((e) => String(e.year) === yr) : list;
    const rows0 = rows && yr ? rows.map(([lab, ts]) => (lab === "Tour" ? [lab, yearTiles(ls)] : [lab, ts])) : rows, tiles0 = yr && !rows?.length ? yearTiles(ls) : tiles;
    { const rows = rows0, tiles = tiles0;
      mount(topBox, rows?.length ? el("div", { class: "cp-rows" }, rows.flatMap(([lab, ts]) => [el("span", { class: "cp-rlab" }, lab), ...ts.map(([k, v, cls]) => el("div", { class: "cp-tile" }, [el("b", { class: cls || "" }, v), el("span", {}, k)]))]))
      : tiles.length ? el("div", { class: "cp-tiles" }, tiles.map(([k, v, cls]) => el("div", { class: "cp-tile" }, [el("b", { class: cls || "" }, v), el("span", {}, k)]))) : null); }
    { const list = ls; mount(evBox, list.length ? el("div", { class: "ip-tw" }, el("table", { class: "ip-t cp-evs" }, [el("thead", {}, el("tr", {}, ["Tournament", "Year", "Rounds", ...(list.some((e) => e.sg != null) ? ["Shots", "SG per round", "SG per shot"] : [])].map((h, i) => el("th", { class: i >= 1 ? "num" : null }, h)))),
      el("tbody", {}, list.map((e) => el("tr", {}, [el("td", {}, e.event || "—"), el("td", { class: "num" }, String(e.year || "")), el("td", { class: "num" }, String(e.rounds)),
        ...(list.some((x) => x.sg != null) ? [el("td", { class: "num" }, e.shots ? String(e.shots) : "—"), el("td", { class: `num ${e.sg == null ? "" : e.sg / Math.max(1, e.rounds) >= 0 ? "pos" : "neg"}` }, e.sg == null ? "—" : sgF(e.sg / Math.max(1, e.rounds))), el("td", { class: `num ${e.sg == null || !e.shots ? "" : e.sg >= 0 ? "pos" : "neg"}` }, e.sg == null || !e.shots ? "—" : sgF(e.sg / e.shots, 3))] : [])])))])) : evNote ? el("p", { class: "muted small" }, evNote) : null); }
  };
  const yrSeg = years.length > 1 ? el("div", { class: "seg cp-years", role: "group", "aria-label": "Year" }, [null, ...years].map((y) => {
    const b = el("button", { type: "button", class: `seg-btn${y === yr ? " on" : ""}`, "aria-pressed": String(y === yr) }, y || "All");
    b.addEventListener("click", () => { yr = y; for (const x of yrSeg.children) { const on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-pressed", String(on)); } drawTop(); }); return b; })) : null;
  drawTop();
  const close = popup(title, [
    el("div", { class: "cp-topbar" }, [el("div", { class: "cp-head" }, [el("strong", { class: "cp-make" }, make || "—"), inBag ? el("span", { class: "tag type-player bag-tag" }, "In bag") : null]),
      top.some(Boolean) || btn || rename ? el("div", { class: "cp-btns cp-top" }, [...top, rename ? edBtn : null, btn]) : null]), edBox,
    yrSeg, topBox,
    extra ? el("div", { class: "cp-extra" }, extra) : null,
    own?.length ? ownBox : null,
    evBox, msg], kicker);
  edBtn.addEventListener("click", () => { const inp = el("input", { type: "text", class: "wb-in wide cp-ren-in", value: make || "", "aria-label": "New name" }), ok = el("button", { type: "button", class: "btn small" }, "Save"), no = el("button", { type: "button", class: "link" }, "Cancel");
    const done = () => { edBox.hidden = true; edBtn.hidden = false; mount(edBox, []); };
    const go = async () => { const v = inp.value.replace(/\s+/g, " ").trim(); if (!v || v === make) { done(); return; } ok.disabled = no.disabled = inp.disabled = true; msg.textContent = "Saving\u2026";
      try { await rename(v); msg.textContent = "Saved. Reloading so every page uses the new name\u2026"; location.reload(); } catch (err) { console.error(err); msg.textContent = "Couldn\u2019t save that."; ok.disabled = no.disabled = inp.disabled = false; } };
    ok.addEventListener("click", go); no.addEventListener("click", done); inp.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); if (e.key === "Escape") { e.stopPropagation(); done(); } });
    mount(edBox, [el("p", { class: "muted small" }, "The name at every event (the stats file\u2019s name is kept on record)"), el("div", { class: "wb-row" }, [inp, ok, no])]); edBox.hidden = false; edBtn.hidden = true; inp.focus(); inp.select(); });
  btn?.addEventListener("click", async () => { btn.disabled = true; msg.textContent = "Saving…"; try { await action(!inBag); close(); } catch (err) { console.error(err); btn.disabled = false; msg.textContent = "Couldn’t save that. Only the admin can change a tour player’s bag."; } });
  return close;
}
/** (update 1281) strokes gained per shot of one club or a set's clubs (each: sg per round, rounds, shots) */
const perShot = (xs) => { const n = xs.reduce((t, x) => t + (x.shots || 0), 0); return n ? xs.reduce((t, x) => t + (x.sg || 0) * (x.rounds || 0), 0) / n : null; };
const mergeEvs = (xs) => { const m = new Map(); for (const x of xs) for (const [k, e] of x.evs || []) { const o = m.get(k); if (!o) m.set(k, { ...e }); else { o.rounds = Math.max(o.rounds, e.rounds); o.shots += e.shots || 0; if (e.sg != null) o.sg = (o.sg || 0) + e.sg; } } return [...m.values()]; };

/** (update 828) the bag as the stats data has it (the clubs at their last 3 events, the model hit most with each, the ball) */
function tourCard(key, name, onData, bagFn = null, layout = false) { /* (update 1630) layout: as My Bag (the current bag beside every club played) */ // (update 1573) bagFn: the bag now, so the data's plain Iron / Wedge shots get a club by yardage
  const box = el("section", { class: layout ? "witb-tour witb-tour-l" : "panel bag-panel witb-tour" }, [el("p", { class: "muted small" }, "Reading their shots…")]);
  if (!key) { box.hidden = true; return box; }
  const admin = !!getState().isAdmin;
  /* (update 1631) a tour player's own page (layout): the admin's numbers / lofts for the data's plain Iron / Wedge */
  const load = () => (layout ? import("../productEdits.js").then((m) => m.editsReady().then(() => [m.setsOf(key), m.yardsOf(key)])).catch(() => [null, null]) : Promise.resolve([null, null])).then(([sets, yards]) => tourBag(key, name, null, bagFn?.() || null, sets, yards)).then((T) => { /* (update 1632) yards: the admin's stock yardages */
    if (!T || !T.clubs.length) { box.hidden = true; onData?.(null); return; }
    const fmt = (v) => (v == null ? "—" : `${v >= 0 ? "+" : ""}${v.toFixed(2)}`);
    // (update 830) the whole career, grouped as My Current Bag is (Drivers, Fairway woods … Putters, then the balls); the ones in the bag now lit
    // (update 831) the data's own kinds: Drivers apart from Non-Drivers (woods and irons off the tee), Irons apart from Wedges;
    // each group best first by strokes gained per round, the values coloured
    const GROUPS = [["Driver", "Drivers"], ["Non-Driver", "Non-Driver"], ["Fairway Wood", "Fairway woods"], ["Hybrid", "Hybrids"], ["Iron", "Irons"], ["Wedge", "Wedges"], ["Putter", "Putters"], [null, "Other clubs"]];
    const KNOWN = new Set(GROUPS.map(([g]) => g).filter(Boolean)), groupOf = (c) => (c.kind && KNOWN.has(c.kind) ? c.kind : c.cat && KNOWN.has(c.cat) ? c.cat : null);
    const bySg = (a, b) => (b.sg ?? -99) - (a.sg ?? -99);
    const sgTd = (v, dp = 2) => el("td", { class: "num strong", style: v == null ? "" : `color:${sgColor(v * (dp === 3 ? 20 : 1))}` }, v == null ? "—" : `${v >= 0 ? "+" : ""}${v.toFixed(dp)}`);
    const rows = [];
    // irons of the same model are a set, one row ("4 Iron–PW set"), as My Current Bag shows them
    const setsOf = (list) => { const by = new Map(); for (const c of list) { const k = `${c.brand} ${c.model}`.trim().toLowerCase(); (by.get(k) || by.set(k, []).get(k)).push(c); }
      const out = []; for (const xs of by.values()) { if (xs.length < 2) { out.push(...xs); continue; } out.push({ ...xs[0], label: `${xs[0].label}–${xs.at(-1).label} set`, rounds: Math.max(...xs.map((x) => x.rounds)), sg: xs.reduce((t, x) => t + (x.sg || 0) * x.rounds, 0) / Math.max(1, xs.reduce((t, x) => t + x.rounds, 0)), seasons: (() => { const y = [...new Set(xs.flatMap((x) => [...(x.yrs || [])]))].sort(); return y.length > 1 ? `${y[0]}-${String(y.at(-1)).slice(2)}` : y[0] || xs[0].seasons; })(), inBag: xs.some((x) => x.inBag), n: xs.length, members: xs, shots: xs.reduce((t, x) => t + (x.shots || 0), 0) }); }
      return out.sort(bySg); };
    // (update 1100) the label as wide as the others; "In bag" beside it (it doesn't push the label); a row opens the club's pop-up
    /* (update 1629) no Club column: the brand / model, "In bag" beside it; (update 1630) the name changed in the club's pop-up (Edit) */
    const nameCell = (c, ball) => { const nm = ball ? c.model : `${c.brand} ${c.model}`.trim(), lb = ball ? null : c.label;
      return el("td", { class: "c-club c-make" }, el("div", { class: "witb-nm" }, [lb && !/^(driver|putter|non.?driver|iron|wedge)$/i.test(lb) ? el("span", { class: "witb-tl" }, lb) : null,
        el("strong", { class: "c-lab" }, [nm || "\u2014", c.inBag ? el("span", { class: "tag type-player bag-tag" }, "In bag") : null])])); };
    const open = (c, ball = false) => { const mk = ball ? c.model : `${c.brand} ${c.model}`.trim(), parts = c.members || [c];
      clubPop({ kicker: `${name}’s bag`, title: ball ? "Ball" : c.label, make: mk, inBag: c.inBag,
        tiles: [["Seasons", c.seasons || "—"], ["Rounds", String(c.rounds)], ...(!ball && c.yards ? [["Stock yds", String(c.yards)]] : []) /* (update 1631) */, ...(ball ? [] : [["Shots", String(c.shots || parts.reduce((t, x) => t + (x.shots || 0), 0) || "—")], ["SG per round", sgF(c.sg), c.sg == null ? "" : c.sg >= 0 ? "pos" : "neg"], (() => { const v = perShot(parts); return ["SG per shot", v == null ? "—" : sgF(v, 3), v == null ? "" : v >= 0 ? "pos" : "neg"]; })()]), ["Tournaments", String((ball ? [...(c.evs || new Map()).values()] : mergeEvs(parts)).length)]],
        evs: ball ? [...(c.evs || new Map()).values()] : mergeEvs(parts), evNote: "No tournaments on record.",
        rename: admin ? async (v) => { const pe = await import("../productEdits.js"), gs = ball ? [c.gear || `Ball|${c.model}`] : parts.map((x) => x.gear), kd = (g) => String(g || "").split("|")[0];
          const renames = [...new Set(gs.filter(Boolean))].map((g) => ({ from: g, to: `${kd(g)}|${v}`, kind: kd(g) })).filter((r) => r.from !== r.to); if (renames.length) await pe.saveWitbEdits(key, { renames }, name); } : null,
        action: admin ? async (put) => { const pe = await import("../productEdits.js"); await pe.setBagSlots(key, ball ? { Ball: put ? c.model : "" } : Object.fromEntries(parts.map((x) => [x.label, put ? `${x.brand} ${x.model}`.trim() : ""]))); await load(); } : null }); };
    const rowOf = (c, ball = false) => { const tr = el("tr", { class: `club-row${c.inBag ? " in-bag" : ""}`, tabindex: "0", role: "button", title: "Tap for this club’s numbers" },
      ball ? [nameCell(c, true), el("td", { class: "num" }, String(c.rounds)), el("td", { class: "num" }, ""), el("td", { class: "num" }, "")]
        : [nameCell(c, false), el("td", { class: "num" }, String(c.rounds)), sgTd(c.sg), sgTd(perShot(c.members || [c]), 3)]);
      tr.addEventListener("click", () => open(c, ball)); tr.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(c, ball); } }); return tr; };
    for (const [cat, title] of GROUPS) { const list0 = T.career.filter((c) => groupOf(c) === cat); if (!list0.length) continue; const list = cat === "Iron" ? setsOf(list0) : [...list0].sort(bySg);
      rows.push(el("tr", { class: "club-group" }, el("th", { colspan: "4", scope: "colgroup" }, [title, el("span", { class: "club-group-n" }, ` ${list.length}`)])));
      for (const c of list) rows.push(rowOf(c)); }
    if (T.balls.length) { rows.push(el("tr", { class: "club-group" }, el("th", { colspan: "4", scope: "colgroup" }, ["Balls", el("span", { class: "club-group-n" }, ` ${T.balls.length}`)])));
      for (const b of T.balls) rows.push(rowOf(b, true)); }
    /* (update 1100: no heading or explainer) */
    const table = el("div", { class: "table-scroll" }, el("table", { class: "plain club-table witb-tour-t" }, [el("thead", {}, el("tr", {}, ["Brand / model", "Rounds", "SG per round", "SG per shot"].map((h, i) => el("th", { class: i >= 1 ? "num" : null }, h)))), el("tbody", {}, rows)]));
    if (!layout) mount(box, [table]);
    else { /* (update 1630) the current bag (the clubs at their last events), each a tap away from its pop-up, beside Available Clubs */
      const BG = [["Woods", (c) => ["Driver", "Non-Driver", "Fairway Wood", "Hybrid"].includes(groupOf(c)) || (!groupOf(c) && /wood|hybrid|non.?driver/i.test(c.label))], ["Irons", (c) => groupOf(c) === "Iron"], ["Wedges", (c) => groupOf(c) === "Wedge"], ["Putter", (c) => groupOf(c) === "Putter"]];
      const bag = T.career.filter((c) => c.inBag), ball = T.balls.find((b) => b.inBag); let used = new Set();
      /* (update 1631) each club's stock yardage (its Driving Distance off the tee, else how far its approaches went, on average); the
         data's plain Iron / Wedge: the admin picks its numbers or lofts (Which irons? / Which lofts?), each then its own club */
      const generic = (c) => /^(iron|wedge)$/i.test(String(c.label || "")) && (groupOf(c) === "Iron" || groupOf(c) === "Wedge");
      const setsNow = T.sets || {}, setGears = new Set(Object.keys(setsNow).filter((g) => setsNow[g]?.length));
      let picking = null, yardsEd = null; /* the gear whose numbers are being picked; (update 1632) the club whose stock yardage is being typed in */
      const picker = (gear, cat0) => { const cat = cat0 === "Wedge" ? "Wedge" : "Iron", opts = (CLUB_TYPES[cat] || []).filter((x) => x !== cat), pick = new Set(setsNow[gear] || []), mk = String(gear).split("|").slice(1).join("|");
        const chips = el("div", { class: "witb-chips" }, opts.map((x) => { const b = el("button", { type: "button", class: `witb-chip${pick.has(x) ? " on" : ""}`, "aria-pressed": String(pick.has(x)) }, x);
          b.addEventListener("click", () => { if (pick.has(x)) pick.delete(x); else pick.add(x); b.classList.toggle("on", pick.has(x)); b.setAttribute("aria-pressed", String(pick.has(x))); }); return b; }));
        const ok = el("button", { type: "button", class: "btn small" }, "Save"), no = el("button", { type: "button", class: "link" }, "Cancel"), clr = setGears.has(gear) ? el("button", { type: "button", class: "link wb-out" }, "Back to the data\u2019s plain " + cat) : null, msg = el("span", { class: "muted small" });
        const put = async (types) => { ok.disabled = true; msg.textContent = "Saving\u2026"; try { const pe = await import("../productEdits.js"); await pe.setTourSets(key, gear, types); await load(); } catch (err) { console.error(err); ok.disabled = false; msg.textContent = "Couldn\u2019t save that."; } };
        ok.addEventListener("click", () => { if (!pick.size) { msg.textContent = cat === "Iron" ? "Tap the irons in the set." : "Tap the wedges\u2019 lofts."; return; } put([...pick]); });
        no.addEventListener("click", () => { picking = null; drawBag(); }); clr?.addEventListener("click", () => put([]));
        return el("div", { class: "wb-edit" }, [el("p", { class: "wb-elab" }, [el("strong", {}, cat === "Iron" ? "Which irons?" : "Which lofts?"), ` \u00b7 ${mk || "\u2014"}`]),
          el("p", { class: "muted small" }, `The stats data only says \u201c${cat}\u201d. Tap ${cat === "Iron" ? "the irons in the set" : "the wedges\u2019 lofts"}: then type in each one\u2019s stock yardage: its shots are split between them by it.`), chips, el("div", { class: "wb-row" }, [ok, no, clr, msg])]); };
      /* (update 1632) a stock yardage the admin types in (never worked out from the data): tap "Add" (or the yardage) to enter it */
      const ykey = (c) => `${c.label}|${`${c.brand} ${c.model}`.trim()}`;
      const yardEditor = (c) => { const yi = el("input", { type: "number", inputmode: "numeric", min: "1", max: "400", value: c.yards || "", placeholder: "yds", "aria-label": `${c.label} stock yardage`, class: "wb-in" }),
          ok = el("button", { type: "button", class: "btn small" }, "Save"), no = el("button", { type: "button", class: "link" }, "Cancel"), msg = el("span", { class: "muted small" });
        const go = async () => { const v = yi.value ? Math.round(Number(yi.value)) : 0; if (yi.value && !(v > 0 && v <= 400)) { msg.textContent = "1\u2013400 yds"; return; } ok.disabled = true; msg.textContent = "Saving\u2026";
          try { const pe = await import("../productEdits.js"); await pe.setTourYards(key, ykey(c), v); yardsEd = null; await load(); } catch (err) { console.error(err); ok.disabled = false; msg.textContent = "Couldn\u2019t save that."; } };
        ok.addEventListener("click", go); no.addEventListener("click", () => { yardsEd = null; drawBag(); }); yi.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); if (e.key === "Escape") { yardsEd = null; drawBag(); } });
        setTimeout(() => yi.isConnected && yi.focus(), 30);
        return el("div", { class: "wb-edit wb-edit-y" }, [el("p", { class: "wb-elab" }, [el("strong", {}, c.label), ` \u00b7 ${`${c.brand} ${c.model}`.trim() || "\u2014"}`]), el("div", { class: "wb-row" }, [el("span", { class: "wb-k" }, "Stock"), yi, el("span", { class: "muted small" }, "yds carry"), ok, no, msg])]); };
      const slot = (c, isBall = false) => { if (!isBall && generic(c) && picking === c.gear) return picker(c.gear, groupOf(c));
        if (!isBall && yardsEd === ykey(c)) return yardEditor(c);
        const fix = !isBall && admin && generic(c) && c.gear, canY = !isBall && admin && !generic(c) && c.cat !== "Putter" && c.kind !== "Putter";
        const yd = canY ? (() => { const y = el("span", { class: `wb-y wb-yb${c.yards ? "" : " wb-miss"}`, role: "button", tabindex: "0", title: "Type in its stock yardage" }, c.yards ? `${c.yards}` : "Add");
            const ed = (e) => { e.stopPropagation(); yardsEd = ykey(c); picking = null; drawBag(); }; y.addEventListener("click", ed); y.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ed(e); } }); return y; })()
          : isBall || !c.yards ? el("span", { class: "wb-y muted" }, "\u2014") : el("span", { class: "wb-y" }, String(c.yards));
        const b = el("button", { type: "button", class: `wb-slot${fix ? " fix" : ""}`, title: fix ? "Pick its numbers or lofts" : "Tap for this club\u2019s numbers" }, [el("span", { class: "wb-c" }, isBall ? "Ball" : c.label),
          el("span", { class: "wb-m" }, [el("span", { class: "wb-mk" }, isBall ? c.model : `${c.brand} ${c.model}`.trim() || "\u2014"), fix ? el("span", { class: "wb-n wb-bad" }, groupOf(c) === "Wedge" ? "Which lofts? Tap to pick them" : "Which irons? Tap to pick them") : null]), yd]);
        b.addEventListener("click", () => { if (fix) { picking = c.gear; drawBag(); return; } open(c, isBall); }); return b; };
      /* the irons / wedges the admin set: a link to change them, by the section */
      const sect = (g, xs) => { const gs = admin && (g === "Irons" || g === "Wedges") ? [...new Set(xs.filter((c) => c.est && setGears.has(c.gear)).map((c) => c.gear))] : [];
        return el("p", { class: "wb-sect" }, [g, ...gs.map((gear) => { const b = el("button", { type: "button", class: "link wb-sedit" }, g === "Irons" ? "Change irons" : "Change lofts"); b.addEventListener("click", () => { picking = gear; drawBag(); }); return b; })]); };
      const bagIn = bag.filter((c) => !(generic(c) && setGears.has(c.gear) && bag.some((x) => x.est && x.gear === c.gear))); /* (a set picked: its leftover plain shots not a club of their own) */
      const pickingSet = () => (picking && setGears.has(picking) && !bagIn.some((c) => generic(c) && c.gear === picking) ? picking : null);
      const groupsOf = () => { const groups = BG.flatMap(([g, f]) => { const xs = bagIn.filter((c) => !used.has(c) && f(c)); xs.forEach((c) => used.add(c)); if (!xs.length) return [];
        const ps = pickingSet(), inG = ps && xs.some((c) => c.gear === ps); return [sect(g, xs), ...(inG ? [picker(ps, g === "Wedges" ? "Wedge" : "Iron")] : []), ...xs.filter((c) => !(inG && c.est && c.gear === ps)).map((c) => slot(c))]; });
      const rest = bagIn.filter((c) => !used.has(c)); if (rest.length) groups.push(el("p", { class: "wb-sect" }, "Other"), ...rest.map((c) => slot(c)));
      if (ball) groups.push(el("p", { class: "wb-sect" }, "Ball"), slot(ball, true));
      return groups; };
      const bagBox = el("aside", { class: "panel bag-panel witb-bagside" }), drawBag = () => { used = new Set(); mount(bagBox, [el("div", { class: "wb-head" }, [el("div", {}, [el("p", { class: "pm-kick wb-kick" }, "Active \u00b7 at the last events"), el("h2", { class: "wb-title" }, `${name}\u2019s current bag`)]), el("span", { class: "wb-count" }, [el("b", {}, String(bag.length)), " clubs"])]), el("p", { class: "wb-ycap muted" }, admin ? "Stock yds: tap Add to type each one in" : "Stock yds"),
        bag.length ? el("div", { class: "wb-list" }, groupsOf()) : el("p", { class: "muted small" }, "No clubs in the stats data\u2019s last events.")]); }; drawBag();
      mount(box, [el("div", { class: "witb-two" }, [bagBox, el("div", { class: "witb-left" }, el("section", { class: "panel bag-panel witb-readonly" }, [el("div", { class: "wb-head witb-lhead" }, el("div", {}, [el("p", { class: "pm-kick wb-kick" }, "Every club played"), el("h2", { class: "wb-title" }, "Available Clubs")])), table]))])]); }
    onData?.(T);
  }).catch((e) => { console.warn(e); box.hidden = true; onData?.(null); });
  load(); box.reload = load; /* (update 1573) again once the bag's yardages are in or change */
  return box;
}
export async function render(main, { flash, previewClient, playerKey: givenKey = null, playerLabel = null, embedded = false, mine = false }) {
  const state = getState();
  // Whose bag: your own, or (the admin in someone's portal) that player's or team member's. Theirs is shown
  // as it is: only they can change it.
  let uid = state.user.uid, entryKey = myEntryKey(state), viewing = null, caddieFor = null;
  { const { myBagUid } = await import("../bag.js"); uid = (await myBagUid(state).catch(() => null)) || uid; } /* (update 1592) a fake user: the real player's bag */
  const team = effectiveTeam(state);
  // (update 183) anyone with players (a coach, a caddie, an analyst, the admin) can look at each player's bag;
  // only the player and their caddie can change it
  if (givenKey && givenKey === myEntryKey(state)) givenKey = null; // (update 829: "Me": your own bag)
  const pickedKey = mine ? null : givenKey || new URLSearchParams(location.hash.split("?")[1] || "").get("player"); // (update 829: Stats' tab hands its player over)
  const previewing = state.isAdmin && (team.preview || (previewClient && !previewClient.self && !previewClient.role));
  let players = [];
  if (!previewing) {
    if (state.isAdmin) { try { players = [...(await (await import("../store.js")).adminAllClients()).labels]; } catch { players = []; } }
    else if (team.isTeam) players = [...teamLabels(team.teamAccess)];
    players.sort((a, b) => String(a[1]).localeCompare(String(b[1])));
  }
  const viewAsKey = !state.isAdmin && previewClient?.role && team.teamAccess?.[previewClient.key] ? previewClient.key : null; // (a coach in a player's view)
  // (update 185) always opens on My bag; another player's only when picked in the search
  void viewAsKey;
  if (givenKey && playerLabel && !players.some(([k]) => k === givenKey) && state.isAdmin) players.push([givenKey, playerLabel]);
  const playerKey = pickedKey && players.some(([k]) => k === pickedKey) ? pickedKey : null;
  // (update 184) whose bag: type a player's name (or My bag for your own)
  const picker = players.length && !embedded ? (() => { // (update 829: on Stats the header's player decides)
    const go = (key) => { const h = key ? `#/witb?player=${encodeURIComponent(key)}` : "#/witb"; if (location.hash !== h) location.hash = h; };
    // (update 185) "My bag" is the first entry in the list; no separate button or label
    const ME = "__mybag";
    const pp = playerPicker(new Map([[ME, "My bag"], ...players]), (p) => go(p && p.key !== ME ? p.key : null), new Map([[ME, " "]]), ME);
    const inp = pp.node.querySelector("input");
    if (inp) inp.placeholder = "My bag \u00b7 type a player\u2019s name\u2026";
    if (playerKey) pp.preset(playerKey);
    // tapping in empties the box so the whole list shows (My bag first); tapping away puts the name back
    inp?.addEventListener("focus", () => { if (inp.value) { inp.value = ""; inp.dispatchEvent(new Event("input")); } });
    inp?.addEventListener("blur", () => setTimeout(() => { if (!inp.value && playerKey) pp.preset(playerKey); }, 300));
    return el("div", { class: "witb-who-row" }, [el("div", { class: "witb-who-pick" }, pp.node)]);
  })() : null;
  if (playerKey) {
    viewing = players.find(([k]) => k === playerKey)?.[1] || previewClient?.label || "This player";
    entryKey = playerKey;
    uid = (await bagOwnerOf(playerKey)) || (state.isAdmin ? await uidForClient(playerKey).catch(() => null) : null);
    const role = team.teamAccess?.[playerKey]?.role;
    if (role === "caddie" || role === "caddy") caddieFor = playerKey;
    if (!uid) {
      mount(main, [el("header", { class: "page-head" }, [el("h1", {}, `${viewing}\u2019s bag`), picker]), tourCard(playerKey, viewing, null, null, true),
        el("p", { class: "muted center" }, `${viewing} hasn\u2019t signed in, so there\u2019s no bag of their own yet: above is the one in the stats data.`)]);
      return () => {};
    }
  } else if (state.isAdmin && team.preview && team.uid) {
    uid = team.uid; viewing = team.name || "This person";
    entryKey = (await getUserProfile(uid).catch(() => null))?.clientKey || null;
  } else if (state.isAdmin && previewClient && !previewClient.self && !previewClient.role) {
    viewing = previewClient.label || "This player"; entryKey = previewClient.key;
    uid = await uidForClient(previewClient.key).catch(() => null);
    if (!uid) {
      mount(main, [el("header", { class: "page-head" }, [el("h1", {}, `${viewing}\u2019s bag`)]), tourCard(previewClient.key, viewing, null, null, true),
        el("p", { class: "muted center" }, `${viewing} hasn\u2019t signed up yet, so there\u2019s no bag of their own: above is the one in the stats data.`)]);
      return () => {};
    }
  }
  const adminEdit = !!viewing && !!state.isAdmin; /* (update 1433) the admin, in a player's bag: can change it too */
  const readOnly = !!viewing && !caddieFor && !adminEdit; // (their caddie can change it)
  const ownKey = !viewing && state.profile?.clientKey && !state.isTeam && !state.profile?.kind ? state.profile.clientKey : null;
  let library = [], inBag = [], rounds = [], loaded = false, tourAuto = [], tourSync = null; /* (update 1577) tourSync: the tour data round the bag was last set from */ // (update 1571) tourAuto: the active clubs already put in the bag once
  const status = el("span", { class: "save-status", role: "status" });

  /* (update 1573) saved quietly (a line only when it fails); the stats data read again when the bag's yardages change (its plain
     Iron / Wedge shots get their clubs from them) */
  let yardSig = null;
  const bagNow = () => inBag.map((id) => library.find((c) => c.id === id)).filter(Boolean);
  const reTour = () => { const sig = bagNow().map((c) => `${c.cat}|${c.type}|${c.yards || ""}|${clubMake(c)}`).sort().join(","); if (sig === yardSig) return; const first = yardSig == null; yardSig = sig; if (!first || tourT) { try { tourBox?.reload?.(); } catch { /* not built yet */ } } };
  const save = async () => {
    if (readOnly) return;
    status.textContent = "";
    try { await saveLibrary(uid, library, inBag, caddieFor || (adminEdit ? entryKey : ownKey), { tourAuto, tourSync }); status.textContent = ""; reTour(); }
    catch { status.textContent = "Not saved \u2014 check your connection"; }
  };

  // Rounds used, shots (attempts) and strokes gained per attempt, from your entered rounds. Several clubs
  // together (an iron set): rounds where any of them was used, and all their shots.
  const usage = (clubs) => {
    clubs = [].concat(clubs);
    let used = 0, sg = 0, n = 0, shots = 0; const yrs = new Set(), rds = []; /* (update 1631) rds: each round's course, date, attempts and strokes gained */
    for (const r of rounds) {
      let inRound = false; const o = { course: r.course || r.tournament || "", date: r.date || "", shots: 0, sg: 0, n: 0 };
      for (const strokes of Object.values(r.shots || {})) for (const st of strokes || []) {
        if (!clubs.some((c) => shotUsesClub(st, c))) continue;
        inRound = true; shots++; o.shots++;
        const v = strokesGained(st);
        if (v != null) { sg += v; n++; o.sg += v; o.n++; }
      }
      if (inRound) { used++; rds.push(o); const y = String(r.date || "").slice(0, 4); if (/^\d{4}$/.test(y)) yrs.add(y); }
    }
    return { used, shots, perRound: used ? shots / used : null, avg: n ? sg / n : null, sgRound: used && n ? sg / used : null, yrs, rds }; // (update 1571: sgRound, strokes gained a round; yrs, its seasons)
  };

  /* ---------- add a club (or, for irons and wedges, a whole set) ---------- */
  const cat = el("select", { "aria-label": "Club" }, [el("option", { value: "" }, "Club\u2026"), ...CLUB_CATS.filter((k) => k !== "Non-Driver").map((k) => el("option", { value: k }, k))]); // (update 1285: Non-Driver is the stats data's; a club added by hand is a fairway wood or a hybrid)
  const type = el("select", { "aria-label": "Type", disabled: true }, el("option", { value: "" }, "Type\u2026"));
  const brand = el("input", { placeholder: "Brand", maxLength: 40, autocomplete: "off", "aria-label": "Brand" });
  const model = el("input", { placeholder: "Model", maxLength: 50, autocomplete: "off", "aria-label": "Model" });
  const note = el("input", { placeholder: "Notes", maxLength: 300, autocomplete: "off", "aria-label": "Notes (optional)" });
  const shaftIn = el("input", { placeholder: "Shaft model", maxLength: 50, autocomplete: "off", "aria-label": "Shaft model" });
  const flexIn = el("select", { "aria-label": "Flex" }, [el("option", { value: "" }, "Flex"), ...FLEXES.map((f) => el("option", { value: f }, f))]);
  const weightIn = el("input", { type: "number", inputmode: "numeric", min: "20", max: "160", placeholder: "Weight (g)", "aria-label": "Shaft weight in grams" });
  const yardsIn = el("input", { type: "number", inputmode: "numeric", min: "0", max: "400", placeholder: "Stock yds", "aria-label": "Stock yardage" });
  // set mode: one dropdown where you tick the clubs you want
  let setMode = false, picked = [];
  const pickBtn = el("button", { type: "button", class: "ms-btn set-pick", "aria-expanded": "false", "aria-haspopup": "true" });
  const pickPanel = el("div", { class: "ms-panel set-panel", hidden: true, role: "group", "aria-label": "Clubs in the set" });
  const setBox = el("div", { class: "set-box", hidden: true }, [pickBtn, pickPanel]);
  const setToggle = el("button", { type: "button", class: "link set-toggle", hidden: true });
  // a stock yardage for each club in the set (update 140)
  const setYards = {};
  const yardsGrid = el("div", { class: "set-yards", hidden: true });
  const drawYards = () => mount(yardsGrid, picked.length ? [el("span", { class: "set-yards-label" }, "Stock yds"), ...picked.map((t) => {
    const i = el("input", { type: "number", inputmode: "numeric", min: "0", max: "400", value: setYards[t] ?? "", placeholder: "yds", "aria-label": `${t} stock yardage` });
    i.addEventListener("input", () => { setYards[t] = i.value; });
    return el("label", { class: "set-yard" }, [el("span", {}, t), i]);
  })] : null);
  const drawPick = () => {
    const ts = CLUB_TYPES[cat.value] || [];
    picked = ts.filter((t) => picked.includes(t)); // keep set order
    mount(pickBtn, [el("span", { class: "ms-sum" }, picked.length ? picked.join(", ") : "Pick clubs\u2026"), el("span", { class: "ms-caret", "aria-hidden": "true" }, "\u25BE")]);
    drawYards();
    mount(pickPanel, el("div", { class: "ms-options" }, ts.map((t) => {
      const box = el("input", { type: "checkbox", checked: picked.includes(t), "aria-label": t });
      box.addEventListener("change", () => { picked = box.checked ? [...picked, t] : picked.filter((x) => x !== t); drawPick(); });
      return el("label", { class: "ms-row" }, [box, el("span", {}, t)]);
    })));
  };
  // open / close the list; while open, its block sits above the blocks below (so the list isn't hidden)
  const setOpen = (open) => {
    pickPanel.hidden = !open; pickBtn.setAttribute("aria-expanded", open ? "true" : "false");
    setBox.closest(".bag-panel")?.classList.toggle("raised", open);
  };
  pickBtn.addEventListener("click", () => setOpen(pickPanel.hidden));
  document.addEventListener("pointerdown", (e) => { if (!setBox.contains(e.target)) setOpen(false); });
  const addBtn = el("button", { class: "btn", type: "submit" }, "Add club");
  const drawAddMode = () => {
    const canSet = cat.value === "Iron" || cat.value === "Wedge";
    if (!canSet) setMode = false;
    setToggle.hidden = !canSet;
    setToggle.textContent = setMode ? "Add just one club" : `Add a set of ${cat.value === "Wedge" ? "wedges" : "irons"}`;
    setBox.hidden = !setMode; type.hidden = setMode; yardsIn.hidden = setMode; yardsGrid.hidden = !setMode;
    addBtn.textContent = setMode ? "Add set" : "Add club";
    if (setMode) {
      // start with the usual set ticked; change it freely
      if (!picked.length || !picked.every((t) => (CLUB_TYPES[cat.value] || []).includes(t)))
        picked = cat.value === "Wedge" ? ["50\u00b0", "54\u00b0", "58\u00b0"] : ["4i", "5i", "6i", "7i", "8i", "9i", "PW"];
      drawPick();
    }
  };
  cat.addEventListener("change", () => {
    mount(type, [el("option", { value: "" }, "Type\u2026"), ...(CLUB_TYPES[cat.value] || []).map((t) => el("option", { value: t }, t))]);
    type.disabled = !cat.value;
    if (cat.value === "Putter") type.value = "Putter";
    drawAddMode();
  });
  setToggle.addEventListener("click", () => { setMode = !setMode; drawAddMode(); });
  // (update 167) a club can be added again when anything about it differs, even just the note
  const same = (x, c) => sameClub(x, c);
  const addForm = el("form", {
    class: "club-add",
    onSubmit: async (e) => {
      e.preventDefault();
      const b = brand.value.trim(), m = model.value.trim(), n = note.value.trim();
      const shaftBits = { shaft: shaftIn.value.trim(), flex: flexIn.value, weight: weightIn.value ? String(Math.round(Number(weightIn.value))) : "", yards: yardsIn.value ? String(Math.round(Number(yardsIn.value))) : "" };
      if (setMode) {
        const pick = [...picked];
        if (!pick.length) { flash("Tick the clubs in the set.", "error"); return; }
        if (pick.some((t) => !(Number(setYards[t]) > 0))) { flash("Every club needs its stock yardage: fill in each one\u2019s.", "error"); return; } /* (update 1573) */
        /* (update 1578) one set (a different pick of the same make is another set); the same clubs exactly: that set */
        const n0 = library.length, set = ensureSet(cat.value, b, m, pick, { note: n, shaft: shaftBits.shaft, flex: shaftBits.flex, weight: shaftBits.weight, yardsOf: (t) => (setYards[t] ? String(Math.round(Number(setYards[t]))) : "") });
        const left = addToBag(set), name = [b, m].filter(Boolean).join(" ");
        if (set.length > 1) openSets.add(setKey(set[0])); keepOpenSets();
        flash(`${library.length > n0 ? "Added" : "Already in the list:"} ${pick.join(", ")}${name ? ` \u00b7 ${name}` : ""}${left ? `; ${left} didn\u2019t fit in your bag` : ", in your bag"}.`, "ok");
      } else {
        if (!cat.value || !type.value) { flash("Pick the club and its type.", "error"); return; }
        if (cat.value !== "Putter" && !(Number(yardsIn.value) > 0)) { flash("Every club needs its stock yardage (how far you carry it on a stock shot).", "error"); yardsIn.focus(); return; } /* (update 1573) */
        const c = { id: newClubId(), cat: cat.value, type: type.value, brand: b, model: m, note: n, ...shaftBits };
        if (library.some((x) => same(x, c))) { flash(`${clubLabel(c)}${clubMake(c) ? ` \u00b7 ${clubMake(c)}` : ""} is already here with exactly the same details. Change something (even the note) to add another.`, "error"); return; }
        library = [c, ...library];
        if (inBag.length < MAX_CLUBS) inBag = [...inBag, c.id]; // new clubs go straight in the bag (if there's room)
      }
      [brand, model, note, shaftIn, weightIn, yardsIn].forEach((x) => { x.value = ""; }); flexIn.value = "";
      for (const k of Object.keys(setYards)) delete setYards[k];
      openGroups.add(cat.value); /* (update 1574) its section, open */
      draw(); await save();
    },
  }, [cat, type, setBox, brand, model, yardsIn, shaftIn, flexIn, weightIn, note, yardsGrid, addBtn]);

  /* ---------- editing a club ---------- */
  let editing = null; // id of the club being edited
  const STATS_NOTE = "From the stats data", noteOf = (c) => (c?.note && c.note !== STATS_NOTE ? c.note : ""); /* (update 1431) where a club came from isn't a note */
  const bagAfterEdit = new Set(); /* (update 1579) a club the data couldn't name, its + tapped: into the bag once it's saved */
  const fresh = new Set(); /* (update 1431) clubs from the stats data opened for editing (taken back out on Cancel) */
  function editRow(c) {
    const ecat = el("select", { "aria-label": "Club" }, CLUB_CATS.filter((k) => k !== "Non-Driver" || c.cat === k).map((k) => el("option", { value: k, selected: c.cat === k }, k)));
    const etype = el("select", { "aria-label": "Type" });
    const fill = () => mount(etype, (CLUB_TYPES[ecat.value] || []).map((t) => el("option", { value: t, selected: c.type === t }, t)));
    fill(); ecat.addEventListener("change", fill);
    const eb = el("input", { value: c.brand, placeholder: "Brand", maxLength: 40, "aria-label": "Brand" });
    const em = el("input", { value: c.model, placeholder: "Model", maxLength: 50, "aria-label": "Model" });
    const en = el("input", { value: noteOf(c), placeholder: "Notes", maxLength: 300, "aria-label": "Notes" }); /* (update 1431) */
    const es = el("input", { value: c.shaft || "", placeholder: "Shaft model", maxLength: 50, "aria-label": "Shaft model" });
    const ef = el("select", { "aria-label": "Flex" }, [el("option", { value: "" }, "Flex"), ...FLEXES.map((f) => el("option", { value: f, selected: c.flex === f }, f))]);
    const ew = el("input", { type: "number", inputmode: "numeric", min: "20", max: "160", value: c.weight || "", placeholder: "Weight (g)", "aria-label": "Shaft weight in grams" });
    const ey = el("input", { type: "number", inputmode: "numeric", min: "0", max: "400", value: c.yards || "", placeholder: "Stock yds", "aria-label": "Stock yardage" });
    const saveB = el("button", { type: "button", class: "btn" }, "Save");
    const cancelB = el("button", { type: "button", class: "link" }, "Cancel");
    saveB.addEventListener("click", async () => {
      const next = { ...c, mine: true, cat: ecat.value, type: etype.value, brand: eb.value.trim(), model: em.value.trim(), note: en.value.trim(),
        shaft: es.value.trim(), flex: ef.value, weight: ew.value ? String(Math.round(Number(ew.value))) : "", yards: ey.value ? String(Math.round(Number(ey.value))) : "" };
      /* (update 1573) a club in My Current Bag needs its stock yardage (all but the putter) */
      if (inBag.includes(c.id) && next.cat !== "Putter" && !isGeneric(next) && !(Number(next.yards) > 0)) { flash("A club in My Current Bag needs its stock yardage (how far you carry it on a stock shot).", "error"); ey.focus(); return; }
      /* (update 1430) a new name: the stats data's club of that name follows (every event); the same club and name as another in the list: the two merge */
      const tm = tourMatch(c), renamed = nrm(clubMake(next)) !== nrm(clubMake(c)), twin = library.find((x) => x.id !== c.id && x.cat === next.cat && x.type === next.type && nrm(clubMake(x)) === nrm(clubMake(next)));
      /* (update 1433) a merge is asked about first */
      const tTwin = renamed && tm.length ? (tourT?.career || []).find((t) => !tm.includes(t) && ndSame(next, t) && nrm(`${t.brand} ${t.model}`) === nrm(clubMake(next))) : null;
      if ((twin || tTwin) && !confirmAction(`${clubLabel(next)} \u00b7 ${clubMake(next)} is already ${twin ? "one of the clubs here" : "a club in the stats data"}. Saving merges the two into one${tm.length ? ", tournaments and strokes gained included" : ""}. Merge them?`)) return;
      if (twin) { const keep = { ...twin }; for (const k of ["note", "shaft", "flex", "weight", "yards"]) if (!keep[k] && next[k]) keep[k] = next[k];
        library = library.filter((x) => x.id !== c.id).map((x) => (x.id === twin.id ? keep : x)); if (inBag.includes(c.id)) inBag = [...new Set(inBag.map((id) => (id === c.id ? twin.id : id)))]; }
      else library = library.map((x) => (x.id === c.id ? next : x));
      /* (update 1579) the data's club it was made from, under its new name too (the stats data is renamed below) */
      if (next.gears?.length && renamed) { const ng = [...new Set([...next.gears, ...next.gears.map((g) => `${String(g).split("|")[0]}|${clubMake(next)}`)])]; library = library.map((x) => (x.id === next.id ? { ...x, gears: ng } : x)); }
      if (bagAfterEdit.delete(c.id) && !inBag.includes(c.id)) { const it = library.find((x) => x.id === c.id) || next; if (!isGeneric(it) && inBag.length < MAX_CLUBS) inBag = [...inBag, it.id]; }
      fresh.clear(); editing = null; draw(); await save();
      if (renamed && tm.length && dataKey) { try { await renameGear(tm.map((t) => t.gear), clubMake(next)); flash("Saved. Reloading so every page uses the new name\u2026", "info"); location.reload(); return; } catch (err) { console.error(err); flash("Saved, but the stats data's name couldn't be changed just now.", "error"); } }
      if (twin) flash(`Merged with your other ${clubLabel(twin)} (${clubMake(twin)}).`, "info");
    });
    cancelB.addEventListener("click", () => { if (fresh.size) { library = library.filter((x) => !fresh.has(x.id)); fresh.clear(); } editing = null; draw(); }); /* (update 1431) */
    return el("tr", { class: "club-edit" }, el("td", { colspan: "9" }, el("div", { class: "club-add club-edit-form" }, [ecat, etype, eb, em, ey, es, ef, ew, en, origEl(tourMatch(c).map((t) => t.gear), "p") /* (update 1432) */, el("div", { class: "edit-actions" }, [saveB, cancelB])])));
  }

  /* ---------- (update 842) Edit: fix a product's spelling (the stats data's: every event; the list's: that club) and add notes ---------- */
  const editBtn = el("button", { type: "button", class: "btn ghost small witb-edit", hidden: readOnly && !state.isAdmin && !state.isTeam }, "Edit");
  editBtn.addEventListener("click", async () => {
    const { popup } = await import("./insightPages.js"), pe = peMod || await import("../productEdits.js"), notesNow = dataKey ? pe.notesOf(dataKey) : {};
    const nm0 = (g) => String(g || "").split("|").slice(1).join("|"), kindOf = (g) => String(g || "").split("|")[0];
    const items = []; const seen = new Set();
    for (const t of tourT?.career || []) { if (!t.gear || seen.has(t.gear)) continue; seen.add(t.gear); items.push({ gear: t.gear, label: t.kind || t.label, name: nm0(t.gear), note: notesNow[t.gear] || "" }); }
    for (const b of tourT?.balls || []) if (b.gear && !seen.has(b.gear)) { seen.add(b.gear); items.push({ gear: b.gear, label: "Ball", name: b.model, note: notesNow[b.gear] || "" }); }
    if (!readOnly) for (const c of library) { if (tourMatch(c).length) continue; items.push({ club: c, label: clubLabel(c), name: clubMake(c), note: c.note && c.note !== "From the stats data" ? c.note : "" }); }
    if (!items.length) { flash("Nothing to edit yet.", "info"); return; }
    const rowsE = items.map((it) => { const nIn = el("input", { type: "text", class: "witb-e-name", value: it.name, "aria-label": `${it.label}: brand and model` }), tIn = el("input", { type: "text", class: "witb-e-note", value: it.note, placeholder: "Note (optional)", "aria-label": `${it.label}: note` });
      it.nIn = nIn; it.tIn = tIn; return el("tr", {}, [el("td", {}, el("strong", {}, it.label)), el("td", {}, nIn), el("td", {}, tIn)]); });
    const msg = el("p", { class: "muted small", role: "status" }), saveB = el("button", { type: "button", class: "btn" }, "Save");
    const close = popup(`Edit ${dataName === "You" ? "your" : `${dataName}\u2019s`} equipment`, [el("p", { class: "muted small" }, "Fix a name's spelling (the stats data's names change at every event, and Callaway is told so it can be fixed in the data) or add a note to any club or ball."),
      el("div", { class: "ip-tw" }, el("table", { class: "ip-t witb-e-t" }, [el("thead", {}, el("tr", {}, ["Club", "Brand and model", "Note"].map((h) => el("th", {}, h)))), el("tbody", {}, rowsE)])), el("div", { class: "pe-btns" }, [saveB]), msg], "What's in the Bag");
    saveB.addEventListener("click", async () => {
      const renames = [], noteChanges = {}; let libCh = false;
      for (const it of items) { const nn = it.nIn.value.trim().replace(/\s+/g, " "), nt = it.tIn.value.trim();
        if (it.gear) { if (nn && nn !== it.name) { renames.push({ from: it.gear, to: `${kindOf(it.gear)}|${nn}`, kind: kindOf(it.gear) });
            for (const c of library) if (nrm(clubMake(c)) === nrm(it.name)) { const sp = nn.indexOf(" "); c.brand = sp > 0 ? nn.slice(0, sp) : nn; c.model = sp > 0 ? nn.slice(sp + 1) : ""; libCh = true; } } // (the list's clubs of that model follow)
          if (nt !== it.note) noteChanges[it.gear] = nt; }
        else if (it.club) { if (nn && nn !== it.name) { const sp = nn.indexOf(" "); it.club.brand = sp > 0 ? nn.slice(0, sp) : nn; it.club.model = sp > 0 ? nn.slice(sp + 1) : ""; libCh = true; } if (nt !== it.note) { it.club.note = nt; libCh = true; } } }
      if (!renames.length && !Object.keys(noteChanges).length && !libCh) { close(); return; }
      saveB.disabled = true; msg.textContent = "Saving\u2026";
      try { if (libCh && !readOnly) { library = [...library]; await save(); }
        if (renames.length || Object.keys(noteChanges).length) await pe.saveWitbEdits(dataKey, { renames, noteChanges }, dataName === "You" ? state.profile?.name || "" : dataName);
        if (renames.length) { msg.textContent = "Saved. Reloading so every page uses the new names\u2026"; location.reload(); return; }
        close(); draw(); flash("Saved.", "info"); }
      catch (err) { console.error(err); saveB.disabled = false; msg.textContent = "Couldn't save the stats data's names or notes: only the admin and the player's team can change them."; }
    });
  });

  /* ---------- the list and the bag ---------- */
  const listBox = el("div");
  const bagBox = el("div");
  /* (update 1573) My Current Bag: an iron needs its number and a wedge its loft (the stats data's plain "Iron" / "Wedge" can't go in until
     they're picked: resolving), and every club but the putter its stock yardage (bagEdit: the one open to fill it in) */
  const isGeneric = (c) => !!c && ((c.cat === "Iron" && c.type === "Iron") || (c.cat === "Wedge" && c.type === "Wedge"));
  const needsYards = (c) => !!c && c.cat !== "Putter" && !(Number(c.yards) > 0);
  let resolving = null, bagEdit = null, virtList = [], splitWait = new Set(), dedupSave = false;
  /* (update 1574) My Clubs: the sections start closed (open ones stay open while on the page); the numbers from the tour or
     from the entered rounds (a toggle, when there are both); a tap on a column's heading sorts each section by it */
  const openGroups = new Set();
  let statMode = "tour", sortBy = null, sortDir = -1;
  try { statMode = localStorage.getItem("ta:witbMode") === "own" ? "own" : "tour"; } catch { /* fine */ }
  const HIDE_LBL = new Set(["driver", "putter", "non-driver", "non driver", "iron", "wedge", "ball"]);
  /* the club's cell: its type when it says more than the section (7i, 52°, 3w), the brand and model, its tags and notes */
  const clubCell = ({ lbl = null, make = "", star = null, pre = null, tags = [], extra = [] }) => [
    el("div", { class: "witb-nm" }, [pre, lbl && !HIDE_LBL.has(nrm(lbl)) ? el("span", { class: "witb-tl" }, lbl) : null, el("strong", { class: "c-lab" }, make || "\u2014"), star ? " " : null, star]),
    tags.some(Boolean) ? el("div", { class: "witb-tags" }, tags) : null, ...extra];
  /* (update 1576) clubs the player (or their caddie, or the admin) has handled: always in Available Clubs */
  /* (update 1578) a set: the irons or wedges picked together (one setId), added to the bag and taken out as one; a different
     pick (no 4i, no 60°) is another set. Irons from before sets (no setId): the irons of one make */
  /* (update 1579) one set a make: the irons (or wedges) of one brand and model; each club still goes in and out on its own */
  const setKey = (c) => ((c.cat === "Iron" || c.cat === "Wedge") && clubMake(c) ? `${c.cat}|${nrm(clubMake(c))}` : null);
  const setOf = (c) => { const k = setKey(c); if (!k) return [c]; const xs = library.filter((x) => x.cat === c.cat && setKey(x) === k); return xs.length > 1 ? sorted(xs) : [c]; };
  /* in the bag, out with whatever it overlaps (a club of the same number or loft, and the rest of that club's set) */
  const addToBag = (set) => { const cat = set[0].cat, types = new Set(set.map((x) => x.type)), ids = new Set(set.map((x) => x.id)), out = new Set();
    for (const id of inBag) { const o = library.find((y) => y.id === id); if (o && !ids.has(o.id) && o.cat === cat && types.has(o.type)) for (const x of setOf(o)) out.add(x.id); }
    inBag = inBag.filter((id) => !out.has(id));
    let room = MAX_CLUBS - inBag.length, left = 0; for (const x of set) { if (inBag.includes(x.id)) continue; if (room > 0) { inBag = [...inBag, x.id]; room--; } else left++; } return left; };
  /* a set of these numbers or lofts of a make: the one already in the list (the same clubs exactly), or a new one */
  /* these numbers or lofts of a make: the list's own (one set a make), the missing ones added */
  const ensureSet = (cat, brand, model, types, extra = {}) => { const mk = nrm(`${brand} ${model}`);
    const yOf = (type) => extra.yardsOf?.(type) || library.find((x) => x.cat === cat && x.type === type && nrm(clubMake(x)) === mk && Number(x.yards) > 0)?.yards || "";
    const out = types.map((type) => { const have = library.find((x) => x.cat === cat && x.type === type && nrm(clubMake(x)) === mk); if (have) { const y = extra.yardsOf?.(type); if (y && y !== have.yards) { const nx = { ...have, yards: y }; library = library.map((x) => (x.id === have.id ? nx : x)); return nx; } return have; }
      const c = { id: newClubId(), cat, type, brand, model, note: extra.note ?? STATS_NOTE, shaft: extra.shaft || "", flex: extra.flex || "", weight: extra.weight || "", yards: yOf(type), mine: true }; library = [...library, c]; return c; });
    return sorted(out); };
  const markMine = (ids) => { const k = new Set(ids); library = library.map((x) => (k.has(x.id) && !x.mine ? { ...x, mine: true } : x)); };
  const toggle = (c) => {
    if (readOnly) return; // (someone else's bag: look, don't change)
    if (inBag.includes(c.id)) { inBag = inBag.filter((id) => id !== c.id); if (bagEdit === c.id) bagEdit = null; markMine([c.id]); }
    else if (isGeneric(c)) { resolving = { id: c.id }; draw(); return; }
    else if (inBag.length >= MAX_CLUBS) { flash(`Your bag already has ${MAX_CLUBS} clubs. Take one out first.`, "error"); return; }
    else { inBag = [...inBag, c.id]; if (needsYards(c)) bagEdit = c.id; }
    draw(); save();
  };
  const sorted = (list) => [...list].sort((a, b) => clubRank(clubLabel(a)) - clubRank(clubLabel(b)) || clubMake(a).localeCompare(clubMake(b)));
  // "All your clubs", grouped by club type (Driver, Fairway Wood, Hybrid, Iron, Wedge, Putter). Irons of the same
  // brand and model are a set, shown as one row that opens to its clubs. Where you have more than one of the same
  // club (two drivers, two 7-irons), a champagne star marks the one with the best SG / Attempt.
  const GROUP_NAMES = { Driver: "Drivers", "Non-Driver": "Non-Driver", "Fairway Wood": "Fairway woods", Hybrid: "Hybrids", Iron: "Irons", Wedge: "Wedges", Putter: "Putters" };
  let openSets = new Set();
  try { openSets = new Set(JSON.parse(localStorage.getItem("ta:witbOpenSets") || "[]")); } catch { /* fine */ }
  const keepOpenSets = () => { try { localStorage.setItem("ta:witbOpenSets", JSON.stringify([...openSets])); } catch { /* fine */ } };
  const sameKind = (c) => (c.cat === "Driver" || c.cat === "Putter" ? c.cat : clubLabel(c)); // "the same club": any driver; otherwise the same club (7i, 56° wedge)
  const fmtAtt = (v) => (v == null ? "\u2014" : (Math.round(v * 10) / 10).toFixed(1));
  const sgRCell = (v) => el("td", { class: "num c-esr", style: v == null ? "" : `color:${sgColor(v)}` }, v == null ? "\u2014" : `${v >= 0 ? "+" : ""}${v.toFixed(2)}`); // (update 1571) entered rounds' SG a round
  /* (update 1573) My Clubs' first column: in My Current Bag (✓) or not (+); "?" a club that needs its number or loft first */
  const bagCell = (on, fn, { fix = false, part = false, label = "" } = {}) => {
    if (readOnly) return el("td", { class: "c-bag" }, on ? el("span", { class: "witb-bagbtn on ro", title: "In the bag" }, "\u2713") : null);
    const b = el("button", { type: "button", class: `witb-bagbtn${on ? " on" : ""}${part ? " part" : ""}${fix ? " fix" : ""}`, "aria-pressed": String(on),
      title: on ? "In My Current Bag: tap to take it out" : fix ? "Pick its number or loft first" : "Put it in My Current Bag", "aria-label": on ? `Take ${label} out of My Current Bag` : `Put ${label} in My Current Bag` }, on ? "\u2713" : fix ? "?" : "+");
    b.addEventListener("click", (e) => { e.stopPropagation(); fn(); });
    return el("td", { class: "c-bag" }, b); };
  /* (update 1576) "Which irons?" / "Which lofts?": a button, as the "?" (opens the number / loft picker) */
  const fixTag = (c, open = null) => { if (!isGeneric(c)) return null; const txt = c.cat === "Iron" ? "Which irons?" : "Which lofts?";
    if (readOnly || !open) return el("span", { class: "tag witb-fix" }, txt);
    const b = el("button", { type: "button", class: "tag witb-fix witb-fixbtn", title: c.cat === "Iron" ? "Pick the irons in this set" : "Pick the lofts of these wedges" }, txt);
    b.addEventListener("click", (e) => { e.stopPropagation(); open(); }); return b; };
  const vKey = (t) => `${t.cat}|${nrm(`${t.brand} ${t.model}`)}|${t.label}`;
  const sgCell = (v) => el("td", { class: "num c-sg", style: v == null ? "" : `color:${sgColor(v)}` }, v == null ? "\u2014" : `${v >= 0 ? "+" : ""}${v.toFixed(3)}`);
  // (update 842) one table: every club in the list and every club in the stats data, each with its tour numbers (seasons,
  // rounds and strokes gained per round, from the shot data) and its own (rounds entered and strokes gained per attempt).
  // A club from the stats data that isn't in the list shows too (tap it to put it in the bag, or + to add it to the list).
  const nrm = (x) => String(x || "").toLowerCase().replace(/\s+/g, " ").trim();
  /* (update 1432) the names the stats file had for a club that's been renamed (by the player, their team or the admin) */
  const origNames = (gears) => { if (!peMod || !dataKey) return []; const eds = (peMod.productEditsOf(dataKey) || []).filter((e) => e.type === "rename" && e.from && e.to && e.from !== e.to), out = new Set();
    const walk = (g, d) => { if (d > 12) return; for (const e of eds) if (e.to === g) { if (eds.some((x) => x.to === e.from)) walk(e.from, d + 1); else out.add(String(e.from).split("|").slice(1).join("|")); } };
    for (const g of new Set(gears.filter(Boolean))) walk(g, 0); return [...out].filter(Boolean); };
  const origEl = (gears, tag = "span") => { const xs = origNames(gears); return xs.length ? el(tag, { class: `club-note witb-orig${tag === "p" ? " muted small" : ""}` }, `Stats file: ${xs.join(", ")}`) : null; };
  /* (update 1430) the stats data's club renamed at every event; the same name as another of its clubs: the two become one */
  const renameGear = async (gears, name) => { const pe = peMod || await import("../productEdits.js"), kd = (g) => String(g || "").split("|")[0];
    const renames = [...new Set(gears.filter(Boolean))].map((g) => ({ from: g, to: `${kd(g)}|${name}`, kind: kd(g) })).filter((r) => r.from !== r.to); if (!renames.length) return;
    await pe.saveWitbEdits(dataKey, { renames }, dataName === "You" ? state.profile?.name || "" : dataName); };
  // (update 1285) a club and the stats data's: the same club, or the data's Non-Driver and a fairway wood / hybrid (edited from it)
  const ndSame = (c, t) => (c.cat === t.cat && c.type === t.type) || (t.cat === "Non-Driver" && ["Fairway Wood", "Hybrid"].includes(c.cat));
  const tourMatch = (c) => (tourT?.career || []).filter((t) => (ndSame(c, t) && nrm(`${t.brand} ${t.model}`) === nrm(clubMake(c))) || (t.gear && (c.gears || []).includes(t.gear))); /* (update 1579: or the data's club it was made from) */
  const tAgg = (list) => { if (!list.length) return null; const n = list.reduce((a, t) => a + (t.rounds || 0), 0), yrs = [...new Set(list.flatMap((t) => [...(t.yrs || [])]))].sort();
    return { rounds: Math.max(...list.map((t) => t.rounds || 0)), sg: (() => { const L = list.filter((t) => t.sg != null), m = L.reduce((a, t) => a + (t.rounds || 0), 0); return m ? L.reduce((a, t) => a + t.sg * (t.rounds || 0), 0) / m : null; })(), /* (update 1285: a Non-Driver has none) */ seasons: yrs.length > 1 ? `${yrs[0]}-${String(yrs.at(-1)).slice(2)}` : yrs[0] || list[0].seasons || "", shot: perShot(list), gear: list[0].gear || null, inBag: list.some((t) => t.inBag) }; };
  const tourCells = (a, zero = false) => [el("td", { class: "num c-trd" }, a ? String(a.rounds) : zero ? "0" : "\u2014"), /* (update 1575) zero: one of their clubs the stats data has no shots with (0 rounds, not blank) */
    el("td", { class: "num c-tsg strong", style: a?.sg == null ? "" : `color:${sgColor(a.sg)}` }, a?.sg == null ? "\u2014" : `${a.sg >= 0 ? "+" : ""}${a.sg.toFixed(2)}`),
    el("td", { class: "num c-tsh strong", style: a?.shot == null ? "" : `color:${sgColor(a.shot * 20)}` }, a?.shot == null ? "\u2014" : `${a.shot >= 0 ? "+" : ""}${a.shot.toFixed(3)}`)];
  const dataNote = (gear) => { const t = gear ? notesOfData()[gear] : null; return t ? el("span", { class: "club-note witb-dnote" }, t) : null; };
  const notesOfData = () => (peMod && dataKey ? peMod.notesOf(dataKey) : {});
  let peMod = null; import("../productEdits.js").then((m) => { peMod = m; if (loaded) draw(); }).catch(() => {});
  /* (update 1579) a club the data can't place (its kind only, "Non-Driver Iron"): added with a guess at its kind, linked to the
     data's club (gears), and opened to edit */
  const guessKind = (t) => { const x = `${t.label || ""} ${t.kind || ""} ${t.gear || ""}`.toLowerCase(); return /iron/.test(x) ? ["Iron", "Iron"] : /hybrid|rescue/.test(x) ? ["Hybrid", "3H"] : /wood/.test(x) ? ["Fairway Wood", "3w"] : /wedge/.test(x) ? ["Wedge", "Wedge"] : /putt/.test(x) ? ["Putter", "Putter"] : ["Non-Driver", "Non-Driver"]; };
  const materialize = (t) => { if (readOnly) return null;
    if (!t.cat || !t.type) { const have = library.find((y) => (y.gears || []).includes(t.gear)); if (have) return have; const [cat, type] = guessKind(t);
      const x = { id: newClubId(), cat, type, brand: t.brand || "", model: t.model || "", note: STATS_NOTE, gears: t.gear ? [t.gear] : [], mine: true }; library = [...library, x]; return x; } const have = library.find((y) => y.cat === t.cat && y.type === t.type && nrm(clubMake(y)) === nrm(`${t.brand} ${t.model}`)); if (have) return have;
    const x = { id: newClubId(), cat: t.cat, type: t.type, brand: t.brand, model: t.model, note: "From the stats data" }; library = [...library, x]; return x; };
  const virtRow = (t, inSet = false) => {
    const parts = t.members || [t], known = parts.every((m) => m.cat && m.type), canAdd = !readOnly, addAll = () => parts.map(materialize).filter(Boolean); // (a set: each of its clubs)
    const add = canAdd ? el("button", { type: "button", class: "link club-edit-btn", "aria-label": `Edit ${t.label}` }, "Edit") : null; /* (update 1431) every detail, as any club */
    const editV = () => { const before = new Set(library.map((x) => x.id)), xs = addAll(); if (!xs.length) return; for (const x of xs) if (!before.has(x.id)) { fresh.add(x.id); x.note = ""; }
      if (xs.length > 1) openSets.add(clubMake(xs[0]).toLowerCase()); editing = xs[0].id; draw(); setTimeout(() => listBox.querySelector(".club-edit")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50); };
    add?.addEventListener("click", (e) => { e.stopPropagation(); editV(); });
    const wait = parts.some((x) => splitWait.has(x)), gen = !wait && parts.some(isGeneric), toBag = () => { if (!canAdd) return; if (!known) { editV(); if (editing) bagAfterEdit.add(editing); flash("The stats data doesn\u2019t say what club this is: pick it here, then Save.", "info"); return; } if (gen) { resolving = { v: vKey(parts.find(isGeneric)) }; draw(); return; } go(); };
    const tr = el("tr", { class: `club-row witb-virt${inSet ? " in-set" : ""}`, "data-rk": `v:${vKey(gen ? parts.find(isGeneric) : t)}`, ...(!canAdd ? {} : { tabindex: "0", role: "button", title: "From the stats data. Tap for its numbers." }) }, [
      wait ? el("td", { class: "c-bag" }) : bagCell(false, toBag, { fix: gen, label: t.label }),
      el("td", { class: "c-club" }, clubCell({ lbl: t.label, make: `${t.brand} ${t.model}`.trim(), tags: [gen ? fixTag(parts.find(isGeneric), toBag) : null, wait ? el("span", { class: "tag witb-est", title: "The stats data only says Wedge. With each wedge's stock yardage in My Current Bag, these shots go to the wedge nearest their distance." }, "Split once stock yardages are in") : null, t.est ? el("span", { class: "tag witb-est", title: "Its club worked out from the distance and your stock yardages" }, "est.") : null],
        extra: [origEl(parts.map((x) => x.gear)) /* (update 1432) */, dataNote(t.gear)] })), ...tourCells(tAgg(t.members || [t])), el("td", { class: "num c-rounds" }, "\u2014"), el("td", { class: "num c-esr" }, "\u2014"), el("td", { class: "num c-sg" }, "\u2014"), el("td", { class: "actions" }, null)]); /* (update 1579: the ✕ is for the player's own clubs; a stats-data club's Edit is in its pop-up) */
    const go = () => { const xs = addAll(); if (xs.length === 1) toggle(xs[0]); else if (xs.length) { inBag = [...new Set([...inBag, ...xs.map((x) => x.id)])].slice(0, MAX_CLUBS); draw(); save(); } };
    /* (update 1100) a tap opens the club's pop-up; Put in Bag there adds it to the list and the bag */
    const pop = () => clubPop({ kicker: viewing ? `${viewing}\u2019s bag` : "My bag", title: t.label, make: `${t.brand} ${t.model}`.trim(), inBag: false,
      tiles: [["Tour seasons", t.seasons || "\u2014"], ["Tour rounds", String(t.rounds)], ["Tour SG / round", sgF(t.sg), t.sg == null ? "" : t.sg >= 0 ? "pos" : "neg"]], evs: mergeEvs(parts), evNote: "No tournaments on record.",
      extra: [origEl(parts.map((x) => x.gear), "p"), canAdd ? (() => { const ed = el("button", { type: "button", class: "btn ghost small" }, "Edit"); ed.addEventListener("click", (e) => { e.target.closest(".ip-popwrap")?.querySelector(".ip-pop-x")?.click(); editV(); }); return el("div", { class: "cp-btns witb-pop-btns" }, [ed]); })() : null].filter(Boolean), /* (update 1431) (update 1432: and the stats file's name) */
      action: canAdd ? async (put) => { if (put) go(); } : null });
    tr.setAttribute("tabindex", "0"); tr.setAttribute("role", "button");
    tr.addEventListener("click", pop); tr.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pop(); } });
    return tr; };
  const virtSets = (list) => { const by = new Map(); for (const t of list) { const k = nrm(`${t.brand} ${t.model}`); (by.get(k) || by.set(k, []).get(k)).push(t); }
    const out = []; for (const xs of by.values()) { if (xs.length < 2) { out.push(...xs); continue; } const a = tAgg(xs); out.push({ ...xs[0], label: `${xs[0].label}\u2013${xs.at(-1).label} set`, rounds: a.rounds, sg: a.sg, yrs: new Set(xs.flatMap((x) => [...(x.yrs || [])])), inBag: a.inBag, cat: null, members: xs }); }
    return out; };
  function clubRow(c, use, star, inSet = false) {
    const on = inBag.includes(c.id);
    if (editing === c.id) return editRow(c);
    const edit = el("button", { type: "button", class: "link club-edit-btn", "aria-label": `Edit ${clubLabel(c)}` }, "Edit");
    edit.addEventListener("click", (e) => { e.stopPropagation(); if (!readOnly) { editing = c.id; draw(); } });
    const del = el("button", { type: "button", class: "entry-del", "aria-label": `Remove ${clubLabel(c)}`, title: "Remove" }, "\u2715");
    del.addEventListener("click", (e) => {
      e.stopPropagation();
      if (readOnly) return;
      if (!confirmAction(`Remove ${clubLabel(c)}${clubMake(c) ? ` \u00b7 ${clubMake(c)}` : ""} from the clubs? Shots already entered with it keep it.`)) return;
      library = library.filter((x) => x.id !== c.id); inBag = inBag.filter((id) => id !== c.id); draw(); save();
    });
    const starEl = star ? el("span", { class: "club-star", title: `Best SG / Attempt of your ${c.cat === "Driver" || c.cat === "Putter" ? GROUP_NAMES[c.cat].toLowerCase() : clubLabel(c)}s`, "aria-label": "Best SG per attempt" }, "\u2605") : null;
    const make = clubMake(c);
    const tr = el("tr", { class: "club-row" + (on ? " in-bag" : "") + (inSet ? " in-set" : ""), "data-rk": `c:${c.id}`, tabindex: "0", role: "button", "aria-pressed": on ? "true" : "false",
      title: "Tap for this club\u2019s numbers" }, [
      bagCell(on && !isGeneric(c), () => (isGeneric(c) ? (resolving = { id: c.id }, bagEdit = null, draw()) : toggle(c)), { fix: isGeneric(c), label: clubLabel(c) }), /* "?" opens the number / loft picker, in the bag or not */
      el("td", { class: "c-club" }, clubCell({ lbl: clubLabel(c), make, star: starEl, tags: [fixTag(c, () => { resolving = { id: c.id }; bagEdit = null; draw(); })],
        extra: [origEl(tourMatch(c).map((t) => t.gear)) /* (update 1432) */, noteOf(c) ? el("span", { class: "club-note witb-unote" }, noteOf(c)) : null /* (update 1431) */, dataNote(tAgg(tourMatch(c))?.gear)] })),
      ...tourCells(tAgg(tourMatch(c)), true), /* (update 842) */
      el("td", { class: "num c-rounds" }, String(use.used)),
      sgRCell(use.sgRound),
      sgCell(use.avg),
      el("td", { class: "actions" }, readOnly ? null : del), /* (update 1579) ✕ (Edit: in its pop-up) */
    ]);
    tr.addEventListener("click", () => ownPop(c, use));
    tr.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ownPop(c, use); } });
    return tr;
  }
  /* (update 1100) a club of the list: its pop-up (your numbers, its tour numbers and tournaments), Put in Bag / Remove from Bag */
  function ownPop(c, use) { const tm = tourMatch(c), a = tAgg(tm), on = inBag.includes(c.id); let popEd = null, popRm = null;
    clubPop({ kicker: viewing ? `${viewing}\u2019s bag` : "My bag", title: clubLabel(c), make: clubMake(c), inBag: on,
      tiles: [["Own rounds", String(use?.used ?? 0)], ["Own SG / attempt", use?.avg == null ? "\u2014" : sgF(use.avg, 3), use?.avg == null ? "" : use.avg >= 0 ? "pos" : "neg"]],
      /* (update 1571) with tour numbers: Entered above Tour, the same four numbers in the same columns */
      rows: a ? (() => { const pn = (v, dp = 2) => [v == null ? "\u2014" : sgF(v, dp), v == null ? "" : v >= 0 ? "pos" : "neg"], ys = [...(use?.yrs || [])].sort(), seas = ys.length > 1 ? `${ys[0]}-${ys.at(-1).slice(2)}` : ys[0] || "\u2014";
        return [["Entered", [["Seasons", seas], ["Rounds", String(use?.used ?? 0)], ["SG / Round", ...pn(use?.sgRound)], ["SG / Attempt", ...pn(use?.avg, 3)]]],
          ["Tour", [["Seasons", a.seasons || "\u2014"], ["Rounds", String(a.rounds)], ["SG / Round", ...pn(a.sg)], ["SG / Attempt", ...pn(a.shot, 3)]]]]; })() : null,
      extra: [origEl(tm.map((t) => t.gear), "p") /* (update 1432) */, readOnly ? null : (() => { /* (update 1119) Edit and Remove from list, here now (the table matches the player's bag) */
        const shut = (e) => e.target.closest(".ip-popwrap")?.querySelector(".ip-pop-x")?.click();
        const ed = popEd = el("button", { type: "button", class: "btn ghost cp-act" }, "Edit"), rm = popRm = el("button", { type: "button", class: "btn ghost cp-act" }, "Remove");
        ed.addEventListener("click", (e) => { shut(e); editing = c.id; draw(); setTimeout(() => listBox.querySelector(".club-edit")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50); });
        rm.addEventListener("click", (e) => { if (!confirmAction(`Remove ${clubLabel(c)}${clubMake(c) ? ` \u00b7 ${clubMake(c)}` : ""} from the clubs? Shots already entered with it keep it.`)) return; shut(e);
          library = library.filter((x) => x.id !== c.id); inBag = inBag.filter((id) => id !== c.id); draw(); save(); });
        return null; })(), c.shaft || c.flex || c.weight || c.yards ? el("p", { class: "muted small" }, [c.shaft ? `Shaft: ${shaftText ? shaftText(c) : c.shaft}` : "", c.yards ? `${c.shaft ? " \u00b7 " : ""}Stock ${c.yards} yds` : ""].join("")) : null, noteOf(c) ? el("p", { class: "muted small" }, noteOf(c)) : null].filter(Boolean),
      evs: tm.length ? mergeEvs(tm) : null, evNote: use?.rds?.length ? "" : "Not in the stats data's tournaments.", own: use?.rds || null, top: [popEd, popRm] /* (set by extra, above) */,
      action: readOnly ? null : async (put) => { if (put !== inBag.includes(c.id)) toggle(c); } }); }
  function draw() {
    const use = new Map(library.map((c) => [c.id, usage(c)]));
    // the star: per kind of club, the best SG / Attempt when at least two of them have one
    const starred = new Set();
    const kinds = new Map();
    for (const c of library) { const k = sameKind(c); if (!kinds.has(k)) kinds.set(k, []); kinds.get(k).push(c); }
    for (const list of kinds.values()) {
      const rated = list.filter((c) => use.get(c.id).avg != null);
      if (list.length < 2 || rated.length < 2) continue;
      const best = rated.reduce((a, b) => (use.get(b.id).avg > use.get(a.id).avg ? b : a));
      // (a tie at the three decimals shown: no star)
      if (!rated.some((c) => c !== best && Math.round(use.get(c.id).avg * 1000) === Math.round(use.get(best.id).avg * 1000))) starred.add(best.id);
    }
    const rows = [];
    // (update 842) the stats data's clubs not in the list (by club and model)
    /* (update 1576) the data's plain "Iron" / "Wedge" of a make whose numbers or lofts are picked (clubs of that make in the list):
       no row of its own; its shots count in that make's set (until stock yardages split them club by club) */
    const genOf = (cat, make) => (tourT?.career || []).filter((t) => t.cat === cat && t.type === cat && nrm(`${t.brand} ${t.model}`) === nrm(make));
    /* (update 1578) picked: that make's numbers or lofts are in the list (the shots count in its set); a make the data lumps with
       slashes, picked make by make: its row stays, waiting for the stock yardages to split its shots */
    const genT = (t) => t.cat && t.type === t.cat && (t.cat === "Iron" || t.cat === "Wedge"), hasMk = (cat, mk) => library.some((c) => c.cat === cat && !isGeneric(c) && nrm(clubMake(c)) === nrm(mk));
    const picked = (t) => genT(t) && hasMk(t.cat, `${t.brand} ${t.model}`);
    splitWait = new Set((tourT?.career || []).filter((t) => genT(t) && !picked(t) && splitMake(t.brand, t.model).length > 1 && splitMake(t.brand, t.model).some((p) => hasMk(t.cat, `${p.brand} ${p.model}`))));
    const virt = (tourT?.career || []).filter((t) => !picked(t) && !library.some((c) => (ndSame(c, t) && nrm(clubMake(c)) === nrm(`${t.brand} ${t.model}`)) || (t.gear && (c.gears || []).includes(t.gear)))); virtList = virt;
    /* (update 1574) which numbers show: the tour's or the entered rounds' (a toggle when there are both) */
    const hasTour = !!(tourT?.career?.length || tourT?.balls?.length), hasOwn = library.some((c) => use.get(c.id)?.used > 0), both = hasTour && hasOwn;
    const mode = both ? statMode : hasTour ? "tour" : "own";
    if (sortBy && (mode === "own" ? ["trd", "tsg", "tsh"] : ["rounds", "esr", "sg"]).includes(sortBy)) sortBy = null; // (a column that isn't showing)
    /* the section of the club being edited, or picked a number or loft for: open */
    const forceCat = (editing && library.find((x) => x.id === editing)?.cat) || (resolving?.id && library.find((x) => x.id === resolving.id)?.cat) || (resolving?.v && (tourT?.career || []).find((t) => vKey(t) === resolving.v)?.cat) || null;
    if (forceCat) openGroups.add(forceCat);
    const valsOf = (a, own, make) => ({ make: make || null, trd: a ? a.rounds : null, tsg: a?.sg ?? null, tsh: a?.shot ?? null, rounds: own ? own.used : null, esr: own?.sgRound ?? null, sg: own?.avg ?? null });
    const sortItems = (items) => (!sortBy ? items : [...items].sort((a, b) => { const x = a.v[sortBy], y = b.v[sortBy]; if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
      return sortBy === "make" ? sortDir * String(x).localeCompare(String(y)) : sortDir * (x - y); }));
    const group = (k, name, n, nBag, items) => { const open = openGroups.has(k);
      const btn = el("button", { type: "button", class: "witb-gbtn", "aria-expanded": String(open), title: open ? "Close this section" : "Open this section" }, [el("span", { class: "set-caret", "aria-hidden": "true" }, open ? "\u25BE" : "\u25B8"), name, el("span", { class: "club-group-n" }, ` ${n}${nBag ? ` \u00b7 ${nBag} in bag` : ""}`)]);
      btn.addEventListener("click", () => { if (openGroups.has(k)) openGroups.delete(k); else openGroups.add(k); draw(); });
      rows.push(el("tr", { class: `club-group${open ? " open" : ""}` }, el("th", { colspan: "9", scope: "colgroup" }, btn)));
      if (open) for (const it of sortItems(items)) rows.push(...it.rows()); };
    /* (update 1575) a club once added from the stats data that the data no longer has a shot with (its name or kind changed
       since, or an old file's leftovers): not shown, unless it's in the bag or in entered rounds */
    /* (update 1576) never one the player has handled, nor one whose make the stats data still has in that kind of club (a set
       the data only calls "Iron" has no shots with its 4i, but it's theirs) */
    const makeInData = (c) => (tourT?.career || []).some((t) => (t.cat === c.cat || ndSame(c, t)) && nrm(`${t.brand} ${t.model}`) === nrm(clubMake(c)));
    const stale = (c) => hasTour && !c.mine && c.note === STATS_NOTE && !inBag.includes(c.id) && !(use.get(c.id)?.used > 0) && !tourMatch(c).length && !makeInData(c) && c.id !== editing && c.id !== resolving?.id;
    for (const cat of CLUB_CATS) {
      const list = sorted(library.filter((c) => c.cat === cat && !stale(c)));
      const vl = virt.filter((t) => t.cat === cat), vRows = (cat === "Iron" ? virtSets(vl) : vl).sort((a, b) => (b.sg ?? -99) - (a.sg ?? -99)); // (update 842)
      if (!list.length && !vRows.length) continue;
      const items = [], clubItem = (c) => ({ v: valsOf(tAgg(tourMatch(c)), use.get(c.id), clubMake(c)), rows: () => [clubRow(c, use.get(c.id), starred.has(c.id))] });
      if (cat !== "Iron" && cat !== "Wedge") for (const c of list) items.push(clubItem(c));
      else {
        // (update 1578) a set: the irons or wedges picked together (setOf); one row that opens to its clubs
        const done = new Set();
        for (const c of list) {
          const set = setOf(c), k = setKey(c);
          if (set.length < 2) { items.push(clubItem(c)); continue; }
          if (done.has(k)) continue;
          done.add(k);
          const u = usage(set);
          items.push({ v: valsOf(tAgg([...set.flatMap(tourMatch), ...genOf(cat, clubMake(set[0]))]), u, clubMake(set[0])), rows: () => {
            const open = openSets.has(k), nBag = set.filter((x) => inBag.includes(x.id)).length;
            const range = cat === "Wedge" ? set.map((x) => x.type).join(" \u00b7 ") : `${clubLabel(set[0])}\u2013${clubLabel(set[set.length - 1])}`;
            const tr = el("tr", { class: `club-set${open ? " open" : ""}${nBag ? " has-bag" : ""}`, "data-sk": k, tabindex: "0", role: "button", "aria-expanded": open ? "true" : "false",
              title: open ? "Close the set" : "Show the clubs in this set" }, [
              bagCell(nBag === set.length, () => bagSet(set), { part: nBag > 0 && nBag < set.length, label: `${range} set` }),
              el("td", { class: "c-club" }, clubCell({ pre: el("span", { class: "set-caret", "aria-hidden": "true" }, open ? "\u25BE" : "\u25B8"), lbl: `${range} set`, make: clubMake(set[0]),
                extra: [el("span", { class: "club-note" }, `${set.length} clubs${nBag ? ` \u00b7 ${nBag} in bag` : ""}`), dataNote(tAgg([...set.flatMap(tourMatch), ...genOf(cat, clubMake(set[0]))])?.gear)] })),
              ...tourCells(tAgg([...set.flatMap(tourMatch), ...genOf(cat, clubMake(set[0]))]), true), /* (update 842) */
              el("td", { class: "num c-rounds" }, String(u.used)),
              sgRCell(u.sgRound),
              sgCell(u.avg),
              el("td", { class: "actions" }, readOnly ? null : (() => {
                // the whole set at once (update 141)
                const delSet = el("button", { type: "button", class: "entry-del", "aria-label": `Remove the whole ${range} set`, title: "Remove the whole set" }, "\u2715");
                delSet.addEventListener("click", (e) => {
                  e.stopPropagation();
                  if (!confirmAction(`Remove the whole ${range} set${clubMake(set[0]) ? ` (${clubMake(set[0])})` : ""}, all ${set.length} clubs? Shots already entered with them keep them.`)) return;
                  const ids = new Set(set.map((x) => x.id));
                  library = library.filter((x) => !ids.has(x.id)); inBag = inBag.filter((id) => !ids.has(id)); openSets.delete(k); keepOpenSets(); draw(); save();
                });
                return delSet;
              })()),
            ]);
            const flip = () => { if (open) openSets.delete(k); else openSets.add(k); keepOpenSets(); draw(); };
            tr.addEventListener("click", flip);
            tr.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); } });
            return [tr, ...(open ? set.map((x) => clubRow(x, use.get(x.id), starred.has(x.id), true)) : [])]; } });
        }
      }
      for (const t of vRows) items.push({ v: valsOf(tAgg(t.members || [t]), null, `${t.brand} ${t.model}`.trim()), rows: () => [virtRow(t)] });
      group(cat, GROUP_NAMES[cat] || cat, list.length + vRows.length, list.filter((c) => inBag.includes(c.id)).length, items);
    }
    // (update 842) the stats data's other clubs (kinds the list has no place for: Non-Drivers …) and the balls
    { const KIND_T = { Driver: "Drivers", "Non-Driver": "Non-Drivers", "Fairway Wood": "Fairway woods", Hybrid: "Hybrids", Iron: "Irons", Wedge: "Wedges", Putter: "Putters" }, other = new Map();
      for (const t of virt.filter((t0) => !CLUB_CATS.includes(t0.cat))) { const g = KIND_T[t.kind] || "Other clubs"; (other.get(g) || other.set(g, []).get(g)).push(t); }
      for (const [g, xs] of other) group(`o:${g}`, g, xs.length, 0, xs.sort((a, b) => (b.sg ?? -99) - (a.sg ?? -99)).map((t) => ({ v: valsOf(tAgg([t]), null, `${t.brand} ${t.model}`.trim()), rows: () => [virtRow(t)] })));
      const balls = tourT?.balls || [];
      if (balls.length) group("balls", "Balls", balls.length, 0, balls.map((b) => ({ v: valsOf({ rounds: b.rounds }, null, b.model), rows: () => [el("tr", { class: "club-row witb-virt" }, [el("td", { class: "c-bag" }),
        el("td", { class: "c-club" }, clubCell({ make: b.model, extra: [dataNote(b.gear)] })),
        el("td", { class: "num c-trd" }, String(b.rounds)), el("td", { class: "num c-tsg" }, "\u2014"), el("td", { class: "num c-tsh" }, "\u2014"), el("td", { class: "num c-rounds" }, "\u2014"), el("td", { class: "num c-esr" }, "\u2014"), el("td", { class: "num c-sg" }, "\u2014"), el("td", { class: "actions" }, null)])] })));
    }
    /* (update 1574) one row of headings (the toggle says whose numbers); a tap on one sorts each section by it, again the other way */
    const COLS = [["Brand / model", "c-club", "make", null], ["Rounds", "num c-trd", "trd", "Rounds on tour (stats data)"], ["SG / Round", "num c-tsg", "tsg", "Strokes gained per round on tour, in its part of the game (stats data)"], ["SG / Attempt", "num c-tsh", "tsh", "Strokes gained per shot on tour with it (stats data)"],
      ["Rounds", "num c-rounds", "rounds", "Rounds entered in Data Entry"], ["SG / Round", "num c-esr", "esr", "Strokes gained per round in the rounds entered"], ["SG / Attempt", "num c-sg", "sg", "Strokes gained per attempt in the rounds entered"]];
    const head = el("tr", {}, [el("th", { class: "c-bag" }, el("span", { class: "sr-only" }, "In My Current Bag")), ...COLS.map(([h, cls, k, tip]) => {
      const on = sortBy === k, b = el("button", { type: "button", class: `witb-sort${on ? " on" : ""}`, title: tip ? `${tip}. Tap to sort.` : "Tap to sort" }, h); /* (the arrow: the site's th[aria-sort] style) */
      b.addEventListener("click", () => { if (sortBy === k) sortDir = -sortDir; else { sortBy = k; sortDir = k === "make" ? 1 : -1; } draw(); });
      return el("th", { class: cls, "aria-sort": on ? (sortDir > 0 ? "ascending" : "descending") : null }, b); }), el("th", { class: "actions" }, "")]);
    const modeSeg = both ? el("div", { class: "seg witb-mode", role: "group", "aria-label": "Whose numbers" }, [["tour", "Tour"], ["own", "Entered Rounds"]].map(([k, l]) => {
      const b = el("button", { type: "button", class: `seg-btn${mode === k ? " on" : ""}`, "aria-pressed": String(mode === k) }, l);
      b.addEventListener("click", () => { if (statMode === k) return; statMode = k; try { localStorage.setItem("ta:witbMode", k); } catch { /* fine */ } draw(); }); return b; })) : null;
    const listHead = el("div", { class: "wb-head witb-lhead" }, [el("div", {}, [el("p", { class: "pm-kick wb-kick" }, "Every club played"), el("h2", { class: "wb-title" }, "Available Clubs")]), modeSeg]); /* (update 1575) */
    mount(listBox, library.length || hasTour ? [listHead, el("div", { class: "table-scroll" }, el("table", { class: `plain club-table witb-tour-t witb-mine${mode === "own" ? " witb-owncols" : ""}${readOnly ? "" : " witb-del"}` /* (update 1549: no stats data for them: their own rounds and SG in place of the empty tour columns, phones included) */ }, [ /* (update 1119) the player's bag's look and columns */
      el("thead", {}, head), /* (update 842: the stats data's numbers beside your own) */
      el("tbody", {}, rows),
    ]))] : el("p", { class: "empty" }, "No clubs yet. Add the clubs you play below."));
    /* (update 1573) a club that needs its number or loft: the row to pick them, under its row in Available Clubs */
    if (resolving && !readOnly) { const tr0 = resolving.anchor ? listBox.querySelector(`tr[data-sk="${CSS.escape(resolving.anchor)}"]`) : listBox.querySelector(`tr[data-rk="${CSS.escape(resolving.id ? `c:${resolving.id}` : `v:${resolving.v}`)}"]`), src = resolving.id ? library.find((x) => x.id === resolving.id) : (tourT?.career || []).find((t) => vKey(t) === resolving.v);
      if (tr0 && src) tr0.after(resolverRow(src, !!resolving.id)); else resolving = null; }
    drawBag();
  }
  /* (update 1573) the stats data's plain "Iron" (a set) or "Wedge": its irons' numbers or wedges' lofts picked; each becomes a club
     of its own (same make), into My Current Bag (as many as fit), the first without a stock yardage opened to fill it in */
  function resolverRow(c0, lib) {
    /* (update 1578) the picked numbers or lofts are one set (each make its own, when the data lumps makes with slashes:
       "Callaway/Titleist Apex MB 26/Vokey SM11": a row of chips for each, a loft in one of them) */
    const cat = c0.cat, opts = (CLUB_TYPES[cat] || []).filter((x) => x !== cat), parts = splitMake(c0.brand, c0.model), multi = parts.length > 1, pick = new Map();
    const mkS = (p) => `${p.brand} ${p.model}`.trim(), make = mkS({ brand: c0.brand || "", model: c0.model || "" });
    const box = el("div", { class: "witb-res" });
    const paint = () => { for (const b of box.querySelectorAll(".witb-chip")) { const on = pick.get(b.dataset.t) === Number(b.dataset.i); b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); } };
    const partRows = parts.map((p, i) => el("div", { class: "witb-res-part" }, [multi ? el("p", { class: "witb-res-mk" }, mkS(p) || "\u2014") : null, el("div", { class: "witb-chips" }, opts.map((x) => {
      const b = el("button", { type: "button", class: "witb-chip", "aria-pressed": "false", "data-t": x, "data-i": String(i), "aria-label": `${x}${multi ? ` \u00b7 ${mkS(p)}` : ""}` }, x);
      b.addEventListener("click", () => { if (pick.get(x) === i) pick.delete(x); else pick.set(x, i); paint(); }); return b; }))]));
    const saveB = el("button", { type: "button", class: "btn" }, "Save"), cancelB = el("button", { type: "button", class: "link" }, "Cancel");
    cancelB.addEventListener("click", () => { resolving = null; draw(); });
    saveB.addEventListener("click", () => {
      if (!pick.size) { flash(cat === "Iron" ? "Tap the irons in this set." : multi ? "Tap each wedge\u2019s loft in the row of its make." : "Tap the lofts of these wedges.", "error"); return; }
      const extra = lib && !multi ? { note: c0.note || "", shaft: c0.shaft || "", flex: c0.flex || "", weight: c0.weight || "" } : {};
      const sets = parts.map((p, i) => [p, opts.filter((x) => pick.get(x) === i)]).filter(([, ts]) => ts.length).map(([p, ts]) => ensureSet(cat, p.brand, p.model, ts, extra));
      if (lib) { library = library.filter((x) => x.id !== c0.id); inBag = inBag.filter((id) => id !== c0.id); }
      let left = 0; for (const set of sets) left += addToBag(set);
      for (const set of sets) if (set.length > 1) openSets.add(setKey(set[0])); keepOpenSets(); openGroups.add(cat);
      bagEdit = sets.flat().find((x) => inBag.includes(x.id) && needsYards(x))?.id || null; resolving = null; draw(); save();
      flash(`${sets.map((set) => `${set.map((x) => x.type).join(", ")} \u00b7 ${clubMake(set[0])}`).join("; ")}: ${sets.length > 1 ? "two sets" : set1(sets)} in Available Clubs${left ? `; ${left} didn\u2019t fit in the bag (14 clubs)` : " and My Current Bag"}. Add each one\u2019s stock yardage in My Current Bag.`, "info"); });
    const set1 = (sets) => (sets[0].length > 1 ? "a set" : "one club");
    mount(box, [el("p", { class: "small" }, [el("strong", {}, make || cat), multi ? `: the stats data lumps ${parts.length} makes together and only says \u201c${cat}\u201d. Tap each ${cat === "Iron" ? "iron" : "wedge\u2019s loft"} in the row of its make, then Save.` : `: the stats data only says \u201c${cat}\u201d. Tap ${cat === "Iron" ? "the irons in this set" : "the lofts of these wedges"}, then Save.`]),
      ...partRows, el("div", { class: "witb-res-btns" }, [saveB, cancelB])]);
    return el("tr", { class: "club-edit witb-resolve" }, el("td", { colspan: "9" }, box));
  }
  /* (update 1573) My Current Bag: the active clubs (the ones Enter New Round offers), each with its stock yardage and notes; tap one to
     fill them in or take it out. Every club but the putter needs a stock yardage */
  const bagSet = (set) => { if (readOnly) return; const all = set.every((x) => inBag.includes(x.id));
    if (all) { inBag = inBag.filter((id) => !set.some((x) => x.id === id)); markMine(set.map((x) => x.id)); }
    else { if (addToBag(set)) flash(`Not all of the set fits: the bag holds ${MAX_CLUBS} clubs.`, "error"); bagEdit = set.find((x) => inBag.includes(x.id) && needsYards(x))?.id || null; }
    draw(); save(); };
  const BAG_GROUPS = [["Woods", ["Driver", "Non-Driver", "Fairway Wood", "Hybrid"]], ["Irons", ["Iron"]], ["Wedges", ["Wedge"]], ["Putter", ["Putter"]]];
  function bagEditor(c) {
    const yi = el("input", { type: "number", inputmode: "numeric", min: "1", max: "400", value: c.yards || "", placeholder: "yds", "aria-label": `${clubLabel(c)} stock yardage`, class: "wb-in" });
    const ni = el("input", { value: noteOf(c), placeholder: "Notes (e.g. bent 1\u00b0 weak, for bunkers)", maxLength: 300, "aria-label": `${clubLabel(c)} notes`, class: "wb-in wide" });
    const ok = el("button", { type: "button", class: "btn small" }, "Save"), no = el("button", { type: "button", class: "link" }, "Cancel"), out = el("button", { type: "button", class: "link wb-out" }, "\u2715 Take out of bag");
    ok.addEventListener("click", () => { const y = yi.value ? Math.round(Number(yi.value)) : 0;
      if (c.cat !== "Putter" && !(y > 0)) { flash("Every club needs its stock yardage (how far you carry it on a stock shot).", "error"); yi.focus(); return; }
      library = library.map((x) => (x.id === c.id ? { ...x, mine: true, yards: y > 0 ? String(y) : "", note: ni.value.trim() || (x.note === STATS_NOTE ? STATS_NOTE : "") } : x));
      const nextMissing = sorted(inBag.map((id) => library.find((x) => x.id === id)).filter(Boolean)).find((x) => x.id !== c.id && needsYards(x));
      bagEdit = nextMissing && needsYards(c) ? nextMissing.id : null; draw(); save(); });
    no.addEventListener("click", () => { bagEdit = null; draw(); });
    out.addEventListener("click", () => { bagEdit = null; toggle(c); });
    yi.addEventListener("keydown", (e) => { if (e.key === "Enter") ok.click(); });
    setTimeout(() => { if (yi.isConnected && !yi.value) yi.focus(); }, 30);
    return el("div", { class: "wb-edit" }, [el("p", { class: "wb-elab" }, [el("strong", {}, clubLabel(c)), ` \u00b7 ${clubMake(c) || "\u2014"}`]),
      el("div", { class: "wb-row" }, [el("span", { class: "wb-k" }, "Stock"), yi, el("span", { class: "muted small" }, c.cat === "Putter" ? "yds (not needed)" : "yds carry")]),
      el("div", { class: "wb-row" }, [ni]), el("div", { class: "wb-row" }, [ok, no, out])]);
  }
  function drawBag() {
    const bag = sorted(inBag.map((id) => library.find((c) => c.id === id)).filter(Boolean));
    const missing = bag.filter((c) => needsYards(c) || isGeneric(c)).length;
    const slot = (c) => {
      if (bagEdit === c.id && !readOnly) return bagEditor(c);
      const yd = Number(c.yards) > 0 ? el("span", { class: "wb-y" }, [String(c.yards), el("small", {}, "stock")]) : c.cat === "Putter" ? el("span", { class: "wb-y muted" }, "\u2014") : el("span", { class: "wb-y wb-miss" }, [readOnly ? "\u2014" : "Add", el("small", {}, "stock")]);
      const row = el(readOnly ? "div" : "button", { ...(readOnly ? {} : { type: "button", title: isGeneric(c) ? "Pick its number or loft in Available Clubs" : "Stock yardage, notes, take it out" }), class: `wb-slot${isGeneric(c) ? " fix" : ""}` }, [
        el("span", { class: "wb-c" }, clubLabel(c)),
        el("span", { class: "wb-m" }, [el("span", { class: "wb-mk" }, clubMake(c) || "\u2014"), isGeneric(c) ? el("span", { class: "wb-n wb-bad" }, c.cat === "Iron" ? "Which irons? Pick them in Available Clubs" : "Which lofts? Pick them in Available Clubs") : noteOf(c) ? el("span", { class: "wb-n" }, noteOf(c)) : null]), yd]);
      if (!readOnly) row.addEventListener("click", () => { if (isGeneric(c)) { resolving = { id: c.id }; bagEdit = null; draw(); listBox.querySelector(".witb-resolve")?.scrollIntoView({ behavior: "smooth", block: "center" }); return; } bagEdit = c.id; draw(); });
      return row; };
    const groups = BAG_GROUPS.map(([g, cats]) => { const xs = bag.filter((c) => cats.includes(c.cat)); return xs.length ? [el("p", { class: "wb-sect" }, g), ...xs.map(slot)] : []; }).flat();
    mount(bagBox, [
      el("div", { class: "wb-head" }, [el("div", {}, [el("p", { class: "pm-kick wb-kick" }, readOnly ? "Active" : "Active \u00b7 the clubs in Enter New Round"), el("h2", { class: "wb-title" }, readOnly ? `${viewing}\u2019s current bag` : "My Current Bag")]), el("span", { class: "wb-count" }, [el("b", {}, String(bag.length)), ` of ${MAX_CLUBS}`])]),
      missing && !readOnly ? el("p", { class: "wb-warn" }, `${missing} club${missing === 1 ? " needs" : "s need"} ${bag.some(isGeneric) ? "a number, loft or" : "a"} stock yardage: tap ${missing === 1 ? "it" : "each"} to fill it in.`) : null,
      bag.length ? el("div", { class: "wb-list" }, groups) : el("p", { class: "muted small" }, readOnly ? "Their bag is empty." : "Your bag is empty. Tap + beside a club in Available Clubs to put it in."),
      !readOnly ? el("p", { class: "muted small wb-foot" }, "Tour shots the stats data only calls \u201cIron\u201d or \u201cWedge\u201d get the club here whose stock yardage is nearest the distance they went (marked est.); entered rounds suggest a club by these yardages.") : null]);
  }
  // (update 828) the stats data's bag for this player; an empty bag that can be changed is filled from it (once)
  const dataKey = viewing ? entryKey : state.profile?.clientKey || null, dataName = viewing || state.profile?.name || "You";
  let tourT = null, filled = false, tourBox = null;
  // (update 830) the list gets their whole career's clubs; the bag, the ones in it now
  const fillFrom = (T, quiet) => {
    if (readOnly || !T || !loaded) return false;
    const same = (a, b) => (a.cat === b.cat && a.type === b.type || (b.cat === "Non-Driver" && ["Fairway Wood", "Hybrid"].includes(a.cat))) && String(a.brand || "").toLowerCase() === String(b.brand || "").toLowerCase() && String(a.model || "").toLowerCase() === String(b.model || "").toLowerCase();
    const add = [], bagNow = [];
    for (const c of T.career) { if (!c.cat || !c.type) continue; const x = { id: newClubId(), cat: c.cat, type: c.type, brand: c.brand, model: c.model, note: "From the stats data" };
      const have = library.find((y) => same(y, x)) || add.find((y) => same(y, x)); if (have) { if (c.inBag) bagNow.push(have.id); continue; }
      add.push(x); if (c.inBag) bagNow.push(x.id); }
    if (!add.length && bagNow.every((id) => inBag.includes(id))) { if (!quiet) flash("Every club in the stats data is already here.", "info"); return false; }
    library = [...library, ...add]; inBag = [...new Set([...inBag, ...bagNow])].slice(0, MAX_CLUBS); draw(); save();
    const skipped = T.career.filter((c) => (!c.cat || !c.type) && c.kind !== "Non-Driver").length;
    flash(`${add.length} clubs added from the stats data, ${bagNow.length} of them in the bag${skipped ? ` (${skipped} couldn\u2019t be matched to a club)` : ""}.`, "info");
    return true; };
  /* (update 1571) the clubs the stats data has them playing now ("On tour"): put in the bag by themselves, each once (one the
     player then takes out stays out), in place of a club of the same kind and type; never on the admin's or a viewer's visit */
  const autoKey = (c) => `${c.cat}|${c.type}|${nrm(`${c.brand || ""} ${c.model || ""}`)}`;
  /* (update 1577) the tour data's Active clubs (the ones hit at the last events) are the bag: after each new round in the data, every
     Active club goes in, in place of the bag's club in that slot (the same club and number or loft), whatever was picked or entered
     since. A plain "Iron" / "Wedge" (no numbers or lofts in the data): the bag's irons / wedges become that make, number for number
     (their stock yardages kept); none in the bag: it goes in to have its numbers picked. Between rounds the bag is the player's to
     change (it only drives Enter New Round); the admin's visit counts too */
  const syncActive = (T) => {
    if (readOnly || !T || !loaded || !T.stamp || tourSync === T.stamp) return;
    const mk = (t) => nrm(`${t.brand || ""} ${t.model || ""}`), libOf = (id) => library.find((y) => y.id === id);
    const get = (t, type, extra = {}) => { let c = library.find((y) => y.cat === t.cat && y.type === type && nrm(clubMake(y)) === mk(t));
      if (!c) { c = { id: newClubId(), cat: t.cat, type, brand: t.brand, model: t.model, note: STATS_NOTE, ...extra }; library = [...library, c]; } return c; };
    let bag = [...inBag];
    const put = (c, outIf) => { bag = bag.filter((id) => { const o = libOf(id); return !o || o.id === c.id || !outIf(o); }); if (!bag.includes(c.id)) bag.push(c.id); };
    const act = T.career.filter((t) => t.inBag && t.cat && t.type);
    const byMake = (x) => isGeneric(x) || x.est; /* (a club worked out by yardage: the data only knows the make) */
    for (const t of act.filter((x) => !byMake(x))) { const was = bag.map(libOf).find((o) => o && o.cat === t.cat && o.type === t.type), c = get(t, t.type, { yards: was?.yards || "" }); put(c, (o) => o.cat === c.cat && o.type === c.type); }
    const makes = new Map(); for (const t of act.filter(byMake)) { const k = `${t.cat}|${mk(t)}`; if (!makes.has(k)) makes.set(k, { ...t, type: t.cat }); }
    for (const t of makes.values()) {
      const mine0 = bag.map(libOf).filter((o) => o && o.cat === t.cat && !isGeneric(o)), parts = splitMake(t.brand, t.model);
      /* (update 1578) makes the data lumps with slashes: the bag's clubs of those makes stay; none: it goes in to be split */
      if (parts.length > 1) { if (!mine0.some((o) => parts.some((p) => nrm(clubMake(o)) === nrm(`${p.brand} ${p.model}`)))) { const c = get(t, t.cat); put(c, (o) => o.cat === t.cat && isGeneric(o)); } continue; }
      if (mine0.some((o) => nrm(clubMake(o)) === mk(t))) { bag = bag.filter((id) => { const o = libOf(id); return !(o && o.cat === t.cat && !isGeneric(o) && nrm(clubMake(o)) !== mk(t) && mine0.some((m) => m.type === o.type && nrm(clubMake(m)) === mk(t))); }); continue; } /* (already that make) */
      if (mine0.length) { /* (update 1578) number for number, as a set (stock yardages kept) */
        const set = ensureSet(t.cat, t.brand || "", t.model || "", mine0.map((o) => o.type), { yardsOf: (type) => mine0.find((o) => o.type === type)?.yards || "" });
        for (const c of set) put(c, (x) => x.cat === c.cat && x.type === c.type); continue; }
      const c = get(t, t.cat); put(c, (o) => o.cat === t.cat && isGeneric(o)); }
    tourSync = T.stamp;
    const keep = new Set(bag.filter((id) => !inBag.includes(id) || act.some((t) => { const o = libOf(id); return o && o.cat === t.cat && (o.type === t.type || isGeneric(t) || t.est) && nrm(clubMake(o)) === mk(t); })));
    while (bag.length > MAX_CLUBS) { const i = bag.findLastIndex((id) => !keep.has(id)); if (i < 0) break; bag.splice(i, 1); } /* (a full bag: the Active clubs stay; the player's others go, last added first) */
    if (bag.length > MAX_CLUBS) bag = bag.slice(0, MAX_CLUBS);
    inBag = bag; draw(); save(); };
  // eslint-disable-next-line prefer-const
  tourBox = tourCard(dataKey, dataName, (T) => { tourT = T; draw(); /* (update 842: into the one table) */ if (T && !readOnly && !tourBox.querySelector(".witb-fill")) { const b = el("button", { type: "button", class: "btn ghost witb-fill" }, "Add the career to the list (and today\u2019s clubs to the bag)"); b.addEventListener("click", () => fillFrom(T, false)); tourBox.append(b); }
    if (T && !filled && loaded && !library.length && !adminEdit) { filled = true; fillFrom(T, true); } syncActive(T); }, () => (loaded ? bagNow() : null)); /* (update 1433: never filled by the admin's visit) (update 1573: the bag, for the yardages) */

  /* (update 1573) two tables: My Clubs (every club played, add and edit them) and My Current Bag (the active clubs, with their stock
     yardages and notes); side by side on a computer, My Current Bag first on a phone */
  const who0 = viewing ? `${viewing}\u2019s clubs` : "My Clubs";
  const sub0 = readOnly ? `Every club ${viewing} has played. Only ${viewing} and their caddie can change them.`
    : adminEdit ? "As the admin you can change them: + puts a club in the bag, tap a club for its numbers and Edit." /* (update 1433) */
    : caddieFor ? `Every club ${viewing} has played. As their caddie you can change them: + puts a club in their bag.`
    : "Every club you\u2019ve played, from the stats data and the ones you\u2019ve added. Tap + to put one in My Current Bag; tap a club for its numbers and Edit.";
  mount(main, [
    el("header", { class: "page-head witb-head" }, [el("h1", {}, who0), picker, el("p", { class: "muted small" }, sub0)]),
    el("div", { class: "witb-two" }, [
      el("aside", { class: "panel bag-panel witb-bagside" }, [bagBox, status]), /* (update 1575) My Current Bag on the left */
      el("div", { class: "witb-left" }, [
        el("section", { class: `panel bag-panel${readOnly ? " witb-readonly" : ""}` }, [listBox]),
        readOnly ? null : el("details", { class: "panel bag-panel witb-add" }, [el("summary", {}, el("h3", {}, "Add a club")), addForm, setToggle]), /* (update 849: folded away until opened) */
      ]),
    ]),
  ]);
  draw();

  const unBag = watchBagDoc(uid, (d) => {
    if (loaded) return; // after the first load the page is the source of truth
    loaded = true;
    ({ library, inBag } = libraryFrom(d)); tourAuto = Array.isArray(d.tourAuto) ? d.tourAuto : [];
    /* (update 1579) one set a make again: update 1578's extra sets (the same number and make twice) become one club each (the one in
       the bag, else the one with a stock yardage) */
    if (library.some((c) => c.setId)) { const keep = new Map(), alias = new Map();
      for (const c of library) { const k = `${c.cat}|${c.type}|${nrm(clubMake(c))}`, o = keep.get(k); if (!o) { keep.set(k, c); continue; }
        const better = (inBag.includes(c.id) && !inBag.includes(o.id)) || (!inBag.includes(o.id) && !(Number(o.yards) > 0) && Number(c.yards) > 0);
        if (better) { keep.set(k, c); alias.set(o.id, c.id); } else alias.set(c.id, o.id); }
      library = [...keep.values()].map(({ setId, ...c }) => c); inBag = [...new Set(inBag.map((id) => alias.get(id) || id))]; dedupSave = true; } tourSync = d.tourSync || null;
    draw();
    if ((!Array.isArray(d.library) && library.length) || dedupSave) save(); // first visit after the update: keep the built list
    if (!library.length && tourT && !filled && !adminEdit) { filled = true; fillFrom(tourT, true); } // (update 828: an empty bag, from the stats data)
    syncActive(tourT); /* (update 1571) */
    reTour(); /* (update 1573) the stats data again, now with the bag's yardages */
  });
  const unRounds = entryKey ? watchPlayerRounds(entryKey, (rs) => { rounds = rs; draw(); }) : () => {};
  return () => { unBag(); unRounds(); };
}
