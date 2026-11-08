"""Generic repository base. Subclasses name a table, its allowed filter columns and a row-to-object mapper."""
import sqlite3
from collections.abc import Iterable
from typing import Generic, TypeVar

T = TypeVar("T")


class Repository(Generic[T]):
    table: str = ""
    columns: frozenset[str] = frozenset()

    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn

    def to_domain(self, row: sqlite3.Row) -> T:
        raise NotImplementedError

    def get(self, id: int | str) -> T | None:
        row = self.conn.execute(f"SELECT * FROM {self.table} WHERE id = ?", (id,)).fetchone()  # noqa: S608
        return self.to_domain(row) if row else None

    def list(self, **filters) -> list[T]:
        unknown = set(filters) - self.columns
        if unknown:
            raise ValueError(f"Cannot filter {self.table} by {sorted(unknown)}")
        where = " AND ".join(f"{col} = ?" for col in filters) or "1 = 1"
        rows = self.conn.execute(f"SELECT * FROM {self.table} WHERE {where} ORDER BY id",  # noqa: S608
                                 tuple(filters.values()))
        return [self.to_domain(r) for r in rows]

    def exists(self, ids: Iterable[int]) -> set[int]:
        ids = list(ids)
        if not ids:
            return set()
        marks = ",".join("?" * len(ids))
        rows = self.conn.execute(f"SELECT id FROM {self.table} WHERE id IN ({marks})", ids)  # noqa: S608
        return {r["id"] for r in rows}
