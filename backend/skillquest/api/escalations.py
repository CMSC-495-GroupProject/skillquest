from flask import Blueprint, jsonify, request

from skillquest.api.recommendations import saved_json
from skillquest.api.schemas import EscalateBody, ResolveBody
from skillquest.auth import current_user, login_required
from skillquest.db import get_db
from skillquest.errors import ValidationError, parse_json
from skillquest.repositories.recommendations import RecommendationRepository
from skillquest.services.escalation import EscalationService

bp = Blueprint("escalations", __name__)


@bp.post("/recommendations/<recommendation_id>/escalate")
@login_required()
def escalate(recommendation_id: str):
    body = parse_json(EscalateBody)
    created = EscalationService(get_db()).create(recommendation_id, current_user().id, body.reason, body.comment)
    return jsonify(created), 201


def _int_arg(name: str, default: int, low: int, high: int) -> int:
    raw = request.args.get(name, str(default))
    if not raw.isdigit() or not low <= int(raw) <= high:
        raise ValidationError(f"{name} must be a whole number from {low} to {high}.", field=name)
    return int(raw)


@bp.get("/escalations")
@login_required("manager", "admin")
def list_escalations():
    status = request.args.get("status", "open")
    if status not in ("open", "resolved"):
        raise ValidationError("status must be open or resolved.", field="status")
    page, size = _int_arg("page", 1, 1, 10_000), _int_arg("page_size", 20, 1, 100)
    return jsonify(EscalationService(get_db()).queue(current_user(), status, page, size))


@bp.get("/escalations/<int:escalation_id>")
@login_required("manager", "admin")
def get_escalation(escalation_id: int):
    conn = get_db()
    data = EscalationService(conn).detail(current_user(), escalation_id)
    data["recommendation"] = saved_json(conn, RecommendationRepository(conn).row(data["recommendation_id"]))
    return jsonify(data)


@bp.put("/escalations/<int:escalation_id>")
@login_required("manager", "admin")
def resolve_escalation(escalation_id: int):
    body = parse_json(ResolveBody)
    return jsonify(EscalationService(get_db()).resolve(current_user(), escalation_id, body.decision,
                                                       list(body.training_ids), body.note))
