"""Immutable data contracts passed between layers (design spec section 2.8)."""
from dataclasses import dataclass, field
from typing import Literal

Source = Literal["model", "rule_based", "reviewer"]
RoadmapStatus = Literal["not_started", "in_progress", "completed"]
Confidence = Literal["guess", "fair", "sure"]


@dataclass(frozen=True)
class SkillRating:
    skill_id: int
    proficiency: int
    confidence: Confidence | None = None


@dataclass(frozen=True)
class EmployeeProfile:
    id: int
    name: str
    career_goal_role_id: int | None
    skills: tuple[SkillRating, ...]
    manager_id: int | None = None
    assessed_at: str | None = None

    def proficiency_by_skill(self) -> dict[int, int]:
        return {s.skill_id: s.proficiency for s in self.skills}


@dataclass(frozen=True)
class RequiredSkill:
    skill_id: int
    min_proficiency: int
    importance: int = 2


@dataclass(frozen=True)
class RoleRequirements:
    role_id: int
    title: str
    required_skills: tuple[RequiredSkill, ...]


@dataclass(frozen=True)
class SkillGap:
    skill_id: int
    current: int
    required: int
    gap: int
    matched: bool
    importance: int = 2


@dataclass(frozen=True)
class TrainingItem:
    id: int
    title: str
    description: str
    provider: str
    duration_hours: int
    level: int
    skills: tuple[tuple[int, int], ...] = ()  # (skill_id, raises_to)

    def raises(self) -> dict[int, int]:
        return dict(self.skills)


@dataclass(frozen=True)
class Recommendation:
    training_id: int
    title: str
    priority: int
    reason: str


@dataclass(frozen=True)
class RecommendationSet:
    recommendation_id: str
    source: Source
    model_version: str | None
    confidence: float | None
    escalation_suggested: bool
    gaps: tuple[SkillGap, ...]
    recommendations: tuple[Recommendation, ...]
    message: str | None = None
    prompt_version: str | None = None


@dataclass(frozen=True)
class RoadmapItem:
    training_id: int
    title: str
    priority: int
    status: RoadmapStatus
    milestone: str
    reason: str = ""
    updated_at: str | None = None
    completed_at: str | None = None


@dataclass(frozen=True)
class Roadmap:
    employee_id: int
    target_role_id: int | None
    progress_pct: float
    items: tuple[RoadmapItem, ...]
    source: Source | None = None
    recommendation_id: str | None = None
    started_at: str | None = None


@dataclass(frozen=True)
class ProgressResult:
    progress_pct: float
    badges_earned: tuple[str, ...] = field(default_factory=tuple)


@dataclass(frozen=True)
class Badge:
    badge_id: int
    name: str
    description: str
    earned_on: str
