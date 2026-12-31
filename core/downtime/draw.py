"""Make long readings small enough for a chart, without hiding a single peak."""
import numpy as np
import pandas as pd


def thin(series, start=None, end=None, points=900):
    """Lowest and highest reading of each slot. An empty slot inside a pause is null, so the line breaks."""
    series = series[start:end].dropna()
    if series.empty:
        return {"time": [], "low": [], "high": []}
    usual_step = pd.Series(series.index).diff().median()
    step = max((series.index[-1] - series.index[0]) / points, usual_step if pd.notna(usual_step) else pd.Timedelta("1s"), pd.Timedelta("1ms"))
    groups = series.groupby(((series.index - series.index[0]) // step).to_numpy())
    table = groups.agg(["min", "max"])
    times = pd.Series(series.index).groupby(((series.index - series.index[0]) // step).to_numpy()).first()
    time, low, high, before = [], [], [], None
    for t, a, b in zip(times, table["min"], table["max"]):
        if before is not None and t - before > max(3 * step, 5 * usual_step):
            time.append(milliseconds(before + step)); low.append(None); high.append(None)  # noqa: E702
        time.append(milliseconds(t)); low.append(float(f"{a:.6g}")); high.append(float(f"{b:.6g}"))  # noqa: E702
        before = t
    return {"time": time, "low": low, "high": high}


def milliseconds(time):
    return int(np.datetime64(time, "ms").astype("int64"))
