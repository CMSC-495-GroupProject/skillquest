from flask import Blueprint, jsonify, request

from skillquest.auth import login_required
from skillquest.db import get_db
from skillquest.errors import ValidationError
from skillquest.repositories.catalog import SkillRepository, TrainingRepository
from skillquest.repositories.recommendations import AuditLog, PromptRepository
from skillquest.services.imports import import_csv

bp = Blueprint("admin", __name__)


@bp.post("/admin/import")
@login_required("admin")
def import_file():
    upload = request.files.get("file")
    if upload is None:
        raise ValidationError("Attach a CSV file.", field="file")
    kind = request.form.get("type", "")
    data = upload.read()
    return jsonify(import_csv(get_db(), kind, upload.filename or "", upload.mimetype or "", data))


@bp.get("/admin/prompts")
@login_required("admin")
def prompts():
    return jsonify(versions=PromptRepository(get_db()).all())


@bp.get("/admin/audit")
@login_required("admin")
def audit():
    return jsonify(summary=AuditLog(get_db()).summary())


@bp.get("/training")
@login_required()
def training_catalog():
    """Course catalog with the skills each course teaches and how many people have it on their roadmap."""
    conn = get_db()
    names = SkillRepository(conn).names()
    items = TrainingRepository(conn).list()
    learners = {r["training_id"]: r["n"] for r in conn.execute(
        "SELECT training_id, COUNT(*) AS n FROM roadmap_items GROUP BY training_id")}
    return jsonify(training=[{"training_id": t.id, "title": t.title, "level": t.level, "hours": t.duration_hours,
                              "provider": t.provider, "description": t.description, "learners": learners.get(t.id, 0),
                              "skills": [{"skill_id": s, "name": names[s], "raises_to": to} for s, to in t.skills]}
                             for t in items])


@bp.get("/badges")
@login_required()
def badge_catalog():
    """Every badge and how to earn it, so locked badges can be shown."""
    rows = get_db().execute("SELECT id, code, name, description FROM badges ORDER BY id").fetchall()
    return jsonify(badges=[{"badge_id": r["id"], "code": r["code"], "name": r["name"],
                            "description": r["description"]} for r in rows])
