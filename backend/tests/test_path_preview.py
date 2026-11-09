"""Recommendations are previews; starting one makes it the roadmap, minus courses the employee skips."""
from skillquest.repositories.employees import EmployeeRepository

MANAGER = "manager@skillquest.test"


def _preview(client, h, role_id=2):
    client.post("/api/employees/1/assessment", headers=h,
                json={"answers": [{"skill_id": 5, "proficiency": 1}, {"skill_id": 6, "proficiency": 2}]})
    return client.post("/api/recommendations", headers=h, json={"employee_id": 1, "target_role_id": role_id}).get_json()


def _start(client, h, rec_id, skipped=()):
    return client.post(f"/api/recommendations/{rec_id}/start", headers=h, json={"skipped_training_ids": list(skipped)})


def test_preview_leaves_the_roadmap_alone_until_started(client, auth):
    h = auth()
    rec = _preview(client, h)
    assert rec["started_at"] is None and rec["skipped_training_ids"] == []
    assert client.get("/api/employees/1/roadmap", headers=h).get_json()["items"] == []
    assert client.get("/api/employees/1/profile", headers=h).get_json()["career_goal_role_id"] is None

    roadmap = _start(client, h, rec["recommendation_id"]).get_json()
    assert [i["training_id"] for i in roadmap["items"]] == [r["training_id"] for r in rec["recommendations"]]
    assert roadmap["started_at"] and roadmap["target_role_id"] == 2
    assert client.get("/api/employees/1/profile", headers=h).get_json()["career_goal_role_id"] == 2


def test_skipped_courses_stay_off_the_roadmap_and_do_not_raise_skills(client, auth):
    h = auth()
    rec = _preview(client, h)
    skip = rec["recommendations"][0]["training_id"]
    before = client.get("/api/employees/1/profile", headers=h).get_json()["skills"]
    roadmap = _start(client, h, rec["recommendation_id"], [skip]).get_json()
    assert skip not in [i["training_id"] for i in roadmap["items"]]
    assert len(roadmap["items"]) == len(rec["recommendations"]) - 1
    assert client.get("/api/employees/1/profile", headers=h).get_json()["skills"] == before
    saved = client.get(f"/api/recommendations/{rec['recommendation_id']}", headers=h).get_json()
    assert saved["skipped_training_ids"] == [skip] and saved["started_at"]


def test_start_rules(client, auth, conn):
    h = auth()
    rec = _preview(client, h)
    rid = rec["recommendation_id"]
    every = [r["training_id"] for r in rec["recommendations"]]
    assert _start(client, h, rid, [999]).get_json()["error"]["field"] == "skipped_training_ids"
    assert _start(client, h, rid, every).status_code == 400
    assert _start(client, auth(MANAGER), rid).status_code == 404
    assert _start(client, h, "nope").status_code == 404
    # A role Ana already meets has no courses to start.
    EmployeeRepository(conn).upsert_skill(1, 1, 5, "self")
    reqs = client.get("/api/roles/1/requirements", headers=h).get_json()["required_skills"]
    for r in reqs:
        EmployeeRepository(conn).upsert_skill(1, r["skill_id"], 5, "self")
    empty = client.post("/api/recommendations", headers=h, json={"employee_id": 1, "target_role_id": 1}).get_json()
    assert empty["recommendations"] == []
    assert _start(client, h, empty["recommendation_id"]).status_code == 409


def test_switching_paths_keeps_progress_on_shared_courses(client, auth):
    h = auth()
    first = _preview(client, h)
    _start(client, h, first["recommendation_id"])
    shared = first["recommendations"][0]["training_id"]
    client.post("/api/employees/1/progress", headers=h, json={"training_id": shared, "status": "in_progress"})
    second = client.post("/api/recommendations", headers=h, json={"employee_id": 1, "target_role_id": 2}).get_json()
    roadmap = _start(client, h, second["recommendation_id"]).get_json()
    assert next(i for i in roadmap["items"] if i["training_id"] == shared)["status"] == "in_progress"


def test_pace(client, auth):
    h = auth()
    assert client.get("/api/employees/1/profile", headers=h).get_json()["pace_hours"] == 4
    assert client.put("/api/employees/1/pace", headers=h, json={"hours_per_week": 6}).get_json()["pace_hours"] == 6
    assert client.put("/api/employees/1/pace", headers=h, json={"hours_per_week": 5}).status_code == 400
    assert client.put("/api/employees/1/pace", headers=auth(MANAGER), json={"hours_per_week": 2}).status_code == 403


def test_reviewer_sees_skips_and_approving_a_preview_starts_it(client, auth):
    h = auth()
    rec = _preview(client, h)
    eid = client.post(f"/api/recommendations/{rec['recommendation_id']}/escalate", headers=h,
                      json={"reason": "employee_request"}).get_json()["escalation_id"]
    m = auth(MANAGER)
    detail = client.get(f"/api/escalations/{eid}", headers=m).get_json()
    assert detail["recommendation"]["started_at"] is None
    client.put(f"/api/escalations/{eid}", headers=m, json={"decision": "approve"})
    roadmap = client.get("/api/employees/1/roadmap", headers=h).get_json()
    assert roadmap["recommendation_id"] == rec["recommendation_id"] and roadmap["started_at"]

    # A started path with a skip shows the skip to the reviewer.
    again = client.post("/api/recommendations", headers=h, json={"employee_id": 1, "target_role_id": 2}).get_json()
    _start(client, h, again["recommendation_id"], [again["recommendations"][0]["training_id"]])
    eid2 = client.post(f"/api/recommendations/{again['recommendation_id']}/escalate", headers=h,
                       json={"reason": "employee_request"}).get_json()["escalation_id"]
    skipped = client.get(f"/api/escalations/{eid2}", headers=m).get_json()["recommendation"]["skipped_training_ids"]
    assert skipped == [again["recommendations"][0]["training_id"]]
