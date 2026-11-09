-- An optional quick check: one question per level for a skill. Only the outcome of a check is stored, never answers.

CREATE TABLE check_questions (
    id           INTEGER PRIMARY KEY,
    skill_id     INTEGER NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
    level        INTEGER NOT NULL CHECK (level BETWEEN 1 AND 5),
    prompt       TEXT NOT NULL,
    snippet      TEXT,
    options_json TEXT NOT NULL,
    answer       INTEGER NOT NULL CHECK (answer BETWEEN 0 AND 3),
    code         INTEGER NOT NULL DEFAULT 0,
    UNIQUE (skill_id, level)
);

CREATE TABLE check_results (
    id            INTEGER PRIMARY KEY,
    employee_id   INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    skill_id      INTEGER NOT NULL REFERENCES skills(id),
    claimed_level INTEGER NOT NULL CHECK (claimed_level BETWEEN 1 AND 5),
    result        TEXT NOT NULL CHECK (result IN ('matched', 'higher', 'lower')),
    created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
