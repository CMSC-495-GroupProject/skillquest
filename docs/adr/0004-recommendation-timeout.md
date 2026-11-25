# ADR-004: Raise the recommendation timeout from 2 s to 10 s

- Status: Accepted
- Date: 2026-11-08

## Context

The System Design Specification said the recommender falls back to rule-based ranking if it takes longer than 2 seconds. That number assumed a local scikit-learn model. With a hosted LLM (ADR-001), measured latency for an uncached ranking is a median of 5.48 s and a maximum of 6.68 s over eight calls (`docs/evidence/llm-latency.txt`). A 2-second limit would make every uncached request fall back, so the AI feature would never run.

## Decision

- The model call has a 10-second timeout (`SKILLQUEST_LLM_TIMEOUT`) with no retries, then falls back to rule-based ranking and still returns 200.
- Every other endpoint keeps the 2-second target (95th percentile measured at 17 ms; 30 ms in the 2026-11-11 run that added role matches and quick checks).
- Rankings are cached by input, so repeat requests for the same gaps return in under a millisecond.
- The UI shows a loading message saying ranking can take up to 10 seconds.

## Alternatives considered

| Option | Why not |
|---|---|
| Keep 2 s | The AI path would effectively never be used |
| Stream partial results | Adds complexity to the client and the validation step, which needs the complete list |
| Precompute rankings for every role | 50 roles times every possible gap profile is not feasible, and profiles change |

## Consequences

The first recommendation for a new profile takes a few seconds. The non-functional requirement is restated as: 95% of non-ranking responses under 2 s, and ranking under 10 s or a rule-based fallback.
