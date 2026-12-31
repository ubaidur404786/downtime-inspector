"""Sends the readings of this computer to Downtime Inspector. An example for your own device.

Set DOWNTIME_KEY (from the page of the machine) and DOWNTIME_URL, then: python device/laptop.py
Every reading waits in a small file until the server confirmed it, so a break of the network loses nothing.
"""
import json
import os
import sqlite3
import time
import urllib.error
import urllib.request
from pathlib import Path

import psutil

URL = os.environ.get("DOWNTIME_URL", "http://127.0.0.1:8000").rstrip("/") + "/api/readings"
KEY, EVERY, AT_ONCE = os.environ.get("DOWNTIME_KEY", ""), float(os.environ.get("DOWNTIME_SECONDS", 30)), 500


def measure():
    values = {"processor load %": psutil.cpu_percent(), "memory used %": psutil.virtual_memory().percent, "processes": len(psutil.pids())}
    battery = psutil.sensors_battery()
    return {**values, "battery %": battery.percent} if battery else values


def send(rows):
    body = json.dumps({"readings": [json.loads(row) for _, row in rows]}).encode()
    request = urllib.request.Request(URL, body, {"Content-Type": "application/json", "X-Device-Key": KEY})
    with urllib.request.urlopen(request, timeout=20):
        pass


def main():
    if not KEY:
        raise SystemExit("Set DOWNTIME_KEY first. You get the key when you add the machine in the app.")
    waiting = sqlite3.connect(os.environ.get("DOWNTIME_QUEUE") or Path.home() / ".downtime-laptop.db", isolation_level=None)
    waiting.execute("CREATE TABLE IF NOT EXISTS waiting (id INTEGER PRIMARY KEY AUTOINCREMENT, reading TEXT NOT NULL)")
    psutil.cpu_percent()  # the first answer is always 0
    sent = 0
    while True:
        time.sleep(EVERY)
        waiting.execute("INSERT INTO waiting (reading) VALUES (?)", (json.dumps({"time": time.time(), "values": measure()}),))
        problem = ""
        while rows := waiting.execute("SELECT id, reading FROM waiting ORDER BY id LIMIT ?", (AT_ONCE,)).fetchall():
            try:
                send(rows)
            except urllib.error.HTTPError as error:
                problem = f"refused ({error.code}): {error.read(300).decode(errors='replace')}"
                break
            except OSError as error:
                problem = f"no connection ({error})"
                break
            waiting.execute("DELETE FROM waiting WHERE id <= ?", (rows[-1][0],))
            sent += len(rows)
        left = waiting.execute("SELECT COUNT(*) FROM waiting").fetchone()[0]
        print(f"{time.strftime('%d %b %H:%M:%S')}  sent {sent}, waiting {left}  {problem}", flush=True)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("Stopped. Readings that were not sent wait for the next start.")
