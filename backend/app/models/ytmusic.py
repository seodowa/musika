from collections.abc import Callable
from typing import Any, Literal, Protocol

from pydantic import BaseModel, ValidationError

from app.schemas.search import Album, Playlist, Song

Kind = Literal["songs", "albums", "playlists"]
Raw = dict[str, Any]


class SearchClient(Protocol):
    def search(self, query: str, filter: str, limit: int) -> list[Raw]: ...


def first_name(raw: Raw, key: str) -> str | None:
    people = raw.get(key) or []
    return people[0].get("name") if people else None


def largest_artwork(raw: Raw) -> str | None:
    thumbnails = raw.get("thumbnails") or []
    return max(thumbnails, key=lambda t: t.get("width") or 0)["url"] if thumbnails else None


def parse_song(raw: Raw) -> Song | None:
    if raw.get("resultType") != "song" or raw.get("isAvailable") is False:
        return None
    return Song(
        video_id=raw.get("videoId"),
        title=raw.get("title"),
        artist=first_name(raw, "artists"),
        album=(raw.get("album") or {}).get("name"),
        duration_seconds=raw.get("duration_seconds"),
        artwork_url=largest_artwork(raw),
    )


def parse_album(raw: Raw) -> Album | None:
    if raw.get("resultType") != "album":
        return None
    return Album(
        browse_id=raw.get("browseId"),
        title=raw.get("title"),
        artist=first_name(raw, "artists"),
        year=raw.get("year"),
        artwork_url=largest_artwork(raw),
    )


def parse_playlist(raw: Raw) -> Playlist | None:
    if raw.get("resultType") != "playlist":
        return None
    return Playlist(
        playlist_id=str(raw.get("browseId")).removeprefix("VL"),
        title=raw.get("title"),
        author=raw.get("author"),
        artwork_url=largest_artwork(raw),
    )


PARSERS: dict[Kind, Callable[[Raw], BaseModel | None]] = {
    "songs": parse_song,
    "albums": parse_album,
    "playlists": parse_playlist,
}


def parse_all(raws: list[Raw], parse: Callable[[Raw], BaseModel | None]) -> list[BaseModel]:
    items = []
    for raw in raws:
        try:
            item = parse(raw)
        except (ValidationError, AttributeError, KeyError, TypeError):
            continue
        if item is not None:
            items.append(item)
    return items


class YTMusicGateway:
    def __init__(self, client: SearchClient) -> None:
        self.client = client

    def search(self, query: str, kind: Kind, limit: int = 20) -> list[BaseModel]:
        # YouTube Music ignores the limit and returns its own page size.
        raws = self.client.search(query, filter=kind, limit=limit)
        return parse_all(raws, PARSERS[kind])[:limit]
