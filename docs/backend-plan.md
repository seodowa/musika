# Backend plan (draft, 2026-11-29)

Goal: a backend the app can call to search YouTube Music, browse the user's YouTube Music library, and download audio-only songs, following the decisions already in `DECISIONS.md` (stateless, no server database, tokens on the phone, yt-dlp streams the file, Normal/High quality, MVC layout, single self-hosted instance).

Today the backend is `create_app()` with `/health` and the API docs turned off (`backend/app/main.py`, `backend/tests/test_health.py`).

This plan covers the backend only. The app's Search screen, download queue and sign-in screens are a separate plan.

## What changes

| Endpoint | Auth | Purpose |
| --- | --- | --- |
| `GET /health` | none | unchanged |
| `GET /search?q=&kind=songs\|albums\|playlists` | app user | YouTube Music search, never videos |
| `GET /albums/{browse_id}`, `GET /playlists/{playlist_id}` | app user | track list, for "download the whole playlist" |
| `GET /download/{video_id}?quality=normal\|high` | app user | streams one audio file |
| `POST /youtube/link`, `POST /youtube/link/poll`, `POST /youtube/refresh` | app user | device-code link and token refresh (server holds the client secret) |
| `GET /library/playlists`, `GET /library/songs` | app user + YouTube token | browse the user's own YouTube Music library |

"App user" means a Google ID token sent as `Authorization: Bearer`, verified on every request, with the email on an allowlist from an environment variable. YouTube tokens travel in a separate header and are never logged or stored.

## PRs in landing order

```
B0 spike (no merge)
 └─ B1 config + layout
     └─ B2 auth + rate limit
         ├─ B3 search ── B4 album/playlist tracks
         ├─ B5 download ── B8 deploy
         └─ B6 YouTube link ── B7 library browse
```

B3, B5 and B6 are independent after B2 and touch disjoint files. Review-gated (ask-first areas in `CLAUDE.md`): B2 and B6 (auth), B3 (first public response schema), B8 (release config). Each PR adding a dependency (B2, B3, B5) asks first.

## B0 · Spike: prove yt-dlp and ytmusicapi work from the server

Throwaway, not merged. Everything after B5 rests on it.

- [ ] Depends on: nothing
- [ ] Files: none in the repo (scratch only)
- [ ] Change: on the actual server host, run `uvx yt-dlp -F <id>` and `-f 140` / `-f 251` downloads for 3 songs; run a ytmusicapi `search(filter="songs")`
- [ ] Result: a short note in `PROGRESS.md`: which formats exist, whether YouTube asks "confirm you're not a bot", whether a JS runtime (Deno) is needed, download time per song
- [x] Verified when: 3 of 3 songs download in both qualities from the server's IP, or the blocker is written down

Result (2026-11-29, dev PC on the home connection, yt-dlp 2026.11.23): ytmusicapi `search(filter="songs")` returned song results with no sign-in. All 6 downloads (formats 140 and 251, 3 songs) worked in 2 to 4 s each, with no bot check. Without a JS runtime yt-dlp warns that extraction is deprecated and formats may go missing. With `yt-dlp[default]` and `--js-runtimes node` the warning is gone. Format 140 is DASH m4a (yt-dlp suggests ffmpeg to fix the container). On the phone (user, 2026-11-29) the format 140 file scanned in and played as is, so ffmpeg is not needed for Normal. The `.webm` file was not scanned, because `AUDIO_EXTENSIONS` in `src/models/audio-files.ts` has no `webm`. Renamed to `.opus`, the format 251 file scanned and played (user, 2026-11-29), so neither quality needs ffmpeg. Format 251 measured about 134 kbps, not 160.

## B1 · Config and folder layout

- [x] Depends on: nothing
- [x] Files: `backend/app/config.py`, `backend/app/main.py`, `backend/app/routers/`, `backend/app/models/`, `backend/app/schemas/`, `backend/.env.example`, `backend/tests/test_config.py`
- [x] Change: read settings from the environment once at startup; fail to start when a required one is missing. Cap request body size. Errors return `{"error": "<code>"}` with no internals.
- [x] Result: app starts with a full env, exits with a clear message without one
- [x] Unit: missing setting fails startup; unknown route returns the minimal error body
- [x] Live: `uv run uvicorn app.main:app` with `.env` from `.env.example` filled with invented values; `curl /health` returns `{"status":"ok"}`
- [ ] Perf: n/a, no hot path

Done 2026-11-30. The `routers/`, `models/` and `schemas/` folders are created with their first file in B3. Request bodies are capped at 16 KiB.

## B2 · App-user auth and rate limit

- [ ] Depends on: B1
- [ ] Files: `backend/app/auth.py`, `backend/app/limits.py`, `backend/tests/test_auth.py`, `backend/tests/test_limits.py`, `backend/pyproject.toml` (+ `google-auth`, ask first)
- [ ] Change: a FastAPI dependency that verifies the Google ID token (signature, `aud` = app client id, expiry) and checks the email allowlist; fails closed. An in-memory per-user rate limiter.
- [ ] Result: every route except `/health` refuses calls without a valid token
- [ ] Unit: missing, expired, wrong-audience and non-allowlisted tokens get 401/403; the limiter returns 429 past its limit
- [ ] Live: a real ID token from the dev build reaches a test route; the same request with the token's last character changed gets 401
- [ ] Perf: n/a

## B3 · Search

- [ ] Depends on: B2
- [ ] Files: `backend/app/models/ytmusic.py`, `backend/app/routers/search.py`, `backend/app/schemas/search.py`, `backend/tests/test_search.py`, `backend/pyproject.toml` (+ `ytmusicapi`, ask first)
- [ ] Change: the gateway calls ytmusicapi and parses its loose dicts into typed results at that boundary. `q` is 1 to 200 characters. Songs carry `video_id`, title, one main artist, album, duration, artwork URL. Video results are dropped.
- [ ] Result: `GET /search?q=...` returns songs, albums or playlists
- [ ] Unit: a fake gateway; schema shape, length limits, videos never returned, gateway failure becomes a 502 with no detail
- [ ] Live: search "bohemian rhapsody" from a running server; the first song result has an 11-character `video_id` and no result is a video
- [ ] Perf: search latency, p50 of 10 calls, measured once and recorded as the baseline for later changes

## B4 · Album and playlist tracks

- [ ] Depends on: B3
- [ ] Files: `backend/app/models/ytmusic.py`, `backend/app/routers/collections.py`, `backend/app/schemas/search.py`, `backend/tests/test_collections.py`
- [ ] Change: return the ordered track list of an album or public playlist, using the same song schema as search. Ids are validated by pattern before use.
- [ ] Result: the app can show and download a whole playlist in its order
- [ ] Unit: order kept, unavailable tracks marked, bad id gets 422
- [ ] Live: a public 50+ track playlist returns every track in order
- [ ] Perf: n/a

## B5 · Download

- [ ] Depends on: B2, B0 passed
- [ ] Files: `backend/app/models/downloader.py`, `backend/app/routers/download.py`, `backend/tests/test_download.py`, `backend/pyproject.toml` (+ `yt-dlp`, ask first)
- [ ] Change: `video_id` must match `^[A-Za-z0-9_-]{11}$`; the URL is built by the server, never taken from the client. Quality maps to one audio-only format (Normal = 140 m4a AAC, High = 251 webm Opus), so no ffmpeg. Both play on the phone as downloaded (B0). Install `yt-dlp[default]` and pass `--js-runtimes node`. The file streams with its content type and length. A semaphore caps concurrent downloads.
- [ ] Result: the phone receives a playable audio file
- [ ] Unit: a fake downloader; bad id and bad quality get 422; the format map; the cap queues the extra download; a failed download ends with an error, not a truncated 200
- [ ] Live: download one song at each quality from the running server and play both files on the phone
- [ ] Perf: time to first byte and total time for one 4-minute song; the run fails if the total exceeds 2x the B0 spike time

## B6 · Link YouTube Music (device code)

- [ ] Depends on: B2
- [ ] Files: `backend/app/models/google_oauth.py`, `backend/app/routers/youtube_link.py`, `backend/app/schemas/youtube_link.py`, `backend/tests/test_youtube_link.py`
- [ ] Change: start the device-code flow, poll it, and refresh tokens with the TV client id and secret. Uses ytmusicapi's own OAuth helpers, so no new dependency. Tokens go back to the phone and are never logged.
- [ ] Result: the phone shows a code, the user approves it at google.com/device, and the phone stores the tokens in secure storage
- [ ] Unit: pending, approved, denied and expired codes; refresh failure becomes 401; a log capture shows no token text
- [ ] Live: link a real account end to end with the dev build
- [ ] Perf: n/a

## B7 · Library browse

- [ ] Depends on: B6, B3
- [ ] Files: `backend/app/models/ytmusic.py`, `backend/app/routers/library.py`, `backend/tests/test_library.py`
- [ ] Change: build a ytmusicapi client per request from the YouTube token header; return the user's playlists and liked songs in the B3 schema. Read only. Nothing is written back to YouTube Music.
- [ ] Result: the app can browse the user's own library
- [ ] Unit: a missing or expired YouTube token gets 401; no state is kept between requests
- [ ] Live: a linked account lists the same playlists as music.youtube.com
- [ ] Perf: n/a

## B8 · Deploy

- [ ] Depends on: B5
- [ ] Files: `backend/deploy/` (service file and reverse-proxy example), `README.md` backend section
- [ ] Change: one uvicorn process (the rate limiter is in memory) behind a TLS reverse proxy, trusting forwarded headers only from the proxy; a scheduled `yt-dlp` upgrade path
- [ ] Result: the dev build talks to the real server over HTTPS
- [ ] Live: search and one download from the phone on mobile data
- [ ] Perf: n/a

## Open decisions

1. Who may use the server: an allowlist of Google accounts, set as `ALLOWED_EMAILS` (comma-separated) in the server's own environment file, never in the repo. Answered by user 2026-11-29.
2. Server host: YouTube often blocks data-centre IPs (EC2, Oracle and similar), so the first choice is a home server. Run B0 there first. The user named signing in with the user's Google account as the fallback. That means browser cookies for yt-dlp, not the device-code tokens, so it needs its own decision before any work starts.
3. iOS: High quality is webm Opus, which iOS's player doesn't play. Accepted by user 2026-11-29 while the app is Android-only.

## Not proven yet

- Nothing here has run. B0 is the first check.
- yt-dlp breaks when YouTube changes; staying on old versions isn't an option, so pinning needs a regular bump.
