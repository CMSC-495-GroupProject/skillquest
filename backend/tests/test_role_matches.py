"""Roles ranked by fit: skills met, skills to grow and hours to ready, without calling the model."""
import time

from skillquest.domain import SkillRating
from skillquest.repositories.employees import EmployeeRepository

MANAGER = "manager@skillquest.test"


def _ana(conn, levels: dict[int, int]) -> None:
    EmployeeRepository(conn).save_skills(1, [SkillRating(s, n) for s, n in levels.items()], "assessment", True)


def test_matches_rank_closest_roles_first(client, auth, conn, app):
    _ana(conn, {5: 3, 6: 2, 10: 3})  # SQL, Data Visualization, Excel
    app.extensions["skillquest_ranker"] = None  # the model is never needed here
    body = client.get("/api/employees/1/role-matches", headers=auth()).get_json()
    roles = body["roles"]
    assert len(roles) == 50 and body["goal_role_id"] is None
    assert [r["hours"] for r in roles] == sorted(r["hours"] for r in roles)
    analyst = next(r for r in roles if r["title"] == "Junior Data Analyst")
    assert analyst["met"] + len(analyst["gaps"]) == analyst["required"]
    assert "SQL" in analyst["met_skills"] and analyst["family"] == "Data Analyst"
    # Hours are the sum of the courses chosen to close the gaps.
    courses = {t["training_id"]: t["hours"] for t in client.get("/api/training", headers=auth()).get_json()["training"]}
    assert analyst["hours"] == sum(courses[c] for c in analyst["course_ids"])
    # A data role sits closer than an unrelated one.
    manager = next(r for r in roles if r["title"] == "Engineering Manager")
    assert roles.index(analyst) < roles.index(manager)


def test_a_role_already_met_needs_no_hours(client, auth, conn):
    reqs = client.get("/api/roles/1/requirements", headers=auth()).get_json()["required_skills"]
    _ana(conn, {r["skill_id"]: 5 for r in reqs})
    first = client.get("/api/employees/1/role-matches", headers=auth()).get_json()["roles"][0]
    assert first["hours"] == 0 and first["gaps"] == [] and first["course_ids"] == []


def test_access_and_speed(client, auth, conn):
    _ana(conn, {5: 2})
    assert client.get("/api/employees/5/role-matches", headers=auth()).status_code == 404
    assert client.get("/api/employees/1/role-matches", headers=auth(MANAGER)).status_code == 200
    h = auth()
    started = time.perf_counter()
    assert client.get("/api/employees/1/role-matches", headers=h).status_code == 200
    assert time.perf_counter() - started < 1.0  # well under 200 ms locally; generous for CI runners
