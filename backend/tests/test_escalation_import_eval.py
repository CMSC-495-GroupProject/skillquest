import io

import pytest

from skillquest.ai import evaluation
from skillquest.ai.llm import FakeRanker
from skillquest.repositories.recommendations import PromptRepository

MANAGER = "manager@skillquest.test"
ADMIN = "admin@skillquest.test"


@pytest.fixture
def rec(client, auth):
    h = auth()
    client.post("/api/employees/1/assessment", headers=h,
                json={"answers": [{"skill_id": 5, "proficiency": 1}, {"skill_id": 6, "proficiency": 2}]})
    body = client.post("/api/recommendations", headers=h, json={"employee_id": 1, "target_role_id": 2}).get_json()
    return h, body


def _escalate(client, h, rec_id, **extra):
    payload = {"reason": "employee_request", "comment": "I <b>already</b> use SQL daily"} | extra
    return client.post(f"/api/recommendations/{rec_id}/escalate", headers=h, json=payload)


def test_escalation_flow_replace_rebuilds_roadmap(client, auth, rec, conn):
    h, body = rec
    created = _escalate(client, h, body["recommendation_id"])
    assert created.status_code == 201 and created.get_json()["status"] == "open"
    eid = created.get_json()["escalation_id"]
    assert conn.execute("SELECT comment FROM escalations").fetchone()[0] == "I already use SQL daily"

    m = auth(MANAGER)
    queue = client.get("/api/escalations?status=open", headers=m).get_json()
    assert queue["total"] == 1 and queue["items"][0]["employee_name"] == "Ana Lopez"
    detail = client.get(f"/api/escalations/{eid}", headers=m).get_json()
    assert detail["recommendation"]["gaps"] and detail["recommendation"]["recommendations"]

    resolved = client.put(f"/api/escalations/{eid}", headers=m,
                          json={"decision": "replace", "training_ids": [26, 1], "note": "Start with statistics"})
    assert resolved.status_code == 200
    assert resolved.get_json()["status"] == "resolved" and resolved.get_json()["training_ids"] == [26, 1]

    roadmap = client.get("/api/employees/1/roadmap", headers=h).get_json()
    assert [i["training_id"] for i in roadmap["items"]] == [26, 1]
    assert roadmap["updated_by_reviewer"] and roadmap["items"][0]["reason"] == "Start with statistics"
    again = client.put(f"/api/escalations/{eid}", headers=m, json={"decision": "approve"})
    assert again.status_code == 409
    assert client.get("/api/escalations?status=resolved", headers=m).get_json()["total"] == 1


def test_approve_keeps_ai_list(client, auth, rec):
    h, body = rec
    eid = _escalate(client, h, body["recommendation_id"]).get_json()["escalation_id"]
    resp = client.put(f"/api/escalations/{eid}", headers=auth(MANAGER), json={"decision": "approve"})
    assert resp.get_json()["training_ids"] == [r["training_id"] for r in body["recommendations"]]
    assert not client.get("/api/employees/1/roadmap", headers=h).get_json()["updated_by_reviewer"]


def test_only_one_open_escalation(client, rec):
    h, body = rec
    assert _escalate(client, h, body["recommendation_id"]).status_code == 201
    assert _escalate(client, h, body["recommendation_id"]).status_code == 409


def test_escalation_validation_and_access(client, auth, rec, conn):
    h, body = rec
    rid = body["recommendation_id"]
    assert _escalate(client, h, rid, reason="bored").status_code == 400
    assert _escalate(client, h, rid, comment="x" * 501).status_code == 400
    assert _escalate(client, auth(MANAGER), rid).status_code == 404
    assert client.get("/api/escalations", headers=h).status_code == 403
    eid = _escalate(client, h, rid).get_json()["escalation_id"]
    other_manager = conn.execute("SELECT email FROM employees WHERE role = 'manager' AND id > 3 "
                                 "AND id NOT IN (SELECT manager_id FROM employees WHERE id = 1)").fetchone()[0]
    conn.execute("UPDATE employees SET password_hash = (SELECT password_hash FROM employees WHERE id = 2) "
                 "WHERE email = ?", (other_manager,))
    om = auth(other_manager)
    assert client.get("/api/escalations", headers=om).get_json()["total"] == 0
    assert client.put(f"/api/escalations/{eid}", headers=om, json={"decision": "approve"}).status_code == 403
    admin = auth(ADMIN)
    assert client.get("/api/escalations", headers=admin).get_json()["total"] == 1
    bad = client.put(f"/api/escalations/{eid}", headers=admin, json={"decision": "replace", "training_ids": []})
    assert bad.status_code == 400
    assert client.put(f"/api/escalations/{eid}", headers=admin,
                      json={"decision": "replace", "training_ids": [1, 1]}).status_code == 400
    assert client.put(f"/api/escalations/{eid}", headers=admin,
                      json={"decision": "replace", "training_ids": [999]}).status_code == 400
    assert client.get("/api/escalations?page_size=500", headers=admin).status_code == 400
    assert client.get("/api/escalations?status=maybe", headers=admin).status_code == 400
    assert client.get("/api/escalations/99999", headers=admin).status_code == 404


# ---------- CSV import ----------

def _upload(client, h, content: bytes, kind="skills", name="data.csv", mimetype="text/csv"):
    return client.post("/api/admin/import", headers=h, content_type="multipart/form-data",
                       data={"type": kind, "file": (io.BytesIO(content), name, mimetype)})


def test_import_skills_partial(client, auth, conn):
    csv = b"employee_id,skill_id,proficiency\n1,5,4\n1,6,9\n99999,5,2\n1,5,3\n1,abc,2\n4,30,2\n"
    resp = _upload(client, auth(ADMIN), csv)
    body = resp.get_json()
    assert resp.status_code == 200 and body["rows_imported"] == 2 and body["rows_rejected"] == 4
    assert [e["row"] for e in body["errors"]] == [3, 4, 5, 6]
    assert conn.execute("SELECT proficiency FROM employee_skills WHERE employee_id = 1 AND skill_id = 5"
                        ).fetchone()[0] == 4


def test_import_requirements(client, auth, conn):
    resp = _upload(client, auth(ADMIN), b"role_id,skill_id,min_proficiency\n1,30,2\n", kind="requirements")
    assert resp.get_json()["rows_imported"] == 1
    assert conn.execute("SELECT min_proficiency FROM role_requirements WHERE role_id = 1 AND skill_id = 30"
                        ).fetchone()[0] == 2


def test_import_rejections(client, auth):
    a = auth(ADMIN)
    missing = _upload(client, a, b"employee_id,skill_id\n1,5\n")
    assert missing.status_code == 400 and "Nothing was imported" in missing.get_json()["error"]["message"]
    assert _upload(client, a, b"x", name="data.xlsx", mimetype="application/octet-stream").status_code == 415
    assert _upload(client, a, b"\xff\xfe\x00bad", name="data.csv").status_code == 415
    assert _upload(client, a, b"employee_id,skill_id,proficiency\n", kind="people").status_code == 400
    big = b"employee_id,skill_id,proficiency\n" + b"1,5,3\n" * 200_000
    assert _upload(client, a, big).status_code == 413
    assert client.post("/api/admin/import", headers=a, data={"type": "skills"}).status_code == 400
    assert _upload(client, auth(), b"employee_id,skill_id,proficiency\n1,5,3\n").status_code == 403


def test_admin_views(client, auth, rec):
    a = auth(ADMIN)
    assert client.get("/api/admin/prompts", headers=a).get_json()["versions"][0]["version"] == "v1"
    assert client.get("/api/admin/audit", headers=a).get_json()["summary"][0]["requests"] == 1
    assert client.get("/api/admin/audit", headers=auth()).status_code == 403
    assert len(client.get("/api/training", headers=auth()).get_json()["training"]) == 40


# ---------- prompt versions and evaluation ----------

def test_evaluate_create_activate_rollback(conn, app, client, auth, rec):
    h, body = rec
    eid = _escalate(client, h, body["recommendation_id"]).get_json()["escalation_id"]
    client.put(f"/api/escalations/{eid}", headers=auth(MANAGER), json={"decision": "replace", "training_ids": [26]})
    client.post(f"/api/recommendations/{body['recommendation_id']}/feedback", headers=h,
                json={"training_id": body["recommendations"][0]["training_id"], "event": "helpful"})

    with app.test_request_context():
        assert evaluation.create_version(conn, "v2") == 2
        prompt = PromptRepository(conn).get("v2")
        assert "Lopez" not in prompt["examples_json"] and "@" not in prompt["examples_json"]
        with pytest.raises(ValueError):
            evaluation.activate(conn, "v2")  # not evaluated yet
        result = evaluation.evaluate(conn, FakeRanker(), "v2")
    assert len(result.profiles) == 15 and 0 <= result.accuracy <= 1 and result.fairness_passed
    assert PromptRepository(conn).get("v2")["top3_accuracy"] == result.accuracy
    if result.approved:
        evaluation.activate(conn, "v2")
        assert PromptRepository(conn).active()["version"] == "v2"
    evaluation.activate(conn, "v1")
    assert PromptRepository(conn).active()["version"] == "v1"
    with pytest.raises(ValueError):
        evaluation.create_version(conn, "v2")
    with pytest.raises(ValueError):
        evaluation.evaluate(conn, None, "v404")


def test_evaluation_profiles_reference_real_roles_and_skills(conn):
    data = evaluation.load_profiles()
    assert len(data["profiles"]) == 15
    roles = {r[0] for r in conn.execute("SELECT title FROM roles")}
    skills = {r[0] for r in conn.execute("SELECT name FROM skills")}
    for p in data["profiles"]:
        assert p["role"] in roles
        assert set(p["skills"]) <= skills and set(p["priority_skills"]) <= skills
