// (update 325) The admin's Performance readout (hamburger → Performance): how long each page took to open, how much
// data is being held in memory, and how often the page was reloaded unexpectedly (iPhone runs out of memory and
// restarts the page: "A problem repeatedly occurred"). Kept on this device only.
const LS_ALIVE = "ta.alive", LS_RELOADS = "ta.reloads", LS_BOOT = "ta.bootlog";
/* (update 535) What each start-up did, kept on this device (the last 3 start-ups, 40 steps each): which step it reached,
   how long each took, and any error, so a start-up that never finishes (a phone that reloads on "Loading Data…") shows
   where it stopped in the Performance readout of the next one. */
const t00 = (typeof performance !== "undefined" ? performance.now() : 0);
let bootId = null;
export function bootLog(step) {
  try {
    const all = JSON.parse(localStorage.getItem(LS_BOOT) || "[]");
    if (!bootId) { bootId = Date.now(); all.push({ id: bootId, at: Date.now(), steps: [] }); while (all.length > 3) all.shift(); }
    const cur = all.find((b) => b.id === bootId) || all[all.length - 1];
    if (cur.steps.length < 90) cur.steps.push([Math.round(performance.now() - t00), String(step).slice(0, 160)]);
    localStorage.setItem(LS_BOOT, JSON.stringify(all));
  } catch { /* (storage full or blocked: nothing kept) */ }
}
const timings = []; // [{ route, ms, at }]
let boot = { ms: null };

const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } };

/** Call once at start: notices if the last visit ended without the page closing normally (a crash / forced reload). */
export function watchReloads() {
  bootLog(`start · ${location.hash || "#/"} · ${(navigator.userAgent.match(/\(([^)]*)\)/)?.[1] || "").slice(0, 60)}`);
  window.addEventListener("error", (e) => bootLog(`error: ${e.message || e.type} ${e.filename ? `(${String(e.filename).split("/").pop()}:${e.lineno})` : ""}`));
  window.addEventListener("unhandledrejection", (e) => bootLog(`error (promise): ${e.reason?.message || e.reason}`));
  const prev = read(LS_ALIVE, null);
  if (prev && !prev.clean) {
    const list = read(LS_RELOADS, []);
    /* (update 1076) the last thing the closed visit was doing (its start-up log's last step), so a reload says what was running */
    let step = null; try { const bl = read(LS_BOOT, []).filter((b) => b.id !== bootId), lb = bl.at(-1), st0 = lb?.steps?.at(-1); if (st0) step = `${st0[1]} (${Math.round(st0[0] / 1000)} s in)`; } catch { /* */ }
    list.push({ at: Date.now(), last: prev.route || "", since: prev.at, ...(step ? { step } : {}) });
    write(LS_RELOADS, list.slice(-20));
  }
  const alive = () => write(LS_ALIVE, { at: Date.now(), clean: false, route: location.hash || "#/" });
  const clean = () => write(LS_ALIVE, { at: Date.now(), clean: true, route: location.hash || "#/" });
  alive();
  window.addEventListener("pagehide", clean);
  window.addEventListener("hashchange", () => { alive(); bootLog(`went to ${location.hash || "#/"}`); }); // (update 1014: in the log, so a crash shows where you were)
  // in the background the phone may close the app to save memory: that isn't a crash while you were using it
  document.addEventListener("visibilitychange", () => (document.visibilityState === "hidden" ? clean() : alive()));
}

/** How long a page took to draw (the router reports it). */
export function markPage(route, ms) {
  timings.push({ route, ms: Math.round(ms), at: Date.now() });
  bootLog(`page drawn: ${String(route).replace(/^#?\//, "") || "home"} in ${Math.round(ms)} ms`); // (update 1014)
  if (timings.length > 30) timings.shift();
  if (panel) update();
}
export function markBoot(ms) { boot.ms = Math.round(ms); if (panel) update(); }

let panel = null, timer = null;
const openBoots = new Set(); // (update 556) the start-ups opened in the readout: kept open (or folded) through its refreshes
async function snapshot() {
  const out = {};
  const mem = performance?.memory; // (Chrome on a computer only; iPhones don't say)
  out.heap = mem ? `${Math.round(mem.usedJSHeapSize / 1048576)} MB of ${Math.round(mem.jsHeapSizeLimit / 1048576)} MB` : "not reported on this device";
  try { const m = await import("./fieldStore.js"); out.detail = m.detailInfo(); } catch { out.detail = null; }
  try { const m = await import("./fieldCache.js"); out.rows = m.memoryInfo?.(); } catch { out.rows = null; }
  try { const m = await import("./store.js"); out.memo = m.rowsMemoInfo?.(); } catch { out.memo = null; }
  try { const m = await import("./views/adminAnalyze.js"); out.analyze = m.analyzeMemoryInfo?.(); } catch { out.analyze = null; }
  out.charts = document.querySelectorAll("canvas").length;
  out.nodes = document.getElementsByTagName("*").length;
  return out;
}
const n = (x) => (x == null ? "—" : Number(x).toLocaleString());
async function update() {
  if (!panel) return;
  const s = await snapshot();
  const reloads = read(LS_RELOADS, []);
  const recent = timings.slice(-6).reverse();
  const avg = timings.length ? Math.round(timings.reduce((t, x) => t + x.ms, 0) / timings.length) : null;
  const when = (t) => new Date(t).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const body = panel.querySelector(".perf-body"), keepY = body.scrollTop;
  body.innerHTML = `
    <p><b>Memory used</b> ${s.heap}</p>
    <p><b>Field detail</b> ${n(s.detail?.players)} players · ${n(s.detail?.rounds)} rounds · ${n(s.detail?.shots)} shots${s.detail?.mb != null ? ` · packed in ${s.detail.mb} MB` : ""}</p>
    <p><b>Full rows</b> ${n(s.rows?.players)} players · ${n(s.rows?.rows)} rows${s.rows?.files ? "" : " (none: phones use the detail)"}</p>
    <p><b>Kept copies</b> ${n(s.memo?.players)} players' rows · ${n(s.memo?.stats)} summaries${s.analyze ? ` · Stats: ${s.analyze.prepared} prepared, ${s.analyze.detail} detail, ${s.analyze.rows} rows` : ""}</p>
    <p><b>On screen</b> ${n(s.charts)} charts · ${n(s.nodes)} page elements</p>
    <p><b>First load</b> ${boot.ms != null ? `${(boot.ms / 1000).toFixed(1)} s` : "—"} · <b>Page opens</b> ${avg != null ? `${avg} ms average` : "—"}</p>
    <ul class="perf-list">${recent.map((t) => `<li>${t.route.replace(/^#?\//, "") || "home"} · ${t.ms} ms</li>`).join("") || "<li>No page changes yet</li>"}</ul>
    <p><b>Unexpected reloads</b> ${reloads.length}${reloads.length ? ` (last ${when(reloads.at(-1).at)}, on ${reloads.at(-1).last.replace(/^#\//, "") || "home"}${reloads.at(-1).step ? `, doing: ${reloads.at(-1).step.replace(/[<>&]/g, "")}` : ""})` : ""}</p>
    ${(() => { const bl = read(LS_BOOT, []); return bl.length ? `<p><b>Last start-ups</b> (newest first; time in ms from opening)</p>${[...bl].reverse().map((b) => `<details data-id="${b.id}"${openBoots.has(String(b.id)) ? " open" : ""}><summary>${when(b.at)}${b.id === bootId ? " · this one" : ""} · ${b.steps.length} steps · last: ${(b.steps.at(-1)?.[1] || "").replace(/</g, "&lt;")}</summary><ul class="perf-list">${b.steps.map(([ms, t]) => `<li>${ms} · ${t.replace(/</g, "&lt;")}</li>`).join("")}</ul></details>`).join("")}` : ""; })()}`;
  body.scrollTop = keepY;
  body.querySelectorAll("details[data-id]").forEach((d) => d.addEventListener("toggle", () => { if (d.open) openBoots.add(d.dataset.id); else openBoots.delete(d.dataset.id); }));
}
/** (update 1014) everything in the readout as plain text, every start-up's steps included, copied to paste into a message */
async function copyReport() {
  const b = panel?.querySelector(".perf-copy"), s = await snapshot(), reloads = read(LS_RELOADS, []), bl = read(LS_BOOT, []);
  const when = (t) => new Date(t).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" });
  const L = [`Performance report · ${when(Date.now())} · ${navigator.userAgent}`, `Screen ${screen.width}x${screen.height} @${devicePixelRatio}x · memory ${s.heap}${navigator.deviceMemory ? ` · device ${navigator.deviceMemory} GB` : ""}`,
    `Field detail: ${n(s.detail?.players)} players, ${n(s.detail?.rounds)} rounds, ${n(s.detail?.shots)} shots${s.detail?.mb != null ? `, ${s.detail.mb} MB` : ""}`,
    `Kept: ${n(s.memo?.players)} players' rows, ${n(s.memo?.stats)} summaries${s.analyze ? `; Stats ${s.analyze.prepared} prepared, ${s.analyze.detail} detail, ${s.analyze.rows} rows` : ""}`,
    `On screen: ${n(s.charts)} charts, ${n(s.nodes)} elements · first load ${boot.ms ?? "—"} ms`, `Page opens: ${timings.map((t) => `${t.route} ${t.ms}ms`).join(", ") || "none"}`,
    `Unexpected reloads (${reloads.length}): ${reloads.map((r) => `${when(r.at)} on ${r.last || "home"}${r.step ? ` (last step: ${r.step})` : ""}`).join("; ") || "none"}`,
    ...[...bl].reverse().flatMap((x) => [``, `Start-up ${when(x.at)}${x.id === bootId ? " (this one)" : ""}:`, ...x.steps.map(([ms, t]) => `  ${ms} ms · ${t}`)])];
  const txt = L.join("\n");
  let ok = false; try { await navigator.clipboard.writeText(txt); ok = true; } catch { /* (no clipboard: select it instead) */ }
  if (!ok) { const ta = document.createElement("textarea"); ta.value = txt; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;top:0;left:0;opacity:0"; document.body.appendChild(ta); ta.select(); try { ok = document.execCommand("copy"); } catch { /* */ } ta.remove(); }
  if (b) { b.textContent = ok ? "Copied ✓" : "Couldn't copy"; setTimeout(() => { if (b.isConnected) b.textContent = "Copy report"; }, 2500); }
}
/** Show or hide the readout. */
export function togglePerf() {
  if (panel) { panel.remove(); panel = null; clearInterval(timer); return; }
  panel = document.createElement("div");
  panel.className = "perf-panel";
  panel.innerHTML = `<div class="perf-head"><strong>Performance</strong><span><button type="button" class="perf-copy">Copy report</button><button type="button" class="perf-clear">Reset</button><button type="button" class="perf-x" aria-label="Close">×</button></span></div><div class="perf-body"></div>`;
  panel.querySelector(".perf-x").addEventListener("click", togglePerf);
  panel.querySelector(".perf-clear").addEventListener("click", () => { write(LS_RELOADS, []); write(LS_BOOT, []); timings.length = 0; update(); });
  panel.querySelector(".perf-copy").addEventListener("click", copyReport);
  document.body.appendChild(panel);
  update();
  timer = setInterval(update, 2000);
}
