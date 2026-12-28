// Offline: keeps a copy of the app itself so it opens with no signal (Data Entry on the course).
// The page and the app's files: fresh when online, the saved copy when not. The Firebase libraries
// (versioned, never change): the saved copy first. Data goes through Firebase, not here.
// (update 1228) Everything Data Entry needs is saved when the app is installed or updated (not only the files already
// opened), and a weak signal (the phone says online, nothing comes back) gets the saved copy after 4 s instead of a page
// that sits there loading.
const CACHE = "tour-analytics-v1668";
const CORE = [
  "./",
  "./index.html",
  "./config.js",
  "./manifest.webmanifest",
  "./css/style.css",
  "./css/light.css",
  "./css/daily.css",
  "./media/background.jpg",
  "./icons/apple-touch-icon.png",
  "./icons/loader-hole.jpg",
  "./icons/loader-cup.png",
  "./icons/loader-ball.jpg",
  "./js/askExplain.js",
  "./js/auth.js",
  "./js/bag.js",
  "./js/cardGrid.js",
  "./js/courseCards.js",
  "./js/courseSearch.js",
  "./js/current.js",
  "./js/data.js",
  "./js/dateFix.js",
  "./js/devCache.js",
  "./js/firebase-init.js",
  "./js/keyboard.js",
  "./js/listen.js",
  "./js/loadingDots.js",
  "./js/main.js",
  "./js/memory.js",
  "./js/names.js",
  "./js/pageUrls.js",
  "./js/palette.js",
  "./js/perf.js",
  "./js/preview.js",
  "./js/productEdits.js",
  "./js/pullRefresh.js",
  "./js/roundCalc.js",
  "./js/puttBands.js",
  "./js/rounds.js",
  "./js/router.js",
  "./js/scorecardReader.js",
  "./js/sg.js",
  "./js/rankTie.js", // (update 1398: sg.js imports it)
  "./js/statusBar.js",
  "./js/store.js",
  "./js/theme.js",
  "./js/tourPick.js",
  "./js/ui.js",
  "./js/usage.js",
  "./js/views/dataEntry.js",
  "./js/holeMini.js",
  "./js/views/login.js",
  "./js/voiceShots.js",
];
const SDK = ["https://www.gstatic.com/firebasejs/12.12.1/firebase-app.js", "https://www.gstatic.com/firebasejs/12.12.1/firebase-auth.js", "https://www.gstatic.com/firebasejs/12.12.1/firebase-firestore.js", "https://www.gstatic.com/firebasejs/12.12.1/firebase-storage.js"];
const FONTS = "https://fonts.googleapis.com/css2?family=Inter:wght@200;300;400;500;600;700;800&display=swap";
self.addEventListener("install", (e) => {
  self.skipWaiting();
  // one file at a time that fails (weak signal) doesn't stop the rest; it's saved the next time it's fetched
  e.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled([
    ...CORE.map((u) => c.add(new Request(u, { cache: "no-cache" }))),
    ...[...SDK, FONTS].map((u) => c.add(new Request(u, { mode: "cors" }))),
  ])));
});
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
/* the network, but the saved copy after ms if the network hasn't answered (and there is one); the network's answer still
   updates the saved copy when it comes */
function netFirst(fetchP, cached, ms) {
  return new Promise((resolve) => {
    let done = false;
    const give = (r) => { if (!done && r) { done = true; resolve(r); } };
    const t = setTimeout(() => cached().then((r) => { if (r) give(r); }), ms);
    fetchP.then((r) => { clearTimeout(t); give(r); }, () => { clearTimeout(t); cached().then((r) => { if (r) give(r); else if (!done) { done = true; resolve(Response.error()); } }); });
  });
}
self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET") return;
  const sameOrigin = url.origin === self.location.origin;
  const sdk = url.hostname === "www.gstatic.com" && url.pathname.includes("/firebasejs/");
  const font = url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com"; // (update 1228)
  const speech = url.hostname === "cdn.jsdelivr.net" && url.pathname.startsWith("/npm/@huggingface/transformers@"); // (update 1314: the voice model's engine, kept)
  if (!sameOrigin && !sdk && !font && !speech) return; // Firestore, sign-in and other services: leave alone
  if (req.mode === "navigate" && /\/outlook\.html$/.test(url.pathname)) { e.respondWith(fetch(req, { cache: "no-cache" }).catch(() => caches.match("./index.html"))); return; } // (update 446: the report page, not saved as the app)
  if (req.mode === "navigate") { // the page: fresh when online, the saved copy when not (or after 4 s on a weak signal)
    const f = fetch(req, { cache: "no-cache" }).then((r) => { if (r && r.ok) caches.open(CACHE).then((c) => c.put("./index.html", r.clone())); return r; });
    e.respondWith(netFirst(f, () => caches.match("./index.html"), 4000));
    return;
  }
  if (sdk || font || speech) { // versioned library files and the font never change: the saved copy first
    e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(req)) || fetch(req).then((r) => { if (r && (r.ok || r.type === "opaque")) c.put(req, r.clone()); return r; })));
    return;
  }
  // the app's own files: always fresh when online (so an update never mixes old and new files); saved copy offline
  // ("no-cache": always check with the server, so an update never pairs new files with old ones)
  // (update 902) scripts and styles fetched with this update's number on them, so a host's or CDN's saved copy of an older
  // file (GitHub Pages keeps each for 10 minutes) is never served after an update
  // (update 1228) a weak signal: this update's saved copy after 4 s
  const fresh = new URL(req.url); if (/\.(js|css|json)$/.test(fresh.pathname)) fresh.searchParams.set("sw", CACHE);
  const f = fetch(fresh.href, { cache: "no-cache", credentials: "same-origin" }).then((r) => { if (r && r.ok) caches.open(CACHE).then((c) => c.put(req, r.clone())); return r; });
  e.respondWith(netFirst(f, () => caches.match(req, { ignoreSearch: true }), 4000));
});
