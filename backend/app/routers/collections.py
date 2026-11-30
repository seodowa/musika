from typing import Annotated

from fastapi import APIRouter, Depends, Path
from pydantic import BaseModel

from app.auth import require_key
from app.models.ytmusic import YTMusicGateway
from app.routers.upstream import from_youtube, get_gateway
from app.schemas.search import Song

router = APIRouter(dependencies=[Depends(require_key)])
Gateway = Annotated[YTMusicGateway, Depends(get_gateway)]


class Tracks(BaseModel):
    tracks: list[Song]


@router.get("/albums/{browse_id}")
def album(
    browse_id: Annotated[str, Path(pattern=r"^MPREb_[A-Za-z0-9_-]{1,64}$")], gateway: Gateway
) -> Tracks:
    return Tracks(tracks=from_youtube(lambda: gateway.album_tracks(browse_id)))


@router.get("/playlists/{playlist_id}")
def playlist(
    playlist_id: Annotated[str, Path(pattern=r"^[A-Za-z0-9_-]{2,64}$")], gateway: Gateway
) -> Tracks:
    return Tracks(tracks=from_youtube(lambda: gateway.playlist_tracks(playlist_id)))
