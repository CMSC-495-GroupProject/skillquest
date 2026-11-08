"""SkillQuest Flask application factory."""
import logging
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, jsonify, send_from_directory

from skillquest import db, errors
from skillquest.config import BACKEND_DIR, Settings

API_PREFIX = "/api"


def create_app(settings: Settings | None = None) -> Flask:
    if settings is None:
        load_dotenv(BACKEND_DIR.parent / ".env")
        settings = Settings()
    app = Flask(__name__, static_folder=None)
    app.config["SETTINGS"] = settings
    app.config["MAX_CONTENT_LENGTH"] = 1024 * 1024 + 64 * 1024  # 1 MB CSV plus form overhead
    app.config["TESTING"] = settings.testing
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    if not settings.secret_key and not settings.testing:
        app.logger.warning("SKILLQUEST_SECRET_KEY is not set; tokens will stop working when the server restarts.")

    errors.register(app)
    app.teardown_appcontext(db.close_db)

    @app.get(f"{API_PREFIX}/health")
    def health():
        return jsonify(status="ok")

    from skillquest.api import register_blueprints
    register_blueprints(app, API_PREFIX)

    @app.after_request
    def security_headers(resp):
        resp.headers.setdefault("X-Content-Type-Options", "nosniff")
        resp.headers.setdefault("X-Frame-Options", "DENY")
        resp.headers.setdefault("Referrer-Policy", "no-referrer")
        resp.headers.setdefault("Content-Security-Policy",
                                "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'")
        return resp

    _serve_frontend(app, Path(settings.frontend_dist))

    from skillquest.cli import register as register_cli
    register_cli(app)
    return app


def _serve_frontend(app: Flask, dist: Path) -> None:
    """Serves the built React app when frontend/dist exists, so one process runs the whole system."""
    index = dist / "index.html"

    @app.get("/")
    @app.get("/<path:path>")
    def spa(path: str = ""):
        if path.startswith("api/"):
            raise errors.NotFoundError("Not found.")
        if not index.exists():
            return jsonify(message="Frontend not built. Run the Vite dev server or `npm run build`."), 404
        target = dist / path
        if path and target.is_file() and dist in target.resolve().parents:
            return send_from_directory(dist, path)
        return send_from_directory(dist, "index.html")
