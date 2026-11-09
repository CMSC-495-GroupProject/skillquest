-- Evidence behind each level: a manager confirmation and a passed quick check. Both clear when the level changes.
ALTER TABLE employee_skills ADD COLUMN confirmed_by INTEGER REFERENCES employees(id);
ALTER TABLE employee_skills ADD COLUMN confirmed_at TEXT;
ALTER TABLE employee_skills ADD COLUMN checked_at TEXT;

-- Finishing a course asks the employee whether they now have the level it teaches, instead of raising it outright.
CREATE TABLE skill_checkins (
    employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    training_id INTEGER NOT NULL REFERENCES training_items(id),
    skill_id    INTEGER NOT NULL REFERENCES skills(id),
    level       INTEGER NOT NULL CHECK (level BETWEEN 1 AND 5),
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    PRIMARY KEY (employee_id, training_id, skill_id)
);

-- An employee asks their manager to confirm a self-rated level; the manager confirms it or suggests another.
CREATE TABLE skill_confirmations (
    id              INTEGER PRIMARY KEY,
    employee_id     INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    skill_id        INTEGER NOT NULL REFERENCES skills(id),
    level           INTEGER NOT NULL CHECK (level BETWEEN 1 AND 5),
    status          TEXT NOT NULL DEFAULT 'open'
                    CHECK (status IN ('open', 'confirmed', 'suggested', 'accepted', 'declined')),
    suggested_level INTEGER CHECK (suggested_level IS NULL OR suggested_level BETWEEN 1 AND 5),
    note            TEXT CHECK (note IS NULL OR length(note) <= 500),
    resolved_by     INTEGER REFERENCES employees(id),
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    resolved_at     TEXT
);
CREATE UNIQUE INDEX one_pending_confirmation ON skill_confirmations(employee_id, skill_id)
    WHERE status IN ('open', 'suggested');
CREATE INDEX idx_confirmations_status ON skill_confirmations(status, created_at);
