// (update 1387) Year-End Recap (the admin only; Menu → Year-End Recap): pick a player and a season.
// (update 1439) The season is one presentation (views/recapDeck.js), from the recap (js/yearRecap.js) and everything else the
// site has on the player (js/recapExtra.js): Present shows it full screen, Save as PDF prints the same slides a page each.
import { el, mount } from "../ui.js";
import { getState } from "../auth.js";
import { plainName } from "../names.js";
import { loadRecapData, toursIn, buildRecap, calPlan } from "../yearRecap.js";

const tourLabel = (t) => (t == null ? "All tours" : t || "No tour");

/* ------------------------------------------------ the page ------------------------------------------------ */
const ensureFont = () => { if (document.querySelector("link[data-yr-font]")) return; document.head.appendChild(el("link", { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&display=swap", dataset: { yrFont: "1" } })); };
export async function render(main) {
  const st = getState();
  if (!st.isAdmin) { mount(main, el("section", { class: "panel" }, [el("h1", {}, "Year-End Recap"), el("p", { class: "muted" }, "The Year-End Recap is for the admin.")])); return; }
  ensureFont();
  const ctl = el("section", { class: "panel yr-ctl" }), status = el("p", { class: "muted small", role: "status" }), doc = el("div", { class: "yr-doc" });
  mount(main, [el("header", { class: "page-head" }, [el("p", { class: "eyebrow" }, "Reports"), el("h1", {}, "Year-End Recap"),
    el("p", { class: "muted" }, "A player's season as a premium recap, from their data on the site. Pick the player and the season: their season becomes a presentation to walk them through full screen, or to save as a PDF and hand over.")]), ctl, status, doc]);
  let alive = true; window.addEventListener("hashchange", () => { alive = false; }, { once: true });

  mount(ctl, el("p", { class: "muted" }, "Loading players…"));
  let pool = [];
  try { pool = [...(await (await import("../store.js")).adminAllClients()).labels].map(([k, l]) => [k, plainName(l)]).sort((p, q) => String(p[1]).localeCompare(String(q[1]))); } catch { /* none */ }
  if (!alive) return;
  let who = null, data = null, year = null, tour = null, tok = 0;
  const q = el("input", { type: "search", class: "yr-q", placeholder: "Search players…", autocomplete: "off", "aria-label": "Search players" });
  const list = el("div", { class: "yr-list" }), opts = el("div", { class: "yr-opts" });
  const drawList = () => { const t = q.value.trim().toLowerCase(); const rows = pool.filter(([, l]) => !t || String(l).toLowerCase().includes(t)).slice(0, 40);
    mount(list, rows.length ? rows.map(([k, l]) => el("button", { type: "button", class: `chip${who?.key === k ? " on" : ""}`, "aria-pressed": String(who?.key === k), onClick: () => choose(k, l) }, l)) : el("p", { class: "muted small" }, pool.length ? "No players by that name." : "No players to pick from.")); };
  q.addEventListener("input", drawList);
  mount(ctl, [el("h2", {}, "Player"), q, list, opts]);
  drawList();

  async function choose(key, label) {
    who = { key, label }; data = null; year = null; tour = null; drawList(); mount(doc, null); mount(opts, null);
    const my = ++tok;
    status.textContent = "Loading the rounds…";
    try { data = await loadRecapData(key, label, (s) => { if (my === tok) status.textContent = s; }); } catch (err) { console.error(err); data = null; }
    if (!alive || my !== tok) return;
    if (!data?.years?.length) { status.textContent = `No strokes-gained rounds for ${label}.`; return; }
    status.textContent = "";
    year = data.years[0]; tour = toursIn(data, year)[0]?.tour ?? null;
    drawOpts();
  }
  function drawOpts() {
    const tours = toursIn(data, year);
    const go = el("button", { type: "button", class: "btn" }, "Build the recap");
    go.addEventListener("click", build);
    mount(opts, [el("h2", {}, "Season"), el("div", { class: "yr-chips" }, data.years.map((y) => el("button", { type: "button", class: `chip${y === year ? " on" : ""}`, "aria-pressed": String(y === year), onClick: () => { year = y; tour = toursIn(data, y)[0]?.tour ?? null; drawOpts(); } }, y))),
      el("h2", {}, "Tour"), el("div", { class: "yr-chips" }, [...tours.map((t) => el("button", { type: "button", class: `chip${t.tour === tour ? " on" : ""}`, "aria-pressed": String(t.tour === tour), onClick: () => { tour = t.tour; drawOpts(); } }, `${tourLabel(t.tour)} · ${t.rounds} rds`)),
        tours.length > 1 ? el("button", { type: "button", class: `chip${tour == null ? " on" : ""}`, "aria-pressed": String(tour == null), onClick: () => { tour = null; drawOpts(); } }, "All tours") : null]),
      el("div", { class: "yr-actions" }, [go])]);
  }
  async function build() {
    const my = ++tok, me = who;
    mount(doc, null);
    status.textContent = "Working out the season…";
    await new Promise((r) => setTimeout(r, 30));
    let R = null;
    try { R = buildRecap(data, { year, tour }); } catch (err) { console.error(err); }
    if (!alive || my !== tok) return;
    if (!R) { status.textContent = `No rounds for ${me.label} in ${year}${tour != null ? ` on ${tourLabel(tour)}` : ""}.`; return; }
    let cal = null;
    try { cal = await calPlan(me.key, year, (s) => { if (my === tok) status.textContent = s; }); } catch (err) { console.warn("Cal's Way", err); }
    if (!alive || my !== tok) return;
    /* (update 1439) one presentation: Present shows it full screen and Save as PDF prints the same slides, a page each.
       Everything about the player loads here, once (the recap, then results, contention, career, bag, practice, goals, schedule) */
    let X = {};
    try { X = await (await import("../recapExtra.js")).deckExtras(data, R, me, (st0) => { if (my === tok) status.textContent = st0; }); } catch (err) { console.warn("recap extras", err); X = {}; }
    if (!alive || my !== tok) return;
    let D = null; try { D = await import("./recapDeck.js"); } catch (err) { console.error(err); status.textContent = "The presentation couldn\u2019t load."; return; }
    if (!alive || my !== tok) return;
    const name = `${String(me.label).replace(/[^\w -]/g, "")} ${year} season review`;
    const print = () => { try { D.printDeck(R, cal, X, name); } catch (err) { console.error(err); status.textContent = "The PDF couldn\u2019t be made."; } };
    const present = el("button", { type: "button", class: "btn yr-present" }, "\u25b6 Present");
    present.addEventListener("click", () => { try { D.presentDeck(R, cal, { X, onPrint: print }); } catch (err) { console.error(err); status.textContent = "The presentation couldn\u2019t open."; } });
    const save = el("button", { type: "button", class: "btn" }, "Save as PDF");
    save.addEventListener("click", print);
    const outline = D.deckOutline(R, cal, X);
    status.textContent = "";
    mount(doc, [el("div", { class: "yr-bar-top" }, [el("span", { class: "muted small" }, `${outline.length} slides`), el("span", { class: "yr-bar-btns" }, [present, save])]),
      el("ol", { class: "yr-outline" }, outline.map((o) => el("li", {}, [o.kick ? el("span", { class: "yr-ol-k" }, o.kick) : null, el("span", { class: "yr-ol-t" }, o.title || "")])))]);
  }
}
