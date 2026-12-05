import re
from collections.abc import Callable
from typing import Any, Literal, Protocol

from pydantic import BaseModel, ValidationError

from app.schemas.lyrics import Lyrics
from app.schemas.search import Album, Playlist, Song

Kind = Literal["songs", "albums", "playlists"]
# YouTube playlists hold at most 5000 videos; the cap bounds work if that ever changes.
MAX_PLAYLIST_TRACKS = 5000
# Song results carry at most 120 px covers; Google image URLs serve any size asked for.
ARTWORK_SIZE = 1200
GOOGLE_IMAGE_SIZE = re.compile(
    r"^(https://[a-z0-9.-]+\.googleusercontent\.com/[^=?#]+)=w\d+-h\d+(?=-|$)"
)
Raw = dict[str, Any]


class YTMusicClient(Protocol):
    def search(self, query: str, filter: str, limit: int) -> list[Raw]: ...

    def get_album(self, browseId: str) -> Raw: ...

    def get_playlist(self, playlistId: str, limit: int | None) -> Raw: ...

    def get_watch_playlist(self, videoId: str, limit: int) -> Raw: ...

    def get_lyrics(self, browseId: str, timestamps: bool) -> Raw | None: ...


def first_name(raw: Raw, key: str) -> str | None:
    people = raw.get(key) or []
    return people[0].get("name") if people else None


def largest_artwork(raw: Raw) -> str | None:
    thumbnails = raw.get("thumbnails") or []
    if not thumbnails:
        return None
    url = max(thumbnails, key=lambda t: t.get("width") or 0)["url"]
    return GOOGLE_IMAGE_SIZE.sub(rf"\g<1>=w{ARTWORK_SIZE}-h{ARTWORK_SIZE}", url)


def album_name(raw: Raw) -> str | None:
    album = raw.get("album")
    return album.get("name") if isinstance(album, dict) else album


def parse_track(raw: Raw, album: Raw | None = None) -> Song | None:
    if raw.get("isAvailable") is False:
        return None
    album = album or {}
    return Song(
        video_id=raw.get("videoId"),
        title=raw.get("title"),
        artist=first_name(raw, "artists") or first_name(album, "artists"),
        album=album_name(raw) or album.get("title"),
        duration_seconds=raw.get("duration_seconds"),
        artwork_url=largest_artwork(raw) or largest_artwork(album),
    )


def parse_song(raw: Raw) -> Song | None:
    return parse_track(raw) if raw.get("resultType") == "song" else None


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
    def __init__(self, client: YTMusicClient) -> None:
        self.client = client

    def search(self, query: str, kind: Kind, limit: int = 20) -> list[BaseModel]:
        # YouTube Music ignores the limit and returns its own page size.
        raws = self.client.search(query, filter=kind, limit=limit)
        return parse_all(raws, PARSERS[kind])[:limit]

    def album_tracks(self, browse_id: str) -> list[Song]:
        album = self.client.get_album(browse_id)
        return parse_all(album.get("tracks") or [], lambda raw: parse_track(raw, album))

    def playlist_tracks(self, playlist_id: str) -> list[Song]:
        playlist = self.client.get_playlist(playlist_id, limit=MAX_PLAYLIST_TRACKS)
        return parse_all(playlist.get("tracks") or [], parse_track)

    def lyrics(self, video_id: str) -> Lyrics | None:
        browse_id = self.client.get_watch_playlist(videoId=video_id, limit=1).get("lyrics")
        if not browse_id:
            return None
        # Only the timestamps request returns the source line; timed lyrics are sent as plain text.
        raw = self.client.get_lyrics(browse_id, timestamps=True) or {}
        text = raw.get("lyrics")
        if isinstance(text, list):
            text = "\n".join(line.text for line in text)
        if not isinstance(text, str) or not text.strip():
            return None
        source = raw.get("source")
        return Lyrics(text=text, source=source if isinstance(source, str) else None)
