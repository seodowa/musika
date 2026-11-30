from typing import Annotated

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel

from app.auth import require_key
from app.models.ytmusic import Kind, YTMusicGateway
from app.routers.upstream import from_youtube, get_gateway
from app.schemas.search import Album, Playlist, Song

router = APIRouter(dependencies=[Depends(require_key)])


class SearchResults(BaseModel):
    results: list[Song] | list[Album] | list[Playlist]


@router.get("/search")
def search(
    q: Annotated[str, Query(min_length=1, max_length=200, pattern=r"\S")],
    gateway: Annotated[YTMusicGateway, Depends(get_gateway)],
    kind: Kind = "songs",
) -> SearchResults:
    return SearchResults(results=from_youtube(lambda: gateway.search(q.strip(), kind)))
