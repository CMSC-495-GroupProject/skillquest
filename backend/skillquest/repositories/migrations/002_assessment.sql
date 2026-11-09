-- Can-do statements for each level of each skill, and how sure a person is about a self-rating.

CREATE TABLE skill_levels (
    skill_id  INTEGER NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
    level     INTEGER NOT NULL CHECK (level BETWEEN 1 AND 5),
    statement TEXT NOT NULL CHECK (length(statement) BETWEEN 1 AND 200),
    PRIMARY KEY (skill_id, level)
);

ALTER TABLE employee_skills ADD COLUMN confidence TEXT CHECK (confidence IS NULL OR confidence IN ('guess', 'fair', 'sure'));
