import time

import jwt
import pytest

from skillquest import create_app, seed
from tests.conftest import SECRET, login

MANAGER = "manager@skillquest.test"
ADMIN = "admin@skillquest.test"


def test_login_returns_token_and_role(client):
    body = login(client)
    assert body["role"] == "employee" and body["employee_id"] == 1 and body["expires_in"] == 3600
    assert body["token"]


def test_login_email_is_case_insensitive(client):
    login(client, "ANA@SkillQuest.test")


@pytest.mark.parametrize("payload,field", [
    ({"email": "not-an-email", "password": "longenough"}, "email"),
    ({"email": "ana@skillquest.test", "password": "short"}, "password"),
    ({"email": "ana@skillquest.test"}, "password"),
])
def test_login_validation(client, payload, field):
    resp = client.post("/api/auth/login", json=payload)
    assert resp.status_code == 400 and resp.get_json()["error"]["field"] == field


def test_wrong_password_and_unknown_email_look_the_same(client):
    wrong = client.post("/api/auth/login", json={"email": "ana@skillquest.test", "password": "wrong-password"})
    unknown = client.post("/api/auth/login", json={"email": "nobody@skillquest.test", "password": "wrong-password"})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.get_json()["error"]["message"] == unknown.get_json()["error"]["message"]
    assert wrong.get_json()["error"]["code"] == "INVALID_CREDENTIALS"


def test_five_failures_lock_the_email(client):
    for _ in range(5):
        client.post("/api/auth/login", json={"email": "ana@skillquest.test", "password": "wrong-password"})
    resp = client.post("/api/auth/login", json={"email": "ana@skillquest.test", "password": seed.DEMO_PASSWORD})
    assert resp.status_code == 429 and int(resp.headers["Retry-After"]) > 0


def test_success_clears_failures(client):
    for _ in range(4):
        client.post("/api/auth/login", json={"email": "ana@skillquest.test", "password": "wrong-password"})
    login(client)
    for _ in range(4):
        client.post("/api/auth/login", json={"email": "ana@skillquest.test", "password": "wrong-password"})
    login(client)


def test_missing_bad_and_expired_tokens(client, app):
    assert client.get("/api/me").status_code == 401
    assert client.get("/api/me", headers={"Authorization": "Bearer nonsense"}).status_code == 401
    expired = jwt.encode({"sub": "1", "role": "employee", "exp": int(time.time()) - 5}, SECRET, algorithm="HS256")
    resp = client.get("/api/me", headers={"Authorization": f"Bearer {expired}"})
    assert resp.status_code == 401 and "expired" in resp.get_json()["error"]["message"]


def test_me_for_deleted_account_is_401(client, auth, conn):
    h = auth()
    conn.execute("PRAGMA foreign_keys = OFF")
    conn.execute("DELETE FROM employees WHERE id = 1")
    assert client.get("/api/me", headers=h).status_code == 401


def test_me(client, auth):
    body = client.get("/api/me", headers=auth()).get_json()
    assert body["name"] == "Ana Lopez" and body["role"] == "employee" and body["assessed_at"] is None


def test_assessment_then_profile(client, auth):
    h = auth()
    resp = client.post("/api/employees/1/assessment", headers=h,
                       json={"answers": [{"skill_id": 5, "proficiency": 2}, {"skill_id": 6, "proficiency": 3}]})
    assert resp.status_code == 200
    profile = client.get("/api/employees/1/profile", headers=h).get_json()
    assert {s["name"]: s["proficiency"] for s in profile["skills"]} == {"SQL": 2, "Data Visualization": 3}
    assert profile["assessed_at"]


def test_put_skills_rules(client, auth):
    h = auth()
    ok = client.put("/api/employees/1/skills", headers=h, json={"skills": [{"skill_id": 1, "proficiency": 4}]})
    assert ok.status_code == 200 and ok.get_json()["skills"][0]["proficiency"] == 4
    dup = client.put("/api/employees/1/skills", headers=h,
                     json={"skills": [{"skill_id": 1, "proficiency": 4}, {"skill_id": 1, "proficiency": 2}]})
    assert dup.status_code == 409
    bad = client.put("/api/employees/1/skills", headers=h, json={"skills": [{"skill_id": 1, "proficiency": 6}]})
    assert bad.status_code == 400 and bad.get_json()["error"]["field"] == "skills.proficiency"
    unknown = client.put("/api/employees/1/skills", headers=h,
                         json={"skills": [{"skill_id": 999, "proficiency": 2}]})
    assert unknown.status_code == 400
    empty = client.put("/api/employees/1/skills", headers=h, json={"skills": []})
    assert empty.status_code == 400
    too_many = [{"skill_id": i, "proficiency": 1} for i in range(1, 32)]
    assert client.put("/api/employees/1/skills", headers=h, json={"skills": too_many}).status_code == 400


def test_employee_cannot_see_others(client, auth):
    resp = client.get("/api/employees/5/profile", headers=auth())
    assert resp.status_code == 404


def test_manager_reads_but_cannot_change_reports(client, auth):
    h = auth(MANAGER)
    assert client.get("/api/employees/1/profile", headers=h).status_code == 200
    resp = client.put("/api/employees/1/skills", headers=h, json={"skills": [{"skill_id": 1, "proficiency": 4}]})
    assert resp.status_code == 403


def test_manager_cannot_read_non_reports(client, auth, conn):
    other = conn.execute("SELECT id FROM employees WHERE manager_id IS NOT 2 AND id > 3").fetchone()["id"]
    assert client.get(f"/api/employees/{other}/profile", headers=auth(MANAGER)).status_code == 403


def test_career_goal(client, auth):
    h = auth()
    assert client.put("/api/employees/1/career-goal", headers=h, json={"role_id": 2}).get_json()[
        "career_goal_role_id"] == 2
    assert client.put("/api/employees/1/career-goal", headers=h, json={"role_id": 9999}).status_code == 404


def test_roles_skills_requirements(client, auth):
    h = auth()
    assert len(client.get("/api/roles", headers=h).get_json()["roles"]) == 50
    assert len(client.get("/api/skills", headers=h).get_json()["skills"]) == 30
    reqs = client.get("/api/roles/1/requirements", headers=h).get_json()
    assert reqs["title"] == "Junior Data Analyst" and reqs["required_skills"][0]["name"]
    assert client.get("/api/roles/9999/requirements", headers=h).status_code == 404


def test_per_user_rate_limit(settings, app):
    from dataclasses import replace
    app = create_app(replace(settings, rate_limit_per_minute=3))
    client = app.test_client()
    h = {"Authorization": f"Bearer {login(client)['token']}"}
    codes = [client.get("/api/me", headers=h).status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]
