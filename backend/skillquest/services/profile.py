"""Profile, skills, self-assessment and career goal."""
import sqlite3

from skillquest.db import transaction
from skillquest.domain import SkillRating
from skillquest.errors import ConflictError, NotFoundError, ValidationError
from skillquest.repositories.catalog import RoleRepository, SkillRepository
from skillquest.repositories.employees import EmployeeRepository


class ProfileService:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn
        self.employees = EmployeeRepository(conn)

    def get_profile(self, employee_id: int) -> dict:
        row = self.employees.row(employee_id)
        if row is None:
            raise NotFoundError("Employee not found.")
        return {"id": row["id"], "name": row["name"], "career_goal_role_id": row["career_goal_role_id"],
                "assessed_at": row["assessed_at"], "pace_hours": row["pace_hours"],
                "skills": self.employees.skills_with_names(employee_id)}

    def update_skills(self, employee_id: int, skills: list[SkillRating]) -> dict:
        self._validate(skills, "skills")
        with transaction(self.conn):
            self.employees.save_skills(employee_id, skills, "self", remove_missing=True)
        return self.get_profile(employee_id)

    def record_assessment(self, employee_id: int, answers: list[SkillRating]) -> dict:
        """Saves the rated skills (level 0 means not yet) and keeps every other skill, such as imported ones."""
        self._validate(answers, "answers")
        with transaction(self.conn):
            self.employees.save_skills(employee_id, answers, "assessment", remove_missing=False)
            self.employees.mark_assessed(employee_id)
        return self.get_profile(employee_id)

    def set_career_goal(self, employee_id: int, role_id: int) -> dict:
        if RoleRepository(self.conn).requirements(role_id) is None:
            raise NotFoundError("Role not found.", field="role_id")
        with transaction(self.conn):
            self.employees.set_career_goal(employee_id, role_id)
        return self.get_profile(employee_id)

    def set_pace(self, employee_id: int, hours: int) -> dict:
        with transaction(self.conn):
            self.employees.set_pace(employee_id, hours)
        return self.get_profile(employee_id)

    def _validate(self, skills: list[SkillRating], field: str) -> None:
        ids = [s.skill_id for s in skills]
        if len(ids) != len(set(ids)):
            raise ConflictError("Each skill can appear only once.", field=field)
        unknown = set(ids) - SkillRepository(self.conn).exists(ids)
        if unknown:
            raise ValidationError(f"Unknown skill_id: {sorted(unknown)[0]}.", field=f"{field}.skill_id")
