"""Skills, roles, role requirements and the training catalog."""
import hashlib
import sqlite3

from skillquest.domain import RequiredSkill, RoleRequirements, TrainingItem
from skillquest.repositories.base import Repository


class SkillRepository(Repository[sqlite3.Row]):
    table = "skills"
    columns = frozenset({"category"})

    def to_domain(self, row):
        return row

    def names(self) -> dict[int, str]:
        return {r["id"]: r["name"] for r in self.conn.execute("SELECT id, name FROM skills")}

    def all(self) -> list[dict]:
        """Each skill with its five can-do statements, level 1 first."""
        levels: dict[int, list[str]] = {}
        for r in self.conn.execute("SELECT skill_id, statement FROM skill_levels ORDER BY skill_id, level"):
            levels.setdefault(r["skill_id"], []).append(r["statement"])
        rows = self.conn.execute("SELECT id, name, category, EXISTS (SELECT 1 FROM check_questions q "
                                 "WHERE q.skill_id = skills.id) AS quick_check FROM skills ORDER BY category, name")
        return [{"id": r["id"], "name": r["name"], "category": r["category"], "levels": levels.get(r["id"], []),
                 "quick_check": bool(r["quick_check"])} for r in rows]


class RoleRepository(Repository[sqlite3.Row]):
    table = "roles"
    columns = frozenset({"family", "level"})

    def to_domain(self, row):
        return row

    def all(self) -> list[dict]:
        return [dict(r) for r in self.conn.execute("SELECT id, title, family, level FROM roles ORDER BY family, level")]

    def requirements(self, role_id: int) -> RoleRequirements | None:
        role = self.conn.execute("SELECT id, title FROM roles WHERE id = ?", (role_id,)).fetchone()
        if role is None:
            return None
        rows = self.conn.execute(
            "SELECT skill_id, min_proficiency, importance FROM role_requirements WHERE role_id = ? ORDER BY skill_id",
            (role_id,))
        required = tuple(RequiredSkill(r["skill_id"], r["min_proficiency"], r["importance"]) for r in rows)
        return RoleRequirements(role["id"], role["title"], required)

    def replace_requirement(self, role_id: int, skill_id: int, min_proficiency: int) -> None:
        self.conn.execute(
            "INSERT INTO role_requirements (role_id, skill_id, min_proficiency) VALUES (?, ?, ?) "
            "ON CONFLICT (role_id, skill_id) DO UPDATE SET min_proficiency = excluded.min_proficiency",
            (role_id, skill_id, min_proficiency))


class TrainingRepository(Repository[TrainingItem]):
    table = "training_items"
    columns = frozenset({"level"})

    def to_domain(self, row) -> TrainingItem:
        skills = self.conn.execute(
            "SELECT skill_id, raises_to FROM training_skills WHERE training_id = ? ORDER BY skill_id", (row["id"],))
        return TrainingItem(row["id"], row["title"], row["description"], row["provider"], row["duration_hours"],
                            row["level"], tuple((s["skill_id"], s["raises_to"]) for s in skills))

    def teaching(self, skill_ids: list[int]) -> list[TrainingItem]:
        """Courses that teach at least one of the given skills, ordered by id."""
        if not skill_ids:
            return []
        marks = ",".join("?" * len(skill_ids))
        rows = self.conn.execute(
            f"SELECT DISTINCT t.* FROM training_items t JOIN training_skills s ON s.training_id = t.id "  # noqa: S608
            f"WHERE s.skill_id IN ({marks}) ORDER BY t.id", skill_ids)
        return [self.to_domain(r) for r in rows]

    def covered_levels(self) -> dict[int, int]:
        """Highest level any course raises each skill to."""
        rows = self.conn.execute("SELECT skill_id, MAX(raises_to) AS top FROM training_skills GROUP BY skill_id")
        return {r["skill_id"]: r["top"] for r in rows}

    def by_ids(self, ids: list[int]) -> dict[int, TrainingItem]:
        if not ids:
            return {}
        marks = ",".join("?" * len(ids))
        rows = self.conn.execute(f"SELECT * FROM training_items WHERE id IN ({marks})", ids)  # noqa: S608
        return {r["id"]: self.to_domain(r) for r in rows}

    def catalog_version(self) -> str:
        """Changes whenever the catalog changes, so cached rankings are not reused across catalog edits."""
        rows = self.conn.execute("SELECT training_id, skill_id, raises_to FROM training_skills "
                                 "ORDER BY training_id, skill_id").fetchall()
        return hashlib.sha256(repr([tuple(r) for r in rows]).encode()).hexdigest()[:12]
