import os

import pytest
from fastapi.testclient import TestClient

from app.config import load_settings
from app.main import create_app
from app.routers.upstream import get_gateway
from app.schemas.lyrics import Lyrics

AUTH = {"Authorization": f"Bearer {os.environ['API_KEY']}"}
WORDS = Lyrics(text="Line one\nLine two", source="Source: Musixmatch")


class FakeGateway:
    def __init__(self, found: Lyrics | None = WORDS, fail: bool = False) -> None:
        self.found = found
        self.fail = fail
        self.calls: list[str] = []

    def lyrics(self, video_id: str) -> Lyrics | None:
        self.calls.append(video_id)
        if self.fail:
            raise RuntimeError("upstream said: secret detail")
        return self.found


def client_with(gateway: FakeGateway) -> TestClient:
    app = create_app(load_settings(os.environ))
    app.dependency_overrides[get_gateway] = lambda: gateway
    return TestClient(app)


def test_lyrics_come_back_with_their_source():
    gateway = FakeGateway()
    response = client_with(gateway).get("/lyrics/aaaaaaaaaa1", headers=AUTH)
    assert response.status_code == 200
    assert response.json() == {"text": "Line one\nLine two", "source": "Source: Musixmatch"}
    assert gateway.calls == ["aaaaaaaaaa1"]


def test_song_without_lyrics_is_404():
    response = client_with(FakeGateway(found=None)).get("/lyrics/aaaaaaaaaa1", headers=AUTH)
    assert response.status_code == 404
    assert response.json() == {"error": "not_found"}


def test_lyrics_need_the_key():
    gateway = FakeGateway()
    assert client_with(gateway).get("/lyrics/aaaaaaaaaa1").status_code == 401
    assert gateway.calls == []


@pytest.mark.parametrize("video_id", ["short", "aaaaaaaaaa12", "aaaaaaaaa%201", "aaaaaaaaa;1"])
def test_bad_id_gets_422_without_calling_youtube(video_id):
    gateway = FakeGateway()
    response = client_with(gateway).get(f"/lyrics/{video_id}", headers=AUTH)
    assert response.status_code == 422
    assert gateway.calls == []


def test_youtube_failure_is_502_without_detail(caplog):
    response = client_with(FakeGateway(fail=True)).get("/lyrics/aaaaaaaaaa1", headers=AUTH)
    assert response.status_code == 502
    assert response.json() == {"error": "bad_gateway"}
    assert "secret detail" not in response.text
    assert "secret detail" in caplog.text
