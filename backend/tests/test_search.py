import os

import pytest
from fastapi.testclient import TestClient

from app.config import load_settings
from app.main import create_app
from app.routers.upstream import get_gateway
from app.schemas.search import Album, Playlist, Song

AUTH = {"Authorization": f"Bearer {os.environ['API_KEY']}"}
SONG = Song(
    video_id="aaaaaaaaaa1",
    title="Invented Song",
    artist="First Artist",
    album="Invented Album",
    duration_seconds=215,
    artwork_url="https://img.example/song",
)
ALBUM = Album(
    browse_id="MPREb_invented",
    title="Invented Album",
    artist="First Artist",
    year="1999",
    artwork_url=None,
)

PLAYLIST = Playlist(
    playlist_id="PLinvented", title="Invented Playlist", author="Someone", artwork_url=None
)
RESULTS = {"songs": [SONG], "albums": [ALBUM], "playlists": [PLAYLIST]}


class FakeGateway:
    def __init__(self, fail: bool = False) -> None:
        self.fail = fail
        self.calls: list[tuple[str, str]] = []

    def search(self, query: str, kind: str) -> list:
        self.calls.append((query, kind))
        if self.fail:
            raise RuntimeError("upstream said: secret detail")
        return RESULTS[kind]


def client_with(gateway: FakeGateway) -> TestClient:
    app = create_app(load_settings(os.environ))
    app.dependency_overrides[get_gateway] = lambda: gateway
    return TestClient(app)


@pytest.fixture
def gateway() -> FakeGateway:
    return FakeGateway()


def test_songs_are_the_default_kind(gateway):
    response = client_with(gateway).get("/search", params={"q": " queen "}, headers=AUTH)
    assert response.status_code == 200
    assert response.json() == {"results": [SONG.model_dump()]}
    assert gateway.calls == [("queen", "songs")]


@pytest.mark.parametrize("kind", ["albums", "playlists"])
def test_each_kind_keeps_its_own_shape(gateway, kind):
    response = client_with(gateway).get(
        "/search", params={"q": "queen", "kind": kind}, headers=AUTH
    )
    assert response.json() == {"results": [r.model_dump() for r in RESULTS[kind]]}


def test_search_needs_the_key(gateway):
    response = client_with(gateway).get("/search", params={"q": "queen"})
    assert response.status_code == 401
    assert gateway.calls == []


@pytest.mark.parametrize(
    "params",
    [{}, {"q": ""}, {"q": "   "}, {"q": "x" * 201}, {"q": "queen", "kind": "videos"}],
    ids=["missing", "empty", "blank", "too-long", "videos"],
)
def test_bad_query_gets_422_without_calling_youtube(gateway, params):
    response = client_with(gateway).get("/search", params=params, headers=AUTH)
    assert response.status_code == 422
    assert response.json() == {"error": "unprocessable_entity"}
    assert gateway.calls == []


def test_query_at_the_length_limit_is_accepted(gateway):
    response = client_with(gateway).get("/search", params={"q": "x" * 200}, headers=AUTH)
    assert response.status_code == 200


def test_youtube_failure_is_502_without_detail(caplog):
    response = client_with(FakeGateway(fail=True)).get(
        "/search", params={"q": "queen"}, headers=AUTH
    )
    assert response.status_code == 502
    assert response.json() == {"error": "bad_gateway"}
    assert "secret detail" in caplog.text
