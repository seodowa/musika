from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Request, Response

from app.auth import require_key
from app.models.downloader import AudioFile, DownloadBusy, Downloader, Quality
from app.routers.upstream import from_youtube

router = APIRouter(dependencies=[Depends(require_key)])


def get_downloader(request: Request) -> Downloader:
    return request.app.state.downloader


@router.get("/download/{video_id}")
def download(
    video_id: Annotated[str, Path(pattern=r"^[A-Za-z0-9_-]{11}$")],
    downloader: Annotated[Downloader, Depends(get_downloader)],
    quality: Quality = "normal",
) -> Response:
    def fetch() -> AudioFile | None:
        try:
            return downloader.download(video_id, quality)
        except DownloadBusy:
            return None

    audio = from_youtube(fetch)
    if audio is None:
        raise HTTPException(503, headers={"Retry-After": "10"})
    return Response(audio.data, media_type=audio.content_type)
