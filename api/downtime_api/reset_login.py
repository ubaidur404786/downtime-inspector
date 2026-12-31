"""Forgot the password? Start: python -m downtime_api.reset_login. Machines and warnings stay."""
from .store import Store, data_folder

if __name__ == "__main__":
    with Store(data_folder()).write() as db:
        db.execute("DELETE FROM sessions")
        db.execute("DELETE FROM people")
    print("The login was removed. Open the app and make a new one now, before somebody else does.")
