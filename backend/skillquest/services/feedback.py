"""Feedback on recommended courses (learning loop L1-L2). Stores events only, never free text."""
import sqlite3

from skillquest.db import transaction
from skillquest.errors import NotFoundError, ValidationError
from skillquest.repositories.progress import FeedbackRepository
from skillquest.repositories.recommendations import RecommendationRepository


def record(conn: sqlite3.Connection, recommendation_id: str, employee_id: int, training_id: int, event: str) -> None:
    recs = RecommendationRepository(conn)
    row = recs.row(recommendation_id)
    if row is None or row["employee_id"] != employee_id:
        raise NotFoundError("Recommendation not found.")
    if training_id not in recs.training_ids(recommendation_id):
        raise ValidationError("This course is not in that recommendation.", field="training_id")
    with transaction(conn):
        FeedbackRepository(conn).record(recommendation_id, employee_id, training_id, event)  # duplicates ignored
