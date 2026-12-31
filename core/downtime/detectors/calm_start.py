"""Learn the usual value from a calm time, then mark readings that are much further away.

With enough calm days every hour of the day has its own usual value. The numbers below were
chosen and measured in version 1 (archive/v1/results/own_scores.csv).
"""
from dataclasses import dataclass

import numpy as np
import pandas as pd

from ..contracts import Part, slots
from ..text import show

LEAST_CALM = 30      # readings
DAYS_FOR_HOURS = 3
GAP = 12             # unusual readings at most this many places apart are one stretch
BY_HOUR = {"least": 6, "share": 0, "factor": 1}
ONE_VALUE = {"least": 3, "share": 0.999, "factor": 1}


@dataclass
class Normal:
    """What was learned about one sensor."""
    middle: float
    by_hour: pd.Series | None
    spread: float
    limit: float
    steady: bool  # it never changed in the calm time


class CalmStart:
    name = "Compare with a calm time"
    how = ("We learn the usual value from a calm time, for every hour of the day if there are enough days. "
           "A reading that is much further away than usual gives a warning.")

    def __init__(self):
        self.normal: dict[str, Normal] = {}

    def learn(self, calm):
        self.normal = {}
        for sensor in calm:
            series = calm[sensor].dropna()
            if len(series) >= LEAST_CALM:
                self.normal[sensor] = self._learn_one(series)
        return list(self.normal)

    @staticmethod
    def _learn_one(series):
        middle = float(series.median())
        dated = series.index[0].year > 1970  # counted readings start at 1970 and have no real hours
        days = (series.index[-1] - series.index[0]) / pd.Timedelta("1D")
        by_hour = series.groupby(series.index.hour).median() if dated and days >= DAYS_FOR_HOURS else None
        usual = usual_values(series, middle, by_hour)
        away = np.abs(series.to_numpy(float) - usual)
        spread = float(np.median(away)) / 0.6745 or float(np.std(series.to_numpy(float) - usual))
        steady = spread == 0
        # A value that never changed: any change at all is far away.
        spread = spread or max(1e-9, abs(float(usual[0])) * 1e-3)
        choice = BY_HOUR if by_hour is not None else ONE_VALUE
        limit = max(choice["least"], choice["factor"] * float(np.quantile(away / spread, choice["share"])))
        return Normal(middle, by_hour, spread, limit, steady)

    def find(self, readings, strictness=1):
        parts = []
        for sensor, normal in self.normal.items():
            series = readings[sensor].dropna()
            usual = usual_values(series, normal.middle, normal.by_hour)
            scores = np.abs(series.to_numpy(float) - usual) / normal.spread
            limit = normal.limit * strictness
            for first, last in stretches(scores > limit, GAP):
                row = first + int(np.argmax(scores[first:last + 1]))
                value, expected = float(series.iloc[row]), float(usual[row])
                parts.append(Part(sensor, series.index[first], series.index[last], value, expected,
                                  float(series.iloc[last]), float(scores[row] / limit),
                                  reason(value, expected, scores[row], normal), series.index[first]))
        return parts

    def watched(self, readings):
        return slots(readings[list(self.normal)].dropna(how="all").index)

    def shown(self, readings):
        return readings[list(self.normal)]


def usual_values(series, middle, by_hour):
    if by_hour is None:
        return np.full(len(series), middle)
    usual = pd.Series(series.index.hour).map(by_hour).to_numpy(float, na_value=np.nan)
    return np.where(np.isnan(usual), middle, usual)


def stretches(over, gap):
    """(first, last) places of marked readings; close ones are joined."""
    marks = np.flatnonzero(over)
    if not len(marks):
        return []
    groups = np.split(marks, np.flatnonzero(np.diff(marks) > gap) + 1)
    return [(int(g[0]), int(g[-1])) for g in groups]


def reason(value, usual, distance, normal):
    when = "At this hour" if normal.by_hour is not None else "In the calm time"
    if normal.steady:
        return f"The value was {show(value)}. {when} it was always {show(usual)}."
    return f"The value was {show(value)}. {when} about {show(usual)} is usual. That is {distance:.0f} times the usual distance."
