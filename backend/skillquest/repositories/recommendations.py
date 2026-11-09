"""Recommendation sets, ranking cache, audit log and prompt versions."""
import json
import sqlite3

from skillquest.domain import Recommendation, RecommendationSet, SkillGap
from skillquest.repositories.base import Repository


class RecommendationRepository(Repository[RecommendationSet]):
    table = "recommendations"
    columns = frozenset({"employee_id", "role_id", "source"})

    def to_domain(self, row) -> RecommendationSet:
        items = self.conn.execute(
            "SELECT ri.training_id, t.title, ri.priority, ri.reason FROM recommendation_items ri "
            "JOIN training_items t ON t.id = ri.training_id WHERE ri.recommendation_id = ? ORDER BY ri.priority",
            (row["id"],))
        gaps = tuple(SkillGap(**g) for g in json.loads(row["gaps_json"]))
        return RecommendationSet(row["id"], row["source"], row["model_version"], row["confidence"],
                                 bool(row["escalation_suggested"]), gaps,
                                 tuple(Recommendation(i["training_id"], i["title"], i["priority"], i["reason"])
                                       for i in items),
                                 row["message"], row["prompt_version"])

    def row(self, recommendation_id: str) -> sqlite3.Row | None:
        return self.conn.execute("SELECT * FROM recommendations WHERE id = ?", (recommendation_id,)).fetchone()

    def save(self, employee_id: int, role_id: int, rec: RecommendationSet) -> None:
        self.conn.execute(
            "INSERT INTO recommendations (id, employee_id, role_id, source, model_version, prompt_version, confidence, "
            "escalation_suggested, gaps_json, message) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (rec.recommendation_id, employee_id, role_id, rec.source, rec.model_version, rec.prompt_version,
             rec.confidence, int(rec.escalation_suggested),
             json.dumps([g.__dict__ for g in rec.gaps]), rec.message))
        self.conn.executemany(
            "INSERT INTO recommendation_items (recommendation_id, training_id, priority, reason) VALUES (?, ?, ?, ?)",
            [(rec.recommendation_id, r.training_id, r.priority, r.reason) for r in rec.recommendations])

    def skipped(self, recommendation_id: str) -> list[int]:
        rows = self.conn.execute("SELECT training_id FROM recommendation_skips WHERE recommendation_id = ? "
                                 "ORDER BY training_id", (recommendation_id,))
        return [r["training_id"] for r in rows]

    def start(self, recommendation_id: str, skipped: list[int]) -> None:
        """Marks the set as started (once) and records the courses the employee said they already know."""
        self.conn.execute("DELETE FROM recommendation_skips WHERE recommendation_id = ?", (recommendation_id,))
        self.conn.executemany("INSERT INTO recommendation_skips (recommendation_id, training_id) VALUES (?, ?)",
                              [(recommendation_id, t) for t in skipped])
        self.conn.execute("UPDATE recommendations SET started_at = COALESCE(started_at, "
                          "strftime('%Y-%m-%dT%H:%M:%SZ', 'now')) WHERE id = ?", (recommendation_id,))

    def training_ids(self, recommendation_id: str) -> list[int]:
        rows = self.conn.execute("SELECT training_id FROM recommendation_items WHERE recommendation_id = ? "
                                 "ORDER BY priority", (recommendation_id,))
        return [r["training_id"] for r in rows]


class RankingCache:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn

    def get(self, key: str) -> list[dict] | None:
        row = self.conn.execute("SELECT response_json FROM ranking_cache WHERE cache_key = ?", (key,)).fetchone()
        return json.loads(row["response_json"]) if row else None

    def put(self, key: str, ranking: list[dict]) -> None:
        self.conn.execute("INSERT OR REPLACE INTO ranking_cache (cache_key, response_json) VALUES (?, ?)",
                          (key, json.dumps(ranking)))


class AuditLog:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn

    def write(self, role_id: int, gap_count: int, source: str, confidence: float | None,
              model_version: str | None, prompt_version: str | None) -> None:
        self.conn.execute(
            "INSERT INTO audit_log (role_id, gap_count, source, confidence, model_version, prompt_version) "
            "VALUES (?, ?, ?, ?, ?, ?)", (role_id, gap_count, source, confidence, model_version, prompt_version))

    def summary(self) -> list[dict]:
        rows = self.conn.execute(
            "SELECT r.title AS role, a.source, COUNT(*) AS requests, ROUND(AVG(a.gap_count), 2) AS avg_gaps, "
            "ROUND(AVG(a.confidence), 3) AS avg_confidence FROM audit_log a JOIN roles r ON r.id = a.role_id "
            "GROUP BY r.title, a.source ORDER BY r.title, a.source")
        return [dict(r) for r in rows]


class PromptRepository:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn

    def active(self) -> sqlite3.Row | None:
        return self.conn.execute("SELECT * FROM prompt_versions WHERE active = 1").fetchone()

    def get(self, version: str) -> sqlite3.Row | None:
        return self.conn.execute("SELECT * FROM prompt_versions WHERE version = ?", (version,)).fetchone()

    def all(self) -> list[dict]:
        rows = self.conn.execute("SELECT version, top3_accuracy, fairness_passed, approved, active, created_at "
                                 "FROM prompt_versions ORDER BY created_at")
        return [{**dict(r), "approved": bool(r["approved"]), "active": bool(r["active"]),
                 "fairness_passed": None if r["fairness_passed"] is None else bool(r["fairness_passed"])} for r in rows]

    def create(self, version: str, instructions: str, examples: list[dict]) -> None:
        self.conn.execute("INSERT INTO prompt_versions (version, instructions, examples_json) VALUES (?, ?, ?)",
                          (version, instructions, json.dumps(examples)))

    def record_evaluation(self, version: str, accuracy: float, fairness_passed: bool, approved: bool) -> None:
        self.conn.execute("UPDATE prompt_versions SET top3_accuracy = ?, fairness_passed = ?, approved = ? "
                          "WHERE version = ?", (accuracy, int(fairness_passed), int(approved), version))

    def activate(self, version: str) -> None:
        self.conn.execute("UPDATE prompt_versions SET active = 0 WHERE active = 1")
        self.conn.execute("UPDATE prompt_versions SET active = 1 WHERE version = ?", (version,))
