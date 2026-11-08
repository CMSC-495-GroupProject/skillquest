import pytest

from skillquest import create_app, db, seed
from skillquest.config import Settings

SECRET = "test-secret-key-that-is-at-least-32-bytes"


@pytest.fixture
def settings(tmp_path):
    return Settings(database=str(tmp_path / "test.db"), secret_key=SECRET, llm_mode="fake",
                    frontend_dist=str(tmp_path / "no-dist"), testing=True)


@pytest.fixture
def app(settings):
    conn = db.connect(settings.database)
    db.migrate(conn)
    seed.run(conn, employees=60)
    conn.close()
    return create_app(settings)


@pytest.fixture
def client(app):
    return app.test_client()


@pytest.fixture
def conn(app, settings):
    c = db.connect(settings.database)
    yield c
    c.close()


def login(client, email="ana@skillquest.test", password=seed.DEMO_PASSWORD):
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.get_json()
    return resp.get_json()


@pytest.fixture
def auth(client):
    """Returns headers for a logged-in user: auth("ana@skillquest.test")."""
    def _auth(email="ana@skillquest.test"):
        token = login(client, email)["token"]
        return {"Authorization": f"Bearer {token}"}
    return _auth
