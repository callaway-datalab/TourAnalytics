// What's in the bag (WITB): up to 14 clubs per person, stored at bags/{uid}.
//   { clubs: [{ cat, type, brand, model, note }], since, history: [{ clubs, from, to }], updatedAt }
// history ("Old bags") keeps each earlier make-up of the bag with the dates it was in use.
import { doc, setDoc, updateDoc, onSnapshot, getDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.12.1/firebase-firestore.js";
import { db } from "./firebase-init.js";

export const MAX_CLUBS = 14;
const deg = (list) => list.map((n) => `${n}\u00b0`);
export const CLUB_TYPES = {
  Driver: [...deg([7, 8, 8.5, 9, 9.5, 10, 10.5, 11, 12]), "Driver"], // (update 828: "Driver": loft not recorded, as from the stats data)
  "Non-Driver": ["Non-Driver"], // (update 1285: a wood or hybrid from the stats data, which can't say which; the player can edit it to what it is)
  "Fairway Wood": ["2w", "3w", "4w", "5w", "7w", "9w", "11w"],
  Hybrid: ["2H", "3H", "4H", "5H", "6H", "7H"],
  Iron: ["1i", "2i", "3i", "4i", "5i", "6i", "7i", "8i", "9i", "PW", "AW", "Iron"], // (update 1571: "Iron": which one not recorded, as the stats data's irons)
  Wedge: [...deg([44, 46, 48, 50, 52, 54, 56, 58, 60, 62, 64]), "Wedge"],
  Putter: ["Putter"],
};
export const CLUB_CATS = Object.keys(CLUB_TYPES);

/** How a club is named on a shot and in the Club filter, e.g. "Driver 9°", "3w", "7i", "56° wedge", "Putter". */
export function clubLabel(c) {
  if (!c?.type) return "";
  if (c.cat === "Driver") return c.type === "Driver" ? "Driver" : `Driver ${c.type}`;
  if (c.cat === "Wedge") return c.type === "Wedge" ? "Wedge" : `${c.type} wedge`;
  return c.type;
}

/** Sort order for clubs: driver, woods, hybrids, irons, wedges, putter (then by number). */
export function clubRank(label) {
  const s = String(label);
  const n = parseFloat(s.replace(/[^\d.]/g, "")) || 0;
  if (/^driver/i.test(s)) return 0 + n / 100;
  if (/^non\W*driver/i.test(s)) return 0.5;
  if (/^\d+w$/i.test(s)) return 1 + n / 100;
  if (/^\d+H$/.test(s)) return 2 + n / 100;
  if (/^\d+i$/i.test(s)) return 3 + n / 100;
  if (/^iron$/i.test(s)) return 3.5; // (update 1571)
  if (/^PW$/i.test(s)) return 3.98;
  if (/^AW$/i.test(s)) return 3.99;
  if (/wedge/i.test(s)) return 4 + n / 1000;
  if (/putter/i.test(s)) return 5;
  return 6;
}

/** Brand and model together, e.g. "Titleist T100" (older entries kept them in one "model" field). */
export const clubMake = (c) => [c?.brand, c?.model].filter((x) => x && String(x).trim()).join(" ");

/** The whole bag document: { clubs, since, history }. */
export function watchBagDoc(uid, cb) {
  return onSnapshot(doc(db, "bags", uid), (s) => cb(s.exists() ? s.data() : { clubs: [], history: [] }), () => cb({ clubs: [], history: [] }));
}
export function watchBag(uid, cb) { return watchBagDoc(uid, (d) => cb(d.clubs || [])); }
export async function getBag(uid) {
  // (update 1228) a copy kept on this device, for club suggestions in Data Entry with weak or no signal (at most 6 s on the server)
  const LK = `ta:bag:${uid}`, local = () => { try { return JSON.parse(localStorage.getItem(LK) || "[]"); } catch { return []; } };
  try {
    const s = await Promise.race([getDoc(doc(db, "bags", uid)), new Promise((_, no) => setTimeout(() => no(new Error("slow")), 6000))]);
    const clubs = s.exists() ? (s.data().clubs || []) : [];
    try { localStorage.setItem(LK, JSON.stringify(clubs, (k, x) => (x && typeof x === "object" && typeof x.toMillis === "function" ? null : x))); } catch { /* full */ }
    return clubs;
  } catch { return local(); }
}
/** Save the current bag. Pass oldBag ({ clubs, from }) to file the make-up it replaced under Old bags. */
export function saveBag(uid, clubs, { history, since, oldBag } = {}) {
  const next = { clubs: clubs.slice(0, MAX_CLUBS), updatedAt: serverTimestamp() };
  if (oldBag) {
    next.history = [{ clubs: oldBag.clubs, from: oldBag.from || null, to: new Date().toISOString().slice(0, 10) }, ...(history || [])].slice(0, 100);
    next.since = new Date().toISOString().slice(0, 10);
  } else {
    if (history) next.history = history;
    next.since = since || new Date().toISOString().slice(0, 10);
  }
  return setDoc(doc(db, "bags", uid), next);
}
/**
 * (update 183) Whose account a player's bag is under: bagOwners/{playerKey} = { uid }. A player registers it
 * themselves when they sign in (and their bag gets its playerKey), the admin's app fills in everyone, so
 * the people with access to a player can see their bag, and their caddie can change it.
 */
export async function bagOwnerOf(playerKey) {
  try { const s = await getDoc(doc(db, "bagOwners", playerKey)); return s.exists() ? s.data().uid || null : null; } catch { return null; }
}
export async function registerBagOwner(state) {
  const key = state.profile?.clientKey, uid = state.user?.uid;
  if (!key || !uid || state.isTeam || state.profile?.kind || /^t_/.test(key)) return; // (players only)
  try { const o = await getDoc(doc(db, "bagOwners", key)); if (!o.exists() || o.data().uid !== uid) await setDoc(doc(db, "bagOwners", key), { uid }); } catch { /* (rules not republished yet) */ }
  try { const b = await getDoc(doc(db, "bags", uid)); if (b.exists() && b.data().playerKey !== key) await setDoc(doc(db, "bags", uid), { playerKey: key }, { merge: true }); } catch { /* */ }
}
/** Remove one old bag from the history. */
export function saveBagHistory(uid, history) {
  return updateDoc(doc(db, "bags", uid), { history });
}
/** The make-up of a bag, ignoring notes: used to tell whether the clubs themselves changed. */
export const bagMakeup = (clubs) => JSON.stringify((clubs || []).filter((c) => c.cat && c.type)
  .map((c) => [c.cat, c.type, (c.brand || "").trim().toLowerCase(), (c.model || "").trim().toLowerCase()]).sort());

/* ============================== Club library ============================== */
// Every club you've ever played lives in your library (bags/{uid}.library); the ones in your bag right
// now are listed in .inBag (their ids). .clubs is kept as the current bag, for Data Entry's Club choice.
const keyOf = (c) => [c.cat, c.type, (c.brand || "").trim().toLowerCase(), (c.model || "").trim().toLowerCase()].join("|");
export const newClubId = () => Math.random().toString(36).slice(2, 10);

/** The library and bag from a bag document, building the library from older bags the first time. */
export function libraryFrom(d) {
  if (Array.isArray(d.library)) return { library: d.library, inBag: d.inBag || [] };
  const seen = new Map();
  const add = (c) => { if (!c?.cat || !c?.type) return null; const k = keyOf(c); if (!seen.has(k)) seen.set(k, { id: newClubId(), cat: c.cat, type: c.type, brand: c.brand || "", model: c.model || "", note: c.note || "" }); return seen.get(k).id; };
  const inBag = (d.clubs || []).map(add).filter(Boolean);
  for (const b of d.history || []) (b.clubs || []).forEach(add);
  return { library: [...seen.values()], inBag };
}

/** Save the library and which clubs are in the bag (the bag itself is copied to .clubs). */
/** (update 1573) a club the stats data only calls "Iron" or "Wedge": no number or loft yet, so not for entering shots */
export const isGenericClub = (c) => !!c && ((c.cat === "Iron" && c.type === "Iron") || (c.cat === "Wedge" && c.type === "Wedge"));
export function saveLibrary(uid, library, inBag, playerKey = null, extra = {}) { // (update 1571) extra: more fields (tourAuto)
  const clubs = inBag.map((id) => library.find((c) => c.id === id)).filter((c) => c && !isGenericClub(c)) /* (update 1573) "Iron" or "Wedge" alone waits for its numbers or lofts */
    .map(({ id, cat, type, brand, model, note, shaft = "", flex = "", weight = "", yards = "" }) => ({ id, cat, type, brand, model, note, shaft, flex, weight, yards }));
  return setDoc(doc(db, "bags", uid), { library, inBag, clubs: clubs.slice(0, MAX_CLUBS), ...(playerKey ? { playerKey } : {}), ...extra, updatedAt: serverTimestamp() }, { merge: true });
}

/** Does a shot's club match this library club? */
/** The shaft in words: "KBS Tour 120 · S · 120g" (empty when none is recorded). */
export const shaftText = (c) => [c.shaft, c.flex, c.weight ? `${c.weight}g` : ""].filter(Boolean).join(" \u00b7 ");
export const FLEXES = ["L", "A", "R", "S", "X", "TX"];

// (update 167: two clubs can be alike but for a note or shaft; a shot entered since then names its club's id)
export const shotUsesClub = (st, c) => (st.clubId && c.id ? st.clubId === c.id : st.club === clubLabel(c) && (st.clubMake || "") === clubMake(c));
/** "the same club": every detail alike (club, type, brand, model, shaft, flex, weight, stock yards and note). */
const norm = (v) => String(v ?? "").trim().toLowerCase();
export const sameClub = (a, b) => ["cat", "type", "brand", "model", "shaft", "flex", "weight", "yards", "note"].every((k) => norm(a[k]) === norm(b[k]));
