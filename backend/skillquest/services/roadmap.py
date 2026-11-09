"""Roadmap, progress and badges built from the employee's active recommendation set."""
import datetime as dt
import sqlite3

from skillquest.db import transaction
from skillquest.domain import Badge, ProgressResult, Roadmap, RoadmapItem
from skillquest.errors import ConflictError, NotFoundError
from skillquest.repositories.catalog import TrainingRepository
from skillquest.repositories.employees import EmployeeRepository
from skillquest.repositories.evidence import CheckinRepository
from skillquest.repositories.progress import BadgeRepository, RoadmapRepository
from skillquest.repositories.recommendations import RecommendationRepository


def milestone_for(level: int) -> str:
    return "Foundations" if level <= 2 else "Intermediate" if level == 3 else "Advanced"


class RoadmapService:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn
        self.employees = EmployeeRepository(conn)
        self.roadmap = RoadmapRepository(conn)
        self.badges = BadgeRepository(conn)

    def build_roadmap(self, employee_id: int) -> Roadmap:
        row = self.employees.row(employee_id)
        if row is None:
            raise NotFoundError("Employee not found.")
        rec_id = row["active_recommendation_id"]
        rec_row = RecommendationRepository(self.conn).row(rec_id) if rec_id else None
        if rec_row is None:
            return Roadmap(employee_id, row["career_goal_role_id"], 0.0, ())
        recs = RecommendationRepository(self.conn)
        rec = recs.to_domain(rec_row)
        skipped = set(recs.skipped(rec_id))
        courses = TrainingRepository(self.conn).by_ids([r.training_id for r in rec.recommendations])
        rows = self.roadmap.rows(employee_id)
        items = tuple(RoadmapItem(r.training_id, r.title, r.priority,
                                  rows[r.training_id]["status"] if r.training_id in rows else "not_started",
                                  milestone_for(courses[r.training_id].level), r.reason,
                                  rows[r.training_id]["updated_at"] if r.training_id in rows else None,
                                  rows[r.training_id]["completed_at"] if r.training_id in rows else None)
                      for r in rec.recommendations if r.training_id not in skipped)
        return Roadmap(employee_id, rec_row["role_id"], _progress(items), items, rec.source, rec.recommendation_id,
                       rec_row["started_at"])

    def record_progress(self, employee_id: int, training_id: int, status: str) -> ProgressResult:
        roadmap = self.build_roadmap(employee_id)
        item = next((i for i in roadmap.items if i.training_id == training_id), None)
        if item is None:
            raise NotFoundError("This course is not on your roadmap.", field="training_id")
        if item.status == "completed" and status == "in_progress":
            raise ConflictError("A completed course cannot go back to in progress.", field="status")
        earned: list[str] = []
        with transaction(self.conn):
            if item.status != status:
                self.roadmap.set_status(employee_id, training_id, status)
                if status == "completed":
                    # The employee confirms what they learned before any level goes up (services.evidence).
                    course = TrainingRepository(self.conn).get(training_id)
                    CheckinRepository(self.conn).add(employee_id, training_id, [
                        (s, to) for s, to in course.skills if to > self.employees.level(employee_id, s)])
            updated = self.build_roadmap(employee_id)
            earned = self._award(employee_id, updated)
        return ProgressResult(updated.progress_pct, tuple(earned))

    def get_badges(self, employee_id: int) -> list[Badge]:
        return [Badge(r["id"], r["name"], r["description"], r["earned_on"]) for r in self.badges.earned(employee_id)]

    def _award(self, employee_id: int, roadmap: Roadmap) -> list[str]:
        today = dt.date.today().isoformat()
        completed = self.roadmap.completed_count(employee_id)
        codes = []
        if completed >= 1:
            codes.append("first_course")
        if completed >= 5:
            codes.append("five_courses")
        milestones: dict[str, list[str]] = {}
        for i in roadmap.items:
            milestones.setdefault(i.milestone, []).append(i.status)
        if any(all(s == "completed" for s in statuses) for statuses in milestones.values()):
            codes.append("milestone")
        if roadmap.items and roadmap.progress_pct == 100.0:
            codes.append("roadmap_complete")
        return [name for code in codes if (name := self.badges.award(employee_id, code, today))]


def _progress(items: tuple[RoadmapItem, ...]) -> float:
    if not items:
        return 0.0
    return round(100 * sum(i.status == "completed" for i in items) / len(items), 1)


def roadmap_json(roadmap: Roadmap) -> dict:
    return {
        "target_role_id": roadmap.target_role_id,
        "progress_pct": roadmap.progress_pct,
        "source": roadmap.source,
        "recommendation_id": roadmap.recommendation_id,
        "started_at": roadmap.started_at,
        "updated_by_reviewer": roadmap.source == "reviewer",
        "items": [{"training_id": i.training_id, "title": i.title, "priority": i.priority, "status": i.status,
                   "milestone": i.milestone, "reason": i.reason, "updated_at": i.updated_at,
                   "completed_at": i.completed_at} for i in roadmap.items],
    }
