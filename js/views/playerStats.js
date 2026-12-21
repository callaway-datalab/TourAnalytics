// Analyze → Player Stats (update 158), for coaches, caddies and analysts with more than one player: the page
// starts with just the player search; picking a player opens their stats (#/dashboard, with the search on top).
// Anyone with a single player (or a player themselves) goes straight to that player's stats.
import { el, mount, sectionNav, placeSubhead } from "../ui.js";
import { getState } from "../auth.js";
import { effectiveTeam } from "../preview.js";
import { teamPlayerSearch } from "../teamPlayerSelect.js";

export async function render(main) {
  const state = getState();
  const team = effectiveTeam(state);
  const search = team.isTeam ? teamPlayerSearch(null) : null;
  if (!search) { location.hash = team.isTeam && !Object.keys(team.teamAccess).length ? "#/team" : "#/dashboard"; return; }
  /* (update 1581) the player is picked in the top bar (its chip): the one there already, else its search opens */
  const { currentPlayer } = await import("../current.js"), c = currentPlayer();
  if (c?.key && (c.key === team.selfKey || team.teamAccess[c.key])) { location.hash = `#/view-as/${encodeURIComponent(c.key)}?label=${encodeURIComponent(c.label || c.key)}&to=/dashboard`; return; }
  const open = () => import("../palette.js").then((m) => m.openPalette("", { pick: true }));
  const b = el("button", { type: "button", class: "btn" }, "Pick a player"); b.addEventListener("click", open);
  mount(main, el("div", { class: "empty center pick-empty" }, [el("p", {}, "Pick a player in the top bar to see their stats."), b])); void open; /* (update 1586: not opened by itself: as the admin's) */
  /* (update 1586) the Stats row of pages, as on the admin's Player Stats with no one picked */
  { const rail = document.querySelector(".rail"); if (rail && !rail.querySelector(":scope > .subhead")) { const sub = sectionNav("dashboard"); sub?.classList.add("subhead"); if (sub) placeSubhead(rail, sub); } }
}
