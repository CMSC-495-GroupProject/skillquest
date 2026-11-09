"""Every role ranked by how close the employee is to it, using the rule-based course choice (no model call)."""
import sqlite3

from skillquest.ai import gaps as gap_rules
from skillquest.errors import NotFoundError
from skillquest.repositories.catalog import RoleRepository, SkillRepository, TrainingRepository
from skillquest.repositories.employees import EmployeeRepository


def role_matches(conn: sqlite3.Connection, employee_id: int) -> dict:
    """For each role: skills met, the skills still to grow, and the hours of the courses that would close the gaps.

    Ordered by hours to ready, then by the share of skills already met, so the closest roles come first.
    """
    profile = EmployeeRepository(conn).get(employee_id)
    if profile is None:
        raise NotFoundError("Employee not found.")
    roles = RoleRepository(conn)
    names = SkillRepository(conn).names()
    training = TrainingRepository(conn)
    catalog, covered = training.list(), training.covered_levels()
    have = profile.proficiency_by_skill()
    out = []
    for role in roles.all():
        reqs = roles.requirements(role["id"])
        gaps = gap_rules.analyze_gaps(profile, reqs, covered)
        chosen = gap_rules.rule_based_rank(gaps, gap_rules.candidates(gaps, catalog))
        missing = {g.skill_id for g in gaps}
        out.append({
            "role_id": role["id"], "title": role["title"], "family": role["family"], "level": role["level"],
            "required": len(reqs.required_skills), "met": len(reqs.required_skills) - len(gaps),
            "met_skills": [names[r.skill_id] for r in reqs.required_skills
                           if r.skill_id not in missing and have.get(r.skill_id)],
            "gaps": [{"skill_id": g.skill_id, "name": names[g.skill_id], "current": g.current, "required": g.required}
                     for g in gaps],
            "hours": sum(c.duration_hours for c in chosen),
            "course_ids": [c.id for c in chosen],
        })
    out.sort(key=lambda m: (m["hours"], -m["met"] / max(m["required"], 1), m["level"], m["role_id"]))
    return {"goal_role_id": profile.career_goal_role_id, "roles": out}
