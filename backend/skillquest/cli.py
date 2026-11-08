"""Command-line tasks: flask --app skillquest <command>."""
import click
from flask import Flask, current_app

from skillquest import db, seed
from skillquest.ai import evaluation, fairness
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
    @click.option("--load-users", default=0, show_default=True, help="Extra accounts for the load test")
    def seed_db(employees: int, load_users: int):
        """Reset the database to the synthetic seed data (also the demo reset)."""
        conn = db.connect(current_app.config["SETTINGS"].database)
        db.migrate(conn)
        counts = seed.run(conn, employees, load_users)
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

    def _conn():
        return db.connect(current_app.config["SETTINGS"].database)

    @app.cli.command("prompt-list")
    def prompt_list():
        """Show prompt versions with their evaluation results."""
        for v in evaluation.PromptRepository(_conn()).all():
            click.echo(v)

    @app.cli.command("prompt-create")
    @click.argument("name")
    @click.option("--base", default=None, help="Version to copy instructions from (default: active)")
    def prompt_create(name: str, base: str | None):
        """Create a prompt version with examples from resolved reviews and helpful ratings."""
        count = evaluation.create_version(_conn(), name, base)
        click.echo(f"Created {name} with {count} examples. Evaluate it with: flask prompt-evaluate {name}")

    @app.cli.command("prompt-evaluate")
    @click.argument("version")
    @click.option("--activate", is_flag=True, help="Activate the version if it passes")
    def prompt_evaluate(version: str, activate: bool):
        """Top-3 accuracy on the labeled profiles plus the fairness check; activation needs both to pass."""
        conn, settings = _conn(), current_app.config["SETTINGS"]
        with current_app.test_request_context():
            result = evaluation.evaluate(conn, build_ranker(settings), version)
        for p in result.profiles:
            click.echo(f"{p.profile_id} {p.source:10} hits {p.hits}/3  {' | '.join(p.top3)}")
        click.echo(f"top-3 accuracy {result.accuracy:.1%} (target {evaluation.ACCURACY_TARGET:.0%}), "
                   f"fairness {'passed' if result.fairness_passed else 'FAILED'}, "
                   f"{'approved' if result.approved else 'not approved'}")
        if activate and result.approved:
            evaluation.activate(conn, version)
            click.echo(f"{version} is now active.")
        raise SystemExit(0 if result.approved else 1)

    @app.cli.command("prompt-activate")
    @click.argument("version")
    def prompt_activate(version: str):
        """Activate an approved version (also used to roll back)."""
        evaluation.activate(_conn(), version)
        click.echo(f"{version} is now active.")
