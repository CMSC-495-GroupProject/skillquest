# ADR-003: SQLite for the course timeline, with a PostgreSQL path

- Status: Accepted
- Date: 2026-10-25 (Unit 2 backlog), confirmed 2026-11-08

## Context

The project runs locally from documented commands (Unit 2 decision), with synthetic data and a tested target of 25 concurrent users. The scenario in the course assignment mentions 10,000 concurrent users.

## Decision

Use SQLite through the standard library, configured for concurrent reads and serialized writes:

- WAL journal mode and a 5-second busy timeout
- `BEGIN IMMEDIATE` for writes, so writers wait instead of failing midway
- A locked database returns 503 with `Retry-After`
- Numbered SQL migrations, and parameterized queries only

## Alternatives considered

PostgreSQL handles concurrent writes and scales much further, but it adds a server to install for every developer and grader.

## Consequences

- Zero setup: the database is a file created by `flask --app skillquest seed`.
- Measured at 25 concurrent users: 95th percentile 17 ms, no failures (`docs/evidence/load_stats.csv`).
- Write throughput is limited to one writer at a time. Supporting 10,000 users means moving to PostgreSQL. Because only the repositories run SQL, the change is confined to `backend/skillquest/repositories` and `backend/skillquest/db.py`. The SQL is mostly portable; `INSERT OR IGNORE`, `strftime` and partial indexes would need PostgreSQL equivalents.
