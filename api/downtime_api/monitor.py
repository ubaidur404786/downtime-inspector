"""Watches the connected machines: takes readings, checks them, notices silence.

A reading is confirmed only after it is on the disk, and `machines.checked` remembers what was judged.
So after a crash the next check simply goes on from there and no warning is lost.
"""
import json
import logging
import threading
import time

import pandas as pd
from downtime.check import learn
from downtime.equipment import load_packs
from downtime.live import LOOK_BACK, follow, usable_until
from downtime.read import MOST_COLUMNS, Unreadable

from .account import digest
from .messages import Messenger, silent_text, unusual_text
from .store import now_ms

log = logging.getLogger("downtime.monitor")
MINUTE, HOUR, DAY = 60_000, 3_600_000, 86_400_000
AHEAD = 5 * MINUTE    # a device clock may be this much too early
KEEP_DAYS = 400       # older readings are deleted, or the disk fills up
CLOSED = ("solved", "false alarm")


class Refused(ValueError):
    """The device must change something. The text says what."""


class UnknownKey(Refused):
    pass


def stamp(ms):
    return pd.Timestamp(ms, unit="ms")


def ms(time):
    return time.value // 1_000_000


class Monitor:
    def __init__(self, store):
        self.store, self.messenger = store, Messenger(store)
        self.detectors = {}        # machine -> (what it was learned from, detector, watched)
        self.started = now_ms()    # silence is only counted while we listen
        self.beat = time.monotonic()
        self.cleaned = 0
        self.news, self.stop = threading.Event(), threading.Event()
        self.threads = []

    # Readings in

    def receive(self, key, rows):
        """`rows`: [(time in ms or None, {sensor: value})]. Returns how many values were new."""
        machine = self.store.one("SELECT id FROM machines WHERE key = ?", digest(key or ""))
        if not machine:
            raise UnknownKey("This device key is not known. Copy it again, or make a new one on the page of the machine.")
        now, name = now_ms(), machine["id"]
        values = [(name, sensor.strip(), now if at is None else at, float(value)) for at, row in rows for sensor, value in row.items()]
        if not values:
            raise Refused("There are no values in this message.")
        first, last = min(v[2] for v in values), max(v[2] for v in values)
        if last > now + AHEAD:
            raise Refused("A reading lies in the future. Check the clock and the time zone of the device.")
        if first < 0:
            raise Refused("A reading is older than 1970. Check the clock of the device.")
        with self.store.write() as db:
            known = {r["name"] for r in db.execute("SELECT name FROM sensors WHERE machine = ?", (name,))}
            sensors = {v[1] for v in values}
            if len(known | sensors) > MOST_COLUMNS:
                raise Refused(f"One machine can have at most {MOST_COLUMNS} sensors. It already has: {', '.join(sorted(known))}.")
            db.executemany("INSERT INTO sensors VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET seen = excluded.seen", [(name, s, now) for s in sensors])
            # A device may send again when it did not hear our answer. The first value stays.
            saved = sum(db.execute("INSERT OR IGNORE INTO readings VALUES (?, ?, ?, ?)", v).rowcount for v in values)
            if saved:
                # Late readings: judge again from there.
                db.execute("UPDATE machines SET checked = MIN(checked, ?) WHERE id = ?", (first, name))
                # Old readings sent before the calm time ended are a part of it.
                db.execute("""UPDATE machines SET learn_from = MIN(COALESCE(learn_from, ?1), ?1), learn_until = MIN(COALESCE(learn_from, ?1), ?1) + CAST(learn_hours * 3600000 AS INTEGER)
                    WHERE id = ?2 AND checked IS NULL AND (learn_from IS NULL OR (?1 < learn_from AND problem = '' AND NOT learn_fixed))""", (first, name))
        self.news.set()
        return {"saved": saved, "already_known": len(values) - saved}

    # Checking

    def table(self, machine, start, end):
        """Readings from start to before end: one column for each sensor, also if it is empty."""
        columns = {}
        for sensor in self.store.all("SELECT name FROM sensors WHERE machine = ? ORDER BY name", machine):
            rows = self.store.all("SELECT time, value FROM readings WHERE machine = ? AND sensor = ? AND time >= ? AND time < ? ORDER BY time", machine, sensor["name"], start, end)
            columns[sensor["name"]] = pd.Series([r["value"] for r in rows], pd.to_datetime([r["time"] for r in rows], unit="ms"), dtype=float)
        return pd.DataFrame(columns).sort_index()

    def learned(self, m):
        source = (m["pack"], m["options"], m["learn_from"], m["learn_until"])
        got = self.detectors.get(m["id"])
        if not got or got[0] != source:
            calm = self.table(m["id"], m["learn_from"], m["learn_until"])
            detector, watched, _ = learn(calm, m["pack"], json.loads(m["options"] or "null"))
            got = self.detectors[m["id"]] = source, detector, watched
        return got[1:]

    def check(self, m):
        """Judge the readings that were not judged yet. Runs under the lock, so nothing arrives in between."""
        last = self.store.one("SELECT MAX(last) AS last FROM (SELECT (SELECT MAX(time) FROM readings WHERE machine = s.machine AND sensor = s.name) AS last FROM sensors s WHERE machine = ?)", m["id"])["last"]
        if last is None or m["learn_until"] is None or last < m["learn_until"]:
            return
        try:
            detector, watched = self.learned(m)
        except Unreadable as error:
            # Not enough to learn from yet: give the calm time one more hour.
            self.change(m["id"], problem=str(error), **({} if m["checked"] is not None else {"learn_until": last + HOUR}))
            return
        checked = m["learn_until"] if m["checked"] is None else max(m["checked"], m["learn_until"])
        end = ms(usable_until(detector, stamp(last)))
        if m["checked"] is not None and end <= checked:
            return
        start = max(m["learn_until"], checked - ms(stamp(0) + LOOK_BACK))
        readings = self.table(m["id"], start, end)
        known = [{**w, "since": stamp(w["since"]), "until": stamp(w["until"]), "closed": stamp(w["closed"]) if w["closed"] else None, "was": w["until"]}
                 for w in self.store.all("SELECT id, since, until, closed FROM warnings WHERE machine = ? AND kind = 'unusual' AND until >= ?", m["id"], start - DAY)]
        new = follow(detector, readings, m["strictness"], known, watched, load_packs()[m["pack"]]) if len(readings) else []
        with self.store.write() as db:
            for w in known:
                if ms(w["until"]) != w["was"]:
                    db.execute("UPDATE warnings SET until = ? WHERE id = ?", (ms(w["until"]), w["id"]))
            for w in new:
                self.raise_warning(db, m, "unusual", ms(w["raised"]), ms(w["since"]), ms(w["until"]), w["answer"])
            db.execute("UPDATE machines SET checked = ?, watched = ?, problem = '' WHERE id = ?", (max(end, checked), json.dumps(watched), m["id"]))

    def raise_warning(self, db, m, kind, raised, since, until, answer):
        now = now_ms()
        row = db.execute("INSERT INTO warnings (machine, kind, raised, since, until, answer, found) VALUES (?, ?, ?, ?, ?, ?, ?)", (m["id"], kind, raised, since, until, json.dumps(answer), now)).lastrowid
        # Old readings can be sent afterwards. Nobody wants a message in the night about last month.
        if raised < now - DAY:
            return
        title, body = unusual_text(m, row, raised, answer, self.alarms(m["id"])) if kind == "unusual" else silent_text(m, answer)
        self.messenger.write(db, row, title, body)

    def alarms(self, machine):
        """Rule of the product: a warning is never shown without the number of false alarms."""
        rows = self.store.all("SELECT state FROM warnings WHERE machine = ? AND kind = 'unusual' AND raised > ?", machine, now_ms() - 30 * DAY)
        return {"warnings": len(rows), "false": sum(r["state"] == "false alarm" for r in rows)}

    # Silence

    def listen(self, m):
        """No readings means no protection, so silence is a warning too."""
        now, allowed = now_ms(), m["silent_minutes"] * MINUTE
        sensors = self.store.all("SELECT name, seen FROM sensors WHERE machine = ?", m["id"])
        quiet = [s for s in sensors if now - max(s["seen"], self.started) > allowed]
        latest = self.store.one("SELECT id, answer, raised, closed FROM warnings WHERE machine = ? AND kind = 'silent' ORDER BY id DESC", m["id"])
        open_one = latest if latest and latest["closed"] is None else None
        names = sorted(s["name"] for s in quiet)
        # The same silence is told once, also if a person closed the warning or we were restarted.
        told = latest and set(names) <= set(json.loads(latest["answer"])["sensors"]) and all(s["seen"] < latest["raised"] for s in quiet)
        if quiet and not told:
            since = min(s["seen"] for s in quiet)
            answer = {"sensors": names, "all": len(quiet) == len(sensors), "minutes": m["silent_minutes"]}
            with self.store.write() as db:
                if open_one:
                    db.execute("UPDATE warnings SET state = 'solved', closed = ?, note = note || ' More sensors went silent, see the next warning.' WHERE id = ?", (now, open_one["id"]))
                self.raise_warning(db, m, "silent", now, since, now, answer)
        elif open_one:
            with self.store.write() as db:
                db.execute("UPDATE warnings SET until = ? WHERE id = ?", (now, open_one["id"]))
                if not quiet:
                    db.execute("UPDATE warnings SET state = 'solved', closed = ?, note = TRIM(note || ' The readings came back.') WHERE id = ?", (now, open_one["id"]))

    # The work of every few seconds

    def tick(self):
        for m in self.store.all("SELECT * FROM machines"):
            try:
                with self.store.lock:
                    fresh = self.store.one("SELECT * FROM machines WHERE id = ?", m["id"])
                    if fresh:
                        self.check(fresh)
                        self.listen(fresh)
            except Exception as error:  # one broken machine must not stop the others
                log.exception("machine %s could not be checked", m["id"])
                self.change(m["id"], problem=f"The check failed: {type(error).__name__}. The readings are safe, we try again.")
        if now_ms() - self.cleaned > DAY:
            self.cleaned = now_ms()
            with self.store.write() as db:
                # The calm time stays, or nothing could be learned again after a restart.
                db.execute("DELETE FROM readings WHERE time < ? AND time >= (SELECT COALESCE(learn_until, 0) FROM machines WHERE id = machine)", (now_ms() - KEEP_DAYS * DAY,))
        self.beat = time.monotonic()

    def change(self, machine, **fields):
        with self.store.write() as db:
            db.execute(f"UPDATE machines SET {', '.join(f'{f} = ?' for f in fields)} WHERE id = ?", (*fields.values(), machine))

    def alive(self):
        return not self.threads or (all(t.is_alive() for t in self.threads) and time.monotonic() - self.beat < 300)

    def start(self):
        def loop(work, wait):
            while not self.stop.is_set():
                try:
                    work()
                except Exception:
                    log.exception("the monitor goes on after a problem")
                wait()

        def news():
            self.news.wait(10)
            self.news.clear()
            self.stop.wait(1)  # collect what arrives together

        # Messages have their own thread: a slow mail server must not delay a check.
        self.threads = [threading.Thread(target=loop, args=a, daemon=True) for a in ((self.tick, news), (self.messenger.send_due, lambda: self.stop.wait(3)))]
        for thread in self.threads:
            thread.start()

    def end(self):
        self.stop.set()
        self.news.set()
        for thread in self.threads:
            thread.join(timeout=30)
