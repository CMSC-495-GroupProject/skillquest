"""REST API blueprints. Routes validate input, call services and shape JSON; they hold no business rules."""
from flask import Flask


def register_blueprints(app: Flask, prefix: str) -> None:
    return None
