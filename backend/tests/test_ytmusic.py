import pytest
from ytmusicapi.models.lyrics import LyricLine

from app.models.ytmusic import MAX_PLAYLIST_TRACKS, YTMusicGateway, largest_artwork
from app.schemas.lyrics import Lyrics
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
    def __init__(self, results: list[dict] | None = None, collection: dict | None = None) -> None:
        self.results = results or []
        self.collection = collection or {}
        self.calls: list[tuple] = []

    def search(self, query: str, filter: str, limit: int) -> list[dict]:
        self.calls.append((query, filter, limit))
        return self.results

    def get_album(self, browseId: str) -> dict:
        self.calls.append(("album", browseId))
        return self.collection

    def get_playlist(self, playlistId: str, limit: int | None) -> dict:
        self.calls.append(("playlist", playlistId, limit))
        return self.collection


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


def album_track(n: int, **overrides) -> dict:
    return {
        "videoId": f"bbbbbbbbb{n:02d}",
        "title": f"Track {n}",
        "artists": None,
        "album": "Invented Album",
        "duration_seconds": 100 + n,
        "thumbnails": None,
        "isAvailable": True,
        **overrides,
    }


def test_album_tracks_fall_back_to_the_album_artist_and_artwork():
    guest = album_track(
        2,
        artists=[{"name": "Guest", "id": "UC9"}],
        thumbnails=thumbs("https://img.example/track"),
    )
    album = {**ALBUM, "tracks": [album_track(1), guest]}
    client = FakeClient(collection=album)
    songs = YTMusicGateway(client).album_tracks("MPREb_invented")
    assert client.calls == [("album", "MPREb_invented")]
    assert songs[0] == Song(
        video_id="bbbbbbbbb01",
        title="Track 1",
        artist="First Artist",
        album="Invented Album",
        duration_seconds=101,
        artwork_url="https://img.example/album=w544",
    )
    assert [s.title for s in songs] == ["Track 1", "Track 2"]
    assert (songs[1].artist, songs[1].artwork_url) == ("Guest", "https://img.example/track=w544")


def test_playlist_tracks_keep_order_and_drop_unavailable_ones():
    tracks = [
        {**SONG, "videoId": "ccccccccc01", "title": "One"},
        {**SONG, "videoId": None, "title": "Gone", "isAvailable": False},
        {**SONG, "videoId": "ccccccccc03", "title": "Three", "album": None},
        {**SONG, "videoId": "ccccccccc04", "title": "Four"},
    ]
    client = FakeClient(collection={"tracks": tracks})
    songs = YTMusicGateway(client).playlist_tracks("PLinvented")
    assert client.calls == [("playlist", "PLinvented", MAX_PLAYLIST_TRACKS)]
    assert [s.title for s in songs] == ["One", "Three", "Four"]
    assert songs[1].album is None


def test_collection_without_tracks_is_empty():
    assert YTMusicGateway(FakeClient(collection={})).playlist_tracks("PLinvented") == []


GOOGLE = "https://yt3.googleusercontent.com/abc-DEF_1"


@pytest.mark.parametrize(
    ("url", "expected"),
    [
        (f"{GOOGLE}=w120-h120-l90-rj", f"{GOOGLE}=w1200-h1200-l90-rj"),
        (f"{GOOGLE}=w544-h544", f"{GOOGLE}=w1200-h1200"),
        (
            "https://lh3.googleusercontent.com/x=w60-h60-p",
            "https://lh3.googleusercontent.com/x=w1200-h1200-p",
        ),
        ("https://i.ytimg.com/vi/x/hqdefault.jpg", "https://i.ytimg.com/vi/x/hqdefault.jpg"),
        (
            "https://evil.example/googleusercontent.com/x=w60-h60",
            "https://evil.example/googleusercontent.com/x=w60-h60",
        ),
        (
            "https://googleusercontent.com.evil.example/x=w60-h60",
            "https://googleusercontent.com.evil.example/x=w60-h60",
        ),
        (f"{GOOGLE}=s120", f"{GOOGLE}=s120"),
    ],
    ids=["song", "album", "lh3", "other-host", "host-in-path", "lookalike-host", "no-size"],
)
def test_google_covers_are_asked_for_at_full_size(url, expected):
    assert largest_artwork({"thumbnails": [{"url": url, "width": 120}]}) == expected


class LyricsClient:
    def __init__(self, watch: dict, lyrics: dict | None) -> None:
        self.watch = watch
        self.found = lyrics
        self.calls: list[tuple] = []

    def get_watch_playlist(self, videoId: str, limit: int) -> dict:
        self.calls.append(("watch", videoId, limit))
        return self.watch

    def get_lyrics(self, browseId: str, timestamps: bool) -> dict | None:
        self.calls.append(("lyrics", browseId, timestamps))
        return self.found


def test_lyrics_are_found_through_the_watch_playlist():
    client = LyricsClient(
        {"lyrics": "MPLYt_invented"},
        {"lyrics": "Line one\nLine two", "source": "Source: Musixmatch", "hasTimestamps": False},
    )
    found = YTMusicGateway(client).lyrics("aaaaaaaaaa1")
    assert found == Lyrics(text="Line one\nLine two", source="Source: Musixmatch")
    assert client.calls == [("watch", "aaaaaaaaaa1", 1), ("lyrics", "MPLYt_invented", True)]


@pytest.mark.parametrize(
    ("watch", "lyrics"),
    [
        ({"lyrics": None}, None),
        ({}, None),
        ({"lyrics": "MPLYt_invented"}, None),
        ({"lyrics": "MPLYt_invented"}, {"lyrics": "  \n", "source": "Source: X"}),
        ({"lyrics": "MPLYt_invented"}, {"lyrics": 42}),
    ],
    ids=["no-browse-id", "no-key", "no-lyrics", "blank", "not-text"],
)
def test_songs_without_lyrics_give_none(watch, lyrics):
    assert YTMusicGateway(LyricsClient(watch, lyrics)).lyrics("aaaaaaaaaa1") is None


def test_lyrics_without_a_source_keep_the_text():
    client = LyricsClient({"lyrics": "MPLYt_invented"}, {"lyrics": "Words", "source": 7})
    assert YTMusicGateway(client).lyrics("aaaaaaaaaa1") == Lyrics(text="Words", source=None)


def test_timed_lyrics_come_back_as_plain_text():
    lines = [LyricLine("Line one", 0, 900, 1), LyricLine("Line two", 900, 1800, 2)]
    client = LyricsClient(
        {"lyrics": "MPLYt_invented"},
        {"lyrics": lines, "source": "Source: LyricFind", "hasTimestamps": True},
    )
    assert YTMusicGateway(client).lyrics("aaaaaaaaaa1") == Lyrics(
        text="Line one\nLine two", source="Source: LyricFind"
    )
