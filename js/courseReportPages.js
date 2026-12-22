/*
 * (update 1063) The course strategy report's pages, letter portrait: the cover, the course page (Historical SG/Round vs
 * Top 10, the optimal approach distribution) and a page for each pin (the maps cropped to where the hole is played, with
 * Cal's targets circled; its scoring, tee misses, up & down, what matters, and the expected shots on the hole, as Course
 * Insights shows them). Only HTML strings here (one import, itself import-free), so the layout can be checked on its own.
 */
 /* (update 1209) */
import { AGG_PRINT_CSS } from "./aggPlan.js"; // (update 1134: the game plan by hole)
export const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
export const toPar = (v) => (v == null ? "—" : v > 0 ? `+${v}` : v === 0 ? "E" : `−${Math.abs(v)}`);
export const sgn = (v, d = 2) => (v == null || !Number.isFinite(v) ? "—" : `${v > 0.0049 ? "+" : v < -0.0049 ? "−" : ""}${Math.abs(v).toFixed(d)}`);
export const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
const cls = (v) => (v == null ? "" : v > 0.005 ? "pos" : v < -0.005 ? "neg" : "");

/** a page: the brand bar, its kicker, the body */
export const pageHtml = (logo, kicker, body, c = "") => `<section class="page ${c}"><div class="brandbar">${logo ? `<img src="${logo}" alt="">` : ""}<span>Callaway Tour Analytics</span><em>${esc(kicker)}</em></div>${body}</section>`;




/** a pin's page: the maps (cropped, Cal's targets circled), the numbers beside and under them */
export function holeHtml(o) {
  const KEY = { good: "#65a30d", ok: "#d4a106", bad: "#dc2626", layup: "#9333ea" };
  /* (update 1203) the maps on their sides and stacked, each one's key beside its caption */
  const maps = o.maps.length ? o.maps.map((m) => `<figure><div class="fch"><figcaption>${m.cap}</figcaption>${m.key?.length ? `<div class="ck2">${m.key.map(([n, t]) => `<span><i style="border-color:${KEY[t] || KEY.ok}"></i>${esc(n)}</span>`).join("")}</div>` : ""}</div><div class="im"><img src="${m.url}" alt=""></div></figure>`).join("") : `<p class="muted">No hole image for this hole yet.</p>`;
  return `<div class="hh"><h2 class="h">HOLE ${o.h} · ${esc(o.pin.toUpperCase())} <small>${esc(o.sub)}</small>${o.blow ? `<span class="hblow">⚠ Blow-up hole: ${esc(o.blow)}</span>` : ""}</h2></div>
    ${o.maps.length ? `<div class="lg"><span>Birdie</span><i></i><span>Bogey</span><small>The hole score from each spot · dashed outlines: Cal’s targets</small></div>` : ""}
    <div class="maps one n${o.maps.length || 1}">${maps}</div>
    <div class="low">
      <div class="lcol">${o.scoring}${o.tee}${o.ud}${o.facts}</div>
      <div class="rcol">${o.exp}</div>
    </div>`;
}

const CS_CSS = `.stratp{display:flex;flex-direction:column;gap:10px;flex:1;min-height:0}.stratp h2.h{margin:0}
.cs-grp{display:flex;flex-direction:column;gap:6px}.cs-gh{font-size:11.5px;letter-spacing:.08em;text-transform:uppercase;color:#a07c3b;margin:0}
.cs-cards{display:grid;grid-template-columns:1fr 1fr;gap:8px}.cs-card{border:1px solid #e3e6ea;border-radius:8px;padding:7px 9px;break-inside:avoid}.cs-card.good{border-left:3px solid #2fbf71}.cs-card.bad{border-left:3px solid #e8685a}
.cs-kick{font-size:8px;letter-spacing:.1em;text-transform:uppercase;color:#6b7480;font-weight:700}.cs-card h4{font-size:11.5px;margin:1px 0 3px;text-transform:none;letter-spacing:0;color:#1b1f24}.cs-card p{font-size:9.5px;margin:0 0 2px;line-height:1.3;color:#3a424c}
.cs-hole .cs-cards{grid-template-columns:1fr 1fr 1fr}
.cs-pair{margin-top:5px}.cs-lg{display:flex;gap:10px;font-size:8.5px;color:#4a535e;align-items:center;margin-bottom:2px}.cs-lg i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:4px;vertical-align:-1px}.cs-lg i.a{background:#d4b483}.cs-lg i.b{background:#5b8def}.cs-lg small{margin-left:auto;font-size:8px}
.cs-row{display:grid;grid-template-columns:minmax(70px,34%) 1fr;gap:6px;align-items:center;font-size:9px;padding:1px 0;border-bottom:1px solid #f0f1f3}.cs-v{display:grid;grid-template-columns:1fr 34px 1fr 34px;gap:3px;align-items:center}
.cs-bar{position:relative;height:7px;background:#f3f4f6;border-radius:3px}.cs-bar::after{content:"";position:absolute;left:50%;top:-1px;bottom:-1px;width:1px;background:#9aa1a9}.cs-bar i{position:absolute;top:0;bottom:0;border-radius:3px}.cs-bar i.a{background:#d4b483}.cs-bar i.b{background:#5b8def}.cs-v em{font-style:normal;text-align:right;font-weight:700;font-size:8.5px}
.cs-stk{margin-top:5px}.cs-sh,.cs-sr{display:grid;grid-template-columns:minmax(64px,30%) 1fr 40px 42px;gap:6px;align-items:center}.cs-sh .d{font-size:7.5px;letter-spacing:.08em;text-transform:uppercase;color:#6b7480;font-weight:700;text-align:center}.cs-sr{font-size:9px;padding:2px 0;border-bottom:1px solid #f0f1f3}.cs-sbs,.cs-svs{display:grid;gap:2px}.cs-sbar{position:relative;height:6px}.cs-sbar::after{content:"";position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:#9aa1a9}.cs-sbar i{position:absolute;top:0;bottom:0;border-radius:2px}.cs-sbar i[style^="left"]{border-radius:0 2px 2px 0}.cs-sbar i[style^="right"]{border-radius:2px 0 0 2px}.cs-sbar i.a{background:#e0b85a}.cs-sbar i.b{background:#5b8def}.cs-svs em{font-style:normal;text-align:right;font-weight:700;font-size:8.5px;line-height:1.1}.cs-svs em.pos{color:#1e8a4c}.cs-svs em.neg{color:#c8372d}.cs-dp{display:inline-block;text-align:center;border-radius:4px;padding:1px 3px;font-weight:700;font-size:8.5px;color:#1b1f24!important}.cs-dp.pos{background:rgba(91,141,239,.25)!important}.cs-dp.neg{background:rgba(224,184,90,.5)!important}.cs-snote{font-size:8px!important;color:#6b7480!important;margin:3px 0 1px!important}.cs-stk .cs-lg i.a{background:#e0b85a}
.cs-agg{margin-top:6px}.cs-card.wide{grid-column:1/-1}.cs-card.warn{border-left:3px solid #ff453a;background:#fff4f3}
.cs-agg-t{width:100%;border-collapse:collapse;margin:3px 0 2px}.cs-agg-t th{font-size:7.5px;letter-spacing:.06em;text-transform:uppercase;color:#6b7480;text-align:left;padding:2px 5px;border-bottom:1.5px solid #1b1e22}.cs-agg-t td{font-size:9px;padding:1.5px 5px;border-bottom:1px solid #eef0f2}.cs-agg-t .num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}.cs-agg-t .bcol{width:42%}.cs-agg-t .dcol{width:50%;text-align:center}.cs-db{position:relative;display:block;height:11px}.cs-db i{position:absolute;top:1px;bottom:1px}.cs-db i.up{background:#2fbf71;border-radius:0 2px 2px 0}.cs-db i.dn{background:#e8685a;border-radius:2px 0 0 2px}.cs-db .z{position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:#9aa3ad}.cs-db b{position:absolute;top:50%;transform:translateY(-50%);font-size:8.5px;white-space:nowrap}.cs-agg-t .h{white-space:nowrap;font-weight:600}
.cs-agg-t .cs-bar{display:block;height:9px}.cs-agg-t .cs-bar i.up{background:#2fbf71}.cs-agg-t .cs-bar i.dn{background:#e8685a}.cs-agg-t .v{font-weight:800}.cs-agg-t .v.up{color:#1e8a4c}.cs-agg-t .v.dn{color:#c8372d}.cs-agg-t .p{color:#4a535e}.cs-agg-t small{color:#c8372d;font-weight:700;font-size:8px}
.cs-agg-t tr.blow td{background:#ffe9e7}.cs-agg-t tr.blow td:first-child{box-shadow:inset 3px 0 0 #ff453a}.cs-agg-t .warn,.cs-warn{color:#d93025;font-weight:800}.cs-warn{font-size:9px!important;margin:3px 0 0!important}
.hblow{display:inline-block;margin-left:8px;padding:1px 7px;border-radius:5px;background:#ffe9e7;color:#c8372d;font-size:10px;font-weight:800;letter-spacing:0;vertical-align:2px}
.cs-none{font-size:10px;color:#6b7480;margin:0}
${AGG_PRINT_CSS}`;
export const CSS = `@page{size:letter portrait;margin:0}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
@media print{.page{height:10.99in;overflow:hidden;padding:0.35in!important}}
body{font:12px/1.4 -apple-system,"Segoe UI",Inter,Roboto,sans-serif;color:#1b1f24;margin:0;background:#fff}
.page{page-break-after:always;break-after:page;padding:4px 2px;position:relative;overflow:hidden;display:flex;flex-direction:column}.page:last-child{page-break-after:auto;break-after:auto}
@media screen{body{background:#eef1f5}.page{background:#fff;width:8.5in;height:11in;margin:16px auto;padding:0.35in;box-shadow:0 2px 10px rgba(0,0,0,.12)}}
.brandbar{display:flex;align-items:center;gap:10px;background:#111418;color:#fff;border-radius:6px;padding:5px 12px;margin:0 0 10px;flex:0 0 auto}.brandbar img{height:22px;width:auto}.brandbar span{font-size:10.5px;font-weight:700;letter-spacing:.18em;text-transform:uppercase}.brandbar em{margin-left:auto;font-style:normal;font-size:9px;letter-spacing:.08em;text-transform:uppercase;color:#b9c0c8}
h1{font-size:30px;margin:2px 0 4px;letter-spacing:-.01em}h2.h{font-size:18px;margin:0 0 8px;letter-spacing:.04em}h2 small,h3 small{font-weight:400;color:#6b7480;font-size:10.5px;letter-spacing:0;margin-left:6px;text-transform:none}
h3{font-size:11px;margin:0 0 5px;letter-spacing:.06em;color:#4a535e}h4{font-size:10px;margin:0 0 4px;letter-spacing:.08em;text-transform:uppercase;color:#6b7480}
.muted{color:#6b7480}small{font-size:9.5px;color:#6b7480}.small{font-size:10px}.pos{color:#1e8a4c}.neg{color:#c8372d}
/* the cover */
.cover{display:flex;flex-direction:column;flex:1;gap:20px;min-height:0}.cover .foot{margin-top:auto}.cover h3{font-size:12.5px;margin:0 0 7px}
.cover .ck{font-size:10.5px;letter-spacing:.24em;color:#a07c3b;font-weight:800}.cover h1{font-size:30px;text-transform:uppercase;letter-spacing:.02em;margin:2px 0 3px}.cev{font-size:12.5px;color:#4a535e}
.scores{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.sc{border:1px solid #e3e6ea;border-radius:10px;padding:10px 12px;text-align:center}.cover .sc{padding:14px 12px}.cover .sc b{font-size:40px}.sc span{display:block;font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:#6b7480;font-weight:700}.sc b{font-size:32px;line-height:1.1}.sc small{display:block;font-size:9.5px}
.strip{display:grid;grid-template-columns:repeat(6,1fr);gap:7px}.strip .t{border-radius:9px;padding:9px 11px;display:flex;flex-direction:column;line-height:1.2}.strip b{font-size:24px}.strip span,.strip i{font-size:10px;color:#4a535e;font-style:normal}.strip em{font-style:normal;font-weight:700;font-size:17px;margin:2px 0}
.plan{display:grid;grid-template-columns:1fr 1fr;gap:16px 18px}.cards3{display:grid;grid-template-columns:repeat(3,1fr);gap:7px}.bc{border:1px solid #e3e6ea;border-radius:8px;padding:9px 9px;display:flex;flex-direction:column;line-height:1.15}.blk.pos .bc{background:#eef6ff;border-color:#cfe3fb}.blk.neg .bc{background:#fff1ef;border-color:#f6d3cd}.bc span{font-size:7.5px;letter-spacing:.06em;color:#6b7480}.bc b{font-size:28px;font-weight:800}.bc em{font-style:normal;font-size:10.5px}.bc em strong{font-size:14px}.bc small{font-size:9px;line-height:1.25}
.foot{font-size:9px;margin:0}
/* the course page */
.coursep{display:flex;flex-direction:column;gap:16px;flex:1;min-height:0}.sec2{border:1px solid #e3e6ea;border-radius:10px;padding:10px 12px}
.vpair{display:grid;grid-template-columns:1fr 1fr;gap:22px}.vcol .vr>span{white-space:nowrap}.vcol .vr{display:grid;grid-template-columns:var(--lw,64px) 1fr 44px;gap:8px;align-items:center;font-size:11px;padding:2.5px 0;border-bottom:1px solid #f0f1f3}
.vr i{height:9px;background:#f1f3f5;border-radius:5px;overflow:hidden;display:block}.vr i b{display:block;height:100%;border-radius:5px}.vr b.neg{background:#e8685a}.vr b.pos{background:#2fbf71}.vr em{font-style:normal;text-align:right;font-weight:700}
.ad{display:grid;grid-template-columns:22px 1fr;grid-template-rows:2.6in auto auto;column-gap:6px;margin-top:6px}.ad-y{grid-row:1;writing-mode:vertical-rl;transform:rotate(180deg);font-size:9px;color:#6b7480;text-align:center}
.ad-plot{position:relative;grid-row:1;grid-column:2;margin-left:28px}.ad-g{position:absolute;left:0;right:0;border-top:1px dashed #e3e6ea}.ad-g span{position:absolute;left:-30px;top:-7px;font-size:8.5px;color:#6b7480;width:26px;text-align:right}
.ad-bars{position:absolute;inset:0;display:grid;grid-template-columns:repeat(9,1fr);gap:10px}.ad-b{position:relative}.ad-b i{position:absolute;left:0;right:0;bottom:0;background:#d4b483;border-radius:4px 4px 0 0}.ad-b.top i{background:#a07c3b}.ad-b b{position:absolute;left:0;right:0;text-align:center;font-size:9.5px}.ad-b s{position:absolute;left:-4px;right:-4px;height:0;border-top:2px dashed #4a535e}.ad-b s.me{border-top-color:#1f6feb}
.ad-x{grid-column:2;margin-left:28px;display:grid;grid-template-columns:repeat(9,1fr);gap:10px;font-size:9px;text-align:center;color:#4a535e;padding-top:3px}.ad-xl{grid-column:2;text-align:center;font-size:9px;color:#6b7480;margin-left:28px}
.ad-key{display:flex;flex-wrap:wrap;align-items:center;gap:4px 18px;font-size:9.5px;line-height:12px;color:#4a535e;margin-top:6px}.ad-key span{display:inline-flex;align-items:center}.ad-key i{display:inline-block;width:18px;height:0;margin-right:6px;flex:0 0 auto}.ad-key i.bar{border-top:3px solid #d4b483}.ad-key i.avg{border-top:2px dashed #4a535e}.ad-key i.avg.me{border-top-color:#1f6feb}.ad-read{font-size:10.5px;margin:4px 0 0}
/* a pin's page */
.hh h2{margin:0 0 6px}.maps{display:grid;gap:10px;flex:0 0 auto;margin-bottom:8px}.maps.two{grid-template-columns:1fr 1fr}
.maps figure{margin:0;display:flex;flex-direction:column;min-width:0}.maps figcaption{font-size:9.5px;font-weight:800;letter-spacing:.08em;color:#4a535e;margin:0 0 3px}
.maps .im{display:flex;justify-content:center;align-items:flex-start}.maps img{display:block;max-width:100%;width:auto;height:auto;border-radius:6px}
.maps.two img{max-height:4.4in}.maps.one.n1 img{max-height:4.4in}.maps.one.n2 img{max-height:2.55in}.maps.one.n2{gap:8px}
.fch{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin:0 0 3px}.fch figcaption{margin:0!important}.fch .ck2{margin:0;justify-content:flex-end}
.ck2{display:flex;flex-wrap:wrap;gap:2px 10px;font-size:8.5px;color:#4a535e;margin-top:3px;justify-content:center}.ck2 i{display:inline-block;width:11px;height:11px;border-radius:50%;border:2px dashed;margin-right:4px;vertical-align:-2px}
.lg{display:flex;align-items:center;gap:6px;font-size:9px;margin:0 0 6px}.lg i{width:110px;height:7px;border-radius:4px;background:linear-gradient(90deg,#2166ac,#92c5de,#f7f7f7,#f4a582,#b2182b);display:inline-block}.lg small{margin-left:8px}
.low{display:grid;grid-template-columns:2.85in 1fr;gap:14px;flex:1;min-height:0;margin-top:12px}.lcol{display:flex;flex-direction:column;gap:9px;min-height:0}.lcol .sec h3,.rcol .sec h3{margin:0 0 4px}.rcol{display:flex;flex-direction:column;gap:10px;min-height:0}
.mix{display:grid;grid-template-columns:50px 1fr 36px;gap:6px;align-items:center;margin:2px 0}.mix span{font-weight:700;font-size:10.5px;line-height:1.05}.mix span small{display:block;font-weight:400;font-size:8px}.mix i{display:flex;height:14px;border-radius:4px;overflow:hidden;background:#f1f3f5}.mix i b{display:flex;align-items:center;justify-content:center;font-size:8px;color:#111}.mix em{font-style:normal;font-weight:800;text-align:right;font-size:11px}
.tee{display:grid;grid-template-columns:repeat(3,1fr);gap:5px}.tee div{border:1px solid #e3e6ea;border-radius:6px;padding:3px 5px;text-align:center}.tee span{display:block;font-size:8.5px;color:#6b7480}.tee b{font-size:13px}.tee .worse{background:#fff1ef;border-color:#e8685a}.tee .worse b{color:#c8372d}
.ud{display:grid;grid-template-columns:repeat(3,1fr);gap:4px}.u{border:1px solid #e3e6ea;border-radius:6px;padding:3px 3px;text-align:center;line-height:1.1}.u span{display:block;font-size:7.5px;text-transform:uppercase;letter-spacing:.03em;color:#6b7480}.u b{font-size:13px}.u small{display:block;font-size:7.5px}.u.good b{color:#1e8a4c}.u.mid b{color:#c27c00}.u.bad b{color:#c8372d}.u.gr{display:flex;align-items:center;justify-content:center;border:0}.u em{display:block;font-style:normal;font-size:7.5px;line-height:1.2;color:#4a535e;white-space:nowrap}.u em small{display:inline;font-size:7px}.u em.few,.u.few b{font-style:italic;opacity:.8}.u.gr i{width:30px;height:20px;border-radius:50%;background:radial-gradient(circle at 45% 40%,#7fcf6a,#3e8e3a);display:block}
ul.facts{margin:0;padding-left:14px}ul.facts li{font-size:10px;margin:1px 0}
table.ex{width:100%;border-collapse:collapse}table.ex th{font-size:8.5px;text-transform:uppercase;letter-spacing:.05em;color:#6b7480;text-align:left;padding:3px 4px;border-bottom:1.5px solid #1b1e22;font-weight:700}table.ex td{font-size:10px;padding:1px 4px;border-bottom:1px solid #eef0f2;white-space:nowrap}table.ex .c{text-align:center}table.ex .n{text-align:right}table.ex tr.hl td{font-style:italic;color:#4a535e}
.pb{position:relative;height:13px;background:#f4f5f7;border-radius:3px;overflow:hidden}.pb i{position:absolute;left:0;top:0;bottom:0}.pb b{position:relative;font-size:9px;line-height:13px;display:block;text-align:center}.to{display:inline-block;min-width:38px;text-align:right;padding:0 5px;border-radius:4px;font-weight:700}
/* course history (a player) */
.hist{display:flex;flex-direction:column;flex:1;gap:14px;min-height:0}.hist h2.h{margin:0}.hist h3{font-size:11.5px;margin:0 0 6px}.hist h3 small{font-weight:500}
.scores.s6{grid-template-columns:repeat(3,1fr);gap:10px}.scores.s6 .sc{padding:8px 12px}.scores.s6 .sc b{font-size:26px}.scores.s6 .sc small{font-size:9px;color:#6b7480;line-height:1.25}
.hrow{display:grid;grid-template-columns:1fr;gap:14px}.hrow.r2{grid-template-columns:1fr 1fr}
.hist table{width:100%;border-collapse:collapse;margin:0}.hist th{font-size:9px;text-transform:uppercase;letter-spacing:.06em;color:#6b7480;text-align:left;padding:4px 6px;border-bottom:1.5px solid #1b1e22}.hist td{font-size:11.5px;padding:5px 6px;border-bottom:1px solid #e6e8eb}.hist .n{text-align:right}
.hcat{display:flex;flex-direction:column;gap:2px}.hk,.hc{display:grid;grid-template-columns:120px 1fr 92px 58px;gap:10px;align-items:center}.hk{font-size:9px;color:#6b7480;text-transform:uppercase;letter-spacing:.06em;padding-bottom:4px;border-bottom:1.5px solid #1b1e22}.hk .hlg{display:inline-flex;align-items:center;gap:4px;margin-right:10px}.hk .hlg i{width:10px;height:10px;border-radius:2px;display:inline-block}
.hc{padding:6px 0;border-bottom:1px solid #e6e8eb}.hc .l{font-size:12px;font-weight:600}.hc.tot .l{font-weight:800}.hc .v{display:flex;flex-direction:column;align-items:flex-end;font-size:12px;line-height:1.25}.hc .v em{font-style:normal;font-size:10.5px}.hc .n{text-align:right}.hc .n b{font-size:13px}
.bars{display:flex;flex-direction:column;gap:3px}.hb{position:relative;height:9px;background:#f1f2f4;border-radius:3px}.hb::after{content:"";position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:#9aa1a9}.hb i{position:absolute;top:0;bottom:0;border-radius:3px}.hb i[style^="left"]{border-radius:0 3px 3px 0}.hb i[style^="right"]{border-radius:3px 0 0 3px}
i.here{background:#a07c3b}i.else{background:#b9bec5}
.bar{position:sticky;top:0;background:#1b1f24;color:#fff;padding:8px 14px;display:flex;gap:10px;align-items:center;font-size:12px;z-index:2}.bar button{font:inherit;padding:5px 12px;border-radius:6px;border:0;background:#fff;color:#1b1f24;font-weight:600;cursor:pointer}@media print{.bar{display:none}}
${CS_CSS}`;

/** the whole document */
export const shell = (title, pages) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS}${CSS2}</style></head><body>
<div class="bar"><span>${esc(title)} · ${pages.length} pages</span><button id="pdfBtn" type="button">Save PDF</button><button id="closeBtn" type="button">Close</button></div>
${pages.join("\n")}</body></html>`;

/* ---------------- (update 1200) the report redesigned like Course Insights ---------------- */
const MIXC = { e: "#1f8a4c", b: "#4cd473", p: "#cfd4da", g: "#f0956a", d: "#e5483b" };
const GCOL = { att: "#1e8a4c", mid: "#8a6a2f", hold: "#c8372d" };
const pct = (v) => `${Math.round(v * 100)}%`;
/** a scoring-mix bar: eagle+, birdie, par, bogey, double+ (shares 0-1) */
export const mixBar = (e, b, g, d2 = 0) => { const par = Math.max(0, 1 - b - g), /* (update 1289: b is birdie+) */ w = (v) => `${(Math.max(0, v) * 100).toFixed(1)}%`;
  return `<span class="mb"><i style="width:${w(e)};background:${MIXC.e}"></i><i style="width:${w(b - e)};background:${MIXC.b}"></i><i style="width:${w(par)};background:${MIXC.p}"></i><i style="width:${w(g - d2)};background:${MIXC.g}"></i><i style="width:${w(d2)};background:${MIXC.d}"></i></span>`; };
const mixKey = `<div class="mkey">${[["e", "Eagle+"], ["b", "Birdie"], ["p", "Par"], ["g", "Bogey"], ["d", "Double+"]].map(([k, l]) => `<span><i style="background:${MIXC[k]}"></i>${l}</span>`).join("")}</div>`;
const vsCol = (title, list) => { const mx = Math.max(0.01, ...list.map((x) => Math.abs(x.v)));
  const lw = Math.max(5, ...list.map((x) => String(x.k).length)); /* (update 1483) one label column for every row, as wide as the longest label: every bar starts after it */
  return `<div class="vcol" style="--lw:${lw + 1}ch"><h4>${title}</h4>${list.length ? [...list].sort((a, b) => a.v - b.v).map((x) => `<div class="vr"><span>${esc(x.k)}</span><i><b class="${x.v < 0 ? "neg" : "pos"}" style="width:${((Math.abs(x.v) / mx) * 100).toFixed(1)}%"></b></i><em class="${cls(x.v)}">${sgn(x.v)}</em></div>`).join("") : `<p class="muted small">None</p>`}</div>`; };

/** the cover: scores to beat, where the scoring is (par 3s, 4s, 5s), against the Top 10 here */
export function cover2(o) {
  const P = o.par, rd = (v) => { const x = v / 4; return Math.abs(x) < 0.05 ? "E" : `${x > 0 ? "+" : "−"}${Math.abs(x).toFixed(1)}`; };
  return `<div class="cover cv2">
    <div class="chead"><div class="ck">COURSE STRATEGY REPORT</div><h1>${esc(o.course)}</h1><div class="cev">${o.sub}</div></div>
    <div class="blk2"><div class="k2">SCORES TO BEAT</div><div class="scores"${o.scores.length < 4 ? ` style="grid-template-columns:repeat(${o.scores.length},calc((100% - 30px) / 4));justify-content:center"` : ""}>${o.scores.map(([l, v, c]) => `<div class="sc"><span>${l}</span><b style="color:${c}">${toPar(v)}</b><small>${rd(v)} a round</small></div>`).join("")}</div>
      <p class="n2">To par for the week · the average of ${o.nEv} ${o.nEv === 1 ? "event" : "events"} here</p></div>
    ${P ? `<div class="blk2"><div class="k2">WHERE THE SCORING IS</div><h2 class="t2">${esc(P.title)}</h2>
      <div class="par3" style="grid-template-columns:repeat(${P.rows.length},1fr)">${P.rows.map((r) => `<div class="pt"><span>Par ${r.pp}s · ${r.n}</span><b class="${cls(-r.toPar)}">${sgn(r.toPar)}</b>${mixBar(r.e, r.b, r.g, r.d2)}<small>${pct(r.b)} birdie+ · ${pct(r.g)} bogey+</small></div>`).join("")}</div>
      ${mixKey}<p class="n2">The field’s strokes to par a round across each type of hole · the course: ${sgn(P.total)} a round</p></div>` : ""}
    ${o.vs ? `<div class="blk2 grow"><div class="k2">AGAINST THE TOP 10 HERE <small>${esc(o.vs.sub)}</small></div><div class="vpair">${vsCol("Holes", o.vs.holes)}${vsCol("Skills", o.vs.skills)}</div>
      <p class="n2">Strokes a round against the Top 10 here · red: losing, green: gaining</p></div>` : ""}
  </div>`;
}

/** hole by hole: each hole's group, scoring, call and chips */
export function holes2(o) {
  const C = o.C, groups = [["att", "Attack", "birdie+ beats bogey+ by 10+"], ["mid", "Play it straight", "within 10 either way"], ["hold", "Hold back", "bogey+ beats birdie+ by 10+"]];
  const av = (s) => (s?.n ? s.sum / s.n : null);
  const rows = groups.map(([g, name, what]) => { const xs = C.holes.filter((x) => x.grp === g).sort((a, b) => b.f - a.f); if (!xs.length) return "";
    return `<div class="gh" style="color:${GCOL[g]}">${name} <span>${xs.length} ${xs.length === 1 ? "hole" : "holes"} · ${what}</span></div>${xs.map((x) => {
      const chips = (x.chips || []).map(([l, v, c]) => `<span class="chip">${esc(l)} <b class="${c}">${esc(v)}</b></span>`); /* (update 1200: the fairway, the green, going for it) */
      const me = o.who ? av(x.me) : null;
      return `<div class="hr${x.blow ? " blow" : ""}" style="border-left-color:${GCOL[g]}"><div class="hn"><b>${x.h}</b><small>Par ${x.par}${x.yds ? ` · ${x.yds}` : ""}</small></div>
        <div class="hm">${mixBar(x.e, x.b, x.g, x.d2)}<small>Field ${sgn(x.avg)}${o.who ? ` · ${esc(o.who)} ${me == null ? "—" : sgn(me)}` : ""}</small></div>
        <div class="hc2"><b>${esc(x.call.t)}</b>${x.call.vt ? `<span> · ${esc(x.call.vt)}</span>` : ""}<div class="chips">${chips.join("")}</div></div>
        <strong style="color:${GCOL[g]}">${x.f >= 0 ? "+" : "−"}${Math.round(Math.abs(x.f) * 100)}%</strong></div>`; }).join("")}`; }).join("");
  return `<div class="holes2"><h2 class="h">HOLE BY HOLE <small>${esc(o.course)}</small></h2><h2 class="t2">${esc(C.title)}</h2>
    <div class="hkey">${mixKey}<span class="n2">Number: birdie+ % minus bogey+ %, the field’s · to par a play: the field${o.who ? ` and ${esc(o.who)}` : ""}</span></div>${rows}</div>`;
}


/** where shots 2, 3 and 4 were played from on a hole (the field's, or a player's own): { n, 2: { bucket: count }, ... } */
export function shotsHtml(src, par, who, rowsOrder, where = "the hole") {
  if (!src?.n) return `<div class="sec exp"><h3>WHERE THE SHOTS WERE PLAYED FROM</h3><p class="muted small">Shows once this course’s maps are rebuilt (Upload Data › Strategy Maps › Rebuild maps).</p></div>`;
  const cols = []; for (let k = 2; k <= Math.min(4, par); k++) cols.push(k);
  const ORD = { 2: "2nd", 3: "3rd", 4: "4th" }, v = (k, b) => (src[k]?.[b] || 0) / src.n;
  const rows = rowsOrder.filter((b) => cols.some((k) => v(k, b) >= 0.005)); /* (update 1299: every row; bars from 5%) */
  return `<div class="sec exp"><h3>WHERE THE SHOTS WERE PLAYED FROM <small>${esc(who)} · ${src.n.toLocaleString()} rounds, ${esc(where)}</small></h3>
    <table class="ex"><thead><tr><th>From</th>${cols.map((k) => `<th class="c">${ORD[k]} shot</th>`).join("")}</tr></thead><tbody>
    ${rows.map((b) => `<tr${b === "Holed" ? ' class="hl"' : ""}><td>${b === "Holed" ? "Holed already" : esc(b.replace("-", "–"))}</td>${cols.map((k) => { const x = v(k, b); return x < 0.005 ? `<td class="c z">·</td>` : `<td class="c"><div class="pb"><i style="width:${Math.min(100, x * 100).toFixed(1)}%;background:#d4b483"></i><b>${x < 0.01 ? "<1%" : pct(x)}</b></div></td>`; }).join("")}</tr>`).join("")}
    </tbody></table></div>`;
}
export const CSS2 = `
.k2{font-size:10px;letter-spacing:.14em;color:#a07c3b;font-weight:800;margin:0 0 6px}.k2 small{letter-spacing:0;font-weight:400;margin-left:6px}
.t2{font-size:17px;margin:0 0 8px;letter-spacing:0;text-transform:none}.n2{font-size:9.5px;color:#6b7480;margin:5px 0 0}
.blk2{border-top:3px solid #c9a25c;background:#fafafa;padding:10px 12px 11px}.blk2.grow{flex:1;min-height:0}
.cv2{gap:12px}.cv2 .scores .sc{background:#fff}
.mb{display:flex;height:10px;border-radius:2px;overflow:hidden;background:#eceef1}.mb i{display:block;height:100%}
.mkey{display:flex;gap:12px;font-size:9px;color:#4a535e;margin-top:6px}.mkey i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:4px;vertical-align:-1px}
.par3{display:grid;gap:10px}.pt{background:#fff;border:1px solid #e3e6ea;border-radius:8px;padding:8px 10px;display:flex;flex-direction:column;gap:4px}.pt span{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#6b7480}.pt b{font-size:24px;line-height:1.05}.pt small{font-size:9px}
.holes2{display:flex;flex-direction:column;flex:1;min-height:0}.holes2 h2.h{margin:0 0 2px}.hkey{display:flex;align-items:center;gap:14px;margin:0 0 4px}.hkey .mkey{margin:0}.hkey .n2{margin:0}
.gh{font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;margin:7px 0 3px;border-bottom:1.5px solid currentColor;padding-bottom:2px}.gh span{font-weight:400;letter-spacing:0;text-transform:none;color:#6b7480;font-size:9.5px;margin-left:6px}
.hr{display:grid;grid-template-columns:62px 150px 1fr 38px;gap:10px;align-items:center;padding:4px 6px;border-left:3px solid;border-bottom:1px solid #eef0f2;break-inside:avoid}.hr.blow{background:#fff4f3}
.hn b{font-size:17px;display:block;line-height:1}.hn small{font-size:8.5px}.hm small{display:block;font-size:8.5px;margin-top:2px;color:#4a535e}
.hc2{font-size:10.5px;line-height:1.25}.hc2 span{color:#4a535e}.chips{display:flex;flex-wrap:wrap;gap:3px;margin-top:2px}.chip{font-size:8.5px;border:1px solid #e3e6ea;border-radius:9px;padding:0 6px;background:#fff;color:#4a535e}.chip.warn{border-color:#e8685a;color:#c8372d;background:#fff1ef}
.hr strong{font-size:15px;text-align:right}
.strat2{display:flex;flex-direction:column;gap:12px;flex:1;min-height:0}.strat2 h2.h{margin:0}.foot2{margin-top:auto}
.sscore{display:grid;grid-template-columns:1.3in 1fr;gap:18px;align-items:center;margin-bottom:8px}.ring{position:relative;width:1.3in;height:1.3in}.ring svg{width:100%;height:100%}.ring b{position:absolute;left:0;right:0;top:32%;text-align:center;font-size:30px;line-height:1}.ring small{position:absolute;left:0;right:0;top:60%;text-align:center}
.srk>b{font-size:16px;display:block}.srk>span{font-size:10px;color:#4a535e}.gaps{margin-top:8px}.gap{display:flex;justify-content:space-between;font-size:10.5px;padding:2px 0;border-bottom:1px solid #eef0f2}
.sch{width:100%;height:auto;display:block}.skey{display:flex;gap:14px;align-items:center;font-size:9.5px;color:#4a535e}.skey i{display:inline-block;width:16px;margin-right:5px;vertical-align:2px}.skey i.op{height:9px;background:#d4b483;border-radius:2px;vertical-align:-1px}.skey i.ap{border-top:3px solid #1f6feb}.skey .n2{margin:0 0 0 auto}
.lst{display:grid;grid-template-columns:1fr 1fr;column-gap:22px}.lr{display:grid;grid-template-columns:22px 1fr auto 30px;gap:6px;font-size:10.5px;padding:2px 0;border-bottom:1px solid #eef0f2;align-items:center}.lr b{text-align:right}.lr.me{background:#fff8e6;font-weight:700}.dots{grid-column:1/-1;text-align:center;color:#9aa1a9;font-size:9px}
table.ex td.z{color:#c0c5cb}
.hg{margin-top:10px}.hgr .strip{position:relative;display:block;height:12px;margin:3px 0}.hgr .strip:before{content:"";position:absolute;left:0;right:0;top:5px;height:2px;background:#e3e6ea}.hgr .strip .z{position:absolute;top:1px;bottom:1px;border-radius:3px;background:#dcefe2}.hgr .strip .c{position:absolute;left:50%;top:0;bottom:0;width:2px;margin-left:-1px;background:#15803d}.hgr .strip .d{position:absolute;top:2px;width:8px;height:8px;margin-left:-4px;border-radius:50%;background:#8a5a00;border:1px solid #fff;box-sizing:border-box}.hgr .strip .d.on{background:#15803d}.gap small{font-weight:400;color:#6b7480}.hgr{display:grid;grid-template-columns:52px 1fr auto;gap:10px;align-items:center;padding:4px 0;border-bottom:1px solid #eef0f2;font-size:10.5px}.hgr>b{font-size:17px;line-height:1}.hgr>b small,.hgr span small,.hgr strong small{display:block;font-size:8.5px;font-weight:400;color:#6b7480}.hgr strong{text-align:right;font-size:13px;color:#8a6a2f}
.call2{font-size:11.5px;margin:0 0 4px}.call2 span{color:#4a535e;font-weight:400}
.mixlg{display:flex;flex-wrap:wrap;align-items:center;gap:3px 9px;margin:0 0 4px;font-size:8.5px;color:#4a535e}.mixlg span{display:inline-flex;align-items:center;gap:3px}.mixlg i{width:9px;height:9px;border-radius:2px;display:inline-block}.mixlg small{margin-left:auto;font-size:8px;color:#7a828c}
.rcol>.sec:only-child{flex:1;display:flex;flex-direction:column;min-height:0}.rcol>.sec:only-child>table{flex:1;height:100%}`;
