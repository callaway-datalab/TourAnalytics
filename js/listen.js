// (update 645) Listening that keeps going until you stop it.
// (update 646) iPhone / iPad: Safari only hears with a session started straight from a touch; one it's restarted on its
// own (after a pause) shows as listening but hears nothing. So there a session that ends isn't restarted: what was heard
// is kept and the caller is told (onPause). Elsewhere a session the browser ends is started again a moment later.
// (update 647) one speech recogniser for the whole page, used again and again: on iPhone the first one worked and every
// new one made after it heard nothing ("I didn't catch that" from the second hold on). A tap that isn't a hold stops it
// gently (stop, not abort), and a new start while the last is still winding down takes over that session.
const SR = typeof window !== "undefined" ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
export const canListen = () => !!SR;
export const isIOS = () => typeof navigator !== "undefined" && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
const join = (...a) => a.map((x) => String(x || "").trim()).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();

let R = null, running = false, stopping = false, owner = null, skip = 0, count = 0, lastEvt = 0;
// (update 651) what happened on the last try, to say why nothing was heard: { asked, started, audio, sound, speech, error, ended }
const diag = { asked: 0, started: 0, audio: 0, sound: 0, speech: 0, error: "", ended: 0 };
const mark = (k, v = 1) => { diag[k] = v; lastEvt = Date.now(); };
export function whyNothing() {
  if (recErr) return recErr; // (update 1313)
  if (typeof navigator !== "undefined" && navigator.standalone && isIOS() && !diag.started) return "the iPhone home-screen app may not allow speech; try Cal in Safari";
  if (diag.error) return { "not-allowed": "microphone blocked for this site", "service-not-allowed": "speech recognition isn\u2019t allowed here (Settings \u203a Safari, or Siri & Dictation off?)", "no-speech": "no speech heard", "audio-capture": "no microphone found or it\u2019s busy", network: "speech service couldn\u2019t be reached", aborted: `it was interrupted${diag.msg ? `: ${diag.msg}` : ""}` }[diag.error] || `error: ${diag.error}`;
  if (!diag.started) return "the microphone never started";
  if (!diag.audio) return "the microphone started but got no audio";
  if (!diag.speech && !diag.sound) return "no sound reached it";
  return "it heard sound but no words";
}
// (update 955) the first try or two after the page opens often heard nothing on iPhone: the microphone wasn't awake yet. When
// Cal opens and the site may already use the microphone (never asking for it here), it's opened for a moment and closed, so
// the first hold or tap hears. And each try that heard nothing goes in the Performance log, with why, to see what's left.
let warmed = false;
export async function warmMic() {
  if (warmed || !isIOS() || !navigator.mediaDevices?.getUserMedia) return;
  try { const p = await navigator.permissions?.query?.({ name: "microphone" }); if (p && p.state !== "granted") return; if (!p) return; } catch { return; }
  warmed = true;
  try { const st = await navigator.mediaDevices.getUserMedia({ audio: true }); setTimeout(() => st.getTracks().forEach((t) => t.stop()), 150); } catch { warmed = false; }
}
const logMiss = (ms) => import("./perf.js").then((m) => m.bootLog(`voice: heard nothing after ${ms} ms (${whyNothing()})`)).catch(() => {});
let startedAt = 0;
// (update 1311) every recogniser this page has made: all let go (aborted, deaf) before each new question, so each one
// starts as the first one did, with nothing else on the page holding the microphone
const made = new Set();
/* (update 1312) iPhone Safari bug (WebKit 321436): after the first question its speech recognition goes deaf ("aborted:
   No speech detected") until the page is closed and opened again, which throws the page's document away. So on iPhone each
   question gets its own brand-new hidden page (a frame), and the last one's is thrown away: as closing and reopening does,
   behind the scenes. Its recogniser comes from that new page. */
let frame = null;
function freshSR() {
  if (!isIOS() || typeof document === "undefined" || !document.createElement) return SR;
  try {
    frame?.remove(); frame = null;
    const f = document.createElement("iframe");
    f.setAttribute("allow", "microphone"); f.setAttribute("aria-hidden", "true"); f.tabIndex = -1; f.title = "";
    f.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none;";
    document.body.appendChild(f); frame = f;
    const C = f.contentWindow?.SpeechRecognition || f.contentWindow?.webkitSpeechRecognition;
    return C || SR;
  } catch { return SR; }
}
function freshStart() {
  for (const old of made) { try { old.onstart = old.onaudiostart = old.onsoundstart = old.onspeechstart = old.onresult = old.onerror = old.onend = null; old.abort(); } catch { /* */ } }
  made.clear(); R = null; running = false; stopping = false; count = 0; skip = 0;
  // the phone's own voice and keyboard (a focused text box) both use the phone's audio
  try { const ss = window.speechSynthesis; if (ss && (ss.speaking || ss.pending || ss.paused)) ss.cancel(); } catch { /* */ }
  try { const a = document.activeElement; if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) a.blur(); } catch { /* */ }
}
// (update 1309) a recogniser that was told to stop but never said it ended still holds the microphone, and the next one
// is cut off at once ("it was interrupted"): it's aborted and let go (its events no longer answer)
function release() { const old = R; R = null; running = false; stopping = false; count = 0; skip = 0; try { old?.abort(); } catch { /* */ } }
// (update 1309) one microphone for the page: Data Entry's own Voice input and Cal's each let the other go before starting
if (typeof window !== "undefined") window.addEventListener?.("mic-claim", (e) => { if (e.detail !== "cal" && (running || stopping)) { owner = null; release(); } });
function rec() {
  if (R) return R;
  // (update 684) each recogniser answers only while it's the current one: an old one being dropped (aborted) used to
  // reach the new session, cancel it ("it was interrupted") and end it before it heard anything
  const C = freshSR(); const me = new C(); R = me; made.add(me);
  me.lang = navigator.language || "en-US"; me.continuous = true; me.interimResults = true; me.maxAlternatives = 1;
  const cur = () => R === me;
  me.onstart = () => { if (!cur()) return; running = true; mark("started"); };
  me.onaudiostart = () => { if (cur()) { mark("audio"); owner?._live?.(); } }; // (update 1308: the microphone is really on)
  me.onsoundstart = () => { if (cur()) mark("sound"); }; me.onspeechstart = () => { if (cur()) mark("speech"); };
  me.onresult = (e) => { if (!cur()) return; count = e.results.length; lastEvt = Date.now(); owner?._live?.(); owner?._result(e); };
  me.onerror = (e) => { if (!cur()) return; mark("error", e.error || "unknown"); diag.msg = String(e.message || "").slice(0, 80); owner?._error(e); };
  me.onend = () => { if (!cur()) return; if (!diag.speech && startedAt) logMiss(Date.now() - startedAt); mark("ended"); running = false; stopping = false; count = 0; skip = 0; const o = owner; o?._end(); };
  return me;
}

/**
 * listener({ onText(text), onBlocked(), onPause(text) }) → { start(prefix?), stop(): Promise<text>, cancel(), on() }
 * start() must be called straight from a tap / touch (no await before it) for iPhone to hear.
 */
// (update 1308) onLive(): the microphone is really on (the browser says it's getting sound), not just asked to start;
// onCut(why): it stopped before hearing a word (cut off, no microphone…), said at once so no one talks into nothing
export function listener({ onText = () => {}, onBlocked = () => {}, onPause = () => {}, onLive = () => {}, onCut = () => {} } = {}) {
  if (useRec()) return recListener({ onBlocked, onLive, onCut }); // (update 1313: iPhone)
  let active = false, done = "", fin = "", tmp = "", endRes = null, ended = Promise.resolve(), began = 0, heard = false, quick = 0, live = false, tries = 0, retrying = false;
  const text = () => join(done, fin, tmp);
  const self = {
    _result(e) {
      if (owner !== self) return;
      let f = "", t = "";
      for (let i = skip; i < e.results.length; i++) { const x = e.results[i]; if (x.isFinal) f += `${x[0].transcript} `; else t += `${x[0].transcript} `; }
      fin = f; tmp = t; if (f || t) { heard = true; quick = 0; } onText(text());
    },
    _live() { if (owner === self && active && !live) { live = true; onLive(); } },
    _error(e) { if (owner !== self) return; if (e.error === "not-allowed" || e.error === "service-not-allowed") { active = false; onBlocked(); return; }
      // (update 1311) cut off before it heard a word: everything let go and started again, by itself, up to 3 times (you just
      // keep holding); only then is it said
      if (!heard && !done && e.error !== "no-speech" && active && tries < 3) {
        tries++; retrying = true;
        setTimeout(() => { retrying = false; if (!active || owner !== self) return; try { begin(); } catch { active = false; live = false; onCut(whyNothing()); } }, 200 + tries * 150);
        return;
      }
      if (!heard && !done && e.error !== "no-speech") { active = false; live = false; onCut(whyNothing()); } }, // (update 1308)
    _end() {
      if (owner !== self || retrying) return; // (update 1311: a retry is on its way)
      done = text(); fin = ""; tmp = "";
      endRes?.();
      if (!active) { owner = null; return; }
      if (isIOS()) { active = false; owner = null; onPause(done); return; } // (iPhone: a restart wouldn't hear)
      quick = !heard && Date.now() - began < 1500 ? quick + 1 : 0;
      if (quick >= 4) { active = false; owner = null; onPause(done); return; }
      setTimeout(() => { if (active && owner === self) { try { begin(); } catch { active = false; owner = null; onPause(done); } } }, quick ? 400 : 120);
    },
    on: () => active,
    start(prefix = "") {
      if (active) return;
      active = true; done = prefix; quick = 0; owner = self; live = false; tries = 0; retrying = false;
      try { begin(); } catch (err) { active = false; owner = null; throw err; }
    },
    async stop() {
      const was = active; active = false;
      if (owner === self && running) { stopping = true; try { R.stop(); } catch { /* */ } await Promise.race([ended, new Promise((res) => setTimeout(res, 1500))]); if (running || stopping) release(); }
      if (owner === self) owner = null;
      return was || done || fin || tmp ? text() : "";
    },
    cancel() { active = false; if (owner === self) { owner = null; try { if (running) { stopping = true; const me = R; R.stop(); setTimeout(() => { if (R === me && (running || stopping)) release(); }, 1500); } } catch { /* */ } } },
  };
  const begin = () => {
    try { window.dispatchEvent(new CustomEvent("mic-claim", { detail: "cal" })); } catch { /* */ } // (update 1309: Data Entry's Voice input lets go)
    fin = ""; tmp = ""; began = Date.now(); heard = false;
    ended = new Promise((res) => { endRes = res; });
    // (update 1311) every question starts as the first one did: every recogniser made before is let go, the phone's voice
    // stopped, the keyboard put away, and a brand-new recogniser made. (Not on iPhone: a session still winding down from a
    // moment ago is carried on in, elsewhere, as before.)
    if (!isIOS() && R && running && Date.now() - lastEvt < 3000 && !stopping) { skip = count; return; }
    freshStart();
    const r = rec();
    Object.assign(diag, { asked: 1, started: 0, audio: 0, sound: 0, speech: 0, error: "", msg: "", ended: 0 }); lastEvt = Date.now();
    skip = 0; running = true; // (counted as running from the call: a tap's stop must reach it even before it has begun)
    startedAt = Date.now();
    try { r.start(); } catch (err) { running = false; throw err; }
  };
  return self;
}

/* (update 1313, 1314) iPhone: Safari's own speech recognition goes deaf after the first question until the app is closed and
   opened again (a Safari bug, WebKit 321436), and nothing a page does brings it back. So on iPhone the app records the
   question itself (the microphone through getUserMedia, which keeps working question after question) and turns it into words
   on the phone, with a small free speech model (Whisper, English, the tiny one) run in the page. Nothing is sent anywhere and
   nothing is paid for. The model (about 40 MB) and its engine (about 22 MB) download the first time voice is used and are
   kept on the phone. Same shape as listener(): start() at the touch, stop() → the words; they show once you let go. */
let recErr = "", recOff = false;
const useRec = () => isIOS() && !recOff && typeof window !== "undefined"
  && !!navigator.mediaDevices?.getUserMedia && !!(window.AudioContext || window.webkitAudioContext);
const TJS = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1";
const MODEL = "Xenova/whisper-tiny.en";
let asrP = null;
const say = (detail) => { try { window.dispatchEvent(new CustomEvent("voice-model", { detail })); } catch { /* */ } };
/** the speech model, loaded once (and kept on the phone by the library: the next visit it's there at once) */
export function speechModel() {
  if (asrP) return asrP;
  asrP = (async () => {
    const T = await import(/* webpackIgnore: true */ TJS);
    T.env.allowLocalModels = false; T.env.useBrowserCache = true;
    try { T.env.backends.onnx.wasm.numThreads = 1; } catch { /* */ } // (iPhone: one thread, no special page headers needed)
    const seen = {};
    const asr = await T.pipeline("automatic-speech-recognition", MODEL, { device: "wasm", dtype: "q8",
      progress_callback: (p) => { if (p?.status === "progress" && p.total) { seen[p.file] = [p.loaded, p.total]; const v = Object.values(seen); say({ pct: Math.round((100 * v.reduce((a, x) => a + x[0], 0)) / v.reduce((a, x) => a + x[1], 0)) }); } } });
    say({ ready: true });
    return asr;
  })();
  asrP.catch(() => { asrP = null; });
  return asrP;
}
function recListener({ onBlocked, onLive, onCut }) {
  let active = false, ctx = null, stream = null, src = null, node = null, chunks = [], rate = 48000, done = "", live = false, cap = null, opening = null;
  const cleanup = () => {
    clearTimeout(cap);
    try { node && (node.onaudioprocess = null); node?.disconnect(); } catch { /* */ } try { src?.disconnect(); } catch { /* */ }
    stream?.getTracks().forEach((t) => { try { t.stop(); } catch { /* */ } }); try { ctx?.close(); } catch { /* */ }
    node = src = stream = ctx = null;
  };
  return {
    on: () => active,
    start(prefix = "") {
      if (active) return;
      active = true; done = prefix; chunks = []; live = false; recErr = "";
      try { window.dispatchEvent(new CustomEvent("mic-claim", { detail: "cal" })); } catch { /* */ }
      try { const ss = window.speechSynthesis; if (ss && (ss.speaking || ss.pending)) ss.cancel(); } catch { /* */ }
      // the sound system made and woken right here, in the touch (iPhone only lets it start from one)
      const AC = window.AudioContext || window.webkitAudioContext; const me = new AC(); ctx = me; try { me.resume(); } catch { /* */ }
      speechModel().catch(() => {}); // (the model loads while you talk: the first time it downloads)
      opening = navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }).then((st) => {
        if (!active || ctx !== me) { st.getTracks().forEach((t) => t.stop()); return; }
        stream = st; rate = me.sampleRate; src = me.createMediaStreamSource(st);
        node = me.createScriptProcessor(4096, 1, 1);
        node.onaudioprocess = (e) => { if (!active) return; chunks.push(new Float32Array(e.inputBuffer.getChannelData(0))); if (!live) { live = true; onLive(); } };
        src.connect(node); node.connect(me.destination); // (it writes nothing out: silent)
        try { if (me.state !== "running") me.resume(); } catch { /* */ }
        cap = setTimeout(() => { active = false; }, 30000); // (never more than 30 s: the model hears 30 s at a time)
      }).catch((err) => {
        active = false; cleanup();
        if (err?.name === "NotAllowedError" || err?.name === "SecurityError") onBlocked();
        else { recErr = `the microphone couldn’t open (${err?.name || err})`; onCut(recErr); }
      });
    },
    async stop() {
      if (!active && !chunks.length) { cleanup(); return done; }
      await Promise.race([opening, new Promise((r) => setTimeout(r, 1500))]).catch(() => {});
      active = false; const cs = chunks, r = rate; chunks = []; cleanup();
      if (!cs.length) { recErr = recErr || "the microphone gave no sound"; return done; }
      const text = await toText(cs, r).catch((e) => { recErr = String(e?.message || e); return ""; });
      return join(done, text);
    },
    cancel() { active = false; chunks = []; cleanup(); },
  };
}
/** the recording at 16,000 a second (what the model hears) */
export function to16k(chunks, rate) {
  const n = chunks.reduce((a, c) => a + c.length, 0); const all = new Float32Array(n); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
  const OUT = 16000, k = rate / OUT, m = Math.floor(n / k), out = new Float32Array(m);
  let peak = 0;
  for (let i = 0; i < m; i++) { const a = Math.floor(i * k), b = Math.min(n, Math.floor((i + 1) * k)); let sum = 0; for (let j = a; j < b; j++) sum += all[j]; const v = sum / Math.max(1, b - a); out[i] = v; peak = Math.max(peak, Math.abs(v)); }
  return { pcm: out, peak, secs: m / OUT };
}
// what the model says when it heard no words
const NOISE = /^\s*(\[[^\]]*\]|\([^)]*\)|thank you\.?|thanks for watching!?|you|\.+|bye\.?)\s*$/i;
async function toText(chunks, rate) {
  const { pcm, peak, secs } = to16k(chunks, rate);
  if (secs < 0.3) throw new Error("too short: hold a little longer");
  if (peak < 0.003) throw new Error("the microphone gave only silence");
  let asr;
  // (update 1315) the real reason, not a guess
  try { asr = await speechModel(); } catch (e) { console.error(e); throw new Error(`the speech model couldn’t load: ${String(e?.message || e).slice(0, 120)}`); }
  // a quiet recording made louder, so the model hears it as well as a loud one
  const g = peak < 0.5 ? Math.min(8, 0.5 / peak) : 1; if (g > 1) for (let i = 0; i < pcm.length; i++) pcm[i] *= g;
  let out; try { out = await asr(pcm); } catch (e) { console.error(e); throw new Error(`the speech model failed: ${String(e?.message || e).slice(0, 120)}`); }
  const text = String(out?.text || "").replace(/\[[^\]]*\]|\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  if (!text || NOISE.test(text)) throw new Error("no words heard in the recording");
  return text;
}
