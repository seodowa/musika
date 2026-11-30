from typing import Annotated

from pydantic import BaseModel, Field

VideoId = Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{11}$")]


class Song(BaseModel):
    video_id: VideoId
    title: str
    artist: str | None
    album: str | None
    duration_seconds: int | None
    artwork_url: str | None


class Album(BaseModel):
    browse_id: str
    title: str
    artist: str | None
    year: str | None
    artwork_url: str | None


class Playlist(BaseModel):
    playlist_id: str
    title: str
    author: str | None
    artwork_url: str | None
