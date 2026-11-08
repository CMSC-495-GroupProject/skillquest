from flask import Blueprint, jsonify

from skillquest.auth import login_required
from skillquest.db import get_db
from skillquest.errors import NotFoundError
from skillquest.repositories.catalog import RoleRepository, SkillRepository

bp = Blueprint("catalog", __name__)


@bp.get("/skills")
@login_required()
def skills():
    return jsonify(skills=SkillRepository(get_db()).all())


@bp.get("/roles")
@login_required()
def roles():
    return jsonify(roles=RoleRepository(get_db()).all())


@bp.get("/roles/<int:role_id>/requirements")
@login_required()
def requirements(role_id: int):
    conn = get_db()
    reqs = RoleRepository(conn).requirements(role_id)
    if reqs is None:
        raise NotFoundError("Role not found.")
    names = SkillRepository(conn).names()
    return jsonify(role_id=reqs.role_id, title=reqs.title, required_skills=[
        {"skill_id": r.skill_id, "name": names[r.skill_id], "min_proficiency": r.min_proficiency,
         "importance": r.importance} for r in reqs.required_skills])
