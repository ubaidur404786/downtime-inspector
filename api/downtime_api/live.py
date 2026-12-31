"""Addresses of the monitor. People log in, devices use the key of their machine."""
import json
from datetime import datetime
from typing import Annotated, Literal

from downtime.draw import thin
from downtime.equipment import load_packs
from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Request, Response
from pydantic import AfterValidator, BaseModel, Field, StringConstraints

from .account import DAYS, Accounts, digest, new_key
from .messages import mail_server
from .monitor import CLOSED, Refused, UnknownKey, stamp
from .store import now_ms

router = APIRouter(prefix="/api")
COOKIE = "downtime"

Line = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60, pattern=r"^[^\x00-\x1f\x7f]+$")]
Password = Annotated[str, StringConstraints(min_length=10, max_length=200)]


def state(request: Request):
    return request.app.state.monitor


def same_page(request: Request):
    """Another web page must not press buttons here with the login of our user."""
    if request.headers.get("sec-fetch-site", "same-origin") not in ("same-origin", "none"):
        raise HTTPException(403, "This question came from another web page.")


def accounts(request: Request):
    app = request.app
    if getattr(app.state, "accounts", None) is None or app.state.accounts.store is not app.state.monitor.store:
        app.state.accounts = Accounts(app.state.monitor.store)
    return app.state.accounts


def person(request: Request, downtime: Annotated[str | None, Cookie()] = None):
    name = accounts(request).who(downtime)
    if not name:
        raise HTTPException(401, "Please log in.")
    return name


Mon = Annotated[object, Depends(state)]
Acc = Annotated[Accounts, Depends(accounts)]
Me = Annotated[str, Depends(person)]
members = [Depends(person), Depends(same_page)]


# Login

class Login(BaseModel):
    name: Line
    password: str = Field(max_length=200)


class FirstLogin(Login):
    password: Password


class NewPassword(BaseModel):
    old: str = Field(max_length=200)
    new: Password


def let_in(request, response, acc, name):
    response.set_cookie(COOKIE, acc.open_session(name), max_age=DAYS * 86400, httponly=True, samesite="strict", secure=request.url.scheme == "https")
    return {"name": name}


@router.get("/account")
def account(acc: Acc, downtime: Annotated[str | None, Cookie()] = None):
    return {"needs_setup": acc.needs_setup(), "name": acc.who(downtime)}


@router.post("/account/setup", dependencies=[Depends(same_page)])
def setup(body: FirstLogin, request: Request, response: Response, acc: Acc):
    if not acc.setup(body.name, body.password):
        raise HTTPException(409, "The first login was already made. Please log in.")
    return let_in(request, response, acc, body.name)


@router.post("/account/login", dependencies=[Depends(same_page)])
def login(body: Login, request: Request, response: Response, acc: Acc):
    if acc.resting():
        raise HTTPException(429, "Too many wrong passwords. Wait 15 minutes.")
    if not acc.right(body.name, body.password):
        raise HTTPException(401, "The name or the password is wrong.")
    return let_in(request, response, acc, body.name)


@router.post("/account/logout", dependencies=[Depends(same_page)])
def logout(response: Response, acc: Acc, downtime: Annotated[str | None, Cookie()] = None):
    acc.close_session(downtime)
    response.delete_cookie(COOKIE)
    return {"closed": True}


@router.post("/account/password", dependencies=members)
def password(body: NewPassword, request: Request, response: Response, acc: Acc, me: Me):
    if acc.resting():
        raise HTTPException(429, "Too many wrong passwords. Wait 15 minutes.")
    if not acc.right(me, body.old):
        raise HTTPException(403, "The old password is wrong.")
    acc.change_password(me, body.new)
    return let_in(request, response, acc, me)


# Readings from devices

class Reading(BaseModel):
    time: datetime | None = None  # with a time zone, or seconds since 1970. Without it: now
    values: dict[Line, Annotated[float, Field(allow_inf_nan=False)]] = Field(min_length=1, max_length=8)


class Readings(BaseModel):
    readings: list[Reading] = Field(min_length=1, max_length=5000)

    def rows(self):
        if any(r.time and r.time.tzinfo is None for r in self.readings):
            raise Refused("Write the times with a time zone, for example 2026-03-10T14:00:00Z, or as seconds since 1970.")
        return [(None if r.time is None else int(r.time.timestamp() * 1000), r.values) for r in self.readings]


class Delivery(Readings):
    """An MQTT message has no header, so it carries the key itself."""
    key: str = Field(max_length=100)


@router.post("/readings")
def readings(body: Readings, mon: Mon, x_device_key: Annotated[str | None, Header()] = None):
    try:
        return mon.receive(x_device_key, body.rows())
    except UnknownKey as error:
        raise HTTPException(401, str(error)) from error
    except Refused as error:
        raise HTTPException(422, str(error)) from error


# Machines

def pack_name(name):
    if name not in load_packs():
        raise ValueError("there is no such equipment pack")
    return name


class Options(BaseModel):
    column: Line
    runs_when: Literal["high", "low"] = "high"


class Machine(BaseModel):
    name: Line
    pack: Annotated[str, AfterValidator(pack_name)] = "general"
    options: Options | None = None
    strictness: float = Field(1, ge=0.5, le=10)
    silent_minutes: int = Field(30, ge=2, le=10080)
    per_hour: float | None = Field(None, ge=0, le=1e9, allow_inf_nan=False)
    currency: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=8)] = "EUR"
    learn_hours: float = Field(168, ge=1, le=1440)


def fields(body):
    return {**body.model_dump(exclude={"options"}), "options": body.options and body.options.model_dump_json()}


def machine_or_404(mon, number):
    found = mon.store.one("SELECT * FROM machines WHERE id = ?", number)
    if not found:
        raise HTTPException(404, "This machine does not exist any more.")
    return found


def iso(milliseconds):
    return None if milliseconds is None else stamp(milliseconds).isoformat() + "Z"


def describe(mon, m):
    sensors = mon.store.all("SELECT name, seen, (SELECT value FROM readings r WHERE r.machine = s.machine AND r.sensor = s.name ORDER BY time DESC LIMIT 1) AS value, "
                            "(SELECT MAX(time) FROM readings r WHERE r.machine = s.machine AND r.sensor = s.name) AS last FROM sensors s WHERE machine = ? ORDER BY name", m["id"])
    allowed, watched, last = m["silent_minutes"] * 60_000, json.loads(m["watched"]), max((s["last"] or 0 for s in sensors), default=None)
    silent = [s["name"] for s in sensors if now_ms() - s["seen"] > allowed]
    condition = "waiting" if not sensors else "silent" if len(silent) == len(sensors) else "learning" if m["checked"] is None else "partly silent" if silent else "watched"
    return {**{k: m[k] for k in ("id", "name", "pack", "strictness", "silent_minutes", "per_hour", "currency", "learn_hours", "problem")},
            "options": json.loads(m["options"] or "null"), "condition": condition, "silent": silent, "watched": watched,
            "learn_from": iso(m["learn_from"]), "learn_until": iso(m["learn_until"]), "last": iso(last),
            "sensors": [{"name": s["name"], "seen": iso(s["seen"]), "value": s["value"]} for s in sensors],
            "alarms": mon.alarms(m["id"]), "open": mon.store.one("SELECT COUNT(*) AS n FROM warnings WHERE machine = ? AND closed IS NULL", m["id"])["n"]}


@router.get("/machines", dependencies=members)
def machines(mon: Mon):
    return [describe(mon, m) for m in mon.store.all("SELECT * FROM machines ORDER BY name COLLATE NOCASE, id")]


@router.post("/machines", dependencies=members)
def add_machine(body: Machine, mon: Mon):
    """The key is shown this one time. We only keep its hash."""
    key, values = new_key(), fields(body)
    with mon.store.write() as db:
        if db.execute("SELECT COUNT(*) FROM machines").fetchone()[0] >= 100:
            raise HTTPException(422, "One installation can watch at most 100 machines.")
        number = db.execute(f"INSERT INTO machines ({', '.join(values)}, key, created) VALUES ({', '.join('?' * (len(values) + 2))})", (*values.values(), digest(key), now_ms())).lastrowid
    return {"id": number, "key": key}


def start_again(mon, number, learn_hours):
    """Learn from now on, for example after a repair. Old warnings and readings stay."""
    now = now_ms()
    with mon.store.write() as db:
        db.execute("DELETE FROM sensors WHERE machine = ?", (number,))
        db.execute("UPDATE machines SET learn_from = ?, learn_until = ?, learn_fixed = 1, checked = NULL, watched = '[]', problem = '' WHERE id = ?", (now, now + int(learn_hours * 3_600_000), number))


@router.put("/machines/{number}", dependencies=members)
def change_machine(number: int, body: Machine, mon: Mon):
    old, values = machine_or_404(mon, number), fields(body)
    with mon.store.lock:
        mon.change(number, **values)
        if values["learn_hours"] != old["learn_hours"] and old["checked"] is None and old["learn_from"] is not None:
            mon.change(number, learn_until=old["learn_from"] + int(body.learn_hours * 3_600_000))
    mon.news.set()
    return describe(mon, machine_or_404(mon, number))


@router.post("/machines/{number}/learn", dependencies=members)
def learn_again(number: int, mon: Mon):
    start_again(mon, number, machine_or_404(mon, number)["learn_hours"])
    return describe(mon, machine_or_404(mon, number))


@router.post("/machines/{number}/key", dependencies=members)
def change_key(number: int, mon: Mon):
    machine_or_404(mon, number)
    key = new_key()
    mon.change(number, key=digest(key))
    return {"id": number, "key": key}


@router.delete("/machines/{number}", dependencies=members)
def remove_machine(number: int, mon: Mon):
    machine_or_404(mon, number)
    with mon.store.write() as db:
        db.execute("DELETE FROM machines WHERE id = ?", (number,))
    return {"removed": True}


@router.get("/machines/{number}/series", dependencies=members)
def series(number: int, sensor: str, start: datetime, end: datetime, mon: Mon):
    machine_or_404(mon, number)
    if start.tzinfo is None or end.tzinfo is None:
        raise HTTPException(422, "Write the times with a time zone.")
    first, last = int(start.timestamp() * 1000), int(end.timestamp() * 1000)
    table = mon.table(number, first, last)
    # A warning can be about something that the detector works out itself, like the working time.
    learned = mon.detectors.get(number)
    if sensor not in table and learned and len(table):
        table = learned[1].shown(table)
    if sensor not in table:
        return {"time": [], "low": [], "high": []}
    return thin(table[sensor])


# Warnings

class Change(BaseModel):
    state: Literal["new", "checked", "planned", "solved", "false alarm"]
    note: str = Field("", max_length=1000)


@router.get("/warnings", dependencies=members)
def warnings(mon: Mon):
    """Open ones first, the most expensive machine on top."""
    rows = mon.store.all("""SELECT w.*, m.name AS machine_name, m.per_hour, m.currency, m.checked, m.learn_from,
        (SELECT COUNT(*) FROM messages x WHERE x.warning = w.id AND x.sent IS NOT NULL) AS sent, (SELECT COUNT(*) FROM messages x WHERE x.warning = w.id AND x.sent IS NULL) AS unsent
        FROM warnings w JOIN machines m ON m.id = w.machine ORDER BY w.closed IS NOT NULL, CASE WHEN w.closed IS NULL THEN COALESCE(m.per_hour, 0) END DESC, w.raised DESC LIMIT 300""")
    # It still goes on if the unusual stretch reaches the last judged readings.
    return [{"id": w["id"], "machine": w["machine"], "machine_name": w["machine_name"], "per_hour": w["per_hour"], "currency": w["currency"], "kind": w["kind"],
             "raised": iso(w["raised"]), "since": iso(w["since"]), "until": iso(w["until"]), "answer": json.loads(w["answer"]), "state": w["state"], "note": w["note"],
             "sent": w["sent"], "unsent": w["unsent"], "goes_on": w["kind"] == "unusual" and w["checked"] is not None and w["checked"] - w["until"] < 3_600_000} for w in rows]


@router.put("/warnings/{number}", dependencies=members)
def change_warning(number: int, body: Change, mon: Mon):
    with mon.store.write() as db:
        closed = now_ms() if body.state in CLOSED else None
        if not db.execute("UPDATE warnings SET state = ?, note = ?, closed = CASE WHEN ?3 IS NULL THEN NULL ELSE COALESCE(closed, ?3) END WHERE id = ?4", (body.state, body.note.strip(), closed, number)).rowcount:
            raise HTTPException(404, "This warning does not exist any more.")
    return {"saved": True}


# Messages

Email = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200, pattern=r"^[^@\s,;<>]+@[^@\s,;<>]+$")]


class Targets(BaseModel):
    emails: list[Email] = Field([], max_length=10)
    webhook: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500, pattern=r"^(https?://\S+)?$")] = ""


@router.get("/messages", dependencies=members)
def messages(mon: Mon):
    server = mail_server()
    rows = mon.store.all("SELECT id, warning, channel, target, title, created, tries, sent, given_up, error FROM messages ORDER BY id DESC LIMIT 50")
    return {**mon.store.setting("messages", {"emails": [], "webhook": ""}), "mail_server": server and server["host"],
            "messages": [{**r, "created": iso(r["created"]), "sent": iso(r["sent"])} for r in rows]}


@router.put("/messages", dependencies=members)
def change_messages(body: Targets, mon: Mon):
    mon.store.set_setting("messages", body.model_dump())
    return messages(mon)


@router.post("/messages/test", dependencies=members)
def test_message(mon: Mon):
    if not mon.messenger.targets():
        raise HTTPException(422, "Write an email address or a webhook address first, and save it.")
    with mon.store.write() as db:
        mon.messenger.write(db, None, "Test message from Downtime Inspector", "If you can read this, warnings will reach you here.")
    return messages(mon)
