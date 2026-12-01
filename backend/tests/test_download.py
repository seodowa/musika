import hashlib
import os

import pytest
from fastapi.testclient import TestClient

from app.config import load_settings
from app.main import create_app
from app.models.downloader import AudioFile, DownloadBusy, DownloadFailed
from app.routers.download import get_downloader

AUTH = {"Authorization": f"Bearer {os.environ['API_KEY']}"}
TYPES = {"normal": "audio/mp4", "high": "audio/webm"}


class FakeDownloader:
    def __init__(self, error: Exception | None = None) -> None:
        self.error = error
        self.calls: list[tuple[str, str]] = []

    def download(self, video_id: str, quality: str) -> AudioFile:
        self.calls.append((video_id, quality))
        if self.error:
            raise self.error
        return AudioFile(f"audio for {video_id}".encode(), TYPES[quality])


def client_with(downloader: FakeDownloader) -> TestClient:
    app = create_app(load_settings(os.environ))
    app.dependency_overrides[get_downloader] = lambda: downloader
    return TestClient(app)


@pytest.fixture
def downloader() -> FakeDownloader:
    return FakeDownloader()


@pytest.mark.parametrize("quality", ["normal", "high"])
def test_file_comes_back_with_type_and_length(downloader, quality):
    response = client_with(downloader).get(
        "/download/aaaaaaaaaa1", params={"quality": quality}, headers=AUTH
    )
    assert response.status_code == 200
    assert response.content == b"audio for aaaaaaaaaa1"
    assert response.headers["content-type"] == TYPES[quality]
    assert response.headers["content-length"] == str(len(b"audio for aaaaaaaaaa1"))
    assert downloader.calls == [("aaaaaaaaaa1", quality)]


def test_normal_is_the_default(downloader):
    client_with(downloader).get("/download/aaaaaaaaaa1", headers=AUTH)
    assert downloader.calls == [("aaaaaaaaaa1", "normal")]


def test_download_needs_the_key(downloader):
    assert client_with(downloader).get("/download/aaaaaaaaaa1").status_code == 401
    assert downloader.calls == []


@pytest.mark.parametrize(
    ("path", "params"),
    [
        ("/download/short", {}),
        ("/download/aaaaaaaaaa12", {}),
        ("/download/aaaaaaaa%20a1", {}),
        ("/download/aaaaaaaaaa1", {"quality": "lossless"}),
    ],
    ids=["short-id", "long-id", "space-in-id", "bad-quality"],
)
def test_bad_input_gets_422_without_downloading(downloader, path, params):
    response = client_with(downloader).get(path, params=params, headers=AUTH)
    assert response.status_code == 422
    assert response.json() == {"error": "unprocessable_entity"}
    assert downloader.calls == []


@pytest.mark.parametrize(
    "error", [DownloadFailed("found 0 files"), RuntimeError("yt-dlp: secret detail")]
)
def test_failed_download_is_502_not_a_partial_file(caplog, error):
    response = client_with(FakeDownloader(error)).get("/download/aaaaaaaaaa1", headers=AUTH)
    assert response.status_code == 502
    assert response.json() == {"error": "bad_gateway"}
    assert str(error) in caplog.text


def test_full_queue_is_503_with_retry_after():
    response = client_with(FakeDownloader(DownloadBusy())).get(
        "/download/aaaaaaaaaa1", headers=AUTH
    )
    assert response.status_code == 503
    assert response.json() == {"error": "service_unavailable"}
    assert response.headers["retry-after"] == "10"


BODY = b"audio for aaaaaaaaaa1"
ETAG = '"' + hashlib.sha256(BODY).hexdigest() + '"'


def get_file(downloader, headers):
    return client_with(downloader).get("/download/aaaaaaaaaa1", headers=AUTH | headers)


def test_full_file_carries_its_etag(downloader):
    response = get_file(downloader, {})
    assert response.status_code == 200
    assert response.headers["etag"] == ETAG
    assert response.headers["accept-ranges"] == "bytes"


@pytest.mark.parametrize("if_range", [None, ETAG])
def test_range_resumes_from_the_offset(downloader, if_range):
    headers = {"Range": "bytes=6-"} | ({"If-Range": if_range} if if_range else {})
    response = get_file(downloader, headers)
    assert response.status_code == 206
    assert response.content == BODY[6:]
    assert response.headers["content-range"] == f"bytes 6-{len(BODY) - 1}/{len(BODY)}"
    assert response.headers["content-length"] == str(len(BODY) - 6)
    assert response.headers["etag"] == ETAG


def test_range_resumes_when_the_client_has_the_same_bytes(downloader):
    have = hashlib.sha256(BODY[:6]).hexdigest().upper()
    response = get_file(downloader, {"Range": "bytes=6-", "X-Partial-SHA256": have})
    assert response.status_code == 206
    assert response.content == BODY[6:]


@pytest.mark.parametrize("have", [hashlib.sha256(b"other").hexdigest(), "not a hash", ""])
def test_different_partial_bytes_get_the_whole_file(downloader, have):
    response = get_file(downloader, {"Range": "bytes=6-", "X-Partial-SHA256": have})
    assert response.status_code == 200
    assert response.content == BODY
    assert "content-range" not in response.headers


def test_shorter_new_file_is_sent_whole_not_416(downloader):
    have = hashlib.sha256(b"x" * (len(BODY) + 10)).hexdigest()
    response = get_file(downloader, {"Range": f"bytes={len(BODY) + 10}-", "X-Partial-SHA256": have})
    assert response.status_code == 200
    assert response.content == BODY


def test_changed_file_is_sent_whole(downloader):
    response = get_file(downloader, {"Range": "bytes=6-", "If-Range": '"older"'})
    assert response.status_code == 200
    assert response.content == BODY
    assert "content-range" not in response.headers


@pytest.mark.parametrize(
    "range_header",
    ["bytes=-5", "bytes=0-4", "bytes=1-,5-", "items=6-", "bytes=x-", "bytes=" + "9" * 5000 + "-"],
)
def test_other_ranges_get_the_whole_file(downloader, range_header):
    response = get_file(downloader, {"Range": range_header})
    assert response.status_code == 200
    assert response.content == BODY


@pytest.mark.parametrize("start", [len(BODY), len(BODY) + 10])
def test_range_past_the_end_is_416(downloader, start):
    response = get_file(downloader, {"Range": f"bytes={start}-"})
    assert response.status_code == 416
    assert response.headers["content-range"] == f"bytes */{len(BODY)}"
    assert response.json() == {"error": "requested_range_not_satisfiable"}
