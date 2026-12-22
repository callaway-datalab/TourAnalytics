// Chat (update 101): the same page for everyone, from the admin to analysts, players, coaches and caddies.
//   • Direct messages and named groups (chatRooms/{id}, messages in chatRooms/{id}/messages); anyone in a group
//     can add people or leave
//   • (Company chat was taken out in update 141: message analysts directly, or make a group)
//   • Friends: ask someone by their email; once they accept you can message each other. Callaway's analysts are
//     on everyone's list from the start, and can't be removed (update 141)
// What differs is only who you can message: the admin and analysts anyone; everyone else Callaway staff, their
// own team and their friends. The Firestore rules check this too (chatReach, chatFriends; see chatCircles.js).
// (update 170) Callaway's analysts are anonymous from the outside: players, coaches and caddies message their friends
// and team, or "Callaway Analyst", and every analyst's message shows to them as Callaway Analyst. Inside, the admin
// and every analyst see each Callaway Analyst conversation, and mark it Working on it or Unable (the admin can
// also Assign it), so everyone knows who's answering. That status (chatTriage/{roomId}) only staff can read.
// (update 175) Delete a chat: it goes from your list, with its messages so far (chatHidden/{uid}: room → when).
// Everyone else in it keeps theirs; a new message brings it back with just what's new. The admin can also
// delete a chat for everyone.
import { collection, onSnapshot, query, where } from "https://www.gstatic.com/firebasejs/12.12.1/firebase-firestore.js";
import { db } from "./firebase-init.js";


const readKey = (uid, roomId) => `chatRead:${uid}:${roomId}`;
const lastRead = (uid, roomId) => { try { return Number(localStorage.getItem(readKey(uid, roomId))) || 0; } catch { return 0; } };
const ms = (t) => t?.toMillis?.() ?? (t instanceof Date ? t.getTime() : 0);

/** Unread chats (and friend requests waiting for you), for the header badge. */
export function watchChatUnread(uid, cb) {
  let rooms = [], requests = 0;
  const count = () => cb(rooms.filter((r) => ms(r.lastAt) > lastRead(uid, r.id) && r.lastBy && r.lastBy !== uid).length + requests);
  const a = onSnapshot(query(collection(db, "chatRooms"), where("members", "array-contains", uid)), (s) => { rooms = s.docs.map((d) => ({ id: d.id, ...d.data() })); count(); }, () => {});
  const b = onSnapshot(query(collection(db, "friendRequests"), where("to", "==", uid)), (s) => { requests = s.size; count(); }, () => {});
  window.addEventListener("ta-chat-read", count);
  return () => { a(); b(); window.removeEventListener("ta-chat-read", count); };
}


