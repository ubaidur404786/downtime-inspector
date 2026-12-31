"""The core must read messy files, find what is planted, and only say numbers it has measured."""
import re

import numpy as np
import pandas as pd
import pytest

from downtime.check import check, check_text
from downtime.detectors import make
from downtime.equipment import advice, load_packs
from downtime.read import Unreadable, read_csv
from downtime.text import show


def machine(days=14, seed=0):
    """Two sensors, one reading each half hour, with a daily rhythm."""
    times = pd.date_range("2026-03-02", periods=48 * days, freq="30min")
    noise = np.random.default_rng(seed).normal(0, 0.5, (len(times), 2))
    wave = 10 * np.sin(times.hour / 24 * 2 * np.pi)
    return pd.DataFrame({"temperature": 50 + wave + noise[:, 0], "pressure": 8 + noise[:, 1] / 10}, times)


def test_calm_data_gives_no_warning():
    assert check(machine())["warnings"] == []


def test_planted_problem_is_found_and_explained():
    readings = machine()
    readings.loc["2026-03-12 10:00":"2026-03-12 14:00"] += [30, -4]
    found = check(readings, "compressed_air")["warnings"]
    assert len(found) == 1
    one = found[0]
    assert one["since"] == "2026-03-12T10:00:00" and one["until"] == "2026-03-12T14:00:00"
    assert set(one["sensors"]) == {"temperature", "pressure"} and all(e["agrees"] for e in one["evidence"])
    assert one["possible_causes"] == ["Air leak"] and one["steps"][0]["source"]["url"].startswith("https://")


def test_every_number_in_the_text_is_a_fact():
    readings = machine()
    readings.loc["2026-03-12 10:00":"2026-03-12 14:00", "temperature"] -= 30
    one = check(readings)["warnings"][0]
    facts = {show(v) for v in one["facts"].values() if v is not None}
    assert set(re.findall(r"-?\d+(?:\.\d+)?", one["why"])) <= facts and "fell" in one["why"]


@pytest.mark.parametrize("sep,date,decimal", [(",", "%Y-%m-%d %H:%M", "."), (";", "%d.%m.%Y %H:%M", ","), ("\t", "%m/%d/%Y %H:%M", ".")])
def test_reads_the_same_table_in_many_forms(sep, date, decimal):
    series = machine()["temperature"]
    text = "\n".join([f"time{sep}temperature"] + [f"{t.strftime(date)}{sep}{str(round(v, 3)).replace('.', decimal)}" for t, v in series.items()])
    readings, dated, notes = read_csv(text)
    assert dated and not notes and list(readings.index) == list(series.index)
    assert np.allclose(readings["temperature"], series.round(3))


def test_unusable_files_say_why():
    with pytest.raises(Unreadable, match="At least 60"):
        check_text("value\n1\n2\n3")
    with pytest.raises(Unreadable, match="No column with numbers"):
        check_text("a,b\nx,y\nz,w")


@pytest.mark.parametrize("name", list(load_packs()))
def test_every_pack_is_complete(name):
    pack = load_packs()[name]
    assert pack["title"] and pack["about"]
    make(pack["detector"], **{name: "x" for name in pack.get("needs", {})})
    for direction in ("high", "low"):
        assert advice(pack, "any sensor", direction)["steps"]


def test_a_file_with_many_columns_is_cut_with_a_note():
    text = "time," + ",".join("abcdefghij") + "\n" + "\n".join(f"2026-01-01 00:{i:02}," + ",".join("1" * 10) for i in range(60))
    readings, _, notes = read_csv(text)
    assert len(readings.columns) == 8 and "first 8 of 10" in " ".join(notes)
