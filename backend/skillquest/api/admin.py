from flask import Blueprint, jsonify, request

from skillquest.auth import login_required
from skillquest.db import get_db
from skillquest.errors import ValidationError
from skillquest.repositories.catalog import TrainingRepository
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
    """Course list for the reviewer's replace picker."""
    items = TrainingRepository(get_db()).list()
    return jsonify(training=[{"training_id": t.id, "title": t.title, "level": t.level, "hours": t.duration_hours,
                              "provider": t.provider} for t in items])
