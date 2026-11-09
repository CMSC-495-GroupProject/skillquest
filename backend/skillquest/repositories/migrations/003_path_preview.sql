-- Recommendations are previews until the employee starts them; courses they already know can be skipped.

ALTER TABLE recommendations ADD COLUMN started_at TEXT;

CREATE TABLE recommendation_skips (
    recommendation_id TEXT NOT NULL REFERENCES recommendations(id) ON DELETE CASCADE,
    training_id       INTEGER NOT NULL REFERENCES training_items(id),
    PRIMARY KEY (recommendation_id, training_id)
);

-- Hours of learning a week, used for ready-by dates.
ALTER TABLE employees ADD COLUMN pace_hours INTEGER NOT NULL DEFAULT 4 CHECK (pace_hours IN (2, 4, 6));

-- Roadmaps that already exist were started when they were created.
UPDATE recommendations SET started_at = created_at
WHERE id IN (SELECT active_recommendation_id FROM employees WHERE active_recommendation_id IS NOT NULL);
