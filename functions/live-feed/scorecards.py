"""(update 1029) Scorecards for the portal: results/cards/{T_ID}.json, every player's strokes on every hole of every round.

The portal's Live Feed round scores, tournament stories and Clutch numbers read these files. pga.get_scorecards() (update 915)
reads the PGA Tour API's SyndScorecard; this file decides which events and rounds to fetch and writes the files.

Called once at the end of build_data.main() (one pasted line, see DEPLOY note below). It uses build_data's own read / write /
OUT, so the Cloud Run wrapper (main.py) saves every file to Firestore as it's written, the same as the results files.

(update 1038) Only the event in progress makes API calls (and its last round once more as it finishes); every other event is
read from what's stored. Old events never saved are fetched only with CARDS_BACKFILL set (calls a run, default 0). A 403 (a quota)
stops the scorecard calls for the rest of the run.

Which events: the ones in results/{tour}-{year}.json (written by api_extras), the event in progress first, then the finished
ones newest first, so past seasons fill in over a few runs. A finished event is fetched once; an event in progress has its
latest round fetched again every run (the rounds before it are over and kept). At most CARDS_BUDGET API calls a run
(default 40; one call = one round of one event, the whole field). Anything that fails for a temporary reason is tried next run.

File: {"tid", "name", "par": [18], "rounds": {"1": {pid: [18 strokes, 0 = not played]}}, "names": {pid: name},
       "final": bool, "reader": pga.READER_V, "fetched_at"}
      or, when the API answered but nothing could be read: {"tid", "note", "shape", "reader", "final"} (the layout only, no values)
"""
import os
import sys
from datetime import datetime, timezone


def _log(msg):
    print(f"  cards: {msg}", flush=True)


def _par_of(cards):
    """Each hole's par: what most players' cards say."""
    par = []
    for h in range(18):
        votes = {}
        for c in cards.values():
            p = (c.get("par") or [None] * 18)[h]
            if p:
                votes[p] = votes.get(p, 0) + 1
        par.append(max(votes, key=votes.get) if votes else 0)
    return par


def _rounds_to_try(ev, have_rounds, have_final=True):
    """Round numbers worth asking for: up to the most rounds anyone has played (the leaderboard's maxrnd), plus the next
    one while the event is on. Without maxrnd (results saved before it was kept): 1 to 4."""
    mx = 0
    for r in ev.get("rows") or []:
        try:
            mx = max(mx, int(float(r.get("maxrnd") or 0)))
        except (TypeError, ValueError):
            pass
    top = min(4, mx + (0 if ev.get("final") else 1)) if mx else 4
    rs = list(range(1, max(top, 1) + 1))
    latest = max([int(k) for k in have_rounds] or [0])
    if ev.get("final"):   # (just finished since the last run: its last round, read while it was on, is read once more, complete)
        return [r for r in rs if str(r) not in have_rounds or (not have_final and r == latest)]
    # in progress: the rounds before the latest one we have are over; the latest (and any after it) are fetched again
    return [r for r in rs if str(r) not in have_rounds or r >= latest]


def run(bd, today=None):
    """bd: the build_data module (its OUT, read, write, TOURS). Never raises: the live feed must carry on."""
    try:
        import pga
    except Exception as e:
        _log(f"pga not importable: {e}")
        return
    if not hasattr(pga, "get_scorecards"):
        _log("this pga.py has no get_scorecards (update 915); scorecards skipped")
        return
    budget = [int(os.getenv("CARDS_BUDGET", "40"))]
    # (update 1038) API calls go to the event in progress only (and its last round once more as it finishes). A finished event
    # that was never saved is skipped: no backfill unless CARDS_BACKFILL is set (calls a run for old events; default 0)
    backfill = [int(os.getenv("CARDS_BACKFILL", "0"))]
    spent = [0]
    today = today or pga.today()
    reader_v = getattr(pga, "READER_V", 1)
    todo = []
    for tour in getattr(bd, "TOURS", ["R", "H"]):
        for year in (today.year, today.year - 1):
            res = bd.read(bd.OUT / "results" / f"{tour}-{year}.json") or {}
            for tid, ev in (res.get("events") or {}).items():
                if tid and ev.get("rows"):
                    todo.append((not ev.get("final"), str(ev.get("start") or ""), tid, ev))
    todo.sort(key=lambda x: (x[0], x[1]), reverse=True)   # in progress first, then newest first
    wrote = 0
    for live, _, tid, ev in todo:
        if budget[0] <= 0:
            break
        path = bd.OUT / "results" / "cards" / f"{tid}.json"
        have = bd.read(path) or {}
        if have.get("final") and have.get("reader") == reader_v:
            continue                                     # a finished event, already read (or found unreadable) with this reader
        old = not live and (not (have.get("rounds") and have.get("reader") == reader_v) or bool(have.get("backfill")))   # finished, and never saved (or part saved by a backfill)
        if old and backfill[0] <= 0:
            continue                                     # (update 1038) stored events only: no calls for old ones
        have_rounds = dict(have.get("rounds") or {}) if have.get("reader") == reader_v else {}
        rounds = _rounds_to_try(ev, have_rounds, bool(have.get("final")))
        if not rounds and have:
            if ev.get("final") and not have.get("final") and have.get("rounds"):
                bd.write(path, {**have, "final": True, "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds")})
                wrote += 1                               # (it finished: nothing new to fetch, so it's never asked for again)
            continue
        got, raw_seen, transient = {}, None, False
        for r in rounds:
            if budget[0] <= 0:
                transient = True
                break
            if old and backfill[0] <= 0:
                transient = True                         # (the backfill allowance ran out: the rest of this event next time)
                break
            budget[0] -= 1
            spent[0] += 1
            if old:
                backfill[0] -= 1
            try:
                cards, raw = pga.get_scorecards(tid, r)
            except Exception as e:
                msg = f"{type(e).__name__}: {e}"
                if pga._is_transient(msg):
                    transient = True
                    _log(f"{tid} R{r}: {msg[:160]} (tried again next run)")
                    break
                if "403" in msg:                          # (update 1038) refused (a quota): no more calls this run
                    _log(f"{tid} R{r}: {msg[:160]} (refused: no more scorecard calls this run)")
                    transient = True
                    budget[0] = 0
                    break
                cards, raw = {}, None                     # a real "nothing for that round" answer
            if raw is not None and raw_seen is None:
                raw_seen = raw
            if cards:
                got[r] = cards
            elif r > 1 and not live:
                break                                     # (a finished event: no round r means no round after it)
        merged = dict(have_rounds)
        names = dict(have.get("names") or {}) if have.get("reader") == reader_v else {}
        all_cards = {}
        np = lambda x: str(int(x)) if str(x).strip().isdigit() else str(x).strip()   # ('06567' -> '6567', as the leaderboard has it)
        got = {r: {np(pid): c for pid, c in cards.items()} for r, cards in got.items()}
        for r, cards in got.items():
            merged[str(r)] = {pid: [int(s) if s else 0 for s in c["holes"]] for pid, c in cards.items()}
            for pid, c in cards.items():
                if c.get("name"):
                    names[pid] = c["name"]
                all_cards[f"{r}|{pid}"] = c
        # the leaderboard's names fill the gaps (the cards may not carry them)
        for row in ev.get("rows") or []:
            if row.get("pid") and row.get("name") and str(row["pid"]) not in names:
                names[str(row["pid"])] = row["name"]
        if not merged:
            if transient:
                continue
            if raw_seen is not None and not have.get("note"):
                bd.write(path, {"tid": tid, "name": ev.get("name"), "reader": reader_v, "final": bool(ev.get("final")),
                                "note": "The API answered but no scorecard could be read from it (layout below).",
                                "shape": pga.shape_of(raw_seen), "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds")})
                _log(f"{tid} {ev.get('name')}: answered but unreadable; its layout saved in the file's note")
                wrote += 1
            continue
        par = _par_of(all_cards) if all_cards else list(have.get("par") or [0] * 18)
        if not all(par) and have.get("par") and all(have["par"]):
            par = have["par"]
        out = {"tid": tid, "name": ev.get("name"), "par": par, "rounds": merged, "names": names,
               "final": bool(ev.get("final")) and not transient, "reader": reader_v}
        if old and not out["final"]:
            out["backfill"] = True                       # (update 1038: part of an old event; the rest only with CARDS_BACKFILL)
        if {k: v for k, v in have.items() if k != "fetched_at"} == out:
            continue
        out["fetched_at"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
        bd.write(path, out)
        wrote += 1
        _log(f"{tid} {ev.get('name')}: rounds {sorted(merged, key=int)} ({sum(len(v) for v in merged.values())} cards)")
    _log(f"{spent[0]} API calls, {wrote} file(s) written")


# DEPLOY: in build_data.py, at the end of main(), just after the "api_extras(today, sched)" try / except, add:
#
#     try:
#         import scorecards; scorecards.run(sys.modules[__name__], today)   # (update 1029) results/cards for the portal
#     except Exception as e:
#         print(f"scorecards not written: {type(e).__name__}: {e}", file=sys.stderr)
