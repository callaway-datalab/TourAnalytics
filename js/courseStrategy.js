/*
 * (update 1066) Home's Course Strategy stories for any course, from the course's own insights (every shot hit there): the same
 * four groups as Home (Talking Points, Player Outlook, Skill Importance, Hole Strategy), for Course Insights and the PDF report.
 * Plain data only (no page parts): each card { kick, title, lines, chart }. Charts:
 *   { type: "pair", la, lb, rows: [{ k, a, b }] }   two numbers a row (strokes gained per round), the first the Top 10's
 *   { type: "agg", rows: [{ h, par, f, b, g, blow }] }  each hole's aggressiveness index (birdie+ % less bogey+ %)
 * I: the course's insights; H: holeFacts(); S: subject() (the field, or the player picked); who: { label } or null.
 */
const CATS = ["OTT", "APP", "ARG", "PUTT"];
const CATN = { OTT: "Off-the-Tee", APP: "Approach", ARG: "Around-the-Green", PUTT: "Putting" };
const CATW = { OTT: "driving", APP: "approach play", ARG: "short game", PUTT: "putting" };
/** a strokes-gained range's part of the game ("Tee shot", "140-160 yds", "5-10 ft", or the file's own skill names) */
export function catOf(b) {
  const t = String(b);
  if (/^tee shot$|tee|driv|off the tee/i.test(t)) return "OTT";
  if (/ft$|putt/i.test(t)) return "PUTT";
  if (/^<30 yds$|^30-50 yds$|around|chip|pitch|bunker|short game/i.test(t)) return "ARG";
  return "APP";
}
const p2 = (v) => (Math.abs(v) < 0.005 ? "0.00" : `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`);
const pc1 = (v) => `${(v * 100).toFixed(1)}%`; /* (update 1482) Attack / Defend: both shares to a tenth (52.4% against 7.7%) */
const pc = (v) => { const x = v * 100; return x > 0 && x < 9.95 ? `${x.toFixed(1)}%` : `${Math.round(x)}%`; }; /* (update 1481) a small share to a tenth: 7.7%, so a ratio worked from it adds up */
const idxS = (v) => `${v >= 0 ? "+" : "−"}${Math.round(Math.abs(v) * 100)}%`; /* (update 1364) */
const ydsOf = (b) => { const m = /(\d+)/.exec(String(b)); return m ? Number(m[1]) : 0; };

export function courseStrategy({ I, H, S, who, course, pinName = null }) {
  const out = { talk: [], player: [], skill: [], hole: [], skillAll: [] };
  if (!I?.holes) return out;
  const nm = course || "this course";
  const first = who?.label ? who.label.split(" ").filter((w) => w && !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w)).at(-1) : null;
  const mine = !!(who && S && !S.field);
  // the Top 10 against the rest of the field, strokes gained per round, by range and by part of the game
  const sgT = I.sg?.top || {}, sgF = I.sg?.field || {}, rT = I.sg?.topRounds || 0, rF = I.sg?.fieldRounds || 0, rR = rF - rT;
  const ranges = rT >= 4 && rR >= 20 ? Object.keys({ ...sgF, ...sgT }).map((b) => ({ b, c: catOf(b), top: (sgT[b] || 0) / rT, rest: ((sgF[b] || 0) - (sgT[b] || 0)) / rR, me: mine && S.rounds ? (S.sg[b] || 0) / S.rounds : null })) : [];
  for (const r of ranges) r.d = r.top - r.rest;
  /* (update 1078) the parts of the game from the numbers saved at Rebuild maps (one rule for Home, Course Insights and the PDF:
     a par 3's tee shot is an approach); a course not rebuilt yet: its ranges added up, as before */
  const SC = I.sg?.cat, scOk = !!(SC?.field && rT >= 4 && rR >= 20), meC = mine && S?.cat?.rds ? S.cat : null;
  const cat = scOk ? CATS.map((c) => ({ c, top: (SC.top[c] || 0) / rT, rest: ((SC.field[c] || 0) - (SC.top[c] || 0)) / rR, me: mine ? (meC ? (meC[c] || 0) / meC.rds : ranges.filter((r) => r.c === c).reduce((t, r) => t + (r.me || 0), 0)) : null, rs: ranges.filter((r) => r.c === c) }))
    : CATS.map((c) => { const rs = ranges.filter((r) => r.c === c); return rs.length ? { c, top: rs.reduce((t, r) => t + r.top, 0), rest: rs.reduce((t, r) => t + r.rest, 0), me: mine ? rs.reduce((t, r) => t + (r.me || 0), 0) : null, rs } : null; }).filter(Boolean);
  for (const x of cat) x.d = x.top - x.rest;
  const catS = [...cat].sort((a, b) => b.d - a.d);
  // ---- Talking Points ----
  if (catS.length >= 2) {
    const top = catS[0], low = catS.at(-1), kb = [...ranges].filter((r0) => r0.c === top.c).sort((a, b) => b.d - a.d)[0] /* (update 1277: inside the deciding part) */, w = CATW[top.c];
    out.talk.push({ kick: "Talking point", title: `${nm} is ${/^[aeiou]/i.test(w) ? "an" : "a"} ${w} week`,
      lines: [`The top 10 here gain ${p2(top.d)} per round more than the rest of the field in ${CATN[top.c].toLowerCase()}, the most of any part of the game`,
        kb ? `The skill that decides it: ${CATN[kb.c].toLowerCase()}${kb.c === "OTT" ? "" : ` from ${kb.b}`}, worth ${p2(kb.d)} per round between the top 10 and the rest` : null,
        `It matters least in ${CATN[low.c].toLowerCase()} (${p2(low.d)} per round)`,
        mine ? `${who.label} here: ${p2(top.me)} per round in ${CATN[top.c].toLowerCase()}, against the top 10’s ${p2(top.top)}` : null].filter(Boolean),
      chart: { type: "pair", la: "Top 10", lb: mine ? first : "Rest of the field", rows: CATS.map((c) => cat.find((x) => x.c === c)).filter(Boolean).map((x) => ({ k: CATN[x.c], a: x.top, b: mine ? x.me : x.rest })) } });
  }
  const hs = Object.entries(I.holes).map(([h, X]) => { const f = X.field || {}, n = f.n || 0; return n >= 20 ? { h: Number(h), par: X.par, n, avg: f.sum / n, b: ((f.e || 0) + (f.b || 0)) / n, e: (f.e || 0) / n /* (update 1144: eagles or better, a share) */, g: (f.g || 0) / n, d2: (X.dbl?.[0] || 0) / n, top: X.top, f } : null; }).filter(Boolean).sort((a, b) => a.h - b.h);
  if (hs.length >= 9) {
    const rows = hs.map((o) => ({ h: o.h, par: o.par, f: o.b - o.g, b: o.b, e: o.e, g: o.g, d2: o.d2 })), by = [...rows].sort((a, b) => b.f - a.f), hi = by[0], lo = by.at(-1);
    const blow = rows.filter((o) => o.d2 >= 0.06).sort((a, b) => b.d2 - a.d2).slice(0, 3); for (const o of blow) o.blow = true;
    const parG = [3, 4, 5].map((pp) => { const xs = hs.filter((o) => o.par === pp); if (!xs.length) return null; const av = (f) => xs.reduce((t, o) => t + f(o), 0) / xs.length;
      return { pp, n: xs.length, f: av((o) => o.b - o.g), b: av((o) => o.b), g: av((o) => o.g), toPar: xs.reduce((t, o) => t + o.avg, 0), up: xs.filter((o) => o.b - o.g > 0.02).length }; }).filter(Boolean).sort((a, b) => b.f - a.f);
    const pn = (g) => `par ${g.pp}${g.n === 1 ? "" : "s"}`;
    const parLine = parG.length >= 2 && parG[0].f - parG[1].f >= 0.15 && parG[0].f >= 0.05 && parG[0].up * 2 >= parG[0].n
      ? `The ${pn(parG[0])} are where the scoring is: ${parG[0].up === parG[0].n ? `all ${parG[0].n} lean birdie` : `${parG[0].up} of ${parG[0].n} lean birdie`} (average index ${idxS(parG[0].f)}; ${p2(parG[0].toPar)} to par a round across them), against ${parG.slice(1).map((g) => `the ${pn(g)} ${idxS(g.f)} (${p2(g.toPar)})`).join(" and ")}` : null;
    out.talk.push({ kick: "Aggressiveness", title: `Attack No. ${hi.h}, hold back on No. ${lo.h}`,
      lines: [parLine, `No. ${hi.h} (par ${hi.par}): the field makes birdie or better ${pc(hi.b)} of the time and bogey or worse ${pc(hi.g)} (index ${idxS(hi.f)})`,
        `No. ${lo.h} (par ${lo.par}): ${pc(lo.b)} birdie or better, ${pc(lo.g)} bogey or worse (${idxS(lo.f)})`,
        blow.length ? `Blow-up holes to avoid: ${blow.map((o) => `No. ${o.h} (${pc(o.d2)} double bogey or worse)`).join(", ")}` : "No blow-up holes: none has 6% or more doubles or worse",
        "Index: birdie or better % minus bogey or worse %, the field’s"].filter(Boolean),
      chart: { type: "agg", rows } });
  }
  // ---- Player Outlook ----
  /* (update 1620) the rounds these come from: the map's own shot-by-shot rounds (one tournament's set-up), which can be fewer than
     the rounds played at the course (another tournament's week there is on that tournament's map) */
  /* (update 1635) and which years they're from: a map can hold years the stats file doesn't (its Rounds here counts the stats file's) */
  const yrs = Object.entries(S.rdYears || {}).sort((a, b) => a[0].localeCompare(b[0])), yrTxt = yrs.length ? `: ${yrs.map(([y, n]) => (yrs.length > 1 ? `${y} \u00d7${n}` : y)).join(", ")}` : "";
  const rdsTxt = `${S.rounds} round${S.rounds === 1 ? "" : "s"}${yrTxt}`;
  if (mine) {
    const my = H.filter((x) => x.me?.n && x.field?.n).map((x) => ({ h: x.h, par: x.par, n: x.me.n, avg: x.me.sum / x.me.n, fa: x.field.sum / x.field.n, b: ((x.me.e || 0) + (x.me.b || 0)) / x.me.n, g: (x.me.g || 0) / x.me.n, fb: ((x.field.e || 0) + (x.field.b || 0)) / x.field.n, fg: (x.field.g || 0) / x.field.n }));
    if (my.length >= 9) {
      const sum = (f) => my.reduce((t, x) => t + f(x), 0), myTP = sum((x) => x.avg), fTP = sum((x) => x.fa), ok = my.filter((x) => x.n >= 2);
      const worst = [...ok].sort((a, b) => (b.avg - b.fa) - (a.avg - a.fa))[0], best = [...ok].sort((a, b) => (a.avg - a.fa) - (b.avg - b.fa))[0];
      out.player.push({ kick: "Player outlook", title: `How ${nm} plays for ${who.label}`,
        lines: [`${p2(myTP)} to par per round over these ${my.length} holes (${rdsTxt} with shot-by-shot data on this map), against the field’s ${p2(fTP)}: ${myTP <= fTP ? `${(fTP - myTP).toFixed(2)} a round better` : `${(myTP - fTP).toFixed(2)} a round worse`}`,
          `${sum((x) => x.b).toFixed(1)} birdies and ${sum((x) => x.g).toFixed(1)} bogeys a round (the field: ${sum((x) => x.fb).toFixed(1)} and ${sum((x) => x.fg).toFixed(1)})`,
          worst ? `Toughest for ${first}: No. ${worst.h} (par ${worst.par}), ${p2(worst.avg)} to par on average against the field’s ${p2(worst.fa)} (${worst.n} plays)` : null,
          best && best !== worst ? `Best for ${first}: No. ${best.h} (par ${best.par}), ${p2(best.avg)} to par against the field’s ${p2(best.fa)} (${best.n} plays)` : null].filter(Boolean),
        chart: { type: "pair", la: "Field", lb: first, unit: "to par", rows: my.map((x) => ({ k: `No. ${x.h}`, a: x.fa, b: x.avg, lowGood: true })) } });
    }
    if (cat.length >= 2 && S.rounds) {
      const vs = cat.map((x) => ({ ...x, v: x.me - x.rest })).sort((a, b) => b.v - a.v), g = vs[0], l = vs.at(-1);
      out.player.push({ kick: "Player outlook", title: `${first}’s game here: strongest in ${CATN[g.c].toLowerCase()}`,
        lines: [`${CATN[g.c]}: ${p2(g.me)} strokes gained per round here, against ${p2(g.rest)} for the rest of the field and ${p2(g.top)} for the top 10`,
          `${CATN[l.c]}: ${p2(l.me)} per round, against the rest’s ${p2(l.rest)} and the top 10’s ${p2(l.top)}`,
          `From ${rdsTxt} with shot-by-shot data on this map, strokes gained against this course’s own field`],
        chart: { type: "pair", la: "Top 10", lb: first, rows: CATS.map((c) => cat.find((x) => x.c === c)).filter(Boolean).map((x) => ({ k: CATN[x.c], a: x.top, b: x.me })) } });
    }
  }
  /* (update 1484) Course Insights' Skill Importance: all four parts in the game's order, each its total then its distances */
  out.skillAll = cat.map((x) => { const rs = [...x.rs].sort((a, b) => ydsOf(a.b) - ydsOf(b.b));
    return { c: x.c, decides: catS[0]?.c === x.c, chart: { type: "pair", la: "Top 10", lb: mine ? first : "Rest of the field", rows: [{ k: "Total", a: x.top, b: mine ? x.me : x.rest }, ...(rs.length > 1 ? rs.map((r) => ({ k: r.b, a: r.top, b: mine ? r.me : r.rest })) : [])] } }; });
  // ---- Skill Importance: each part of the game (biggest edge first), its distances ----
  /* (update 1598) each one its own place, not "what wins" three times: which part decides it, then the next, and its share of the Top 10's edge */
  const gapAll = catS.reduce((t, x) => t + Math.max(0, x.d), 0);
  const rankT = (x, i) => { const sh = gapAll > 0 && x.d > 0 ? ` (${Math.round((100 * x.d) / gapAll)}% of their edge)` : "", nmC = CATN[x.c];
    return i === 0 ? `${nmC} decides it at ${nm}: the top 10 gain ${p2(x.d)} a round more${sh}` : i === 1 ? `Next most: ${nmC.toLowerCase()}, ${p2(x.d)} a round${sh}` : `Then ${nmC.toLowerCase()}, ${p2(x.d)} a round${sh}`; };
  for (const [i, x] of catS.slice(0, 3).entries()) {
    const rs = [...x.rs].sort((a, b) => (x.c === "PUTT" ? ydsOf(a.b) - ydsOf(b.b) : ydsOf(a.b) - ydsOf(b.b)));
    const kb = [...x.rs].sort((a, b) => b.d - a.d)[0];
    out.skill.push({ kick: "Skill importance", title: rankT(x, i),
      lines: [`Top 10 ${p2(x.top)} a round in ${CATN[x.c].toLowerCase()}, the rest of the field ${p2(x.rest)}`,
        rs.length > 1 && kb ? `Most of it from ${kb.b}: ${p2(kb.d)} per round` : null,
        mine ? `${who.label}: ${p2(x.me)} per round here` : null].filter(Boolean),
      chart: rs.length > 1 ? { type: "pair", la: "Top 10", lb: mine ? first : "Rest of the field", rows: rs.map((r) => ({ k: r.b, a: r.top, b: mine ? r.me : r.rest })) } : null });
  }
  // ---- Hole Strategy ----
  // (update 1067) the blow-up holes first: 6%+ of plays a double bogey or worse, flagged ⚠
  const blowH = hs.filter((o) => o.d2 >= 0.06).sort((a, b) => b.d2 - a.d2);
  if (blowH.length) out.hole.push({ kick: "⚠ Blow-up holes", tone: "warn", title: `⚠ Avoid the big number on ${blowH.slice(0, 3).map((o) => `No. ${o.h}`).join(", ")}`,
    lines: [...blowH.slice(0, 4).map((o) => `No. ${o.h} (par ${o.par}): ${pc(o.d2)} double bogey or worse, ${pc(o.g)} bogey or worse, ${pc(o.b)} birdie or better`), "6% or more of the field’s plays a double bogey or worse: take the safe line, a bogey is fine"] });
  else if (hs.length >= 9) out.hole.push({ kick: "Blow-up holes", tone: "good", title: "No blow-up holes here", lines: ["None has 6% or more doubles or worse: the big number rarely comes"] });
  const hn = (x) => `No. ${x.h} (par ${x.par}${x.yds ? `, ${x.yds} yds` : ""})`;
  const HH = H.filter((x) => x.toPar != null);
  if (HH.length >= 9) {
    const hard = [...HH].sort((a, b) => b.toPar - a.toPar), easy = [...HH].sort((a, b) => a.toPar - b.toPar);
    out.hole.push({ kick: "Hole strategy", tone: "bad", title: `The hardest hole: ${hn(hard[0])}, ${p2(hard[0].toPar)} against par`, lines: [`Then No. ${hard[1].h} (${p2(hard[1].toPar)}) and No. ${hard[2].h} (${p2(hard[2].toPar)}) · the field’s scoring`] });
    out.hole.push({ kick: "Hole strategy", tone: "good", title: `Birdie chances: ${hn(easy[0])}, ${p2(easy[0].toPar)}`, lines: [`Then No. ${easy[1].h} (${p2(easy[1].toPar)}) and No. ${easy[2].h} (${p2(easy[2].toPar)}) · the field’s scoring`] });
    const byPar = [3, 4, 5].map((pp) => { const xs = HH.filter((x) => x.par === pp); return xs.length ? [pp, xs.reduce((t, x) => t + x.toPar, 0) / xs.length, xs.length] : null; }).filter(Boolean);
    if (byPar.length >= 2) { const bp = [...byPar].sort((a, b) => a[1] - b[1])[0];
      out.hole.push({ kick: "Hole strategy", tone: "good", title: `Par ${bp[0]}s are the scoring holes: ${p2(bp[1])} a hole`, lines: [`${byPar.map(([pp, v, n]) => `Par ${pp}s ${p2(v)} (${n})`).join(" · ")} · the course plays ${p2(HH.reduce((t, x) => t + x.toPar, 0))} against par for the field`] }); }
  }
  if (hs.length >= 9) {
    const A = [...hs].map((o) => ({ ...o, idx: o.b / Math.max(0.01, o.g) })).sort((a, b) => b.idx - a.idx), atk = A[0], dfd = A.at(-1);
    out.hole.push({ kick: "Hole strategy", tone: "good", title: `Attack No. ${atk.h} (par ${atk.par}): ${pc1(atk.b)} birdies against ${pc1(atk.g)} bogeys`, lines: [`Best birdie to bogey ratio on the course (${atk.idx.toFixed(1)} to 1)${A[1] ? `; then No. ${A[1].h} (${A[1].idx.toFixed(1)})` : ""} · ${atk.n} plays`] });
    out.hole.push({ kick: "Hole strategy", tone: "bad", title: `Defend No. ${dfd.h} (par ${dfd.par}): ${pc1(dfd.g)} bogeys against ${pc1(dfd.b)} birdies`, lines: [`Worst birdie to bogey ratio on the course (${dfd.idx.toFixed(2)} to 1)${A.at(-2) ? `; then No. ${A.at(-2).h} (${A.at(-2).idx.toFixed(2)})` : ""} · par is a good score here`] });
    const E = hs.map((o) => { const t = o.top || {}, tn = t.n || 0, rn = o.f.n - tn; return tn >= 10 && rn >= 30 ? { h: o.h, d: t.sum / tn - (o.f.sum - t.sum) / rn } : null; }).filter(Boolean).sort((a, b) => a.d - b.d);
    if (E.length >= 3 && E[0].d < 0) out.hole.push({ kick: "Hole strategy", tone: "good", title: `Where the top 10 win it: No. ${E[0].h}, ${Math.abs(E[0].d).toFixed(2)} strokes a play lower than the rest`, lines: [`Their biggest scoring edge on a hole${E[1] && E[1].d < 0 ? `, then No. ${E[1].h} (${Math.abs(E[1].d).toFixed(2)} lower)` : ""}${catS[0] ? ` · by part of the game, ${CATN[catS[0].c].toLowerCase()}: ${p2(catS[0].d)} per round more than the rest` : ""}`] });
  }
  const F = H.filter((x) => x.fwy != null && x.fwy >= 0.1).sort((a, b) => b.fwy - a.fwy);
  if (F.length) out.hole.push({ kick: "Hole strategy", tone: "bad", title: `Find the fairway on No. ${F[0].h}: missing it costs ${p2(F[0].fwy)} strokes`, lines: F[1] ? [`Then No. ${F[1].h} (${p2(F[1].fwy)})${F[2] ? ` and No. ${F[2].h} (${p2(F[2].fwy)})` : ""}`] : [] /* (update 1367) */ });
  const G = Object.entries(I.holes).map(([h, X]) => { const g = X.go?.go, l = X.go?.lay; return X.par >= 5 && g && l && g[0] >= 10 && l[0] >= 10 ? { h: Number(h), ng: g[0], nl: l[0], d: l[1] / l[0] - g[1] / g[0] } : null; }).filter(Boolean).sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  if (G.length) { const g = G[0], go = g.d > 0;
    out.hole.push({ kick: "Hole strategy", tone: go ? "good" : "bad", title: `No. ${g.h}: ${go ? "go for it in two" : "lay up"}, ${Math.abs(g.d).toFixed(2)} strokes a hole lower`, lines: [`Went for the green with the second shot: ${g.ng} plays · laid up: ${g.nl}${G[1] ? ` · also No. ${G[1].h}: ${G[1].d > 0 ? "go for it" : "lay up"} (${Math.abs(G[1].d).toFixed(2)})` : ""}`] }); }
  // the pin where the worst miss of the green costs most against the best (Cal's read on Strategy Maps)
  const num = (x) => (x == null ? null : Number(x)), cal = [];
  for (const [h, X] of Object.entries(I.holes)) for (const [pid, R] of Object.entries(X?.strategy || {})) { if (pid === "*" || !R?.items) continue;
    const bI = R.items.find((it) => it.h === "Best miss"), wI = R.items.find((it) => it.h === "Worst miss"); if (!bI || !wI) continue;
    const bm = /miss the green, miss (.+?): ([\d.]+) \((?:only )?(\d+) samples?\)/.exec(bI.t || ""), wm = /Worst: (.+?) \(([\d.]+), (?:only )?(\d+) samples?\)/.exec(wI.t || ""); if (!bm || !wm) continue;
    const best = { lab: bm[1], v: num(bm[2]), n: num(bm[3]) }, worst = { lab: wm[1], v: num(wm[2]), n: num(wm[3]) };
    if (worst.n >= 8 && worst.v - best.v >= 0.15) cal.push({ h: Number(h), pid, best, worst, spread: worst.v - best.v }); }
  cal.sort((a, b) => b.spread - a.spread);
  if (cal.length) { const x = cal[0], pn0 = pinName ? pinName(x.h, x.pid) : null, pinT = pn0 ? `, ${/\bpin\b/i.test(pn0) ? pn0 : `${pn0} pin`}` : "";
    out.hole.push({ kick: "Hole strategy", tone: "bad", title: `No. ${x.h}${pinT}: if you miss the green, don’t miss ${x.worst.lab}`, lines: [`Average score on the hole from there: ${x.worst.v.toFixed(2)} (${x.worst.n} shots), against ${x.best.v.toFixed(2)} when the miss is ${x.best.lab} (${x.best.n} shots): ${x.spread.toFixed(2)} strokes a hole`] }); }
  return out;
}
