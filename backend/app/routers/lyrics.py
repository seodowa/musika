from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path

from app.auth import require_key
from app.models.ytmusic import YTMusicGateway
from app.routers.upstream import from_youtube, get_gateway
from app.schemas.lyrics import Lyrics

router = APIRouter(dependencies=[Depends(require_key)])


@router.get("/lyrics/{video_id}")
def lyrics(
    video_id: Annotated[str, Path(pattern=r"^[A-Za-z0-9_-]{11}$")],
    gateway: Annotated[YTMusicGateway, Depends(get_gateway)],
) -> Lyrics:
    found = from_youtube(lambda: gateway.lyrics(video_id))
    if found is None:
        raise HTTPException(404)
    return found
