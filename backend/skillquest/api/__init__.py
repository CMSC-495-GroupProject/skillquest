"""REST API blueprints. Routes validate input, call services and shape JSON; they hold no business rules."""
from flask import Flask


def register_blueprints(app: Flask, prefix: str) -> None:
    from skillquest.api import accounts, catalog, employees, recommendations

    for module in (accounts, catalog, employees, recommendations):
        app.register_blueprint(module.bp, url_prefix=prefix)
