-- SkillQuest schema. Timestamps are UTC ISO 8601 text; dates are YYYY-MM-DD.

CREATE TABLE skills (
    id          INTEGER PRIMARY KEY,
    name        TEXT NOT NULL UNIQUE,
    category    TEXT NOT NULL
);

CREATE TABLE roles (
    id          INTEGER PRIMARY KEY,
    title       TEXT NOT NULL UNIQUE,
    family      TEXT NOT NULL,
    level       INTEGER NOT NULL CHECK (level BETWEEN 1 AND 4)
);

CREATE TABLE role_requirements (
    role_id         INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    skill_id        INTEGER NOT NULL REFERENCES skills(id),
    min_proficiency INTEGER NOT NULL CHECK (min_proficiency BETWEEN 1 AND 5),
    importance      INTEGER NOT NULL DEFAULT 2 CHECK (importance BETWEEN 1 AND 3),
    PRIMARY KEY (role_id, skill_id)
);

CREATE TABLE employees (
    id                      INTEGER PRIMARY KEY,
    name                    TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
    email                   TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash           TEXT NOT NULL,
    role                    TEXT NOT NULL CHECK (role IN ('employee', 'manager', 'admin')),
    department              TEXT NOT NULL DEFAULT '',
    manager_id              INTEGER REFERENCES employees(id),
    career_goal_role_id     INTEGER REFERENCES roles(id),
    assessed_at             TEXT,
    active_recommendation_id TEXT,
    created_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_employees_manager ON employees(manager_id);

CREATE TABLE employee_skills (
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    skill_id    INTEGER NOT NULL REFERENCES skills(id),
    proficiency INTEGER NOT NULL CHECK (proficiency BETWEEN 1 AND 5),
    source      TEXT NOT NULL DEFAULT 'self' CHECK (source IN ('self', 'assessment', 'import', 'training')),
    updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    PRIMARY KEY (employee_id, skill_id)
);

CREATE TABLE training_items (
    id              INTEGER PRIMARY KEY,
    title           TEXT NOT NULL UNIQUE,
    description     TEXT NOT NULL DEFAULT '',
    provider        TEXT NOT NULL DEFAULT '',
    duration_hours  INTEGER NOT NULL CHECK (duration_hours > 0),
    level           INTEGER NOT NULL CHECK (level BETWEEN 1 AND 5)
);

CREATE TABLE training_skills (
    training_id INTEGER NOT NULL REFERENCES training_items(id) ON DELETE CASCADE,
    skill_id    INTEGER NOT NULL REFERENCES skills(id),
    raises_to   INTEGER NOT NULL CHECK (raises_to BETWEEN 1 AND 5),
    PRIMARY KEY (training_id, skill_id)
);
CREATE INDEX idx_training_skills_skill ON training_skills(skill_id);

CREATE TABLE prompt_versions (
    version         TEXT PRIMARY KEY,
    instructions    TEXT NOT NULL,
    examples_json   TEXT NOT NULL DEFAULT '[]',
    top3_accuracy   REAL,
    fairness_passed INTEGER,
    approved        INTEGER NOT NULL DEFAULT 0,
    active          INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE UNIQUE INDEX one_active_prompt ON prompt_versions(active) WHERE active = 1;

CREATE TABLE recommendations (
    id                   TEXT PRIMARY KEY,
    employee_id          INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    role_id              INTEGER NOT NULL REFERENCES roles(id),
    source               TEXT NOT NULL CHECK (source IN ('model', 'rule_based', 'reviewer')),
    model_version        TEXT,
    prompt_version       TEXT,
    confidence           REAL CHECK (confidence BETWEEN 0 AND 1),
    escalation_suggested INTEGER NOT NULL DEFAULT 0,
    gaps_json            TEXT NOT NULL,
    message              TEXT,
    created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_recommendations_employee ON recommendations(employee_id);

CREATE TABLE recommendation_items (
    recommendation_id TEXT NOT NULL REFERENCES recommendations(id) ON DELETE CASCADE,
    training_id       INTEGER NOT NULL REFERENCES training_items(id),
    priority          INTEGER NOT NULL CHECK (priority >= 1),
    reason            TEXT NOT NULL CHECK (length(reason) <= 200),
    PRIMARY KEY (recommendation_id, training_id),
    UNIQUE (recommendation_id, priority)
);

CREATE TABLE roadmap_items (
    employee_id  INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    training_id  INTEGER NOT NULL REFERENCES training_items(id),
    status       TEXT NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started', 'in_progress', 'completed')),
    updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    completed_at TEXT,
    PRIMARY KEY (employee_id, training_id)
);

CREATE TABLE badges (
    id          INTEGER PRIMARY KEY,
    code        TEXT NOT NULL UNIQUE,
    name        TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL
);

CREATE TABLE employee_badges (
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    badge_id    INTEGER NOT NULL REFERENCES badges(id),
    earned_on   TEXT NOT NULL,
    PRIMARY KEY (employee_id, badge_id)
);

CREATE TABLE feedback_events (
    id                INTEGER PRIMARY KEY,
    recommendation_id TEXT NOT NULL REFERENCES recommendations(id) ON DELETE CASCADE,
    employee_id       INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    training_id       INTEGER NOT NULL REFERENCES training_items(id),
    event             TEXT NOT NULL CHECK (event IN ('helpful', 'not_helpful', 'dismissed', 'completed')),
    created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    UNIQUE (recommendation_id, training_id, event)
);

CREATE TABLE escalations (
    id                INTEGER PRIMARY KEY,
    recommendation_id TEXT NOT NULL REFERENCES recommendations(id) ON DELETE CASCADE,
    employee_id       INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    reason            TEXT NOT NULL CHECK (reason IN ('low_confidence', 'no_matching_training', 'employee_request')),
    comment           TEXT CHECK (comment IS NULL OR length(comment) <= 500),
    status            TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
    decision          TEXT CHECK (decision IS NULL OR decision IN ('approve', 'replace')),
    training_ids_json TEXT NOT NULL DEFAULT '[]',
    note              TEXT CHECK (note IS NULL OR length(note) <= 500),
    resolved_by       INTEGER REFERENCES employees(id),
    created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    resolved_at       TEXT
);
CREATE UNIQUE INDEX one_open_escalation ON escalations(recommendation_id) WHERE status = 'open';
CREATE INDEX idx_escalations_status ON escalations(status, created_at);

-- Aggregate only: no employee identifiers, so outcomes can be reviewed across groups.
CREATE TABLE audit_log (
    id             INTEGER PRIMARY KEY,
    role_id        INTEGER NOT NULL,
    gap_count      INTEGER NOT NULL,
    source         TEXT NOT NULL,
    confidence     REAL,
    model_version  TEXT,
    prompt_version TEXT,
    created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- Ranking results keyed by a hash of the inputs, so identical profiles get identical results.
CREATE TABLE ranking_cache (
    cache_key     TEXT PRIMARY KEY,
    response_json TEXT NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE login_failures (
    email        TEXT NOT NULL COLLATE NOCASE,
    attempted_at REAL NOT NULL
);
CREATE INDEX idx_login_failures ON login_failures(email, attempted_at);
