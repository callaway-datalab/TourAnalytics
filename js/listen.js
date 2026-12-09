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
  if (typeof navigator !== "undefined" && navigator.standalone && isIOS() && !diag.started) return "the iPhone home-screen app may not allow speech; try Cal in Safari";
  if (diag.error) return { "not-allowed": "microphone blocked for this site", "service-not-allowed": "speech recognition isn\u2019t allowed here (Settings \u203a Safari, or Siri & Dictation off?)", "no-speech": "no speech heard", "audio-capture": "no microphone found or it\u2019s busy", network: "speech service couldn\u2019t be reached", aborted: "it was interrupted" }[diag.error] || `error: ${diag.error}`;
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
// (update 1309) a recogniser that was told to stop but never said it ended still holds the microphone, and the next one
// is cut off at once ("it was interrupted"): it's aborted and let go (its events no longer answer)
function release() { const old = R; R = null; running = false; stopping = false; count = 0; skip = 0; try { old?.abort(); } catch { /* */ } }
// (update 1309) one microphone for the page: Data Entry's own Voice input and Cal's each let the other go before starting
if (typeof window !== "undefined") window.addEventListener?.("mic-claim", (e) => { if (e.detail !== "cal" && (running || stopping)) { owner = null; release(); } });
function rec() {
  if (R) return R;
  // (update 684) each recogniser answers only while it's the current one: an old one being dropped (aborted) used to
  // reach the new session, cancel it ("it was interrupted") and end it before it heard anything
  const me = new SR(); R = me;
  me.lang = navigator.language || "en-US"; me.continuous = true; me.interimResults = true; me.maxAlternatives = 1;
  const cur = () => R === me;
  me.onstart = () => { if (!cur()) return; running = true; mark("started"); };
  me.onaudiostart = () => { if (cur()) { mark("audio"); owner?._live?.(); } }; // (update 1308: the microphone is really on)
  me.onsoundstart = () => { if (cur()) mark("sound"); }; me.onspeechstart = () => { if (cur()) mark("speech"); };
  me.onresult = (e) => { if (!cur()) return; count = e.results.length; lastEvt = Date.now(); owner?._live?.(); owner?._result(e); };
  me.onerror = (e) => { if (!cur()) return; mark("error", e.error || "unknown"); owner?._error(e); };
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
  let active = false, done = "", fin = "", tmp = "", endRes = null, ended = Promise.resolve(), began = 0, heard = false, quick = 0, live = false;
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
      if (!heard && !done && e.error !== "no-speech") { active = false; live = false; onCut(whyNothing()); } }, // (update 1308)
    _end() {
      if (owner !== self) return;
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
      active = true; done = prefix; quick = 0; owner = self; live = false;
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
    // (update 1305) Cal's spoken answer stopped first: while the phone was still speaking (or holding its audio for it) the
    // next question heard nothing ("I didn't catch that" from the second question on). Done here, straight from the touch.
    try { if (window.speechSynthesis?.speaking || window.speechSynthesis?.pending) window.speechSynthesis.cancel(); } catch { /* */ }
    try { window.dispatchEvent(new CustomEvent("mic-claim", { detail: "cal" })); } catch { /* */ } // (update 1309: Data Entry's Voice input lets go)
    fin = ""; tmp = ""; began = Date.now(); heard = false;
    ended = new Promise((res) => { endRes = res; });
    const used = !!R; let r = rec(); // (update 1308: used: one from an earlier question)
    // (the last session still winding down: carry on in it, from here; one gone quiet for 3 s is dropped for a new one)
    if (running && Date.now() - lastEvt < 3000 && !stopping) { skip = count; return; }
    // (update 1308) a new recogniser for each new question once the last has ended: on iPhone the same one started again was
    // cut off at once ("it was interrupted") from the second question on and never heard a word. (Update 647 kept one for
    // the page because a new one heard nothing; that was the old one's events reaching it, fixed in update 684.) The old
    // one is let go quietly: its handlers answer only while it's the current one
    if (used && !running && !stopping) { R = null; r = rec(); } // (it has ended: dropped, not aborted, so nothing reaches the new one)
    if (running || stopping) { const old = R; R = null; running = false; stopping = false; try { old?.abort(); } catch { /* */ } r = rec(); } // (update 684: dropped quietly)
    Object.assign(diag, { asked: 1, started: 0, audio: 0, sound: 0, speech: 0, error: "", ended: 0 }); lastEvt = Date.now();
    skip = 0; running = true; // (counted as running from the call: a tap's stop must reach it even before it has begun)
    startedAt = Date.now();
    try { r.start(); } catch (err) { running = false; throw err; }
  };
  return self;
}
