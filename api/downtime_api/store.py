"""The database of the monitor: one SQLite file. Whatever we confirmed to a device is safely on the disk."""
import json
import os
import sqlite3
import threading
import time
from contextlib import contextmanager
from pathlib import Path

TABLES = """
CREATE TABLE IF NOT EXISTS people (name TEXT PRIMARY KEY, password TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, name TEXT NOT NULL, ends INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS machines (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, key TEXT NOT NULL UNIQUE, pack TEXT NOT NULL, options TEXT, strictness REAL NOT NULL,
  silent_minutes INTEGER NOT NULL, per_hour REAL, currency TEXT NOT NULL, learn_hours REAL NOT NULL,
  learn_from INTEGER, learn_until INTEGER,  -- the calm time
  learn_fixed INTEGER NOT NULL DEFAULT 0,   -- a person chose its beginning, so older readings do not move it
  checked INTEGER,                          -- readings before this were judged; empty while it learns
  watched TEXT NOT NULL DEFAULT '[]', problem TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sensors (
  machine INTEGER NOT NULL REFERENCES machines ON DELETE CASCADE, name TEXT NOT NULL, seen INTEGER NOT NULL, PRIMARY KEY (machine, name)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS readings (
  machine INTEGER NOT NULL REFERENCES machines ON DELETE CASCADE, sensor TEXT NOT NULL, time INTEGER NOT NULL, value REAL NOT NULL,
  PRIMARY KEY (machine, sensor, time)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS warnings (
  id INTEGER PRIMARY KEY, machine INTEGER NOT NULL REFERENCES machines ON DELETE CASCADE, kind TEXT NOT NULL,  -- unusual or silent
  raised INTEGER NOT NULL, since INTEGER NOT NULL, until INTEGER NOT NULL, answer TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'new', closed INTEGER, note TEXT NOT NULL DEFAULT '', found INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS messages (  -- written together with the warning, sent afterwards, tried again until it works
  id INTEGER PRIMARY KEY, warning INTEGER REFERENCES warnings ON DELETE CASCADE, channel TEXT NOT NULL, target TEXT NOT NULL,
  title TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, next INTEGER NOT NULL,
  sent INTEGER, given_up INTEGER NOT NULL DEFAULT 0, error TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
"""


def now_ms():
    return int(time.time() * 1000)


def data_folder():
    return Path(os.environ.get("DOWNTIME_DATA") or Path.home() / ".downtime-inspector")


class Store:
    """One connection behind one lock: simple, and a check never sees half of a delivery."""

    def __init__(self, folder):
        Path(folder).mkdir(parents=True, exist_ok=True)
        self.lock = threading.RLock()
        self.db = sqlite3.connect(Path(folder) / "monitor.db", check_same_thread=False, isolation_level=None)
        self.db.row_factory = sqlite3.Row
        # FULL: a confirmed reading also survives a power cut.
        self.db.executescript("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;" + TABLES)

    @contextmanager
    def write(self):
        """All or nothing."""
        with self.lock:
            self.db.execute("BEGIN IMMEDIATE")
            try:
                yield self.db
            except BaseException:
                self.db.execute("ROLLBACK")
                raise
            self.db.execute("COMMIT")

    def all(self, question, *values):
        with self.lock:
            return [dict(row) for row in self.db.execute(question, values)]

    def one(self, question, *values):
        return next(iter(self.all(question, *values)), None)

    def setting(self, name, default=None):
        row = self.one("SELECT value FROM settings WHERE name = ?", name)
        return json.loads(row["value"]) if row else default

    def set_setting(self, name, value):
        with self.write() as db:
            db.execute("INSERT OR REPLACE INTO settings VALUES (?, ?)", (name, json.dumps(value)))

    def close(self):
        with self.lock:
            self.db.close()
