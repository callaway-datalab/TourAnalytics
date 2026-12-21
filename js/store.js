import {
  collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc, writeBatch,
  runTransaction, query, where, orderBy, onSnapshot, serverTimestamp, Timestamp, increment, collectionGroup, limit, deleteField, getCountFromServer, Bytes,
} from "https://www.gstatic.com/firebasejs/12.12.1/firebase-firestore.js";
import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail,
  updatePassword, reauthenticateWithCredential, EmailAuthProvider, updateProfile, verifyBeforeUpdateEmail,
} from "https://www.gstatic.com/firebasejs/12.12.1/firebase-auth.js";
import { auth, db, adminUids } from "./firebase-init.js";
const notAdmin = (uid) => !adminUids.includes(uid); /* (update 1493) the admin's own use is left out of the site-usage figures (sign-ins); AI and reports still count it */
import { getDev, putDev, devKey } from "./devCache.js";
import {
  chunkRows, chunkRowsZ, readChunk, parseChunk, splitString, DOC_CHUNK_CHARS, UserError, ANALYST_ROLE, MAX_ATTACHMENT_BYTES, MAX_ATTACHMENTS, readableSize, makeCode, isTeamKey, normRole, teamKey, norm, rosterByEmail, sameAccess,
} from "./data.js";

export { UserError };

/** A readable reason for a failed upload, for the admin. Also logs the raw error to the console. */
export function uploadErrorMessage(err, what = "that file") {
  console.error(err);
  if (err instanceof UserError) return err.message;
  const code = err?.code || "";
  if (code.includes("permission-denied")) {
    return `Firebase refused to save ${what}. The security rules published in Firebase are probably out of date or have a different admin UID: paste in the latest firestore.rules (with your UID) and click Publish, then try again.`;
  }
  if (code.includes("invalid-argument") || code.includes("resource-exhausted")) {
    return `Firebase rejected ${what} (${code.replace("firestore/", "")}). If it's a large file, try a smaller one.`;
  }
  if (code.includes("unavailable")) return "Couldn't reach Firebase. Check your internet connection and try again.";
  return `Couldn't upload ${what}${code ? ` (${code.replace("firestore/", "")})` : ""}. Try again.`;
}

/* ============================== Invites ============================== */

export async function fetchInvite(code) {
  const snap = await getDoc(doc(db, "invites", code));
  return snap.exists() ? snap.data() : null;
}

/** Creates the Firebase Auth account, claims the invite, and writes the user profile — atomically
 *  for the Firestore half. If the invite turns out to be already claimed (a race), the freshly
 *  created Auth account is left signed out and unlinked to any client; see README for the caveat
 *  that its email address stays reserved (Firebase has no client-side "delete this stranger" call). */
export async function signUpWithCode({ code, name, email, password }) {
  email = String(email).trim().toLowerCase();
  // Team-member codes from the roster are tied to one email address. Check before creating the
  // login, so a mismatch doesn't leave an orphaned account behind.
  const pre = await fetchInvite(code);
  if (pre?.email && pre.email !== email) {
    throw new UserError("This access code was issued for a different email address. Sign up with the email address Callaway Analysts has for you.");
  }
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  const uid = cred.user.uid;
  try {
    await runTransaction(db, async (tx) => {
      const inviteRef = doc(db, "invites", code);
      const invite = await tx.get(inviteRef);
      if (!invite.exists() || invite.data().usedBy || invite.data().revoked
          || (invite.data().expiresAt && invite.data().expiresAt.toMillis() < Date.now())) {
        throw new UserError("That access code isn't valid anymore. Ask for a new one.");
      }
      tx.update(inviteRef, { usedBy: uid, usedAt: serverTimestamp() });
      const profile = {
        email, name, clientKey: invite.data().clientKey, clientLabel: invite.data().clientLabel,
        inviteCode: code, createdAt: serverTimestamp(),
      };
      if (invite.data().access) profile.access = invite.data().access; // team member: players from the roster
      if (invite.data().kind) profile.kind = invite.data().kind;         // "analyst" for Callaway Access
      if (invite.data().allPlayers !== undefined) profile.allPlayers = invite.data().allPlayers;
      tx.set(doc(db, "users", uid), profile);
    });
  } catch (err) {
    await auth.signOut();
    throw err;
  }
  return uid;
}

export function logIn(email, password) {
  return signInWithEmailAndPassword(auth, email, password);
}

export async function changeOwnPassword(currentPassword, newPassword) {
  const user = auth.currentUser;
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, currentPassword));
  await updatePassword(user, newPassword);
}

/* ============================== Profile ============================== */

/** Your name: shown in menus, player lists and on rounds you enter. */
export async function updateMyName(name) {
  const user = auth.currentUser;
  await updateProfile(user, { displayName: name });
  const ref = doc(db, "users", user.uid);
  if ((await getDoc(ref)).exists()) await updateDoc(ref, { name });
}

/** Change your sign-in email: we email a link to the new address, and it switches once that link is
 *  clicked (Firebase's rule, so nobody can take over an account with a typo'd address). */
export async function changeMyEmail(currentPassword, newEmail) {
  const user = auth.currentUser;
  // Firebase asks for a recent sign-in before changing email; the current password proves it.
  if (currentPassword) await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, currentPassword));
  await verifyBeforeUpdateEmail(user, newEmail.trim());
}

/** Keep the profile's copy of your email in step with your sign-in email (after a change). */
export async function syncProfileEmail(uid, email) {
  try { await updateDoc(doc(db, "users", uid), { email }); } catch { /* no profile (admin) or offline: fine */ }
}

/* ============================== Admin: clients & codes ============================== */

export function watchInvites(cb) {
  return onSnapshot(query(collection(db, "invites"), orderBy("createdAt", "desc")), (snap) =>
    cb(snap.docs.map((d) => ({ code: d.id, ...d.data() }))));
}

export async function createInvite({ clientKey, clientLabel, note, days }) {
  const code = makeCode();
  const expiresAt = days > 0 ? Timestamp.fromMillis(Date.now() + days * 86400000) : null;
  await setDoc(doc(db, "invites", code), {
    clientKey, clientLabel, note: note || "", createdAt: serverTimestamp(), expiresAt,
    usedBy: null, usedAt: null, revoked: false,
  });
  return code;
}

export function revokeInvite(code) {
  return updateDoc(doc(db, "invites", code), { revoked: true });
}

/** Re-open an expired or revoked code, for as long as it was first given (or with no expiry). */
/** Re-open a revoked code. Codes never expire; they work until revoked. */
export function refreshInvite(inv) {
  return updateDoc(doc(db, "invites", inv.code), { revoked: false, expiresAt: null });
}

/** Codes no longer expire: clear any expiry left on codes nobody has used yet. */
export async function clearInviteExpiry(invites) {
  const stale = invites.filter((v) => v.expiresAt && !v.usedBy);
  await Promise.all(stale.map((v) => updateDoc(doc(db, "invites", v.code), { expiresAt: null })));
  return stale.length;
}

/** A code for a coach, caddy or other team member made by hand (not from the roster file). It's tied
 *  to their email and carries the players they work with. Marked kind "team" so roster uploads leave
 *  it (and the account made from it) alone. */
export async function createTeamAccess({ name, email, role, playerKeys, labels, note = "" }) { /* (update 1423) note: an Other with no players keeps their role here */
  const code = makeCode();
  const r = normRole(role);
  await setDoc(doc(db, "invites", code), {
    // No email: anyone with the code can sign up (like a player code). The name is only a label
    // until they do; their account then shows the name and email they signed up with.
    clientKey: teamKey(), clientLabel: name || "", note: note || "", ...(email ? { email: norm(email) } : {}), kind: "team",
    access: Object.fromEntries(playerKeys.map((k) => [k, { role: r, label: labels.get(k) || k.replace(/^c_/, "") }])),
    createdAt: serverTimestamp(), expiresAt: null, usedBy: null, usedAt: null, revoked: false,
  });
  return code;
}

/** Change which players a hand-made team member (account or unused code) works with. */
export function setTeamPlayers(target, { role, playerKeys, labels }) {
  const access = Object.fromEntries(playerKeys.map((k) => [k, { role: normRole(role), label: labels.get(k) || k.replace(/^c_/, "") }]));
  return target.uid ? updateDoc(doc(db, "users", target.uid), { access }) : updateDoc(doc(db, "invites", target.code), { access });
}

export function deleteInvite(code) {
  return deleteDoc(doc(db, "invites", code));
}

/* ---------------- Callaway Access (internal analysts) ---------------- */

const analystAccess = (keys, labels) =>
  Object.fromEntries(keys.map((k) => [k, { role: ANALYST_ROLE, label: labels.get(k) || k.replace(/^c_/, "") }]));

/** A code for an internal analyst: tied to their email, carrying the players they can see. */
export async function createAnalystAccess({ name, email, playerKeys, allPlayers, labels, days, kind = "analyst" }) {
  const code = makeCode();
  await setDoc(doc(db, "invites", code), {
    // kind "employee" (update 151): a Callaway employee, with every player (as an analyst sees them) but not on staff chat
    clientKey: teamKey(), clientLabel: name || "", note: kind === "employee" ? "Employee" : "Callaway Access", ...(email ? { email: norm(email) } : {}),
    kind, allPlayers: !!allPlayers, // (employees too can be limited to some players, update 166)
    access: analystAccess(allPlayers ? [...labels.keys()] : playerKeys, labels),
    createdAt: serverTimestamp(), expiresAt: null,
    usedBy: null, usedAt: null, revoked: false,
  });
  return code;
}

/** Change which players an analyst (their account, or their unused code) can see. */
export function setAnalystPlayers(target, { playerKeys, allPlayers, labels }) {
  const access = analystAccess(allPlayers ? [...labels.keys()] : playerKeys, labels);
  return target.uid
    ? updateDoc(doc(db, "users", target.uid), { access, allPlayers: !!allPlayers })
    : updateDoc(doc(db, "invites", target.code), { access, allPlayers: !!allPlayers });
}

/**
 * The admin's Edit on Player Access (update 150): who someone is, their email, their user type and the
 * players they work with. Writes the code and, once they've signed up, their account the same way.
 *   type: "player" | "coach" | "caddy" | "analyst" | "other" (with role)
 *   player: for a player, { key, id } (their data); others: playerKeys / allPlayers
 */
export async function editAccess(inv, user, { type, name, email, role, player, playerKeys = [], allPlayers = false, labels }) {
  const em = email ? norm(email) : "";
  let common;
  if (type === "player") {
    common = { clientKey: player.key, clientLabel: player.id, kind: deleteField(), access: deleteField(), allPlayers: deleteField() };
  } else {
    const key = isTeamKey(inv.clientKey) ? inv.clientKey : isTeamKey(user?.clientKey) ? user.clientKey : teamKey();
    const employee = type === "employee";
    const analyst = type === "analyst" || employee;
    const keys = analyst && allPlayers ? [...labels.keys()] : playerKeys;
    const r = analyst ? ANALYST_ROLE : normRole(type === "other" ? role : type);
    const access = Object.fromEntries(keys.map((k) => [k, { role: r, label: labels.get(k) || k.replace(/^c_/, "") }]));
    common = { clientKey: key, kind: employee ? "employee" : analyst ? "analyst" : "team", access, allPlayers: analyst ? !!allPlayers : deleteField() };
  }
  const invFields = { ...common, ...(type === "player" ? {} : { clientLabel: name || "" }), email: em || deleteField(),
    note: type === "analyst" ? "Callaway Access" : type === "employee" ? "Employee" : type === "player" ? (["Callaway Access", "From team roster", "Employee"].includes(inv.note) ? "" : inv.note || "") : type === "other" && !playerKeys.length ? role || "" /* (update 1423) */ : "" };
  await updateDoc(doc(db, "invites", inv.code), invFields);
  if (user) {
    const userFields = { ...common, ...(name ? { name } : {}), ...(em ? { email: em } : {}) };
    if (type !== "player") userFields.clientLabel = name || user.clientLabel || "";
    await updateDoc(doc(db, "users", user.uid), userFields);
  }
}

/**
 * Each player's team (coaches, caddies and other team members, not analysts), from everyone's access:
 * [{ playerKey, email, name, role }]. Accounts first; codes not used yet (with an email) count too.
 */
export function teamEntries(users, invites) {
  const out = [], seen = new Set();
  const add = (access, name, email) => {
    for (const [k, g] of Object.entries(access || {})) {
      if (!g || g.role === ANALYST_ROLE) continue;
      const id = `${k}|${email || name}`;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({ playerKey: k, email: email ? norm(email) : "", name: name || email || "Team member", role: g.role });
    }
  };
  for (const u of users) if (isTeamKey(u.clientKey) && u.kind !== "analyst") add(u.access, u.name, u.email);
  for (const v of invites) if (isTeamKey(v.clientKey) && v.kind !== "analyst" && !v.usedBy && !v.revoked) add(v.access, v.clientLabel, v.email);
  return out;
}
/** The admin: every player's team, read fresh. */
export async function getTeamEntries() {
  const [u, v] = await Promise.all([getDocs(collection(db, "users")), getDocs(collection(db, "invites"))]);
  return teamEntries(u.docs.map((d) => ({ uid: d.id, ...d.data() })), v.docs.map((d) => ({ code: d.id, ...d.data() })));
}

/** Keep teams/{player} (who a player can share a question with) in step with who has access to them. */
export async function syncTeams(users, invites) {
  const byPlayer = new Map();
  for (const e of teamEntries(users, invites)) {
    if (!e.email) continue; // (sharing goes to an email)
    if (!byPlayer.has(e.playerKey)) byPlayer.set(e.playerKey, []);
    byPlayer.get(e.playerKey).push({ email: e.email, name: e.name, role: e.role });
  }
  const snap = await getDocs(collection(db, "teams"));
  const jobs = [];
  const sig = (m) => JSON.stringify([...(m || [])].map((x) => [x.email, x.name, x.role]).sort());
  snap.forEach((d) => { if (!byPlayer.has(d.id)) jobs.push(deleteDoc(d.ref)); else if (sig(d.data().members) === sig(byPlayer.get(d.id))) byPlayer.delete(d.id); });
  for (const [k, members] of byPlayer) jobs.push(setDoc(doc(db, "teams", k), { members, updatedAt: serverTimestamp() }));
  await Promise.all(jobs);
  return jobs.length;
}

/** Keep the player names stored on team members' and analysts' access up to date (so their Player
 *  dropdown shows names, not IDs). */
export async function syncAccessLabels(users, invites, labels) {
  const relabel = (access) => Object.fromEntries(Object.entries(access).map(([k, g]) => [k, { ...g, label: labels.get(k) || g.label }]));
  const jobs = [];
  for (const u of users) {
    if (!u.access || !Object.keys(u.access).length) continue;
    const next = relabel(u.access);
    if (!sameAccess(u.access, next)) jobs.push(updateDoc(doc(db, "users", u.uid), { access: next }));
  }
  for (const v of invites) {
    if (!v.access || v.usedBy || !Object.keys(v.access).length) continue;
    const next = relabel(v.access);
    if (!sameAccess(v.access, next)) jobs.push(updateDoc(doc(db, "invites", v.code), { access: next }));
  }
  await Promise.all(jobs);
  return jobs.length;
}

/** Analysts set to "all players" pick up players added since (called when the admin loads Player Access). */
export async function syncAllPlayersAnalysts(users, invites, labels) {
  const want = analystAccess([...labels.keys()], labels);
  const jobs = [];
  for (const u of users) {
    if ((u.kind === "analyst" || u.kind === "employee") && u.allPlayers && !sameAccess(u.access || {}, want)) jobs.push(updateDoc(doc(db, "users", u.uid), { access: want }));
  }
  for (const v of invites) {
    if ((v.kind === "analyst" || v.kind === "employee") && v.allPlayers && !v.usedBy && !sameAccess(v.access || {}, want)) jobs.push(updateDoc(doc(db, "invites", v.code), { access: want }));
  }
  await Promise.all(jobs);
  return jobs.length;
}

/** Admin: one account's profile (used to preview a team member's portal). */
/** The admin: the account (uid) of the player with this key, or null if they haven't signed up. */
export async function uidForClient(clientKey) {
  const snap = await getDocs(query(collection(db, "users"), where("clientKey", "==", clientKey)));
  return snap.docs.find((d) => !d.data().kind)?.id || snap.docs[0]?.id || null;
}

export async function getUserProfile(uid) {
  const snap = await getDoc(doc(db, "users", uid));
  return snap.exists() ? { uid, ...snap.data() } : null;
}

export function watchUsers(cb) {
  return onSnapshot(collection(db, "users"), (snap) => cb(snap.docs.map((d) => ({ uid: d.id, ...d.data() }))));
}

/* ============================== Team roster ============================== */

const ROSTER_REF = () => doc(db, "config", "teamRoster");

export function watchTeamRoster(cb) {
  return onSnapshot(ROSTER_REF(), (snap) => cb(snap.exists() ? snap.data() : { entries: [], uploadedAt: null }));
}
export async function getTeamRoster() {
  const snap = await getDoc(ROSTER_REF());
  return snap.exists() ? snap.data() : { entries: [], uploadedAt: null };
}

/**
 * Makes the roster the single source of truth for team access:
 *  - saves it (so the admin can download it back and so other pages can show it),
 *  - sets every team member's account to exactly the players listed for their email
 *    (someone removed from the file loses all their players),
 *  - makes sure everyone listed who hasn't signed up yet has one open access code, tied to
 *    their email and carrying their players, and retires codes nobody needs any more.
 * Player accounts are never touched.
 */
export async function applyTeamRoster(entries, fileName = "", labels = null) {
  const byEmail = rosterByEmail(entries, labels);
  const [usersSnap, invitesSnap, previous] = await Promise.all([
    getDocs(collection(db, "users")), getDocs(collection(db, "invites")), getTeamRoster(),
  ]);
  const ops = [(b) => b.set(ROSTER_REF(), { entries, fileName, uploadedAt: serverTimestamp() })];

  // Each player's team, readable by that player: it's what the question form's checkboxes list.
  const byPlayer = new Map();
  for (const e of entries) {
    if (!byPlayer.has(e.playerKey)) byPlayer.set(e.playerKey, []);
    byPlayer.get(e.playerKey).push({ email: e.email, name: e.name, role: e.role });
  }
  for (const [key, members] of byPlayer) {
    ops.push((b) => b.set(doc(db, "teams", key), { members, updatedAt: serverTimestamp() }));
  }
  for (const key of new Set((previous.entries || []).map((e) => e.playerKey))) {
    if (!byPlayer.has(key)) ops.push((b) => b.delete(doc(db, "teams", key)));
  }

  const hasAccount = new Set();
  let updated = 0;
  usersSnap.forEach((d) => {
    const u = d.data();
    if (!isTeamKey(u.clientKey) || u.kind) return; // analysts and hand-made team codes aren't managed by the roster
    const email = norm(u.email);
    hasAccount.add(email);
    const next = byEmail.get(email)?.access || {};
    if (!sameAccess(u.access || {}, next)) { ops.push((b) => b.update(d.ref, { access: next })); updated++; }
  });

  const now = Date.now();
  const openCode = new Map();
  invitesSnap.forEach((d) => {
    const v = d.data();
    if (!isTeamKey(v.clientKey) || v.kind || !v.email || v.usedBy || v.revoked || (v.expiresAt && v.expiresAt.toMillis() < now)) return;
    const email = norm(v.email);
    if (byEmail.has(email) && !hasAccount.has(email) && !openCode.has(email)) openCode.set(email, d);
    else ops.push((b) => b.update(d.ref, { revoked: true })); // removed from roster, already signed up, or a duplicate
  });

  let newCodes = 0;
  for (const [email, person] of byEmail) {
    if (hasAccount.has(email)) continue;
    const existing = openCode.get(email);
    if (existing) {
      const v = existing.data();
      if (!sameAccess(v.access || {}, person.access) || v.clientLabel !== person.name) {
        ops.push((b) => b.update(existing.ref, { access: person.access, clientLabel: person.name }));
      }
    } else {
      const code = makeCode();
      ops.push((b) => b.set(doc(db, "invites", code), {
        clientKey: teamKey(), clientLabel: person.name, note: "From team roster", email, access: person.access,
        createdAt: serverTimestamp(), expiresAt: null, usedBy: null, usedAt: null, revoked: false,
      }));
      newCodes++;
    }
  }
  await commitInChunks(ops);
  return { people: byEmail.size, links: entries.length, updated, newCodes };
}

export const sendPasswordReset = (email) => sendPasswordResetEmail(auth, email);

/** Revokes a client's access to their data (deletes their profile). Their Firebase Auth account
 *  still technically exists — deleting it outright needs the Admin SDK, which this app doesn't
 *  have. See README for the one-click manual step in the Firebase console. */
export function removeUserAccess(uid) {
  return deleteDoc(doc(db, "users", uid));
}

/* ============================== Datasets ============================== */

export function watchAdminDatasets(cb) {
  return onSnapshot(query(collection(db, "datasets"), orderBy("uploadedAt", "desc")), (snap) =>
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
}

const BATCH_LIMIT = 450;            // Firestore hard limit is 500 writes per batch
const BATCH_BYTES = 2 * 1024 * 1024; // ...and ~10 MiB per request; small batches upload more reliably
const STALL_MS = 120000;             // a single batch taking longer than this is treated as stuck

/** Tag a batch op with roughly how many bytes it writes, so big uploads get split up. */
const sized = (op, bytes) => Object.assign(op, { bytes });

function commitWithWatchdog(batch) {
  let timer;
  const stalled = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new UserError(
      "The upload stopped making progress. Check your internet connection, reload the page, and try again. " +
      "If it keeps happening, try from a different network (some work or hotel networks block large uploads).")), STALL_MS);
  });
  return Promise.race([batch.commit(), stalled]).finally(() => clearTimeout(timer));
}

/** Commits ops in batches small enough for Firestore. onProgress(doneBytes, totalBytes) after each. */
async function commitInChunks(ops, onProgress) {
  const total = ops.reduce((n, op) => n + (op.bytes || 1000), 0);
  let batch = writeBatch(db), count = 0, bytes = 0, done = 0;
  const flush = async () => {
    await commitWithWatchdog(batch);
    done += bytes; if (onProgress) onProgress(done, total);
    batch = writeBatch(db); count = 0; bytes = 0;
  };
  for (const op of ops) {
    const b = op.bytes || 1000;
    if (count && (count >= BATCH_LIMIT || bytes + b > BATCH_BYTES)) await flush();
    op(batch); count++; bytes += b;
  }
  if (count) await flush();
}

/** (update 400) A player's stored row pieces for one data file, deleted by number (from the piece count) so
    none of them is downloaded first: before this, replacing a file downloaded all of its old rows. */
async function deleteRowPieces(key, datasetId) {
  const meta = await getDoc(doc(db, "clientData", key, "datasets", datasetId));
  const n = meta.exists() ? meta.data().chunkCount || 0 : 0;
  await commitInChunks(Array.from({ length: n }, (_, i) => (batch) => batch.delete(doc(db, "clientData", key, "datasets", datasetId, "chunks", String(i)))));
}

async function deleteCollection(colRef) {
  const snap = await getDocs(colRef);
  await commitInChunks(snap.docs.map((d) => (batch) => batch.delete(d.ref)));
}

/**
 * dataset: { idColumn, columns, byClient: Map<clientKey, {label, rows}>, rowCount, blankIdRows }
 * name/description as entered by the admin. Uploading the same name again replaces it.
 */
export async function uploadDataset(name, description, dataset, onProgress) {
  clearDataCache();
  const existing = await getDocs(query(collection(db, "datasets"), where("name", "==", name)));
  const datasetId = existing.empty ? doc(collection(db, "datasets")).id : existing.docs[0].id;
  const oldClientKeys = existing.empty ? [] : existing.docs[0].data().clientKeys || [];

  // How much this file takes once stored (all players' pieces), for the storage bar. Checked before anything
  // is deleted: the free Spark plan stores 1 GiB in all, so a file that would fill most of it is refused.
  // (update 399) gzipped pieces, saved as bytes
  // (update 401) one player at a time: compressing everyone at once ran the page out of memory on big files
  const pieces = new Map();
  for (const [k, g] of dataset.byClient) pieces.set(k, await chunkRowsZ(g.rows));
  const storedBytes = [...pieces.values()].flat().reduce((n, d) => n + d.length, 0);
  if (storedBytes > 600 * 1024 * 1024) throw new UserError(`Stored, this file would take about ${Math.round(storedBytes / 1024 / 1024).toLocaleString()} MB. The free Firebase plan holds 1 GB in all (the portal's other data included), so it can't be uploaded as it is. Upload part of it (recent years, say), or move to the Blaze plan.`);
  // Clean up client data this upload no longer covers, and any stale data for clients it still covers.
  const newClientKeys = [...dataset.byClient.keys()];
  for (const key of new Set([...oldClientKeys, ...newClientKeys])) {
    await deleteRowPieces(key, datasetId);
  }

  const ops = [];
  ops.push((batch) => batch.set(doc(db, "datasets", datasetId), {
    storedBytes,
    name, description: description || "", idColumn: dataset.idColumn, columns: dataset.columns,
    rowCount: dataset.rowCount, blankIdRows: dataset.blankIdRows, clientKeys: newClientKeys,
    // Player names from the file (e.g. a "player" column), keyed like clientKeys.
    playerNames: Object.fromEntries([...dataset.byClient].filter(([, g]) => g.name).map(([k, g]) => [k, g.name])),
    uploadedAt: serverTimestamp(),
  }));
  for (const key of oldClientKeys.filter((k) => !newClientKeys.includes(k))) {
    ops.push((batch) => batch.delete(doc(db, "clientData", key, "datasets", datasetId)));
  }
  for (const [clientKey, group] of dataset.byClient) {
    const chunks = pieces.get(clientKey);
    ops.push((batch) => batch.set(doc(db, "clientData", clientKey, "datasets", datasetId), {
      name, description: description || "", idColumn: dataset.idColumn, columns: dataset.columns,
      clientLabel: group.label, playerName: group.name || null, rowCount: group.rows.length, chunkCount: chunks.length, uploadedAt: serverTimestamp(),
    }));
    chunks.forEach((z, i) => ops.push(sized((batch) =>
      batch.set(doc(db, "clientData", clientKey, "datasets", datasetId, "chunks", String(i)), { z: Bytes.fromUint8Array(z) }), z.length + 200)));
  }
  await commitInChunks(ops, onProgress);
  return { datasetId, clients: newClientKeys.length };
}

/** The admin: the latest files uploaded from Python (the data-import function's progress and results). */
export function watchImports(cb, n = 5) {
  return onSnapshot(query(collection(db, "imports"), orderBy("startedAt", "desc"), limit(n)), (snap) =>
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), () => cb([]));
}

/** The admin: clear a Python upload from the list (and, with a data file deleted, its uploads). */
export const deleteImport = (id) => deleteDoc(doc(db, "imports", id));
async function deleteImportsOf(datasetId) {
  try { const snap = await getDocs(query(collection(db, "imports"), where("datasetId", "==", datasetId))); await Promise.all(snap.docs.map((d) => deleteDoc(d.ref))); }
  catch (err) { console.warn("Couldn't clear its Python uploads", err); }
}

/* ---------- Field stats: the part of a strokes-gained file every signed-in user may read ---------- */
// Per player, per round, per category totals (see buildFieldSummary in sg.js), so players can see
// the rankings. Stored in pieces like everything else, at fieldStats/{datasetId}.
export async function publishFieldStats(datasetId, summary, sourceUploadedAt) {
  const ref = doc(db, "fieldStats", datasetId);
  const old = await getDoc(ref);
  // (update 406) the new pieces under new names, then the pointer to them, then the old ones go: someone reading while
  // it's written gets the old rankings or the new, never half of each (which read as no rankings at all)
  // (update 1349) gzipped (about a tenth of the size; every page load used to download it whole, and Firestore charges for that)
  const z = await gzipText(JSON.stringify(summary)), prefix = `${Date.now()}_`, pieces = [];
  for (let o = 0; o < z.length; o += STATS_Z) pieces.push(z.subarray(o, o + STATS_Z));
  await commitInChunks(pieces.map((p, i) => sized((b) => b.set(doc(ref, "chunks", `${prefix}${i}`), { z: Bytes.fromUint8Array(p) }), p.length + 200)));
  await setDoc(ref, { chunkCount: pieces.length, chunkPrefix: prefix, gz: true, sourceUploadedAt: sourceUploadedAt ?? null, publishedAt: serverTimestamp(), format: 3 }, { merge: true });
  const op = old.exists() ? old.data().chunkPrefix || "" : null;
  if (op !== null) for (let i = 0; i < (old.data().chunkCount || 0); i++) await deleteDoc(doc(ref, "chunks", `${op}${i}`)).catch(() => {});
}

/** When the field stats for a data file were last built from it (ms), or null if never. */
export async function fieldStatsSource(datasetId) {
  const snap = await getDoc(doc(db, "fieldStats", datasetId));
  // (format 3 carries each round's tour and its other stats by category; an older one is rebuilt)
  return snap.exists() ? (snap.data().format === 3 ? snap.data().sourceUploadedAt ?? 0 : 0) : null;
}

/** The published field stats for a data file, or null. */
// (update 312) read once per upload while the app is open (it's loaded up front, then every page reuses it)
const statsMemo = new Map(); // datasetId → { ver, promise }
const STATS_Z = 900000; // (update 1349) gzipped bytes a piece
const streamText = async (u8, tr) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(tr)).arrayBuffer());
const gzipText = (s) => streamText(new TextEncoder().encode(s), new CompressionStream("gzip"));
export async function getFieldStats(datasetId) {
  const snap = await getDoc(doc(db, "fieldStats", datasetId));
  if (!snap.exists()) return null;
  const ver = `${snap.data().sourceUploadedAt?.toMillis?.() ?? snap.data().sourceUploadedAt ?? ""}|${snap.data().chunkPrefix || ""}|${snap.data().chunkCount}`;
  const m = statsMemo.get(datasetId);
  if (m && m.ver === ver) return m.promise;
  // (update 1349) this device's copy when it has this version; otherwise downloaded once and kept
  const dk = devKey(`stats|${datasetId}`, ver);
  const promise = getDev(dk).then((hit) => hit ? { ...hit, sourceUploadedAt: snap.data().sourceUploadedAt }
    : readFieldStats(datasetId, snap).then((r) => { if (r) { const { sourceUploadedAt: _s, ...keep } = r; putDev(dk, `stats|${datasetId}`, keep); } return r; }));
  statsMemo.set(datasetId, { ver, promise });
  promise.then((r) => { if (!r) statsMemo.delete(datasetId); }, () => statsMemo.delete(datasetId));
  return promise;
}
async function readFieldStats(datasetId, snap) {
  const pre = snap.data().chunkPrefix || ""; // (update 406)
  const pieces = await Promise.all(Array.from({ length: snap.data().chunkCount }, (_, i) => getDoc(doc(db, "fieldStats", datasetId, "chunks", `${pre}${i}`))));
  try {
    let text;
    if (pieces.some((p) => p.data()?.z != null)) { // (update 1349: gzipped)
      const parts = pieces.map((p) => { const z = p.data()?.z; return z?.toUint8Array ? z.toUint8Array() : z instanceof Uint8Array ? z : new Uint8Array(0); });
      const all = new Uint8Array(parts.reduce((t, p) => t + p.length, 0)); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
      text = new TextDecoder().decode(await streamText(all, new DecompressionStream("gzip")));
    } else text = pieces.map((p) => p.data().data).join("");
    return { ...JSON.parse(text), sourceUploadedAt: snap.data().sourceUploadedAt };
  } catch { return null; }
}

export async function deleteDataset(datasetId) {
  clearDataCache();
  const snap = await getDoc(doc(db, "datasets", datasetId));
  if (!snap.exists()) return;
  for (const key of snap.data().clientKeys || []) {
    await deleteRowPieces(key, datasetId);
    await deleteDoc(doc(db, "clientData", key, "datasets", datasetId));
  }
  await deleteDoc(doc(db, "datasets", datasetId));
  await deleteImportsOf(datasetId);
  const fs = await getDoc(doc(db, "fieldStats", datasetId));
  if (fs.exists()) {
    for (let i = 0; i < (fs.data().chunkCount || 0); i++) await deleteDoc(doc(db, "fieldStats", datasetId, "chunks", `${fs.data().chunkPrefix || ""}${i}`));
    await deleteDoc(fs.ref);
  }
}

export function watchClientDatasets(clientKey, cb) {
  return onSnapshot(collection(db, "clientData", clientKey, "datasets"), (snap) =>
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
}

export async function getDatasetMeta(clientKey, datasetId) {
  const snap = await getDoc(doc(db, "clientData", clientKey, "datasets", datasetId));
  if (!snap.exists()) throw new UserError("That dataset isn't available to you.");
  return { id: snap.id, ...snap.data() };
}

export function getDatasetRows(clientKey, datasetId, chunkCount) { return memoRows(`R|${clientKey}|${datasetId}|${chunkCount}`, () => fetchRows(clientKey, datasetId, chunkCount)); }
async function fetchRows(clientKey, datasetId, chunkCount) {
  const chunks = await Promise.all(
    Array.from({ length: chunkCount }, (_, i) => getDoc(doc(db, "clientData", clientKey, "datasets", datasetId, "chunks", String(i)))));
  return (await Promise.all(chunks.map((snap) => readChunk(snap.data())))).flat(); // (update 399: gzipped or not)
}

/** The admin: one data file's catalogue record (its players, their names, when it was uploaded). */
export async function getDatasetRecord(datasetId) {
  const snap = await getDoc(doc(db, "datasets", datasetId));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

/** The admin: one player's rows in one request (lists the pieces, so it needs no record read first). */
// (update 312) a player's rows, kept while the app is open (cleared when a data file is uploaded or deleted)
const rowsMemo = new Map();
export function clearDataCache() { rowsMemo.clear(); statsMemo.clear(); clientsMemo = null; }
// (update 325) at most 8 players' rows (the oldest asked for goes first): a phone looking through many players doesn't pile them up
const memoRows = (k, fn) => {
  if (rowsMemo.has(k)) { const p = rowsMemo.get(k); rowsMemo.delete(k); rowsMemo.set(k, p); return p; }
  const p = fn(); rowsMemo.set(k, p); p.catch(() => rowsMemo.delete(k));
  while (rowsMemo.size > 8) rowsMemo.delete(rowsMemo.keys().next().value);
  return p;
};
import("./memory.js").then((m) => m.onFree("stats", "players' rows", () => { rowsMemo.clear(); })).catch(() => {}); // (update 556)
export const rowsMemoInfo = () => ({ players: rowsMemo.size, stats: statsMemo.size });
export function getDatasetRowsListed(clientKey, datasetId) { return memoRows(`L|${clientKey}|${datasetId}`, () => fetchRowsListed(clientKey, datasetId)); }
/* (update 1568) only the pieces below the player's record's count, as the cloud rebuild reads them: an upload that replaced a
   file left the old copy's extra pieces behind (tour_upload.py, fixed there too), and reading every piece listed counted
   those rounds twice (Sam Burns +1.17 on Player Stats, +1.09 in the rankings). The record is read alongside the list. */
async function fetchRowsListed(clientKey, datasetId) {
  const base = doc(db, "clientData", clientKey, "datasets", datasetId);
  const [meta, snap] = await Promise.all([getDoc(base), getDocs(collection(base, "chunks"))]);
  const n = meta.exists() ? Number(meta.data().chunkCount) || 0 : 0;
  const docs = snap.docs.filter((d) => /^\d+$/.test(d.id) && Number(d.id) < n).sort((a, b) => Number(a.id) - Number(b.id));
  return (await Promise.all(docs.map((d) => readChunk(d.data())))).flat();
}

/** Every clientKey known to the system, with a display label, from users/invites/datasets. */
// (update 312) kept for two minutes, so the Watchlist and Stats don't each read every user, code and file again
let clientsMemo = null;
export function adminAllClients() {
  if (clientsMemo && Date.now() - clientsMemo.at < 120000) return clientsMemo.promise;
  const promise = fetchAllClients();
  clientsMemo = { at: Date.now(), promise };
  promise.catch(() => { if (clientsMemo?.promise === promise) clientsMemo = null; });
  return promise;
}
async function fetchAllClients() {
  const [usersSnap, invitesSnap, datasetsSnap] = await Promise.all([
    getDocs(collection(db, "users")), getDocs(collection(db, "invites")), getDocs(collection(db, "datasets")),
  ]);
  const labels = new Map();
  // Players only: team members (coaches, caddies, ...) have "t_" keys and no data of their own.
  usersSnap.forEach((d) => { if (!isTeamKey(d.data().clientKey)) labels.set(d.data().clientKey, d.data().clientLabel); });
  invitesSnap.forEach((d) => {
    const k = d.data().clientKey;
    if (!isTeamKey(k) && !labels.has(k)) labels.set(k, d.data().clientLabel);
  });
  datasetsSnap.forEach((d) => (d.data().clientKeys || []).forEach((k) => { if (!labels.has(k)) labels.set(k, k.replace(/^c_/, "")); }));

  // Show players by name where the data has one. If two IDs share a name, add the ID so they
  // can be told apart ("Chris Walker (10452)"); pickers then make you choose which one.
  const ids = new Map(labels);             // key -> the ID as typed / in the data
  const names = new Map();                 // key -> player name
  datasetsSnap.forEach((d) => Object.entries(d.data().playerNames || {}).forEach(([k, n]) => { if (n) names.set(k, n); }));
  const count = new Map();
  for (const [k] of labels) if (names.has(k)) count.set(names.get(k).toLowerCase(), (count.get(names.get(k).toLowerCase()) || 0) + 1);
  for (const [k, id] of ids) {
    const n = names.get(k);
    if (n) labels.set(k, count.get(n.toLowerCase()) > 1 ? `${n} (${id})` : n);
  }
  return { labels, ids, names, usersSnap, invitesSnap, datasetsSnap };
}

/* ============================== Reports generated (update 169) ============================== */
// Each AI Insights report made (Generate AI Insights → Generate report), for the admin's At a glance count.
export function logReportRun({ uid = null, playerKey = null, source = null } = {}) {
  uid ||= auth.currentUser?.uid;
  if (!uid) return Promise.resolve();
  return addDoc(collection(db, "reportRuns"), { uid, at: serverTimestamp(), ...(playerKey ? { playerKey: String(playerKey).slice(0, 190) } : {}), ...(source ? { source: String(source).slice(0, 20) } : {}) });
}

/** (update 255) Every report made, for At a glance → Reports generated by player: [{ uid, playerKey, source, at }] */
export async function reportRunsList() {
  const R = await metricsReset(), snap = await getDocs(collection(db, "reportRuns"));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => !R || (x.at?.toMillis?.() ?? 0) >= R.ms); // (update 842)
}

/* ============================== AI use (update 255) ============================== */
// The AI service adds up its spend in config/aiSpend (all of it, from the start) and, from update 255, writes one
// aiCalls doc per answer (who asked, what it cost), for At a glance → AI Questions / AI Cost.
export async function aiUsage() {
  const [spendSnap, callsSnap] = await Promise.all([
    getDoc(doc(db, "config", "aiSpend")).catch(() => null),
    getDocs(collection(db, "aiCalls")).catch(() => ({ docs: [] })),
  ]);
  const R = await metricsReset();
  let spend = spendSnap?.exists?.() ? spendSnap.data() : null;
  const calls = callsSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((c) => !R || (c.at?.toMillis?.() ?? 0) >= R.ms); // (update 842: since the reset) (1495: the admin's own AI use counts: only site usage leaves them out)
  if (R && spend) spend = { ...spend, usdTotal: spend.usd, usd: calls.reduce((t, c) => t + Number(c.usd || 0), 0) }; // (the cap still counts every dollar: usdTotal)
  return { spend, calls };
}

/* ============================== Sign-ins ============================== */
// A sign-in = opening the portal signed in (each new browser session), so people who stay logged in
// still count when they come back. Logged in signins/{id} (for weekly numbers) and on the person's
// profile (their total and last sign-in).
export async function recordSignIn(uid, hasProfile) {
  await addDoc(collection(db, "signins"), { uid, at: serverTimestamp() });
  if (hasProfile) await updateDoc(doc(db, "users", uid), { signInCount: increment(1), lastSignInAt: serverTimestamp() });
}

/** Start of this week (Monday 00:00, local time). */
export function weekStart(now = new Date()) {
  const d = new Date(now); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

/* ============================== Storage estimate ============================== */
// Firebase's free (Spark) plan includes 1 GiB of Firestore storage. There's no way to ask Firestore how
// much is used from the browser, so this adds up what the portal stores: files are kept as text
// (base64), about 4/3 of their size; data files by what was written when they were uploaded.
export const STORAGE_QUOTA = 1024 ** 3;
export async function storageEstimate() {
  const [docs, datasets, atts, heat] = await Promise.all([
    getDocs(collection(db, "documents")), getDocs(collection(db, "datasets")),
    getDocs(collectionGroup(db, "attachments")).catch(() => ({ docs: [] })),
    getDocs(collection(db, "courseHeat")).catch(() => ({ docs: [] })),
  ]);
  // (update 460) Strategy Maps: the zones and hole images as stored (uploads before 460: about half a chunk each)
  const maps = heat.docs.reduce((n, d) => { const v = d.data(), est = (k) => (k || 0) * 450000;
    return n + (v.dataBytes ?? est(v.dataChunks)) + (v.rawBytes || 0) /* (update 496: the course's raw shots) */ + (v.playersBytes || 0) /* (update 985: each player's past shots) */ + Object.values(v.holes || {}).reduce((t, h) => t + (h.bytes ?? est(h.chunks)), 0); }, 0);
  const fileBytes = (snap) => snap.docs.reduce((n, d) => n + (d.data().sizeBytes || 0), 0) * 4 / 3;
  const reports = fileBytes(docs), attachments = fileBytes(atts);
  const data = datasets.docs.reduce((n, d) => {
    const v = d.data();
    return n + (v.storedBytes || (v.rowCount || 0) * ((v.columns || []).length || 6) * 8); // older files: estimated
  }, 0);
  const pdfSizes = docs.docs.map((d) => d.data().sizeBytes || 0).filter(Boolean);
  const used = (reports + attachments + data + maps) * 1.1; // + ~10% for names, indexes and everything else
  return { used, quota: STORAGE_QUOTA, reports, attachments, data, maps, typicalPdf: pdfSizes.length ? pdfSizes.reduce((a, b) => a + b, 0) / pdfSizes.length : 2 * 1024 ** 2 };
}

/* (update 842) Reset usage metrics (User Access › At a glance): nothing is deleted; config/metrics keeps when the reset was
   (and, for the usage box, what today's usage records already held then), and every usage figure counts from it. */
let resetMemo = null;
export async function metricsReset(fresh = false) {
  if (resetMemo && !fresh) return resetMemo;
  resetMemo = getDoc(doc(db, "config", "metrics")).then((s) => { const v = s?.exists?.() ? s.data() : null; return v?.resetAt ? { at: v.resetAt, ms: v.resetAt.toMillis?.() ?? 0, day: v.day || "", baseline: v.baseline || {} } : null; }).catch(() => null);
  return resetMemo;
}
export async function resetMetrics() {
  const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const today = await getDocs(query(collection(db, "usage"), where("day", "==", day))).catch(() => ({ docs: [] }));
  /* (update 1491) every count the record holds then (the 1476 ones too), and the journeys already in it */
  const MAPS = ["pages", "pageSec", "paths", "dev", "hrs", "ev", "sec", "picks", "q", "qx", "fr"];
  const baseline = Object.fromEntries(today.docs.map((x) => { const v = x.data(); return [x.id, { seconds: v.seconds || 0, visits: v.visits || 0, ...Object.fromEntries(MAPS.map((k) => [k, v[k] || {}])), jIds: Object.keys(v.j || {}) }]; }));
  await setDoc(doc(db, "config", "metrics"), { resetAt: serverTimestamp(), day, baseline, by: auth.currentUser?.uid || null });
  resetMemo = null; return metricsReset(true);
}
export async function adminStats() {
  const R = await metricsReset(true); // (update 842)
  const [{ labels, usersSnap, invitesSnap, datasetsSnap }, documentsSnap] =
    await Promise.all([adminAllClients(), getDocs(collection(db, "documents"))]);
  const now = Date.now();
  const openInvites = invitesSnap.docs.filter((d) => {
    const v = d.data();
    return !v.usedBy && !v.revoked && (!v.expiresAt || v.expiresAt.toMillis() > now);
  }).length;
  // This week's sign-ins (since Monday) and how many different people they came from.
  const since = Timestamp.fromMillis(Math.max(weekStart().getTime(), R?.ms || 0)); // (update 842: and not before a reset)
  const weekSnap0 = await getDocs(query(collection(db, "signins"), where("at", ">=", since))).catch(() => ({ docs: [] })), weekSnap = { docs: weekSnap0.docs.filter((d) => notAdmin(d.data().uid)) }; // (update 1493)
  const weekUids = new Set(weekSnap.docs.map((d) => d.data().uid));
  // who each sign-in was (the admin isn't in users: "You")
  const names = new Map(usersSnap.docs.map((d) => [d.id, d.data().name || d.data().email || "Someone"]));
  const me = auth.currentUser?.uid;
  const weekly = weekSnap.docs.map((d) => ({ uid: d.data().uid, at: d.data().at, name: d.data().uid === me ? "You" : names.get(d.data().uid) || "Someone (account removed)" }))
    .sort((a, b) => (b.at?.toMillis?.() ?? 0) - (a.at?.toMillis?.() ?? 0));
  // (update 169) every AI Insights report made: a count (one read per thousand, not one per report)
  const reports = await getCountFromServer(R ? query(collection(db, "reportRuns"), where("at", ">=", R.at)) : collection(db, "reportRuns")).then((s) => s.data().count).catch(() => null); // (1495: the admin's reports count)
  // (update 842) each person's sign-ins since the reset (their profile's total counts from the start)
  const signSince = R ? await getDocs(query(collection(db, "signins"), where("at", ">=", R.at))).then((s) => { const m = new Map(); for (const x of s.docs) if (notAdmin(x.data().uid)) m.set(x.data().uid, (m.get(x.data().uid) || 0) + 1); return m; }).catch(() => new Map()) : null;
  return { clients: labels.size, accounts: usersSnap.size, openInvites, datasets: datasetsSnap.size, documents: documentsSnap.size,
    weeklySignIns: weekSnap.docs.length, weeklyUsers: weekUids.size, weekly, reports, reset: R, signSince };
}

/* ============================== Documents (PDF/PPTX) ============================== */

export function watchAdminDocuments(cb) {
  return onSnapshot(query(collection(db, "documents"), orderBy("uploadedAt", "desc")), (snap) =>
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
}

/** Two listeners merged client-side (shared docs + this client's own), so no composite index is needed. */
export function watchVisibleDocuments(clientKey, cb) {
  const state = { shared: [], mine: [] };
  const emit = () => cb([...state.shared, ...state.mine].sort((a, b) => (b.uploadedAt?.toMillis() ?? 0) - (a.uploadedAt?.toMillis() ?? 0)));
  const un1 = onSnapshot(query(collection(db, "documents"), where("audienceClientKey", "==", null)), (s) => {
    state.shared = s.docs.map((d) => ({ id: d.id, ...d.data() })); emit();
  });
  const un2 = onSnapshot(query(collection(db, "documents"), where("audienceClientKey", "==", clientKey)), (s) => {
    state.mine = s.docs.map((d) => ({ id: d.id, ...d.data() })); emit();
  });
  return () => { un1(); un2(); };
}

/** Reports shared with everyone (no specific player). */
export function watchEveryoneDocuments(cb) {
  return onSnapshot(query(collection(db, "documents"), where("audienceClientKey", "==", null)), (s) =>
    cb(s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.uploadedAt?.toMillis() ?? 0) - (a.uploadedAt?.toMillis() ?? 0))));
}

/** What a team member sees for one player: documents shared with everyone, plus that player's
 *  documents opened up to the team member's role. The latter are read from small pointer records
 *  at teamDocs/{player}/roles/{role}/docs/{docId}, because Firestore rules can only approve a
 *  query they can check up front, and "is my role in this document's list?" isn't one of those. */
export function watchTeamDocuments(clientKey, role, cb) {
  const state = { shared: [], team: [] };
  const emit = () => cb([...state.shared, ...state.team].sort((a, b) => (b.uploadedAt?.toMillis() ?? 0) - (a.uploadedAt?.toMillis() ?? 0)));
  const un1 = onSnapshot(query(collection(db, "documents"), where("audienceClientKey", "==", null)), (s) => {
    state.shared = s.docs.map((d) => ({ id: d.id, ...d.data() })); emit();
  });
  const un2 = onSnapshot(collection(db, "teamDocs", clientKey, "roles", role, "docs"), (s) => {
    state.team = s.docs.map((d) => ({ id: d.id, ...d.data() })); emit();
  }, () => { state.team = []; emit(); });
  return () => { un1(); un2(); };
}

/** Pick the right document feed for whoever is looking: a team member viewing a player, or the
 *  player themselves (also used for the admin's preview, which shows exactly what the player sees). */
export function watchDocumentsFor(clientKey, teamRole, cb) {
  return teamRole ? watchTeamDocuments(clientKey, teamRole, cb) : watchVisibleDocuments(clientKey, cb);
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(new UserError(`Couldn't read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

async function base64ChunksToBlobUrl(getChunk, chunkCount, mimeType) {
  const chunks = await Promise.all(Array.from({ length: chunkCount }, (_, i) => getChunk(i)));
  const base64 = chunks.map((snap) => snap.data().data).join("");
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

export async function uploadDocument({ title, description, audienceClientKey, teamRoles = [], category = "performance", course = "", file, onProgress }) {
  const base64 = await fileToBase64(file);
  const chunks = splitString(base64, DOC_CHUNK_CHARS);
  const docRef = doc(collection(db, "documents"));
  // Callaway analysts always see every report sent to their players.
  const roles = audienceClientKey ? [...new Set([...teamRoles.map(normRole).filter(Boolean), ANALYST_ROLE])] : [];
  const meta = {
    title, description: description || "", audienceClientKey: audienceClientKey || null, teamRoles: roles, category, ...(course ? { course } : {}), // (a course map: which course, update 160)
    originalName: file.name, mimeType: file.type || "application/octet-stream", sizeBytes: file.size,
    chunkCount: chunks.length, uploadedAt: serverTimestamp(),
  };
  // Chunks first, the visible records last, so nobody ever sees a document whose file isn't there yet.
  // Big files go up in several batches; if something fails part-way, clear out what was written.
  try {
    await commitInChunks(chunks.map((data, i) => sized((batch) => batch.set(doc(docRef, "chunks", String(i)), { data }), data.length)), onProgress);
    await commitInChunks([
      (batch) => batch.set(docRef, meta),
      ...roles.map((role) => (batch) => batch.set(doc(db, "teamDocs", audienceClientKey, "roles", role, "docs", docRef.id), meta)),
    ]);
  } catch (err) {
    deleteCollection(collection(db, "documents", docRef.id, "chunks")).catch(() => {});
    throw err;
  }
  return docRef.id;
}

/** One-off catch-up: give Callaway analysts access to player reports uploaded before they existed. */
export async function ensureAnalystReportAccess() {
  const snap = await getDocs(collection(db, "documents"));
  const ops = [];
  snap.forEach((d) => {
    const v = d.data();
    if (!v.audienceClientKey || (v.teamRoles || []).includes(ANALYST_ROLE)) return;
    const teamRoles = [...(v.teamRoles || []), ANALYST_ROLE];
    ops.push((b) => b.update(d.ref, { teamRoles }));
    ops.push((b) => b.set(doc(db, "teamDocs", v.audienceClientKey, "roles", ANALYST_ROLE, "docs", d.id), { ...v, teamRoles }));
  });
  if (ops.length) await commitInChunks(ops);
  return ops.length / 2;
}

/** Admin: move a report between Performance and Course (also updates the team copies). */
export async function setReportCategory(docId, category) {
  const snap = await getDoc(doc(db, "documents", docId));
  if (!snap.exists()) return;
  const { audienceClientKey, teamRoles = [] } = snap.data();
  const batch = writeBatch(db);
  batch.update(snap.ref, { category });
  for (const role of audienceClientKey ? teamRoles : []) {
    batch.update(doc(db, "teamDocs", audienceClientKey, "roles", role, "docs", docId), { category });
  }
  await batch.commit();
}

/** Admin (update 162): which course a report or map is for (also on the team copies). */
export async function setDocumentCourse(docId, course) {
  const snap = await getDoc(doc(db, "documents", docId));
  if (!snap.exists()) return;
  const { audienceClientKey, teamRoles = [] } = snap.data();
  const batch = writeBatch(db);
  batch.update(snap.ref, { course: course || "" });
  for (const role of audienceClientKey ? teamRoles : []) batch.update(doc(db, "teamDocs", audienceClientKey, "roles", role, "docs", docId), { course: course || "" });
  await batch.commit();
}

export async function deleteDocumentFile(docId) {
  const snap = await getDoc(doc(db, "documents", docId));
  const { audienceClientKey, teamRoles = [] } = snap.exists() ? snap.data() : {};
  for (const role of audienceClientKey ? teamRoles : []) {
    await deleteDoc(doc(db, "teamDocs", audienceClientKey, "roles", role, "docs", docId));
  }
  await deleteCollection(collection(db, "documents", docId, "chunks"));
  await deleteDoc(doc(db, "documents", docId));
}

export function getDocumentBlobUrl(docMeta) {
  return base64ChunksToBlobUrl(
    (i) => getDoc(doc(db, "documents", docMeta.id, "chunks", String(i))), docMeta.chunkCount, docMeta.mimeType);
}

/* ============================== Attachments ============================== */
// Files attached to a question or reply live with the conversation:
//   threads/{threadId}/attachments/{id}           details
//   threads/{threadId}/attachments/{id}/chunks/n  the file, in pieces
// and the message lists them, so anyone who can read the conversation can open them.

export function checkAttachments(files) {
  if (files.length > MAX_ATTACHMENTS) throw new UserError(`You can attach up to ${MAX_ATTACHMENTS} files at a time.`);
  const big = files.find((f) => f.size > MAX_ATTACHMENT_BYTES);
  if (big) throw new UserError(`${big.name} is larger than the ${readableSize(MAX_ATTACHMENT_BYTES)} limit for attachments.`);
}

async function uploadAttachments(threadId, files, uid, onProgress) {
  const out = [];
  const total = files.reduce((n, f) => n + f.size, 0) || 1;
  let before = 0;
  for (const file of files) {
    const chunks = splitString(await fileToBase64(file), DOC_CHUNK_CHARS);
    const ref = doc(collection(db, "threads", threadId, "attachments"));
    await commitInChunks(
      chunks.map((data, i) => sized((b) => b.set(doc(ref, "chunks", String(i)), { data }), data.length)),
      onProgress && ((done, all) => onProgress(before + (file.size * done) / all, total)),
    );
    const meta = { name: file.name, mimeType: file.type || "application/octet-stream", sizeBytes: file.size, chunkCount: chunks.length };
    await setDoc(ref, { ...meta, uploaderUid: uid, createdAt: serverTimestamp() });
    out.push({ id: ref.id, ...meta });
    before += file.size;
    if (onProgress) onProgress(before, total);
  }
  return out;
}

/* (update 292) Files in a chat: chatRooms/{roomId}/attachments/{id} (+ /chunks/n), the same way as a question's. */
export async function uploadChatFiles(roomId, files, uid, onProgress) {
  checkAttachments(files);
  const out = [];
  const total = files.reduce((n, f) => n + f.size, 0) || 1;
  let before = 0;
  for (const file of files) {
    const chunks = splitString(await fileToBase64(file), DOC_CHUNK_CHARS);
    const ref = doc(collection(db, "chatRooms", roomId, "attachments"));
    await commitInChunks(
      chunks.map((data, i) => sized((b) => b.set(doc(ref, "chunks", String(i)), { data }), data.length)),
      onProgress && ((done, all) => onProgress(before + (file.size * done) / all, total)),
    );
    const meta = { name: file.name, mimeType: file.type || "application/octet-stream", sizeBytes: file.size, chunkCount: chunks.length };
    await setDoc(ref, { ...meta, uploaderUid: uid, createdAt: serverTimestamp() });
    out.push({ id: ref.id, ...meta });
    before += file.size;
  }
  return out;
}
export function getChatFileUrl(roomId, att) {
  return base64ChunksToBlobUrl((i) => getDoc(doc(db, "chatRooms", roomId, "attachments", att.id, "chunks", String(i))), att.chunkCount, att.mimeType);
}

export function getAttachmentBlobUrl(threadId, att) {
  return base64ChunksToBlobUrl(
    (i) => getDoc(doc(db, "threads", threadId, "attachments", att.id, "chunks", String(i))), att.chunkCount, att.mimeType);
}

/* ============================== Questions ============================== */

/** The team listed for a player in the roster: [{ email, name, role }]. */
export async function getPlayerTeam(clientKey) {
  const snap = await getDoc(doc(db, "teams", clientKey));
  return snap.exists() ? snap.data().members || [] : [];
}

/** For a team member: questions their players chose to share with them, across all their players. */
export function watchSharedWithMe(playerKeys, email, cb) {
  const byPlayer = new Map();
  const emit = () => cb([...byPlayer.values()].flat().sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0)));
  const unsubs = playerKeys.map((key) => onSnapshot(
    collection(db, "threadShares", key, "members", norm(email), "threads"),
    (snap) => { byPlayer.set(key, snap.docs.map((d) => ({ id: d.id, ...d.data() }))); emit(); },
    () => { byPlayer.set(key, []); emit(); },
  ));
  if (!playerKeys.length) cb([]);
  return () => unsubs.forEach((u) => u());
}

export function watchAdminThreads(cb) {
  return onSnapshot(query(collection(db, "threads"), orderBy("updatedAt", "desc")), (snap) =>
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
}

/** Sorted client-side (not server-side) so no composite index is required. */
export function watchMyThreads(uid, cb) {
  return onSnapshot(query(collection(db, "threads"), where("uid", "==", uid)), (snap) =>
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0))));
}

export function watchThread(threadId, cb) {
  return onSnapshot(doc(db, "threads", threadId), (snap) => cb(snap.exists() ? { id: snap.id, ...snap.data() } : null));
}

export function watchMessages(threadId, cb) {
  return onSnapshot(query(collection(db, "threads", threadId, "messages"), orderBy("createdAt", "asc")), (snap) =>
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
}

/** sample: true marks a test question the admin sends from the player preview. It's stored under the
 *  admin's own account, so the real player never sees it. */
export async function askQuestion({ uid, clientKey, clientLabel, askerName, askerEmail, subject, body, sample = false, shareWith = [], files = [], onProgress, about = null }) {
  checkAttachments(files);
  // Two sequential writes, not one batch: the message-create rule reads the parent thread to
  // confirm ownership, and a sibling document created in the same batch isn't guaranteed visible
  // to that read yet. Awaiting the thread's creation first makes the second write unambiguous.
  const threadRef = doc(collection(db, "threads"));
  await setDoc(threadRef, {
    uid, clientKey, clientLabel, askerName, askerEmail, subject,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(), adminUnread: true, userUnread: false, lastFromAdmin: false,
    ...(sample ? { sample: true } : {}),
    // A coach / caddy / other can say which of their players the question is about.
    ...(about ? { aboutKey: about.key, aboutLabel: about.label } : {}),
    // Team members the player chose to include. They can read the conversation; the admin always gets it.
    sharedWith: shareWith.map((m) => norm(m.email)),
    sharedWithNames: shareWith.map((m) => ({ name: m.name, role: m.role })),
  });
  const attachments = await uploadAttachments(threadRef.id, files, uid, onProgress);
  await addDoc(collection(db, "threads", threadRef.id, "messages"), {
    fromAdmin: false, body, authorUid: uid, createdAt: serverTimestamp(), attachments,
  });
  // A small pointer per team member so it shows up in their My Questions list.
  const shares = await Promise.allSettled(shareWith.map((m) => setDoc(
    doc(db, "threadShares", clientKey, "members", norm(m.email), "threads", threadRef.id),
    { subject, clientLabel, askerName, createdAt: serverTimestamp() })));
  shares.filter((r) => r.status === "rejected").forEach((r) => console.error("Couldn't share question:", r.reason));
  return threadRef.id;
}

export async function replyToThread(threadId, { fromAdmin, body, authorUid, authorName = "", files = [], onProgress }) {
  checkAttachments(files);
  const attachments = await uploadAttachments(threadId, files, authorUid, onProgress);
  const batch = writeBatch(db);
  batch.set(doc(collection(db, "threads", threadId, "messages")), { fromAdmin, body, authorUid, ...(authorName ? { authorName } : {}), createdAt: serverTimestamp(), attachments });
  batch.update(doc(db, "threads", threadId), {
    updatedAt: serverTimestamp(), adminUnread: !fromAdmin, userUnread: fromAdmin, lastFromAdmin: fromAdmin,
    archived: false, // a new message brings a completed question back
  });
  await batch.commit();
}

/** Admin: forward a question to Callaway analysts ([{ uid, name }]), so they can read and answer it. */
export function forwardThread(threadId, analysts) {
  return updateDoc(doc(db, "threads", threadId), { forwardedTo: analysts.map((a) => a.uid), forwardedNames: analysts.map((a) => a.name) });
}

/** Analyst: the questions forwarded to you. */
export function watchForwardedToMe(uid, cb) {
  return onSnapshot(query(collection(db, "threads"), where("forwardedTo", "array-contains", uid)),
    (s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0))),
    () => cb([]));
}

/** Mark a question completed (moves it to Archived) or reopen it. Completing also clears
 *  its "new" flag for whoever did it. */
export function setThreadArchived(threadId, archived, { asAdmin }) {
  const update = { archived, archivedAt: archived ? serverTimestamp() : null };
  if (archived) update[asAdmin ? "adminUnread" : "userUnread"] = false;
  return updateDoc(doc(db, "threads", threadId), update);
}

/** Delete a question for everyone: its messages, attachments and team shares, then the question. */
export async function deleteThread(threadId) {
  const ref = doc(db, "threads", threadId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;
  const t = snap.data();
  const ops = (t.sharedWith || []).map((email) => (b) =>
    b.delete(doc(db, "threadShares", t.clientKey, "members", email, "threads", threadId)));
  const atts = await getDocs(collection(ref, "attachments"));
  atts.forEach((a) => {
    for (let i = 0; i < (a.data().chunkCount || 0); i++) ops.push((b) => b.delete(doc(a.ref, "chunks", String(i))));
    ops.push((b) => b.delete(a.ref));
  });
  const msgs = await getDocs(collection(ref, "messages"));
  msgs.forEach((m) => ops.push((b) => b.delete(m.ref)));
  await commitInChunks(ops);
  await deleteDoc(ref); // last: the rules above check ownership against it
}

export function markThreadReadByAdmin(threadId) {
  return updateDoc(doc(db, "threads", threadId), { adminUnread: false });
}
export function markThreadReadByUser(threadId) {
  return updateDoc(doc(db, "threads", threadId), { userUnread: false });
}

/* (update 281) Cal (the AI assistant) is turned on per person by the admin: calAccess/{access code} { on }.
   Keyed by the code, so it can be set before they sign up and follows them after.
   (update 305) the same doc says whether they may message Callaway Analyst: { analyst } (missing = yes). */
export function watchCalAccess(cb) {
  return onSnapshot(collection(db, "calAccess"), (snap) => cb(new Map(snap.docs.map((d) => [d.id, { on: !!d.data().on, analyst: d.data().analyst !== false, coach: !!d.data().coach, scout: !!d.data().scout, equip: !!d.data().equip, evals: !!d.data().evals /* (update 1418) */, questions: !!d.data().questions /* (update 1421) */ /* (update 1049) */, staff: !!d.data().staff /* (update 891) */, playerChat: d.data().playerChat ?? null }]))), () => cb(new Map()));
}
export async function setCalAccess(code, on) {
  await setDoc(doc(db, "calAccess", code), { on: !!on, updatedAt: serverTimestamp() }, { merge: true });
}
export async function setAnalystAccess(code, on) {
  await setDoc(doc(db, "calAccess", code), { analyst: !!on, updatedAt: serverTimestamp() }, { merge: true });
}
/** (update 377) Player chat: may they message the players they have access to without being friends first. */
export async function setPlayerChatAccess(code, on) {
  await setDoc(doc(db, "calAccess", code), { playerChat: !!on, updatedAt: serverTimestamp() }, { merge: true });
}
/** (update 371) Allow coaching: may they send practice plans to the players they work with (off unless turned on). */
export async function setCoachAccess(code, on) {
  await setDoc(doc(db, "calAccess", code), { coach: !!on, updatedAt: serverTimestamp() }, { merge: true });
}
/** (update 895) Analyst: an Employee who answers Chat & support with the admin (the support inbox and the team's chat). */
export async function setStaffAccess(code, on) {
  await setDoc(doc(db, "calAccess", code), { staff: !!on, updatedAt: serverTimestamp() }, { merge: true });
}
export async function myStaffAccess(inviteCode) {
  if (!inviteCode) return false;
  try { const s = await getDoc(doc(db, "calAccess", inviteCode)); return !!(s.exists() && s.data().staff); } catch { return false; }
}
/** (update 895) the Analyst user type is gone: an analyst is an Employee with Analyst ticked. Turns each old one into that. */
export async function migrateAnalysts(users, invites) {
  const jobs = [];
  for (const u of users || []) if (u.kind === "analyst") { jobs.push(updateDoc(doc(db, "users", u.uid), { kind: "employee" })); if (u.inviteCode) jobs.push(setStaffAccess(u.inviteCode, true)); }
  for (const v of invites || []) if (v.kind === "analyst") { jobs.push(updateDoc(doc(db, "invites", v.code), { kind: "employee", note: "Employee" })); jobs.push(setStaffAccess(v.code, true)); }
  await Promise.all(jobs.map((j) => j.catch(() => {}))); return jobs.length;
}
/** (update 891) Scouting: may they open Stats › Scouting (off unless turned on; the admin always can). */
export async function setScoutAccess(code, on) {
  await setDoc(doc(db, "calAccess", code), { scout: !!on, updatedAt: serverTimestamp() }, { merge: true });
}
/** (update 1049) Equipment: may they open Stats › Equipment (off unless turned on; the admin always can). */
export async function setEquipAccess(code, on) {
  await setDoc(doc(db, "calAccess", code), { equip: !!on, updatedAt: serverTimestamp() }, { merge: true });
}
/** (update 1418) Stat Evaluations: may they open Rankings and Comparisons (off unless turned on; the admin always can). */
export async function setEvalsAccess(code, on) {
  await setDoc(doc(db, "calAccess", code), { evals: !!on, updatedAt: serverTimestamp() }, { merge: true });
}
export async function myEvalsAccess(inviteCode) {
  if (!inviteCode) return false;
  try { const s = await getDoc(doc(db, "calAccess", inviteCode)); return !!(s.exists() && s.data().evals); } catch { return false; }
}
/** (update 1421) Questions: may they ask Callaway's analysts questions on Chat & support (off unless turned on) */
export async function setQuestionsAccess(code, on) {
  await setDoc(doc(db, "calAccess", code), { questions: !!on, updatedAt: serverTimestamp() }, { merge: true });
}
export async function myQuestionsAccess(inviteCode) {
  if (!inviteCode) return false;
  try { const s = await getDoc(doc(db, "calAccess", inviteCode)); return !!(s.exists() && s.data().questions); } catch { return false; }
}
export async function myEquipAccess(inviteCode) {
  if (!inviteCode) return false;
  try { const s = await getDoc(doc(db, "calAccess", inviteCode)); return !!(s.exists() && s.data().equip); } catch { return false; }
}
export async function myScoutAccess(inviteCode) {
  if (!inviteCode) return false;
  try { const s = await getDoc(doc(db, "calAccess", inviteCode)); return !!(s.exists() && s.data().scout); } catch { return false; }
}
export async function myCoachAccess(inviteCode) {
  if (!inviteCode) return false;
  try { const s = await getDoc(doc(db, "calAccess", inviteCode)); return !!(s.exists() && s.data().coach); } catch { return false; }
}
/** Whether Cal is on for this signed-in person (their profile's access code). */
export async function myCalAccess(inviteCode) {
  if (!inviteCode) return false;
  try { const s = await getDoc(doc(db, "calAccess", inviteCode)); return !!(s.exists() && s.data().on); } catch { return false; }
}
/** (update 305) Whether this signed-in person may message Callaway Analyst (yes unless the admin turned it off). */
export async function myAnalystAccess(inviteCode) { return true; /* (update 892) Chat & support is open to everyone */ }
export async function myAnalystAccessOld(inviteCode) {
  if (!inviteCode) return true;
  try { const s = await getDoc(doc(db, "calAccess", inviteCode)); return !(s.exists() && s.data().analyst === false); } catch { return true; }
}
/** (update 305) "Report an issue": a conversation with only the admin (issue_{uid}), plus the message. */
export async function reportIssue({ uid, name, text, page }) {
  const { adminUids } = await import("./firebase-init.js");
  const admins = adminUids.filter((x) => x !== uid);
  if (!admins.length) throw new Error("no admin");
  const id = `issue_${uid}`, ref = doc(db, "chatRooms", id);
  const snap = await getDoc(ref);
  if (!snap.exists()) await setDoc(ref, { type: "group", issue: true, name: "Report an issue", members: [uid, ...admins], createdBy: uid, createdAt: serverTimestamp(), lastAt: serverTimestamp(), lastText: "", lastBy: "" });
  const body = `${text}${page ? `\n\n(Page: ${page})` : ""}`.slice(0, 2000);
  await addDoc(collection(db, "chatRooms", id, "messages"), { uid, name: name || "", body, createdAt: serverTimestamp() });
  await updateDoc(ref, { lastAt: serverTimestamp(), lastText: body.slice(0, 120), lastBy: uid });
}
