"""Read a CSV file as people really save it: many separators, date forms and dirty lines."""
import io
import re

import numpy as np
import pandas as pd

MOST_ROWS, MOST_COLUMNS = 1_000_000, 8


class Unreadable(ValueError):
    """The file cannot be used. The text says why and what to change."""


def split_table(text):
    """Text -> table of words. Finds the separator in the first line."""
    first = text.lstrip("\ufeff\r\n ").split("\n", 1)[0]
    mark = max(";\t,", key=first.count)
    if not first.count(mark):
        mark = ","
    try:
        table = pd.read_csv(io.StringIO(text.lstrip("\ufeff")), sep=mark, dtype=str, skipinitialspace=True)
    except (pd.errors.ParserError, pd.errors.EmptyDataError) as error:
        raise Unreadable("This does not look like a table. Save it as CSV, with one line for each moment.") from error
    table.columns = [str(c).strip() for c in table.columns]
    return table, mark


def to_numbers(words, mark):
    """"1,5" is a number only where the comma does not separate the columns."""
    words = words.str.strip()
    if mark != "," and words.str.fullmatch(r"[-+]?\d+,\d+").any() and not words.str.contains(".", regex=False).any():
        words = words.str.replace(",", ".", regex=False)
    return pd.to_numeric(words, errors="coerce").replace([np.inf, -np.inf], np.nan)


def to_times(words):
    """Column -> (times, note), or None if these are no dates."""
    words = words.str.strip()
    known = words.dropna()
    if known.empty:
        return None
    numbers = pd.to_numeric(known, errors="coerce")
    if numbers.notna().mean() > 0.9:
        # Seconds or milliseconds since 1970, between 2001 and 2065.
        for unit, low in (("s", 1e9), ("ms", 1e12)):
            if numbers.between(low, 3 * low).mean() > 0.9:
                return pd.to_datetime(pd.to_numeric(words, errors="coerce"), unit=unit), ""
        return None
    parts = known.str.extract(r"^(\d{1,2})[./-](\d{1,2})[./-]\d{2,4}\b").dropna().astype(int)
    note, tries = "", [False]
    if len(parts) > 0.9 * len(known):
        if (parts[0] > 12).any():
            tries = [True]
        elif not (parts[1] > 12).any():
            # 03/04 can be March or April. The right reading keeps the lines in order and close together.
            tries = [True, False]
            note = "The dates can be read in two ways. We read them as day, month, year."
    best = None
    for day_first in tries:
        times = pd.to_datetime(words, errors="coerce", dayfirst=day_first, format="mixed", utc=True)
        if times.notna().sum() < 0.9 * len(known):
            continue
        order = (times.dropna().diff().dropna() >= pd.Timedelta(0)).mean(), times.min() - times.max()
        if best is None or order > best[0]:
            best = order, times.dt.tz_localize(None), day_first
    if best is None:
        return None
    if note and not best[2]:
        note = "The dates can be read in two ways. We read them as month, day, year."
    return best[1], note


def read_csv(text):
    """CSV text -> (readings with a time index, dated or not, notes for the user)."""
    table, mark = split_table(text)
    if len(table) > MOST_ROWS:
        raise Unreadable(f"The file has {len(table):,} lines. This version reads at most {settings['most_rows']:,}.")
    notes, times, time_name = [], None, None
    likely = sorted(table.columns, key=lambda c: not re.search(r"time|date|datum|zeit|stamp", c, re.I))
    for name in likely:
        found = to_times(table[name])
        if found:
            (times, note), time_name = found, name
            notes += [note] if note else []
            break
    columns = {}
    for name in table.columns.drop(time_name) if time_name else table.columns:
        numbers = to_numbers(table[name], mark)
        if numbers.notna().sum() >= 0.5 * max(1, table[name].notna().sum()) and numbers.notna().any():
            columns[name[:60] or "value"] = numbers
            lost = int((table[name].notna() & numbers.isna()).sum())
            if lost:
                notes.append(f"{lost:,} entries of “{name[:60]}” are no numbers and were left out.")
    if not columns:
        raise Unreadable("No column with numbers was found. The first line must hold the names, the next lines the numbers.")
    readings = pd.DataFrame(columns)
    if len(readings.columns) > MOST_COLUMNS:
        notes.append(f"Only the first {settings['most_columns']} of {len(readings.columns)} columns with numbers are used.")
        readings = readings.iloc[:, :MOST_COLUMNS]
    if times is None:
        readings.index = pd.to_datetime(np.arange(len(readings)), unit="s")
        notes.append("No column with dates was found, so the readings are counted.")
        return readings, False, notes
    lost = int(times.isna().sum())
    if lost:
        notes.append(f"{lost:,} lines without a readable date were left out.")
    readings = readings[times.notna().to_numpy()].set_axis(pd.DatetimeIndex(times.dropna()))
    if not readings.index.is_monotonic_increasing:
        readings = readings.sort_index(kind="stable")
        notes.append("The lines were not in order of time. We sorted them.")
    twice = readings.index.duplicated()
    if twice.any():
        notes.append(f"{int(twice.sum()):,} lines have the same time as another one. We kept the first of each.")
        readings = readings[~twice]
    return readings, True, notes
