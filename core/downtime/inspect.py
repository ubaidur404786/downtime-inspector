"""A quick look at a whole file, without any question to the user.

It looks back: every reading is compared with what is usual in the same file. So it explains
the past. How early a warning would have come is the job of `backtest`.
"""
import numpy as np
import pandas as pd

from .contracts import Finding, Part
from .detectors.calm_start import GAP, stretches
from .text import show

LIMIT = 6            # times the usual distance, the same limit as in `calm_start`
DAYS_FOR_HOURS, DAYS_FOR_WEEK = 7, 28
MOST = 10            # findings shown; nobody reads more
SHORT = 3            # readings
SLOW = 12            # readings from a quarter to three quarters of the way
STILL = 30           # equal readings in a row, and much longer than it normally stands still
QUIET = pd.Timedelta("24h")  # findings closer together than this are one
TYPES = {"short": ("Short spike", "Short drop"), "slow": ("Slow rise", "Slow fall"), "sudden": ("Sudden rise", "Sudden drop"), "still": "Stands still"}
HOW = {"week": "the same hour of the week", "day": "the same hour of the day", "file": "the whole file"}


def inspect(readings, dated=True):
    span = readings.index[-1] - readings.index[0]
    days = span / pd.Timedelta("1D") if dated else 0
    rhythm = "week" if days >= DAYS_FOR_WEEK else "day" if days >= DAYS_FOR_HOURS else "file"
    found, looked_at, skipped = [], [], []
    for sensor in readings:
        series = readings[sensor].dropna()
        if len(series) < STILL or series.nunique() < 3:
            skipped.append(sensor)
            continue
        looked_at.append(sensor)
        found += look(sensor, series, rhythm)
    groups = near(found, min(QUIET, span / 50))
    clearest = sorted(groups, key=lambda g: -max(p.strength for p, _ in g))[:MOST]
    findings = [tell(g, rhythm, dated) for g in sorted(clearest, key=lambda g: min(p.since for p, _ in g))]
    notes = []
    if skipped:
        notes.append(f"Not inspected, because they have only one or two different values or too few readings: {', '.join(skipped)}.")
    if len(groups) > MOST:
        notes.append(f"{len(groups)} places look unusual. Only the {MOST} clearest are shown.")
    inside = np.zeros(len(readings), dtype=bool)
    for group in groups:
        for part, _ in group:
            inside |= (readings.index >= part.since) & (readings.index <= part.until)
    return {"findings": [f.to_dict() for f in findings], "sensors": looked_at, "notes": notes,
            # Rounded down, so that it never says 100% when something was found.
            "normal_percent": float(np.floor((1 - inside.mean()) * 1000) / 10) if looked_at else None,
            "how": f"Each reading is compared with what is usual for {HOW[rhythm]}. It is marked when it is at least {LIMIT} times further away than normal, or when the value stands still for unusually long."}


def look(sensor, series, rhythm):
    """Unusual stretches of one sensor, each with its type."""
    values, usual = series.to_numpy(float), expected(series, rhythm)
    away = np.abs(values - usual)
    spread = float(np.median(away)) / 0.6745 or float(np.std(values - usual))
    found = []
    if spread:
        scores = away / spread
        for first, last in stretches(scores > LIMIT, GAP):
            peak = first + int(np.argmax(scores[first:last + 1]))
            found.append((part_of(sensor, series, usual, first, last, peak, scores[peak] / LIMIT), shape(values - usual, first, last, peak)))
    for first, last, strength in standing_still(values):
        found.append((part_of(sensor, series, usual, first, last, first, strength), TYPES["still"]))
    return found


def expected(series, rhythm):
    times = series.index
    if rhythm == "file":
        return np.full(len(series), float(series.median()))
    slot = times.hour + (24 * times.day_of_week if rhythm == "week" else 0)
    return series.groupby(np.asarray(slot)).transform("median").to_numpy(float)


def part_of(sensor, series, usual, first, last, peak, strength):
    return Part(sensor, series.index[first], series.index[last], float(series.iloc[peak]), float(usual[peak]),
                float(series.iloc[last]), float(strength), "", series.index[first])


def shape(distance, first, last, peak):
    """Short, slow or sudden, and up or down."""
    sign = 1 if distance[peak] > 0 else -1
    if last - first < SHORT:
        return TYPES["short"][sign < 0]
    begin = max(0, first - 5 * (last - first + 1))
    way = pd.Series(sign * distance[begin:peak + 1] / abs(distance[peak])).rolling(5, min_periods=1).median().to_numpy()
    below = np.flatnonzero(way < 0.25)
    start = below[-1] if len(below) else 0
    there = np.flatnonzero(way[start:] >= 0.75)
    return TYPES["slow" if len(there) and there[0] >= SLOW else "sudden"][sign < 0]


def standing_still(values):
    """(first, last, strength) of runs of the same value that are far longer than usual."""
    starts = np.flatnonzero(np.r_[True, np.diff(values) != 0])
    lengths = np.diff(np.r_[starts, len(values)])
    limit = max(STILL, 10 * float(np.quantile(lengths, 0.99)))
    return [(int(s), int(s + n - 1), n / limit) for s, n in zip(starts, lengths) if n >= limit]


def near(found, quiet):
    """Findings that overlap or follow each other closely, of all sensors, are one."""
    groups, until = [], None
    for part, kind in sorted(found, key=lambda f: f[0].since):
        if groups and part.since - until <= quiet:
            groups[-1].append((part, kind))
            until = max(until, part.until)
        else:
            groups.append([(part, kind)])
            until = part.until
    return groups


def tell(group, rhythm, dated):
    top, kind = max(group, key=lambda g: g[0].strength)
    since, until = min(p.since for p, _ in group), max(p.until for p, _ in group)
    sensors = list(dict.fromkeys([top.sensor, *(p.sensor for p, _ in sorted(group, key=lambda g: -g[0].strength))]))
    pieces = sum(p.sensor == top.sensor for p, _ in group)
    facts = {"usual": round(top.usual, 4), "peak": round(top.value, 4), "lasting": duration(until - since, dated), "stretches": pieces}
    usual, peak = show(facts["usual"]), show(facts["peak"])
    when = {"week": " at this hour of the week", "day": " at this hour", "file": ""}[rhythm]
    if kind == TYPES["still"]:
        text = f"{top.sensor} stayed at exactly {peak}. Normally it keeps changing. The sensor or the machine may have stopped."
    else:
        text = f"{top.sensor} {'rose' if top.value > top.usual else 'fell'} to {peak}. Usual is about {usual}{when}."
    if until > since:
        text += f" It {'came and went for' if pieces > 1 else 'lasted'} {facts['lasting']}."
    if len(sensors) > 1:
        text += f" Also unusual at this time: {', '.join(sensors[1:])}."
    return Finding("Anomaly", kind, text, top.sensor, sensors, since.isoformat(), until.isoformat(), round(min(top.strength, 1e6), 2), facts)


def duration(length, dated):
    if not dated:
        return f"{round(length / pd.Timedelta('1s')) + 1} readings"
    minutes = length / pd.Timedelta("1min")
    for size, word in ((1440, "day"), (60, "hour"), (1, "minute")):
        if minutes >= (2 * size if size == 1440 else size):
            number = show(round(minutes / size, 1))
            return f"{number} {word}{'' if number == '1' else 's'}"
    return f"{show(round(minutes * 60))} seconds"
