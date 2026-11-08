"""Command-line tasks: flask --app skillquest <command>."""
import click
from flask import Flask, current_app

from skillquest import db, seed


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
