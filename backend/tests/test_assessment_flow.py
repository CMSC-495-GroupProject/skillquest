"""Goal-first assessment: can-do statements, confidence, and saving only the skills that were rated."""
from skillquest.domain import SkillRating
from skillquest.repositories.employees import EmployeeRepository


def _skills(client, h) -> dict[str, dict]:
    return {s["name"]: s for s in client.get("/api/employees/1/profile", headers=h).get_json()["skills"]}


def test_every_skill_has_five_statements(client, auth):
    skills = client.get("/api/skills", headers=auth()).get_json()["skills"]
    assert len(skills) == 30
    assert all(len(s["levels"]) == 5 and all(s["levels"]) for s in skills)
    sql = next(s for s in skills if s["name"] == "SQL")
    assert sql["levels"][2].startswith("I join several tables")


def test_assessment_keeps_imported_skills_and_removes_not_yet(client, auth, conn):
    repo = EmployeeRepository(conn)
    repo.upsert_skill(1, 10, 3, "import")  # Excel from the HR system
    repo.upsert_skill(1, 1, 2, "import")   # Python from the HR system
    h = auth()
    resp = client.post("/api/employees/1/assessment", headers=h, json={"answers": [
        {"skill_id": 5, "proficiency": 3, "confidence": "fair"},
        {"skill_id": 1, "proficiency": 0},
        {"skill_id": 10, "proficiency": 3, "confidence": "sure"},
    ]})
    assert resp.status_code == 200
    skills = _skills(client, h)
    assert set(skills) == {"SQL", "Excel"}
    assert skills["SQL"]["source"] == "assessment" and skills["SQL"]["confidence"] == "fair"
    # Keeping the imported level keeps its source; the confidence is still recorded.
    assert skills["Excel"]["source"] == "import" and skills["Excel"]["confidence"] == "sure"
    assert resp.get_json()["assessed_at"]


def test_all_not_yet_still_completes_the_assessment(client, auth):
    h = auth()
    resp = client.post("/api/employees/1/assessment", headers=h, json={"answers": [{"skill_id": 5, "proficiency": 0}]})
    assert resp.status_code == 200 and resp.get_json()["skills"] == []
    rec = client.post("/api/recommendations", headers=h, json={"employee_id": 1, "target_role_id": 2})
    assert rec.status_code == 200 and rec.get_json()["gaps"]


def test_assessment_rejects_bad_confidence_and_levels(client, auth):
    h = auth()
    bad = client.post("/api/employees/1/assessment", headers=h,
                      json={"answers": [{"skill_id": 5, "proficiency": 2, "confidence": "maybe"}]})
    assert bad.status_code == 400
    high = client.post("/api/employees/1/assessment", headers=h, json={"answers": [{"skill_id": 5, "proficiency": 6}]})
    assert high.status_code == 400
    zero = client.put("/api/employees/1/skills", headers=h, json={"skills": [{"skill_id": 5, "proficiency": 0}]})
    assert zero.status_code == 400  # editing uses levels 1 to 5; leaving a skill out removes it


def test_editing_one_skill_keeps_the_others_labels(client, auth):
    h = auth()
    client.post("/api/employees/1/assessment", headers=h, json={"answers": [
        {"skill_id": 5, "proficiency": 2, "confidence": "guess"}, {"skill_id": 6, "proficiency": 3}]})
    resp = client.put("/api/employees/1/skills", headers=h, json={"skills": [
        {"skill_id": 5, "proficiency": 2}, {"skill_id": 6, "proficiency": 4, "confidence": "sure"}]})
    skills = {s["name"]: s for s in resp.get_json()["skills"]}
    assert skills["SQL"]["source"] == "assessment" and skills["SQL"]["confidence"] == "guess"
    assert skills["Data Visualization"]["source"] == "self" and skills["Data Visualization"]["proficiency"] == 4
    removed = client.put("/api/employees/1/skills", headers=h, json={"skills": [{"skill_id": 6, "proficiency": 4}]})
    assert [s["name"] for s in removed.get_json()["skills"]] == ["Data Visualization"]


def test_confidence_never_changes_recommendations(client, auth, conn):
    repo = EmployeeRepository(conn)
    h = auth()
    repo.save_skills(1, [SkillRating(5, 2, "guess"), SkillRating(6, 2, "guess")], "assessment", remove_missing=True)
    first = client.post("/api/recommendations", headers=h, json={"employee_id": 1, "target_role_id": 2}).get_json()
    repo.save_skills(1, [SkillRating(5, 2, "sure"), SkillRating(6, 2, "sure")], "assessment", remove_missing=True)
    second = client.post("/api/recommendations", headers=h, json={"employee_id": 1, "target_role_id": 2}).get_json()
    assert first["gaps"] == second["gaps"]
    assert [r["training_id"] for r in first["recommendations"]] == [r["training_id"] for r in second["recommendations"]]
