import logging
from collections.abc import Callable

from fastapi import HTTPException, Request

from app.models.ytmusic import YTMusicGateway

log = logging.getLogger(__name__)


def get_gateway(request: Request) -> YTMusicGateway:
    return request.app.state.ytmusic


def from_youtube[T](call: Callable[[], T]) -> T:
    try:
        return call()
    except Exception:
        log.exception("YouTube Music call failed")
        raise HTTPException(502) from None
