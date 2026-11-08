# ADR-001: Rank training with a hosted LLM instead of a scikit-learn model

- Status: Accepted
- Date: 2026-11-08
- Supersedes: the scikit-learn similarity ranking in the System Design Specification (section 3)

## Context

The System Design Specification planned a scikit-learn similarity ranking trained on the synthetic seed dataset, with offline retraining from feedback. Building it showed three problems:

- The training signal would be synthetic. A model trained on data the team generated mostly learns the generator's rules, so its "learning" would be hard to defend.
- Each ranked course needs a one-line reason an employee can read. A similarity score does not explain itself, so the reasons would have been templates either way.
- The team has eight weeks and no ML infrastructure. Retraining, versioning and evaluating a model is a project of its own.

## Decision

Gap analysis stays deterministic Python. Ranking the candidate courses and writing the reasons is done by a hosted LLM (Claude Haiku 5.5) behind a narrow `Ranker` interface:

- The prompt carries only skill names, levels, importance, the role title and the candidate courses. No names, emails or IDs of people.
- Output is constrained to a JSON schema and validated: every course must be a candidate, no repeats, at least three when available. Anything else falls back to the rule-based ranking.
- Results are cached by input, so identical profiles always receive identical results.
- The "learning" loop becomes prompt versioning: reviewer decisions and helpful ratings become examples in a new prompt version, which is activated only after it reaches 80% top-3 accuracy on the labeled profiles and passes the fairness check.

## Alternatives considered

| Option | Why not |
|---|---|
| scikit-learn similarity model (original plan) | Synthetic training signal, no natural-language reasons, retraining infrastructure out of scope |
| Rule-based ranking only | Works and is kept as the fallback, but its reasons are templated and it cannot weigh soft factors such as course order |
| Local model through Ollama | Free, but every grader would need a multi-gigabyte model download, and it is slow on most laptops |

## Consequences

- Positive: readable reasons, measured top-3 accuracy of 97.8% and then 100% on prompt v1 (two runs, before and after a wording change), no ML infrastructure, a working fallback when the API is unavailable or no key is configured.
- Negative: recommendations depend on an external provider and cost money (about $0.0004 per uncached request). Latency is seconds rather than milliseconds (see ADR-004). Responses can vary between model versions, which is why prompt versions are evaluated before activation and results are cached.
- The audit log, escalation path, fairness check and accuracy target from the design specification are unchanged.
