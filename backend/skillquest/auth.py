"""Tokens, password checks and role-based access (design spec sections 2.1 and 2.4)."""
import threading
import time
from collections import defaultdict, deque
from collections.abc import Callable
from dataclasses import dataclass
from functools import wraps

import jwt
from flask import current_app, g, request
from werkzeug.security import check_password_hash

from skillquest.errors import Forbidden, NotFoundError, RateLimited, Unauthenticated

ALGORITHM = "HS256"


@dataclass(frozen=True)
class User:
    id: int
    role: str


def issue_token(employee_id: int, role: str) -> tuple[str, int]:
    settings = current_app.config["SETTINGS"]
    now = int(time.time())
    payload = {"sub": str(employee_id), "role": role, "iat": now, "exp": now + settings.token_ttl_seconds}
    return jwt.encode(payload, settings.resolved_secret(), algorithm=ALGORITHM), settings.token_ttl_seconds


def verify_password(password_hash: str, password: str) -> bool:
    return check_password_hash(password_hash, password)


def _decode(token: str) -> User:
    try:
        payload = jwt.decode(token, current_app.config["SETTINGS"].resolved_secret(), algorithms=[ALGORITHM],
                             options={"require": ["sub", "role", "exp"]})
    except jwt.ExpiredSignatureError:
        raise Unauthenticated("Your session has expired. Log in again.") from None
    except jwt.InvalidTokenError:
        raise Unauthenticated("Invalid token.") from None
    return User(int(payload["sub"]), payload["role"])


class _RateLimiter:
    """Per-user sliding window held in memory. Fine for one process; a shared store is needed for several."""

    def __init__(self) -> None:
        self.hits: dict[int, deque[float]] = defaultdict(deque)
        self.lock = threading.Lock()

    def check(self, user_id: int, limit: int) -> None:
        now = time.monotonic()
        with self.lock:
            window = self.hits[user_id]
            while window and now - window[0] > 60:
                window.popleft()
            if len(window) >= limit:
                raise RateLimited("Too many requests. Slow down.", retry_after=max(1, int(60 - (now - window[0]))))
            window.append(now)


def _limiter() -> _RateLimiter:
    return current_app.extensions.setdefault("skillquest_rate_limiter", _RateLimiter())


def login_required(*roles: str) -> Callable:
    """Requires a valid bearer token; optionally restricts to the given roles."""
    def decorator(view: Callable) -> Callable:
        @wraps(view)
        def wrapper(*args, **kwargs):
            header = request.headers.get("Authorization", "")
            if not header.startswith("Bearer ") or len(header) < 8:
                raise Unauthenticated("Log in to continue.")
            user = _decode(header[7:].strip())
            if roles and user.role not in roles:
                raise Forbidden("Your role does not allow this action.")
            _limiter().check(user.id, current_app.config["SETTINGS"].rate_limit_per_minute)
            g.user = user
            return view(*args, **kwargs)
        return wrapper
    return decorator


def current_user() -> User:
    return g.user


def ensure_can_read(employee_row) -> None:
    """Employees read their own data; managers read their direct reports'. Missing and not-yours look the same."""
    user = current_user()
    if employee_row is None:
        raise NotFoundError("Employee not found.")
    if employee_row["id"] == user.id:
        return
    if user.role == "manager" and employee_row["manager_id"] == user.id:
        return
    raise NotFoundError("Employee not found.") if user.role == "employee" else Forbidden("Not your direct report.")


def ensure_is_self(employee_row) -> None:
    """Only the employee may change their own data. Managers get 403, others 404."""
    user = current_user()
    if employee_row is None:
        raise NotFoundError("Employee not found.")
    if employee_row["id"] == user.id:
        return
    if user.role == "manager" and employee_row["manager_id"] == user.id:
        raise Forbidden("Managers can view but not change an employee's data.")
    raise NotFoundError("Employee not found.")
