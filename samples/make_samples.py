"""How two of our files were made. Run: python samples/make_samples.py

samples/compressor.csv: real readings of a train compressor (MetroPT-3, CC BY 4.0), one per minute, February to April 2020.
api/tests/pump.csv: INVENTED readings of a slow failure, only for the tests.
"""
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]


def compressor():
    names = {"COMP": "idle", "Motor_current": "motor_current", "Oil_temperature": "oil_temperature", "TP2": "pressure"}
    with np.load(ROOT / "archive/v1/data/clean/compressor.npz") as saved:
        keep = np.isin(saved["part"], ["learn", "tune"])  # never the locked part
        table = pd.DataFrame({new: saved[old][keep] for old, new in names.items()}, pd.DatetimeIndex(saved["timestamp"][keep], name="time"))
    table = table.groupby(table.index.floor("1min")).first()
    table["idle"] = table["idle"].astype(int)
    return table.round({"motor_current": 2, "oil_temperature": 1, "pressure": 2})


def pump():
    times = pd.date_range("2026-01-05", periods=6 * 24 * 120, freq="10min", name="time")
    random = np.random.default_rng(7)
    hour = (times.hour + times.minute / 60).to_numpy()
    load = 4 * np.sin((hour - 8) / 24 * 2 * np.pi)
    temperature = 58 + load + random.normal(0, 0.7, len(times))
    vibration = 2.1 + 0.05 * load + random.normal(0, 0.12, len(times))
    # Two bearings wear out over days, then the pump stands still. One short event has no stop after it.
    for start, stop, end in (("2026-03-07", "2026-03-10 14:00", "2026-03-10 23:00"), ("2026-04-19 12:00", "2026-04-22 09:00", "2026-04-22 21:00")):
        wear = (times >= start) & (times < stop)
        grow = np.linspace(0, 1, wear.sum()) ** 1.5
        vibration[wear] += 3.2 * grow
        temperature[wear] += 16 * grow
        still = (times >= stop) & (times < end)
        vibration[still], temperature[still] = 0.05, 24
    odd = (times >= "2026-03-28 10:00") & (times < "2026-03-28 13:00")
    temperature[odd] += 14
    return pd.DataFrame({"bearing_temperature": temperature.round(1), "vibration": vibration.round(2)}, times)


if __name__ == "__main__":
    for file, table in ((ROOT / "samples/compressor.csv", compressor()), (ROOT / "api/tests/pump.csv", pump())):
        table.to_csv(file, date_format="%Y-%m-%d %H:%M")
        print(file.name, len(table), "lines")
