import os

import pytest
from fastapi.testclient import TestClient

from app.config import load_settings
from app.main import create_app
from app.routers.upstream import get_gateway
from app.schemas.search import Song

AUTH = {"Authorization": f"Bearer {os.environ['API_KEY']}"}
TRACKS = [
    Song(
        video_id=f"ddddddddd0{n}",
        title=f"Track {n}",
        artist="First Artist",
        album="Invented Album",
        duration_seconds=200 + n,
        artwork_url=None,
    )
    for n in (3, 1, 2)
]


class FakeGateway:
    def __init__(self, fail: bool = False) -> None:
        self.fail = fail
        self.calls: list[tuple[str, str]] = []

    def album_tracks(self, browse_id: str) -> list[Song]:
        return self.answer("album", browse_id)

    def playlist_tracks(self, playlist_id: str) -> list[Song]:
        return self.answer("playlist", playlist_id)

    def answer(self, kind: str, collection_id: str) -> list[Song]:
        self.calls.append((kind, collection_id))
        if self.fail:
            raise RuntimeError("upstream said: secret detail")
        return TRACKS


def client_with(gateway: FakeGateway) -> TestClient:
    app = create_app(load_settings(os.environ))
    app.dependency_overrides[get_gateway] = lambda: gateway
    return TestClient(app)


@pytest.fixture
def gateway() -> FakeGateway:
    return FakeGateway()


@pytest.mark.parametrize(
    ("path", "call"),
    [
        ("/albums/MPREb_invented", ("album", "MPREb_invented")),
        ("/playlists/RDCLAK5uy_invented", ("playlist", "RDCLAK5uy_invented")),
        ("/playlists/PLinvented-01", ("playlist", "PLinvented-01")),
    ],
)
def test_tracks_come_back_in_order(gateway, path, call):
    response = client_with(gateway).get(path, headers=AUTH)
    assert response.status_code == 200
    assert response.json() == {"tracks": [t.model_dump() for t in TRACKS]}
    assert gateway.calls == [call]


@pytest.mark.parametrize("path", ["/albums/MPREb_invented", "/playlists/PLinvented"])
def test_tracks_need_the_key(gateway, path):
    assert client_with(gateway).get(path).status_code == 401
    assert gateway.calls == []


@pytest.mark.parametrize(
    "path",
    [
        "/albums/PLnotanalbum",
        "/albums/MPREb_",
        "/albums/MPREb_bad%20id",
        "/playlists/x",
        "/playlists/PL;drop",
        "/playlists/" + "P" * 65,
    ],
    ids=["album-prefix", "album-empty", "album-space", "short", "semicolon", "long"],
)
def test_bad_id_gets_422_without_calling_youtube(gateway, path):
    response = client_with(gateway).get(path, headers=AUTH)
    assert response.status_code == 422
    assert response.json() == {"error": "unprocessable_entity"}
    assert gateway.calls == []


def test_encoded_slash_never_reaches_youtube(gateway):
    response = client_with(gateway).get("/playlists/PL..%2F..%2Fsecret", headers=AUTH)
    assert response.status_code == 404
    assert gateway.calls == []


@pytest.mark.parametrize("path", ["/albums/MPREb_invented", "/playlists/PLinvented"])
def test_youtube_failure_is_502_without_detail(caplog, path):
    response = client_with(FakeGateway(fail=True)).get(path, headers=AUTH)
    assert response.status_code == 502
    assert response.json() == {"error": "bad_gateway"}
    assert "secret detail" in caplog.text
