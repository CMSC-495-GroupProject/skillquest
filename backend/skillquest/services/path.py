"""Starting a previewed learning path: it becomes the employee's roadmap, minus the courses they skip."""
import sqlite3

from skillquest.db import transaction
from skillquest.errors import ConflictError, NotFoundError, ValidationError
from skillquest.repositories.employees import EmployeeRepository
from skillquest.repositories.progress import RoadmapRepository
from skillquest.repositories.recommendations import RecommendationRepository


def start_path(conn: sqlite3.Connection, employee_id: int, recommendation_id: str, skipped: list[int]) -> None:
    """Skipping a course never raises a skill level; the course is only left off the roadmap.
    Progress on courses that were already on the roadmap is kept because roadmap rows are only ever added."""
    recs = RecommendationRepository(conn)
    row = recs.row(recommendation_id)
    if row is None or row["employee_id"] != employee_id:
        raise NotFoundError("Recommendation not found.")
    courses = recs.training_ids(recommendation_id)
    if not courses:
        raise ConflictError("There are no courses on this path to start.")
    skip = set(skipped)
    if skip - set(courses):
        raise ValidationError("You can only skip courses on this path.", field="skipped_training_ids")
    keep = [t for t in courses if t not in skip]
    if not keep:
        raise ValidationError("Keep at least one course on the path.", field="skipped_training_ids")
    employees = EmployeeRepository(conn)
    with transaction(conn):
        recs.start(recommendation_id, sorted(skip))
        employees.set_career_goal(employee_id, row["role_id"])
        employees.set_active_recommendation(employee_id, recommendation_id)
        RoadmapRepository(conn).ensure(employee_id, keep)
