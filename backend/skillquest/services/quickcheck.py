"""Optional quick check: three questions around the level someone gave themselves.

A pass marks the level as checked. A check never lowers a level by itself: if the answers point lower, the person is
offered a course and decides. Only the outcome is stored, never the answers.
"""
import json
import sqlite3

from skillquest.db import transaction
from skillquest.errors import NotFoundError, ValidationError
from skillquest.repositories.catalog import TrainingRepository
from skillquest.repositories.employees import EmployeeRepository
from skillquest.repositories.evidence import QuickCheckRepository

HISTORY_LIMIT = 50


def levels_for(claimed: int) -> list[int]:
    """One level below, at and above the claim, kept within 1 to 5: 1 -> [1, 2, 3], 5 -> [3, 4, 5]."""
    low = min(max(claimed - 1, 1), 3)
    return [low, low + 1, low + 2]


class QuickCheckService:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn
        self.employees = EmployeeRepository(conn)

    def _setup(self, employee_id: int, skill_id: int) -> tuple[int, list[sqlite3.Row]]:
        claimed = self.employees.level(employee_id, skill_id)
        if not claimed:
            raise ValidationError("Rate this skill on your profile before checking it.", field="skill_id")
        levels = levels_for(claimed)
        marks = ",".join("?" * len(levels))
        rows = self.conn.execute(f"SELECT * FROM check_questions WHERE skill_id = ? AND level IN ({marks}) "  # noqa: S608
                                 "ORDER BY level", (skill_id, *levels)).fetchall()
        if len(rows) != len(levels):
            raise NotFoundError("There is no quick check for this skill yet.")
        return claimed, rows

    def history(self, employee_id: int) -> list[dict]:
        """Past outcomes, newest first, capped at HISTORY_LIMIT."""
        return [dict(r) for r in QuickCheckRepository(self.conn).history(employee_id, HISTORY_LIMIT)]

    def questions(self, employee_id: int, skill_id: int) -> dict:
        claimed, rows = self._setup(employee_id, skill_id)
        name = self.conn.execute("SELECT name FROM skills WHERE id = ?", (skill_id,)).fetchone()["name"]
        return {"skill_id": skill_id, "name": name, "claimed_level": claimed,
                "questions": [{"question_id": r["id"], "level": r["level"], "prompt": r["prompt"],
                               "snippet": r["snippet"], "options": json.loads(r["options_json"]),
                               "code": bool(r["code"])} for r in rows]}

    def submit(self, employee_id: int, skill_id: int, answers: dict[int, int]) -> dict:
        claimed, rows = self._setup(employee_id, skill_id)
        if set(answers) != {r["id"] for r in rows}:
            raise ValidationError("Answer each question in this check once.", field="answers")
        right = {r["level"]: answers[r["id"]] == r["answer"] for r in rows}
        passed = all(ok for lvl, ok in right.items() if lvl <= claimed)
        result = "lower" if not passed else "higher" if any(ok for lvl, ok in right.items() if lvl > claimed) \
            else "matched"
        with transaction(self.conn):
            self.conn.execute("INSERT INTO check_results (employee_id, skill_id, claimed_level, result) "
                              "VALUES (?, ?, ?, ?)", (employee_id, skill_id, claimed, result))
            if passed:
                self.employees.mark_checked(employee_id, skill_id)
        out = {"skill_id": skill_id, "claimed_level": claimed, "result": result,
               "correct": sum(right.values()), "total": len(rows), "course": None}
        if not passed:
            # The course that teaches the claimed level with the least time, as a suggestion only.
            courses = [c for c in TrainingRepository(self.conn).teaching([skill_id])
                       if c.raises().get(skill_id, 0) >= claimed]
            best = min(courses, key=lambda c: (c.duration_hours, c.level, c.id), default=None)
            if best:
                out["course"] = {"training_id": best.id, "title": best.title, "hours": best.duration_hours}
        return out
