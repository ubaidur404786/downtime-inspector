"""The door for the online app: JavaScript asks with JSON and gets JSON. One file is open at a time."""
import json

from .money import Prices
from .opened import OpenFile, pack_list
from .read import Unreadable

file = None


def ask(action, question="{}", text=""):
    """`text` is the CSV file. It stays outside the JSON, because it can be large."""
    try:
        return json.dumps({"answer": ACTIONS[action](json.loads(question), text)}, allow_nan=False)
    except (Unreadable, ValueError) as error:
        return json.dumps({"problem": str(error)})


def open_file(_, text):
    global file
    file = None  # first forget the old one: a browser has little memory
    file = OpenFile(text)
    return file.summary()


def backtest(question, _):
    prices = question.pop("prices", None)
    stops = [(s["start"], s["end"]) for s in question.pop("stops")]
    return file.backtest(stops=stops, prices=Prices(**prices) if prices else None, **question)


ACTIONS = {"packs": lambda *_: pack_list(), "open": open_file, "backtest": backtest, "inspect": lambda *_: file.inspect(), "series": lambda question, _: file.series(**question)}
