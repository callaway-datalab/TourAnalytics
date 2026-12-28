// (update 817) Stats' own tabs beyond Full stats / Focus / Tournament Results: Overview (the player's page), Course Fit (every
// course and tournament ranked for them) and Practice & Goals (the practice week, the practice sessions and the goals).
// Each is for the player Stats has (the header's player); the dashboard keeps what's drawn here while it redraws.
import { el, mount } from "./ui.js";

const flash = () => {};
/* (update 1499) a team member (or the admin in their portal): their own bag and practice are always a tab ("My bag",
   "Mine"), with the picked player's beside it; null for anyone else (and a team member with no rounds key of their own) */
async function teamOwn(pv) {
  if (!(pv && (pv.role || pv.self || pv.teamSelf))) return null;
  const [{ effectiveTeam }, { getState }] = await Promise.all([import("./preview.js"), import("./auth.js")]);
  const S = getState(), T = effectiveTeam(S); if (!T.isTeam || !T.selfKey) return null;
  return { key: T.selfKey, label: T.preview ? (T.name || "Them") : (S.profile?.name || "Me"), preview: !!T.preview,
    pv: T.preview ? { key: T.uid, label: T.name || "Them", teamOwn: true } : null };
}
export async function fill(box, kind, me, { st, S = null, f = null }) {
  if (kind === "equip") { if (!window.__taEquip) { mount(box, el("div", { class: "ip ip-embed" }, el("p", { class: "muted" }, "Equipment isn't open for your account. Ask Callaway to turn it on."))); return; } const m = await import("./views/equipment.js"); return m.equipTab(box, me || null); } // (update 1049)
  if (kind === "scout" && !me) { if (!window.__taScout) return; const m = await import("./views/scouting.js"); return m.scoutTab(box, null, ""); } // (update 928: no player picked)
  const pv = window.__previewClient || null, name = me.label || me.key.replace(/^c_/, "");
  if (kind === "overview") { const m = await import("./views/dossier.js"); return m.overview(box, me.key, name); }
  if (kind === "scout" && !window.__taScout) { mount(box, el("div", { class: "ip ip-embed" }, el("p", { class: "muted" }, "Scouting isn't open for your account. Ask Callaway to turn it on."))); return; } // (update 891)
  if (kind === "scout") { const m = await import("./views/scouting.js"); return m.scoutTab(box, me.key, name); } // (update 889)
  if (kind === "fit") { const m = await import("./views/courseFit.js"); return m.fitTab(box, me.key, name); }
  // (update 829) What's in the Bag, for the player Stats has
  // (update 829) What's in the Bag, for the player Stats has; (update 830) and a switch to your own bag ("My bag")
  if (kind === "bag") {
    const st0 = window.__authState || {}, myKey = st0.isAdmin && !st0.profile?.clientKey ? `a_${st0.user?.uid}` : st0.profile?.clientKey;
    const isPlayer = !st0.isAdmin && !st0.isTeam && st0.profile?.kind !== "analyst", own = await teamOwn(pv), canMine = me.own ? false : own ? me.key !== own.key : !isPlayer && !pv && me.key !== myKey;
    const inner = el("div", { class: "st-bag" }), sw = el("div", { class: "ip ip-embed st-pg-top" });
    const show = async (mine) => {
      if (canMine) mount(sw, el("div", { class: "pp-tabs st-pg-pills st-whose", role: "group", "aria-label": "Whose bag", style: "--n:2" }, [[false, `${name}’s bag`], [true, "My bag"]].map(([v, l]) => { const b = el("button", { type: "button", class: `pp-tab${v === mine ? " on" : ""}`, "aria-pressed": String(v === mine) }, l); b.addEventListener("click", () => { if (v !== mine) show(v); }); return b; }))); /* (update 1646: a toggle like From the data / Make your own / Goals) */
      mount(inner, el("p", { class: "muted center" }, "Loading…"));
      try { await (await import("./views/witb.js")).render(inner, { flash, previewClient: mine && own && !own.preview ? null : pv, playerKey: mine ? null : me.key, playerLabel: name, embedded: true, mine }); }
      catch (e) { console.error(e); mount(inner, el("p", { class: "muted center" }, "Couldn’t open What’s in the Bag just now.")); } };
    mount(box, [sw, inner]); await show(!!me.own || (!!own && me.key === own.key)); return; /* (update 1499: their own: My bag) */
  }
  // (update 827) Compare, on the Stats page (it opens on the header's player, as on its own page)
  if (kind === "compare") { const inner = el("div", { class: "st-cmp" }); mount(box, inner); try { await (await import("./views/comparisons.js")).render(inner, { previewClient: pv, flash, routeId: "comparisons" }); } catch (e) { console.error(e); mount(inner, el("p", { class: "muted center" }, "Couldn’t open Compare just now.")); } return; }
  /* (update 1168) Practice & Goals: From the data (three sources of recommendations), Make your own, Goals */
  const PARTS = [["week", "From the data"], ["practice", "Make your own"], ["lm", "Launch Monitor Uploads"], ["goals", "Tournament Goals"]]; /* (update 1662) Launch Monitor Uploads up here; Tournament Goals */
  const SRC = [["season", "Season & lately"], ["recent", "Recent vs best"], ["worst", "Worst rounds"]];
  const body = el("div", { class: "st-pg-body" });
  const pills = el("div", { class: "pp-tabs", role: "group", "aria-label": "Practice & Goals", style: `--n:${PARTS.length}` });
  /* (update 1180) whose: one switch at the top for all three (the header player's or mine) */
  const st0 = window.__authState || {}, D0 = await import("./views/dataEntry.js"), own = await teamOwn(pv), myKey = own ? own.key : D0.myEntryKey(st0), myLabel = own ? own.label : D0.myName(st0);
  const both = own ? me.key !== own.key : !pv && (st0.isAdmin || st0.isTeam) && !!myKey && me.key !== myKey;
  const mineOn = () => both && !!st.pgMine;
  const whose = el("div", { class: "pp-tabs st-pg-pills st-whose", role: "group", "aria-label": "Whose practice", style: "--n:2" }); /* (update 1646: a toggle) */
  const chipRow = (label, items, cur, pick) => el("div", { class: "pm-chips", role: "group", "aria-label": label }, items.map(([v, l]) => { const b = el("button", { type: "button", class: `pm-chip${v === cur ? " on" : ""}`, "aria-pressed": String(v === cur) }, l); b.addEventListener("click", () => { if (v !== cur) pick(v); }); return b; }));
  const fromData = async (inner) => { const src = SRC.some(([v]) => v === st.pgSrc) ? st.pgSrc : "season", out = el("div", { class: "pp-src-body" });
    const head = el("div", { class: "pp-src" }, [el("p", { class: "pp-l" }, "Recommendations from"), chipRow("Recommendations from", SRC, src, (v) => { st.pgSrc = v; fromData(inner); })]);
    mount(inner, [head, out]);
    if (src === "season") { await (await import("./views/practiceWeek.js")).render(out, mineOn() ? { previewClient: pv, key: myKey, label: myLabel } : { previewClient: pv, key: me.key, label: name }); return; }
    const P = await import("./sgPremium.js"), ok = S && f && S.me && S.me.key === me.key;
    const paint = () => { if (mineOn()) { mount(out, el("p", { class: "pm-foot" }, "These come from the player in the header. Pick yourself in the header to see yours.")); return; }
      if (!ok) { mount(out, el("p", { class: "pm-foot" }, "Open Player Stats for this player once, then come back: these use the season's numbers from there.")); return; }
      const S2 = Object.create(S, { draw: { value: paint } }), blk = src === "recent" ? P.recentBestBlock(S2, f) : P.dropBlock(S2, f, "practice");
      mount(out, blk || el("p", { class: "pm-foot" }, src === "recent" ? "Not enough rounds this season to compare recent rounds with their best." : "Not enough rounds this season (8 or more) to find the worst ones.")); };
    paint(); };
  const show = async (sub) => { st.pgSub = sub;
    if (both) mount(whose, [[false, `${name}\u2019s`], [true, "Mine"]].map(([v, l]) => { const on = v === mineOn(), b = el("button", { type: "button", class: `pp-tab${on ? " on" : ""}`, "aria-pressed": String(on) }, l); b.addEventListener("click", () => { if (!on) { st.pgMine = v; st.pgGoalsMine = v; show(st.pgSub); } }); return b; }));
    mount(pills, PARTS.map(([v, l]) => { const b = el("button", { type: "button", class: `pp-tab${v === sub ? " on" : ""}`, "aria-pressed": String(v === sub) }, l); b.addEventListener("click", () => { if (v !== sub) show(v); }); return b; }));
    const inner = el("div", {}); mount(body, inner);
    try {
      if (sub === "week") await fromData(inner);
      else if (sub === "practice" || sub === "lm") await (await import("./views/practiceSimple.js")).render(inner, { previewClient: own && (mineOn() || me.key === own.key) ? own.pv : pv, flash, player: mineOn() || me.own ? null : { key: me.key, label: name }, noPills: both, lmUp: true, only: sub === "lm" ? "lm" : null });
      else { /* (update 1100) pills: the header player's goals | My Goals; no picker, no header block */
        const G = await import("./views/goals.js");
        if (!both && (pv || !myKey || !st0.isAdmin)) { const ownKey = pv ? pv.key : myKey; if (ownKey) { G.goalsPanel(inner, { playerKey: ownKey, label: pv?.label || "My", flash, own: !pv, embedded: true }); return; } }
        const gb = el("div", {}), mine = both ? mineOn() : true; /* (update 1180: the switch at the top) */
        mount(inner, gb); G.goalsPanel(gb, mine ? { playerKey: myKey, label: "My", flash, own: true, embedded: true } : { playerKey: me.key, label: name, flash, embedded: true }); }
    } catch (e) { console.error(e); const why = String(e?.message || e || "unknown").slice(0, 160); import("./perf.js").then((p) => p.bootLog(`practice ${sub} failed: ${why}`)).catch(() => {}); // (update 962: why, and Try again)
      const again = el("button", { type: "button", class: "btn small" }, "Try again"); again.addEventListener("click", () => (/dynamically imported module|module script failed|Load failed|Failed to fetch|NetworkError/i.test(why) ? location.reload() : show(sub)));
      mount(inner, el("div", { class: "center" }, [el("p", { class: "muted" }, "Couldn\u2019t open this just now."), again, el("p", { class: "muted small" }, `(${why})`)])); }
  };
  mount(box, el("div", { class: "pp" }, [el("div", { class: "ip ip-embed st-pg-top" }, both ? [whose, pills] : pills), body]));
  await show(PARTS.some(([v]) => v === st.pgSub) ? st.pgSub : "week");
}
