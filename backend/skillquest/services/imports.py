"""CSV import of employee skills or role requirements exported from an HR system (design spec 1.6, 2.6)."""
import csv
import io
import sqlite3

from skillquest.db import transaction
from skillquest.errors import PayloadTooLarge, UnsupportedMediaType, ValidationError
from skillquest.repositories.catalog import RoleRepository, SkillRepository
from skillquest.repositories.employees import EmployeeRepository

MAX_BYTES = 1024 * 1024
MAX_REPORTED_ERRORS = 100
HEADERS = {
    "skills": ("employee_id", "skill_id", "proficiency"),
    "requirements": ("role_id", "skill_id", "min_proficiency"),
}
CSV_TYPES = {"text/csv", "application/csv", "application/vnd.ms-excel", "text/plain"}


def import_csv(conn: sqlite3.Connection, kind: str, filename: str, content_type: str, data: bytes) -> dict:
    if kind not in HEADERS:
        raise ValidationError("type must be skills or requirements.", field="type")
    if len(data) > MAX_BYTES:
        raise PayloadTooLarge("The file must be 1 MB or smaller.", field="file")
    if content_type.split(";")[0].strip().lower() not in CSV_TYPES or not filename.lower().endswith(".csv"):
        raise UnsupportedMediaType("Upload a .csv file.", field="file")
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise UnsupportedMediaType("The file must be UTF-8 encoded.", field="file") from None

    reader = csv.DictReader(io.StringIO(text))
    header = tuple(h.strip() for h in (reader.fieldnames or ()))
    missing = [h for h in HEADERS[kind] if h not in header]
    if missing:
        raise ValidationError(f"Missing required column: {', '.join(missing)}. Nothing was imported.", field="file")

    keys = HEADERS[kind]
    first_ids = _existing(conn, kind)
    skill_ids = set(SkillRepository(conn).names())
    good, errors, seen = [], [], set()
    for line, raw in enumerate(reader, start=2):
        row = {k.strip(): (v or "").strip() for k, v in raw.items() if k}
        problem = _check(row, keys, first_ids, skill_ids, seen)
        if problem:
            errors.append({"row": line, "message": problem})
        else:
            good.append(tuple(int(row[k]) for k in keys))
            seen.add((int(row[keys[0]]), int(row[keys[1]])))

    with transaction(conn):
        if kind == "skills":
            repo = EmployeeRepository(conn)
            for employee_id, skill_id, level in good:
                repo.upsert_skill(employee_id, skill_id, level, "import")
        else:
            repo = RoleRepository(conn)
            for role_id, skill_id, level in good:
                repo.replace_requirement(role_id, skill_id, level)
    return {"rows_imported": len(good), "rows_rejected": len(errors), "errors": errors[:MAX_REPORTED_ERRORS]}


def _existing(conn: sqlite3.Connection, kind: str) -> set[int]:
    table = "employees" if kind == "skills" else "roles"
    return {r[0] for r in conn.execute(f"SELECT id FROM {table}")}  # noqa: S608


def _check(row: dict, keys: tuple[str, str, str], first_ids: set[int], skill_ids: set[int], seen: set) -> str | None:
    values = {}
    for k in keys:
        if not row.get(k, "").isdigit() or int(row[k]) <= 0:
            return f"{k} must be a positive whole number"
        values[k] = int(row[k])
    first, skill, level = (values[k] for k in keys)
    if not 1 <= level <= 5:
        return f"{keys[2]} must be 1-5"
    if first not in first_ids:
        return f"unknown {keys[0]} {first}"
    if skill not in skill_ids:
        return f"unknown skill_id {skill}"
    if (first, skill) in seen:
        return "duplicate row"
    return None
