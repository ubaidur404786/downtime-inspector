"""Login for people and keys for devices. Passwords, sessions and keys are only stored as hashes."""
import hashlib
import hmac
import secrets
import time

from .store import now_ms

DAYS = 14
MOST_TRIES, WAIT = 8, 15 * 60  # wrong passwords, then this many seconds of rest


def digest(secret):
    """For long random secrets. They cannot be guessed, so a fast hash is enough."""
    return hashlib.sha256(secret.encode()).hexdigest()


def hash_password(password, salt=None):
    salt = salt or secrets.token_hex(16)
    return f"{salt}${hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=2**14, r=8, p=1).hex()}"


NOBODY = hash_password(secrets.token_hex(8))


class Accounts:
    def __init__(self, store):
        self.store, self.wrong = store, []

    def needs_setup(self):
        return self.store.one("SELECT 1 FROM people") is None

    def setup(self, name, password):
        """The first person. Afterwards this door is closed."""
        hashed = hash_password(password)
        with self.store.write() as db:
            return db.execute("INSERT INTO people SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM people)", (name, hashed)).rowcount == 1

    def resting(self):
        self.wrong = [t for t in self.wrong if t > time.monotonic() - WAIT]
        return len(self.wrong) >= MOST_TRIES

    def right(self, name, password):
        person = self.store.one("SELECT password FROM people WHERE name = ?", name)
        # Also hash for an unknown name, so that the time does not tell which names exist.
        stored = person["password"] if person else NOBODY
        good = hmac.compare_digest(hash_password(password, stored.split("$")[0]), stored) and person is not None
        self.wrong = [] if good else [*self.wrong, time.monotonic()]
        return good

    def open_session(self, name):
        token = secrets.token_urlsafe(32)
        with self.store.write() as db:
            db.execute("DELETE FROM sessions WHERE ends < ?", (now_ms(),))
            db.execute("INSERT INTO sessions VALUES (?, ?, ?)", (digest(token), name, now_ms() + DAYS * 86_400_000))
        return token

    def who(self, token):
        row = token and self.store.one("SELECT name FROM sessions WHERE token = ? AND ends > ?", digest(token), now_ms())
        return row["name"] if row else None

    def close_session(self, token):
        with self.store.write() as db:
            db.execute("DELETE FROM sessions WHERE token = ?", (digest(token or ""),))

    def change_password(self, name, password):
        """Closes every session: who changes a password often fears that somebody knows the old one."""
        hashed = hash_password(password)
        with self.store.write() as db:
            db.execute("UPDATE people SET password = ? WHERE name = ?", (hashed, name))
            db.execute("DELETE FROM sessions")


def new_key():
    return "dt_" + secrets.token_urlsafe(32)
