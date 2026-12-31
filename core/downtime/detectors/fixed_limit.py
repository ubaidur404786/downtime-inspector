"""The simple alarm that most machines already have: outside of the calm range. We must beat it."""
import numpy as np

from ..contracts import Part, slots
from ..text import show
from .calm_start import GAP, stretches


class FixedLimit:
    name = "Simple limit"
    how = "A warning comes when a reading leaves the range that it had in the calm time."

    def learn(self, calm):
        self.normal = {}
        for sensor in calm:
            series = calm[sensor].dropna()
            if len(series) >= 30:
                middle = float(series.median())
                self.normal[sensor] = middle, float((series - middle).abs().max()) or max(1e-9, abs(middle) * 1e-3)
        return list(self.normal)

    def find(self, readings, strictness=1):
        parts = []
        for sensor, (middle, widest) in self.normal.items():
            series = readings[sensor].dropna()
            scores = np.abs(series.to_numpy(float) - middle) / (widest * strictness)
            for first, last in stretches(scores > 1, GAP):
                row = first + int(np.argmax(scores[first:last + 1]))
                value = float(series.iloc[row])
                parts.append(Part(sensor, series.index[first], series.index[last], value, middle, float(series.iloc[last]),
                                  float(scores[row]), f"The value was {show(value)}, outside of the calm range.", series.index[first]))
        return parts

    def watched(self, readings):
        return slots(readings[list(self.normal)].dropna(how="all").index)

    def shown(self, readings):
        return readings[list(self.normal)]
