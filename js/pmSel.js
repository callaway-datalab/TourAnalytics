// (update 1333) the pill menu (a pill that opens a list to pick from), shared by a player's stats, the Rankings page and the shot map
import { el } from "./ui.js";
export function pmSel(label, cls, options, cur, onPick) {
 const curL = (options.find(([v]) => v === cur) || options[0] || ["", ""])[1];
  const b = el("button", { type: "button", class: `pm-pill pm-sel ${cls}`, "aria-haspopup": "listbox", "aria-expanded": "false", "aria-label": `${label}: ${curL}` }, [el("span", { class: "pm-sel-t" }, curL), el("span", { class: "pm-caret", "aria-hidden": "true" }, "\u25be")]);
  let menu = null; const away = (e) => { if (menu && !menu.contains(e.target) && !b.contains(e.target)) shut(); }, esc = (e) => { if (e.key === "Escape") shut(); }, onScroll = (e) => { if (menu && !menu.contains(e.target)) shut(); };
  const shut = () => { menu?.remove(); menu = null; b.setAttribute("aria-expanded", "false"); removeEventListener("pointerdown", away, true); removeEventListener("keydown", esc, true); removeEventListener("scroll", onScroll, true); };
  b.addEventListener("click", () => { if (menu) { shut(); return; }
    menu = el("div", { class: "pm-menu bc-yrmenu", role: "listbox", "aria-label": label }, options.map(([v, l]) => { const o = el("button", { type: "button", role: "option", class: `pm-opt${v === cur ? " on" : ""}`, "aria-selected": String(v === cur) }, l);
      o.addEventListener("click", () => { shut(); if (v !== cur) onPick(v); }); return o; }));
    const r = b.getBoundingClientRect(); menu.style.top = `${Math.round(r.bottom + 6)}px`; menu.style.left = `${Math.max(8, Math.min(Math.round(r.left), innerWidth - 228))}px`; menu.style.maxHeight = `${Math.max(160, Math.round(innerHeight - r.bottom - 24))}px`;
    document.body.append(menu); b.setAttribute("aria-expanded", "true"); menu.querySelector(".pm-opt.on")?.scrollIntoView({ block: "nearest" });
    { const mw = menu.offsetWidth; if (r.left + mw > innerWidth - 8) menu.style.left = `${Math.max(8, Math.round(innerWidth - 8 - mw))}px`; } // (update 1232: a wide menu, e.g. tournament names, kept on screen)
    addEventListener("pointerdown", away, true); addEventListener("keydown", esc, true); addEventListener("scroll", onScroll, true); });
  return b;
}
