"""Follow a running machine. The rules are those of the Downtime Check, so both raise the same warnings."""
import pandas as pd

from .backtest import QUIET, known_then
from .check import explain, together

LOOK_BACK = pd.Timedelta("12h")  # the detectors look back one hour, an explanation six


def usable_until(detector, last):
    """Readings before this moment can be judged for good."""
    whole = getattr(detector, "whole", None)
    return last.floor(whole) if whole else last + pd.Timedelta("1ms")


def follow(detector, readings, strictness, known, watched, equipment):
    """New warnings in `readings`. `known`: the warnings raised before, as dicts with since, until and
    closed (when a person closed it, or None). A known one that goes on gets a new `until`."""
    known, new = sorted(known, key=lambda w: w["since"]), []
    for group in together(detector.find(readings, strictness)):
        since, until = min(p.since for p in group), max(p.until for p in group)
        before = next((w for w in reversed(known) if w["since"] <= until), None)
        if before and (since <= before["until"] or (since - before["until"] < QUIET and not (before["closed"] and before["closed"] < since))):
            before["until"] = max(before["until"], until)
            continue
        one = {"raised": min(p.raised for p in group), "since": since, "until": until, "closed": None}
        one["answer"] = explain(known_then(detector, readings, one, strictness), watched, equipment).to_dict()
        new.append(one)
        known = sorted([*known, one], key=lambda w: w["since"])
    return new
