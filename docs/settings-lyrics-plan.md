# Plan: Settings tab, YT Music lyrics, sharper online artwork (2026-12-05)

Goal: the Profile tab becomes Settings and holds Downloads; Now playing shows YT Music lyrics for downloaded songs when their file has none; downloaded covers are sharp at full size. Playback and file lyrics keep working offline. Decisions are in `DECISIONS.md` (2026-12-05).

One step and its test per run.

## P0 · Sharper online artwork

YT Music song results carry only 60 px and 120 px thumbnails, so Now playing stretched a 120 px cover. The image URL ends in `=w<N>-h<N>-…`, and Google serves the size asked for (`w1200-h1200` measured at 136 KB).

- [x] `largest_artwork` (`backend/app/models/ytmusic.py`) rewrites `=w<N>-h<N>` to `=w1200-h1200` on `googleusercontent.com` URLs; other hosts are kept as they are. Test in `backend/tests/test_ytmusic.py`.

Songs downloaded before this keep their 120 px cover.

## S · Settings tab

- [x] S1 Rename the `profile` route, tab, label and icon key to `settings` (`src/app/profile.tsx` to `src/app/settings.tsx`, `src/constants/tabs.ts`, `src/components/pill-tab-bar.tsx`). Server, Local folders and Tags (debug) go back to `/settings`. Update their tests.
- [x] S2 Settings links to Downloads; Downloads goes back to `/settings`. Search's "Manage" link is removed.

## L · Lyrics from YT Music

Order: the file's own lyrics (tags or `.lrc`) first. Only when the file has none, and the song has a `yt_video_id`, ask the server. Local songs never go online for lyrics. ytmusicapi returns plain text and a source line ("Source: Musixmatch"); unauthenticated it gives no timestamps, so YT lyrics are not synced.

- [x] L1 Backend: `YTMusicGateway.lyrics(video_id)` (`get_watch_playlist` then `get_lyrics`) and `GET /lyrics/{video_id}` behind `require_key`, id checked like `/download`. Returns `{ text, source }`, 404 when the song has no lyrics, upstream errors through `from_youtube`.
- [x] L2 Migration: `song_lyrics (song_id PRIMARY KEY REFERENCES songs ON DELETE CASCADE, text, source)` and its model (save, read).
- [x] L3 `src/models/musika-api.ts`: `songLyrics(settings, videoId)`.
- [x] L4 `src/controllers/lyrics.ts`: `useLyrics` takes the song (file URI, id, video id). File lyrics, then saved lyrics, then the server; a fetched result is saved. New state `unavailable` for offline, no server set up, or a failed request. The video id is read by song id (`songVideoId`), so `SongRow` is unchanged.
- [x] L5 `src/components/lyrics.tsx`: "Can’t fetch lyrics" for `unavailable`, "No lyrics for this song" for `none` (was "No lyrics in this file"), and the source line under online lyrics.

## Done when

On the phone: the tab reads Settings and opens Downloads. A downloaded song with no lyrics in its file shows YT Music lyrics online, still shows them in airplane mode after one view, and a never-viewed one shows "Can't fetch lyrics" offline. A newly downloaded song's cover is sharp in Now playing.
