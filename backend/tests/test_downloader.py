import threading
import time
from pathlib import Path

import pytest

from app import models
from app.models.downloader import DownloadBusy, Downloader, DownloadFailed


class FakeFetch:
    def __init__(
        self,
        data: bytes = b"invented audio",
        files: int = 1,
        delay: float = 0.0,
        gate: threading.Event | None = None,
    ):
        self.gate = gate
        self.data = data
        self.files = files
        self.delay = delay
        self.calls: list[tuple[str, str]] = []
        self.folders: list[Path] = []
        self.running = 0
        self.most_running = 0
        self.lock = threading.Lock()

    def __call__(self, url: str, format_id: str, folder: Path) -> None:
        with self.lock:
            self.calls.append((url, format_id))
            self.folders.append(folder)
            self.running += 1
            self.most_running = max(self.most_running, self.running)
        time.sleep(self.delay)
        if self.gate:
            assert self.gate.wait(timeout=5)
        for n in range(self.files):
            (folder / f"audio.{n}").write_bytes(self.data)
        with self.lock:
            self.running -= 1


@pytest.mark.parametrize(
    ("quality", "format_id", "content_type"),
    [("normal", "140", "audio/mp4"), ("high", "251", "audio/webm")],
)
def test_quality_maps_to_one_audio_only_format(quality, format_id, content_type):
    fetch = FakeFetch()
    audio = Downloader(fetch).download("aaaaaaaaaa1", quality)
    assert fetch.calls == [("https://www.youtube.com/watch?v=aaaaaaaaaa1", format_id)]
    assert (audio.data, audio.content_type) == (b"invented audio", content_type)


@pytest.mark.parametrize("files", [0, 2], ids=["skipped-too-large", "ambiguous"])
def test_anything_but_one_file_is_a_failure(files):
    with pytest.raises(DownloadFailed):
        Downloader(FakeFetch(files=files)).download("aaaaaaaaaa1", "normal")


def test_temporary_folder_is_removed_after_success_and_failure():
    ok, broken = FakeFetch(), FakeFetch(files=0)
    Downloader(ok).download("aaaaaaaaaa1", "normal")
    with pytest.raises(DownloadFailed):
        Downloader(broken).download("aaaaaaaaaa1", "normal")
    assert not ok.folders[0].exists()
    assert not broken.folders[0].exists()


def test_cap_queues_extra_downloads():
    fetch = FakeFetch(delay=0.1)
    downloader = Downloader(fetch, max_concurrent=2)
    threads = [
        threading.Thread(target=downloader.download, args=(f"aaaaaaaaaa{n}", "normal"))
        for n in range(5)
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert len(fetch.calls) == 5
    assert fetch.most_running == 2


def test_file_over_the_cap_is_a_failure_even_without_a_declared_length(monkeypatch):
    monkeypatch.setattr(models.downloader, "MAX_FILE_BYTES", 10)
    with pytest.raises(DownloadFailed):
        Downloader(FakeFetch(data=b"x" * 11)).download("aaaaaaaaaa1", "normal")
    assert Downloader(FakeFetch(data=b"x" * 10)).download("aaaaaaaaaa1", "normal").data == b"x" * 10


@pytest.mark.parametrize(
    "video_id", ["short", "aaaaaaaaaa1&list=x", "../../etc/pa", "aaaaaaaaaa1\n"]
)
def test_bad_video_id_never_reaches_yt_dlp(video_id):
    fetch = FakeFetch()
    with pytest.raises(ValueError):
        Downloader(fetch).download(video_id, "normal")
    assert fetch.calls == []


def test_full_queue_turns_extra_downloads_away_at_once():
    gate = threading.Event()
    fetch = FakeFetch(gate=gate)
    downloader = Downloader(fetch, max_concurrent=1, max_queued=1)
    outcomes: list[str] = []

    def attempt(n: int) -> None:
        try:
            downloader.download(f"aaaaaaaaaa{n}", "normal")
            outcomes.append("done")
        except DownloadBusy:
            outcomes.append("busy")

    threads = [threading.Thread(target=attempt, args=(n,)) for n in range(4)]
    for thread in threads:
        thread.start()
    deadline = time.monotonic() + 5
    while outcomes.count("busy") < 2 and time.monotonic() < deadline:
        time.sleep(0.01)
    gate.set()
    for thread in threads:
        thread.join()
    assert sorted(outcomes) == ["busy", "busy", "done", "done"]
    assert len(fetch.calls) == 2


def test_finished_and_failed_downloads_free_their_place():
    fetch = FakeFetch()
    downloader = Downloader(fetch, max_concurrent=1, max_queued=0)
    for _ in range(2):
        downloader.download("aaaaaaaaaa1", "normal")
    fetch.files = 0
    for _ in range(2):
        with pytest.raises(DownloadFailed):
            downloader.download("aaaaaaaaaa1", "normal")
    fetch.files = 1
    assert downloader.download("aaaaaaaaaa1", "normal").data == b"invented audio"
