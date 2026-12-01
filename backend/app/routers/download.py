import hashlib
import re
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Path, Request, Response

from app.auth import require_key
from app.models.downloader import AudioFile, DownloadBusy, Downloader, Quality
from app.routers.upstream import from_youtube

router = APIRouter(dependencies=[Depends(require_key)])

OPEN_RANGE = re.compile(r"bytes=0*(\d{1,18})-")


def get_downloader(request: Request) -> Downloader:
    return request.app.state.downloader


@router.get("/download/{video_id}")
def download(
    video_id: Annotated[str, Path(pattern=r"^[A-Za-z0-9_-]{11}$")],
    downloader: Annotated[Downloader, Depends(get_downloader)],
    quality: Quality = "normal",
    range_header: Annotated[str | None, Header(alias="Range")] = None,
    if_range: Annotated[str | None, Header()] = None,
    partial_sha256: Annotated[str | None, Header(alias="X-Partial-SHA256")] = None,
) -> Response:
    def fetch() -> AudioFile | None:
        try:
            return downloader.download(video_id, quality)
        except DownloadBusy:
            return None

    audio = from_youtube(fetch)
    if audio is None:
        raise HTTPException(503, headers={"Retry-After": "10"})
    return ranged(audio, range_header, if_range, partial_sha256)


def ranged(
    audio: AudioFile, range_header: str | None, if_range: str | None, partial_sha256: str | None
) -> Response:
    # yt-dlp runs again on every request, so a resumed download may get a different file.
    # If-Range or the hash of the bytes the client already has catches that.
    size = len(audio.data)
    etag = f'"{hashlib.sha256(audio.data).hexdigest()}"'
    headers = {"ETag": etag, "Accept-Ranges": "bytes"}
    match = OPEN_RANGE.fullmatch(range_header or "")
    start = int(match.group(1)) if match else 0
    same_file = (if_range is None or if_range == etag) and (
        partial_sha256 is None
        or partial_sha256.lower() == hashlib.sha256(audio.data[:start]).hexdigest()
    )
    if not match or not same_file:
        return Response(audio.data, media_type=audio.content_type, headers=headers)
    if start >= size:
        raise HTTPException(416, headers={"Content-Range": f"bytes */{size}"})
    headers["Content-Range"] = f"bytes {start}-{size - 1}/{size}"
    return Response(
        audio.data[start:], status_code=206, media_type=audio.content_type, headers=headers
    )
