# SkillQuest threat model (STRIDE)

Scope: the SkillQuest web app as built (React client, Flask API, five services, SQLite, the hosted LLM call, CSV import). Reviewed against the CIA triad and STRIDE at each module boundary.

## Assets

| Asset | Why it matters |
|---|---|
| Employee skill profiles and roadmaps | Personal career data; drives development decisions |
| Credentials and login tokens | Access to every employee's data |
| Role requirements and training catalog | Wrong data produces wrong recommendations for everyone |
| Prompt versions and the audit log | Control and evidence of the AI's behavior |
| Anthropic API key | Billing and abuse risk |

## Trust boundaries

1. Browser to Flask API (untrusted input, bearer tokens)
2. Flask API to SQLite (only the repositories run SQL)
3. Recommendation service to the hosted LLM (data leaves the system; output comes back untrusted)
4. Admin upload to CSV import (untrusted files)
5. Offline scripts (seed, prompt evaluation) to the database (admin-only, not reachable through the API)

## Threats and mitigations

| STRIDE | Threat | Boundary | Mitigation in the code | Test |
|---|---|---|---|---|
| Spoofing | Password guessing | 1 | Hashed passwords (Werkzeug scrypt), 5 failures per email in 15 minutes returns 429, same message for unknown email and wrong password, a hash is checked even for unknown emails to equalize timing | `test_five_failures_lock_the_email`, `test_wrong_password_and_unknown_email_look_the_same` |
| Spoofing | Forged or expired token | 1 | HS256 tokens signed with `SKILLQUEST_SECRET_KEY`, required `sub`, `role` and `exp` claims, one-hour lifetime | `test_missing_bad_and_expired_tokens`, `test_token_for_deleted_or_tampered_role_is_rejected` |
| Tampering | SQL injection | 2 | Parameterized queries only; table names are constants; filters are allow-listed | `test_sql_injection_attempt_is_just_bad_input`, `test_repository_filters_reject_unknown_columns` |
| Tampering | Malformed or oversized input | 1, 4 | Pydantic strict models reject unknown fields and wrong types; 100 KB JSON limit; 1 MB CSV limit; CSV rows validated one by one inside a transaction | `test_error_format_for_validation`, `test_body_over_100kb`, `test_import_rejections` |
| Tampering | Prompt injection through course text or employee comments | 3 | Comments are never sent to the model; course text is passed as JSON data with an instruction to treat it as data; output must be valid JSON matching a schema, every course ID must be a candidate, and reasons that leak IDs are replaced | `test_falls_back_to_rule_based`, `test_reason_that_leaks_a_course_id_is_replaced` |
| Repudiation | A reviewer denies changing a roadmap | 1 | Escalations store `resolved_by`, `resolved_at`, decision and courses; reviewer roadmaps are saved as their own recommendation set with source `reviewer` | `test_escalation_flow_replace_rebuilds_roadmap` |
| Repudiation | Untraceable AI outcomes | 3 | Aggregate audit entry per recommendation with source, model, prompt version and confidence (no employee identifiers); request IDs in every error response and log line | `test_recommendations_endpoint_end_to_end` |
| Information disclosure | One employee reads another's data | 1 | Employees act only on their own records; managers read only direct reports and cannot change them; other employees' records return 404 | `test_employee_cannot_see_others`, `test_manager_cannot_read_non_reports` |
| Information disclosure | Personal data sent to the LLM provider | 3 | The prompt holds only skill names, levels, the role title and course data; no names, emails or IDs | `test_prompt_has_no_personal_data`, fairness check |
| Information disclosure | Personal data or tokens in logs and errors | 1 | Logs carry request IDs and error classes only; 500 responses never include details | `test_logs_hold_no_personal_data_or_tokens`, `test_unexpected_error_hides_details` |
| Information disclosure | API key leak | 3 | Key read only from the environment, `.env` is git-ignored, never logged; CI uses a fake model | CI runs with `SKILLQUEST_LLM=fake` |
| Denial of service | Request flooding | 1 | 60 requests a minute per user; 429 with `Retry-After` | `test_per_user_rate_limit` |
| Denial of service | Slow or failing LLM | 3 | 10 s timeout, no retries, rule-based fallback returns 200; cached results return in under a millisecond | `test_falls_back_to_rule_based`, `docs/evidence/llm-latency.txt` |
| Denial of service | Database lock contention | 2 | WAL mode, 5 s busy timeout, `BEGIN IMMEDIATE` for writes, locked database returns 503 with `Retry-After` | `test_database_busy_maps_to_503`, load test |
| Elevation of privilege | Employee calls manager or admin endpoints | 1 | Role checks on every route (`login_required(roles)`); prompt evaluation and activation are CLI-only | `test_escalation_validation_and_access`, `test_import_rejections` |
| Elevation of privilege | Clickjacking or script injection in the UI | 1 | `X-Frame-Options: DENY`, `Content-Security-Policy: default-src 'self'`, React escapes output, comments and notes have HTML stripped | `test_security_headers_on_every_response` |

## Highest-priority threat

**Information disclosure across employees** carries the most impact: career data is personal, and a broken access check would expose all of it. Every route that takes an employee ID goes through one of two checks (`ensure_can_read` or `ensure_is_self`), and the tests cover each role.

## AI-specific risks

- **Bias:** recommendations use only skills, proficiency and the target role. The fairness check confirms that two employees with identical skills but different names, departments and managers get identical, repeatable results. It runs on every prompt version before activation.
- **Hallucinated courses:** impossible to surface, because output IDs must come from the candidate list.
- **Over-reliance:** recommendations support decisions and never change profiles or promotion status. Low coverage or an uncovered skill suggests a human review.

## Known limits

- The per-user rate limiter lives in process memory; several API instances would need a shared store such as Redis.
- SQLite fits the tested 25 concurrent users; the 10,000-user scenario requires PostgreSQL and horizontal scaling (see ADR-003).
- The Flask development server is used locally; a production deployment would run behind a WSGI server with TLS.
- Seed and evaluation labels are synthetic; real HR data would need a privacy impact assessment first.
