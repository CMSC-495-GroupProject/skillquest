"""Offline prompt evaluation and versioning (learning loop L3-L5, adapted for an LLM).

A new prompt version gets the active instructions plus examples learned from reviewer decisions and helpful
feedback. It is activated only if top-3 accuracy on the labeled profiles is at least 80% and the fairness check
passes. Older versions stay available for rollback. Never reachable through the API."""
import json
import sqlite3
from dataclasses import dataclass
from importlib import resources

from skillquest.ai import fairness
from skillquest.ai.llm import Ranker
from skillquest.db import transaction
from skillquest.domain import EmployeeProfile, SkillRating
from skillquest.repositories.catalog import RoleRepository, SkillRepository, TrainingRepository
from skillquest.repositories.progress import EscalationRepository, FeedbackRepository
from skillquest.repositories.recommendations import PromptRepository
from skillquest.services.recommendations import RecommendationService

ACCURACY_TARGET = 0.80


@dataclass
class ProfileResult:
    profile_id: str
    source: str
    top3: list[str]
    hits: int


@dataclass
class EvaluationResult:
    version: str
    accuracy: float
    fairness_passed: bool
    profiles: list[ProfileResult]

    @property
    def approved(self) -> bool:
        return self.accuracy >= ACCURACY_TARGET and self.fairness_passed


def load_profiles() -> dict:
    return json.loads(resources.files("skillquest.ai").joinpath("data/eval_profiles.json").read_text("utf-8"))


def evaluate(conn: sqlite3.Connection, ranker: Ranker | None, version: str) -> EvaluationResult:
    """Accuracy = share of top-3 recommendations, across all profiles, that teach a labeled priority skill."""
    if PromptRepository(conn).get(version) is None:
        raise ValueError(f"Unknown prompt version {version}")
    skill_ids = {name: sid for sid, name in SkillRepository(conn).names().items()}
    roles = {r["title"]: r["id"] for r in RoleRepository(conn).all()}
    courses = {c.id: c for c in TrainingRepository(conn).list()}
    svc = RecommendationService(conn, ranker, prompt_version=version)
    results, hits, total = [], 0, 0
    for p in load_profiles()["profiles"]:
        profile = EmployeeProfile(0, p["id"], None,
                                  tuple(SkillRating(skill_ids[s], lvl) for s, lvl in sorted(p["skills"].items())))
        rec = svc.recommend_for_profile(profile, RoleRepository(conn).requirements(roles[p["role"]]))
        priority = {skill_ids[s] for s in p["priority_skills"]}
        top3 = list(rec.recommendations[:3])
        h = sum(1 for r in top3 if priority & set(courses[r.training_id].raises()))
        hits, total = hits + h, total + len(top3)
        results.append(ProfileResult(p["id"], rec.source, [r.title for r in top3], h))
    report = fairness.run(conn, ranker, prompt_version=version)
    accuracy = round(hits / total, 3) if total else 0.0
    outcome = EvaluationResult(version, accuracy, report.passed, results)
    with transaction(conn):
        PromptRepository(conn).record_evaluation(version, outcome.accuracy, outcome.fairness_passed, outcome.approved)
    return outcome


def create_version(conn: sqlite3.Connection, name: str, base: str | None = None) -> int:
    """Copies the base instructions and adds examples from resolved reviews and helpful ratings. No personal data:
    examples hold role titles, gap skill names and course titles only. Returns the number of examples."""
    prompts = PromptRepository(conn)
    source = prompts.get(base) if base else prompts.active()
    if source is None:
        raise ValueError("No base prompt version found")
    if prompts.get(name) is not None:
        raise ValueError(f"Prompt version {name} already exists")
    skill_names = SkillRepository(conn).names()
    role_titles = {r["id"]: r["title"] for r in RoleRepository(conn).all()}
    titles = {c.id: c.title for c in TrainingRepository(conn).list()}
    examples = []
    for e in EscalationRepository(conn).labeled_examples():
        if e["decision"] == "replace" and e["training_ids"]:
            examples.append({"role": role_titles[e["role_id"]],
                             "gaps": [skill_names[g["skill_id"]] for g in e["gaps"]],
                             "chosen_courses": [titles[t] for t in e["training_ids"] if t in titles]})
    for f in FeedbackRepository(conn).helpful_examples():
        examples.append({"role": role_titles[f["role_id"]], "rated_helpful": titles.get(f["training_id"], "")})
    with transaction(conn):
        prompts.create(name, source["instructions"], examples[:20])
    return len(examples[:20])


def activate(conn: sqlite3.Connection, version: str) -> None:
    row = PromptRepository(conn).get(version)
    if row is None or not row["approved"]:
        raise ValueError(f"Prompt version {version} is not approved; evaluate it first")
    with transaction(conn):
        PromptRepository(conn).activate(version)
