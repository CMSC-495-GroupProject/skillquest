# Architecture

SkillQuest is a modular monolith (ADR-002): one Flask application with strict internal layers, a React client it serves, and SQLite for storage (ADR-003). Course ranking uses a hosted LLM behind a narrow interface, with a deterministic fallback (ADR-001).

## Components

```mermaid
flowchart LR
    UI["React + TypeScript client"] -->|JSON over HTTP, bearer token| API["Flask REST API<br/>validation, auth, routing"]
    API --> PS["Profile service"]
    API --> JS["Job requirements<br/>(catalog repositories)"]
    API --> RS["Roadmap and badges service"]
    API --> FE["Feedback and escalation service"]
    API --> AI["AI recommender<br/>gap analysis, ranking, fallback"]
    AI -->|skills, levels, role, courses only| LLM[("Claude Haiku 5.5<br/>hosted LLM")]
    PS --> DAL["Repositories<br/>(only layer that runs SQL)"]
    JS --> DAL
    RS --> DAL
    FE --> DAL
    AI --> DAL
    DAL --> DB[("SQLite")]
    CSV["Admin CSV upload<br/>(HR system export)"] --> API
    EVAL["Offline: prompt-create,<br/>prompt-evaluate, fairness-check"] --> DAL
    EVAL --> AI
```

## Modules

| Module | Path | Responsibility |
|---|---|---|
| API layer | `backend/skillquest/api/` | Parse and validate requests (`schemas.py`), check access, call one service, shape JSON |
| Auth | `backend/skillquest/auth.py` | Tokens, role checks, per-user rate limit |
| Errors | `backend/skillquest/errors.py` | One error format, request IDs, status mapping |
| Profile service | `backend/skillquest/services/profile.py` | Skills, self-assessment, career goal |
| Accounts | `backend/skillquest/services/accounts.py` | Login and failed-login limiting |
| Recommendation service | `backend/skillquest/services/recommendations.py` | Orchestrates gaps, candidates, ranking, validation, cache, audit, roadmap activation |
| AI rules | `backend/skillquest/ai/gaps.py` | Deterministic gap analysis, greedy rule-based ranking, coverage score |
| LLM client | `backend/skillquest/ai/llm.py` | `Ranker` interface, Anthropic and fake implementations |
| Evaluation | `backend/skillquest/ai/evaluation.py`, `fairness.py` | Prompt versions, top-3 accuracy, fairness check |
| Roadmap service | `backend/skillquest/services/roadmap.py` | Roadmap, milestones, progress, badges |
| Feedback and escalation | `backend/skillquest/services/feedback.py`, `escalation.py` | Ratings, review queue, reviewer roadmaps |
| CSV import | `backend/skillquest/services/imports.py` | Validated bulk import of skills and requirements |
| Repositories | `backend/skillquest/repositories/` | All SQL, migrations |
| Domain | `backend/skillquest/domain.py` | Frozen dataclasses passed between layers |
| Client | `frontend/src/` | Pages per role, typed API client, session handling |

Boundaries enforced in code: services never import each other's repositories for writing, the recommender cannot modify employee profiles, and offline evaluation commands are not reachable through the API.

## Getting a recommendation

```mermaid
sequenceDiagram
    actor E as Employee
    participant UI as React client
    participant API as Flask API
    participant R as Recommendation service
    participant G as Gap rules
    participant L as Claude Haiku 5.5
    participant DB as SQLite
    E->>UI: Choose target role
    UI->>API: POST /api/recommendations
    API->>API: Authenticate, validate, own data only
    API->>R: recommend(employee, role)
    R->>DB: Profile, requirements, catalog
    R->>G: analyze_gaps, candidates
    alt cached ranking for these gaps
        R->>DB: ranking_cache hit
    else model available
        R->>L: Gaps and candidate courses (no personal data), JSON schema
        L-->>R: Ranked course IDs with reasons
        R->>R: Validate IDs, count, reasons
    else error, timeout over 10 s, or invalid output
        R->>G: rule_based_rank
    end
    R->>R: Coverage score, escalation_suggested
    R->>DB: Recommendation set, audit entry, active roadmap
    API-->>UI: 200 RecommendationSet (source model or rule_based)
```

## Escalation to a reviewer

```mermaid
sequenceDiagram
    actor E as Employee
    actor M as Manager
    participant API as Flask API
    participant S as Escalation service
    participant DB as SQLite
    E->>API: POST /api/recommendations/{id}/escalate
    API->>S: create (one open review per recommendation)
    S->>DB: escalation status open
    M->>API: GET /api/escalations?status=open
    M->>API: GET /api/escalations/{id} (gaps next to suggestions)
    M->>API: PUT /api/escalations/{id} approve or replace
    S->>DB: Resolve if still open (first reviewer wins)
    alt replace
        S->>DB: Reviewer recommendation set becomes the roadmap
    end
    E->>API: GET /api/employees/{id}/roadmap (updated_by_reviewer)
```

## Learning loop (prompt versions)

```mermaid
flowchart TD
    A["Employees rate courses<br/>Managers resolve reviews"] --> B["feedback_events and escalations<br/>(no free text, no names)"]
    B --> C["flask prompt-create v2<br/>examples from decisions and ratings"]
    C --> D["flask prompt-evaluate v2<br/>15 labeled profiles + fairness check"]
    D -->|top-3 accuracy at least 80% and fairness passes| E["Approved, can be activated"]
    D -->|otherwise| F["Stays a draft"]
    E --> G["flask prompt-activate v2"]
    G --> H["Recommendations use v2<br/>(v1 kept for rollback)"]
```

## Data model

Key tables (see `backend/skillquest/repositories/migrations/001_initial.sql`): `employees`, `skills`, `employee_skills`, `roles`, `role_requirements`, `training_items`, `training_skills`, `recommendations`, `recommendation_items`, `roadmap_items`, `badges`, `employee_badges`, `feedback_events`, `escalations`, `audit_log`, `prompt_versions`, `ranking_cache`, `login_failures`.
