"""One error format for every endpoint (design spec sections 2.1 and 2.5)."""
import logging
import sqlite3
import uuid
from typing import TypeVar

from flask import Flask, Response, g, jsonify, request
from pydantic import BaseModel, ConfigDict
from pydantic import ValidationError as PydanticValidationError
from werkzeug.exceptions import HTTPException

log = logging.getLogger("skillquest")
MAX_JSON_BYTES = 100 * 1024
M = TypeVar("M", bound=BaseModel)


class ApiError(Exception):
    status = 400
    code = "VALIDATION_ERROR"

    def __init__(self, message: str, field: str | None = None, retry_after: int | None = None):
        super().__init__(message)
        self.message = message
        self.field = field
        self.retry_after = retry_after


class ValidationError(ApiError):
    pass


class Unauthenticated(ApiError):
    status, code = 401, "UNAUTHENTICATED"


class InvalidCredentials(ApiError):
    status, code = 401, "INVALID_CREDENTIALS"


class Forbidden(ApiError):
    status, code = 403, "FORBIDDEN"


class NotFoundError(ApiError):
    status, code = 404, "NOT_FOUND"


class ConflictError(ApiError):
    status, code = 409, "CONFLICT"


class PayloadTooLarge(ApiError):
    status, code = 413, "PAYLOAD_TOO_LARGE"


class UnsupportedMediaType(ApiError):
    status, code = 415, "UNSUPPORTED_MEDIA_TYPE"


class RateLimited(ApiError):
    status, code = 429, "RATE_LIMITED"


class ServiceUnavailable(ApiError):
    status, code = 503, "SERVICE_UNAVAILABLE"


class StrictModel(BaseModel):
    """Request bodies reject unknown fields."""
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True)


def parse_json(model: type[M]) -> M:
    if request.content_length and request.content_length > MAX_JSON_BYTES:
        raise PayloadTooLarge("Request body must be 100 KB or smaller.")
    if not request.is_json:
        raise UnsupportedMediaType("Content-Type must be application/json.")
    data = request.get_json(silent=True)
    if data is None:
        raise ValidationError("Request body is not valid JSON.")
    try:
        return model.model_validate(data)
    except PydanticValidationError as exc:
        first = exc.errors()[0]
        field = ".".join(str(p) for p in first["loc"] if not isinstance(p, int)) or None
        message = _message(first)
        raise ValidationError(message, field=field) from None


def _message(err: dict) -> str:
    kind = err["type"]
    if kind == "extra_forbidden":
        return "Unknown field."
    if kind == "missing":
        return "This field is required."
    return err["msg"]


def error_body(code: str, message: str, field: str | None = None) -> dict:
    return {"error": {"code": code, "message": message, "field": field, "request_id": g.get("request_id")}}


def _respond(status: int, code: str, message: str, field: str | None = None,
             retry_after: int | None = None) -> tuple[Response, int]:
    resp = jsonify(error_body(code, message, field))
    if retry_after is not None:
        resp.headers["Retry-After"] = str(retry_after)
    return resp, status


def register(app: Flask) -> None:
    @app.before_request
    def _request_id() -> None:
        g.request_id = uuid.uuid4().hex[:8]

    @app.after_request
    def _headers(resp: Response) -> Response:
        resp.headers["X-Request-ID"] = g.get("request_id", "")
        return resp

    @app.errorhandler(ApiError)
    def _api_error(exc: ApiError):
        return _respond(exc.status, exc.code, exc.message, exc.field, exc.retry_after)

    @app.errorhandler(HTTPException)
    def _http_error(exc: HTTPException):
        codes = {404: "NOT_FOUND", 405: "VALIDATION_ERROR", 413: "PAYLOAD_TOO_LARGE", 415: "UNSUPPORTED_MEDIA_TYPE"}
        messages = {404: "Not found.", 405: "Method not allowed.", 413: "Upload is too large."}
        status = exc.code or 500
        return _respond(status, codes.get(status, "VALIDATION_ERROR"), messages.get(status, exc.description or ""))

    @app.errorhandler(sqlite3.OperationalError)
    def _db_busy(exc: sqlite3.OperationalError):
        if "locked" in str(exc) or "busy" in str(exc):
            return _respond(503, "SERVICE_UNAVAILABLE", "The database is busy. Try again shortly.", retry_after=2)
        return _unexpected(exc)

    @app.errorhandler(Exception)
    def _unexpected(exc: Exception):
        log.exception("Unhandled error request_id=%s", g.get("request_id"))
        return _respond(500, "INTERNAL_ERROR", "Something went wrong. Report this request ID if it keeps happening.")
