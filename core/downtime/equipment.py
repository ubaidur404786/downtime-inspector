"""Causes and steps for each kind of equipment, read from packs/*.yaml. Never from a language model."""
from functools import lru_cache
from importlib.resources import files

import yaml


@lru_cache
def load_packs():
    found = {}
    for file in sorted(files("downtime.packs").iterdir(), key=lambda f: f.name):
        if file.name.endswith(".yaml"):
            found[file.name.removesuffix(".yaml")] = yaml.safe_load(file.read_text(encoding="utf-8"))
    return found


def advice(pack, sensor, direction):
    """The most exact row that fits. A row without `sensor` or `direction` fits all of them."""
    rows = [r for r in pack["rows"] if r.get("sensor") in (None, sensor) and r.get("direction") in (None, direction)]
    if not rows:
        return {}
    row = max(rows, key=lambda r: 2 * ("sensor" in r) + ("direction" in r))
    sources = pack.get("sources", {})
    steps = [{"do": s["do"], "source": sources[s["source"]] if "source" in s else None} for s in row["steps"]]
    return {"possible_causes": list(row.get("causes", [])), "call": row.get("call", ""), "steps": steps}
