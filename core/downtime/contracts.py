"""The formats every part shares. Change them only here."""
from dataclasses import asdict, dataclass, field
from typing import Protocol

import pandas as pd


@dataclass
class Part:
    """An unusual stretch of one sensor."""
    sensor: str
    since: pd.Timestamp
    until: pd.Timestamp
    value: float     # the reading furthest from usual
    usual: float     # what was expected at that moment
    now: float       # the last reading of the stretch
    strength: float  # 1 = just at the limit of the detector
    reason: str      # one sentence with the detector's own numbers
    raised: pd.Timestamp  # when a running system would have told the user


def slots(times):
    """Times -> the slots of 10 minutes (or longer, if readings are rarer) that hold a reading."""
    step = max(pd.Timedelta("10min"), pd.Series(times).diff().median())
    return times.floor(step).unique(), step


class Detector(Protocol):
    """Every way of finding problems has these two steps, so detectors can be exchanged."""
    name: str
    how: str  # one sentence for the user

    def learn(self, calm: pd.DataFrame) -> list[str]:
        """Learn what is normal. Returns the sensors it can watch."""

    def find(self, readings: pd.DataFrame, strictness: float = 1) -> list[Part]:
        """Unusual stretches in readings that come after the calm time. A higher strictness
        moves the limit further away from normal: fewer warnings, but more is missed."""

    def watched(self, readings: pd.DataFrame) -> pd.DatetimeIndex:
        """The moments at which it could have warned. See `slots`."""

    def shown(self, readings: pd.DataFrame) -> pd.DataFrame:
        """What it looks at, for the chart. Often the readings themselves."""


@dataclass
class Facts:
    usual: float
    peak: float
    now: float  # the last reading of the stretch
    change_percent: float | None  # None when usual is near 0
    hours_lasting: float


@dataclass
class Warning:
    since: str
    until: str
    sensors: list[str]  # the clearest one first; the facts are about this one
    direction: str      # "high" or "low"
    strength: float
    facts: Facts
    why: str            # every number in it is in the facts
    evidence: list[dict]  # {sensor, agrees, text}
    possible_causes: list[str] = field(default_factory=list)  # guesses, from the pack
    call: str = ""
    steps: list[dict] = field(default_factory=list)  # {do, source}

    def to_dict(self):
        return asdict(self)


@dataclass
class Finding:
    """One line of the quick look at a file: what is unusual, without any question to the user."""
    label: str        # "Anomaly" or "Normal"
    type: str         # one of inspect.TYPES
    explanation: str  # every number in it is in the facts
    sensor: str       # the clearest one; the facts are about this one
    sensors: list[str]
    since: str
    until: str
    strength: float   # 1 = just at the limit
    facts: dict       # usual, peak, lasting (words), stretches

    def to_dict(self):
        return asdict(self)
