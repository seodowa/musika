import os
from typing import Annotated

import pytest
from fastapi import Depends
from fastapi.testclient import TestClient

from app.auth import require_key
from app.config import load_settings
from app.main import create_app

KEY = os.environ["API_KEY"]


@pytest.fixture
def client():
    app = create_app(load_settings(os.environ))

    @app.get("/private")
    def private(_: Annotated[None, Depends(require_key)]) -> str:
        return "ok"

    return TestClient(app)


def test_right_key_reaches_the_route(client):
    response = client.get("/private", headers={"Authorization": f"Bearer {KEY}"})
    assert response.status_code == 200


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Authorization": "Bearer wrong-key"},
        {"Authorization": f"Bearer {KEY[:-1]}"},
        {"Authorization": f"Bearer {KEY}x"},
        {"Authorization": f"Basic {KEY}"},
        {"Authorization": "Bearer ключ".encode()},
    ],
    ids=["missing", "wrong", "prefix", "longer", "wrong-scheme", "non-ascii"],
)
def test_anything_else_gets_401(client, headers):
    response = client.get("/private", headers=headers)
    assert response.status_code == 401
    assert response.json() == {"error": "unauthorized"}
    assert response.headers["www-authenticate"] == "Bearer"
