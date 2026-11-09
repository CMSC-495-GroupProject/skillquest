"""Request bodies (design spec section 2.4). Unknown fields are rejected by StrictModel."""
import re
from typing import Annotated, Literal

from pydantic import Field, field_validator

from skillquest.domain import SkillRating
from skillquest.errors import StrictModel

PositiveId = Annotated[int, Field(gt=0)]
Level = Annotated[int, Field(ge=1, le=5)]
Confidence = Literal["guess", "fair", "sure"]
EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class LoginBody(StrictModel):
    email: Annotated[str, Field(max_length=254)]
    password: Annotated[str, Field(min_length=8, max_length=128)]

    @field_validator("email")
    @classmethod
    def valid_email(cls, v: str) -> str:
        if not EMAIL.match(v):
            raise ValueError("Enter a valid email address.")
        return v.lower()


class SkillItem(StrictModel):
    skill_id: PositiveId
    proficiency: Level
    confidence: Confidence | None = None

    def rating(self) -> SkillRating:
        return SkillRating(self.skill_id, self.proficiency, self.confidence)


class AssessmentItem(SkillItem):
    proficiency: Annotated[int, Field(ge=0, le=5)]  # 0 = not yet


class SkillsBody(StrictModel):
    skills: Annotated[list[SkillItem], Field(min_length=1, max_length=30)]


class AssessmentBody(StrictModel):
    answers: Annotated[list[AssessmentItem], Field(min_length=1, max_length=30)]


class CareerGoalBody(StrictModel):
    role_id: PositiveId


class PaceBody(StrictModel):
    hours_per_week: Literal[2, 4, 6]


class StartPathBody(StrictModel):
    skipped_training_ids: Annotated[list[PositiveId], Field(max_length=10)] = []


class RecommendationBody(StrictModel):
    employee_id: PositiveId
    target_role_id: PositiveId


class ProgressBody(StrictModel):
    training_id: PositiveId
    status: Literal["in_progress", "completed"]


class FeedbackBody(StrictModel):
    training_id: PositiveId
    event: Literal["helpful", "not_helpful", "dismissed", "completed"]


def _clean_text(v: str | None) -> str | None:
    if v is None:
        return None
    v = re.sub(r"<[^>]*>", "", v).strip()
    return v or None


class EscalateBody(StrictModel):
    reason: Literal["low_confidence", "no_matching_training", "employee_request"]
    comment: Annotated[str | None, Field(max_length=500)] = None

    @field_validator("comment")
    @classmethod
    def strip_html(cls, v: str | None) -> str | None:
        return _clean_text(v)


class CheckAnswer(StrictModel):
    question_id: PositiveId
    choice: Annotated[int, Field(ge=0, le=3)]


class QuickCheckBody(StrictModel):
    answers: Annotated[list[CheckAnswer], Field(min_length=3, max_length=3)]


class CheckinBody(StrictModel):
    answer: Literal["yes", "not_yet"]


class ConfirmationRequestBody(StrictModel):
    skill_ids: Annotated[list[PositiveId], Field(min_length=1, max_length=30)]


class ConfirmationResponseBody(StrictModel):
    accept: bool


class ConfirmationDecisionBody(StrictModel):
    decision: Literal["confirm", "suggest"]
    level: Level | None = None
    note: Annotated[str | None, Field(max_length=500)] = None

    @field_validator("note")
    @classmethod
    def strip_html(cls, v: str | None) -> str | None:
        return _clean_text(v)


class ResolveBody(StrictModel):
    decision: Literal["approve", "replace"]
    training_ids: Annotated[list[PositiveId], Field(max_length=10)] = []
    note: Annotated[str | None, Field(max_length=500)] = None

    @field_validator("note")
    @classmethod
    def strip_html(cls, v: str | None) -> str | None:
        return _clean_text(v)
