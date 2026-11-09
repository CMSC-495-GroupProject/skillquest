"""Keeping skill levels honest: course check-ins and manager confirmations."""
import sqlite3

from skillquest.auth import User
from skillquest.db import transaction
from skillquest.errors import ConflictError, Forbidden, NotFoundError, ValidationError
from skillquest.repositories.employees import EmployeeRepository
from skillquest.repositories.evidence import CheckinRepository, ConfirmationRepository
from skillquest.services.profile import ProfileService


def _json(row) -> dict:
    return {"confirmation_id": row["id"], "employee_id": row["employee_id"], "employee_name": row["employee_name"],
            "skill_id": row["skill_id"], "skill_name": row["skill_name"], "level": row["level"],
            "statement": row["statement"], "status": row["status"], "suggested_level": row["suggested_level"],
            "note": row["note"], "created_at": row["created_at"], "resolved_at": row["resolved_at"]}


class EvidenceService:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn
        self.employees = EmployeeRepository(conn)
        self.checkins = CheckinRepository(conn)
        self.confirmations = ConfirmationRepository(conn)

    # ---- course check-ins ----

    def pending_checkins(self, employee_id: int) -> list[dict]:
        """One entry per finished course, with the level each of its skills would reach and what that level means."""
        courses: dict[int, dict] = {}
        for r in self.checkins.pending(employee_id):
            entry = courses.setdefault(r["training_id"], {"training_id": r["training_id"], "title": r["title"],
                                                          "skills": []})
            entry["skills"].append({"skill_id": r["skill_id"], "name": r["name"], "current": r["current"],
                                    "level": r["level"], "statement": r["statement"]})
        return list(courses.values())

    def answer_checkin(self, employee_id: int, training_id: int, yes: bool) -> dict:
        rows = self.checkins.for_course(employee_id, training_id)
        if not rows:
            raise NotFoundError("There is no check-in for this course.")
        with transaction(self.conn):
            if yes:
                for r in rows:
                    self.employees.raise_skill(employee_id, r["skill_id"], r["level"])
            self.checkins.clear(employee_id, training_id)
        return ProfileService(self.conn).get_profile(employee_id)

    # ---- manager confirmations ----

    def request(self, employee_id: int, skill_ids: list[int]) -> list[dict]:
        if self.employees.row(employee_id)["manager_id"] is None:
            raise ConflictError("You do not have a manager to confirm your levels.")
        levels = {s: self.employees.level(employee_id, s) for s in skill_ids}
        if any(lvl == 0 for lvl in levels.values()):
            raise ValidationError("Rate a skill before asking to have it confirmed.", field="skill_ids")
        with transaction(self.conn):
            for skill_id, level in levels.items():
                self.confirmations.request(employee_id, skill_id, level)
        return self.mine(employee_id)

    def mine(self, employee_id: int) -> list[dict]:
        return [_json(r) for r in self.confirmations.pending_for(employee_id)]

    def queue(self, user: User) -> list[dict]:
        return [_json(r) for r in self.confirmations.open_queue(None if user.role == "admin" else user.id)]

    def decide(self, user: User, confirmation_id: int, decision: str, level: int | None, note: str | None) -> dict:
        row = self._visible(user, confirmation_id)
        if row["status"] != "open":
            raise ConflictError("This request has already been answered.")
        employee_id, skill_id = row["employee_id"], row["skill_id"]
        if decision == "confirm":
            if self.employees.level(employee_id, skill_id) != row["level"]:
                raise ConflictError("The level changed after the request was sent. Ask them to send it again.")
            with transaction(self.conn):
                if not self.confirmations.resolve(confirmation_id, "open", "confirmed", user.id, note=note):
                    raise ConflictError("This request has already been answered.")
                self.employees.confirm_skill(employee_id, skill_id, user.id)
        else:
            if level is None or level == row["level"]:
                raise ValidationError("Suggest a level different from theirs.", field="level")
            with transaction(self.conn):
                if not self.confirmations.resolve(confirmation_id, "open", "suggested", user.id, level, note):
                    raise ConflictError("This request has already been answered.")
        return _json(self.confirmations.get(confirmation_id))

    def respond(self, employee_id: int, confirmation_id: int, accept: bool) -> dict:
        """The employee accepts their manager's suggested level (it then counts as confirmed) or keeps their own."""
        row = self.confirmations.get(confirmation_id)
        if row is None or row["employee_id"] != employee_id:
            raise NotFoundError("Request not found.")
        if row["status"] != "suggested":
            raise ConflictError("There is no suggested level to answer.")
        with transaction(self.conn):
            if not self.confirmations.resolve(confirmation_id, "suggested", "accepted" if accept else "declined", None):
                raise ConflictError("There is no suggested level to answer.")
            if accept:
                self.employees.upsert_skill(employee_id, row["skill_id"], row["suggested_level"], "self")
                self.employees.confirm_skill(employee_id, row["skill_id"], self.confirmations.resolver(confirmation_id))
        return ProfileService(self.conn).get_profile(employee_id)

    def _visible(self, user: User, confirmation_id: int):
        row = self.confirmations.get(confirmation_id)
        if row is None:
            raise NotFoundError("Request not found.")
        if user.role != "admin" and self.employees.row(row["employee_id"])["manager_id"] != user.id:
            raise Forbidden("Only the employee's manager or an admin can answer this.")
        return row
