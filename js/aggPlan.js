// (update 1134) The game plan by hole (option G): every hole in one of three groups by the field's aggressiveness index
// (birdie or better % minus bogey or worse %): Attack (+10 or more), Play it straight (within 10), Hold back (−10 or less),
// most attackable first; each hole with its scoring mix as one bar (birdie or better, par, bogey, double or worse when known)
// and its index. As an HTML string, so Home, Course Prep and the course report (on screen and printed) all share it.
// rows: [{ h, par, b, g, d2?, blow? }], b / g / d2 as shares (0.25 = 25%)
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const ix = (v) => `${v >= 0 ? "+" : "−"}${Math.round(Math.abs(v) * 100)}%`; /* (update 1364: a %) */
export const AGG_GROUPS = [["att", "Attack", "birdie+ beats bogey+ by 10% or more", (f) => f >= 0.1], ["mid", "Play it straight", "within 10% either way", (f) => f > -0.1 && f < 0.1], ["hold", "Hold back", "bogey+ beats birdie+ by 10% or more", (f) => f <= -0.1]];
/** red → amber → green by the index, against the biggest on the course */
const colOf = (mx) => (v) => { const t = Math.max(-1, Math.min(1, v / (mx || 1))), mix = (a, b, u) => a.map((x, i) => Math.round(x + (b[i] - x) * u)), R = [255, 69, 58], Y = [232, 184, 80], G = [48, 209, 88]; return `rgb(${(t < 0 ? mix(Y, R, -t) : mix(Y, G, t)).join(",")})`; };
const pc1 = (v) => { const x = Math.max(0, v) * 100; return x > 0 && x < 1 ? "<1%" : `${Math.round(x)}%`; };
const tipOf = (o) => { const e = Number.isFinite(o.e) ? Math.min(o.e, o.b) : 0, d2 = Number.isFinite(o.d2) ? Math.min(o.d2, o.g) : 0; return [e > 0 ? `Eagle+ ${pc1(e)}` : null, `Birdie ${pc1(o.b - e)}`, `Par ${pc1(1 - o.b - o.g)}`, d2 > 0 ? `Bogey ${pc1(o.g - d2)}` : `Bogey+ ${pc1(o.g)}`, d2 > 0 ? `Double+ ${pc1(d2)}` : null].filter(Boolean).join(" · "); };
export function aggPlanHTML(rows0, { kick = "", tap = false } = {}) { /* (update 1144: no "Game plan" heading) */
  const rows = (rows0 || []).filter((o) => o && Number.isFinite(o.b) && Number.isFinite(o.g)).map((o) => ({ ...o, f: o.b - o.g }));
  if (!rows.length) return "";
  const col = colOf(Math.max(0.05, ...rows.map((o) => Math.abs(o.f)))), dbl = rows.some((o) => Number.isFinite(o.d2)), pct = (v) => `${(Math.max(0, v) * 100).toFixed(2)}%`;
  /* (update 1144) birdie+ split into birdies and eagles or better (a darker green), where the data counts eagles */
  const eg = rows.some((o) => Number.isFinite(o.e)), eOf = (o) => (eg && Number.isFinite(o.e) ? Math.min(o.e, o.b) : 0);
  const bar = (o) => { const d2 = dbl && Number.isFinite(o.d2) ? Math.min(o.d2, o.g) : 0, par = Math.max(0, 1 - o.b - o.g), e = eOf(o);
    return `<span class="agp-mb" aria-hidden="true">${e ? `<i class="e" style="width:${pct(e)}"></i>` : ""}<i class="b" style="width:${pct(o.b - e)}"></i><i class="p" style="width:${pct(par)}"></i><i class="g" style="width:${pct(o.g - d2)}"></i>${d2 ? `<i class="d" style="width:${pct(d2)}"></i>` : ""}</span>`; };
  const row = (o) => `<div class="agp-row${o.blow ? " blow" : ""}" data-h="${esc(o.h)}" style="--c:${col(o.f)}"${tap ? ' role="button" tabindex="0"' : ""} title="No. ${esc(o.h)}: ${esc(tipOf(o))}" /* (update 1368: every score's share) */><span class="agp-h">No. ${esc(o.h)} <small>P${esc(o.par)}</small>${o.blow ? ' <b class="agp-w">⚠</b>' : ""}</span>${bar(o)}<span class="agp-n ${o.f >= 0.005 ? "up" : o.f <= -0.005 ? "dn" : ""}">${ix(o.f)}</span></div>`;
  const groups = AGG_GROUPS.map(([id, name, what, test]) => ({ id, name, what, xs: rows.filter((o) => test(o.f)).sort((a, b) => b.f - a.f) })).filter((g) => g.xs.length);
  const lg = `<div class="agp-lg">${eg ? '<span><i class="e"></i>Eagle+</span><span><i class="b"></i>Birdie</span>' : '<span><i class="b"></i>Birdie+</span>'}<span><i class="p"></i>Par</span><span><i class="g"></i>${dbl ? "Bogey" : "Bogey+"}</span>${dbl ? '<span><i class="d"></i>Double+</span>' : ""}</div>`;
  return `<div class="agp">${kick ? `<div class="agp-kick">${esc(kick)}</div>` : ""}${lg}${groups.map((g) => `<div class="agp-g ${g.id}"><p class="agp-gh">${esc(g.name)} <span>${g.xs.length} ${g.xs.length === 1 ? "hole" : "holes"} · ${esc(g.what)}</span></p>${g.xs.map(row).join("")}</div>`).join("")}<p class="agp-note">The number: the aggressiveness index (birdie+ % minus bogey+ %).${rows.some((o) => o.blow) ? " ⚠ blow-up hole: 6% or more double bogey or worse." : ""}${tap ? " Tap a hole for its numbers." : ""}</p></div>`;
}
/** the printed report's styles (white paper) */
export const AGG_PRINT_CSS = `.agp-kick{font-size:8px;letter-spacing:.1em;text-transform:uppercase;color:#6b7480;font-weight:700;margin:0 0 3px}
.agp-lg{display:flex;gap:10px;font-size:8px;color:#4a535e;margin:0 0 3px}.agp-lg i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:3px;vertical-align:-1px}
.agp-gh{font-size:9px;font-weight:900;letter-spacing:.08em;text-transform:uppercase;margin:4px 0 1px}.agp-gh span{font-weight:600;letter-spacing:0;text-transform:none;color:#6b7480;margin-left:5px}
.agp-g.att .agp-gh{color:#1e8a4c}.agp-g.mid .agp-gh{color:#a07c3b}.agp-g.hold .agp-gh{color:#c8372d}
.agp-row{display:grid;grid-template-columns:58px 1fr 36px;gap:6px;align-items:center;font-size:9px;padding:1px 0 1px 5px;border-left:3px solid var(--c)}
.agp-h{font-weight:800;white-space:nowrap}.agp-h small{color:#6b7480;font-weight:600}.agp-w{color:#d93025}
.agp-mb{display:flex;height:8px;border-radius:2px;overflow:hidden;background:#eef0f2}.agp-mb i{display:block;height:100%}
.agp-mb .b,.agp-lg .b{background:#2fbf71}.agp-mb .e,.agp-lg .e{background:#0f6b38}.agp-mb .p,.agp-lg .p{background:#cfd4da}.agp-mb .g,.agp-lg .g{background:#f0a07a}.agp-mb .d,.agp-lg .d{background:#d93025}
.agp-n{font-weight:900;text-align:right;font-variant-numeric:tabular-nums}.agp-n.up{color:#1e8a4c}.agp-n.dn{color:#c8372d}
.agp-note{font-size:8.5px!important;color:#6b7480!important;margin:4px 0 0!important}`;
