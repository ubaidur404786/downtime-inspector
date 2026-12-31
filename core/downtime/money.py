"""Cost of a stop and savings.

All amounts are estimates from prices the client enters. Every formula is returned as
text next to its result, so the client can check it.
"""
import math
from dataclasses import dataclass, fields


@dataclass
class Prices:
    """What one machine costs. Money in the client's currency, time in hours."""
    per_hour: float  # loss for each hour the machine stands still
    stop_hours: float  # length of an emergency stop
    planned_hours: float  # production hours lost when the repair is planned
    emergency_repair: float  # express parts and overtime included
    planned_repair: float
    check: float  # one visit to look at the machine, also for a false alarm

    def __post_init__(self):
        for f in fields(self):
            value = getattr(self, f.name)
            if isinstance(value, bool) or not isinstance(value, (int, float)) \
                    or not math.isfinite(value) or value < 0:
                raise ValueError(f"{f.name} must be a number of 0 or more, not {value!r}")
            # The formula shows two decimals, so the sum must use the same numbers.
            setattr(self, f.name, round(value, 2))


def show(number):
    """2000.0 -> '2,000' and 12.5 -> '12.50'."""
    return f"{number:,.0f}" if number == int(number) else f"{number:,.2f}"


def cost_at_risk(prices):
    """Price of one emergency stop, if the warning is ignored."""
    formula = f"{show(prices.stop_hours)} h x {show(prices.per_hour)} per hour"
    if prices.emergency_repair:
        formula += f" + {show(prices.emergency_repair)} emergency repair"
    amount = prices.stop_hours * prices.per_hour + prices.emergency_repair
    return {"at_risk": round(amount, 2), "formula": formula}


def savings(prices, prevented, false_alarms):
    """Estimated loss avoided. Can be negative: then the false alarms cost more.

    `prevented` counts only emergency stops that became planned repairs. A warning that
    was right but came too late prevents nothing.
    """
    for count in (prevented, false_alarms):
        if isinstance(count, bool) or not isinstance(count, int) or count < 0:
            raise ValueError(f"a count must be a whole number of 0 or more, not {count!r}")
    hours = round(prices.stop_hours - prices.planned_hours, 2)
    one_stop = hours * prices.per_hour + prices.emergency_repair - prices.planned_repair
    amount = prevented * one_stop - false_alarms * prices.check
    return {"avoided": round(amount, 2), "prevented": prevented, "false_alarms": false_alarms,
            "formula": f"{prevented} x ({show(hours)} h x {show(prices.per_hour)}"
                       f" + ({show(prices.emergency_repair)} - {show(prices.planned_repair)}))"
                       f" - {false_alarms} x {show(prices.check)}"}
