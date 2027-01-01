"""The API. Start: python -m uvicorn downtime_api.main:app --port 8000

It only passes questions to downtime-core, so the online app gives the same answers.
"""
import os
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Literal

from downtime.backtest import backtest_text
from downtime.check import check_text
from downtime.equipment import load_packs
from downtime.money import Prices
from downtime.opened import OpenFile, pack_list
from downtime.read import Unreadable
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import live, mqtt
from .files import Files
from .monitor import Monitor
from .store import Store, data_folder


@asynccontextmanager
async def running(app):
    """The monitor works in the background as long as the server runs."""
    store = Store(data_folder())
    app.state.monitor = monitor = Monitor(store)
    monitor.start()
    broker = mqtt.connect(monitor, live.Delivery.model_validate)
    yield
    if broker:
        broker.disconnect()
        broker.loop_stop()
    monitor.end()
    store.close()


app = FastAPI(title="Downtime Inspector", version="2.2.0", lifespan=running)
app.include_router(live.router)
files = Files()


class Options(BaseModel):
    """What only the user knows about the file. Needed for compressed air."""
    column: str
    runs_when: Literal["high", "low"] = "high"


class Text(BaseModel):
    text: str = Field(max_length=60_000_000)


class How(BaseModel):
    pack: str = "general"
    calm_share: float = Field(0.3, ge=0.05, le=0.9)
    options: Options | None = None

    def known(self):
        return self.options.model_dump() if self.options else None


class File(Text, How):
    pass


class Stop(BaseModel):
    start: datetime
    end: datetime


class Past(How):
    """What the Downtime Check needs to know beside the readings."""
    stops: list[Stop] = Field(max_length=200)
    accept_per_month: float = Field(2, ge=0, le=100)
    hours_needed: float = Field(4, ge=0, le=48)
    calm_until: datetime | None = None
    prices: Prices | None = None

    def settings(self):
        return {"stops": [(s.start, s.end) for s in self.stops], "pack": self.pack, "calm_share": self.calm_share,
                "options": self.known(), "accept_per_month": self.accept_per_month, "hours_needed": self.hours_needed,
                "prices": self.prices, "calm_until": self.calm_until}


class History(Text, Past):
    pass


@app.get("/api/health")
def health(request: Request):
    monitor = getattr(request.app.state, "monitor", None)
    if monitor and not monitor.alive():
        raise HTTPException(503, "The monitor does not work any more. Restart the program.")
    return {"status": "ok"}


@app.get("/api/packs")
def packs():
    return pack_list()


def answer(pack, work):
    """Run the core, and turn its refusals into clear answers for the user."""
    if pack not in load_packs():
        raise HTTPException(404, f"There is no equipment pack called {pack!r}.")
    try:
        return work()
    except Unreadable as error:
        raise HTTPException(422, str(error)) from error


@app.post("/api/check")
def check_file(file: File):
    """Check a CSV file. Nothing is stored."""
    return answer(file.pack, lambda: check_text(file.text, file.pack, file.calm_share, file.known()))


@app.post("/api/backtest")
def backtest_file(file: History):
    """The Downtime Check in one call, for other programs. Nothing is stored."""
    return answer(file.pack, lambda: backtest_text(file.text, **file.settings()))


# The app keeps the file open, so that it does not send 40 MB with every click.

def opened(name):
    file = files.get(name)
    if file is None:
        raise HTTPException(404, "This file is not open any more. Choose it again.")
    return file


@app.post("/api/files")
def open_file(file: Text):
    """Read a CSV file and keep it in memory, never on the disk."""
    def work():
        opened_file = OpenFile(file.text)
        return {"id": files.add(opened_file), **opened_file.summary()}
    return answer("general", work)


@app.delete("/api/files/{name}")
def close_file(name: str):
    files.remove(name)
    return {"closed": True}


@app.get("/api/files/{name}/series")
def series(name: str, sensor: str, start: datetime | None = None, end: datetime | None = None, points: int = Query(900, ge=50, le=3000)):
    """One column for a chart, or what the detector looked at in the last check."""
    file = opened(name)
    return answer("general", lambda: file.series(sensor, start, end, points))


@app.get("/api/files/{name}/inspect")
def inspect_open(name: str):
    """What is unusual in this file? It needs no further question."""
    file = opened(name)
    return answer("general", file.inspect)


@app.post("/api/files/{name}/backtest")
def backtest_open(name: str, past: Past):
    """The Downtime Check: what would we have found in your past?"""
    file = opened(name)
    return answer(past.pack, lambda: file.backtest(**past.settings()))


# In the Docker image the API also hands out the web app. It comes last, so it never hides an /api address.
if os.environ.get("DOWNTIME_WEB"):
    app.mount("/", StaticFiles(directory=os.environ["DOWNTIME_WEB"], html=True))
