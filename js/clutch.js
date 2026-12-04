// (update 916) Clutch: how players score when a tournament is on the line, from every saved scorecard (results/cards/*.json).
// For every finished event with scorecards:
//   • each round, each player's score against that round's field average (strokes better than the field: + is better);
//     his usual level is the average of all his rounds
//   • in contention (update 1036): within 3 shots of the lead during the weekend (the last two rounds), hole by hole: a hole
//     counts when he's within 3 standing on its tee (everyone counted through the same holes; tee times aren't in the cards),
//     so a round can be partly in contention. Each such hole against the field's average on it. Also the share of all his
//     weekend holes played in contention
//   • the 54-hole lead (alone or shared) and whether he converted it; wins from behind and how far back he started
//   • a lead let slip: alone in the lead going into the final round or after any hole of it (in number order), and not the winner
// Clutch = his weekend holes in contention (per 18) against his usual round, pulled toward 0 by how few there are (+ rises to it).
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function clutchFrom(events) {
  const P = new Map(), get = (pid, name) => P.get(pid) || P.set(pid, { pid, name, rounds: 0, gainSum: 0, byCode: {}, cont: [], wk: [], fg: [], fin: [], leads: 0, leadWins: 0, wins: 0, winsBehind: 0, maxBackWon: 0, blown: [], events: 0, winList: [] }).get(pid);
  for (const ev of events) {
    const C = ev.cards; if (!C?.rounds) continue;
    const R = Object.keys(C.rounds).map(Number).filter((r) => Object.keys(C.rounds[r] || {}).length).sort((a, b) => a - b);
    if (R.length < 3 || !C.final) continue;
    const par = C.par?.every((p) => p > 0) ? C.par : null; if (!par) continue;
    const parT = par.reduce((a, b) => a + b, 0), fr = R.at(-1), pre = R.slice(0, -1), nameOf = (pid) => C.names?.[pid] || pid;
    const tot = (r, pid) => { const s = C.rounds[r]?.[pid]; return s && s.length === 18 && s.every((v) => v > 0) ? s.reduce((a, b) => a + b, 0) : null; };
    // each round against its field
    const fieldAvg = {}; for (const r of R) { const xs = Object.keys(C.rounds[r]).map((p) => tot(r, p)).filter((v) => v != null); fieldAvg[r] = mean(xs); }
    for (const r of R) for (const pid of Object.keys(C.rounds[r])) { const t = tot(r, pid); if (t == null || fieldAvg[r] == null) continue; const o = get(pid, nameOf(pid)); o.rounds++; o.gainSum += fieldAvg[r] - t; o.byCode[ev.code || "R"] = (o.byCode[ev.code || "R"] || 0) + 1; }
    // into the final round: the cut-makers' scores after the earlier rounds
    const made = Object.keys(C.rounds[fr]).filter((pid) => tot(fr, pid) != null && pre.every((r) => tot(r, pid) != null));
    if (made.length < 10) continue;
    const before = new Map(made.map((pid) => [pid, pre.reduce((a, r) => a + tot(r, pid), 0)])), lead = Math.min(...before.values());
    const final = new Map(made.map((pid) => [pid, before.get(pid) + tot(fr, pid)])), best = Math.min(...final.values());
    const bWin = (ev.board || []).find((b) => /^1$/.test(String(b.pos || "").trim()));
    const winner = bWin && made.includes(String(bWin.pid)) ? String(bWin.pid) : [...final].filter(([, v]) => v === best).length === 1 ? [...final].find(([, v]) => v === best)[0] : null;
    const posOf = (pid) => { const b = (ev.board || []).find((x) => String(x.pid) === pid); if (b?.pos) return String(b.pos); const v = final.get(pid), ahead = [...final.values()].filter((x) => x < v).length, tied = [...final.values()].filter((x) => x === v).length > 1;
      return pid === winner ? "1" : `${tied ? "T" : ""}${1 + ahead + (winner && ahead === 0 ? 1 : 0)}`; }; /* (update 1042: ties as T; with no official board, a tie for the lead stays T1 (the playoff isn't in the shots)) */
    const nLead = [...before.values()].filter((v) => v === lead).length;
    // (update 1036) the weekend (the last two rounds) hole by hole, in number order: a hole is played in contention when, standing
    // on its tee, he's within 3 of the lead (everyone counted through the same number of holes of that round). Each hole against
    // the field's average on it. Also anyone who held the final-round lead alone, going in or after any hole, and didn't win.
    const wk = R.slice(-2), run = new Map(made.map((pid) => [pid, R.slice(0, -2).reduce((a, r) => a + tot(r, pid), 0)]));
    const W = new Map(made.map((pid) => [pid, { n: 0, g: 0, by: {}, first: null, f9: false }])), slip = new Map();
    const look = (h) => { const xs = [...run].sort((a, b) => a[1] - b[1]);
      if (winner && xs.length >= 2 && xs[0][1] !== xs[1][1] && xs[0][0] !== winner) { const m = xs[1][1] - xs[0][1], o = slip.get(xs[0][0]); if (!o || m > o.margin) slip.set(xs[0][0], { margin: m, hole: h + 1, last: Math.max(h + 1, o?.last ?? 0), start: o?.start ?? (h < 0 ? m : null) }); else { o.last = Math.max(o.last ?? 0, h + 1); } } }; /* (update 1100) last: the last hole after which he led alone (0: only going in), so where the lead went; start: his lead going in */
    for (const r of wk) {
      const S = C.rounds[r], hAvg = par.map((_, h) => mean(made.map((pid) => S[pid][h])));
      if (r === fr) look(-1);
      for (let h = 0; h < 18; h++) {
        const ld = Math.min(...run.values());
        for (const pid of made) { const v = S[pid][h], w = W.get(pid);
          if (run.get(pid) - ld <= 3) { w.n++; w.g += hAvg[h] - v; w.by[r] = (w.by[r] || 0) + 1; w.first ??= { r, h: h + 1 }; if (r === fr && h >= 9) w.f9 = true; }
          run.set(pid, run.get(pid) + v); }
        if (r === fr) look(h);
      }
    }
    for (const pid of made) { const o = get(pid, nameOf(pid)), w = W.get(pid); o.events++;
      const back = before.get(pid) - lead;
      if (pid === winner) { o.wins++; o.winList.push({ ev: ev.name, year: ev.year, start: ev.start, end: ev.end, est: !!ev.est, back, fr: tot(fr, pid), gain: fieldAvg[fr] - tot(fr, pid) }); /* (update 935: which ones) */ if (back > 0) { o.winsBehind++; o.maxBackWon = Math.max(o.maxBackWon, back); } }
      if (back === 0) { o.leads++; if (pid === winner) o.leadWins++; }
      o.wk.push({ year: ev.year, holes: wk.length * 18, cont: w.n, est: !!ev.est });
      o.fin.push({ ev: ev.name, year: ev.year, start: ev.start, end: ev.end, pos: posOf(pid), total: final.get(pid) - R.length * parT, est: !!ev.est }); /* (update 1042: each finish, for events with no official result) */
      // (update 1041) a final grouping: top 2 going into the final round (fewer than 2 players ahead of him; ties count)
      if ([...before.values()].filter((v) => v < before.get(pid)).length < 2) o.fg.push({ ev: ev.name, year: ev.year, start: ev.start, end: ev.end, est: !!ev.est, back, shared: back === 0 && nLead > 1, fr: tot(fr, pid), par: parT, pos: posOf(pid), won: pid === winner });
      if (w.n) o.cont.push({ ev: ev.name, year: ev.year, start: ev.start, end: ev.end, est: !!ev.est, back, shared: back === 0 && nLead > 1, holes: w.n, wkH: wk.length * 18,
        byRound: wk.map((r) => w.by[r] || 0), rounds: wk, first: w.first, f9: w.f9, /* (update 1041: in contention on any of holes 10-18 of the final round) */ gainSum: w.g, gain: (w.g / w.n) * 18, fr: tot(fr, pid), par: parT, pos: posOf(pid), won: pid === winner }); }
    // (update 1039) a missed cut is a weekend not in contention (no weekend holes, so the holes share is unchanged)
    { const mk = new Set(made); for (const pid of Object.keys(C.rounds[R[0]] || {})) if (!mk.has(pid) && tot(R[0], pid) != null) { const o = get(pid, nameOf(pid)); o.wk.push({ year: ev.year, holes: 0, cont: 0, mc: true, est: !!ev.est }); o.fin.push({ ev: ev.name, year: ev.year, start: ev.start, end: ev.end, pos: R.slice(0, 2).every((r) => tot(r, pid) != null) ? "CUT" : "WD", est: !!ev.est }); } }
    // a lead let slip: held alone (going in, hole 0, or after any hole) by a player who didn't win (update 1010: was 2+ clear only)
    {      for (const [pid, s] of slip) get(pid, nameOf(pid)).blown.push({ ev: ev.name, year: ev.year, start: ev.start, end: ev.end, est: !!ev.est, ...s, pos: posOf(pid) }); }
  }
  for (const o of P.values()) { o.usual = o.rounds ? o.gainSum / o.rounds : null; o.code = Object.entries(o.byCode).sort((a, b) => b[1] - a[1] || (a[0] === "R" ? -1 : 1))[0]?.[0] || "R"; numbers(o); }
  return P;
}
// the numbers each player gets (from his rounds and his final rounds in contention)
function numbers(o) {
  // (update 1036) by the hole: his strokes better than the field on weekend holes in contention, per 18 holes, against his usual
  // round; pulled toward 0 as if 54 ordinary holes (3 rounds) were added
  const n = o.cont.length, H = o.cont.reduce((t, c) => t + c.holes, 0), G = o.cont.reduce((t, c) => t + c.gainSum, 0);
  o.contN = n; o.contH = H; o.weight = H / (H + 54);
  o.wkH = o.wk.reduce((t, x) => t + x.holes, 0); o.wkC = o.wk.reduce((t, x) => t + x.cont, 0); o.contPct = o.wkH ? o.wkC / o.wkH : null;
  o.contGain = H ? (G / H) * 18 : null;
  o.clutchRaw = H && o.usual != null ? o.contGain - o.usual : null;
  o.clutch = o.clutchRaw != null ? o.clutchRaw * o.weight : null;
  o.contWins = o.cont.filter((c) => c.won).length;
  o.f9N = o.cont.filter((c) => c.f9).length; o.fgN = o.fg.length; /* (update 1041) */
  o.label = labelOf(o);
}
/** (update 1036) the share of his weekend holes played in contention, in the seasons given (null: all) */
export function contShare(o, year = null) { const xs = (o?.wk || []).filter((x) => year == null || year === "all" || String(x.year) === String(year)), h = xs.reduce((t, x) => t + x.holes, 0);
  return h ? { pct: xs.reduce((t, x) => t + x.cont, 0) / h, cont: xs.reduce((t, x) => t + x.cont, 0), holes: h } : null; }

/** (update 1007) every label and what earns it, in the order they're checked (a player gets the first that fits) */
export const CLUTCH_TYPES = [
  ["closer", "Closer", "Won at least 60% of his 54-hole leads (2 or more leads), and Clutch isn't negative."],
  ["riser", "Rises to it", "In contention 4+ times and Clutch is +0.60 or better: he plays clearly better than usual on weekend holes in contention."],
  ["fader", "Struggles with the lead", "Had the 54-hole lead 2+ times and never converted it."],
  ["fader", "Leads slip away", "Held the lead alone going into a final round or during it, and didn't win, 2+ times."],
  ["fader", "Fades under pressure", "In contention 4+ times and Clutch is \u22120.60 or worse: clearly worse than usual on weekend holes in contention."],
  ["chaser", "Wins from behind", "Has won from behind, but hasn't converted any of his 54-hole leads."],
  ["chaser", "Comes from behind", "Has 2+ wins from behind going into the final round."],
];
/** a plain-words label, only where the record is long enough to say it */
export function labelOf(o) {
  if (o.leads >= 2 && o.leadWins / o.leads >= 0.6 && (o.clutch ?? 0) >= 0) return { k: "closer", t: "Closer", why: `Converted ${o.leadWins} of ${o.leads} 54-hole leads` };
  if (o.contN >= 4 && (o.clutch ?? 0) >= 0.6) return { k: "riser", t: "Rises to it", why: `${fmt(o.clutchRaw)} per 18 holes better than usual on weekend holes in contention (${o.contN} times)` };
  if (o.leads >= 2 && o.leadWins === 0) return { k: "fader", t: "Struggles with the lead", why: `0 of ${o.leads} 54-hole leads converted` };
  if (o.blown.length >= 2) return { k: "fader", t: "Leads slip away", why: `Led a final round alone and didn't win ${o.blown.length} times` };
  if (o.contN >= 4 && (o.clutch ?? 0) <= -0.6) return { k: "fader", t: "Fades under pressure", why: `${fmt(o.clutchRaw)} per 18 holes worse than usual on weekend holes in contention (${o.contN} times)` };
  if (o.winsBehind >= 1 && o.leads >= 1 && o.leadWins === 0) return { k: "chaser", t: "Wins from behind", why: `${o.winsBehind} win${o.winsBehind === 1 ? "" : "s"} from behind, none from the front` };
  if (o.winsBehind >= 2) return { k: "chaser", t: "Comes from behind", why: `${o.winsBehind} wins from behind (up to ${o.maxBackWon} back)` };
  return null;
}
const fmt = (v) => (v == null ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`);
export { fmt as clutchFmt };
