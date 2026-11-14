from flask import Blueprint, jsonify

from skillquest.api.schemas import (
    CheckinBody,
    ConfirmationDecisionBody,
    ConfirmationRequestBody,
    ConfirmationResponseBody,
    QuickCheckBody,
)
from skillquest.auth import current_user, ensure_can_read, ensure_is_self, login_required
from skillquest.db import get_db
from skillquest.errors import parse_json
from skillquest.repositories.employees import EmployeeRepository
from skillquest.services.evidence import EvidenceService
from skillquest.services.quickcheck import QuickCheckService

bp = Blueprint("evidence", __name__)


def _employee(employee_id: int):
    return EmployeeRepository(get_db()).row(employee_id)


@bp.get("/employees/<int:employee_id>/checkins")
@login_required()
def get_checkins(employee_id: int):
    ensure_can_read(_employee(employee_id))
    return jsonify(checkins=EvidenceService(get_db()).pending_checkins(employee_id))


@bp.post("/employees/<int:employee_id>/checkins/<int:training_id>")
@login_required()
def answer_checkin(employee_id: int, training_id: int):
    ensure_is_self(_employee(employee_id))
    body = parse_json(CheckinBody)
    return jsonify(EvidenceService(get_db()).answer_checkin(employee_id, training_id, body.answer == "yes"))


@bp.get("/employees/<int:employee_id>/confirmations")
@login_required()
def get_my_confirmations(employee_id: int):
    ensure_can_read(_employee(employee_id))
    return jsonify(confirmations=EvidenceService(get_db()).mine(employee_id))


@bp.post("/employees/<int:employee_id>/confirmations")
@login_required()
def request_confirmations(employee_id: int):
    ensure_is_self(_employee(employee_id))
    body = parse_json(ConfirmationRequestBody)
    created = EvidenceService(get_db()).request(employee_id, list(dict.fromkeys(body.skill_ids)))
    return jsonify(confirmations=created), 201


@bp.post("/employees/<int:employee_id>/confirmations/<int:confirmation_id>")
@login_required()
def respond_to_suggestion(employee_id: int, confirmation_id: int):
    ensure_is_self(_employee(employee_id))
    body = parse_json(ConfirmationResponseBody)
    return jsonify(EvidenceService(get_db()).respond(employee_id, confirmation_id, body.accept))


@bp.get("/employees/<int:employee_id>/quick-checks")
@login_required()
def quick_check_history(employee_id: int):
    ensure_can_read(_employee(employee_id))
    return jsonify(checks=QuickCheckService(get_db()).history(employee_id))


@bp.get("/employees/<int:employee_id>/quick-checks/<int:skill_id>")
@login_required()
def get_quick_check(employee_id: int, skill_id: int):
    ensure_is_self(_employee(employee_id))
    return jsonify(QuickCheckService(get_db()).questions(employee_id, skill_id))


@bp.post("/employees/<int:employee_id>/quick-checks/<int:skill_id>")
@login_required()
def submit_quick_check(employee_id: int, skill_id: int):
    ensure_is_self(_employee(employee_id))
    body = parse_json(QuickCheckBody)
    answers = {a.question_id: a.choice for a in body.answers}
    return jsonify(QuickCheckService(get_db()).submit(employee_id, skill_id, answers))


@bp.get("/confirmations")
@login_required("manager", "admin")
def confirmation_queue():
    return jsonify(confirmations=EvidenceService(get_db()).queue(current_user()))


@bp.put("/confirmations/<int:confirmation_id>")
@login_required("manager", "admin")
def decide_confirmation(confirmation_id: int):
    body = parse_json(ConfirmationDecisionBody)
    service = EvidenceService(get_db())
    return jsonify(service.decide(current_user(), confirmation_id, body.decision, body.level, body.note))
