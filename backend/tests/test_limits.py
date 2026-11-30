import os

import pytest
from fastapi import Request
from fastapi.testclient import TestClient

from app.config import load_settings
from app.limits import MAX_BODY_BYTES
from app.main import create_app


@pytest.fixture
def client():
    app = create_app(load_settings(os.environ))

    @app.post("/size")
    async def size(request: Request) -> int:
        return len(await request.body())

    return TestClient(app)


def test_body_at_the_cap_is_accepted(client):
    response = client.post("/size", content=b"x" * MAX_BODY_BYTES)
    assert response.status_code == 200
    assert response.json() == MAX_BODY_BYTES


def test_declared_length_over_the_cap_is_refused(client):
    response = client.post("/size", content=b"x" * (MAX_BODY_BYTES + 1))
    assert response.status_code == 413
    assert response.json() == {"error": "request_entity_too_large"}


def test_chunked_body_over_the_cap_is_refused(client):
    def chunks():
        for _ in range(3):
            yield b"x" * (MAX_BODY_BYTES // 2)

    response = client.post("/size", content=chunks())
    assert "content-length" not in response.request.headers
    assert response.status_code == 413
    assert response.json() == {"error": "request_entity_too_large"}
