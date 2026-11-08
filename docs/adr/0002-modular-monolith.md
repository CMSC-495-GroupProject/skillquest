# ADR-002: Modular monolith over microservices

- Status: Accepted
- Date: 2026-11-03 (System Design Specification), confirmed 2026-11-08

## Context

SkillQuest has five services (profile, job requirements, roadmap and badges, feedback and escalation, AI recommender), a data access layer and a React client. The team is small, the timeline is eight weeks, and the code must be maintainable by junior developers.

## Decision

Build one deployable Flask application with strict internal boundaries:

- Routes (`backend/skillquest/api`) validate input and shape JSON. They hold no business rules.
- Services (`backend/skillquest/services`, `backend/skillquest/ai`) hold the rules and never write SQL.
- Repositories (`backend/skillquest/repositories`) are the only code that runs SQL.
- Layers exchange frozen dataclasses (`backend/skillquest/domain.py`).

## Alternatives considered

Microservices would let each service scale and deploy on its own, but they add network calls, separate pipelines and distributed debugging that the team cannot absorb in eight weeks (Fowler, 2015, "MonolithFirst").

## Consequences

- One process to run, test and debug. Flask also serves the built React app.
- The whole application scales as one unit. The API is stateless apart from the in-process rate limiter, so several instances can run behind a load balancer once the limiter moves to a shared store.
- Services can be extracted later along the existing module boundaries.
