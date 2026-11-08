"""Roadmap statuses, badges, feedback events and escalations."""
import json
import sqlite3


class RoadmapRepository:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn

    def statuses(self, employee_id: int) -> dict[int, str]:
        return {t: row["status"] for t, row in self.rows(employee_id).items()}

    def rows(self, employee_id: int) -> dict[int, sqlite3.Row]:
        rows = self.conn.execute("SELECT training_id, status, updated_at, completed_at FROM roadmap_items "
                                 "WHERE employee_id = ?", (employee_id,))
        return {r["training_id"]: r for r in rows}

    def ensure(self, employee_id: int, training_ids: list[int]) -> None:
        self.conn.executemany("INSERT OR IGNORE INTO roadmap_items (employee_id, training_id) VALUES (?, ?)",
                              [(employee_id, t) for t in training_ids])

    def set_status(self, employee_id: int, training_id: int, status: str) -> None:
        self.conn.execute(
            "UPDATE roadmap_items SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), "
            "completed_at = CASE WHEN ? = 'completed' THEN strftime('%Y-%m-%dT%H:%M:%SZ', 'now') ELSE NULL END "
            "WHERE employee_id = ? AND training_id = ?", (status, status, employee_id, training_id))

    def completed_count(self, employee_id: int) -> int:
        return self.conn.execute("SELECT COUNT(*) FROM roadmap_items WHERE employee_id = ? AND status = 'completed'",
                                 (employee_id,)).fetchone()[0]


class BadgeRepository:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn

    def earned(self, employee_id: int) -> list[sqlite3.Row]:
        return self.conn.execute(
            "SELECT b.id, b.code, b.name, b.description, eb.earned_on FROM employee_badges eb "
            "JOIN badges b ON b.id = eb.badge_id WHERE eb.employee_id = ? ORDER BY eb.earned_on, b.id",
            (employee_id,)).fetchall()

    def award(self, employee_id: int, code: str, earned_on: str) -> str | None:
        """Returns the badge name if it was newly earned."""
        badge = self.conn.execute("SELECT id, name FROM badges WHERE code = ?", (code,)).fetchone()
        if badge is None:
            return None
        cur = self.conn.execute("INSERT OR IGNORE INTO employee_badges (employee_id, badge_id, earned_on) "
                                "VALUES (?, ?, ?)", (employee_id, badge["id"], earned_on))
        return badge["name"] if cur.rowcount else None


class FeedbackRepository:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn

    def record(self, recommendation_id: str, employee_id: int, training_id: int, event: str) -> None:
        self.conn.execute("INSERT OR IGNORE INTO feedback_events (recommendation_id, employee_id, training_id, event) "
                          "VALUES (?, ?, ?, ?)", (recommendation_id, employee_id, training_id, event))

    def helpful_examples(self) -> list[dict]:
        """Role and course pairs employees rated helpful, used as prompt examples. No personal data."""
        rows = self.conn.execute(
            "SELECT r.role_id, f.training_id, COUNT(*) AS votes FROM feedback_events f "
            "JOIN recommendations r ON r.id = f.recommendation_id WHERE f.event = 'helpful' "
            "GROUP BY r.role_id, f.training_id HAVING votes >= 1 ORDER BY votes DESC LIMIT 20")
        return [dict(r) for r in rows]


class EscalationRepository:
    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn

    def create(self, recommendation_id: str, employee_id: int, reason: str, comment: str | None) -> sqlite3.Row:
        cur = self.conn.execute("INSERT INTO escalations (recommendation_id, employee_id, reason, comment) "
                                "VALUES (?, ?, ?, ?)", (recommendation_id, employee_id, reason, comment))
        return self.get(cur.lastrowid)

    def get(self, escalation_id: int) -> sqlite3.Row | None:
        return self.conn.execute("SELECT * FROM escalations WHERE id = ?", (escalation_id,)).fetchone()

    def page(self, status: str, manager_id: int | None, page: int, page_size: int) -> tuple[int, list[sqlite3.Row]]:
        """Oldest first. manager_id None means every employee (admin view)."""
        where, args = "e.status = ?", [status]
        if manager_id is not None:
            where += " AND emp.manager_id = ?"
            args.append(manager_id)
        base = f"FROM escalations e JOIN employees emp ON emp.id = e.employee_id WHERE {where}"  # noqa: S608
        total = self.conn.execute(f"SELECT COUNT(*) {base}", args).fetchone()[0]  # noqa: S608
        rows = self.conn.execute(f"SELECT e.*, emp.name AS employee_name {base} ORDER BY e.created_at, e.id "  # noqa: S608
                                 "LIMIT ? OFFSET ?", [*args, page_size, (page - 1) * page_size]).fetchall()
        return total, rows

    def resolve(self, escalation_id: int, resolver_id: int, decision: str, training_ids: list[int],
                note: str | None) -> bool:
        """Only an open escalation can be resolved; returns False if someone else resolved it first."""
        cur = self.conn.execute(
            "UPDATE escalations SET status = 'resolved', decision = ?, training_ids_json = ?, note = ?, "
            "resolved_by = ?, resolved_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ? AND status = 'open'",
            (decision, json.dumps(training_ids), note, resolver_id, escalation_id))
        return cur.rowcount == 1

    def labeled_examples(self) -> list[dict]:
        """Reviewer decisions as (role, gaps, chosen courses) examples. Comments and names are never included."""
        rows = self.conn.execute(
            "SELECT r.role_id, r.gaps_json, e.decision, e.training_ids_json FROM escalations e "
            "JOIN recommendations r ON r.id = e.recommendation_id WHERE e.status = 'resolved' "
            "ORDER BY e.resolved_at DESC LIMIT 20")
        return [{"role_id": r["role_id"], "gaps": json.loads(r["gaps_json"]), "decision": r["decision"],
                 "training_ids": json.loads(r["training_ids_json"])} for r in rows]
