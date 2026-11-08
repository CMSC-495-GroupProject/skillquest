from flask import Blueprint, jsonify

from skillquest.api.schemas import LoginBody
from skillquest.auth import current_user, login_required
from skillquest.db import get_db
from skillquest.errors import Unauthenticated, parse_json
from skillquest.repositories.employees import EmployeeRepository
from skillquest.services import accounts

bp = Blueprint("accounts", __name__)


@bp.post("/auth/login")
def login():
    body = parse_json(LoginBody)
    return jsonify(accounts.login(get_db(), body.email, body.password))


@bp.get("/me")
@login_required()
def me():
    row = EmployeeRepository(get_db()).row(current_user().id)
    if row is None:
        raise Unauthenticated("This account no longer exists.")
    return jsonify(employee_id=row["id"], name=row["name"], role=row["role"],
                   career_goal_role_id=row["career_goal_role_id"], assessed_at=row["assessed_at"])
