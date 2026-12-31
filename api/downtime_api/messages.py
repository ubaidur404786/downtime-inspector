"""Email and webhook messages. A message is stored with its warning and tried again until it arrives."""
import json
import logging
import os
import smtplib
import ssl
import urllib.request
from datetime import datetime, timezone
from email.message import EmailMessage

from downtime.text import show

from .store import now_ms

log = logging.getLogger("downtime.messages")
MINUTE = 60_000
PAUSES = (1, 2, 5, 15, 30, 60)  # minutes between the tries, then always the last
GIVE_UP = 7 * 24 * 60 * MINUTE
SECONDS = 20


def mail_server():
    """From the environment, so that the password is never in the database or in the browser."""
    env = os.environ.get
    host = env("DOWNTIME_SMTP_HOST")
    return host and {"host": host, "port": int(env("DOWNTIME_SMTP_PORT") or 587), "user": env("DOWNTIME_SMTP_USER"), "password": env("DOWNTIME_SMTP_PASSWORD"),
                     "sender": env("DOWNTIME_SMTP_FROM") or env("DOWNTIME_SMTP_USER") or "downtime-inspector@localhost", "security": env("DOWNTIME_SMTP_SECURITY") or "starttls"}


def link(page):
    base = (os.environ.get("DOWNTIME_URL") or "http://localhost:8000").rstrip("/")
    return f"{base}/#/monitor/{page}"


def clock(ms):
    return datetime.fromtimestamp(ms / 1000, timezone.utc).strftime("%d %B %Y, %H:%M UTC")


def unusual_text(m, warning, raised, answer, alarms):
    title = f"{m['name']}: {answer['sensors'][0]} is unusually {answer['direction']}"
    lines = [f"Warning on {clock(raised)}.", "", answer["why"], "", "Check this first:"]
    lines += [f"{i}. {s['do']}" for i, s in enumerate(answer["steps"], 1)]
    lines += ["", f"Who can help: {answer['call']}"]
    if answer["possible_causes"]:
        lines.append(f"Possible cause, a guess: {', '.join(answer['possible_causes'])}")
    if m["per_hour"]:
        lines.append(f"Your number: each hour this machine stands still costs {show(m['per_hour'])} {m['currency']}.")
    lines += ["", f"In the 30 days before, this machine had {alarms['warnings'] - 1} other warnings, and you marked {alarms['false']} of them as false alarms.",
              "", link(f"warnings/{warning}"), "", "A help for planning repairs. It is not a safety system."]
    return title, "\n".join(lines)


def silent_text(m, answer):
    who = "sends no readings" if answer["all"] else f"sends no readings of {', '.join(answer['sensors'])}"
    return f"{m['name']} {who}", "\n".join([
        f"Nothing arrived for more than {answer['minutes']} minutes. During this time we cannot warn you.", "",
        "Check the device, its power and the network.", "", link("machines")])


class Messenger:
    def __init__(self, store):
        self.store = store

    def targets(self):
        """[(channel, target)] that can work now."""
        to = self.store.setting("messages", {"emails": [], "webhook": ""})
        return [("email", e) for e in to["emails"]] + ([("webhook", to["webhook"])] if to["webhook"] else [])

    def write(self, db, warning, title, body):
        now = now_ms()
        for channel, target in self.targets():
            db.execute("INSERT INTO messages (warning, channel, target, title, body, created, next) VALUES (?, ?, ?, ?, ?, ?, ?)", (warning, channel, target, title, body, now, now))

    def send_due(self):
        for m in self.store.all("SELECT * FROM messages WHERE sent IS NULL AND given_up = 0 AND next <= ? ORDER BY id LIMIT 50", now_ms()):
            error = ""
            try:
                (send_email if m["channel"] == "email" else send_webhook)(m)
            except Exception as problem:  # whatever went wrong, the next try comes
                error = f"{type(problem).__name__}: {problem}"[:300]
                log.warning("message %s was not sent: %s", m["id"], type(problem).__name__)
            now, tries = now_ms(), m["tries"] + 1
            with self.store.write() as db:
                if error:
                    pause = PAUSES[min(tries, len(PAUSES)) - 1] * MINUTE
                    db.execute("UPDATE messages SET tries = ?, next = ?, error = ?, given_up = ? WHERE id = ?", (tries, now + pause, error, int(now - m["created"] > GIVE_UP), m["id"]))
                else:
                    db.execute("UPDATE messages SET tries = ?, sent = ?, error = '' WHERE id = ?", (tries, now, m["id"]))


def send_email(m):
    server = mail_server()
    if not server:
        raise RuntimeError("no mail server is set, see DOWNTIME_SMTP_HOST in the README")
    mail = EmailMessage()
    mail["Subject"], mail["From"], mail["To"] = m["title"], server["sender"], m["target"]
    mail.set_content(m["body"])
    safe = ssl.create_default_context()
    direct = server["security"] == "ssl"
    with (smtplib.SMTP_SSL(server["host"], server["port"], timeout=SECONDS, context=safe) if direct else smtplib.SMTP(server["host"], server["port"], timeout=SECONDS)) as smtp:
        if server["security"] == "starttls":
            smtp.starttls(context=safe)
        if server["user"]:
            smtp.login(server["user"], server["password"] or "")
        smtp.send_message(mail)


class StayHere(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_):
        return None  # a message goes only to the address that the user wrote


def send_webhook(m):
    # "text" is what Slack, Mattermost and many others show.
    body = json.dumps({"text": f"{m['title']}\n{m['body']}", "title": m["title"], "warning": m["warning"], "message": m["id"]}).encode()
    request = urllib.request.Request(m["target"], body, {"Content-Type": "application/json", "User-Agent": "downtime-inspector"})
    with urllib.request.build_opener(StayHere).open(request, timeout=SECONDS):
        pass
