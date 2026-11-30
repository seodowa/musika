import pytest

from app.models.ytmusic import YTMusicGateway
from app.schemas.search import Album, Playlist, Song


def thumbs(base: str) -> list[dict]:
    return [
        {"url": f"{base}=w60", "width": 60, "height": 60},
        {"url": f"{base}=w544", "width": 544, "height": 544},
        {"url": f"{base}=w120", "width": 120, "height": 120},
    ]


SONG = {
    "resultType": "song",
    "videoId": "aaaaaaaaaa1",
    "title": "Invented Song",
    "artists": [{"name": "First Artist", "id": "UC1"}, {"name": "Second Artist", "id": "UC2"}],
    "album": {"name": "Invented Album", "id": "MPREb_1"},
    "duration_seconds": 215,
    "isAvailable": True,
    "thumbnails": thumbs("https://img.example/song"),
}
ALBUM = {
    "resultType": "album",
    "browseId": "MPREb_invented",
    "title": "Invented Album",
    "artists": [{"name": "First Artist", "id": "UC1"}],
    "year": "1999",
    "thumbnails": thumbs("https://img.example/album"),
}
PLAYLIST = {
    "resultType": "playlist",
    "browseId": "VLPLinvented",
    "title": "Invented Playlist",
    "author": "Someone",
    "itemCount": None,
    "thumbnails": thumbs("https://img.example/playlist"),
}


class FakeClient:
    def __init__(self, results: list[dict]) -> None:
        self.results = results
        self.calls: list[tuple] = []

    def search(self, query: str, filter: str, limit: int) -> list[dict]:
        self.calls.append((query, filter, limit))
        return self.results


def search(results: list[dict], kind: str = "songs", limit: int = 20) -> list:
    return YTMusicGateway(FakeClient(results)).search("invented", kind, limit)


def test_song_is_parsed_with_main_artist_and_largest_artwork():
    assert search([SONG]) == [
        Song(
            video_id="aaaaaaaaaa1",
            title="Invented Song",
            artist="First Artist",
            album="Invented Album",
            duration_seconds=215,
            artwork_url="https://img.example/song=w544",
        )
    ]


def test_album_and_playlist_are_parsed():
    assert search([ALBUM], "albums") == [
        Album(
            browse_id="MPREb_invented",
            title="Invented Album",
            artist="First Artist",
            year="1999",
            artwork_url="https://img.example/album=w544",
        )
    ]
    assert search([PLAYLIST], "playlists") == [
        Playlist(
            playlist_id="PLinvented",
            title="Invented Playlist",
            author="Someone",
            artwork_url="https://img.example/playlist=w544",
        )
    ]


def test_kind_is_sent_as_the_filter():
    client = FakeClient([])
    YTMusicGateway(client).search("queen", "albums", 7)
    assert client.calls == [("queen", "albums", 7)]


def test_videos_never_come_back_as_songs():
    video = {**SONG, "resultType": "video", "videoId": "vvvvvvvvvv1"}
    assert [s.video_id for s in search([video, SONG])] == ["aaaaaaaaaa1"]


@pytest.mark.parametrize(
    "broken",
    [
        {**SONG, "isAvailable": False},
        {**SONG, "videoId": None},
        {**SONG, "videoId": "../../etc/x"},
        {**SONG, "title": None},
        {**SONG, "artists": "not a list"},
    ],
    ids=["unavailable", "no-id", "bad-id", "no-title", "bad-artists"],
)
def test_broken_songs_are_dropped_not_raised(broken):
    assert search([broken, SONG]) == search([SONG])


def test_missing_optional_fields_become_none():
    bare = {"resultType": "song", "videoId": "aaaaaaaaaa2", "title": "Bare"}
    song = search([bare])[0]
    assert (song.artist, song.album, song.duration_seconds, song.artwork_url) == (
        None,
        None,
        None,
        None,
    )


def test_results_are_cut_to_the_limit():
    many = [{**SONG, "videoId": f"aaaaaaaaa{i:02d}"} for i in range(20)]
    assert len(search(many, limit=5)) == 5
