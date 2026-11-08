"""LLM ranking behind one interface. The prompt carries only skills, levels, role title and course data:
never names, emails or employee IDs."""
import json
import logging
from dataclasses import dataclass, field
from typing import Protocol

import anthropic
from pydantic import BaseModel, ValidationError

from skillquest.config import Settings

log = logging.getLogger("skillquest.ai")

RANKING_SCHEMA = {
    "type": "object",
    "properties": {
        "ranking": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"training_id": {"type": "integer"}, "reason": {"type": "string"}},
                "required": ["training_id", "reason"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["ranking"],
    "additionalProperties": False,
}


class RecommendationError(Exception):
    """The model could not produce a usable ranking; the caller falls back to rule-based ranking."""


class RankedItem(BaseModel):
    training_id: int
    reason: str


class RankingOutput(BaseModel):
    ranking: list[RankedItem]


@dataclass(frozen=True)
class RankingRequest:
    role_title: str
    gaps: list[dict]          # {"skill", "current", "required", "importance"}
    candidates: list[dict]    # {"training_id", "title", "level", "hours", "teaches": [{"skill", "raises_to"}]}
    instructions: str
    examples: list[dict] = field(default_factory=list)

    def user_message(self) -> str:
        return json.dumps({
            "target_role": self.role_title,
            "skill_gaps": self.gaps,
            "candidate_courses": self.candidates,
            "task": "Rank up to 10 candidate courses, best first, with one reason each.",
        }, separators=(",", ":"))

    def system_prompt(self) -> str:
        if not self.examples:
            return self.instructions
        lines = [self.instructions, "", "Reviewer-approved examples (role, gaps, chosen courses in order):"]
        lines += [json.dumps(e, separators=(",", ":")) for e in self.examples]
        return "\n".join(lines)


class Ranker(Protocol):
    model_version: str | None

    def rank(self, request: RankingRequest) -> list[RankedItem]: ...


class AnthropicRanker:
    def __init__(self, settings: Settings):
        self.model_version = settings.llm_model
        self.client = anthropic.Anthropic(api_key=settings.anthropic_api_key or None,
                                          timeout=settings.llm_timeout_seconds, max_retries=0)

    def rank(self, request: RankingRequest) -> list[RankedItem]:
        try:
            resp = self.client.messages.create(
                model=self.model_version,
                max_tokens=4096,
                system=request.system_prompt(),
                messages=[{"role": "user", "content": request.user_message()}],
                output_config={"effort": "low", "format": {"type": "json_schema", "schema": RANKING_SCHEMA}},
            )
        except anthropic.APITimeoutError as exc:
            raise RecommendationError("model timed out") from exc
        except anthropic.APIStatusError as exc:
            raise RecommendationError(f"model returned HTTP {exc.status_code}") from exc
        except anthropic.APIConnectionError as exc:
            raise RecommendationError("could not reach the model") from exc
        if resp.stop_reason != "end_turn":
            raise RecommendationError(f"model stopped with {resp.stop_reason}")
        text = next((b.text for b in resp.content if b.type == "text"), "")
        try:
            return RankingOutput.model_validate_json(text).ranking
        except ValidationError as exc:
            raise RecommendationError("model output did not match the schema") from exc


class FakeRanker:
    """Deterministic stand-in for tests and demos without a key: ranks candidates by fewest hours first.

    mode lets tests force each failure path: "ok", "error", "invalid_id", "too_few".
    """

    def __init__(self, mode: str = "ok"):
        self.model_version = "fake-1"
        self.mode = mode
        self.requests: list[RankingRequest] = []

    def rank(self, request: RankingRequest) -> list[RankedItem]:
        self.requests.append(request)
        if self.mode == "error":
            raise RecommendationError("forced failure")
        ordered = sorted(request.candidates, key=lambda c: (c["hours"], c["training_id"]))
        items = [RankedItem(training_id=c["training_id"], reason=f"Builds {c['teaches'][0]['skill']} quickly.")
                 for c in ordered[:10]]
        if self.mode == "invalid_id":
            items[0] = RankedItem(training_id=99999, reason="Not in the list.")
        if self.mode == "too_few":
            items = items[:1]
        return items


def build_ranker(settings: Settings) -> Ranker | None:
    """None means rule-based ranking only (SKILLQUEST_LLM=off, or no API key)."""
    if settings.llm_mode == "fake":
        return FakeRanker()
    if settings.llm_mode == "anthropic" and settings.anthropic_api_key:
        return AnthropicRanker(settings)
    if settings.llm_mode == "anthropic":
        log.warning("ANTHROPIC_API_KEY is not set; using rule-based ranking.")
    return None
