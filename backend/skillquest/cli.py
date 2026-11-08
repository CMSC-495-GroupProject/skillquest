"""Command-line tasks: flask --app skillquest <command>."""
import click
from flask import Flask, current_app

from skillquest import db, seed
from skillquest.ai import fairness
from skillquest.ai.llm import build_ranker
from skillquest.repositories.recommendations import AuditLog


def register(app: Flask) -> None:
    @app.cli.command("init-db")
    def init_db():
        """Apply database migrations."""
        conn = db.connect(current_app.config["SETTINGS"].database)
        applied = db.migrate(conn)
        click.echo(f"Applied: {', '.join(applied) or 'nothing (up to date)'}")

    @app.cli.command("seed")
    @click.option("--employees", default=500, show_default=True)
    def seed_db(employees: int):
        """Reset the database to the synthetic seed data."""
        conn = db.connect(current_app.config["SETTINGS"].database)
        db.migrate(conn)
        counts = seed.run(conn, employees)
        click.echo(", ".join(f"{v} {k}" for k, v in counts.items()))
        click.echo(f"Demo logins (local only): ana@skillquest.test, manager@skillquest.test, admin@skillquest.test "
                   f"/ {seed.DEMO_PASSWORD}")

    @app.cli.command("fairness-check")
    def fairness_check():
        """Identical skill profiles must get identical results, and prompts must hold no personal data."""
        settings = current_app.config["SETTINGS"]
        conn = db.connect(settings.database)
        with current_app.test_request_context():
            report = fairness.run(conn, build_ranker(settings))
        for name, ok, detail in report.checks:
            click.echo(f"{'PASS' if ok else 'FAIL'}  {name}  {detail if not ok else ''}")
        click.echo("Audit log by role and source:")
        for row in AuditLog(conn).summary():
            click.echo(f"  {row}")
        raise SystemExit(0 if report.passed else 1)
