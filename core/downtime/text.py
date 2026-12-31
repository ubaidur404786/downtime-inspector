"""Numbers and sentences for the user. Always correct, always the same words."""


def show(number):
    """At most 2 decimals, more only for very small numbers."""
    if number and abs(number) < 0.1:
        return f"{number:.2g}" if abs(number) >= 0.0001 else "0"
    return f"{number:.2f}".rstrip("0").rstrip(".")


def why(sensor, facts):
    usual, peak, now = show(facts.usual), show(facts.peak), show(facts.now)
    if usual == peak:
        text = f"The readings of {sensor} moved in an unusual way around {usual}"
    else:
        text = f"The value of {sensor} {'rose' if facts.peak > facts.usual else 'fell'} from its usual {usual} to {peak}"
    # Below 0.1 h the rounded number would be wrong by minutes. The exact times are shown elsewhere.
    if facts.hours_lasting >= 0.1:
        text += f" and was unusual for {show(facts.hours_lasting)} h"
    return text + "." + (f" The last reading is {now}." if now != peak else "")
