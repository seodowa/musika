import logging
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel

from app.auth import require_key
from app.models.ytmusic import Kind, YTMusicGateway
from app.schemas.search import Album, Playlist, Song

log = logging.getLogger(__name__)
router = APIRouter(dependencies=[Depends(require_key)])


class SearchResults(BaseModel):
    results: list[Song] | list[Album] | list[Playlist]


def get_gateway(request: Request) -> YTMusicGateway:
    return request.app.state.ytmusic


@router.get("/search")
def search(
    q: Annotated[str, Query(min_length=1, max_length=200, pattern=r"\S")],
    gateway: Annotated[YTMusicGateway, Depends(get_gateway)],
    kind: Kind = "songs",
) -> SearchResults:
    try:
        return SearchResults(results=gateway.search(q.strip(), kind))
    except Exception:
        log.exception("YouTube Music search failed")
        raise HTTPException(502) from None
