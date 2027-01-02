// (update 1619) Compare → "PDF report": the results screen on light pages, the same pieces in the same order.
// Page 1 (always whole on one page): the verdict (who's better, by how much, every box on one strokes-gained line),
// where it came from (each part), the biggest swings and the card. Then part by part: every distance, strokes gained
// and every other number side by side (the screen shows one at a time), left / right splits; date by date as a line
// a box; the tournaments both played (players) or who uses them (products).
import { PdfDoc, wrap, textWidth } from "./pdfLite.js";

const P = { ink: "#1d1d1f", soft: "#5f6368", mute: "#8e8e93", rule: "#e3e3e8", panel: "#f5f5f7", gold: "#a87f2c", track: "#e3e3e8", warn: "#b26a00", white: "#ffffff" };
const mix = (hex, k, to = 255) => { const n = parseInt(hex.slice(1), 16); const c = [n >> 16, (n >> 8) & 255, n & 255].map((x) => Math.round(to + (x - to) * k)); return `#${c.map((x) => x.toString(16).padStart(2, "0")).join("")}`; };
/* the box colours are made for a dark screen: a deeper shade for text on white */
const deepen = (hex) => mix(hex, 0.72, 0);

/**
 * r (from Compare's reportData): { mode, title, scope, per, unit, fmt, cols: [{ tag, name, color, n, shots }],
 *   verdict: { level, top, second, gap, two, vals, sub, sure, cap }, where: { title, rows: [{ label, vals, bold }] },
 *   swings: [{ label, a, b, w, at, bt, gap }], card: [{ label, higher, vals, texts }],
 *   parts: [{ name, first, dists, groups: [{ label, sg, higher, vals, texts, shots }], splits: [{ label, rows: [{ d, sh: [{ l, r }] }] }] }],
 *   dates: { unit, lines: [[{ t, v }]] }, same: { both: [{ ev, a, b, w }], wa, wb, ties }, users: [{ i, n, pct, best }], minW }
 */
export function buildComparePdf(r) {
  const d = new PdfDoc();
  const M = 36, W = d.W - 2 * M, H = d.H, BOT = H - 46, PAD = 14;
  const cols = r.cols, n = cols.length, two = n === 2, tx = cols.map((c) => deepen(c.color)), fmt = r.fmt;
  const gapTxt = (g) => (r.per === "shot" ? Math.abs(g).toFixed(3) : Math.abs(g).toFixed(2));
  let y = M;
  const newPage = () => { d.addPage(); y = M; };
  const cap = (t, x, yy, color = P.mute, size = 6.5, align = "left") => d.text(String(t).toUpperCase(), x, yy, { size, bold: true, color, spacing: 1.1, align });

  const fit = (t, maxW, size, bold = false) => { t = String(t); if (textWidth(t, size, bold) <= maxW) return t; while (t.length > 1 && textWidth(`${t}…`, size, bold) > maxW) t = t.slice(0, -1); return `${t.trimEnd()}…`; };
  const tag = (x, yTop, i, s = 10) => { d.roundRect(x, yTop, s, s, 2.4, { fill: cols[i].color }); d.text(cols[i].tag, x + s / 2, yTop + s * 0.73, { size: s * 0.62, bold: true, color: "#111111", align: "center" }); };
  const panelBg = (x, yy, w, h) => d.roundRect(x, yy, w, h, 9, { fill: P.panel });
  const winner = (vals, higher) => { if (higher == null) return -1; const have = vals.map((v, i) => [v, i]).filter(([v]) => v != null); if (have.length < 2) return -1;
    have.sort((a, b) => (higher ? b[0] - a[0] : a[0] - b[0])); return Math.abs(have[0][0] - have[1][0]) < 1e-9 ? -1 : have[0][1]; };
  /* words in colours, wrapped: segs [{ t, c, b }] */
  const richLines = (segs, maxW, size) => {
    const words = segs.flatMap((s) => String(s.t).split(/(\s+)/).filter(Boolean).map((w) => ({ w, c: s.c, b: s.b })));
    const lines = []; let line = [], lw = 0;
    for (const x of words) { const ww = textWidth(x.w, size, x.b); if (/^\s+$/.test(x.w)) { if (line.length) { line.push(x); lw += ww; } continue; }
      if (lw + ww > maxW && line.length) { while (line.length && /^\s+$/.test(line.at(-1).w)) line.pop(); lines.push(line); line = []; lw = 0; } line.push(x); lw += ww; }
    if (line.length) lines.push(line); return lines;
  };
  const richDraw = (line, x, yy, size) => { let cx = x; for (const q of line) cx += d.text(q.w, cx, yy, { size, bold: q.b, color: q.c }); };

  /* ---------- who's-better tables: a row a distance (or part), a group of columns a number ----------
     two boxes: strokes gained as A | a bar toward the better | B | the gap (or shots); any other number A | B.
     More boxes: a column a box. The better in each row bold in its colour. */
  /* the label column as wide as its longest label (within limits); each number column as wide as its widest number */
  const planTables = (w, groups, { gap = false, labels = [] } = {}) => {
    const LBL = Math.max(70, Math.min(w * 0.36, Math.max(0, ...labels.map((l) => textWidth(String(l), 7.8, true))) + 10)), avail = w - LBL, tables = []; let cur = [], used = 0;
    const need = (g) => Math.max(0, ...g.vals.flatMap((v, k) => v.map((x, i) => (x == null ? 0 : textWidth(g.texts ? g.texts[k][i] : fmt(x), 7.8, true))))) + 8;
    const colOf = new Map(groups.map((g) => [g, two ? Math.max(40, Math.min(76, need(g))) : Math.max(24, Math.min(60, need(g), avail / n))]));
    const gw = (g) => (two ? (g.sg ? 2 * colOf.get(g) + 46 + 64 : 2 * colOf.get(g)) : n * colOf.get(g)) + (cur.length ? 8 : 0);
    for (const g of groups) { const need = gw(g); if (cur.length && used + need > avail) { tables.push(cur); cur = []; used = 0; } used += gw(g); cur.push(g); }
    if (cur.length) tables.push(cur);
    return tables.map((gs) => {
      const C = [];
      gs.forEach((g, gi) => { const sep = gi > 0;
        const cw = colOf.get(g);
        if (two && g.sg) C.push({ g, box: 0, w: cw, sep }, { g, bar: true, w: 64 }, { g, box: 1, w: cw }, { g, extra: g.shots ? "shots" : gap ? "gap" : null, w: g.shots || gap ? 46 : 0 });
        else cols.forEach((_, i) => C.push({ g, box: i, w: cw, sep: sep && i === 0 })); });
      let slack = avail - C.reduce((t, c) => t + c.w + (c.sep ? 8 : 0), 0);
      const bar = C.find((c) => c.bar); if (bar && slack > 0) { const add = Math.min(slack, 110); bar.w += add; slack -= add; }
      const vc = C.filter((c) => !c.bar && c.w); if (slack > 0 && vc.length) for (const c of vc) c.w += slack / vc.length;
      return { gs, C, LBL, top: gs.length > 1 || (gs[0].label && !gs[0].plain) };
    });
  };
  const RH = 15;
  const tableItems = (t, x, rows, { first }) => {
    const LBL = t.LBL;
    const hdrH = (t.top ? 12 : 0) + 15;
    const xs = []; let cx = x + LBL; for (const c of t.C) { if (c.sep) cx += 8; xs.push(cx); cx += c.w; }
    const mx = new Map(t.gs.map((g) => [g, Math.max(1e-9, ...rows.map((_, k) => (g.vals[k][0] != null && g.vals[k][1] != null ? Math.abs(g.vals[k][1] - g.vals[k][0]) : 0)))]));
    const hdr = { h: hdrH, keepNext: true, draw: (yy) => {
      if (t.top) t.gs.forEach((g) => { const ci = t.C.map((c, j) => (c.g === g ? j : -1)).filter((j) => j >= 0), a = xs[ci[0]], b = xs[ci.at(-1)] + t.C[ci.at(-1)].w;
        if (g.label) cap(fit(g.label, b - a, 6.2, true), (a + b) / 2, yy + 7, P.soft, 6.2, "center"); });
      const y2 = yy + (t.top ? 12 : 0);
      cap(first, x, y2 + 9, P.mute, 6.2);
      t.C.forEach((c, j) => { if (!c.w) return; const r0 = xs[j] + c.w - 3;
        if (c.box != null) tag(r0 - 10, y2 + 1.5, c.box, 10);
        else if (c.bar) cap("Who’s better", xs[j] + c.w / 2, y2 + 9, P.mute, 6.2, "center");
        else if (c.extra) cap(c.extra === "gap" ? "Gap" : "Shots", r0, y2 + 9, P.mute, 6.2, "right"); });
      d.line(x, yy + hdrH - 1.5, x + LBL + t.C.reduce((s, c) => s + c.w + (c.sep ? 8 : 0), 0), yy + hdrH - 1.5, { color: P.rule, width: 0.7 });
    } };
    const wEnd = x + LBL + t.C.reduce((s, c) => s + c.w + (c.sep ? 8 : 0), 0);
    const items = rows.map((row, k) => ({ h: RH, hdr, draw: (yy) => {
      const bold = row.bold, by = yy + RH - 4.6;
      if (bold) d.line(x, yy + 0.5, wEnd, yy + 0.5, { color: "#c7c7cc", width: 1 });
      d.text(fit(row.label, LBL - 6, 7.8, true), x, by, { size: 7.8, bold: true, color: P.ink });
      const wins = new Map(t.gs.map((g) => [g, winner(g.vals[k], g.highers ? g.highers[k] : g.higher)]));
      t.C.forEach((c, j) => { if (!c.w) return; const g = c.g, vals = g.vals[k], w = wins.get(g), r0 = xs[j] + c.w - 3;
        if (c.sep) d.line(xs[j] - 4, yy + 2, xs[j] - 4, yy + RH - 2, { color: P.rule, width: 0.6 });
        if (c.box != null) { const v = vals[c.box], t0 = v == null ? "—" : g.texts ? g.texts[k][c.box] : fmt(v), win = w === c.box;
          d.text(fit(t0, c.w - 4, 7.8, win), r0, by, { size: 7.8, bold: win || bold, color: win ? tx[c.box] : bold ? P.ink : P.soft, align: "right" }); }
        else if (c.bar) { const bx = xs[j] + 6, bw = c.w - 12, mid = bx + bw / 2, ty = yy + RH / 2 - 2.2;
          d.rect(bx, ty, bw, 4.4, { fill: P.track });
          if (w >= 0 && vals[0] != null && vals[1] != null) { const L = Math.min(bw / 2, (Math.abs(vals[1] - vals[0]) / mx.get(g)) * (bw / 2));
            if (w === 1) d.bar(mid, ty, L, 4.4, 1.5, "right", { fill: cols[1].color }); else d.bar(mid - L, ty, L, 4.4, 1.5, "left", { fill: cols[0].color }); }
          d.line(mid, ty - 1.6, mid, ty + 6, { color: P.mute, width: 0.6 }); }
        else if (c.extra === "gap") { const g0 = vals[0] != null && vals[1] != null ? vals[1] - vals[0] : null;
          d.text(g0 == null ? "—" : w < 0 ? "Level" : `${cols[w].tag} +${g.gapTexts ? g.gapTexts[k] : gapTxt(g0)}`, r0, by, { size: 7.8, bold: true, color: w < 0 ? P.soft : tx[w], align: "right" }); }
        else if (c.extra === "shots") d.text(g.shots[k].join(" · "), r0, by, { size: 6.6, color: P.mute, align: "right" }); });
      if (!bold && k < rows.length - 1) d.line(x, yy + RH, wEnd, yy + RH, { color: P.rule, width: 0.5 });
    } }));
    return [hdr, ...items];
  };
  const tableH = (t, rows) => (t.top ? 12 : 0) + 15 + rows.length * RH;
  const noteLines = (t, w) => wrap(t, w, 6.8);
  const noteItem = (t, x, w, top = 5) => { const L = noteLines(t, w); return { h: top + L.length * 9, draw: (yy) => L.forEach((l, i) => d.text(l, x, yy + top + 6 + i * 9, { size: 6.8, color: P.mute })) }; };
  const headItem = (x, kick, title, w) => { const T = title ? wrap(title, w, 12, true).slice(0, 2) : []; return { h: 12 + T.length * 15 + (T.length ? 4 : 0), keepNext: true, draw: (yy) => { cap(kick, x, yy + 6, P.gold, 6.5); T.forEach((l, i) => d.text(l, x, yy + 22 + i * 15, { size: 12, bold: true, color: P.ink })); } }; };
  const space = (h) => ({ h, draw: () => {} });
  /* a panel from items, across pages when it must (a table's header again on the next) */
  const flow = (items0, gapAfter = 10, { split = false } = {}) => {
    const items = [...items0]; let i = 0;
    const whole = 2 * PAD + items.reduce((t, it) => t + it.h, 0);
    if (!split && y > M + 1 && y + whole > BOT && whole <= BOT - M) newPage(); /* a panel that fits on a page of its own starts one, not split */
    while (i < items.length) {
      let first = items[i].h; for (let j = i; items[j]?.keepNext && items[j + 1]; j++) first += items[j + 1].h; /* (update 1622: the whole chain kept together) */
      if (y > M + 1 && y + PAD + first > BOT - PAD) newPage();
      const piece = []; let h = PAD;
      while (i < items.length) { const it = items[i], need = it.h + (it.keepNext && items[i + 1] ? items[i + 1].h : 0); if (piece.length && y + h + need > BOT - PAD) break; piece.push(it); h += it.h; i++; }
      h += PAD; panelBg(M, y, W, h); let yy = y + PAD; for (const it of piece) { it.draw(yy); yy += it.h; } y += h;
      if (i < items.length) { newPage(); if (items[i].hdr) items.splice(i, 0, items[i].hdr); }
    }
    y += gapAfter;
  };

  /* ================= page 1: masthead, the verdict, where it came from + swings, the card ================= */
  {
    cap(`${r.mode} · Comparison report`, M, y + 7, P.gold, 6.8);
    const T = wrap(r.title, W - 130, 20, true).slice(0, 2);
    T.forEach((l, i) => d.text(l, M, y + 29 + i * 22, { size: 20, bold: true, color: P.ink }));
    let yy = y + 29 + (T.length - 1) * 22 + 13;
    const sc = wrap(r.scope || "", W - 130, 7.8).slice(0, 2); sc.forEach((l) => { d.text(l, M, yy, { size: 7.8, color: P.soft }); yy += 10; });
    d.text(new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }), M + W, y + 21, { size: 7, color: P.mute, align: "right" });
    d.text(`${cols.reduce((t, c) => t + (c.n || 0), 0).toLocaleString()} rounds · ${Math.round(cols.reduce((t, c) => t + (c.shots || 0), 0)).toLocaleString()} shots`, M + W, y + 31, { size: 7, color: P.mute, align: "right" });
    y = yy + 2; d.rect(M, y, W, 1.4, { fill: P.gold }); y += 10;
  }
  const V = r.verdict, IW = W - 2 * PAD;
  {
    const per = Math.min(n, 4), gap = 7, cw = (IW - gap * (per - 1)) / per, idRows = Math.ceil(n / per), idH = 30;
    const lead = V.level ? null : V.top, tcol = lead == null ? P.ink : tx[lead];
    const hlSegs = V.level ? [{ t: "Dead level", c: P.ink, b: true }] : V.two
      ? [{ t: cols[lead].name, c: tcol, b: true }, { t: " is ", c: P.ink, b: true }, { t: `${V.gap} strokes`, c: tcol, b: true }, { t: ` ${r.unit} better`, c: P.ink, b: true }]
      : [{ t: cols[lead].name, c: tcol, b: true }, { t: " leads by ", c: P.ink, b: true }, { t: `${V.gap} strokes`, c: tcol, b: true }, { t: ` ${r.unit} over ${cols[V.second].name}`, c: P.ink, b: true }];
    const HL = richLines(hlSegs, IW, 17).slice(0, 3), SUB = richLines([{ t: V.sub ? `${V.sub} ` : "", c: P.soft }, { t: V.sure || "", c: P.ink, b: true }], IW, 8.2).slice(0, 3);
    const lineH = 58, h = PAD + 12 + idRows * (idH + 6) + 4 + HL.length * 20 + 4 + SUB.length * 11 + 4 + lineH + 12 + PAD - 6;
    panelBg(M, y, W, h);
    let yy = y + PAD; cap("The verdict", M + PAD, yy + 6, P.gold); yy += 12;
    cols.forEach((c, i) => { const x = M + PAD + (i % per) * (cw + gap), y0 = yy + Math.floor(i / per) * (idH + 6);
      d.roundRect(x, y0, cw, idH, 6, { stroke: c.color, lineWidth: 1, fill: P.white });
      d.dot(x + 15, y0 + idH / 2, 8.5, c.color); d.dot(x + 15, y0 + idH / 2, 7.3, P.white);
      d.text(c.tag, x + 15, y0 + idH / 2 + 2.8, { size: 8, bold: true, color: tx[i], align: "center" });
      d.text(fit(c.name, cw - 36, 8.6, true), x + 29, y0 + 13, { size: 8.6, bold: true, color: P.ink });
      d.text(fit(`${Math.round(c.n).toLocaleString()} round${c.n === 1 ? "" : "s"} · ${Math.round(c.shots).toLocaleString()} shots${c.n < 5 ? " · only a few rounds" : ""}`, cw - 36, 6.8), x + 29, y0 + 23, { size: 6.8, color: c.n < 5 ? P.warn : P.soft }); });
    yy += idRows * (idH + 6) + 4;
    HL.forEach((l, i) => richDraw(l, M + PAD, yy + 15 + i * 20, 17)); yy += HL.length * 20 + 4;
    SUB.forEach((l, i) => richDraw(l, M + PAD, yy + 8 + i * 11, 8.2)); yy += SUB.length * 11 + 4;
    /* the number line: every box on one strokes-gained line, 0 marked */
    const vs = V.vals.filter((v) => v != null); let lo = Math.min(0, ...vs), hi = Math.max(0, ...vs); const pd = (hi - lo) * 0.12 || 0.5; lo -= pd; hi += pd;
    const x0 = M + PAD + 24, x1 = M + W - PAD - 24, X = (v) => x0 + ((v - lo) / (hi - lo)) * (x1 - x0), ay = yy + 24;
    d.line(M + PAD, ay, M + W - PAD, ay, { color: P.rule, width: 1.4 });
    const by = cols.map((c, i) => ({ i, v: V.vals[i] })).filter((o) => o.v != null).sort((a, b) => a.v - b.v);
    if (by.length > 1) d.rect(X(by[0].v), ay - 1.8, X(by.at(-1).v) - X(by[0].v), 3.6, { fill: mix(cols[lead ?? by.at(-1).i].color, 0.45) });
    d.line(X(0), ay - 8, X(0), ay + 8, { color: P.soft, width: 0.8 }); d.text("0", X(0), ay + 15, { size: 6, color: P.mute, align: "center" });
    by.forEach((o, k) => { const x = X(o.v); d.dot(x, ay, 4.2, P.white); d.dot(x, ay, 3.2, cols[o.i].color);
      const up = k % 2 === 1 || by.length === 1 ? true : false, t = fmt(o.v), tw = textWidth(t, 11, true) + 3 + textWidth(cols[o.i].tag, 6.5, true);
      const lx = Math.max(M + PAD, Math.min(M + W - PAD - tw, x - tw / 2)), ly = up ? ay - 10 : ay + 23;
      d.text(t, lx, ly, { size: 11, bold: true, color: tx[o.i] }); d.text(cols[o.i].tag, lx + textWidth(t, 11, true) + 3, ly, { size: 6.5, bold: true, color: P.soft }); });
    yy += lineH;
    d.text(V.cap, M + W / 2, yy + 4, { size: 6.6, color: P.mute, align: "center" });
    y += h + 8;
  }
  /* where it came from | the biggest swings */
  {
    const sw = n > 2 ? [] : r.swings || [] /* (update 1710) only when two are compared */, hasSw = sw.length > 0, gapC = 8, stack = n > 3, lw = hasSw && !stack ? W * 0.57 : W, rw = stack ? W : W - lw - gapC;
    const grp = { label: "", plain: true, sg: true, higher: true, vals: r.where.rows.map((x) => x.vals), texts: null };
    const [t] = planTables(lw - 2 * PAD, [grp], { gap: two, labels: r.where.rows.map((x) => x.label) });
    const note = `Strokes gained ${r.unit} in each part.${two ? " Gap: who is better, and by how much." : " The best in each row in its colour."}`;
    const nl = noteLines(note, lw - 2 * PAD), hdL = 12 + 19;
    const hL = PAD + hdL + tableH(t, r.where.rows) + 5 + nl.length * 9 + PAD;
    const swC = stack ? 2 : 1, swH = 26, hR = hasSw ? PAD + hdL + Math.ceil(sw.length / swC) * swH + 5 + (stack ? 9 : 18) + PAD : 0, h = stack ? hL : Math.max(hL, hR);
    panelBg(M, y, lw, h);
    headItem(M + PAD, "Where it came from", r.where.title, lw - 2 * PAD).draw(y + PAD);
    let yy = y + PAD + hdL; for (const it of tableItems(t, M + PAD, r.where.rows, { first: "Part" })) { it.draw(yy); yy += it.h; }
    nl.forEach((l, i) => d.text(l, M + PAD, yy + 11 + i * 9, { size: 6.8, color: P.mute }));
    if (hasSw) {
      if (stack) y += h + 8; /* many boxes: where it came from takes the width, the swings under it */
      const x = stack ? M : M + lw + gapC, hh = stack ? hR : h, y0 = y; panelBg(x, y0, rw, hh);
      headItem(x + PAD, "Biggest swings", "Where they differ most", rw - 2 * PAD).draw(y0 + PAD);
      let sy = y0 + PAD + hdL;
      const cw2 = (rw - 2 * PAD - (swC - 1) * 16) / swC;
      sw.forEach((s, k) => { const vt = `${cols[s.w].tag} +${s.gap}`, vw = textWidth(vt, 10, true), cx = x + PAD + (k % swC) * (cw2 + 16), ry = sy + Math.floor(k / swC) * swH;
        d.text(fit(s.label, cw2 - vw - 8, 8.4, true), cx, ry + 10, { size: 8.4, bold: true, color: P.ink });
        d.text(`${cols[s.at].tag} ${fmt(s.a)} · ${cols[s.bt].tag} ${fmt(s.b)}`, cx, ry + 19.5, { size: 6.6, color: P.mute });
        d.text(vt, cx + cw2, ry + 14, { size: 10, bold: true, color: tx[s.w], align: "right" });
        if (Math.floor(k / swC) < Math.ceil(sw.length / swC) - 1) d.line(cx, ry + swH - 1, cx + cw2, ry + swH - 1, { color: P.rule, width: 0.5 }); });
      sy += Math.ceil(sw.length / swC) * swH;
      wrap(`Strokes gained ${r.unit}: the distances where ${two ? "A and B" : `${cols[sw[0].at].tag} and ${cols[sw[0].bt].tag}`} differ most (10+ shots each).`, rw - 2 * PAD, 6.8).slice(0, stack ? 1 : 2).forEach((l, i) => d.text(l, x + PAD, sy + 11 + i * 9, { size: 6.8, color: P.mute }));
    }
    y += stack && hasSw ? hR + 8 : h + 8;
  }
  /* (update 1667) the takeaways: a bullet a line, the names and numbers in their colours */
  if (r.takeaways?.length) {
    const TS = 8.6, LH = 12.2, bw = IW - 12;
    const items = [headItem(M + PAD, "Takeaways", r.takeTitle || "What stands out", IW)];
    r.takeaways.forEach((line, k) => { const L = richLines(line.map((q) => ({ t: q.t, c: q.i != null ? tx[q.i] : q.b ? P.ink : P.soft, b: !!q.b })), bw, TS);
      items.push({ h: L.length * LH + (k < r.takeaways.length - 1 ? 5 : 0), draw: (yy) => { d.dot(M + PAD + 3, yy + 6.2, 1.9, P.gold); L.forEach((l, i) => richDraw(l, M + PAD + 12, yy + 9 + i * LH, TS)); } }); });
    flow(items, 8);
  }
  /* the card: as many tiles a row as it takes to fit the rest of the page */
  const tileDraw = (x, yy, w, th, c, vs) => {
    d.roundRect(x, yy, w, th, 5, { fill: P.white, stroke: P.rule, lineWidth: 0.6 });
    cap(fit(c.label.toUpperCase(), w - 12, vs * 0.62, true), x + 6, yy + th * 0.36, P.mute, vs * 0.62);
    const best = winner(c.vals, c.higher), sep = two ? " vs " : " · ";
    let size = vs; const total = (s) => c.texts.reduce((t, q, i) => t + textWidth(q, s, true) + (i ? textWidth(sep, s * 0.7) : 0), 0);
    while (size > 5.5 && total(size) > w - 12) size -= 0.5;
    let cx = x + 6; const ly = yy + th - th * 0.24;
    c.texts.forEach((q, i) => { if (i) cx += d.text(sep, cx, ly, { size: size * 0.7, color: P.mute }); cx += d.text(q, cx, ly, { size, bold: true, color: i === best ? tx[i] : P.ink }); });
  };
  let cardRest = [];
  if (r.card?.length && !two) { /* (3+ boxes: a table, a column a box, so every number shows whose it is; on to page 2 only if it must) */
    const g = { label: "", plain: true, highers: r.card.map((c) => c.higher), vals: r.card.map((c) => c.vals), texts: r.card.map((c) => c.texts) };
    const ts = planTables(IW, [g], { labels: r.card.map((c) => c.label) }), items = [headItem(M + PAD, "The card", "Scoring", IW)];
    ts.forEach((t, k) => { if (k) items.push(space(10)); items.push(...tableItems(t, M + PAD, r.card.map((c) => ({ label: c.label })), { first: "Stat" })); });
    const room = Math.floor((BOT - 2 * PAD - y - 31 - (ts[0].top ? 12 : 0) - 15) / RH); /* at least 4 rows here, else it starts the next page */
    if (room < Math.min(4, r.card.length)) newPage();
    flow(items, 8, { split: true });
  } else if (r.card?.length) {
    const tiles = r.card, avail = BOT - y - 2 * PAD - 31, opts = two ? [4, 5, 6] : n <= 4 ? [3, 4] : [2, 3];
    let per = opts.at(-1), th = 26, vs = 9;
    for (const p of opts) { if (Math.ceil(tiles.length / p) * 38 <= avail) { per = p; th = 32; vs = 10.5; break; } }
    if (th === 26) { const rows = Math.max(0, Math.floor((avail + 5) / (th + 5))); cardRest = tiles.slice(rows * per); }
    const shown = tiles.slice(0, tiles.length - cardRest.length), gap = 6, tw = (IW - gap * (per - 1)) / per, rowsN = Math.ceil(shown.length / per);
    if (shown.length) { /* (update 1668) no room for a row here: the card starts the next page (no empty heading) */
      const h = PAD + 31 + rowsN * (th + (th === 32 ? 6 : 5)) - 5 + PAD;
      panelBg(M, y, W, h); headItem(M + PAD, "The card", "Scoring", IW).draw(y + PAD);
      shown.forEach((c, k) => tileDraw(M + PAD + (k % per) * (tw + gap), y + PAD + 31 + Math.floor(k / per) * (th + (th === 32 ? 6 : 5)), tw, th, c, vs));
      y += h + 8; }
  }

  /* ================= part by part ================= */
  if (d.pages.length === 1) newPage();
  if (cardRest.length) { const per = two ? 5 : 3, gap = 6, tw = (IW - gap * (per - 1)) / per;
    flow([headItem(M + PAD, "The card", cardRest.length === r.card.length ? "Scoring" : "Scoring, continued", IW), ...Array.from({ length: Math.ceil(cardRest.length / per) }, (_, k) => ({ h: 37, draw: (yy) => cardRest.slice(k * per, k * per + per).forEach((c, j) => tileDraw(M + PAD + j * (tw + gap), yy, tw, 32, c, 10)) }))]); }
  /* ================= (update 1687) floor to ceiling: each part, each box's bad day to good day, a tick at its normal day ================= */
  if (r.floors?.parts?.length) {
    const F = r.floors, sp = F.max - F.min || 1, lw = 16, nw = 64, bx = M + PAD + lw, bw = IW - lw - 3 * nw - 14, X = (v) => bx + ((v - F.min) / sp) * bw, rh = 15;
    const f2 = (v) => `${v > 0.005 ? "+" : v < -0.005 ? "\u2212" : ""}${Math.abs(v).toFixed(2)}`, K = ["lo", "md", "hi"], nx = (j) => M + W - PAD - (2 - j) * nw;
    const items = [headItem(M + PAD, "Floor to ceiling", "Bad, normal and good days, part by part", IW)];
    F.parts.forEach((p, pi) => {
      const best = K.map((k) => { const v = p.rows.map((x) => x[k]), m = Math.max(...v); return v.filter((x) => Math.abs(x - m) < 0.005).length === 1 ? m : null; });
      items.push({ h: 16, keepNext: true, draw: (yy) => { d.text(p.name, M + PAD, yy + 10, { size: 8.6, bold: true, color: P.ink }); ["Bad day", "Normal day", "Good day"].forEach((l, j) => cap(l, nx(j), yy + 10, P.mute, 6, "right")); } });
      p.rows.forEach((x, k) => items.push({ h: rh + (k === p.rows.length - 1 && pi < F.parts.length - 1 ? 8 : 0), keepNext: k < p.rows.length - 1, draw: (yy) => { const my = yy + rh / 2, c = cols[x.i].color;
        tag(M + PAD, my - 5, x.i, 10); d.line(X(0), yy, X(0), yy + rh, { color: P.mute, width: 0.6 });
        d.roundRect(X(x.lo), my - 3, Math.max(2, X(x.hi) - X(x.lo)), 6, 3, { fill: c });
        d.rect(X(x.md) - 1.2, my - 5.5, 2.4, 11, { fill: P.ink });
        K.forEach((kk, j) => { const b = best[j] != null && Math.abs(x[kk] - best[j]) < 0.005; d.text(f2(x[kk]), nx(j), my + 3, { size: 7.8, bold: b, color: b ? tx[x.i] : P.ink, align: "right" }); });
        if (k === p.rows.length - 1 && pi < F.parts.length - 1) d.line(M + PAD, yy + rh + 4, M + W - PAD, yy + rh + 4, { color: P.rule, width: 0.5 }); } }));
    });
    items.push(noteItem("Strokes gained a round in each part of the game. Bad day: only 1 round in 10 is worse. Normal day: the middle round. Good day: only 1 round in 10 is better. Each bar runs from the bad day to the good day, the dark tick is the normal day; 0 is the grey line, further right is better. The best in each column is bold in its colour. A box needs 5 rounds in a part to show.", M + PAD, IW, 8));
    flow(items);
  }
  for (const p of r.parts || []) {
    const items = [headItem(M + PAD, "Part by part", p.title || `${p.name}, every ${p.first === "Club" ? "club" : "distance"}`, IW)];
    /* (update 1622) as the screen draws it: a distance a row, and in it each number's bars, a box under another, on one scale
       from 0 for that number (strokes gained below 0 runs left of its 0 line); two numbers side by side, a band at a time */
    const sgG0 = p.groups.find((g) => g.sg), bh = 9, gap = 3, rowH = n * (bh + gap) + 9, lw = 78, cg = 18, colW = (IW - lw - cg) / 2;
    const band = (gs) => {
      const sc = new Map(gs.map((g) => { const vs = g.vals.flat().filter((v) => v != null && Number.isFinite(v)); return [g, { lo: Math.min(0, ...vs), hi: Math.max(0, ...vs) }]; }));
      const vw = Math.min(64, Math.max(30, ...gs.flatMap((g) => g.vals.flatMap((v, k) => v.map((x, i) => (x == null ? 0 : textWidth(g.texts ? g.texts[k][i] : fmt(x), 7.4, true)))))) + 6);
      const hdr = { h: 14, keepNext: true, draw: (yy) => { cap(p.first, M + PAD, yy + 8, P.mute, 6.2);
        gs.forEach((g, j) => cap(fit(`${g.label}${g.higher === false ? " (lower is better)" : ""}`, colW, 6.2, true), M + PAD + lw + j * (colW + cg), yy + 8, P.soft, 6.2));
        d.line(M + PAD, yy + 13, M + W - PAD, yy + 13, { color: P.rule, width: 0.6 }); } };
      const ks = p.dists.map((_, k) => k).filter((k) => gs.some((g) => g.vals[k].some((v) => v != null)));
      return [hdr, ...ks.map((k, kk) => ({ h: rowH, hdr, keepNext: kk < 2 && kk < ks.length - 1 /* (a band's first three rows stay with its heading) */, draw: (yy) => {
        const sh = sgG0?.shots?.[k], lab = fit(p.dists[k], lw - 8, 7.8, true), hasSh = sh && sh.some((x) => x);
        d.text(lab, M + PAD, yy + rowH / 2 + (hasSh ? -1 : 2.5), { size: 7.8, bold: true, color: P.ink });
        if (hasSh) d.text(fit(`${sh.map((x) => Math.round(x).toLocaleString()).join(" · ")} shots`, lw - 8, 6.2), M + PAD, yy + rowH / 2 + 8, { size: 6.2, color: P.mute });
        gs.forEach((g, j) => { const x0 = M + PAD + lw + j * (colW + cg), bx = x0 + 13, bw = colW - 13 - vw, { lo, hi } = sc.get(g), sp = hi - lo || 1, xp = (v) => bx + ((v - lo) / sp) * bw;
          const w = winner(g.vals[k], g.highers?.[k] ?? g.higher);
          g.vals[k].forEach((v, i) => { const y0 = yy + 5 + i * (bh + gap), ok = v != null && Number.isFinite(v); tag(x0, y0, i, bh);
            d.roundRect(bx, y0, bw, bh, 2.4, { fill: mix(cols[i].color, 0.14) });
            if (ok) { const a = Math.min(xp(0), xp(v)), ww = Math.max(0.8, Math.abs(xp(v) - xp(0))); d.rect(a, y0, ww, bh, { fill: i === w ? cols[i].color : mix(cols[i].color, 0.5) }); }
            if (lo < 0) d.rect(xp(0) - 0.4, y0 - 1, 0.8, bh + 2, { fill: P.mute });
            d.text(ok ? (g.texts ? g.texts[k][i] : fmt(v)) : "—", x0 + colW, y0 + 7, { size: 7.4, bold: i === w, color: i === w ? tx[i] : P.soft, align: "right" }); }); });
        if (kk < ks.length - 1) d.line(M + PAD, yy + rowH, M + W - PAD, yy + rowH, { color: P.rule, width: 0.5 });
      } }))];
    };
    for (let j = 0; j < p.groups.length; j += 2) { if (j) items.push(space(10)); items.push(...band(p.groups.slice(j, j + 2))); }
    for (const s of p.splits || []) {
      items.push(space(12), { h: 12, keepNext: true, draw: (yy) => cap(`${s.label} · left / right`, M + PAD, yy + 7, P.soft) });
      const bh = 10, rowH = n * (bh + 3) + 7, lw = 80, bx = M + PAD + lw, bw = IW - lw - 14;
      s.rows.forEach((row, k) => items.push({ h: rowH, draw: (yy) => {
        d.text(fit(row.d, lw - 8, 7.8, true), M + PAD, yy + rowH / 2 + 2.5, { size: 7.8, bold: true, color: P.ink });
        row.sh.forEach((v, i) => { const y0 = yy + 3 + i * (bh + 3); tag(bx, y0, i, bh);
          const t = v ? v.l + v.r : 0, x = bx + 14;
          if (!t) { d.text("None", x, y0 + 7.5, { size: 6.6, color: P.mute }); return; }
          const pl = v.l / t, lwid = bw * pl;
          d.roundRect(x, y0, bw, bh, 2.5, { fill: mix(cols[i].color, 0.3) }); if (lwid > 0.5) d.bar(x, y0, lwid, bh, 2.5, "left", { fill: cols[i].color });
          if (pl >= 0.12) d.text(`${Math.round(pl * 100)}% L`, x + 5, y0 + 7.2, { size: 6.4, bold: true, color: "#111111" });
          if (1 - pl >= 0.12) d.text(`${100 - Math.round(pl * 100)}% R`, x + bw - 5, y0 + 7.2, { size: 6.4, bold: true, color: P.ink, align: "right" }); });
        if (k < s.rows.length - 1) d.line(M + PAD, yy + rowH, M + W - PAD, yy + rowH, { color: P.rule, width: 0.5 });
      } }));
    }
    const sgG = p.groups.find((g) => g.sg);
    items.push(noteItem(`${sgG ? `Strokes gained ${r.unit} from each ${p.first === "Club" ? "club" : p.first === "Break" ? "break" : "distance"} (${r.minW}+ shots to count); under each, its shots (${cols.map((c) => c.tag).join(" · ")}). ` : ""}${p.groups.some((g) => !g.sg) ? "Every other number as the stats file gives it. Each number’s bars share one scale from 0; the better one is in its colour." : ""}${p.splits?.length ? " Left / right: of each one's, the share that went left and right (each bar adds up to 100%)." : ""}`, M + PAD, IW, 8));
    flow(items);
  }

  /* ================= (update 1667) how the putts missed: a 100% bar a box, every putt then each distance ================= */
  const PMC = ["#e0b72e", "#e07a5f", "#6fae8f", "#7d8fe0", "#a8a8ad"];
  if (r.miss?.rows?.length) {
    const M0 = r.miss, bh = 10, rowH = n * (bh + 3) + 7, lw = 80, bx = M + PAD + lw, bw = IW - lw - 40;
    const key = { h: 16, draw: (yy) => { let x = M + PAD; M0.types.forEach((t, k) => { d.roundRect(x, yy + 3, 8, 8, 2, { fill: PMC[Math.min(k, 4)] }); d.text(t, x + 11, yy + 10, { size: 7.4, bold: true, color: P.ink }); x += 11 + textWidth(t, 7.4, true) + 14; }); } };
    const rows = M0.rows.map((row, k) => ({ h: rowH, draw: (yy) => {
      d.text(fit(row.label, lw - 8, 7.8, true), M + PAD, yy + rowH / 2 + 2.5, { size: 7.8, bold: true, color: P.ink });
      row.sh.forEach((o, i) => { const y0 = yy + 3 + i * (bh + 3); tag(bx, y0, i, bh); const x = bx + 14, w = bw - 14;
        if (!o) { d.text("None", x, y0 + 7.5, { size: 6.6, color: P.mute }); return; }
        let cx = x; o.p.forEach((v, j) => { if (v <= 0) return; const ww = (w * v) / 100; d.rect(cx, y0, ww, bh, { fill: PMC[Math.min(j, 4)] }); if (v >= 11) d.text(`${Math.round(v)}%`, cx + ww / 2, y0 + 7.2, { size: 6.2, bold: true, color: "#111111", align: "center" }); cx += ww; });
        d.text(Math.round(o.n).toLocaleString(), M + W - PAD, y0 + 7.5, { size: 6.4, color: P.mute, align: "right" }); });
      if (k < M0.rows.length - 1) d.line(M + PAD, yy + rowH, M + W - PAD, yy + rowH, { color: P.rule, width: 0.5 });
    } }));
    flow([headItem(M + PAD, "Putting", "How the misses missed", IW), key, ...rows, noteItem("Of each one's missed putts, the share that finished short, long, on the high side and on the low side (each bar adds up to 100%); at the right, its missed putts.", M + PAD, IW, 8)]);
  }
  /* ================= (update 1667) round to round: each box's rounds, worst to best ================= */
  if (r.cons && r.cons.filter((c) => c && c.n >= 3).length >= 2) {
    const C = r.cons, okC = C.filter(Boolean), lo = Math.min(0, ...okC.map((c) => c.min)), hi = Math.max(0, ...okC.map((c) => c.max)), sp = hi - lo || 1;
    const lw = 16, tw = 150, bx = M + PAD + lw, bw = IW - lw - tw - 10, X = (v) => bx + ((v - lo) / sp) * bw, rh = 24;
    const axis = { h: 12, draw: (yy) => { for (const v of [lo, 0, hi]) d.text(v === 0 ? "0" : fmt(v), X(v), yy + 8, { size: 6.2, color: P.mute, align: v === lo ? "left" : v === hi ? "right" : "center" }); } };
    const rows = cols.map((c, i) => ({ h: rh, draw: (yy) => { const o = C[i]; if (!o) return; const my = yy + rh / 2; tag(M + PAD, my - 5, i, 10);
      d.line(X(0), yy + 2, X(0), yy + rh - 2, { color: P.mute, width: 0.6 });
      d.line(X(o.min), my, X(o.max), my, { color: cols[i].color, width: 1.2 });
      d.roundRect(X(o.q1), my - 6, Math.max(1, X(o.q3) - X(o.q1)), 12, 2.5, { fill: mix(cols[i].color, 0.4), stroke: cols[i].color, lineWidth: 0.8 });
      d.rect(X(o.med) - 1, my - 7.5, 2, 15, { fill: deepen(cols[i].color) });
      const tx0 = M + W - PAD - tw + 8; d.text(`${Math.round(o.gain)}%`, tx0, my - 1, { size: 9, bold: true, color: tx[i] }); d.text("of rounds gained", tx0 + textWidth(`${Math.round(o.gain)}%`, 9, true) + 3, my - 1, { size: 6.8, color: P.soft });
      d.text(`best ${fmt(o.max)} · worst ${fmt(o.min)} · ±${o.sd.toFixed(1)}`, tx0, my + 8, { size: 6.4, color: P.mute }); } }));
    flow([headItem(M + PAD, "Round to round", "How steady each one is", IW), axis, ...rows, noteItem("Each round's strokes gained (the shots compared): the line runs from the worst round to the best, the box is the middle half of rounds, the mark the middle round; 0 is the grey line. ± is the typical swing from one round to the next.", M + PAD, IW, 8)]);
  }

  /* ================= date by date: a line a box ================= */
  if (r.dates) {
    const L = r.dates.lines, all = L.flat(), ts = all.map((p) => p.t), t0 = Math.min(...ts), t1 = Math.max(...ts), vs = all.map((p) => p.v);
    const nice = (lo, hi) => { const span = hi - lo || 1, raw = span / 4, mag = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= raw) || raw;
      const a = Math.floor(lo / st) * st, b = Math.ceil(hi / st) * st, out = []; for (let v = a; v <= b + st / 2; v += st) out.push(Math.round(v / st) * st); return { lo: a, hi: b, ticks: out, st }; };
    const yr = nice(Math.min(0, ...vs), Math.max(0, ...vs)), ch = 150, axL = 34;
    const unitW = { date: "on each date", week: "each week", month: "each month" }[r.dates.unit];
    const legend = { h: 16, draw: (yy) => { let x = M + PAD; cols.forEach((c, i) => { const t = fit(c.name, 150, 7.6, true), w = 12 + textWidth(t, 7.6, true) + 14; if (x + w > M + W - PAD) return; tag(x, yy + 2, i, 9); d.text(t, x + 12, yy + 9.2, { size: 7.6, bold: true, color: P.ink }); x += w; }); } };
    const chart = { h: ch + 18, draw: (yy) => {
      const X0 = M + PAD + axL, X1 = M + W - PAD - 4, Y = (v) => yy + ch - ((v - yr.lo) / (yr.hi - yr.lo || 1)) * ch, X = (t) => (t1 > t0 ? X0 + ((t - t0) / (t1 - t0)) * (X1 - X0) : (X0 + X1) / 2);
      for (const v of yr.ticks) { const zy = Y(v), z = Math.abs(v) < 1e-9; d.line(X0, zy, X1, zy, { color: z ? P.soft : P.rule, width: z ? 0.9 : 0.5, dash: z ? null : [1.5, 2] });
        d.text(z ? "0" : `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(yr.st < 0.01 ? 3 : yr.st < 0.1 ? 2 : 1)}`, X0 - 5, zy + 2.4, { size: 6.2, color: P.mute, align: "right" }); }
      const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const s = new Date(t0); let m = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), 1)), lastX = -1e9;
      while (m.getTime() <= t1) { const x = X(m.getTime()); if (x >= X0 - 1) { d.line(x, yy, x, yy + ch, { color: P.rule, width: 0.4 }); if (x - lastX >= 42 && x + 20 <= X1 + 10) { d.text(`${MON[m.getUTCMonth()]} ${String(m.getUTCFullYear()).slice(2)}`, x + 2, yy + ch + 11, { size: 6.2, color: P.mute }); lastX = x; } }
        m = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1)); }
      L.forEach((pts, i) => { if (!pts.length) return; const xy = pts.map((p) => [X(p.t), Y(p.v)]);
        d.polyline(xy, { color: cols[i].color, width: 1.5 }); if (pts.length <= 45) for (const [x, y0] of xy) d.dot(x, y0, 1.7, cols[i].color); });
    } };
    flow([headItem(M + PAD, r.dates.unit === "date" ? "Date by date" : r.dates.unit === "week" ? "Week by week" : "Month by month", `Strokes gained ${r.unit} ${unitW}`, IW), legend, space(4), chart,
      noteItem(`A line for each, in their colours, with a point for each ${r.dates.unit}: above 0 strokes gained, below lost.${r.dates.unit === "date" ? "" : ` (Too many dates for a point each: a ${r.dates.unit} is its rounds together.)`}`, M + PAD, IW)]);
  }

  /* ================= the same tournaments (players) ================= */
  if (r.same?.both?.length && two) {
    const S0 = r.same, rows = S0.both.slice(0, 12);
    const g = { label: "", plain: true, sg: true, higher: true, vals: rows.map((x) => [x.a, x.b]), texts: rows.map((x) => [x.a, x.b].map((v) => `${v >= 0.005 ? "+" : v <= -0.005 ? "−" : ""}${Math.abs(v).toFixed(2)}`)), gapTexts: rows.map((x) => Math.abs(x.a - x.b).toFixed(2)) };
    const [t] = planTables(IW, [g], { gap: true, labels: rows.map((x) => x.ev) });
    flow([headItem(M + PAD, "Same tournament", `Head to head where both played: ${cols[0].tag} ${S0.wa} · ${cols[1].tag} ${S0.wb}${S0.ties ? ` · ${S0.ties} tie${S0.ties > 1 ? "s" : ""}` : ""}`, IW),
      ...tableItems(t, M + PAD, rows.map((x) => ({ label: x.ev })), { first: "Tournament" }),
      noteItem(`Strokes gained per round in each tournament they both played${S0.both.length > rows.length ? ` (the latest ${rows.length} of ${S0.both.length})` : ""}.`, M + PAD, IW, 8)]);
  }
  /* ================= who uses them (products) ================= */
  if (r.users?.length) {
    flow([headItem(M + PAD, "Who uses them", "Players, and who it works for", IW),
      ...r.users.map((u, k) => ({ h: 34, draw: (yy) => { tag(M + PAD, yy + 3, u.i, 10); d.text(fit(cols[u.i].name, IW - 20, 8.6, true), M + PAD + 15, yy + 11, { size: 8.6, bold: true, color: P.ink });
        d.text(`${u.n} player${u.n === 1 ? "" : "s"}${u.pct != null ? ` · ${u.pct}% of them gain strokes with it` : ""}`, M + PAD + 15, yy + 21, { size: 7.2, color: P.soft });
        if (u.best?.length) d.text(fit(`Best with it: ${u.best.join(", ")}`, IW - 15, 7), M + PAD + 15, yy + 30, { size: 7, color: P.mute });
        if (k < r.users.length - 1) d.line(M + PAD, yy + 33.5, M + W - PAD, yy + 33.5, { color: P.rule, width: 0.5 }); } })),
      noteItem("Best with it: strokes gained per shot with that product, among players who hit it enough to count (40+ shots).", M + PAD, IW, 8)]);
  }

  /* footers, now the page count is known */
  const N = d.pages.length;
  d.pages.forEach((ops, i) => { d.ops = ops;
    d.line(M, H - 30, M + W, H - 30, { color: P.rule, width: 0.6 });
    cap("Tour Analytics · Comparison report", M, H - 18, P.mute, 6.2);
    cap(`${fit(r.title, 260, 6.2, true)} · Page ${i + 1} of ${N}`, M + W, H - 18, P.mute, 6.2, "right"); });
  return d.output();
}
