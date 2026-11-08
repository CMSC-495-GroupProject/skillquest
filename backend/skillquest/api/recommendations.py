from flask import Blueprint, jsonify

from skillquest.api.schemas import FeedbackBody, RecommendationBody
from skillquest.auth import current_user, ensure_can_read, login_required
from skillquest.db import get_db
from skillquest.errors import NotFoundError, parse_json
from skillquest.repositories.catalog import SkillRepository
from skillquest.repositories.employees import EmployeeRepository
from skillquest.repositories.recommendations import RecommendationRepository
from skillquest.services import feedback
from skillquest.services.recommendations import RecommendationService, ranker_for_app, to_json

bp = Blueprint("recommendations", __name__)


@bp.post("/recommendations")
@login_required()
def create():
    body = parse_json(RecommendationBody)
    if body.employee_id != current_user().id:
        raise NotFoundError("Employee not found.", field="employee_id")
    conn = get_db()
    result = RecommendationService(conn, ranker_for_app()).recommend(body.employee_id, body.target_role_id)
    return jsonify(to_json(result, SkillRepository(conn).names()))


@bp.get("/recommendations/<recommendation_id>")
@login_required()
def get(recommendation_id: str):
    conn = get_db()
    row = RecommendationRepository(conn).row(recommendation_id)
    if row is None:
        raise NotFoundError("Recommendation not found.")
    ensure_can_read(EmployeeRepository(conn).row(row["employee_id"]))
    return jsonify(to_json(RecommendationRepository(conn).to_domain(row), SkillRepository(conn).names()))


@bp.post("/recommendations/<recommendation_id>/feedback")
@login_required()
def post_feedback(recommendation_id: str):
    body = parse_json(FeedbackBody)
    feedback.record(get_db(), recommendation_id, current_user().id, body.training_id, body.event)
    return jsonify(accepted=True), 202
