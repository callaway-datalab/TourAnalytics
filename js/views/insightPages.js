// (update 815) What the Player Dossier, Course Fit and Practice Week pages share: who can be picked (the admin: anyone;
// a coach or caddie: their players; a player: themself), the picked player kept in the address (?player=), a section
// card, and the small number formats.
import { el } from "../ui.js";
import { getState } from "../auth.js";
import { effectiveTeam } from "../preview.js";
import { teamLabels, plainName } from "../names.js";
import { currentPlayer, setCurrent } from "../current.js";

export const sg2 = (v) => (v == null || !Number.isFinite(v) ? "—" : Math.abs(v) < 0.005 ? "0.00" : `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`);
export const sg3 = (v) => (v == null || !Number.isFinite(v) ? "—" : Math.abs(v) < 0.0005 ? "0.000" : `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(3)}`);
export const cls = (v) => (v == null ? "" : v > 0.005 ? "pos" : v < -0.005 ? "neg" : "");
export const ord = (n) => `${n}${["th", "st", "nd", "rd"][((n % 100) - 20) % 10] || ["th", "st", "nd", "rd"][n % 100] || "th"}`;

/** { self, labels: Map(key → name), favs: [keys] } for the person signed in */
export async function whoCanBePicked(previewClient) {
  const state = getState(), team = effectiveTeam(state);
  /* (update 1496) a team member's player (role) isn't them being that player: their pickers still offer all their players */
  if (previewClient?.key && !previewClient.role && !((previewClient.teamSelf || previewClient.self) && team.isTeam)) /* (update 1581: a team member's own rounds aren't them being a player) */ return { state, self: previewClient.key, labels: new Map([[previewClient.key, previewClient.label || "Player"]]), favs: [previewClient.key] };
  if (!state.isAdmin && !state.isTeam && state.profile?.clientKey) return { state, self: state.profile.clientKey, labels: new Map([[state.profile.clientKey, state.profile.name || "Me"]]), favs: [state.profile.clientKey] };
  let labels = new Map();
  /* (update 1496) the admin in someone's portal is them: only their players, their favorites, nobody else's */
  const adminAll = !!(state.isAdmin && !team.preview);
  if (adminAll) { const { adminAllClients } = await import("../store.js"); labels = new Map([...((await adminAllClients().catch(() => ({ labels: new Map() }))).labels)].map(([k, l]) => [k, plainName(l)])); }
  else labels = new Map([...teamLabels(team.teamAccess || {})].map(([k, l]) => [k, plainName(l)]));
  if (!adminAll && team.selfKey && !labels.has(team.selfKey)) labels.set(team.selfKey, plainName((team.preview ? team.name : state.profile?.name) || "Me")); /* (update 1581) their own entered rounds */
  let favs = []; try { const wl = await import("../watchlist.js"); await wl.loadWatch(true).catch(() => {}); favs = (wl.watchPrefs().players || []).filter((k) => labels.has(k) || adminAll); } catch { /* */ }
  for (const k of favs) if (!labels.has(k)) labels.set(k, k.replace(/^c_/, ""));
  return { state, self: null, labels, favs, admin: adminAll };
}
export const pickedFromHash = () => { const m = /[?&]player=([^&]+)/.exec(location.hash); return m ? decodeURIComponent(m[1]) : null; };
/** (update 816) who a page opens on: yourself, the link's ?player=, the current player (picked on any page), a favorite */
export const startKey = (who) => { const c = currentPlayer(); return who.self || pickedFromHash() || (c && (who.labels.has(c.key) || who.admin) ? c.key : null) || who.favs[0] || (!who.admin && who.labels.size === 1 ? [...who.labels.keys()][0] : null) /* (update 863: a coach or caddie with one player: them) */ || null; };
export const setPickedInHash = (k, who = null) => { if (k && !who?.self) setCurrent({ key: k, label: who?.labels.get(k) || currentPlayer()?.label }); const base = location.hash.split("?")[0], q = new URLSearchParams(location.hash.split("?")[1] || ""); if (k) q.set("player", k); else q.delete("player"); history.replaceState(null, "", `${base}${q.toString() ? `?${q}` : ""}`); };

/** the pills of the favorites, and a search over everyone (a <select> with type-ahead) */
export function playerBar(who, current, onPick) {
  if (who.self) return null;
  const favs = who.favs.filter((k) => who.labels.has(k));
  const pills = el("div", { class: "ip-pills", role: "group", "aria-label": "Favorites" }, favs.map((k) => { const on = k === current, b = el("button", { type: "button", class: `ip-pill${on ? " on" : ""}`, "aria-pressed": String(on) }, who.labels.get(k)); b.addEventListener("click", () => onPick(k)); return b; }));
  const all = [...who.labels].sort((a, b) => String(a[1]).localeCompare(String(b[1])));
  const sel = el("select", { class: "ip-sel", "aria-label": "Any player" }, [el("option", { value: "" }, "Any player…"), ...all.map(([k, l]) => el("option", { value: k }, l))]);
  if (current && !favs.includes(current)) sel.value = current;
  sel.addEventListener("change", () => { if (sel.value) onPick(sel.value); });
  return el("div", { class: "ip-bar" }, [pills, sel]);
}
export const card = (title, color, body, cls0 = "") => el("section", { class: `ip-card ${cls0}`, style: `--ipc:${color}` }, [el("p", { class: "ip-kick" }, title), ...[].concat(body)]);
export const samp = (t) => el("p", { class: "ip-samp" }, t);
/** (update 820) a pop-up over the page: a title, anything inside, × / Esc / a tap outside to close */
export function popup(title, body, kick = "") {
  document.querySelector(".ip-popwrap")?.remove();
  const close = () => { wrap.remove(); removeEventListener("keydown", esc); };
  const esc = (e) => { if (e.key === "Escape") close(); };
  const x = el("button", { type: "button", class: "ip-pop-x", "aria-label": "Close" }, "×"); x.addEventListener("click", close);
  const back = el("div", { class: "ip-pop-back" }); back.addEventListener("click", close);
  const wrap = el("div", { class: "ip ip-popwrap" }, [back, el("section", { class: "ip-pop", role: "dialog", "aria-modal": "true", "aria-label": title }, [x, kick ? el("p", { class: "ip-kick" }, kick) : null, el("h3", { class: "ip-pop-h" }, title), ...[].concat(body)])]);
  document.body.append(wrap); addEventListener("keydown", esc); x.focus();
  return close;
}
