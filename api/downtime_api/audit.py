"""Did the monitor lose a warning? Start: python -m downtime_api.audit

It judges all stored readings again in one go, like the Downtime Check, and looks for each warning in the database.
It only reads. Change no setting of a machine during the test, because the audit uses the present ones.
"""
import json

from downtime.backtest import warnings_of
from downtime.check import learn

from .monitor import HOUR, Monitor, ms
from .store import Store, data_folder


def audit(store):
    monitor, good = Monitor(store), True
    for m in store.all("SELECT * FROM machines"):
        if m["checked"] is None:
            print(f"{m['name']}: still learning, nothing to compare")
            continue
        detector, _, _ = learn(monitor.table(m["id"], m["learn_from"], m["learn_until"]), m["pack"], json.loads(m["options"] or "null"))
        readings = monitor.table(m["id"], m["learn_until"], m["checked"])
        expected = warnings_of(detector, readings, m["strictness"]) if len(readings) else []
        stored = store.all("SELECT raised, until FROM warnings WHERE machine = ? AND kind = 'unusual'", m["id"])
        lost = [w for w in expected if not any(s["raised"] <= ms(w["raised"]) <= s["until"] + 24 * HOUR for s in stored)]
        gaps = readings.index.to_series().diff()
        silent = store.one("SELECT COUNT(*) AS n FROM warnings WHERE machine = ? AND kind = 'silent'", m["id"])["n"]
        print(f"{m['name']}: {len(readings):,} moments judged, {len(expected)} warnings expected, {len(lost)} lost, {silent} times silent, longest pause {gaps.max()}")
        good = good and not lost
        for w in lost:
            print("  LOST:", w["raised"])
    waiting = store.one("SELECT COUNT(*) AS n FROM messages WHERE sent IS NULL")["n"]
    print(f"Messages that did not arrive yet: {waiting}")
    print("Nothing was lost." if good and not waiting else "Look at the lines above.")
    return good and not waiting


if __name__ == "__main__":
    raise SystemExit(0 if audit(Store(data_folder())) else 1)
