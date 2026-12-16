// (update 1496) An Act as tab (?actas=, or one already acting: sessionStorage "ta:actAs") keeps its own settings, in this
// tab only, starting empty: localStorage is shared by every tab of the site, so the tab opened on the admin's player
// (and anything picked there changed the admin's own tab). Here, before anything reads it, localStorage is swapped for
// this tab's own store (sessionStorage, its keys marked "as:"), as a new browser would have.
(function () {
  var acting = false;
  try { acting = /[?&]actas=/.test(location.search) || !!sessionStorage.getItem("ta:actAs"); } catch (e) { return; }
  if (!acting) return;
  var ss = window.sessionStorage, P = "as:";
  var keys = function () { var a = []; for (var i = 0; i < ss.length; i++) { var k = ss.key(i); if (k && k.indexOf(P) === 0) a.push(k.slice(P.length)); } return a; };
  var store = {
    getItem: function (k) { return ss.getItem(P + k); },
    setItem: function (k, v) { ss.setItem(P + k, String(v)); },
    removeItem: function (k) { ss.removeItem(P + k); },
    clear: function () { keys().forEach(function (k) { ss.removeItem(P + k); }); },
    key: function (i) { var a = keys(); return i < a.length ? a[i] : null; },
    get length() { return keys().length; },
  };
  try { Object.defineProperty(window, "localStorage", { configurable: true, get: function () { return store; } }); } catch (e) { /* */ }
})();
// (update 881) Dates without a time ("2025-08-07", as the stats files have them) were read as midnight UTC: in America that's
// the evening before, so every event showed a day early (Wednesday to Saturday, not Thursday to Sunday). Loaded before
// everything else: a bare date is read as noon on that day where you are, so it shows as that day everywhere, and the same
// date in any time zone (noon is 12 hours from either end). A date with a time is read as it always was.
(function () {
  if (window.__taDateFix) return; window.__taDateFix = true;
  var D = Date, ISO = /^\s*(\d{4})-(\d{2})-(\d{2})\s*$/;
  function noon(s) { var m = ISO.exec(s); return m ? new D(+m[1], +m[2] - 1, +m[3], 12, 0, 0, 0).getTime() : null; }
  function TADate() {
    var a = arguments;
    if (!(this instanceof TADate)) return D(); // Date() as a function: the time now, as text
    if (a.length === 1 && typeof a[0] === "string") { var t = noon(a[0]); if (t != null) return new D(t); }
    if (a.length === 0) return new D();
    return new (Function.prototype.bind.apply(D, [null].concat(Array.prototype.slice.call(a))))();
  }
  TADate.prototype = D.prototype;
  TADate.now = D.now; TADate.UTC = D.UTC;
  TADate.parse = function (s) { if (typeof s === "string") { var t = noon(s); if (t != null) return t; } return D.parse(s); };
  try { Object.setPrototypeOf(TADate, D); } catch (e) { /* */ }
  window.Date = TADate;
})();
