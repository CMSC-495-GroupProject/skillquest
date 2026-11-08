# Demo script (video, 10 to 15 minutes)

Covers every part of the Unit 8 presentation: problem, architecture, live AI demo, implementation decisions, metrics and value.

## Before recording

```bash
cd backend
flask --app skillquest seed       # resets the database to the demo state
flask --app skillquest run
```

Open <http://127.0.0.1:5000> in a clean browser window. Have `docs/architecture.md`, `docs/evidence/` and the GitHub Actions page open in other tabs.

## Script

| Time | Section | What to show and say |
|---|---|---|
| 0:00 | Problem (1 min) | Employees do not know which skills they need for their next role, and generic training does not close their specific gaps. SkillQuest builds a personal, ordered roadmap and keeps a human in the loop |
| 1:00 | Architecture (2 min) | Component diagram in `docs/architecture.md`: React client, Flask API, five services, repositories, SQLite, hosted LLM behind one interface. Modular monolith (ADR-002) and why the LLM replaced the scikit-learn plan (ADR-001) |
| 3:00 | Employee demo (3 min) | Log in as `ana@skillquest.test`. Rate skills (SQL 1, Excel 1, Data Visualization 2, Python 2, Stakeholder Communication 2, Presentation Skills 3). Find courses for **Data Analyst**: point out the gap table, the ranked courses, and that each reason names the gap it closes. Rate one course Helpful. Open the roadmap, start and complete the first course, and show the badge |
| 6:00 | Human in the loop (2 min) | Request **Project Manager**: Negotiation has no course, so the app suggests a review. Ask HR to review with a note. Log in as `manager@skillquest.test`, open the request, replace with three courses and a note. Log back in as Ana and show the roadmap now says the reviewer updated it |
| 8:00 | Fallback and safety (1 min) | Explain the rule-based fallback (no key, timeout, or invalid output) and that the prompt never contains names or emails. Optionally restart with `SKILLQUEST_LLM=off` and show the rule-based notice |
| 9:00 | Admin and evaluation (1.5 min) | Log in as `admin@skillquest.test`: CSV import with a file that has one bad row, prompt versions, audit table. Show `docs/evidence/prompt-evaluation-v1.txt`: top-3 accuracy and the fairness check |
| 10:30 | Quality and metrics (2 min) | GitHub Actions run (lint, tests, coverage gate, type check, build, audits). Numbers: backend and frontend test counts, coverage, the 25-user load test (95th percentile 17 ms, 0 failures), model latency (median about 5.5 s, cached under 1 ms) |
| 12:30 | Value and next steps (1.5 min) | Who benefits and how; known limits (SQLite and the 10,000-user path, synthetic data); next steps (PostgreSQL, SSO, real catalog) |

## Reset between takes

`flask --app skillquest seed` restores the demo state in under a second.
