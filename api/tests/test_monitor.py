"""The monitor: no reading and no warning may be lost, and nobody without a login or key gets in."""
import json
import random
import socketserver
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pandas as pd
import pytest
from downtime.backtest import warnings_of
from downtime.check import learn
from downtime.read import read_csv
from downtime_api import messages
from downtime_api.audit import audit
from downtime_api.main import app
from downtime_api.monitor import DAY, HOUR, MINUTE, Monitor
from downtime_api.store import Store, now_ms
from fastapi.testclient import TestClient

SAMPLES = {"compressor": Path(__file__).parents[2] / "samples/compressor.csv", "pump": Path(__file__).parent / "pump.csv"}
PASSWORD = "a long test password"


@pytest.fixture
def client(tmp_path):
    """The app with an empty database. The background threads do not run: the tests call tick themselves."""
    app.state.monitor = Monitor(Store(tmp_path))
    client = TestClient(app)
    client.monitor, client.folder = app.state.monitor, tmp_path
    yield client
    app.state.monitor.store.close()
    del app.state.monitor


def login(client):
    assert client.post("/api/account/setup", json={"name": "Ana", "password": PASSWORD}).status_code == 200


def machine(client, **more):
    return client.post("/api/machines", json={"name": "Pump 1", **more}).json()


def send(client, key, readings):
    return client.post("/api/readings", json={"readings": readings}, headers={"X-Device-Key": key})


def rows(table):
    return [{"time": t.isoformat() + "Z", "values": r.dropna().to_dict()} for t, r in table.iterrows()]


def restart(client):
    client.monitor.store.close()
    app.state.monitor = client.monitor = Monitor(Store(client.folder))


def moved_to_now(name):
    """The example, moved so that it ends now. Whole days, so that the hours of the day stay."""
    readings = read_csv(SAMPLES[name].read_text())[0]
    return readings.set_axis(readings.index + (pd.Timestamp.now("UTC").tz_localize(None) - readings.index[-1]).floor("1D"))


@pytest.mark.parametrize("name, pack, options, days", [("pump", "general", None, 20), ("compressor", "compressed_air", {"column": "idle", "runs_when": "low"}, 20)])
def test_live_raises_the_same_warnings_as_the_downtime_check(client, name, pack, options, days):
    login(client)
    readings = moved_to_now(name)
    if name == "compressor":
        readings = readings[:days * 3 * 1440]  # enough for some warnings, and the test stays fast
    key = machine(client, pack=pack, options=options, learn_hours=days * 24)["key"]
    dice, at = random.Random(1), 0
    parts = []
    while at < len(readings):
        size = dice.randint(1, 4000 if name == "compressor" else 300)
        parts.append(readings.iloc[at:at + size])
        at += size
    # Some deliveries arrive in the wrong order, some twice, and the server restarts now and then.
    for i in range(12, len(parts) - 1, 9):
        parts[i], parts[i + 1] = parts[i + 1], parts[i]
    for i, part in enumerate(parts):
        for _ in range(1 + (i % 7 == 0)):
            for first in range(0, len(part), 5000):
                assert send(client, key, rows(part[first:first + 5000])).status_code == 200
        client.monitor.tick()
        if i % 10 == 5:
            restart(client)
    border = readings.index[0] + pd.Timedelta(days=days)
    detector, _, _ = learn(readings[readings.index < border], pack, options)
    expected = warnings_of(detector, readings[readings.index >= border], 1)
    found = [w for w in client.get("/api/warnings").json() if w["kind"] == "unusual"]
    assert len(expected) > 1
    assert sorted(w["raised"] for w in found) == [w["raised"].isoformat() + "Z" for w in expected]
    assert audit(client.monitor.store)
    with client.monitor.store.write() as db:  # the audit must notice a lost warning
        db.execute("DELETE FROM warnings WHERE id = (SELECT MIN(id) FROM warnings)")
    assert not audit(client.monitor.store)
    assert sorted(w["until"] for w in found) == [w["until"].isoformat() + "Z" for w in expected]


def calm_then(client, value, **more):
    """A machine with one calm day behind it, then one unusual reading now."""
    made, now = machine(client, learn_hours=24, **more), now_ms()
    calm = [{"time": (now - 25 * HOUR + i * 5 * MINUTE) / 1000, "values": {"heat": 20 + i % 3}} for i in range(299)]
    assert send(client, made["key"], calm).json()["saved"] == 299
    client.monitor.tick()
    assert client.get("/api/warnings").json() == []
    send(client, made["key"], [{"values": {"heat": value}}])
    client.monitor.tick()
    return made


def test_nobody_gets_in_without_login_or_key(client):
    for method, path in [("get", "/machines"), ("post", "/machines"), ("get", "/warnings"), ("put", "/warnings/1"), ("get", "/messages"), ("put", "/messages"), ("post", "/messages/test"),
                         ("put", "/machines/1"), ("delete", "/machines/1"), ("post", "/machines/1/key"), ("post", "/machines/1/learn"), ("get", "/machines/1/series"), ("post", "/account/password")]:
        assert client.request(method, "/api" + path).status_code == 401, path
    assert client.post("/api/account/setup", json={"name": "Ana", "password": "short"}).status_code == 422
    login(client)
    assert client.post("/api/account/setup", json={"name": "Eve", "password": PASSWORD}).status_code == 409
    assert client.post("/api/machines", json={"name": "x"}, headers={"Sec-Fetch-Site": "cross-site"}).status_code == 403
    key = machine(client)["key"]
    assert send(client, "dt_wrong", [{"values": {"a": 1}}]).status_code == 401 and send(client, key, [{"values": {"a": 1}}]).status_code == 200
    new = client.post("/api/machines/1/key").json()["key"]
    assert send(client, key, [{"values": {"a": 1}}]).status_code == 401 and send(client, new, [{"values": {"a": 1}}]).status_code == 200
    # Neither the key nor the password is in the database.
    client.monitor.store.db.execute("PRAGMA wal_checkpoint(TRUNCATE)")
    saved = (client.folder / "monitor.db").read_bytes()
    assert new.encode() not in saved and PASSWORD.encode() not in saved and client.cookies["downtime"].encode() not in saved
    client.post("/api/account/logout")
    assert client.get("/api/machines").status_code == 401
    for _ in range(8):
        assert client.post("/api/account/login", json={"name": "Ana", "password": "wrong"}).status_code == 401
    assert client.post("/api/account/login", json={"name": "Ana", "password": PASSWORD}).status_code == 429


def test_new_password_closes_old_sessions(client):
    login(client)
    other = TestClient(app, cookies=dict(client.cookies))
    assert client.post("/api/account/password", json={"old": "wrong", "new": PASSWORD + "2"}).status_code == 403
    assert client.post("/api/account/password", json={"old": PASSWORD, "new": PASSWORD + "2"}).status_code == 200
    assert client.get("/api/machines").status_code == 200 and other.get("/api/machines").status_code == 401


def test_bad_readings_are_refused_and_nothing_is_half_saved(client):
    login(client)
    key, soon = machine(client)["key"], now_ms() / 1000 + 3600
    good = {"values": {"a": 1}}
    for bad in ({"time": "2026-03-01T10:00", "values": {"a": 1}}, {"time": soon, "values": {"a": 1}}, {"values": {}}, {"values": {"a": "warm"}}, {"values": {str(i): 1 for i in range(9)}}, {"values": {"a\n": 1, "b\nc": 2}}):
        assert send(client, key, [good, bad]).status_code == 422, bad
    assert client.post("/api/readings", content='{"readings":[{"values":{"a":NaN}}]}', headers={"X-Device-Key": key}).status_code == 422
    assert client.monitor.store.all("SELECT * FROM readings") == []
    again = [{"time": now_ms() / 1000, "values": {"a": 1}}]
    assert send(client, key, again).json() == {"saved": 1, "already_known": 0} and send(client, key, again).json() == {"saved": 0, "already_known": 1}


def test_warning_states_and_a_new_problem_after_solving(client):
    login(client)
    key = calm_then(client, 90, per_hour=500)["key"]
    [w] = client.get("/api/warnings").json()
    assert w["answer"]["facts"]["peak"] == 90 and w["goes_on"] and w["state"] == "new" and w["per_hour"] == 500
    assert client.put(f"/api/warnings/{w['id']}", json={"state": "broken"}).status_code == 422
    assert client.put(f"/api/warnings/{w['id']}", json={"state": "false alarm", "note": "test"}).status_code == 200
    assert client.get("/api/machines").json()[0]["alarms"] == {"warnings": 1, "false": 1}
    # Calm again, then a new problem within 24 hours. It must not be swallowed by the closed warning.
    later = now_ms() + 1000
    client.monitor.receive(key, [(later + i * 1000, {"heat": 21}) for i in range(14)] + [(later + 20_000, {"heat": 95})])
    client.monitor.tick()
    assert [x["state"] for x in client.get("/api/warnings").json()] == ["new", "false alarm"]


def test_silence_is_told_once_and_ends_by_itself(client, monkeypatch):
    login(client)
    client.put("/api/messages", json={"emails": ["ana@example.org"], "webhook": ""})
    key = machine(client, silent_minutes=5)["key"]
    send(client, key, [{"values": {"a": 1, "b": 1}}])
    real, ahead = now_ms(), [0]
    for module in ("monitor", "live", "messages"):
        monkeypatch.setattr(f"downtime_api.{module}.now_ms", lambda: real + ahead[0])
    client.monitor.tick()
    assert client.get("/api/warnings").json() == []
    ahead[0] = 6 * MINUTE
    client.monitor.tick()
    client.monitor.tick()
    [w] = client.get("/api/warnings").json()
    assert w["kind"] == "silent" and w["answer"]["all"] and client.get("/api/machines").json()[0]["condition"] == "silent"
    client.put(f"/api/warnings/{w['id']}", json={"state": "checked"})
    client.put(f"/api/warnings/{w['id']}", json={"state": "solved"})
    client.monitor.tick()
    assert len(client.get("/api/warnings").json()) == 1  # closed by a person: not told again
    client.put(f"/api/warnings/{w['id']}", json={"state": "new"})
    send(client, key, [{"values": {"a": 1, "b": 1}}])
    client.monitor.tick()
    assert client.get("/api/warnings").json()[0]["state"] == "solved"
    ahead[0] += 4 * MINUTE
    send(client, key, [{"values": {"a": 1}}])
    ahead[0] += 2 * MINUTE
    client.monitor.tick()
    assert client.get("/api/warnings").json()[0]["answer"]["sensors"] == ["b"]
    assert client.monitor.store.one("SELECT COUNT(*) AS n FROM messages")["n"] == 2


def test_messages_are_tried_again_until_they_arrive(client, monkeypatch):
    got, answers = [], [500, 302, 200]

    class Hook(BaseHTTPRequestHandler):
        def do_POST(self):
            got.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
            self.send_response(answers[len(got) - 1])
            self.send_header("Location", "/elsewhere")
            self.end_headers()

        def log_message(self, *_):
            pass

    mails = []

    class Mail(socketserver.StreamRequestHandler):
        def handle(self):
            say = lambda text: self.wfile.write(text.encode() + b"\r\n")  # noqa: E731
            say("220 test")
            while line := self.rfile.readline().decode().strip():
                if line.upper() == "DATA":
                    say("354 go")
                    mails.append(b"".join(iter(self.rfile.readline, b".\r\n")).decode())
                say("221 bye" if line.upper() == "QUIT" else "250 ok")
                if line.upper() == "QUIT":
                    return

    hook, mail = HTTPServer(("127.0.0.1", 0), Hook), socketserver.TCPServer(("127.0.0.1", 0), Mail)
    for server in (hook, mail):
        threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        login(client)
        assert client.post("/api/messages/test").status_code == 422
        assert client.put("/api/messages", json={"webhook": "file:///etc/passwd"}).status_code == 422
        assert client.put("/api/messages", json={"emails": ["a@b.c\nBcc: x@y.z"]}).status_code == 422
        client.put("/api/messages", json={"emails": ["ana@example.org"], "webhook": f"http://127.0.0.1:{hook.server_port}/x"})
        calm_then(client, 90)
        client.monitor.messenger.send_due()  # no mail server yet, and the webhook answers 500
        assert client.get("/api/warnings").json()[0]["unsent"] == 2
        restart(client)  # the messages wait in the database
        monkeypatch.setenv("DOWNTIME_SMTP_HOST", "127.0.0.1")
        monkeypatch.setenv("DOWNTIME_SMTP_PORT", str(mail.server_address[1]))
        monkeypatch.setenv("DOWNTIME_SMTP_SECURITY", "none")
        real = now_ms()
        for minutes in (0, 2, 10, 60):
            monkeypatch.setattr("downtime_api.messages.now_ms", lambda m=minutes: real + m * MINUTE)
            client.monitor.messenger.send_due()
        assert client.get("/api/warnings").json()[0]["sent"] == 2
        assert len(got) == 3 and len(mails) == 1  # after a success nothing is sent twice
        assert "heat" in got[-1]["text"] and "false alarms" in got[-1]["text"] and "Subject: Pump 1: heat is unusually high" in mails[0]
    finally:
        hook.shutdown()
        mail.shutdown()


def test_old_readings_give_a_warning_but_no_message(client):
    login(client)
    client.put("/api/messages", json={"emails": ["ana@example.org"], "webhook": ""})
    key, start = machine(client, learn_hours=24)["key"], now_ms() - 40 * DAY
    send(client, key, [{"time": (start + i * 10 * MINUTE) / 1000, "values": {"heat": 90 if i == 250 else 20 + i % 3}} for i in range(300)])
    client.monitor.tick()
    assert len(client.get("/api/warnings").json()) == 1 and client.get("/api/messages").json()["messages"] == []


def test_learning_waits_until_there_is_enough_and_can_start_again(client):
    login(client)
    key, start = machine(client, learn_hours=1)["key"], now_ms() - 20 * HOUR
    slow = lambda a, b: send(client, key, [{"time": (start + i * 10 * MINUTE) / 1000, "values": {"heat": 20 + i % 3}} for i in range(a, b)])  # noqa: E731
    slow(0, 10)  # one hour holds 6 readings, too few to learn from
    client.monitor.tick()
    [m] = client.get("/api/machines").json()
    assert m["condition"] == "learning" and "too short" in m["problem"]
    for i in range(10, 90, 10):
        slow(i, i + 10)
        client.monitor.tick()
    [m] = client.get("/api/machines").json()
    assert m["condition"] == "watched" and m["watched"] == ["heat"] and not m["problem"]
    m = client.post("/api/machines/1/learn").json()
    assert m["condition"] == "waiting" and m["watched"] == []


def test_series_and_removing_a_machine(client):
    login(client)
    calm_then(client, 90)
    w = client.get("/api/warnings").json()[0]
    end = (pd.Timestamp(w["raised"]) + pd.Timedelta("1h")).isoformat()
    drawn = client.get("/api/machines/1/series", params={"sensor": "heat", "start": "2020-01-01T00:00:00Z", "end": end}).json()
    assert max(drawn["high"]) == 90
    assert client.delete("/api/machines/1").status_code == 200
    assert client.get("/api/warnings").json() == [] and client.monitor.store.all("SELECT * FROM readings") == []


def test_mail_text_marks_the_cause_as_a_guess():
    answer = {"sensors": ["x"], "direction": "high", "why": "w", "steps": [{"do": "Look."}], "call": "Team", "possible_causes": ["Air leak"]}
    body = messages.unusual_text({"name": "C", "per_hour": 500, "currency": "EUR"}, 1, 0, answer, {"warnings": 3, "false": 1})[1]
    assert "Possible cause, a guess: Air leak" in body and "2 other warnings" in body and "1 of them as false alarms" in body
