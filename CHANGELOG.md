# Changelog

All notable changes to SkillQuest. Versions follow [Semantic Versioning](https://semver.org/).

## [0.1.0-alpha] - 2026-11-08

Alpha release for CMSC 495 Unit 5. All core MVP features and the AI feature are working.

### Added
- Login with one-hour tokens, failed-login limiting and role-based access for employees, managers and admins
- Skills self-assessment, skill editing and career goal
- Deterministic gap analysis against a target role's requirements
- AI course ranking with Claude Haiku 5.5: structured output, validation against the catalog, plain-language reasons, caching, and a rule-based fallback when the model is unavailable, slow or invalid
- Coverage score and escalation suggestion when gaps are not covered
- Roadmap with milestones, progress tracking, and badges
- Feedback on recommended courses
- Review queue for managers: approve suggestions or replace them with a chosen list
- Admin CSV import of employee skills and role requirements, prompt version and audit views
- Prompt versioning with offline evaluation: 80% top-3 accuracy and a fairness check required before activation
- React and TypeScript client for all three roles
- Synthetic seed data (500 employees, 50 roles, 30 skills, 40 courses) and load-test accounts
- CI: lint, tests, coverage gate, type check, build and dependency audits on every pull request; tagged releases are packaged and published
- Documentation: installation guide, user manual, architecture, OpenAPI specification, architecture decision records, threat model, demo script

### Measured
- Prompt v1 top-3 accuracy 100% (45 of 45) on 15 labeled profiles after naming courses by title only, 97.8% before that wording change; fairness check passed
- 25 concurrent users: 95th percentile 17 ms, 0 failures
- Model ranking latency: median 5.5 s, cached under 1 ms
