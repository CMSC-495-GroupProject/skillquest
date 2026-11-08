"""Rule-based gap analysis and ranking. Pure functions: identical inputs always give identical output."""
from skillquest.domain import EmployeeProfile, RoleRequirements, SkillGap, TrainingItem

MAX_RECOMMENDATIONS = 10
MIN_RECOMMENDATIONS = 3
ESCALATION_THRESHOLD = 0.40


def analyze_gaps(profile: EmployeeProfile, requirements: RoleRequirements,
                 covered_levels: dict[int, int]) -> list[SkillGap]:
    """One gap per required skill the employee is below. Unrated skills count as 0.

    matched is False when no course in the catalog reaches the required level, which needs a human.
    Sorted by weighted size (gap x importance), then skill_id, so the order never varies.
    """
    current = profile.proficiency_by_skill()
    gaps = []
    for req in requirements.required_skills:
        have = current.get(req.skill_id, 0)
        if have < req.min_proficiency:
            gaps.append(SkillGap(req.skill_id, have, req.min_proficiency, req.min_proficiency - have,
                                 covered_levels.get(req.skill_id, 0) >= req.min_proficiency, req.importance))
    return sorted(gaps, key=lambda g: (-g.gap * g.importance, g.skill_id))


def candidates(gaps: list[SkillGap], courses: list[TrainingItem]) -> list[TrainingItem]:
    """Courses that raise at least one gap skill above the employee's current level."""
    by_skill = {g.skill_id: g for g in gaps}
    return [c for c in courses if any(s in by_skill and to > by_skill[s].current for s, to in c.skills)]


def _marginal(course: TrainingItem, levels: dict[int, int], gaps: dict[int, SkillGap]) -> float:
    score, target_levels = 0.0, []
    for skill_id, raises_to in course.skills:
        gap = gaps.get(skill_id)
        if gap is None:
            continue
        have = levels[skill_id]
        target_levels.append(have)
        if have < gap.required and raises_to > have:
            score += (min(raises_to, gap.required) - have) * gap.importance
    # A course far above the learner's level is less useful as a next step than a foundation course.
    if target_levels and course.level > min(target_levels) + 2:
        score *= 0.5
    return score


def rule_based_rank(gaps: list[SkillGap], pool: list[TrainingItem], limit: int = MAX_RECOMMENDATIONS
                    ) -> list[TrainingItem]:
    """Greedy: repeatedly take the course that closes the most remaining weighted gap, simulating progress.

    This orders foundations before advanced courses for the same skill and skips courses that add nothing.
    """
    by_skill = {g.skill_id: g for g in gaps}
    levels = {g.skill_id: g.current for g in gaps}
    remaining, picked = list(pool), []
    while remaining and len(picked) < limit:
        best = max(remaining, key=lambda c: (_marginal(c, levels, by_skill), -c.level, -c.duration_hours, -c.id))
        if _marginal(best, levels, by_skill) <= 0:
            break
        picked.append(best)
        remaining.remove(best)
        for skill_id, raises_to in best.skills:
            if skill_id in levels:
                levels[skill_id] = max(levels[skill_id], raises_to)
    return picked


def coverage(gaps: list[SkillGap], chosen: list[TrainingItem]) -> float:
    """Share of gaps whose required level is reached if the employee completes the chosen courses."""
    if not gaps:
        return 1.0
    reached = {}
    for course in chosen:
        for skill_id, raises_to in course.skills:
            reached[skill_id] = max(reached.get(skill_id, 0), raises_to)
    closed = sum(1 for g in gaps if max(g.current, reached.get(g.skill_id, 0)) >= g.required)
    return round(closed / len(gaps), 2)


def reason(course: TrainingItem, gaps: list[SkillGap], skill_names: dict[int, str], role_title: str) -> str:
    """Plain-language reason built from the gaps the course addresses."""
    by_skill = {g.skill_id: g for g in gaps}
    parts = []
    for skill_id, raises_to in course.skills:
        g = by_skill.get(skill_id)
        if g and raises_to > g.current:
            parts.append(f"{skill_names[skill_id]} from {g.current} to {min(raises_to, 5)} (needs {g.required})")
    text = f"Raises {', '.join(parts)} for {role_title}." if parts else f"Supports the {role_title} role."
    return text if len(text) <= 200 else text[:197] + "..."


def needs_escalation(gaps: list[SkillGap], cover: float) -> bool:
    return bool(gaps) and (cover < ESCALATION_THRESHOLD or any(not g.matched for g in gaps))
