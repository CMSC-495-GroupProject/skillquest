"""The OpenAPI specification covers every API route, and the spec and docs page are served."""
import re

from skillquest.api.docs import SPEC_PATH

HTTP_METHODS = {"get", "put", "post", "delete", "patch"}
NOT_IN_SPEC = {"/api/openapi.yaml", "/api/docs"}


def _spec_operations(text: str) -> set[tuple[str, str]]:
    """(path, method) pairs from the YAML text: path keys at 2 spaces under paths:, methods at 4 spaces."""
    operations, path, in_paths = set(), None, False
    for line in text.splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        if re.match(r"^\S", line):
            in_paths = line.rstrip() == "paths:"
            path = None
            continue
        if not in_paths:
            continue
        if m := re.match(r"^  (/\S*):\s*$", line):
            path = m.group(1)
        elif (m := re.match(r"^    ([a-z]+):\s*$", line)) and path and m.group(1) in HTTP_METHODS:
            operations.add((path, m.group(1)))
    return operations


def _flask_operations(app) -> set[tuple[str, str]]:
    operations = set()
    for rule in app.url_map.iter_rules():
        if not rule.rule.startswith("/api") or rule.rule in NOT_IN_SPEC or rule.endpoint == "static":
            continue
        path = re.sub(r"<(?:[^:<>]+:)?([^<>]+)>", r"{\1}", rule.rule.removeprefix("/api"))
        for method in rule.methods - {"HEAD", "OPTIONS"}:
            operations.add((path, method.lower()))
    return operations


def test_spec_documents_every_api_route(app):
    spec = _spec_operations(SPEC_PATH.read_text(encoding="utf-8"))
    routes = _flask_operations(app)
    assert len(routes) >= 24  # 23 blueprint routes plus /health
    missing = sorted(routes - spec)
    assert not missing, f"Routes missing from docs/api/openapi.yaml: {missing}"
    assert ("/employees/{employee_id}/profile", "get") in spec


def test_spec_is_served_as_yaml(client):
    resp = client.get("/api/openapi.yaml")
    assert resp.status_code == 200
    assert resp.mimetype == "application/yaml"
    assert resp.get_data(as_text=True).startswith("openapi:")


def test_docs_page_renders_swagger_ui_with_its_own_csp(client):
    resp = client.get("/api/docs")
    assert resp.status_code == 200
    assert resp.mimetype == "text/html"
    html = resp.get_data(as_text=True)
    assert "swagger-ui" in html
    assert "swagger-ui-dist@5.17.14/swagger-ui-bundle.js" in html
    assert "swagger-ui-dist@5.17.14/swagger-ui.css" in html
    csp = resp.headers["Content-Security-Policy"]
    assert "unpkg.com" in csp
    nonce = re.search(r"'nonce-([^']+)'", csp).group(1)
    assert f'nonce="{nonce}"' in html
    assert resp.headers["X-Frame-Options"] == "DENY"


def test_other_responses_keep_the_default_csp(client):
    assert "unpkg.com" not in client.get("/api/health").headers["Content-Security-Policy"]
