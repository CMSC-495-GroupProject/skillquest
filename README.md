# SkillQuest

![CI](https://github.com/CMSC-495-GroupProject/skillquest/actions/workflows/ci.yml/badge.svg)

SkillQuest builds a personalized learning roadmap for an employee. It compares their current skills with the requirements of a target role, ranks training that closes the gaps with a plain-language reason for each course, and tracks progress with milestones and badges. When the suggestions do not fit, a manager or HR reviewer can step in.

CMSC 495 Computer Science Capstone, University of Maryland Global Campus, Fall 2026.

![Recommendations](docs/images/03-recommendations.jpg)

## Features

| For | What they can do |
|---|---|
| Employees | Choose a goal and rate the skills it needs with can-do statements, see roles ranked by how close they are, preview a path with a ready-by date before starting it, ask for a human review, follow a roadmap with milestones, confirm what each course taught them, take an optional quick check, earn badges |
| Managers | Review requests from direct reports, compare gaps with the suggestions, approve or replace the course list, confirm or adjust their reports' skill levels |
| Admins | Import skills and role requirements from HR-system CSV exports, see prompt versions with their accuracy and fairness results, see the anonymous audit summary |

The AI feature (Claude Haiku 5.5) ranks candidate courses and explains each choice. Gap analysis, validation, coverage scoring and the fallback ranking are deterministic code, so the app keeps working, with the same results for the same inputs, when the model is slow, unavailable or not configured.

## Quick start

Requires Python 3.11+, Node.js 20+ and Git. Full steps for Windows, macOS and Linux are in [docs/install.md](docs/install.md).

```bash
git clone https://github.com/CMSC-495-GroupProject/skillquest.git
cd skillquest
python -m venv .venv
# Windows: .venv\Scripts\activate     macOS/Linux: source .venv/bin/activate
pip install -e "backend[dev]"
cp .env.example .env                 # set SKILLQUEST_SECRET_KEY; ANTHROPIC_API_KEY is optional
cd frontend && npm ci && npm run build && cd ..
cd backend
flask --app skillquest seed          # synthetic data and demo accounts
flask --app skillquest run           # open http://127.0.0.1:5000
```

Local demo accounts (synthetic database only), password `SkillQuest495!`:

| Role | Email |
|---|---|
| Employee | `ana@skillquest.test` |
| Manager | `manager@skillquest.test` |
| Admin | `admin@skillquest.test` |

Without an API key, or with `SKILLQUEST_LLM=off`, recommendations use the rule-based ranking and the UI says so.

## Architecture

```mermaid
flowchart LR
    UI["React + TypeScript"] --> API["Flask REST API"]
    API --> S["Profile, roadmap and badges,<br/>feedback and escalation services"]
    API --> AI["AI recommender:<br/>gap analysis, LLM ranking, fallback"]
    AI -->|skills and courses only| LLM[("Claude Haiku 5.5")]
    S --> DAL["Repositories (only SQL)"]
    AI --> DAL
    DAL --> DB[("SQLite")]
```

A modular monolith with strict layers: routes validate and shape JSON, services hold the rules, repositories are the only code that runs SQL. Details and sequence diagrams are in [docs/architecture.md](docs/architecture.md).

## Commands

Run from `backend/` with the virtual environment active.

| Command | Purpose |
|---|---|
| `flask --app skillquest run` | Run the app (serves the built frontend too) |
| `flask --app skillquest seed [--load-users 25]` | Reset to synthetic data; optional load-test accounts |
| `flask --app skillquest fairness-check` | Identical skill profiles must get identical results; prompts must hold no personal data |
| `flask --app skillquest prompt-create v2` | New prompt version with examples from reviewer decisions and helpful ratings |
| `flask --app skillquest prompt-evaluate v2 [--activate]` | Top-3 accuracy on 15 labeled profiles plus the fairness check; activation needs 80% and a pass |
| `flask --app skillquest prompt-activate v1` | Switch to (or roll back to) an approved version |
| `pytest` | Backend tests with coverage settings from `pyproject.toml` |
| `ruff check .` | Lint |

Frontend (`frontend/`): `npm run dev` (hot reload on port 5173, proxies `/api`), `npm test`, `npm run typecheck`, `npm run build`.

API documentation: [docs/api/openapi.yaml](docs/api/openapi.yaml), rendered at <http://127.0.0.1:5000/api/docs> while the app runs.

## Quality

| Check | Where | Result |
|---|---|---|
| Continuous integration | `.github/workflows/ci.yml` on every pull request | ruff, pytest with a 70% coverage gate on services and AI, strict TypeScript check, frontend tests and build, pip-audit and npm audit. Run history: `docs/evidence/ci-runs.txt` |
| Tests | `docs/evidence/coverage.txt` | 127 backend tests, 98% line coverage (services and AI 98%); 37 frontend tests including accessibility checks |
| Releases | `.github/workflows/release.yml` on version tags | Tests, build, packaged app published as a [GitHub Release](https://github.com/CMSC-495-GroupProject/skillquest/releases) |
| Deployment | [Running app, API docs](#deployment-evidence) | The packaged app runs from documented commands; screenshots below |
| AI accuracy | `docs/evidence/prompt-evaluation-v1.txt` | Top-3 accuracy on 15 hand-labeled profiles (target 80%) |
| Fairness | `flask fairness-check` | Identical profiles get identical, repeatable results; no personal data in prompts |
| Performance | `docs/evidence/load_stats.csv` | 25 concurrent users, including role matches and quick checks: 95th percentile 30 ms, 0 failures |
| Model latency | `docs/evidence/llm-latency.txt` | Median 5.5 s uncached, under 1 ms cached; 10 s fallback limit |
| Security | `docs/security/threat-model.md` | STRIDE threats mapped to mitigations and tests |

### Deployment evidence

Every pull request runs the CI pipeline; a version tag runs the release pipeline, which tests, builds and publishes the packaged app on the [Releases](https://github.com/CMSC-495-GroupProject/skillquest/releases) page. The full run history is in [docs/evidence/ci-runs.txt](docs/evidence/ci-runs.txt).

The deployed app serves its API documentation at `/api/docs`:

![SkillQuest API documentation served by the running app](docs/images/16-deployed-api-docs.png)

Screenshots of every screen of the running app are in the [user manual](docs/user-manual.md).

## Documentation

- [Installation guide](docs/install.md)
- [User manual](docs/user-manual.md)
- [Architecture](docs/architecture.md)
- [API (OpenAPI)](docs/api/openapi.yaml)
- Architecture decision records: [LLM ranking](docs/adr/0001-hosted-llm-ranking.md), [modular monolith](docs/adr/0002-modular-monolith.md), [SQLite](docs/adr/0003-sqlite.md), [recommendation timeout](docs/adr/0004-recommendation-timeout.md)
- [Threat model](docs/security/threat-model.md)
- [Changelog](CHANGELOG.md)

## Project structure

```
backend/
  skillquest/        Flask app: api/, services/, ai/, repositories/ (and migrations), domain.py
  tests/             pytest suite
  loadtest/          Locust scenario
frontend/src/        React app: pages/, api/, auth/
docs/                guides, ADRs, OpenAPI, evidence, screenshots
.github/workflows/   CI and release pipelines
```

## Team

| Role | Member |
|---|---|
| Lead Architect | Ryan Barron |
| Interface Designer | Dylan Whitney |
| Integration Lead (AI feature) | Noel Gajo |
| Floating | Cody Poore |

Individual contributions are recorded in the commit history, the pull requests and their reviews, and each member's course reports.

## Data and privacy

All data is synthetic and generated by `backend/skillquest/seed.py`. No real employee data is used. The ranking prompt contains skill names, levels, the role title and course data only.
