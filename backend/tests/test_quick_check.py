"""Optional quick check: three questions around the self-rating. A pass marks the level checked; a miss never
lowers it."""
import json

from skillquest.seed import SKILLS
from skillquest.seed_questions import QUESTIONS
from skillquest.services.quickcheck import levels_for

MANAGER = "manager@skillquest.test"
SQL, JAVA = 5, 4


def _rate(client, h, skill_id, level):
    client.post("/api/employees/1/assessment", headers=h,
                json={"answers": [{"skill_id": skill_id, "proficiency": level}]})


def _answers(conn, questions, wrong_levels=()):
    keys = {r["id"]: r["answer"] for r in conn.execute("SELECT id, answer FROM check_questions")}
    def choice(q):
        key = keys[q["question_id"]]
        return (key + 1) % 4 if q["level"] in wrong_levels else key
    return {"answers": [{"question_id": q["question_id"], "choice": choice(q)} for q in questions]}


def _sql(client, h):
    return {s["name"]: s for s in client.get("/api/employees/1/profile", headers=h).get_json()["skills"]}["SQL"]


def test_levels_around_the_claim():
    assert levels_for(1) == [1, 2, 3] and levels_for(3) == [2, 3, 4] and levels_for(5) == [3, 4, 5]


def test_every_skill_has_a_check(client, auth, conn):
    skills = client.get("/api/skills", headers=auth()).get_json()["skills"]
    assert len(skills) == len(SKILLS) and all(s["quick_check"] for s in skills)
    assert set(QUESTIONS) == {name for name, _ in SKILLS}
    assert conn.execute("SELECT COUNT(*) FROM check_questions").fetchone()[0] == 5 * len(SKILLS)
    per_skill = conn.execute("SELECT skill_id, GROUP_CONCAT(level) AS levels FROM check_questions "
                             "GROUP BY skill_id").fetchall()
    assert all(sorted(map(int, r["levels"].split(","))) == [1, 2, 3, 4, 5] for r in per_skill)
    for row in conn.execute("SELECT options_json, answer FROM check_questions"):
        options = json.loads(row["options_json"])
        assert len(options) == 4 and len(set(options)) == 4 and 0 <= row["answer"] <= 3


def test_right_answers_are_spread_across_positions():
    """No skill keeps its right answer in the same place every time, so position never gives it away."""
    for name, questions in QUESTIONS.items():
        assert len({q[3] for q in questions}) >= 2, name


def test_questions_never_include_the_answers(client, auth):
    h = auth()
    _rate(client, h, SQL, 3)
    body = client.get(f"/api/employees/1/quick-checks/{SQL}", headers=h).get_json()
    assert body["claimed_level"] == 3 and [q["level"] for q in body["questions"]] == [2, 3, 4]
    assert all("answer" not in q and len(q["options"]) == 4 for q in body["questions"])


def test_a_pass_marks_the_level_checked(client, auth, conn):
    h = auth()
    _rate(client, h, SQL, 3)
    questions = client.get(f"/api/employees/1/quick-checks/{SQL}", headers=h).get_json()["questions"]
    resp = client.post(f"/api/employees/1/quick-checks/{SQL}", headers=h, json=_answers(conn, questions, [4]))
    assert resp.get_json() | {"course": None} == {"skill_id": SQL, "claimed_level": 3, "result": "matched",
                                                  "correct": 2, "total": 3, "course": None}
    sql = _sql(client, h)
    assert sql["proficiency"] == 3 and sql["checked_at"]
    stored = dict(conn.execute("SELECT * FROM check_results").fetchone())
    assert stored["result"] == "matched" and "answers" not in stored
    # Answering the level above too says they may be higher, and still never changes the level.
    again = client.post(f"/api/employees/1/quick-checks/{SQL}", headers=h, json=_answers(conn, questions))
    assert again.get_json()["result"] == "higher" and _sql(client, h)["proficiency"] == 3
    # A new level clears the check.
    client.put("/api/employees/1/skills", headers=h, json={"skills": [{"skill_id": SQL, "proficiency": 4}]})
    assert _sql(client, h)["checked_at"] is None


def test_a_miss_never_lowers_the_level_and_suggests_a_course(client, auth, conn):
    h = auth()
    _rate(client, h, SQL, 3)
    questions = client.get(f"/api/employees/1/quick-checks/{SQL}", headers=h).get_json()["questions"]
    miss = _answers(conn, questions, [3])
    body = client.post(f"/api/employees/1/quick-checks/{SQL}", headers=h, json=miss).get_json()
    assert body["result"] == "lower" and body["correct"] == 2
    assert body["course"]["title"] == "Intermediate SQL and Joins"
    sql = _sql(client, h)
    assert sql["proficiency"] == 3 and sql["checked_at"] is None


def test_quick_check_rules(client, auth, conn):
    h = auth()
    assert client.get(f"/api/employees/1/quick-checks/{SQL}", headers=h).status_code == 400  # not rated yet
    conn.execute("DELETE FROM check_questions WHERE skill_id = ?", (JAVA,))
    conn.commit()
    _rate(client, h, JAVA, 2)
    assert client.get(f"/api/employees/1/quick-checks/{JAVA}", headers=h).status_code == 404  # no questions
    _rate(client, h, SQL, 2)
    questions = client.get(f"/api/employees/1/quick-checks/{SQL}", headers=h).get_json()["questions"]
    wrong = {"answers": [{"question_id": q["question_id"] + 100, "choice": 0} for q in questions]}
    assert client.post(f"/api/employees/1/quick-checks/{SQL}", headers=h, json=wrong).status_code == 400
    assert client.post(f"/api/employees/1/quick-checks/{SQL}", headers=h,
                       json={"answers": [{"question_id": 1, "choice": 0}]}).status_code == 400
    assert client.get(f"/api/employees/1/quick-checks/{SQL}", headers=auth(MANAGER)).status_code == 403


def _take_check(client, h, conn, wrong_levels=()):
    questions = client.get(f"/api/employees/1/quick-checks/{SQL}", headers=h).get_json()["questions"]
    resp = client.post(f"/api/employees/1/quick-checks/{SQL}", headers=h,
                       json=_answers(conn, questions, wrong_levels))
    assert resp.status_code == 200
    return resp.get_json()["result"]


def test_history_lists_outcomes_newest_first(client, auth, conn):
    h = auth()
    assert client.get("/api/employees/1/quick-checks", headers=h).get_json() == {"checks": []}
    _rate(client, h, SQL, 3)
    assert _take_check(client, h, conn, wrong_levels=(3,)) == "lower"
    assert _take_check(client, h, conn, wrong_levels=(4,)) == "matched"
    checks = client.get("/api/employees/1/quick-checks", headers=h).get_json()["checks"]
    assert [c["result"] for c in checks] == ["matched", "lower"]
    assert checks[0]["skill_name"] == "SQL" and checks[0]["claimed_level"] == 3
    assert set(checks[0]) == {"id", "skill_id", "skill_name", "claimed_level", "result", "created_at"}


def test_history_is_capped(client, auth, conn, monkeypatch):
    from skillquest.services import quickcheck
    monkeypatch.setattr(quickcheck, "HISTORY_LIMIT", 2)
    h = auth()
    _rate(client, h, SQL, 3)
    for _ in range(3):
        _take_check(client, h, conn)
    assert len(client.get("/api/employees/1/quick-checks", headers=h).get_json()["checks"]) == 2


def test_history_access(client, auth):
    assert client.get("/api/employees/1/quick-checks", headers=auth(MANAGER)).status_code == 200  # direct report
    assert client.get("/api/employees/2/quick-checks", headers=auth()).status_code == 404  # someone else's
    assert client.get("/api/employees/1/quick-checks", headers=auth("admin@skillquest.test")).status_code == 403
    assert client.get("/api/employees/1/quick-checks").status_code == 401
