"""One file the user has open. The API and the browser app both use this, so they cannot give different answers."""
from .backtest import backtest
from .draw import thin
from .equipment import load_packs
from .inspect import inspect
from .read import Unreadable, read_csv


class OpenFile:
    def __init__(self, text):
        self.readings, self.dated, self.notes = read_csv(text)
        self.pictures = {}  # what the detector looked at in the last check
        if len(self.readings) < 60:
            raise Unreadable(f"Only {len(self.readings)} usable lines were found. At least 60 are needed.")

    def summary(self):
        times = self.readings.index
        return {"columns": list(self.readings), "switches": [c for c in self.readings if self.readings[c].nunique() < 3],
                "rows": len(self.readings), "dated": self.dated, "notes": self.notes,
                "from": times[0].isoformat(), "to": times[-1].isoformat()}

    def series(self, sensor, start=None, end=None, points=900):
        """One column for a chart, or what the detector looked at."""
        column = self.pictures.get(sensor)
        if column is None:
            if sensor not in self.readings:
                raise Unreadable(f"There is no column called {sensor!r}.")
            column = self.readings[sensor]
        return thin(column, start, end, points)

    def inspect(self):
        return inspect(self.readings, self.dated)

    def backtest(self, **settings):
        if not self.dated:
            raise Unreadable("No column with dates was found. We need the date and time of each reading, to compare them with your past stops.")
        result = backtest(self.readings, **settings)
        shown = result.pop("shown")
        self.pictures = {sensor: shown[sensor] for sensor in shown}
        return result


def pack_list():
    return [{"name": name, "title": p["title"], "about": p["about"], "needs": p.get("needs", {})} for name, p in load_packs().items()]
