import pytest


@pytest.fixture
def ana(client, auth):
    """Ana with an assessment and a recommendation set for Data Analyst (role 2)."""
    h = auth()
    client.post("/api/employees/1/assessment", headers=h,
                json={"answers": [{"skill_id": 5, "proficiency": 1}, {"skill_id": 6, "proficiency": 2}]})
    rec = client.post("/api/recommendations", headers=h, json={"employee_id": 1, "target_role_id": 2}).get_json()
    assert client.post(f"/api/recommendations/{rec['recommendation_id']}/start", headers=h, json={}).status_code == 200
    return h, rec


def test_empty_roadmap_before_recommendations(client, auth):
    body = client.get("/api/employees/1/roadmap", headers=auth()).get_json()
    assert body["items"] == [] and body["progress_pct"] == 0.0


def test_roadmap_matches_recommendations(client, ana):
    h, rec = ana
    body = client.get("/api/employees/1/roadmap", headers=h).get_json()
    assert [i["training_id"] for i in body["items"]] == [r["training_id"] for r in rec["recommendations"]]
    assert {i["status"] for i in body["items"]} == {"not_started"}
    assert {i["milestone"] for i in body["items"]} <= {"Foundations", "Intermediate", "Advanced"}
    assert body["target_role_id"] == 2 and body["recommendation_id"] == rec["recommendation_id"]


def test_progress_awards_first_badge_and_asks_before_raising_skills(client, ana, conn):
    h, rec = ana
    first = rec["recommendations"][0]["training_id"]
    assert client.post("/api/employees/1/progress", headers=h,
                       json={"training_id": first, "status": "in_progress"}).get_json()["badges_earned"] == []
    done = client.post("/api/employees/1/progress", headers=h, json={"training_id": first, "status": "completed"})
    body = done.get_json()
    assert done.status_code == 200 and body["badges_earned"] == ["First Course Complete"]
    assert body["progress_pct"] == round(100 / len(rec["recommendations"]), 1)
    taught = conn.execute("SELECT skill_id, raises_to FROM training_skills WHERE training_id = ?", (first,)).fetchall()

    def level(skill_id):
        row = conn.execute("SELECT proficiency FROM employee_skills WHERE employee_id = 1 AND skill_id = ?",
                           (skill_id,)).fetchone()
        return row[0] if row else 0

    # Completing the course asks first; levels go up only when the employee says yes.
    assert any(level(s) < to for s, to in taught)
    checkins = client.get("/api/employees/1/checkins", headers=h).get_json()["checkins"]
    assert [c["training_id"] for c in checkins] == [first] and checkins[0]["skills"][0]["statement"]
    assert client.post(f"/api/employees/1/checkins/{first}", headers=h, json={"answer": "yes"}).status_code == 200
    for skill_id, raises_to in taught:
        assert level(skill_id) >= raises_to
    assert client.get("/api/employees/1/checkins", headers=h).get_json()["checkins"] == []
    badges = client.get("/api/employees/1/badges", headers=h).get_json()["badges"]
    assert [b["name"] for b in badges] == ["First Course Complete"]


def test_completed_cannot_go_back_and_repeat_is_idempotent(client, ana):
    h, rec = ana
    tid = rec["recommendations"][0]["training_id"]
    client.post("/api/employees/1/progress", headers=h, json={"training_id": tid, "status": "completed"})
    back = client.post("/api/employees/1/progress", headers=h, json={"training_id": tid, "status": "in_progress"})
    assert back.status_code == 409
    again = client.post("/api/employees/1/progress", headers=h, json={"training_id": tid, "status": "completed"})
    assert again.status_code == 200 and again.get_json()["badges_earned"] == []


def test_finishing_everything_awards_all_badges(client, ana):
    h, rec = ana
    earned = []
    for r in rec["recommendations"]:
        earned += client.post("/api/employees/1/progress", headers=h,
                              json={"training_id": r["training_id"], "status": "completed"}).get_json()["badges_earned"]
    assert "Roadmap Complete" in earned and "Milestone Reached" in earned and "First Course Complete" in earned
    if len(rec["recommendations"]) >= 5:
        assert "Five Courses" in earned
    assert client.get("/api/employees/1/roadmap", headers=h).get_json()["progress_pct"] == 100.0


def test_progress_validation(client, ana):
    h, _ = ana
    assert client.post("/api/employees/1/progress", headers=h,
                       json={"training_id": 40, "status": "completed"}).status_code in (200, 404)
    off_roadmap = client.post("/api/employees/1/progress", headers=h, json={"training_id": 999, "status": "completed"})
    assert off_roadmap.status_code == 404
    assert client.post("/api/employees/1/progress", headers=h,
                       json={"training_id": 1, "status": "done"}).status_code == 400


def test_manager_reads_roadmap_but_cannot_update(client, ana, auth):
    _, rec = ana
    m = auth("manager@skillquest.test")
    assert client.get("/api/employees/1/roadmap", headers=m).status_code == 200
    assert client.get("/api/employees/1/badges", headers=m).status_code == 200
    resp = client.post("/api/employees/1/progress", headers=m,
                       json={"training_id": rec["recommendations"][0]["training_id"], "status": "completed"})
    assert resp.status_code == 403


def test_feedback_accepted_once(client, ana, conn):
    h, rec = ana
    url = f"/api/recommendations/{rec['recommendation_id']}/feedback"
    tid = rec["recommendations"][0]["training_id"]
    for _ in range(2):
        resp = client.post(url, headers=h, json={"training_id": tid, "event": "helpful"})
        assert resp.status_code == 202 and resp.get_json() == {"accepted": True}
    assert conn.execute("SELECT COUNT(*) FROM feedback_events").fetchone()[0] == 1


def test_feedback_validation(client, ana, auth):
    h, rec = ana
    url = f"/api/recommendations/{rec['recommendation_id']}/feedback"
    assert client.post(url, headers=h, json={"training_id": 999, "event": "helpful"}).status_code == 400
    assert client.post(url, headers=h, json={"training_id": 1, "event": "love_it"}).status_code == 400
    assert client.post("/api/recommendations/nope/feedback", headers=h,
                       json={"training_id": 1, "event": "helpful"}).status_code == 404
    m = auth("manager@skillquest.test")
    tid = rec["recommendations"][0]["training_id"]
    assert client.post(url, headers=m, json={"training_id": tid, "event": "helpful"}).status_code == 404


def test_roadmap_items_carry_timestamps(client, ana):
    h, rec = ana
    tid = rec["recommendations"][0]["training_id"]
    client.post("/api/employees/1/progress", headers=h, json={"training_id": tid, "status": "completed"})
    item = client.get("/api/employees/1/roadmap", headers=h).get_json()["items"][0]
    assert item["completed_at"] and item["updated_at"]
    later = client.get("/api/employees/1/roadmap", headers=h).get_json()["items"][1]
    assert later["completed_at"] is None


def test_badge_catalog_lists_all_badges(client, auth):
    badges = client.get("/api/badges", headers=auth()).get_json()["badges"]
    assert [b["code"] for b in badges] == ["first_course", "milestone", "five_courses", "roadmap_complete"]


def test_training_catalog_lists_skills(client, auth):
    first = client.get("/api/training", headers=auth()).get_json()["training"][0]
    assert first["skills"] == [{"skill_id": 5, "name": "SQL", "raises_to": 2}] and first["description"]


def test_training_catalog_counts_learners(client, ana):
    h, rec = ana
    counts = {t["training_id"]: t["learners"] for t in client.get("/api/training", headers=h).get_json()["training"]}
    on_roadmap = {r["training_id"] for r in rec["recommendations"]}
    assert on_roadmap and all(counts[t] == 1 for t in on_roadmap)
    assert all(n == 0 for t, n in counts.items() if t not in on_roadmap)


def test_profile_skills_carry_source_and_category(client, ana):
    h, _ = ana
    skill = client.get("/api/employees/1/profile", headers=h).get_json()["skills"][0]
    assert skill["source"] == "assessment" and skill["category"]
