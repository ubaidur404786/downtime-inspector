"""The Downtime Check: old readings and the dates of past stops in, an honest result out.

It plays the history once as if the detector had been running, with a loose to a strict limit.
"""
from dataclasses import dataclass

import numpy as np
import pandas as pd

from .check import explain, prepare, together
from .contracts import Warning
from .detectors import make
from .equipment import load_packs
from .money import savings
from .read import Unreadable, read_csv

HOUR = pd.Timedelta("1h")
HORIZON = 48 * HOUR       # a warning belongs to a stop if it comes at most this long before it
QUIET = 24 * HOUR         # warnings closer together than this are one warning
STRICTNESS = (0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 10)
ACCEPT = (0, 0.5, 1, 1.5, 2, 3, 4, 5, 7, 10, 15, 30)  # false alarms per month offered to the customer
MOST_EXPLAINED = 100  # false alarms per month; nobody accepts more, so nobody reads those warnings
MOST_TIME_WARNING = 0.1   # who is under false warning for longer than this stops listening
DRAWS = 20000             # for the luck test


@dataclass
class Stop:
    start: pd.Timestamp
    end: pd.Timestamp

    def __post_init__(self):
        self.start, self.end = pd.Timestamp(self.start), pd.Timestamp(self.end)
        if pd.isna(self.start) or pd.isna(self.end) or self.end < self.start:
            raise Unreadable("Every stop needs a start and an end, and the end must not be before the start.")
        if self.start.tzinfo or self.end.tzinfo:
            raise Unreadable("Write the stops in the same local time as the file, without a time zone.")


def backtest_text(text, stops, **options):
    readings, dated, notes = read_csv(text)
    if not dated:
        raise Unreadable("The Downtime Check needs a column with dates, because it compares them with your past stops.")
    result = backtest(readings, stops, **options)
    result.pop("shown")
    return {**result, "notes": notes + result["notes"]}


def backtest(readings, stops, pack="general", calm_share=0.3, accept_per_month=2.0, hours_needed=4.0, prices=None, options=None, calm_until=None):
    """`accept_per_month`: false alarms the customer accepts. `hours_needed`: time to turn an
    emergency into a planned repair. Without `prices` (money.Prices) no money is shown."""
    detector, calm, later, watched, notes = prepare(readings, pack, calm_share, options, calm_until)
    stops = sorted((Stop(*s) for s in stops), key=lambda s: s.start)
    if any(s.start - HORIZON < later.index[0] and s.end >= calm.index[0] for s in stops):
        raise Unreadable(f"A stop lies in the calm time or less than 48 hours after it. The calm time now ends on {later.index[0]:%Y-%m-%d %H:%M}. Choose another calm time.")
    times, step = detector.watched(later)
    if not len(times):
        raise Unreadable("There are no usable readings after the calm time.")
    seen = [s for s in stops if window(times, s).any()]
    if len(seen) < len(stops):
        notes.append(f"{len(stops) - len(seen)} of {len(stops)} stops have no usable readings, so they are not counted.")
    if not seen:
        notes.append("Without a past stop in the readings we can only count alarms, and we count all of them as false.")
    elif len(seen) < 5:
        notes.append(f"Only {len(seen)} stop{'s' if len(seen) > 1 else ''} could be checked. That is an example, not a proof.")
    days = len(times) * step / pd.Timedelta("1D")
    if days < 30:
        notes.append(f"Only {days:.0f} days were watched. The number of false alarms per month is uncertain.")

    equipment = load_packs()[pack]
    tell = lambda warning, s: explain(known_then(detector, later, warning, s), watched, equipment)  # noqa: E731
    rate = lambda d, tell=None: [judge(d, later, times, step, seen, s, hours_needed, prices, tell) for s in STRICTNESS]  # noqa: E731
    rows = rate(detector, tell)
    chosen = choose(rows, accept_per_month)
    simple = make("fixed_limit")
    simple.learn(calm)
    simple_rows = rate(simple)
    simple_best = choose(simple_rows, accept_per_month)
    offers = [offer(rows, simple_rows, len(seen), a) for a in sorted({*ACCEPT, accept_per_month})]
    pictures = detector.shown(readings)
    return {
        "watched_days": round(days, 1), "checked_from": later.index[0].isoformat(), "stops": len(seen), "stops_given": len(stops),
        "accept_per_month": accept_per_month, "hours_needed": hours_needed,
        "method": {"name": detector.name, "how": detector.how}, "sensors": watched, "rows": rows, "offers": offers,
        "standard": next(r for r in rows if r["strictness"] == 1), "chosen": chosen,
        "simple": {"name": simple.name, "how": simple.how, "chosen": simple_best},
        "verdict": verdict(chosen, simple_best, len(seen), accept_per_month), "notes": notes,
        "shown": pictures}  # a table for charts; the API takes it out before it answers


def offer(rows, simple_rows, stops, accept):
    """What the customer gets for this number of accepted false alarms per month."""
    chosen, simple = choose(rows, accept), choose(simple_rows, accept)
    return {"accept": accept, "strictness": chosen and chosen["strictness"], "verdict": verdict(chosen, simple, stops, accept),
            "simple": simple and {k: simple[k] for k in ("noticed", "in_time", "false_alarms", "false_per_month")}}


def window(times, stop):
    return (times >= stop.start - HORIZON) & (times <= stop.end)


def warnings_of(detector, readings, strictness):
    """The warnings a person would have received: overlapping sensors and close repeats are one."""
    found = []
    for group in together(detector.find(readings, strictness)):
        one = {"raised": min(p.raised for p in group), "since": min(p.since for p in group), "until": max(p.until for p in group), "stretches": 1}
        if found and one["since"] - found[-1]["until"] < QUIET:
            found[-1]["until"] = max(found[-1]["until"], one["until"])
            found[-1]["stretches"] += 1
        else:
            found.append(one)
    return found


def known_then(detector, readings, warning, strictness):
    """The warning as it looked when it was raised. What came later, for example the stop itself, was not known."""
    # Six hours before it are enough for the detectors that look back one hour.
    until_then = readings[warning["since"] - 6 * HOUR:warning["raised"]]
    return together(detector.find(until_then, strictness))[-1]


def judge(detector, readings, times, step, stops, strictness, hours_needed, prices, tell=None):
    """What would have happened with this limit."""
    warnings = warnings_of(detector, readings, strictness)
    belongs = [any(s.start - HORIZON <= w["raised"] <= s.end for s in stops) for w in warnings]
    false = [w for w, b in zip(warnings, belongs) if not b]
    under = np.zeros(len(times), dtype=bool)
    for w in false:
        under |= (times >= w["raised"]) & (times <= w["until"])
    details = []
    for s in stops:
        first = next((w["raised"] for w in warnings if s.start - HORIZON <= w["raised"] <= s.end), None)
        details.append({"start": s.start.isoformat(), "end": s.end.isoformat(), "warned": first.isoformat() if first is not None else None,
                        "hours_before": round((s.start - first) / HOUR, 1) if first is not None else None})
    noticed = sum(d["warned"] is not None for d in details)
    in_time = sum(d["warned"] is not None and d["hours_before"] >= hours_needed for d in details)
    days = len(times) * step / pd.Timedelta("1D")
    per_month = round(len(false) / days * 30, 1)
    if tell and per_month <= MOST_EXPLAINED:
        for w in warnings:
            w["answer"] = tell(w, strictness)
    return {"strictness": strictness, "noticed": noticed, "in_time": in_time, "false_alarms": len(false),
            "false_per_month": per_month, "time_under_false_warning": round(float(under.mean()), 3),
            "luck": luck(times, stops, len(warnings), noticed), "stops": details,
            "warnings": [{**{k: plain(v) for k, v in w.items()}, "false": not b} for w, b in zip(warnings, belongs)],
            "value": savings(prices, in_time, len(false)) if prices else None}


def plain(value):
    return value.isoformat() if isinstance(value, pd.Timestamp) else value.to_dict() if isinstance(value, Warning) else value


def luck(times, stops, count, noticed):
    """Chance that the same number of warnings at random moments notices at least as many stops."""
    if not noticed:
        return None
    draws = np.random.default_rng(0).integers(len(times), size=(DRAWS, count))
    hits = sum(window(times, s)[draws].any(axis=1).astype(int) for s in stops)
    return round(float((hits >= noticed).mean()), 3)


def choose(rows, accept_per_month):
    """Most stops in time, then most noticed, then fewest false alarms, inside what the customer accepts."""
    fit = [r for r in rows if r["false_per_month"] <= accept_per_month and r["time_under_false_warning"] <= MOST_TIME_WARNING]
    return max(fit, key=lambda r: (r["in_time"], r["noticed"], -r["false_alarms"], -abs(np.log(r["strictness"]))), default=None)


def verdict(chosen, simple, stops, accept):
    """The result in plain sentences, the bad news included."""
    if not stops:
        return "No past stop could be checked, so we cannot say if this would have helped you."
    if chosen is None:
        return f"We found no setting with at most {accept:g} false alarms per month. We do not recommend this for your machine."
    if not chosen["noticed"]:
        return f"With at most {accept:g} false alarms per month we would not have noticed {'your stop' if stops == 1 else f'any of your {stops} stops'}. We do not recommend this for your machine."
    text = (f"We would have noticed {chosen['noticed']} of {stops} stops, {chosen['in_time']} of them early enough to plan the repair, "
            f"with {chosen['false_per_month']:g} false alarms per month.")
    if chosen["luck"] > 0.05:
        text += f" Warnings at random moments would do as well in {chosen['luck']:.0%} of the cases, so this may be luck."
    if simple and (simple["in_time"], simple["noticed"], -simple["false_alarms"]) >= (chosen["in_time"], chosen["noticed"], -chosen["false_alarms"]):
        text += " A simple limit does at least as well on this history, so you may not need us for this machine."
    return text + " The setting was chosen on the same history, so expect a somewhat worse result in the future."
