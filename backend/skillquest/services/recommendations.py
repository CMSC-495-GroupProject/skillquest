"""Recommendation orchestration (design spec section 1.2): gaps, candidates, model ranking with validation and
fallback, coverage, cache, audit entry and the employee's active roadmap."""
import hashlib
import json
import logging
import re
import sqlite3
import uuid
from collections.abc import Callable

from flask import current_app, g

from skillquest.ai import gaps as gap_rules
from skillquest.ai.llm import RankedItem, Ranker, RankingRequest, RecommendationError, build_ranker
from skillquest.db import transaction
from skillquest.domain import (
    EmployeeProfile,
    Recommendation,
    RecommendationSet,
    RoleRequirements,
    SkillGap,
    TrainingItem,
)
from skillquest.errors import ConflictError, NotFoundError
from skillquest.repositories.catalog import RoleRepository, SkillRepository, TrainingRepository
from skillquest.repositories.employees import EmployeeRepository
from skillquest.repositories.progress import RoadmapRepository
from skillquest.repositories.recommendations import AuditLog, PromptRepository, RankingCache, RecommendationRepository

log = logging.getLogger("skillquest.ai")
NO_GAPS = "No skill gaps for this role."
INTERNAL_ID = re.compile(r"\b(course|training)[ _]?(id)?\s*#?\d+\b", re.IGNORECASE)


def ranker_for_app() -> Ranker | None:
    """One ranker per app, built from settings on first use (tests can replace it in app.extensions)."""
    ext = current_app.extensions
    if "skillquest_ranker" not in ext:
        ext["skillquest_ranker"] = build_ranker(current_app.config["SETTINGS"])
    return ext["skillquest_ranker"]


class RecommendationService:
    def __init__(self, conn: sqlite3.Connection, ranker: Ranker | None, prompt_version: str | None = None):
        """prompt_version overrides the active prompt (used to evaluate a new version before activation)."""
        self.conn = conn
        self.ranker = ranker
        self.prompt_version = prompt_version
        self.catalog = TrainingRepository(conn)

    def recommend(self, employee_id: int, role_id: int, persist: bool = True) -> RecommendationSet:
        profile = EmployeeRepository(self.conn).get(employee_id)
        if profile is None:
            raise NotFoundError("Employee not found.", field="employee_id")
        reqs = RoleRepository(self.conn).requirements(role_id)
        if reqs is None:
            raise NotFoundError("Role not found.", field="target_role_id")
        if not profile.skills and not profile.assessed_at:
            raise ConflictError("Complete the self-assessment first.")
        result = self.recommend_for_profile(profile, reqs)
        if persist:
            self._save(employee_id, role_id, result)
        return result

    def recommend_for_profile(self, profile: EmployeeProfile, reqs: RoleRequirements) -> RecommendationSet:
        """Ranking without any database writes except the ranking cache."""
        gaps = gap_rules.analyze_gaps(profile, reqs, self.catalog.covered_levels())
        if not gaps:
            return RecommendationSet(str(uuid.uuid4()), "rule_based", None, None, False, (), (), NO_GAPS)
        names = SkillRepository(self.conn).names()
        pool = gap_rules.candidates(gaps, self.catalog.teaching([gap.skill_id for gap in gaps]))
        return self._rank(gaps, pool, names, reqs.role_id, reqs.title)

    def _rank(self, gaps: list[SkillGap], pool: list[TrainingItem], names: dict[int, str], role_id: int,
              role_title: str) -> RecommendationSet:
        prompts = PromptRepository(self.conn)
        prompt = prompts.get(self.prompt_version) if self.prompt_version else prompts.active()
        prompt_version = prompt["version"] if prompt else None
        by_id = {c.id: c for c in pool}
        chosen: list[tuple[TrainingItem, str]] | None = None
        if self.ranker is not None and pool and prompt is not None:
            try:
                ranked = self._model_ranking(gaps, pool, names, role_id, role_title, prompt)
                chosen = self._validated(ranked, by_id, lambda c: gap_rules.reason(c, gaps, names, role_title))
            except RecommendationError as exc:
                log.warning("Model ranking unavailable (%s); using rule-based ranking. request_id=%s",
                            exc, g.get("request_id"))
        source = "model" if chosen is not None else "rule_based"
        if chosen is None:
            chosen = [(c, gap_rules.reason(c, gaps, names, role_title)) for c in gap_rules.rule_based_rank(gaps, pool)]
        cover = gap_rules.coverage(gaps, [c for c, _ in chosen])
        recs = tuple(Recommendation(c.id, c.title, i, why) for i, (c, why) in enumerate(chosen, start=1))
        return RecommendationSet(
            str(uuid.uuid4()), source,
            self.ranker.model_version if source == "model" else None,
            cover if source == "model" else None,
            gap_rules.needs_escalation(gaps, cover), tuple(gaps), recs,
            None if recs else "No courses in the catalog cover these gaps. Ask HR to review.",
            prompt_version if source == "model" else None)

    def _model_ranking(self, gaps, pool, names, role_id, role_title, prompt) -> list[dict]:
        request = RankingRequest(
            role_title=role_title,
            gaps=[{"skill": names[gap.skill_id], "current": gap.current, "required": gap.required,
                   "importance": gap.importance} for gap in gaps],
            candidates=[{"training_id": c.id, "title": c.title, "level": c.level, "hours": c.duration_hours,
                         "teaches": [{"skill": names[s], "raises_to": to} for s, to in c.skills]} for c in pool],
            instructions=prompt["instructions"],
            examples=json.loads(prompt["examples_json"]))
        key = self._cache_key(role_id, gaps, prompt["version"])
        cache = RankingCache(self.conn)
        cached = cache.get(key)
        if cached is not None:
            return cached
        ranked = [item.model_dump() for item in self.ranker.rank(request)]
        # Never cache bad output.
        self._validated([RankedItem(**r) for r in ranked], {c.id: c for c in pool}, lambda c: "")
        with transaction(self.conn):
            cache.put(key, ranked)
        return ranked

    def _cache_key(self, role_id: int, gaps: list[SkillGap], prompt_version: str) -> str:
        material = json.dumps({"role": role_id, "prompt": prompt_version, "model": self.ranker.model_version,
                               "catalog": self.catalog.catalog_version(),
                               "gaps": [(gap.skill_id, gap.current, gap.required, gap.importance) for gap in gaps]})
        return hashlib.sha256(material.encode()).hexdigest()

    @staticmethod
    def _validated(ranked, by_id: dict[int, TrainingItem],
                   plain_reason: Callable[[TrainingItem], str]) -> list[tuple[TrainingItem, str]]:
        """Only catalog courses from the candidate list, no repeats, enough items. Otherwise fall back.
        A reason that leaks an internal course ID is replaced with the rule-based reason."""
        items = [r if isinstance(r, RankedItem) else RankedItem(**r) for r in ranked]
        ids = [r.training_id for r in items]
        if len(ids) != len(set(ids)):
            raise RecommendationError("model repeated a course")
        if any(i not in by_id for i in ids):
            raise RecommendationError("model returned a course that is not a candidate")
        if len(items) < min(gap_rules.MIN_RECOMMENDATIONS, len(by_id)):
            raise RecommendationError("model returned too few courses")
        out = []
        for r in items[:gap_rules.MAX_RECOMMENDATIONS]:
            why = " ".join(r.reason.split())
            if not why or INTERNAL_ID.search(why):
                why = plain_reason(by_id[r.training_id]) or "Closes a skill gap for this role."
            out.append((by_id[r.training_id], why if len(why) <= 200 else why[:197] + "..."))
        return out

    def _save(self, employee_id: int, role_id: int, result: RecommendationSet) -> None:
        employees = EmployeeRepository(self.conn)
        with transaction(self.conn):
            RecommendationRepository(self.conn).save(employee_id, role_id, result)
            AuditLog(self.conn).write(role_id, len(result.gaps), result.source, result.confidence,
                                      result.model_version, result.prompt_version)
            employees.set_career_goal(employee_id, role_id)
            employees.set_active_recommendation(employee_id, result.recommendation_id)
            RoadmapRepository(self.conn).ensure(employee_id, [r.training_id for r in result.recommendations])


def to_json(result: RecommendationSet, names: dict[int, str]) -> dict:
    return {
        "recommendation_id": result.recommendation_id,
        "source": result.source,
        "model_version": result.model_version,
        "confidence": result.confidence,
        "escalation_suggested": result.escalation_suggested,
        "message": result.message,
        "gaps": [{"skill_id": gap.skill_id, "name": names.get(gap.skill_id, ""), "current": gap.current,
                  "required": gap.required, "gap": gap.gap, "matched": gap.matched} for gap in result.gaps],
        "recommendations": [{"training_id": r.training_id, "title": r.title, "priority": r.priority,
                             "reason": r.reason} for r in result.recommendations],
    }
