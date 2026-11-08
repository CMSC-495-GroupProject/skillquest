"""The OpenAPI specification (docs/api/openapi.yaml) and a Swagger UI page that renders it. No login needed."""
import secrets
from pathlib import Path

from flask import Blueprint, Response

from skillquest.errors import NotFoundError

bp = Blueprint("docs", __name__)

SPEC_PATH = Path(__file__).resolve().parents[3] / "docs" / "api" / "openapi.yaml"
SWAGGER_UI = "https://unpkg.com/swagger-ui-dist@5.17.14"
SWAGGER_CSS_SRI = "sha384-wxLW6kwyHktdDGr6Pv1zgm/VGJh99lfUbzSn6HNHBENZlCN7W602k9VkGdxuFvPn"
SWAGGER_JS_SRI = "sha384-wmyclcVGX/WhUkdkATwhaK1X1JtiNrr2EoYJ+diV3vj4v6OC5yCeSu+yW13SYJep"

PAGE = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>SkillQuest API</title>
  <link rel="stylesheet" href="{ui}/swagger-ui.css" integrity="{css_sri}" crossorigin="anonymous">
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="{ui}/swagger-ui-bundle.js" integrity="{js_sri}" crossorigin="anonymous"></script>
  <script nonce="{nonce}">
    window.ui = SwaggerUIBundle({{url: "openapi.yaml", dom_id: "#swagger-ui", validatorUrl: null}});
  </script>
</body>
</html>
"""


@bp.get("/openapi.yaml")
def openapi_spec():
    if not SPEC_PATH.is_file():
        raise NotFoundError("API specification not found.")
    return Response(SPEC_PATH.read_text(encoding="utf-8"), mimetype="application/yaml")


@bp.get("/docs")
def api_docs():
    nonce = secrets.token_urlsafe(16)
    html = PAGE.format(ui=SWAGGER_UI, css_sri=SWAGGER_CSS_SRI, js_sri=SWAGGER_JS_SRI, nonce=nonce)
    resp = Response(html, mimetype="text/html")
    # Set before the app-wide after_request, whose setdefault then keeps this policy for this page only.
    resp.headers["Content-Security-Policy"] = (
        "default-src 'self'; "
        f"script-src 'self' https://unpkg.com 'nonce-{nonce}'; "
        "style-src 'self' https://unpkg.com 'unsafe-inline'; "
        "img-src 'self' data: https://unpkg.com; "
        "connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
    return resp
