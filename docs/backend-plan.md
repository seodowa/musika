# Backend plan (draft, 2026-11-29)

Goal: a backend the app can call to search YouTube Music and download audio-only songs, following the decisions already in `DECISIONS.md` (stateless, no server database, one shared access key, yt-dlp streams the file, Normal/High quality, MVC layout, single self-hosted instance).

Today the backend is `create_app()` with `/health` and the API docs turned off (`backend/app/main.py`, `backend/tests/test_health.py`).

This plan covers the backend only. The app's Search screen, download queue and server settings screen are a separate plan.

## What changes

| Endpoint | Auth | Purpose |
| --- | --- | --- |
| `GET /health` | none | unchanged |
| `GET /search?q=&kind=songs\|albums\|playlists` | key | YouTube Music search, never videos |
| `GET /albums/{browse_id}`, `GET /playlists/{playlist_id}` | key | track list, for "download the whole playlist" |
| `GET /download/{video_id}?quality=normal\|high` | key | streams one audio file; `Range: bytes=N-` gets 206 from N, the `ETag` is the file's SHA-256, an `If-Range` or `X-Partial-SHA256` (hash of the client's first N bytes) that doesn't match gets the whole file (B9) |

"Key" means the server's `API_KEY` sent as `Authorization: Bearer`, compared in constant time on every request. The server owner sets it in the server's environment file; each phone stores it in secure storage. (Google sign-in, the email allowlist and YouTube Music account linking were dropped on 2026-11-30.)

## PRs in landing order

```
B0 spike (no merge)
 └─ B1 config + layout
     └─ B2 auth + rate limit
         ├─ B3 search ── B4 album/playlist tracks
         └─ B5 download ── B8 deploy
```

B3 and B5 are independent after B2 and touch disjoint files. Review-gated (ask-first areas in `CLAUDE.md`): B2 (auth), B3 (first public response schema), B8 (release config). Each PR adding a dependency (B3, B5) asks first.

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

## B2 · Access key and rate limit

- [x] Depends on: B1
- [x] Files: `backend/app/config.py`, `backend/app/auth.py`, `backend/app/limits.py`, `backend/tests/test_auth.py`, `backend/tests/test_limits.py`
- [x] Change: `API_KEY` (at least 32 characters) is the only setting. A FastAPI dependency compares the bearer key in constant time and fails closed. An in-memory rate limiter per client address (the proxy's forwarded address once B8 trusts the proxy).
- [x] Result: every route except `/health` refuses calls without the key
- [x] Unit: missing, wrong, prefix, longer, wrong-scheme and non-ASCII keys get 401; the limiter returns 429 past its limit
- [x] Live: the key reaches a protected route on a running server; a wrong key gets 401
- [ ] Perf: n/a

Built 2026-11-30. The rate limit is a token bucket per client address: a burst of 60, refilled at 1 a second, applied to every request before routing, so failed key guesses count. Result and Live checked 2026-11-30 against `/search`: the key gets 200, a wrong or missing key gets 401.

## B3 · Search

- [x] Depends on: B2
- [x] Files: `backend/app/models/ytmusic.py`, `backend/app/routers/search.py`, `backend/app/schemas/search.py`, `backend/tests/test_search.py`, `backend/pyproject.toml` (+ `ytmusicapi`, ask first)
- [x] Change: the gateway calls ytmusicapi and parses its loose dicts into typed results at that boundary. `q` is 1 to 200 characters. Songs carry `video_id`, title, one main artist, album, duration, artwork URL. Video results are dropped.
- [x] Result: `GET /search?q=...` returns songs, albums or playlists
- [x] Unit: a fake gateway; schema shape, length limits, videos never returned, gateway failure becomes a 502 with no detail
- [x] Live: search "bohemian rhapsody" from a running server; the first song result has an 11-character `video_id` and no result is a video
- [x] Perf: search latency, p50 of 10 calls, measured once and recorded as the baseline for later changes

Done 2026-11-30. Responses are `{"results": [...]}` and `kind` defaults to `songs`. Perf baseline, dev PC on the home connection, the same query 10 times through the running server: p50 0.69 s (min 0.55 s, max 1.98 s). Calling the gateway directly took 0.59 to 0.64 s, so YouTube Music's reply is most of it. Repeating one query may hit an upstream cache, so a mix of queries could be slower.

## B4 · Album and playlist tracks

- [x] Depends on: B3
- [x] Files: `backend/app/models/ytmusic.py`, `backend/app/routers/collections.py`, `backend/app/schemas/search.py`, `backend/tests/test_collections.py`
- [x] Change: return the ordered track list of an album or public playlist, using the same song schema as search. Ids are validated by pattern before use.
- [x] Result: the app can show and download a whole playlist in its order
- [x] Unit: order kept, unavailable tracks dropped (they often have no video id, so they can't be downloaded), bad id gets 422
- [x] Live: a public 50+ track playlist returns every track in order
- [x] Perf: n/a

Done 2026-11-30. Responses are `{"tracks": [...]}`. Album ids match `^MPREb_[A-Za-z0-9_-]{1,64}$`, playlist ids `^[A-Za-z0-9_-]{2,64}$`. Playlists are capped at 5000 tracks. An id of the right shape that YouTube doesn't know gets 502, not 404, because ytmusicapi raises the same way for both.

## B5 · Download

- [x] Depends on: B2, B0 passed
- [x] Files: `backend/app/models/downloader.py`, `backend/app/routers/download.py`, `backend/tests/test_download.py`, `backend/pyproject.toml` (+ `yt-dlp`, ask first)
- [x] Change: `video_id` must match `^[A-Za-z0-9_-]{11}$`; the URL is built by the server, never taken from the client. Quality maps to one audio-only format (Normal = 140 m4a AAC, High = 251 webm Opus), so no ffmpeg. Both play on the phone as downloaded (B0). Install `yt-dlp[default]` and pass `--js-runtimes node`. The file is sent whole with its content type and length. A semaphore caps concurrent downloads.
- [x] Result: the phone receives a playable audio file
- [x] Unit: a fake downloader; bad id and bad quality get 422; the format map; the cap queues the extra download; a failed download ends with an error, not a truncated 200
- [x] Live: download one song at each quality from the running server and play both files on the phone
- [x] Perf: time to first byte and total time for one song; the run fails if the total exceeds 1.5x the bare yt-dlp CLI on the same song and day (changed from 2x the B0 time by the user, 2026-11-30)

Built 2026-11-30. `quality` defaults to `normal`. Files over 50 MB fail. Two downloads run at once and up to 8 more wait; past that the route answers 503 with `Retry-After: 10`. Live from the dev PC: a 5:55 song took 8.7 s (Normal) and 9.4 s (High), and the whole file arrives at once because it is downloaded before sending. The CLI took 7.8 to 8.4 s for the same song, so the worst case is 9.4 / 7.8 = 1.2x, inside the 1.5x gate. 4 s of each download is a wait yt-dlp says YouTube requires. Live (user, 2026-12-01): both qualities downloaded from the home server through the tunnel and played; B0 already showed the phone plays both formats.

## B8 · Deploy

- [x] Depends on: B5
- [x] Files: `backend/deploy/` (service file and reverse-proxy example), `README.md` backend section
- [x] Change: one uvicorn process (the rate limiter is in memory) behind a TLS reverse proxy, trusting forwarded headers only from the proxy; a scheduled `yt-dlp` upgrade path
- [ ] Result: the dev build talks to the real server over HTTPS
- [x] Live: search and one download from the phone on mobile data
- [ ] Perf: n/a

Written 2026-11-30: `backend/deploy/musika-backend.service`, `musika-ytdlp-upgrade.service`, `musika-ytdlp-upgrade.timer`, and the README "Backend server" section. On 2026-12-01 the ISP's CGNAT ruled out open ports, so a Cloudflare Tunnel replaced Caddy and the `Caddyfile` was removed. Live (user, 2026-12-01): from a laptop on the phone's mobile hotspot, `/health`, `/search` and both download qualities returned 200 through the tunnel, and the backend log showed the client's own public IPv6 address. Result stays unticked until the app has a client for the server.

## Open decisions

1. Who may use the server: anyone the owner gives the shared `API_KEY`, set in the server's own environment file, never in the repo. Answered by user 2026-11-30, replacing the Google account allowlist of 2026-11-29.
2. Server host: YouTube often blocks data-centre IPs (EC2, Oracle and similar), so the first choice is a home server. Run B0 there first. The user named signing in with the user's Google account as the fallback. That means browser cookies for yt-dlp, not the device-code tokens, so it needs its own decision before any work starts.
3. iOS: High quality is webm Opus, which iOS's player doesn't play. Accepted by user 2026-11-29 while the app is Android-only.

## Not proven yet

- Nothing here has run. B0 is the first check.
- yt-dlp breaks when YouTube changes; staying on old versions isn't an option, so pinning needs a regular bump.
