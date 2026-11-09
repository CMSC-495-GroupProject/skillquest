"""Employees, their skills and login-failure tracking."""
import sqlite3
import time

from skillquest.domain import EmployeeProfile, SkillRating
from skillquest.repositories.base import Repository


class EmployeeRepository(Repository[EmployeeProfile]):
    table = "employees"
    columns = frozenset({"role", "manager_id", "department"})

    def to_domain(self, row) -> EmployeeProfile:
        skills = self.conn.execute(
            "SELECT skill_id, proficiency FROM employee_skills WHERE employee_id = ? ORDER BY skill_id", (row["id"],))
        return EmployeeProfile(row["id"], row["name"], row["career_goal_role_id"],
                               tuple(SkillRating(s["skill_id"], s["proficiency"]) for s in skills),
                               row["manager_id"], row["assessed_at"])

    def row(self, employee_id: int) -> sqlite3.Row | None:
        return self.conn.execute("SELECT * FROM employees WHERE id = ?", (employee_id,)).fetchone()

    def by_email(self, email: str) -> sqlite3.Row | None:
        return self.conn.execute("SELECT * FROM employees WHERE email = ?", (email,)).fetchone()

    def skills_with_names(self, employee_id: int) -> list[dict]:
        rows = self.conn.execute(
            "SELECT es.skill_id, s.name, s.category, es.proficiency, es.source, es.confidence, es.confirmed_at, "
            "es.checked_at, m.name AS confirmed_by FROM employee_skills es JOIN skills s ON s.id = es.skill_id "
            "LEFT JOIN employees m ON m.id = es.confirmed_by "
            "WHERE es.employee_id = ? ORDER BY s.name", (employee_id,))
        return [dict(r) for r in rows]

    def replace_skills(self, employee_id: int, skills: list[SkillRating], source: str) -> None:
        self.conn.execute("DELETE FROM employee_skills WHERE employee_id = ?", (employee_id,))
        self.conn.executemany(
            "INSERT INTO employee_skills (employee_id, skill_id, proficiency, source) VALUES (?, ?, ?, ?)",
            [(employee_id, s.skill_id, s.proficiency, source) for s in skills])

    def save_skills(self, employee_id: int, skills: list[SkillRating], source: str, remove_missing: bool) -> None:
        """Upserts ratings; level 0 removes a skill. An unchanged level keeps where it came from, so editing one skill
        does not relabel the others. remove_missing drops skills that are not in the list."""
        keep = [s for s in skills if s.proficiency > 0]
        if remove_missing:
            ids = [s.skill_id for s in keep]
            self.conn.execute(f"DELETE FROM employee_skills WHERE employee_id = ? "  # noqa: S608
                              f"AND skill_id NOT IN ({','.join('?' * len(ids)) or 'NULL'})", (employee_id, *ids))
        self.conn.executemany("DELETE FROM employee_skills WHERE employee_id = ? AND skill_id = ?",
                              [(employee_id, s.skill_id) for s in skills if s.proficiency == 0])
        # SQLite evaluates every SET expression against the old row, so `proficiency` below is the stored level.
        self.conn.executemany(
            "INSERT INTO employee_skills (employee_id, skill_id, proficiency, source, confidence) "
            "VALUES (?, ?, ?, ?, ?) "
            "ON CONFLICT (employee_id, skill_id) DO UPDATE SET "
            "source = CASE WHEN proficiency = excluded.proficiency THEN source ELSE excluded.source END, "
            "confirmed_by = CASE WHEN proficiency = excluded.proficiency THEN confirmed_by END, "
            "confirmed_at = CASE WHEN proficiency = excluded.proficiency THEN confirmed_at END, "
            "checked_at = CASE WHEN proficiency = excluded.proficiency THEN checked_at END, "
            "confidence = CASE WHEN proficiency = excluded.proficiency "
            "THEN COALESCE(excluded.confidence, confidence) ELSE excluded.confidence END, "
            "updated_at = CASE WHEN proficiency = excluded.proficiency THEN updated_at "
            "ELSE strftime('%Y-%m-%dT%H:%M:%SZ', 'now') END, "
            "proficiency = excluded.proficiency",
            [(employee_id, s.skill_id, s.proficiency, source, s.confidence) for s in keep])

    def upsert_skill(self, employee_id: int, skill_id: int, proficiency: int, source: str) -> None:
        self.conn.execute(
            "INSERT INTO employee_skills (employee_id, skill_id, proficiency, source) VALUES (?, ?, ?, ?) "
            "ON CONFLICT (employee_id, skill_id) DO UPDATE SET "
            "confirmed_by = CASE WHEN proficiency = excluded.proficiency THEN confirmed_by END, "
            "confirmed_at = CASE WHEN proficiency = excluded.proficiency THEN confirmed_at END, "
            "checked_at = CASE WHEN proficiency = excluded.proficiency THEN checked_at END, "
            "proficiency = excluded.proficiency, source = excluded.source, "
            "updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')",
            (employee_id, skill_id, proficiency, source))

    def raise_skill(self, employee_id: int, skill_id: int, level: int) -> None:
        """A confirmed course check-in lifts a skill to the course level; it never lowers one."""
        self.conn.execute(
            "INSERT INTO employee_skills (employee_id, skill_id, proficiency, source) VALUES (?, ?, ?, 'training') "
            "ON CONFLICT (employee_id, skill_id) DO UPDATE SET "
            "confirmed_by = NULL, confirmed_at = NULL, checked_at = NULL, "
            "proficiency = MAX(proficiency, excluded.proficiency), "
            "source = 'training', updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') "
            "WHERE excluded.proficiency > proficiency",
            (employee_id, skill_id, level))

    def level(self, employee_id: int, skill_id: int) -> int:
        row = self.conn.execute("SELECT proficiency FROM employee_skills WHERE employee_id = ? AND skill_id = ?",
                                (employee_id, skill_id)).fetchone()
        return row["proficiency"] if row else 0

    def mark_checked(self, employee_id: int, skill_id: int) -> None:
        self.conn.execute("UPDATE employee_skills SET checked_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') "
                          "WHERE employee_id = ? AND skill_id = ?", (employee_id, skill_id))

    def confirm_skill(self, employee_id: int, skill_id: int, by: int) -> None:
        self.conn.execute("UPDATE employee_skills SET confirmed_by = ?, confirmed_at = strftime('%Y-%m-%dT%H:%M:%SZ', "
                          "'now') WHERE employee_id = ? AND skill_id = ?", (by, employee_id, skill_id))

    def mark_assessed(self, employee_id: int) -> None:
        self.conn.execute("UPDATE employees SET assessed_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?",
                          (employee_id,))

    def set_career_goal(self, employee_id: int, role_id: int) -> None:
        self.conn.execute("UPDATE employees SET career_goal_role_id = ? WHERE id = ?", (role_id, employee_id))

    def set_pace(self, employee_id: int, hours: int) -> None:
        self.conn.execute("UPDATE employees SET pace_hours = ? WHERE id = ?", (hours, employee_id))

    def set_active_recommendation(self, employee_id: int, recommendation_id: str) -> None:
        self.conn.execute("UPDATE employees SET active_recommendation_id = ? WHERE id = ?",
                          (recommendation_id, employee_id))


class LoginFailureRepository:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn

    def recent(self, email: str, window_seconds: int) -> list[float]:
        since = time.time() - window_seconds
        rows = self.conn.execute("SELECT attempted_at FROM login_failures WHERE email = ? AND attempted_at > ? "
                                 "ORDER BY attempted_at", (email, since))
        return [r["attempted_at"] for r in rows]

    def record(self, email: str) -> None:
        self.conn.execute("INSERT INTO login_failures (email, attempted_at) VALUES (?, ?)", (email, time.time()))

    def clear(self, email: str) -> None:
        self.conn.execute("DELETE FROM login_failures WHERE email = ?", (email,))
