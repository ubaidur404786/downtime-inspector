"""A compressor that leaks air must work more. Warn when it works much more than in the calm time.

This is the rule of version 1 (archive/v1/src/warning.py), measured once on a locked test.
"""
import pandas as pd

from ..contracts import Part, slots
from ..read import Unreadable
from ..text import show

WINDOW = pd.Timedelta("60min")
STEP = "10min"
LASTING = pd.Timedelta("1h")
FROZEN = pd.Timedelta("5min")
FACTOR = 6           # chosen in version 1 on failure 1
LEAST_FILLED = 100 / 360  # share of the readings of one hour that must be there
SENSOR = "working time (% of the last hour)"


class RunningShare:
    name = "Working time of the compressor"
    how = ("We learn how much of an hour the compressor usually works. "
           "A warning comes when it works much more, and this stays so for one hour.")
    whole = STEP  # a live check waits until a step is over, or it would judge half a step

    def __init__(self, column, runs_when="high"):
        self.column, self.runs_when = column, runs_when

    def learn(self, calm):
        if self.column not in calm:
            raise Unreadable(f"There is no column called “{self.column}”. The file has: {', '.join(calm)}.")
        state = calm[self.column].dropna()
        low, high = state.quantile([0.001, 0.999])
        if not high > low:
            raise Unreadable(f"“{self.column}” never changes in the calm time, so it cannot show when the compressor works.")
        self.border = (low + high) / 2
        self.per_hour = pd.Timedelta("1h") / pd.Series(calm.index).diff().median()
        if self.per_hour < 10:
            raise Unreadable("The compressor rule needs at least 10 readings per hour.")
        share = self.share(calm)
        if len(share) < 24 * 6:
            raise Unreadable("The compressor rule needs at least one calm day.")
        self.usual, self.top = float(share.median()), lasting_level(share)
        return [SENSOR]

    def share(self, readings):
        """Working share of the last hour, every 10 minutes. Only the past is used."""
        others = readings.columns.drop(self.column)
        if len(others):
            readings = readings[~frozen(readings[others])]
        state = readings[self.column].dropna()
        works = state > self.border if self.runs_when == "high" else state < self.border
        least = max(3, int(self.per_hour * LEAST_FILLED))
        share = works.astype(float).rolling(WINDOW, min_periods=least).mean().dropna()
        # Keep the real time of the last reading: the start of the slot would be too early.
        return share.groupby(share.index.floor(STEP)).tail(1)

    def find(self, readings, strictness=1):
        share = self.share(readings)
        limit = self.usual + FACTOR * strictness * (self.top - self.usual)
        parts = []
        for first, last in runs_above(share, limit):
            if last - first < LASTING:
                continue
            raised = share.index[share.index.searchsorted(first + LASTING)]
            run = share[first:last]
            value, usual = round(float(run.max()) * 100, 1), round(self.usual * 100, 1)
            parts.append(Part(SENSOR, first, last, value, usual, round(float(run.iloc[-1]) * 100, 1), float(run.max() / limit),
                              f"It worked up to {show(value)}% of an hour. In the calm time {show(usual)}% is usual. "
                              f"The limit is {show(limit * 100)}%.", raised))
        return parts

    def watched(self, readings):
        return slots(self.share(readings).index)

    def shown(self, readings):
        return (self.share(readings) * 100).to_frame(SENSOR)


def frozen(table):
    """True from the moment all sensors stood still for some minutes: the recorder is stuck."""
    times = table.index.to_series()
    changed = (table.diff().abs().sum(axis=1) > 0).cumsum()
    return times - times.groupby(changed).transform("first") >= FROZEN


def runs_above(share, limit):
    """Stretches above the limit as (first, last). A pause over 1 h ends one."""
    above = share > limit
    pause = share.index.to_series().diff() > pd.Timedelta("1h")
    number = ((above != above.shift()) | pause).cumsum()
    times = share.index.to_series()[above]
    return [(run.iloc[0], run.iloc[-1]) for _, run in times.groupby(number[above])]


def lasting_level(share):
    """Highest level that was kept for one hour in the calm time."""
    low, high = share.min(), share.max()
    for _ in range(40):
        middle = (low + high) / 2
        lasts = any(b - a >= LASTING for a, b in runs_above(share, middle))
        low, high = (middle, high) if lasts else (low, middle)
    return float(high)
