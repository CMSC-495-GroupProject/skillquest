"""Course check-ins and manager confirmations of skill levels."""
import sqlite3


class CheckinRepository:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn

    def add(self, employee_id: int, training_id: int, skills: list[tuple[int, int]]) -> None:
        self.conn.executemany("INSERT OR IGNORE INTO skill_checkins (employee_id, training_id, skill_id, level) "
                              "VALUES (?, ?, ?, ?)", [(employee_id, training_id, s, lvl) for s, lvl in skills])

    def pending(self, employee_id: int) -> list[sqlite3.Row]:
        return self.conn.execute(
            "SELECT c.training_id, t.title, c.skill_id, s.name, c.level, l.statement, "
            "COALESCE(es.proficiency, 0) AS current FROM skill_checkins c "
            "JOIN training_items t ON t.id = c.training_id JOIN skills s ON s.id = c.skill_id "
            "LEFT JOIN skill_levels l ON l.skill_id = c.skill_id AND l.level = c.level "
            "LEFT JOIN employee_skills es ON es.employee_id = c.employee_id AND es.skill_id = c.skill_id "
            "WHERE c.employee_id = ? ORDER BY c.created_at, c.training_id, s.name", (employee_id,)).fetchall()

    def for_course(self, employee_id: int, training_id: int) -> list[sqlite3.Row]:
        return self.conn.execute("SELECT skill_id, level FROM skill_checkins "
                                 "WHERE employee_id = ? AND training_id = ?", (employee_id, training_id)).fetchall()

    def clear(self, employee_id: int, training_id: int) -> None:
        self.conn.execute("DELETE FROM skill_checkins WHERE employee_id = ? AND training_id = ?",
                          (employee_id, training_id))


class ConfirmationRepository:
    COLUMNS = ("c.id, c.employee_id, emp.name AS employee_name, c.skill_id, s.name AS skill_name, c.level, "
               "l.statement, c.status, c.suggested_level, c.note, c.created_at, c.resolved_at")
    FROM = ("FROM skill_confirmations c JOIN employees emp ON emp.id = c.employee_id "
            "JOIN skills s ON s.id = c.skill_id "
            "LEFT JOIN skill_levels l ON l.skill_id = c.skill_id AND l.level = c.level")

    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn

    def request(self, employee_id: int, skill_id: int, level: int) -> None:
        """At most one pending request per skill (a partial unique index); a repeat is ignored."""
        self.conn.execute("INSERT OR IGNORE INTO skill_confirmations (employee_id, skill_id, level) VALUES (?, ?, ?)",
                          (employee_id, skill_id, level))

    def get(self, confirmation_id: int) -> sqlite3.Row | None:
        return self.conn.execute(f"SELECT {self.COLUMNS} {self.FROM} WHERE c.id = ?",  # noqa: S608
                                 (confirmation_id,)).fetchone()

    def pending_for(self, employee_id: int) -> list[sqlite3.Row]:
        return self.conn.execute(f"SELECT {self.COLUMNS} {self.FROM} WHERE c.employee_id = ? "  # noqa: S608
                                 "AND c.status IN ('open', 'suggested') ORDER BY c.created_at, c.id",
                                 (employee_id,)).fetchall()

    def open_queue(self, manager_id: int | None) -> list[sqlite3.Row]:
        """Oldest first. manager_id None means every employee (admin view)."""
        where, args = "c.status = 'open'", []
        if manager_id is not None:
            where += " AND emp.manager_id = ?"
            args.append(manager_id)
        return self.conn.execute(f"SELECT {self.COLUMNS} {self.FROM} WHERE {where} "  # noqa: S608
                                 "ORDER BY c.created_at, c.id", args).fetchall()

    def resolve(self, confirmation_id: int, from_status: str, status: str, by: int | None,
                suggested_level: int | None = None, note: str | None = None) -> bool:
        """Moves a request on only from the expected status; False if someone else acted first."""
        cur = self.conn.execute(
            "UPDATE skill_confirmations SET status = ?, suggested_level = COALESCE(?, suggested_level), "
            "note = COALESCE(?, note), resolved_by = COALESCE(?, resolved_by), "
            "resolved_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ? AND status = ?",
            (status, suggested_level, note, by, confirmation_id, from_status))
        return cur.rowcount == 1

    def resolver(self, confirmation_id: int) -> int | None:
        row = self.conn.execute("SELECT resolved_by FROM skill_confirmations WHERE id = ?",
                                (confirmation_id,)).fetchone()
        return row["resolved_by"] if row else None


class QuickCheckRepository:
    """Outcomes of quick checks. Only the outcome is stored, never the answers."""

    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn

    def history(self, employee_id: int, limit: int) -> list[sqlite3.Row]:
        """Most recent first; the id breaks ties between checks saved in the same second."""
        return self.conn.execute(
            "SELECT r.id, r.skill_id, s.name AS skill_name, r.claimed_level, r.result, r.created_at "
            "FROM check_results r JOIN skills s ON s.id = r.skill_id "
            "WHERE r.employee_id = ? ORDER BY r.created_at DESC, r.id DESC LIMIT ?",
            (employee_id, limit)).fetchall()
