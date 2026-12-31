"""Readings in, warnings out. The API, the browser app and the tests all call this."""
import pandas as pd

from .contracts import Facts, Warning
from .detectors import make
from .equipment import advice, load_packs
from .read import Unreadable, read_csv
from .text import why

LEAST_ROWS, MOST_WARNINGS = 60, 200


def check_text(text, pack="general", calm_share=0.3, options=None):
    readings, dated, notes = read_csv(text)
    result = check(readings, pack, calm_share, options)
    return {**result, "dated": dated, "notes": notes + result["notes"]}


def prepare(readings, pack, calm_share, options=None, calm_until=None):
    """Cut off the calm time and let the detector of this pack learn it.

    `options`: what the detector needs to know from the user, for example the column that
    shows when the compressor works. `calm_until`: a date, used instead of `calm_share`.
    """
    if len(readings) < LEAST_ROWS:
        raise Unreadable(f"Only {len(readings)} usable lines were found. At least {LEAST_ROWS} are needed.")
    calm_end = pd.Timestamp(calm_until) if calm_until else readings.index[int(len(readings) * calm_share)]
    calm, later = readings[readings.index < calm_end], readings[readings.index >= calm_end]
    if calm.empty or later.empty:
        raise Unreadable("The calm time must end inside the file, with readings before and after it.")
    detector, watched, notes = learn(calm, pack, options)
    return detector, calm, later, watched, notes


def learn(calm, pack, options=None):
    """The detector of this pack, after it learned the calm time."""
    equipment, notes, options = load_packs()[pack], [], options or {}
    needs = equipment.get("needs", {})
    if all(options.get(name) for name in needs):
        detector = make(equipment["detector"], **(options if needs else {}))
    else:
        detector = make("calm_start")
        notes.append(f"The general method was used. For the method of “{equipment['title']}” we need: {', '.join(needs.values())}.")
    watched = detector.learn(calm)
    if not watched:
        raise Unreadable("The calm beginning is too short to learn from. Choose a longer calm time or a longer file.")
    return detector, watched, notes


def check(readings, pack="general", calm_share=0.3, options=None):
    """Learn from the first `calm_share` of the readings and check the rest."""
    equipment = load_packs()[pack]
    detector, _, later, watched, notes = prepare(readings, pack, calm_share, options)
    warnings = [explain(group, watched, equipment) for group in together(detector.find(later))]
    skipped = [name for name in readings if name not in watched] if detector.name == "Compare with a calm time" else []
    if skipped:
        notes.append(f"Too few readings in the calm time to check: {', '.join(skipped)}.")
    if len(warnings) > MOST_WARNINGS:
        notes.append(f"{len(warnings):,} stretches look unusual. Only the {MOST_WARNINGS} clearest are shown.")
        warnings = sorted(sorted(warnings, key=lambda w: -w.strength)[:MOST_WARNINGS], key=lambda w: w.since)
    return {"checked_from": later.index[0].isoformat(), "sensors": watched, "pack": pack, "notes": notes,
            "method": {"name": detector.name, "how": detector.how}, "warnings": [w.to_dict() for w in warnings]}


def together(parts):
    """Stretches of different sensors that overlap are one warning."""
    groups = []
    for part in sorted(parts, key=lambda p: p.since):
        if groups and part.since <= max(p.until for p in groups[-1]):
            groups[-1].append(part)
        else:
            groups.append([part])
    return groups


def explain(group, watched, equipment):
    by_sensor = {}
    for part in sorted(group, key=lambda p: -p.strength):
        by_sensor.setdefault(part.sensor, part)
    top = next(iter(by_sensor.values()))
    direction = "high" if top.value >= top.usual else "low"
    # Near zero a percentage says nothing, for example "+23,790%".
    clear = abs(top.usual) > 0.05 * abs(top.value - top.usual)
    facts = Facts(
        usual=round(top.usual, 4), peak=round(top.value, 4), now=round(top.now, 4),
        change_percent=round((top.value - top.usual) / abs(top.usual) * 100, 1) if clear else None,
        hours_lasting=round((top.until - top.since) / pd.Timedelta("1h"), 2))
    evidence = [{"sensor": s, "agrees": s in by_sensor, "text": by_sensor[s].reason if s in by_sensor else "Saw nothing unusual here."}
                for s in watched]
    return Warning(min(p.since for p in group).isoformat(), max(p.until for p in group).isoformat(), list(by_sensor), direction,
                   round(min(top.strength, 1e6), 2), facts, why(top.sensor, facts), evidence, **advice(equipment, top.sensor, direction))
