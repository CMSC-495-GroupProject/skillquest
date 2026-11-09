"""Course check-ins, the evidence behind each level, and manager confirmations."""
MANAGER = "manager@skillquest.test"
ADMIN = "admin@skillquest.test"


def _rate(client, h, answers):
    client.post("/api/employees/1/assessment", headers=h, json={"answers": [
        {"skill_id": s, "proficiency": n} for s, n in answers.items()]})


def _skills(client, h):
    return {s["name"]: s for s in client.get("/api/employees/1/profile", headers=h).get_json()["skills"]}


def _started(client, h):
    rec = client.post("/api/recommendations", headers=h, json={"employee_id": 1, "target_role_id": 2}).get_json()
    client.post(f"/api/recommendations/{rec['recommendation_id']}/start", headers=h, json={})
    return rec


def test_not_yet_keeps_levels_and_clears_the_checkin(client, auth):
    h = auth()
    _rate(client, h, {5: 1, 6: 2})
    rec = _started(client, h)
    first = rec["recommendations"][0]["training_id"]
    client.post("/api/employees/1/progress", headers=h, json={"training_id": first, "status": "completed"})
    before = _skills(client, h)
    assert client.post(f"/api/employees/1/checkins/{first}", headers=h, json={"answer": "not_yet"}).status_code == 200
    assert _skills(client, h) == before
    assert client.get("/api/employees/1/checkins", headers=h).get_json()["checkins"] == []
    assert client.post(f"/api/employees/1/checkins/{first}", headers=h, json={"answer": "yes"}).status_code == 404
    assert client.post(f"/api/employees/1/checkins/{first}", headers=auth(MANAGER),
                       json={"answer": "yes"}).status_code == 403


def test_manager_confirms_a_level_and_a_change_clears_it(client, auth):
    h, m = auth(), auth(MANAGER)
    _rate(client, h, {5: 2, 6: 3})
    made = client.post("/api/employees/1/confirmations", headers=h, json={"skill_ids": [5, 5]})
    assert made.status_code == 201 and [c["skill_name"] for c in made.get_json()["confirmations"]] == ["SQL"]
    client.post("/api/employees/1/confirmations", headers=h, json={"skill_ids": [5]})  # a repeat is ignored
    queue = client.get("/api/confirmations", headers=m).get_json()["confirmations"]
    assert len(queue) == 1 and queue[0]["employee_name"] == "Ana Lopez" and queue[0]["statement"]
    cid = queue[0]["confirmation_id"]
    done = client.put(f"/api/confirmations/{cid}", headers=m, json={"decision": "confirm"})
    assert done.get_json()["status"] == "confirmed"
    sql = _skills(client, h)["SQL"]
    assert sql["confirmed_by"] == "Morgan Reyes" and sql["confirmed_at"]
    assert client.put(f"/api/confirmations/{cid}", headers=m, json={"decision": "confirm"}).status_code == 409

    # Saving the same level keeps the confirmation; a new level clears it.
    client.put("/api/employees/1/skills", headers=h, json={"skills": [
        {"skill_id": 5, "proficiency": 2}, {"skill_id": 6, "proficiency": 3}]})
    assert _skills(client, h)["SQL"]["confirmed_by"] == "Morgan Reyes"
    client.put("/api/employees/1/skills", headers=h, json={"skills": [
        {"skill_id": 5, "proficiency": 3}, {"skill_id": 6, "proficiency": 3}]})
    assert _skills(client, h)["SQL"]["confirmed_by"] is None


def test_suggested_level_can_be_accepted_or_declined(client, auth):
    h, m = auth(), auth(MANAGER)
    _rate(client, h, {5: 2, 6: 3})
    client.post("/api/employees/1/confirmations", headers=h, json={"skill_ids": [5, 6]})
    sql, viz = client.get("/api/confirmations", headers=m).get_json()["confirmations"]
    assert client.put(f"/api/confirmations/{sql['confirmation_id']}", headers=m,
                      json={"decision": "suggest", "level": 2}).status_code == 400  # same level
    client.put(f"/api/confirmations/{sql['confirmation_id']}", headers=m,
               json={"decision": "suggest", "level": 3, "note": "You <b>run</b> our joins"})
    client.put(f"/api/confirmations/{viz['confirmation_id']}", headers=m, json={"decision": "suggest", "level": 2})
    mine = client.get("/api/employees/1/confirmations", headers=h).get_json()["confirmations"]
    assert {c["status"] for c in mine} == {"suggested"} and mine[0]["note"] == "You run our joins"

    accepted = client.post(f"/api/employees/1/confirmations/{sql['confirmation_id']}", headers=h, json={"accept": True})
    skills = {s["name"]: s for s in accepted.get_json()["skills"]}
    assert skills["SQL"]["proficiency"] == 3 and skills["SQL"]["confirmed_by"] == "Morgan Reyes"
    client.post(f"/api/employees/1/confirmations/{viz['confirmation_id']}", headers=h, json={"accept": False})
    assert _skills(client, h)["Data Visualization"]["proficiency"] == 3
    assert client.get("/api/employees/1/confirmations", headers=h).get_json()["confirmations"] == []


def test_confirmation_rules(client, auth, conn):
    h, m = auth(), auth(MANAGER)
    _rate(client, h, {5: 2})
    assert client.post("/api/employees/1/confirmations", headers=h, json={"skill_ids": [7]}).status_code == 400
    assert client.get("/api/confirmations", headers=h).status_code == 403
    client.post("/api/employees/1/confirmations", headers=h, json={"skill_ids": [5]})
    cid = client.get("/api/confirmations", headers=m).get_json()["confirmations"][0]["confirmation_id"]
    other = conn.execute("SELECT email FROM employees WHERE role = 'manager' AND id > 3 LIMIT 1").fetchone()[0]
    conn.execute("UPDATE employees SET password_hash = (SELECT password_hash FROM employees WHERE id = 2) "
                 "WHERE email = ?", (other,))
    assert client.get("/api/confirmations", headers=auth(other)).get_json()["confirmations"] == []
    assert client.put(f"/api/confirmations/{cid}", headers=auth(other), json={"decision": "confirm"}).status_code == 403
    # The level changed after asking, so the manager cannot confirm the old one.
    client.put("/api/employees/1/skills", headers=h, json={"skills": [{"skill_id": 5, "proficiency": 4}]})
    assert client.put(f"/api/confirmations/{cid}", headers=auth(ADMIN), json={"decision": "confirm"}).status_code == 409
    # The admin account has no manager.
    admin = auth(ADMIN)
    client.post("/api/employees/3/assessment", headers=admin, json={"answers": [{"skill_id": 5, "proficiency": 2}]})
    assert client.post("/api/employees/3/confirmations", headers=admin, json={"skill_ids": [5]}).status_code == 409
