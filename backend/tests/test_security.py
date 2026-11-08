import logging

from skillquest import seed
from skillquest.ai.llm import FakeRanker

SECRETS = ("ana@skillquest.test", seed.DEMO_PASSWORD, "wrong-password", "Ana Lopez", "use SQL daily")


def test_logs_hold_no_personal_data_or_tokens(client, app, auth, caplog):
    caplog.set_level(logging.DEBUG)
    client.post("/api/auth/login", json={"email": "ana@skillquest.test", "password": "wrong-password"})
    h = auth()
    token = h["Authorization"].split()[1]
    client.post("/api/employees/1/assessment", headers=h,
                json={"answers": [{"skill_id": 5, "proficiency": 1}, {"skill_id": 6, "proficiency": 2}]})
    app.extensions["skillquest_ranker"] = FakeRanker("error")  # forces the fallback warning path
    rec = client.post("/api/recommendations", headers=h, json={"employee_id": 1, "target_role_id": 2}).get_json()
    assert rec["source"] == "rule_based"
    client.post(f"/api/recommendations/{rec['recommendation_id']}/escalate", headers=h,
                json={"reason": "employee_request", "comment": "I use SQL daily"})
    logged = "\n".join(r.getMessage() for r in caplog.records)
    assert "rule-based ranking" in logged
    for secret in (*SECRETS, token):
        assert secret not in logged


def test_security_headers_on_every_response(client):
    for path in ("/api/health", "/api/nope", "/"):
        resp = client.get(path)
        assert resp.headers["X-Frame-Options"] == "DENY"
        assert resp.headers["X-Content-Type-Options"] == "nosniff"
        assert "default-src 'self'" in resp.headers["Content-Security-Policy"]


def test_no_cross_origin_access_granted(client):
    resp = client.get("/api/health", headers={"Origin": "https://evil.example"})
    assert "Access-Control-Allow-Origin" not in resp.headers


def test_token_for_deleted_or_tampered_role_is_rejected(client, auth):
    h = auth()
    header, payload, sig = h["Authorization"].split()[1].split(".")
    tampered = f"{header}.{payload[:-2]}AA.{sig}"
    assert client.get("/api/me", headers={"Authorization": f"Bearer {tampered}"}).status_code == 401


def test_sql_injection_attempt_is_just_bad_input(client, auth):
    h = auth()
    resp = client.post("/api/auth/login", json={"email": "x' OR '1'='1@a.io", "password": "longenough"})
    assert resp.status_code in (400, 401)  # rejected as invalid input or failed login, never an error
    assert client.get("/api/roles/1%20OR%201=1/requirements", headers=h).status_code == 404
