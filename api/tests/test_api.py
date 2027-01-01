"""The API passes files to the core and refuses bad ones with a clear reason."""
from pathlib import Path

from downtime_api.main import app
from fastapi.testclient import TestClient

client = TestClient(app)
GOOD = "value\n" + "\n".join(str(50 if 80 <= i < 85 else i % 3) for i in range(100))


def test_health_and_packs():
    assert client.get("/api/health").json() == {"status": "ok"}
    assert {"general", "compressed_air"} <= {p["name"] for p in client.get("/api/packs").json()}


def test_check_finds_the_planted_problem():
    answer = client.post("/api/check", json={"text": GOOD}).json()
    assert len(answer["warnings"]) == 1 and answer["warnings"][0]["facts"]["peak"] == 50


def test_bad_questions_are_refused():
    assert client.post("/api/check", json={"text": "a\n1"}).status_code == 422
    assert client.post("/api/check", json={"text": GOOD, "pack": "rocket"}).status_code == 404
    assert client.post("/api/check", json={"text": GOOD, "calm_share": 2}).status_code == 422


def test_backtest_and_wrong_prices():
    days = [f"2026-03-{d:02} {h:02}:00" for d in range(1, 31) for h in range(24)]
    text = "time,value\n" + "\n".join(f"{t},{50 if t.startswith('2026-03-20 0') else 5 + i % 3}" for i, t in enumerate(days))
    question = {"text": text, "stops": [{"start": "2026-03-20T09:00", "end": "2026-03-20T15:00"}]}
    answer = client.post("/api/backtest", json=question).json()
    assert answer["chosen"]["in_time"] == 1 and answer["chosen"]["value"] is None
    assert client.post("/api/backtest", json={**question, "prices": {"per_hour": -5}}).status_code == 422
    assert client.post("/api/backtest", json={"text": GOOD, "stops": []}).status_code == 422


def test_open_file_is_drawn_checked_and_forgotten():
    days = [f"2026-03-{d:02} {h:02}:00" for d in range(1, 31) for h in range(24)]
    text = "time,value\n" + "\n".join(f"{t},{50 if t.startswith('2026-03-20 0') else 5 + i % 3}" for i, t in enumerate(days))
    file = client.post("/api/files", json={"text": text}).json()
    assert file["columns"] == ["value"] and file["rows"] == 720
    drawn = client.get(f"/api/files/{file['id']}/series", params={"sensor": "value", "points": 100}).json()
    assert max(drawn["high"]) == 50 and len(drawn["time"]) <= 101  # the peak is never lost
    result = client.post(f"/api/files/{file['id']}/backtest", json={"stops": [{"start": "2026-03-20T09:00", "end": "2026-03-20T15:00"}]}).json()
    warning = result["standard"]["warnings"][0]
    assert warning["answer"]["facts"]["peak"] == 50 and warning["answer"]["steps"] and not warning["false"]
    accepted = [o["accept"] for o in result["offers"]]
    assert accepted == sorted(accepted) and all(o["verdict"] for o in result["offers"])
    client.delete(f"/api/files/{file['id']}")
    assert client.get(f"/api/files/{file['id']}/series", params={"sensor": "value"}).status_code == 404


def test_file_without_dates_can_be_inspected_but_not_compared_with_stops():
    file = client.post("/api/files", json={"text": GOOD}).json()
    assert file["dated"] is False
    found = client.get(f"/api/files/{file['id']}/inspect").json()["findings"]
    assert [(f["label"], f["facts"]["peak"]) for f in found] == [("Anomaly", 50)] and "5 readings" in found[0]["explanation"]
    answer = client.post(f"/api/files/{file['id']}/backtest", json={"stops": []})
    assert answer.status_code == 422 and "dates" in answer.json()["detail"]


def test_online_app_gives_the_same_answers():
    """The browser uses downtime.browser instead of the API. Both must say the same."""
    import json

    from downtime.browser import ask

    text = (Path(__file__).parent / "pump.csv").read_text()
    prices = {"per_hour": 2000, "stop_hours": 6, "planned_hours": 0, "emergency_repair": 5000, "planned_repair": 2000, "check": 200}
    question = {"pack": "general", "options": None, "calm_until": "2026-02-09T00:00", "accept_per_month": 2, "hours_needed": 24, "prices": prices,
                "stops": [{"start": "2026-03-10T14:00", "end": "2026-03-10T23:00"}, {"start": "2026-04-22T09:00", "end": "2026-04-22T21:00"}]}
    server = client.post("/api/files", json={"text": text}).json()
    name = server.pop("id")
    inside = lambda *a: json.loads(ask(*a))  # noqa: E731
    assert inside("open", "{}", text) == {"answer": server}
    assert inside("backtest", json.dumps(question)) == {"answer": client.post(f"/api/files/{name}/backtest", json=question).json()}
    part = {"sensor": "vibration", "start": "2026-03-01T00:00", "end": "2026-03-12T00:00"}
    assert inside("series", json.dumps(part)) == {"answer": client.get(f"/api/files/{name}/series", params=part).json()}
    assert inside("packs") == {"answer": client.get("/api/packs").json()}
    assert inside("inspect") == {"answer": client.get(f"/api/files/{name}/inspect").json()}
    assert "60" in inside("open", "{}", "time,a\n2026-01-01,1")["problem"]
