"""Settings read from environment variables (a local .env file is loaded by the app factory)."""
import os
import secrets
from dataclasses import dataclass, field
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


@dataclass(frozen=True)
class Settings:
    database: str = field(
        default_factory=lambda: _env("SKILLQUEST_DB", str(BACKEND_DIR / "instance" / "skillquest.db")))
    secret_key: str = field(default_factory=lambda: _env("SKILLQUEST_SECRET_KEY"))
    token_ttl_seconds: int = 3600
    llm_mode: str = field(default_factory=lambda: _env("SKILLQUEST_LLM", "anthropic"))  # anthropic | fake | off
    llm_model: str = field(default_factory=lambda: _env("SKILLQUEST_LLM_MODEL", "claude-haiku-5-5"))
    llm_timeout_seconds: float = field(default_factory=lambda: float(_env("SKILLQUEST_LLM_TIMEOUT", "10")))
    anthropic_api_key: str = field(default_factory=lambda: _env("ANTHROPIC_API_KEY"), repr=False)
    frontend_dist: str = field(default_factory=lambda: _env("SKILLQUEST_FRONTEND_DIST",
                                                            str(BACKEND_DIR.parent / "frontend" / "dist")))
    cors_origin: str = field(default_factory=lambda: _env("SKILLQUEST_CORS_ORIGIN", "http://localhost:5173"))
    rate_limit_per_minute: int = 60
    testing: bool = False

    def resolved_secret(self) -> str:
        """A fixed key is required outside tests; without one, tokens stop working when the server restarts."""
        return self.secret_key or _EPHEMERAL_SECRET


_EPHEMERAL_SECRET = secrets.token_hex(32)
