# Changelog

All notable changes to SkillQuest. Versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.0.0] - 2026-11-25

Final capstone release: everything since the alpha, with refreshed evidence.

### Measured
- Backend: 127 tests passed, 98% line coverage (48 of 2,061 statements missed); services and AI 98% against a 70% gate
- Frontend: 37 tests passed, including automated accessibility checks; strict type check and production build pass
- 25 concurrent users, including role matches and quick checks: 1,515 requests, 0 failures, median 13 ms, 95th percentile 30 ms
- Model ranking latency unchanged: median 5.48 s uncached, under 1 ms cached; prompt v1 top-3 accuracy 100% with the fairness check passed

### Removed
- The video demo script (`docs/demo-script.md`); the recorded presentation replaces it

### Changed
- The login page's right half is a dark stage with a path to a role that draws itself, the cards that come with it, and the three steps of getting started. It loops, can be paused, pauses in a background tab and stays still for people who ask for reduced motion.
- Getting started is goal first: new employees choose the role they want, then rate only the skills it needs, one at a time. Each level is a can-do statement ("I join several tables and use GROUP BY, subqueries and CTEs on my own") instead of a bare number, and people say how sure they are.
- Recommendations are a preview. Nothing changes until the employee starts the path, and courses they already know can be skipped. A reviewer approving a path the employee has not started makes it their roadmap.
- Finishing a course asks whether the person now has the level it teaches before raising any skill.
- The assessment keeps skills it does not ask about, such as levels imported from the HR system, and saving the same level keeps where it came from.
- New interface across the whole app: a design system with light and dark themes, top navigation with a phone tab bar, and redesigned login, assessment, recommendations, roadmap, achievements, skills, review and admin screens.
- Employees now land on a new home dashboard showing progress, the next course, skill gaps, recent activity and badges.
- The self-assessment is step by step, one skill area at a time, with a review step.
- Reviewers search, add and reorder replacement courses and confirm before resolving.
- Admins can drag and drop CSV files; the audit summary is a chart with a table view.
- The login page shows the product: the form on the left, a still of the Home page on a grey stage beside it (form only on narrow screens).
- New logo: two climbing chevrons with a heavier SkillQuest wordmark, also used for the favicon.
- Navigation is now Home, Roadmap, Catalog and Profile; Skills and Achievements are one Profile page with progress toward locked badges.
- Asking for recommendations for a different role confirms before replacing the roadmap. Home skill gaps update as soon as a course raises a skill.
- The reviewer's course picker lists courses that teach the employee's gaps first.

### Added
- Quick-check history: `GET /employees/{id}/quick-checks` lists past outcomes (skill, level, result, date), newest first, for the employee and their manager.
- Roles that fit you: every role ranked by the hours of courses needed and the skills already met, with filters for your career path and new directions, and up to three roles compared side by side.
- Path preview: each gap with the courses that close it, a route across the milestones, a weekly pace (2, 4 or 6 hours) and a ready-by date, also shown on Home and Roadmap. Home notes when someone falls behind their pace.
- Evidence behind every level on the profile: self-rated (with how sure), from a course, from the HR record, checked or confirmed by the manager.
- Employees can ask their manager to confirm self-rated levels; managers confirm or suggest another level from the Review queue.
- Optional quick check: three questions around a self-rated level, for all 30 skills. A pass marks the level as checked; a miss never lowers it.
- API: `POST /recommendations/{id}/start`, `PUT /employees/{id}/pace`, `GET /employees/{id}/role-matches`, check-ins, confirmations and quick checks. `GET /skills` returns each skill's level statements.
- `GET /api/badges` badge catalog; roadmap items include `updated_at` and `completed_at`; profile skills include `category` and `source`; `/api/training` includes each course's description and skills.
- Automated accessibility checks (axe) in the frontend tests.
- Searchable course catalog with skill and level filters; the header search uses it.
- One page structure everywhere: a small label, a large two-tone title, a stats strip where a page has headline numbers, section headings and the same card style; Home, Catalog, Roadmap, Profile and Admin all follow it.
- Motion and depth across the app: a floating glass top bar, page blocks that rise in one after another, cards that lift on hover, progress bars and rings that fill in, a pulsing in-progress step, and a light sweep on the main button of a page.
- Catalog with your goal, a Start here course, subject-area filters and every course grouped by area.
- Login page: one compact black-and-white composition with an illustration (light and dark versions) and a plain sign-in card.
- SkillQuest logo (an S inside a Q on a rounded tile) in the top bar, on the login page and as the browser icon.
- Target role is chosen visually: a career path, then a level on its ladder, with how many of the role's skills you already meet.
- Home opens with one card: the next course (its description, the skill level it takes you to, hours, provider and level) beside roadmap progress and the milestones up to your target role. Courses switch between To do and Done and open their preview; each skill gap names the course that closes it; the next badge shows its progress.
- Roadmap shows a milestone bar on top and each milestone's courses along a timeline, with the next course raised as a card.
- Catalog cards show level as dots, the skill each course raises, and a Preview cue on hover; subject-area filters show counts; press / to search.
- One typeface throughout and a black-and-white palette (no accent colour).
- Course preview: select a course to see what it teaches against your current levels, similar courses and your roadmap status. The catalog shows **Recommended for** your chosen role and **Featured** courses (most often on roadmaps), in compact cards.
- `/api/training` includes `learners`, how many people have each course on their roadmap.
- Downloadable CSV import templates.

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
