// Search-as-you-type player picker (Analyze, Reports → View). Its own drop-down list narrows with each
// letter and works the same on phones. Players are listed by name; when two IDs share a name, typing it
// asks which one. Remembers the last player chosen across those pages.
import { el, mount } from "./ui.js";
import { favoriteKeys } from "./watchlist.js";
import { setCurrent, autoPlayer, currentPlayer, onCurrent } from "./current.js"; // (update 816: one player carried across pages)

// (update 510) the last player chosen stays chosen on every page with a player search bar (and through a reload) until
// Clear, the search box's x, or another player
const LS = "ta.lastPlayer";
// (update 533) TAKEN BACK: a player picked on one page was saved on the device and picked again on every page as it
// opened, loading their whole stats file each time; on a phone that ran out of memory, the page reloaded, picked them
// again and crashed again, page after page. The last pick is kept in this tab only again, and a page only takes it up
// when it asks (restore), as before update 510. The saved copy left on the device is cleared.
try { localStorage.removeItem(LS); } catch { /* */ }
let lastPick = null; // { key, label }
const remember = (p) => { lastPick = p ? { key: p.key, label: p.label } : null; };
/** The player last chosen in a search bar, if any ({ key, label }). */
export const lastPlayer = () => lastPick;

/** Players whose display label is "<name> (<id>)" for the typed name, i.e. the same name twice or more. */
export function sameNamePlayers(players, text) {
  const t = text.trim().toLowerCase();
  if (!t) return [];
  const hits = players.filter((p) => p.label.toLowerCase().startsWith(t + " (") && p.label.endsWith(")"));
  return hits.length > 1 ? hits : [];
}

export function playerPicker(labels, onPick, ids = new Map(), pinKey = null, { autoPick = true, follow = true, standalone = false } = {}) { // (update 817) follow: the header's player (standalone: a second player to add, e.g. in Compare) // (update 557) autoPick false: only a tap or Enter picks (not a typed name that happens to match)
  // pinKey (you) always sits at the top of the list, then your Watchlist's players (★, update 164), then everyone
  const fav = new Set(favoriteKeys());
  const players = [...labels.entries()].map(([key, label]) => ({ key, label, id: ids.get(key) || key.replace(/^c_/, ""), fav: fav.has(key) }))
    .sort((a, b) => (a.key === pinKey ? -1 : b.key === pinKey ? 1 : (b.fav - a.fav) || a.label.localeCompare(b.label)));
  const listId = "pp-" + Math.random().toString(36).slice(2, 7);
  const input = el("input", { type: "search", placeholder: "Type a player's name\u2026", autocomplete: "off", role: "combobox",
    "aria-autocomplete": "list", "aria-controls": listId, "aria-expanded": "false", enterkeyhint: "search" });
  const list = el("ul", { class: "pp-list", id: listId, role: "listbox", hidden: true });
  const clear = el("button", { class: "btn ghost", type: "button" }, "Clear");
  const which = el("div", { class: "which-player", hidden: true });
  let shown = [], active = -1;

  const find = (text) => {
    const t = text.trim().toLowerCase();
    return players.find((p) => p.label.toLowerCase() === t || p.id.toLowerCase() === t || p.key === t) || null;
  };
  const close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; };
  let touched = false;
  const choose = (p) => { touched = true; remember(p); if (!standalone && (!p || p.key !== pinKey)) setCurrent(p && p.key !== pinKey ? p : null); input.value = p ? p.label : ""; which.hidden = true; delete which.dataset.for; close(); onPick(p); };

  const drawList = () => {
    const t = input.value.trim().toLowerCase();
    shown = players.filter((p) => !t || p.label.toLowerCase().includes(t) || p.id.toLowerCase().includes(t)).slice(0, 50);
    mount(list, shown.length
      ? shown.map((p, i) => {
          const li = el("li", { class: "pp-item" + (i === active ? " on" : "") + (p.key === pinKey ? " me" : "") + (p.fav ? " fav" : ""), role: "option", id: `${listId}-${i}`, "aria-selected": i === active ? "true" : "false" }, p.fav ? [el("span", { class: "pp-star", "aria-label": "On your Watchlist" }, "\u2605"), p.label] : p.label);
          li.addEventListener("mousedown", (e) => e.preventDefault()); // keep focus on a computer
          li.addEventListener("click", () => choose(p)); // a real tap, so scrolling the list doesn't pick
          return li;
        })
      : el("li", { class: "pp-msg", role: "presentation" }, "No player matches that."));
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  };

  const check = () => {
    // Same name, more than one ID: make the admin pick.
    const dupes = sameNamePlayers(players, input.value);
    which.hidden = !dupes.length;
    if (dupes.length && which.dataset.for !== input.value.trim().toLowerCase()) {
      which.dataset.for = input.value.trim().toLowerCase();
      mount(which, [
        el("span", {}, `There are ${dupes.length} players named ${input.value.trim()}. Which one?`),
        ...dupes.map((d) => {
          const b = el("button", { class: "btn ghost", type: "button" }, `ID ${d.id}`);
          b.addEventListener("click", () => choose(d));
          return b;
        }),
      ]);
    }
    const p = find(input.value);
    if (autoPick && p && p.key !== lastPick?.key && !dupes.length) choose(p);
  };
  input.addEventListener("input", () => {
    if (!input.value && lastPick) { choose(null); drawList(); return; } // (update 510: the box's x, or emptied: no player)
    active = -1; drawList(); check();
    if (!which.hidden) close(); // a name two IDs share: the "Which one?" buttons take over from the list
  });
  input.addEventListener("focus", drawList);
  input.addEventListener("blur", () => setTimeout(close, 250));
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (list.hidden) drawList();
      if (!shown.length) return;
      active = (active + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length;
      list.querySelectorAll(".pp-item").forEach((li, i) => { li.classList.toggle("on", i === active); li.setAttribute("aria-selected", i === active ? "true" : "false"); });
      input.setAttribute("aria-activedescendant", `${listId}-${active}`);
      list.querySelector(".pp-item.on")?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (active >= 0 && shown[active]) choose(shown[active]);
      else if (shown.length === 1) choose(shown[0]);
    } else if (e.key === "Escape") close();
  });
  clear.addEventListener("click", () => { choose(null); input.focus(); });

  const node = el("div", { class: "player-picker" }, [
    el("label", { for: undefined }, "Player"),
    el("div", { class: "picker-row" }, [el("div", { class: "pp", style: "flex:1" }, [input, list]), clear]),
    which,
  ]);
  const restore = () => { if (lastPick && players.some((p) => p.key === lastPick.key)) choose(players.find((p) => p.key === lastPick.key)); };
  /** Pick a player by key (e.g. from the leaderboard). */
  const select = (key) => { touched = true; const p = players.find((x) => x.key === key); if (p) choose(p); };
  /** Show a player as picked without acting on it (the page is already theirs). */
  const preset = (key) => { const p = players.find((x) => x.key === key); touched = true; if (p) { remember(p); if (!standalone && p.key !== pinKey) setCurrent(p); input.value = p.label; } };
  // (update 817) one player for the whole site, picked in the header: a page's search opens on them and stays out of sight
  // (it shows only while no player is picked, or when the header's player isn't one this page has); a new pick in the
  // header switches the page to them
  if (follow && !standalone) {
    const inList = (c) => !!c && players.some((x) => x.key === c.key); // (update 829: "Me" in the header picks a page's own "Me" too)
    const sync = () => { node.hidden = inList(currentPlayer()); };
    setTimeout(() => { sync(); if (touched) return; const c = autoPlayer(); if (inList(c)) choose(players.find((x) => x.key === c.key)); }, 0);
    const off = onCurrent((c) => { if (!node.isConnected) { off(); return; } sync(); if (inList(c) && c.key !== lastPick?.key) choose(players.find((x) => x.key === c.key));
      else if (!c && (input.value || (lastPick && lastPick.key !== pinKey))) choose(null); /* (update 1194) the header's ×: the page's search cleared too, and its content with it */ });
  }
  return { node, restore, select, preset };
}
