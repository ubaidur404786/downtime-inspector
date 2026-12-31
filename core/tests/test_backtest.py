"""The Downtime Check must count honestly: also misses, false alarms, late warnings and luck."""
import numpy as np
import pandas as pd
import pytest

from downtime.backtest import backtest
from downtime.check import check
from downtime.money import Prices
from downtime.read import Unreadable

STOP = ("2026-03-20 12:00", "2026-03-20 18:00")
PRICES = Prices(per_hour=2000, stop_hours=6, planned_hours=0, emergency_repair=5000, planned_repair=2000, check=200)


def history(*problems, days=30):
    """A steady sensor, one reading every 10 minutes, with planted problems (start, end)."""
    times = pd.date_range("2026-03-01", periods=144 * days, freq="10min")
    table = pd.DataFrame({"pressure": 8 + np.random.default_rng(0).normal(0, 0.1, len(times))}, times)
    for start, end in problems:
        table.loc[start:end] = 14
    return table


def test_early_warning_counts_and_has_a_value():
    result = backtest(history(("2026-03-20 02:00", "2026-03-20 11:00")), [STOP], prices=PRICES)
    chosen = result["chosen"]
    assert (chosen["noticed"], chosen["in_time"], chosen["false_alarms"]) == (1, 1, 0)
    assert chosen["stops"][0]["hours_before"] == 10
    assert chosen["value"]["avoided"] == 6 * 2000 + 3000
    assert "1 of 1 stops" in result["verdict"] and any("not a proof" in n for n in result["notes"])


def test_late_warning_is_noticed_but_saves_nothing():
    chosen = backtest(history(("2026-03-20 14:00", "2026-03-20 18:00")), [STOP], prices=PRICES)["chosen"]
    assert (chosen["noticed"], chosen["in_time"]) == (1, 0)
    assert chosen["stops"][0]["hours_before"] == -2 and chosen["value"]["avoided"] == 0


def test_other_problems_are_false_alarms_and_too_many_are_refused():
    noisy = history(*[(f"2026-03-{d} 02:00", f"2026-03-{d} 04:00") for d in range(11, 30, 2)])
    result = backtest(noisy, [STOP], accept_per_month=1)
    assert result["standard"]["false_alarms"] >= 7
    assert result["chosen"] is None and "do not recommend" in result["verdict"]


def test_missed_stop_is_said():
    result = backtest(history(), [STOP])
    assert result["chosen"]["noticed"] == 0 and "would not have noticed your stop" in result["verdict"]


def test_simple_limit_that_is_as_good_is_said():
    assert "simple limit does at least as well" in backtest(history(("2026-03-20 02:00", "2026-03-20 11:00")), [STOP])["verdict"]


def test_stops_without_readings_or_in_the_calm_time():
    result = backtest(history(), [STOP, ("2027-01-01", "2027-01-02")])
    assert result["stops"] == 1 and any("1 of 2 stops" in n for n in result["notes"])
    with pytest.raises(Unreadable, match="calm time"):
        backtest(history(), [("2026-03-05", "2026-03-06")])
    with pytest.raises(Unreadable, match="end must not be before"):
        backtest(history(), [("2026-03-21", "2026-03-20")])


def compressor():
    """Works 10 minutes of each hour; on 12 March it leaks and never stops."""
    times = pd.date_range("2026-03-01", periods=1440 * 15, freq="1min")
    works = (times.minute < 10) | ((times >= "2026-03-12 06:00") & (times < "2026-03-12 20:00"))
    return pd.DataFrame({"on": works.astype(float), "pressure": np.random.default_rng(0).normal(8, 0.1, len(times))}, times)


def test_compressor_rule_warns_after_one_lasting_hour():
    result = check(compressor(), "compressed_air", options={"column": "on"})
    assert len(result["warnings"]) == 1 and result["warnings"][0]["facts"]["peak"] == 100
    found = backtest(compressor(), [("2026-03-12 18:00", "2026-03-12 20:00")], "compressed_air", options={"column": "on"})
    assert found["standard"]["noticed"] == 1 and 9 < found["standard"]["stops"][0]["hours_before"] < 11


def test_compressor_rule_says_what_it_needs():
    assert any("column that shows" in n for n in check(compressor(), "compressed_air")["notes"])
    with pytest.raises(Unreadable, match="no column called"):
        check(compressor(), "compressed_air", options={"column": "motor"})


def test_a_past_warning_only_says_what_was_known_then():
    """The value rises, then the machine stops and falls to 0. The warning must not talk about the 0."""
    times = pd.date_range("2026-01-01", periods=24 * 40, freq="1h")
    values = pd.Series(50 + np.random.default_rng(0).normal(0, 1, len(times)), times)
    values["2026-01-30 06:00":"2026-01-30 17:00"] = np.linspace(70, 80, 12)
    values["2026-01-30 18:00":"2026-01-31 06:00"] = 0
    result = backtest(values.to_frame("temperature"), [("2026-01-30 18:00", "2026-01-31 06:00")])
    warning = next(w for w in result["standard"]["warnings"] if not w["false"])
    assert warning["answer"]["direction"] == "high"
    assert warning["answer"]["facts"]["peak"] == 70 and warning["answer"]["until"] == warning["raised"]
