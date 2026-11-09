"""Escalation to a manager or HR reviewer (design spec section 1.3, E1-E4)."""
import json
import sqlite3
import uuid

from skillquest.auth import User
from skillquest.db import transaction
from skillquest.domain import Recommendation, RecommendationSet
from skillquest.errors import ConflictError, Forbidden, NotFoundError, ValidationError
from skillquest.repositories.catalog import TrainingRepository
from skillquest.repositories.employees import EmployeeRepository
from skillquest.repositories.progress import EscalationRepository, RoadmapRepository
from skillquest.repositories.recommendations import RecommendationRepository
from skillquest.services.path import start_path

REVIEWER_REASON = "Selected by your reviewer."


def _json(row) -> dict:
    out = {"escalation_id": row["id"], "recommendation_id": row["recommendation_id"],
           "employee_id": row["employee_id"], "reason": row["reason"], "comment": row["comment"],
           "status": row["status"], "decision": row["decision"], "training_ids": json.loads(row["training_ids_json"]),
           "note": row["note"], "resolved_by": row["resolved_by"], "created_at": row["created_at"],
           "resolved_at": row["resolved_at"]}
    if "employee_name" in row.keys():
        out["employee_name"] = row["employee_name"]
    return out


class EscalationService:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn
        self.repo = EscalationRepository(conn)

    def create(self, recommendation_id: str, employee_id: int, reason: str, comment: str | None) -> dict:
        rec = RecommendationRepository(self.conn).row(recommendation_id)
        if rec is None or rec["employee_id"] != employee_id:
            raise NotFoundError("Recommendation not found.")
        try:
            with transaction(self.conn):
                row = self.repo.create(recommendation_id, employee_id, reason, comment)
        except sqlite3.IntegrityError:
            raise ConflictError("A review is already open for this recommendation.") from None
        return {"escalation_id": row["id"], "status": row["status"], "created_at": row["created_at"]}

    def queue(self, user: User, status: str, page: int, page_size: int) -> dict:
        total, rows = self.repo.page(status, None if user.role == "admin" else user.id, page, page_size)
        return {"page": page, "page_size": page_size, "total": total, "items": [_json(r) for r in rows]}

    def detail(self, user: User, escalation_id: int) -> dict:
        """The escalation with the employee's gaps next to the AI suggestions (E3)."""
        row = self._visible(user, escalation_id)
        rec_repo = RecommendationRepository(self.conn)
        rec = rec_repo.to_domain(rec_repo.row(row["recommendation_id"]))
        out = _json(row)
        out["employee_name"] = EmployeeRepository(self.conn).row(row["employee_id"])["name"]
        out["recommendation"] = rec
        return out

    def resolve(self, user: User, escalation_id: int, decision: str, training_ids: list[int],
                note: str | None) -> dict:
        row = self._visible(user, escalation_id)
        if row["status"] == "resolved":
            raise ConflictError("This review is already resolved.")
        rec_repo = RecommendationRepository(self.conn)
        if decision == "approve":
            training_ids = rec_repo.training_ids(row["recommendation_id"])
        else:
            if not training_ids:
                raise ValidationError("Choose at least one course.", field="training_ids")
            if len(training_ids) != len(set(training_ids)):
                raise ValidationError("Each course can appear only once.", field="training_ids")
            if set(training_ids) - TrainingRepository(self.conn).exists(training_ids):
                raise ValidationError("Unknown training_id.", field="training_ids")
        with transaction(self.conn):
            if not self.repo.resolve(escalation_id, user.id, decision, training_ids, note):
                raise ConflictError("This review is already resolved.")
            if decision == "replace":
                self._replace_roadmap(row, training_ids, note)
            elif self._active(row["employee_id"]) != row["recommendation_id"]:
                # Approving a path the employee asked about before starting it makes it their roadmap.
                start_path(self.conn, row["employee_id"], row["recommendation_id"],
                           rec_repo.skipped(row["recommendation_id"]))
        resolved = self.repo.get(escalation_id)
        return {"escalation_id": resolved["id"], "status": resolved["status"], "resolved_by": resolved["resolved_by"],
                "resolved_at": resolved["resolved_at"], "training_ids": json.loads(resolved["training_ids_json"])}

    def _replace_roadmap(self, escalation, training_ids: list[int], note: str | None) -> None:
        """The reviewer's list becomes a new recommendation set (source reviewer) and the employee's roadmap."""
        rec_repo = RecommendationRepository(self.conn)
        original_row = rec_repo.row(escalation["recommendation_id"])
        original = rec_repo.to_domain(original_row)
        courses = TrainingRepository(self.conn).by_ids(training_ids)
        first = (note or REVIEWER_REASON)[:200]
        replacement = RecommendationSet(
            str(uuid.uuid4()), "reviewer", None, None, False, original.gaps,
            tuple(Recommendation(t, courses[t].title, i, first if i == 1 else REVIEWER_REASON)
                  for i, t in enumerate(training_ids, start=1)),
            "Your reviewer updated this roadmap.")
        employee_id = escalation["employee_id"]
        rec_repo.save(employee_id, original_row["role_id"], replacement)
        rec_repo.start(replacement.recommendation_id, [])
        EmployeeRepository(self.conn).set_active_recommendation(employee_id, replacement.recommendation_id)
        RoadmapRepository(self.conn).ensure(employee_id, training_ids)

    def _active(self, employee_id: int) -> str | None:
        return EmployeeRepository(self.conn).row(employee_id)["active_recommendation_id"]

    def _visible(self, user: User, escalation_id: int):
        row = self.repo.get(escalation_id)
        if row is None:
            raise NotFoundError("Review not found.")
        if user.role == "admin":
            return row
        employee = EmployeeRepository(self.conn).row(row["employee_id"])
        if employee["manager_id"] != user.id:
            raise Forbidden("Only the employee's manager or an admin can review this.")
        return row
