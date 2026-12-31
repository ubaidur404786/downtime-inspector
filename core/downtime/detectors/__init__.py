"""All detectors by name. To add one: write a class like CalmStart and list it here."""
from .calm_start import CalmStart
from .fixed_limit import FixedLimit
from .running_share import RunningShare

DETECTORS = {"calm_start": CalmStart, "fixed_limit": FixedLimit, "running_share": RunningShare}


def make(name, **options):
    if name not in DETECTORS:
        raise KeyError(f"no detector called {name!r}; known: {', '.join(DETECTORS)}")
    return DETECTORS[name](**options)
