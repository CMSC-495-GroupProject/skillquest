from types import SimpleNamespace

import anthropic
import httpx2 as httpx
import pytest

from skillquest.ai import fairness
from skillquest.ai import gaps as rules
from skillquest.ai.llm import AnthropicRanker, FakeRanker, RankingRequest, RecommendationError, build_ranker
from skillquest.config import Settings
from skillquest.domain import EmployeeProfile, RequiredSkill, RoleRequirements, SkillRating, TrainingItem
from skillquest.repositories.employees import EmployeeRepository
from skillquest.services.recommendations import NO_GAPS, RecommendationService

ROLE = RoleRequirements(7, "Data Analyst", (RequiredSkill(1, 4, 3), RequiredSkill(2, 2, 1), RequiredSkill(3, 3, 2)))
SQL_101 = TrainingItem(10, "SQL 101", "", "", 8, 1, ((1, 2),))
SQL_201 = TrainingItem(11, "SQL 201", "", "", 10, 2, ((1, 3),))
SQL_401 = TrainingItem(12, "SQL 401", "", "", 12, 4, ((1, 5),))
VIZ = TrainingItem(13, "Viz", "", "", 6, 2, ((2, 3),))


def profile(**skills):
    return EmployeeProfile(1, "x", None, tuple(SkillRating(int(k[1:]), v) for k, v in skills.items()))


def test_gaps_sorted_by_weighted_size_and_unrated_is_zero():
    gaps = rules.analyze_gaps(profile(s1=1), ROLE, {1: 5, 2: 3, 3: 3})
    assert [(g.skill_id, g.current, g.gap) for g in gaps] == [(1, 1, 3), (3, 0, 3), (2, 0, 2)]


def test_no_gaps_when_requirements_met():
    assert rules.analyze_gaps(profile(s1=4, s2=5, s3=3), ROLE, {}) == []


def test_unmatched_when_no_course_reaches_level():
    gaps = rules.analyze_gaps(profile(s1=4, s2=2), ROLE, {3: 2})
    assert gaps[0].skill_id == 3 and gaps[0].matched is False


def test_ties_break_on_skill_id_and_output_is_stable():
    role = RoleRequirements(1, "r", (RequiredSkill(9, 3, 2), RequiredSkill(4, 3, 2)))
    first = rules.analyze_gaps(profile(), role, {})
    assert [g.skill_id for g in first] == [4, 9] == [g.skill_id for g in rules.analyze_gaps(profile(), role, {})]


def test_rule_based_orders_foundations_first_and_skips_useless():
    gaps = rules.analyze_gaps(profile(s1=1), ROLE, {1: 5, 2: 3, 3: 3})
    order = [c.id for c in rules.rule_based_rank(gaps, [SQL_401, SQL_201, SQL_101, VIZ])]
    assert order == [11, 12, 13]  # 201 before 401; 101 adds nothing once 201 is taken
    assert rules.coverage(gaps, rules.rule_based_rank(gaps, [SQL_401, SQL_201, SQL_101, VIZ])) == pytest.approx(0.67)


def test_candidates_need_to_raise_a_gap_skill():
    gaps = rules.analyze_gaps(profile(s1=3), ROLE, {})
    assert {c.id for c in rules.candidates(gaps, [SQL_101, SQL_201, SQL_401, VIZ])} == {12, 13}


def test_coverage_and_escalation_rules():
    gaps = rules.analyze_gaps(profile(s1=1), ROLE, {1: 5, 2: 3, 3: 3})
    assert rules.coverage(gaps, []) == 0.0 and rules.coverage([], []) == 1.0
    assert rules.needs_escalation(gaps, 0.39) and not rules.needs_escalation(gaps, 0.5)
    assert not rules.needs_escalation([], 0.0)


def test_reason_mentions_levels_and_is_short():
    gaps = rules.analyze_gaps(profile(s1=1), ROLE, {})
    text = rules.reason(SQL_201, gaps, {1: "SQL"}, "Data Analyst")
    assert text == "Raises SQL from 1 to 3 (needs 4) for Data Analyst." and len(text) <= 200


# ---------- service ----------

def _service(conn, mode="ok"):
    return RecommendationService(conn, FakeRanker(mode)), conn


def _with_skills(conn, employee_id=1):
    EmployeeRepository(conn).replace_skills(employee_id, [SkillRating(5, 1), SkillRating(6, 2)], "assessment")


def test_model_ranking_used_when_valid(conn, app):
    _with_skills(conn)
    with app.test_request_context():
        svc, _ = _service(conn)
        result = svc.recommend(1, 2)
    assert result.source == "model" and result.model_version == "fake-1" and result.prompt_version == "v1"
    assert len(result.recommendations) >= 3 and 0 <= result.confidence <= 1
    assert [r.priority for r in result.recommendations] == list(range(1, len(result.recommendations) + 1))


@pytest.mark.parametrize("mode", ["error", "invalid_id", "too_few"])
def test_falls_back_to_rule_based(conn, app, mode):
    _with_skills(conn)
    with app.test_request_context():
        result = _service(conn, mode)[0].recommend(1, 2)
    assert result.source == "rule_based" and result.model_version is None and result.confidence is None
    assert len(result.recommendations) >= 3


def test_no_ranker_means_rule_based(conn, app):
    _with_skills(conn)
    with app.test_request_context():
        assert RecommendationService(conn, None).recommend(1, 2).source == "rule_based"


def test_cache_returns_identical_results_without_calling_model(conn, app):
    _with_skills(conn)
    fake = FakeRanker()
    with app.test_request_context():
        svc = RecommendationService(conn, fake)
        first, second = svc.recommend(1, 2, persist=False), svc.recommend(1, 2, persist=False)
    assert [r.training_id for r in first.recommendations] == [r.training_id for r in second.recommendations]
    assert len(fake.requests) == 1


def test_prompt_has_no_personal_data(conn, app):
    _with_skills(conn)
    fake = FakeRanker()
    with app.test_request_context():
        RecommendationService(conn, fake).recommend(1, 2, persist=False)
    text = fake.requests[0].system_prompt() + fake.requests[0].user_message()
    assert "Ana Lopez" not in text and "Lopez" not in text and "@" not in text and "employee_id" not in text


def test_no_skills_is_conflict_and_unknowns_are_404(conn, app):
    from skillquest.errors import ConflictError, NotFoundError
    with app.test_request_context():
        svc = _service(conn)[0]
        with pytest.raises(ConflictError):
            svc.recommend(1, 2)
        with pytest.raises(NotFoundError):
            svc.recommend(1, 9999)
        with pytest.raises(NotFoundError):
            svc.recommend(99999, 2)


def test_no_gaps_message(conn, app):
    reqs = conn.execute("SELECT skill_id, min_proficiency FROM role_requirements WHERE role_id = 1").fetchall()
    EmployeeRepository(conn).replace_skills(1, [SkillRating(r[0], 5) for r in reqs], "assessment")
    with app.test_request_context():
        result = _service(conn)[0].recommend(1, 1)
    assert result.message == NO_GAPS and not result.gaps and not result.recommendations
    assert not result.escalation_suggested


def test_uncovered_skill_suggests_escalation(conn, app):
    _with_skills(conn)
    role = conn.execute("SELECT r.id FROM roles r JOIN role_requirements q ON q.role_id = r.id JOIN skills s "
                        "ON s.id = q.skill_id WHERE s.name = 'Negotiation' LIMIT 1").fetchone()[0]
    with app.test_request_context():
        result = _service(conn)[0].recommend(1, role)
    assert result.escalation_suggested
    assert any(not g.matched for g in result.gaps)


def test_fairness_check_passes(conn, app):
    with app.test_request_context():
        report = fairness.run(conn)
    assert report.passed, report.checks
    assert conn.execute("SELECT COUNT(*) FROM employees WHERE email LIKE 'probe%'").fetchone()[0] == 0


# ---------- Anthropic client (no network) ----------

def _request():
    return RankingRequest("Data Analyst", [{"skill": "SQL", "current": 1, "required": 3, "importance": 3}],
                          [{"training_id": 1, "title": "SQL", "level": 1, "hours": 8,
                            "teaches": [{"skill": "SQL", "raises_to": 2}]}], "rank", [{"role": "x"}])


def _ranker(create):
    r = AnthropicRanker(Settings(anthropic_api_key="k", llm_timeout_seconds=1))
    r.client = SimpleNamespace(messages=SimpleNamespace(create=create))
    return r


def _resp(text, stop="end_turn"):
    return SimpleNamespace(stop_reason=stop, content=[SimpleNamespace(type="thinking"),
                                                      SimpleNamespace(type="text", text=text)])


def test_anthropic_ranker_parses_structured_output():
    seen = {}

    def create(**kw):
        seen.update(kw)
        return _resp('{"ranking":[{"training_id":1,"reason":"Closes SQL."}]}')

    items = _ranker(create).rank(_request())
    assert items[0].training_id == 1
    assert seen["output_config"]["format"]["type"] == "json_schema" and seen["output_config"]["effort"] == "low"
    assert "Reviewer-approved examples" in seen["system"]


@pytest.mark.parametrize("behavior", ["timeout", "status", "refusal", "bad_json"])
def test_anthropic_ranker_failures_raise(behavior):
    req = httpx.Request("POST", "https://api.anthropic.com/v1/messages")

    def create(**_):
        if behavior == "timeout":
            raise anthropic.APITimeoutError(request=req)
        if behavior == "status":
            raise anthropic.InternalServerError("boom", response=httpx.Response(500, request=req), body=None)
        if behavior == "refusal":
            return _resp("", stop="refusal")
        return _resp("not json")

    with pytest.raises(RecommendationError):
        _ranker(create).rank(_request())


def test_build_ranker_modes():
    assert isinstance(build_ranker(Settings(llm_mode="fake")), FakeRanker)
    assert build_ranker(Settings(llm_mode="off")) is None
    assert build_ranker(Settings(llm_mode="anthropic", anthropic_api_key="")) is None
    assert isinstance(build_ranker(Settings(llm_mode="anthropic", anthropic_api_key="k")), AnthropicRanker)


# ---------- endpoint ----------

def test_recommendations_endpoint_end_to_end(client, auth, conn):
    h = auth()
    client.post("/api/employees/1/assessment", headers=h,
                json={"answers": [{"skill_id": 5, "proficiency": 1}, {"skill_id": 6, "proficiency": 2}]})
    resp = client.post("/api/recommendations", headers=h, json={"employee_id": 1, "target_role_id": 2})
    body = resp.get_json()
    assert resp.status_code == 200 and body["source"] == "model" and len(body["recommendation_id"]) == 36
    assert body["gaps"][0]["name"] and body["recommendations"][0]["reason"]
    assert conn.execute("SELECT COUNT(*) FROM audit_log").fetchone()[0] == 1
    audit = dict(conn.execute("SELECT * FROM audit_log").fetchone())
    assert "employee_id" not in audit
    again = client.get(f"/api/recommendations/{body['recommendation_id']}", headers=h).get_json()
    assert again["recommendations"] == body["recommendations"]
    assert client.get(f"/api/recommendations/{body['recommendation_id']}",
                      headers=auth("manager@skillquest.test")).status_code == 200


def test_recommendations_endpoint_rules(client, auth):
    h = auth()
    assert client.post("/api/recommendations", headers=h,
                       json={"employee_id": 5, "target_role_id": 2}).status_code == 404
    resp = client.post("/api/recommendations", headers=h, json={"employee_id": 1, "target_role_id": 2})
    assert resp.status_code == 409 and resp.get_json()["error"]["message"] == "Complete the self-assessment first."
    assert client.get("/api/recommendations/nope", headers=h).status_code == 404


def test_reason_that_leaks_a_course_id_is_replaced(conn, app):
    _with_skills(conn)

    class Leaky(FakeRanker):
        def rank(self, request):
            items = super().rank(request)
            items[0] = items[0].model_copy(update={"reason": "Overlaps with course 35, so skip it."})
            return items

    with app.test_request_context():
        result = RecommendationService(conn, Leaky()).recommend(1, 2, persist=False)
    assert result.source == "model"
    assert "35" not in result.recommendations[0].reason and result.recommendations[0].reason.startswith("Raises")
