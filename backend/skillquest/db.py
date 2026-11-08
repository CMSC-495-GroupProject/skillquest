"""SQLite connection handling and migrations. Only the repositories package runs SQL through these."""
import re
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from importlib import resources
from pathlib import Path

from flask import current_app, g

MIGRATIONS = "skillquest.repositories.migrations"


def connect(path: str) -> sqlite3.Connection:
    if path != ":memory:":
        Path(path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, timeout=5, detect_types=sqlite3.PARSE_DECLTYPES, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA busy_timeout = 5000")
    if path != ":memory:":
        conn.execute("PRAGMA journal_mode = WAL")
    return conn


def get_db() -> sqlite3.Connection:
    if "db" not in g:
        g.db = connect(current_app.config["SETTINGS"].database)
    return g.db


def close_db(_exc: BaseException | None = None) -> None:
    conn = g.pop("db", None)
    if conn is not None:
        conn.close()


@contextmanager
def transaction(conn: sqlite3.Connection) -> Iterator[sqlite3.Connection]:
    """BEGIN IMMEDIATE takes the write lock up front, so concurrent writers wait instead of failing midway."""
    if conn.in_transaction:
        yield conn
        return
    conn.execute("BEGIN IMMEDIATE")
    try:
        yield conn
    except BaseException:
        conn.execute("ROLLBACK")
        raise
    conn.execute("COMMIT")


def migrate(conn: sqlite3.Connection) -> list[str]:
    """Apply numbered .sql files that have not run yet. Returns the names applied."""
    conn.execute("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL "
                 "DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))")
    done = {r["name"] for r in conn.execute("SELECT name FROM schema_migrations")}
    files = sorted(f for f in resources.files(MIGRATIONS).iterdir() if f.name.endswith(".sql"))
    applied = []
    for f in files:
        if f.name in done:
            continue
        if not re.fullmatch(r"\d{3}_[a-z0-9_]+\.sql", f.name):
            raise ValueError(f"Bad migration file name: {f.name}")
        # executescript manages its own statements, so the record insert is part of the same script and commit.
        conn.executescript(f"BEGIN;\n{f.read_text(encoding='utf-8')}\n"
                           f"INSERT INTO schema_migrations (name) VALUES ('{f.name}');\nCOMMIT;")  # noqa: S608
        applied.append(f.name)
    return applied
