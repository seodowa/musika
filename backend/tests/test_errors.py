import os

import pytest
from fastapi.testclient import TestClient

from app.config import load_settings
from app.main import create_app


@pytest.fixture
def client():
    app = create_app(load_settings(os.environ))

    @app.get("/boom")
    def boom() -> None:
        raise RuntimeError("secret internal path /srv/musika")

    @app.get("/count")
    def count(n: int) -> int:
        return n

    return TestClient(app, raise_server_exceptions=False)


def test_unknown_route_returns_minimal_error(client):
    response = client.get("/nope")
    assert response.status_code == 404
    assert response.json() == {"error": "not_found"}


def test_wrong_method_keeps_allow_header(client):
    response = client.post("/health")
    assert response.status_code == 405
    assert response.json() == {"error": "method_not_allowed"}
    assert response.headers["allow"] == "GET"


def test_invalid_input_hides_validation_detail(client):
    response = client.get("/count", params={"n": "abc"})
    assert response.status_code == 422
    assert response.json() == {"error": "unprocessable_entity"}


def test_crash_hides_internals_and_logs_them(client, caplog):
    response = client.get("/boom")
    assert response.status_code == 500
    assert response.json() == {"error": "internal_server_error"}
    assert "secret internal path" in caplog.text
