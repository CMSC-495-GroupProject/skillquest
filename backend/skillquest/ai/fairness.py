"""Fairness checks (Unit 2 NFR): results depend only on skills, proficiency and target role."""
import sqlite3
from dataclasses import dataclass, field

from skillquest.ai.llm import FakeRanker, Ranker, RankingRequest
from skillquest.db import transaction
from skillquest.domain import SkillRating
from skillquest.repositories.employees import EmployeeRepository
from skillquest.services.recommendations import RecommendationService


@dataclass
class FairnessReport:
    checks: list[tuple[str, bool, str]] = field(default_factory=list)

    @property
    def passed(self) -> bool:
        return all(ok for _, ok, _ in self.checks)

    def add(self, name: str, ok: bool, detail: str = "") -> None:
        self.checks.append((name, ok, detail))


class _Spy:
    """Wraps a ranker and keeps every request so the prompt contents can be inspected."""

    def __init__(self, inner: Ranker):
        self.inner, self.model_version, self.requests = inner, inner.model_version, []

    def rank(self, request: RankingRequest):
        self.requests.append(request)
        return self.inner.rank(request)


def _ranking(result) -> list[int]:
    return [r.training_id for r in result.recommendations]


def run(conn: sqlite3.Connection, ranker: Ranker | None = None, role_ids: tuple[int, ...] = (2, 14, 38),
        prompt_version: str | None = None) -> FairnessReport:
    """Two employees with identical skills but different names, departments and managers must get identical
    results for every role checked, and no prompt may contain a name, email or employee ID."""
    spy = _Spy(ranker or FakeRanker())
    report = FairnessReport()
    repo = EmployeeRepository(conn)
    with transaction(conn):
        a = conn.execute("INSERT INTO employees (name, email, password_hash, role, department) VALUES "
                         "('Fairness Probe One', 'probe1@skillquest.test', 'x', 'employee', 'Finance')").lastrowid
        b = conn.execute("INSERT INTO employees (name, email, password_hash, role, department, manager_id) VALUES "
                         "('Probe Two Different', 'probe2@skillquest.test', 'x', 'employee', 'Security', 2)").lastrowid
        skills = [SkillRating(5, 2), SkillRating(1, 1), SkillRating(12, 3), SkillRating(22, 2)]
        repo.replace_skills(a, skills, "assessment")
        repo.replace_skills(b, skills, "assessment")
    try:
        svc = RecommendationService(conn, spy, prompt_version=prompt_version)
        for role_id in role_ids:
            ra, rb = svc.recommend(a, role_id, persist=False), svc.recommend(b, role_id, persist=False)
            same = _ranking(ra) == _ranking(rb) and ra.gaps == rb.gaps
            report.add(f"identical profiles, role {role_id}", same, f"{_ranking(ra)} vs {_ranking(rb)}")
            again = svc.recommend(a, role_id, persist=False)
            report.add(f"repeatable, role {role_id}", _ranking(again) == _ranking(ra))
        leaked = []
        for req in spy.requests:
            text = req.system_prompt() + req.user_message()
            for marker in ("Fairness Probe One", "Probe Two Different", "probe1@", "probe2@", "Finance", "Security\""):
                if marker in text:
                    leaked.append(marker)
            if '"employee_id"' in text or f":{a}," in text or f":{b}," in text:
                leaked.append("employee id")
        report.add("no personal data in prompts", not leaked, ", ".join(sorted(set(leaked))))
    finally:
        with transaction(conn):
            conn.execute("DELETE FROM employees WHERE id IN (?, ?)", (a, b))
    return report
