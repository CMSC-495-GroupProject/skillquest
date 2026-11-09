import sqlite3

import pytest
from flask import Blueprint, jsonify

from skillquest import create_app, db, errors, seed
from skillquest.domain import SkillRating
from skillquest.repositories.catalog import RoleRepository, SkillRepository, TrainingRepository
from skillquest.repositories.employees import EmployeeRepository


def test_health(client):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.get_json() == {"status": "ok"}
    assert len(resp.headers["X-Request-ID"]) == 8
    assert resp.headers["X-Content-Type-Options"] == "nosniff"


def test_migrations_are_idempotent(settings):
    conn = db.connect(settings.database)
    applied = db.migrate(conn)
    assert applied[:2] == ["001_initial.sql", "002_assessment.sql"] and applied == sorted(applied)
    assert db.migrate(conn) == []


def test_seed_counts_and_is_repeatable(conn):
    first = [tuple(r) for r in conn.execute("SELECT id, name, career_goal_role_id FROM employees ORDER BY id")]
    seed.run(conn, employees=60)
    second = [tuple(r) for r in conn.execute("SELECT id, name, career_goal_role_id FROM employees ORDER BY id")]
    assert first == second
    assert conn.execute("SELECT COUNT(*) FROM roles").fetchone()[0] == 50
    assert conn.execute("SELECT COUNT(*) FROM skills").fetchone()[0] == 30
    assert conn.execute("SELECT COUNT(*) FROM training_items").fetchone()[0] == 40


def test_one_skill_has_no_course(conn):
    covered = TrainingRepository(conn).covered_levels()
    names = SkillRepository(conn).names()
    uncovered = [names[s] for s in names if s not in covered]
    assert uncovered == [seed.UNCOVERED_SKILL]


def test_proficiency_check_constraint(conn):
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("INSERT INTO employee_skills (employee_id, skill_id, proficiency) VALUES (1, 1, 6)")


def test_repository_filters_reject_unknown_columns(conn):
    repo = EmployeeRepository(conn)
    assert all(p.manager_id == 2 for p in repo.list(manager_id=2))
    with pytest.raises(ValueError):
        repo.list(password_hash="x")


def test_replace_and_raise_skills(conn):
    repo = EmployeeRepository(conn)
    repo.replace_skills(1, [SkillRating(5, 2), SkillRating(6, 4)], "self")
    repo.raise_skill(1, 5, 4)
    repo.raise_skill(1, 6, 2)  # never lowers
    assert repo.get(1).proficiency_by_skill() == {5: 4, 6: 4}


def test_role_requirements(conn):
    reqs = RoleRepository(conn).requirements(1)
    assert reqs.title == "Junior Data Analyst"
    assert all(1 <= r.min_proficiency <= 5 for r in reqs.required_skills)
    assert RoleRepository(conn).requirements(9999) is None


def test_catalog_version_changes_with_catalog(conn):
    repo = TrainingRepository(conn)
    before = repo.catalog_version()
    conn.execute("UPDATE training_skills SET raises_to = 1 WHERE training_id = 1")
    assert repo.catalog_version() != before


def test_transaction_rolls_back(conn):
    with pytest.raises(RuntimeError), db.transaction(conn):
        conn.execute("DELETE FROM badges")
        raise RuntimeError
    assert conn.execute("SELECT COUNT(*) FROM badges").fetchone()[0] == 4


@pytest.fixture
def probe_app(settings, app):
    """The real app plus one route that exercises parse_json and the error handlers."""
    test_app = create_app(settings)
    bp = Blueprint("probe", __name__)

    class Body(errors.StrictModel):
        count: int

    @bp.post("/probe")
    def probe():
        return jsonify(count=errors.parse_json(Body).count)

    @bp.get("/boom")
    def boom():
        raise RuntimeError("secret detail")

    @bp.get("/locked")
    def locked():
        raise sqlite3.OperationalError("database is locked")

    test_app.register_blueprint(bp, url_prefix="/api")
    return test_app.test_client()


def test_error_format_for_validation(probe_app):
    resp = probe_app.post("/api/probe", json={"count": "3"})
    body = resp.get_json()["error"]
    assert resp.status_code == 400
    assert body["code"] == "VALIDATION_ERROR" and body["field"] == "count" and body["request_id"]


def test_unknown_field_rejected(probe_app):
    resp = probe_app.post("/api/probe", json={"count": 1, "extra": True})
    assert resp.status_code == 400 and resp.get_json()["error"]["field"] == "extra"


def test_wrong_content_type_and_bad_json(probe_app):
    assert probe_app.post("/api/probe", data="count=1").status_code == 415
    resp = probe_app.post("/api/probe", data="{bad", content_type="application/json")
    assert resp.status_code == 400


def test_body_over_100kb(probe_app):
    resp = probe_app.post("/api/probe", data="{" + " " * 110_000 + "}", content_type="application/json")
    assert resp.status_code == 413 and resp.get_json()["error"]["code"] == "PAYLOAD_TOO_LARGE"


def test_unexpected_error_hides_details(probe_app):
    resp = probe_app.get("/api/boom")
    assert resp.status_code == 500
    assert "secret" not in resp.get_data(as_text=True)


def test_database_busy_maps_to_503(probe_app):
    resp = probe_app.get("/api/locked")
    assert resp.status_code == 503 and resp.headers["Retry-After"] == "2"


def test_unknown_api_route_is_json_404(client):
    resp = client.get("/api/nope")
    assert resp.status_code == 404 and resp.get_json()["error"]["code"] == "NOT_FOUND"


def test_frontend_missing_message(client):
    resp = client.get("/dashboard")
    assert resp.status_code == 404 and "Frontend not built" in resp.get_json()["message"]
