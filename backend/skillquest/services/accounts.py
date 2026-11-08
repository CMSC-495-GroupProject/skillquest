"""Login with failed-attempt limiting (5 failures per email in 15 minutes)."""
import sqlite3
import time

from werkzeug.security import generate_password_hash

from skillquest import auth
from skillquest.db import transaction
from skillquest.errors import InvalidCredentials, RateLimited
from skillquest.repositories.employees import EmployeeRepository, LoginFailureRepository

MAX_FAILURES = 5
WINDOW_SECONDS = 15 * 60
_DUMMY_HASH = generate_password_hash("timing-equalizer")


def login(conn: sqlite3.Connection, email: str, password: str) -> dict:
    failures = LoginFailureRepository(conn)
    recent = failures.recent(email, WINDOW_SECONDS)
    if len(recent) >= MAX_FAILURES:
        wait = int(recent[0] + WINDOW_SECONDS - time.time()) + 1
        raise RateLimited("Too many failed logins. Try again later.", retry_after=max(wait, 1))
    row = EmployeeRepository(conn).by_email(email)
    # Check a hash even for unknown emails so response time does not reveal which emails exist.
    ok = auth.verify_password(row["password_hash"] if row else _DUMMY_HASH, password) and row is not None
    with transaction(conn):
        if not ok:
            failures.record(email)
        else:
            failures.clear(email)
    if not ok:
        raise InvalidCredentials("Email or password is incorrect.")
    token, ttl = auth.issue_token(row["id"], row["role"])
    return {"token": token, "expires_in": ttl, "role": row["role"], "employee_id": row["id"]}
