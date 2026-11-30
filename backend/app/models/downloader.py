import re
import tempfile
import threading
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from yt_dlp import YoutubeDL

Quality = Literal["normal", "high"]


@dataclass(frozen=True)
class AudioFormat:
    format_id: str
    content_type: str


# Audio-only streams YouTube serves as is, so no ffmpeg is needed (B0 spike).
FORMATS: dict[Quality, AudioFormat] = {
    "normal": AudioFormat("140", "audio/mp4"),
    "high": AudioFormat("251", "audio/webm"),
}
# Files are held in memory while sent; 50 MB is about 40 minutes of High quality.
MAX_FILE_BYTES = 50 * 1024 * 1024
MAX_CONCURRENT = 2
# Each queued download holds a server thread, so the queue stays short enough to leave threads for search.
MAX_QUEUED = 8


@dataclass(frozen=True)
class AudioFile:
    data: bytes
    content_type: str


class DownloadFailed(Exception):
    pass


class DownloadBusy(Exception):
    pass


Fetch = Callable[[str, str, Path], None]


def ytdlp_fetch(url: str, format_id: str, folder: Path) -> None:
    options = {
        "format": format_id,
        "outtmpl": str(folder / "audio.%(ext)s"),
        "max_filesize": MAX_FILE_BYTES,
        "noplaylist": True,
        "quiet": True,
        "no_warnings": True,
        "noprogress": True,
        "js_runtimes": {"node": {}},
    }
    with YoutubeDL(options) as ydl:
        ydl.download([url])


class Downloader:
    def __init__(
        self,
        fetch: Fetch = ytdlp_fetch,
        max_concurrent: int = MAX_CONCURRENT,
        max_queued: int = MAX_QUEUED,
    ) -> None:
        self.fetch = fetch
        self.slots = threading.BoundedSemaphore(max_concurrent)
        self.admitted = threading.BoundedSemaphore(max_concurrent + max_queued)

    def download(self, video_id: str, quality: Quality) -> AudioFile:
        if not re.fullmatch(r"[A-Za-z0-9_-]{11}", video_id):
            raise ValueError("invalid video id")
        if not self.admitted.acquire(blocking=False):
            raise DownloadBusy
        try:
            return self.fetch_one(video_id, FORMATS[quality])
        finally:
            self.admitted.release()

    def fetch_one(self, video_id: str, audio: AudioFormat) -> AudioFile:
        url = f"https://www.youtube.com/watch?v={video_id}"
        with self.slots, tempfile.TemporaryDirectory(prefix="musika-") as folder:
            self.fetch(url, audio.format_id, Path(folder))
            # yt-dlp skips a file over max_filesize without raising, so a missing file is a failure.
            files = list(Path(folder).glob("audio.*"))
            if len(files) != 1:
                raise DownloadFailed(f"expected one file for {video_id}, found {len(files)}")
            # yt-dlp only enforces max_filesize when YouTube sends a length.
            if files[0].stat().st_size > MAX_FILE_BYTES:
                raise DownloadFailed(f"{video_id} is over {MAX_FILE_BYTES} bytes")
            return AudioFile(files[0].read_bytes(), audio.content_type)
