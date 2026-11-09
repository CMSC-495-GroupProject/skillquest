from flask import Blueprint, jsonify

from skillquest.api.schemas import AssessmentBody, CareerGoalBody, PaceBody, ProgressBody, SkillsBody
from skillquest.auth import ensure_can_read, ensure_is_self, login_required
from skillquest.db import get_db
from skillquest.errors import parse_json
from skillquest.repositories.employees import EmployeeRepository
from skillquest.services.matches import role_matches
from skillquest.services.profile import ProfileService
from skillquest.services.roadmap import RoadmapService, roadmap_json

bp = Blueprint("employees", __name__)


def _employee(employee_id: int):
    return EmployeeRepository(get_db()).row(employee_id)


@bp.get("/employees/<int:employee_id>/profile")
@login_required()
def get_profile(employee_id: int):
    ensure_can_read(_employee(employee_id))
    return jsonify(ProfileService(get_db()).get_profile(employee_id))


@bp.put("/employees/<int:employee_id>/skills")
@login_required()
def put_skills(employee_id: int):
    ensure_is_self(_employee(employee_id))
    body = parse_json(SkillsBody)
    return jsonify(ProfileService(get_db()).update_skills(employee_id, [s.rating() for s in body.skills]))


@bp.post("/employees/<int:employee_id>/assessment")
@login_required()
def post_assessment(employee_id: int):
    ensure_is_self(_employee(employee_id))
    body = parse_json(AssessmentBody)
    return jsonify(ProfileService(get_db()).record_assessment(employee_id, [a.rating() for a in body.answers]))


@bp.put("/employees/<int:employee_id>/career-goal")
@login_required()
def put_career_goal(employee_id: int):
    ensure_is_self(_employee(employee_id))
    body = parse_json(CareerGoalBody)
    return jsonify(ProfileService(get_db()).set_career_goal(employee_id, body.role_id))


@bp.put("/employees/<int:employee_id>/pace")
@login_required()
def put_pace(employee_id: int):
    ensure_is_self(_employee(employee_id))
    body = parse_json(PaceBody)
    return jsonify(ProfileService(get_db()).set_pace(employee_id, body.hours_per_week))


@bp.get("/employees/<int:employee_id>/role-matches")
@login_required()
def get_role_matches(employee_id: int):
    ensure_can_read(_employee(employee_id))
    return jsonify(role_matches(get_db(), employee_id))


@bp.get("/employees/<int:employee_id>/roadmap")
@login_required()
def get_roadmap(employee_id: int):
    ensure_can_read(_employee(employee_id))
    return jsonify(roadmap_json(RoadmapService(get_db()).build_roadmap(employee_id)))


@bp.post("/employees/<int:employee_id>/progress")
@login_required()
def post_progress(employee_id: int):
    ensure_is_self(_employee(employee_id))
    body = parse_json(ProgressBody)
    result = RoadmapService(get_db()).record_progress(employee_id, body.training_id, body.status)
    return jsonify(progress_pct=result.progress_pct, badges_earned=list(result.badges_earned))


@bp.get("/employees/<int:employee_id>/badges")
@login_required()
def get_badges(employee_id: int):
    ensure_can_read(_employee(employee_id))
    return jsonify(badges=[{"badge_id": b.badge_id, "name": b.name, "description": b.description,
                            "earned_on": b.earned_on} for b in RoadmapService(get_db()).get_badges(employee_id)])
