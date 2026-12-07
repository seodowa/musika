# Progress

## 2026-12-07 · Playlists show songs not downloaded yet (P4c)

- Done: `src/models/playlists.ts`: `pendingCount` in `listPlaylists` and `getPlaylist`. `src/controllers/library.ts`: a playlist row reads "N songs · M not downloaded yet" while tracks are pending. `src/app/playlist.tsx`: "N songs not downloaded yet" under Back to Library; an all-pending playlist says "Songs appear here as they finish downloading." `src/controllers/download-queue.tsx`: cancelling a download (queued or running) refreshes the Library and playlist screen. Tests in `playlists`, `library`, `playlist`, `download-queue`.
- Verified: new tests failed before the code (9), pass after. `npx tsc --noEmit`, `npx expo lint`, `npm run format:check`, `npm test` (715 passed). Sonnet reviewer approved, no warnings.
- Not done / known issues: not checked on a phone. A download that fails for good stays counted as not downloaded yet; the empty-state hint ("as they finish downloading") is then optimistic. The running-cancel refresh test mocks the worker. This finishes the playlists plan (P0 to P4c).
- Next: on the phone, check the New playlist button, a playlist screen, Add to playlist, and Download all on a YouTube playlist (copy appears, fills in, cancel lowers the count).
- Blocked on: nothing.

## 2026-12-07 · Download all saves a YouTube playlist (P4b)

- Done: `src/controllers/search.ts`: on a YouTube playlist, Download all saves the local copy (`saveYoutubePlaylist`), refreshes the Library, says "Saved to your playlists", then queues only the songs not in the library; failures say "Couldn’t save the playlist" or "Couldn’t queue some downloads". A playlist whose songs are all downloaded but has no local copy shows "Save playlist" instead (`hasYoutubePlaylist`). Double presses are ignored. Albums and Search are unchanged. `src/components/remote-song-list.tsx` takes the playlist and the button label; `src/app/collection.tsx` passes it. `src/models/playlists.ts`: stored names capped at 100 characters. Tests in `collection` and `playlists`.
- Verified: new tests failed before the code, pass after. `npx tsc --noEmit`, `npx expo lint`, `npm run format:check`, `npm test` (707 passed). Sonnet reviewer approved; its follow-ups (save-only try, queue error, name cap, double-press guard) are in. A finished download already calls `libraryChanged()` (`src/controllers/download-queue.tsx`), so the playlist fills in on screen.
- Not done / known issues: not checked on a phone. The local playlist's count shows only downloaded songs until P4c. A song already paused or failed in Downloads stays that way; resume it there and it joins the playlist when it finishes. The double-press guard has no test.
- Next: P4c, show how many songs are still downloading on the playlist screen and Library row.
- Blocked on: nothing.

## 2026-12-07 · Downloaded playlists: database and model (P4a)

- Done: `src/models/migrations.ts` V7: `playlists.yt_playlist_id` (unique, null for local playlists) and `playlist_pending` (playlist, position, video id). Additive only. `src/models/playlists.ts`: `saveYoutubePlaylist` finds or makes the local copy by YouTube id, puts library songs at their YouTube position, parks the rest as pending and returns the ones to download (deduplicated, none whose slot is taken); `attachPendingSong`; `addSongsToPlaylist` appends past pending slots too. `src/models/songs.ts`: `librarySongIds` (the existing "in library" rule, now giving song ids). `src/models/download-files.ts`: a saved download fills its pending slots in the same transaction. `src/models/downloads.ts`: cancelling a queued or running download clears its pending rows. Tests in `migrations`, `songs`, `playlists`, `download-files`, `downloads`.
- Verified: new tests failed before the code (15), pass after. `npx tsc --noEmit`, `npx expo lint`, `npm run format:check`, `npm test` (699 passed). Sonnet reviewer approved (migration checked: additive, inside the per-version transaction, existing playlists kept); its follow-ups are in.
- Not done / known issues: no UI yet, so nothing calls `saveYoutubePlaylist`. Not run on a phone's SQLite (node:sqlite in tests only). A playlist's song count shows only songs already downloaded. A download that fails for good leaves its slot pending.
- Next: P4b, Download all on a playlist calls `saveYoutubePlaylist` and queues `missing`, and shows how many are still downloading.
- Blocked on: nothing.

## 2026-12-07 · Add to playlist

- Done: `src/components/song-actions.tsx`: "Add to playlist" in the song menu (Library and playlist screen) swaps the sheet to the playlists by name. Choosing one adds the song at the end and says "Added to <name>", or says "Already in <name>" and adds nothing; failures say "Couldn’t add to <name>" or "Couldn’t load your playlists". With no playlists it points to the New playlist button. The sheet's view is now one typed state (menu, rename, playlists). `src/models/playlists.ts`: `playlistHasSong`. Tests in `song-actions` and `playlists`.
- Verified: new tests failed before the code (5), pass after. `npx tsc --noEmit`, `npx expo lint`, `npm run format:check`, `npm test` (682 passed). Sonnet reviewer approved; its follow-ups (success steps outside the try, typed view, failure tests, announced load failure) are in. The implementer couldn't run commands (classifier outage); the operator ran every gate.
- Not done / known issues: not checked on a phone or with TalkBack. The "already in" check and the insert are two steps; only the double-tap guard protects them, which is enough until P4 adds a second writer. No way to remove a song from a playlist, reorder, rename or delete a playlist yet.
- Next: P4 in `docs/playlists-plan.md`, downloaded playlists (needs the approved migration).
- Blocked on: nothing.

## 2026-12-07 · Playlist screen

- Done: `src/app/playlist.tsx` (`/playlist?id=`): the playlist's name, its songs in order (tap plays the playlist from that song, More options and screen reader actions as in the Library), an empty state, "Playlist not found" for a bad or unknown id (checked before any query), and Try again on a load failure. Back to Library and the hardware back go to `/`; the Library tab stays active (`src/constants/tabs.ts`). `src/models/playlists.ts`: `getPlaylist`. `src/controllers/library.ts`: `usePlaylist`, reloaded by `libraryChanged()`. `src/app/index.tsx`: a playlist row opens it. Separate refactor commit first: `src/components/song-row-behavior.ts` shares the Library's song tap and row actions. Tests in `playlist`, `library`, `playlists`, `tabs`.
- Verified: new tests failed before the code, pass after. `npx tsc --noEmit`, `npx expo lint`, `npm run format:check`, `npm test` (675 passed); the refactor commit alone also passed every gate (656). Sonnet reviewer approved; its follow-ups (unique row keys for a song listed twice, failure and reload tests) are in.
- Not done / known issues: not checked on a phone. Playing a playlist records song plays only, not a playlist play, so playlists don't show in Recently played. Playlists can't be renamed or deleted yet. The hardware back handler has no test.
- Next: P3 in `docs/playlists-plan.md`, Add to playlist in the song menu.
- Blocked on: nothing.

## 2026-12-07 · New Playlist button only under Library > Playlists

- Done: `src/app/index.tsx`: the New playlist button, and its extra list padding, show only while the Playlists chip is selected. `CLAUDE.md`: commits go ahead without asking once tests, prettier, lint, the project rules and the MDs pass and the reviewer approves (user's instruction). `DECISIONS.md`, `docs/playlists-plan.md` updated. Tests in `library`.
- Verified: new tests failed before the change (3 of 19), pass after. `npx tsc --noEmit`, `npx expo lint`, `npm run format:check`, `npm test` (656 passed). Sonnet reviewer approved.
- Not done / known issues: not checked on a phone. Albums and Artists chips have no direct test; they share the same check as Songs.
- Next: P2 in `docs/playlists-plan.md`, the playlist screen opened from a Library row.
- Blocked on: nothing.

## 2026-12-07 · New Playlist button on the Library

- Done: `src/components/new-playlist-button.tsx`: a 56 dp round "New playlist" button at the bottom right of the Library, above the tab bar and mini player. It opens a sheet with a Name field and a Create button that is off while the name is blank. Create stores the playlist (`createPlaylist`), refreshes the Library and says "Playlist created". A failure keeps the sheet and the name and says "Couldn’t create the playlist". `src/app/index.tsx` mounts it and adds its height to the list's bottom padding. Tests in `new-playlist-button` and `library`. Built through the agent pipeline: Sonnet implementer, Sonnet reviewer approved, review fixes applied.
- Verified: new tests failed before the component, pass after. `npx tsc --noEmit`, `npx expo lint`, `npm run format:check`, `npm test` (655 passed).
- Not done / known issues: not checked on a phone (button position over the mini player, keyboard). A new playlist can't be opened or filled yet (P2, P3). The sheet's form styles repeat the Rename form's; share them when P3 adds a third form.
- Next: P2 in `docs/playlists-plan.md`, the playlist screen opened from a Library row.
- Blocked on: nothing.

## 2026-12-07 · Prettier, agent pipeline rule, local playlists plan

- Done: `prettier` 3.10.2 and `eslint-config-prettier` 10.1.9 (exact devDependencies), `.prettierrc.json` (printWidth 140, `endOfLine: auto` because of `core.autocrlf`), `.prettierignore` (JS/TS app code only), `format` and `format:check` scripts, `eslint-config-prettier/flat` last in `eslint.config.js`. Whole repo formatted once. `CLAUDE.md`: AGENT PIPELINE rule (plan on Opus 5.5 medium, implement on Sonnet 5.5 medium, Sonnet 5.5 high reviewer approves; commit only when tests, prettier and lint pass) and format commands. `DECISIONS.md`: local playlists, downloaded playlists, prettier. `docs/playlists-plan.md`: steps P0 to P4.
- Verified: `npm run format:check`, `npx tsc --noEmit`, `npx expo lint`, `npm test` (649 passed). Reviewer subagent approved; it compared token streams of every changed file at HEAD and now, and found only formatting changes.
- Also done: CI (`.github/workflows/ci.yml`) runs `npm run format:check` after lint (user approved).
- Not done / known issues: `src/__tests__/app/search.test.tsx` needed a second prettier pass once; it is stable now. `npm audit` shows 23 moderate advisories that were there before.
- Next: P1 in `docs/playlists-plan.md`, the New Playlist button on the Library tab.
- Blocked on: nothing.

## 2026-12-06 · Rename a song from the Library

- Done: `src/models/songs.ts`: `renameSong` sets the title and artist (an existing artist is reused, a blank one clears it, an artist left with no songs is removed). `src/controllers/library.ts`: `renameInLibrary`. `src/components/song-actions.tsx`: Rename in the song menu opens a form in the same sheet (Title, Artist, Save; Save is off while the title is blank). `src/components/bottom-sheet.tsx`: the sheet sits in a `KeyboardAvoidingView` so the keyboard doesn't cover the form. Tests in `songs` and `song-actions`.
- Verified: new tests failed before the code, pass after. `npx tsc --noEmit`, `npx expo lint`, `npm test` (649 passed).
- Not done / known issues: not checked on a phone, including the keyboard lift. A song that is playing or queued keeps its old name in Now playing and the Queue until it is queued again. A local song's new name is replaced by its file tags if the file itself changes and is scanned again. No row screen reader action for Rename; it is in the More options menu.
- Next: on the phone, rename and delete a downloaded and a local song.
- Blocked on: nothing.

## 2026-12-06 · Delete a song from the Library

- Done: `src/models/download-files.ts`: `removeDownloadedSong` becomes `deleteSong`, for any song: file first, then the row and empty albums and artists. `src/controllers/library.ts`: `deleteFromLibrary` (delete, unused artwork, `libraryChanged`), also used by `src/controllers/downloaded-songs.ts`. `src/components/song-actions.tsx`: Delete in the song menu and `useDeleteSong` (confirmation, toast, playing song refused). `src/app/index.tsx`: Delete in the row's screen reader actions. Tests updated in `download-files`, `song-actions`, `library` and `library-switching`.
- Verified: new tests failed before the code, pass after. `npx tsc --noEmit`, `npx expo lint`, `npm test` (644 passed).
- Not done / known issues: not checked on a phone; deleting a `content://` file in a picked folder is untested on Android and may fail without write access (the app then says so and keeps the song). A deleted song that is still queued stays in the queue; what happens when playback reaches it is untested (Downloads remove had the same gap).
- Next: Rename (title and artist), one component and its test.
- Blocked on: nothing.

## 2026-12-06 · Now playing artwork sharp again after Lyrics

- Done: `src/components/now-playing.tsx`: the artwork and lyrics branches are keyed fragments. Before, React reused the 48 px Lyrics row's `Image` for the big artwork on the way back, so the cover kept its small decode and looked blurry.
- Verified: a throwaway test showed the same `Image` instance before the fix and a new one after. `npx tsc --noEmit`, `npx expo lint`, `npm test` (640 passed).
- Not done / known issues: not checked on a phone; that the reused native view kept the small decode is inferred, not seen. No regression test kept: instance identity is an internal detail.
- Next: on the phone, open Lyrics and go back; the cover should stay sharp.
- Blocked on: nothing.

## 2026-12-06 · Playlist songs already in the library show as downloaded

- Done: `src/models/songs.ts`: `downloadedVideoIds` is now `songsInLibrary`; a result counts as in the library when its video id matches, or when a library song has the same title and artist (case and spaces ignored). Playlists often list another video id for a song already downloaded, so it showed a download button and downloaded again. `src/controllers/search.ts` passes title and artist. Tests in `src/__tests__/models/songs.test.ts`.
- Verified: new tests failed before the fix, pass after. `npx tsc --noEmit`, `npx expo lint`, `npm test` (640 passed).
- Not done / known issues: not checked on a phone. A result with no artist only matches by video id. Different titles for the same song (for example "Song (Official Video)") still don't match. Local files with the same title and artist also count as in the library.
- Next: on the phone, open a playlist with a song already downloaded and check it shows the tick.
- Blocked on: nothing.

## 2026-12-05 · Settings tab, YT Music lyrics, sharper online artwork

- Done: plan `docs/settings-lyrics-plan.md` and decisions in `DECISIONS.md`. P0 `backend/app/models/ytmusic.py`: `largest_artwork` asks Google for `=w1200-h1200` on `googleusercontent.com` covers (song results carry at most 120 px). S1/S2: `src/app/profile.tsx` is now `src/app/settings.tsx` (tab, label, gear icon); Server, Local folders, Tags and Downloads go back to Settings; Settings links to Downloads; Search's "Manage" link is gone. L1 `GET /lyrics/{video_id}` (`backend/app/routers/lyrics.py`, `YTMusicGateway.lyrics`). L2 migration V6 `song_lyrics` and `src/models/song-lyrics.ts`. L3 `songLyrics` in `src/models/musika-api.ts` (`getJson` shared with `getList`). L4 `src/controllers/lyrics.ts`: file lyrics, then saved, then the server for downloaded songs; new `unavailable` state. L5 `src/components/lyrics.tsx`: "Can’t fetch lyrics", "No lyrics for this song", source line.
- Verified: `npx tsc --noEmit`, `npx expo lint`, `npm test` (638 passed), `uv run pytest` (131 passed), `ruff check` and `ruff format --check` green. Live against YT Music from the dev PC: `w1200-h1200` cover served (136 KB); `YTMusicGateway.lyrics` returned text and "Source: Musixmatch". Two reviewer subagents approved (P0 + Settings; lyrics).
- Not done / known issues: nothing ran on a phone, and the home server needs the backend redeploy for `/lyrics` and the bigger covers. Songs downloaded earlier keep their 120 px covers. `unavailable` lyrics are not retried when the phone comes back online; closing and reopening Lyrics retries. A server without the `/lyrics` route answers 404, which shows "No lyrics for this song". YT lyrics are plain text, never synced. `package.json` / `package-lock.json` have uncommitted expo patch bumps (58.1.0 to 58.1.1 and others) made outside this work.
- Next: redeploy the backend, then on the phone check the Settings tab, a downloaded song's lyrics online and in airplane mode, and a new download's cover in Now playing.
- Blocked on: nothing.

## 2026-12-01 · Automatic backend deploys

- Done: `.github/workflows/deploy-backend.yml` (self-hosted runner labelled `musika-server`; push to `main` touching `backend/`, or by hand), `backend/deploy/musika-deploy` (root-only script: reset `uv.lock`, pull `main`, sync with yt-dlp upgraded, restart), `musika-ytdlp-upgrade.service` shares its lock, README "Automatic deploys" (deploy key for root, runner, sudo rule with no arguments), `DECISIONS.md`.
- Verified: `sh -n` on the script, YAML parses, `systemd-analyze verify` on the unit clean; two security reviews by a subagent, approved after fixes.
- Not done / known issues: nothing ran on the server or on GitHub. The updated `musika-ytdlp-upgrade.service` must be copied to the server.
- Next: user follows README "Automatic deploys", then runs the workflow by hand; then the phone check from the entry below.
- Blocked on: the user's server setup.

## 2026-12-01 · App side: plan, server settings, search, download queue

- Done: `docs/app-plan.md` (the app plan; decisions in `DECISIONS.md`). A1 `src/models/server-settings.ts`: URL and key in `expo-secure-store` (new dependency), validated before saving. A3 `src/models/musika-api.ts`: search client, error mapping, download request. A2 `src/app/server.tsx`, `src/controllers/server-settings.ts`: Server screen from Profile with Save and Test connection. `src/components/artwork.tsx`: online artwork skips the local thumbnail. A4a `src/app/search.tsx`, `src/controllers/search.ts`: online song search with cancel on new query, back or leaving the tab. A5 migration V5 (`downloads`, `download_prefs`, `recent_searches`) and `src/models/downloads.ts`. B9 `backend/app/routers/download.py`: `Range` resume with `ETag`/`If-Range` and `X-Partial-SHA256` (the phone can't read response headers, so it sends the hash of the bytes it has). `jest/fake-file-system.ts`: shared fake. A6a `src/models/download-files.ts`: a finished download becomes a library song (`.m4a` Normal, `.opus` High), artwork fetched afterwards.
- Verified: `npm test`, `npx tsc --noEmit`, `npx expo lint`, `uv run pytest`, `ruff` all green at each commit; a reviewer subagent approved each step. Live on the dev PC: a download cut at 2 000 000 bytes resumed with `curl -C -` (`If-Range` and `X-Partial-SHA256`), joined file byte-identical; random bytes with their hash got the full file.
- Not done / known issues: nothing ran on a phone; `expo-secure-store` and `expo-network` need a new EAS dev build, and the home server needs `git pull` and a restart for B9. `downloads.etag` column is unused. `src/models/artwork-files.ts` doesn't await the thumbnail `move` (pre-existing; a failed move is an unhandled rejection).
- Also done: A6b `src/controllers/download-worker.ts` (one download, pause, cancel, resume with `X-Partial-SHA256`); A6c `src/controllers/download-queue.tsx` (`DownloadQueueProvider` in `AppTabs`, one at a time, Wi-Fi only with `expo-network`, new dependency); A7 `src/components/download-button.tsx` and download buttons, Download all and saved count on Search.
- Also done: A8 `src/app/downloads.tsx` with `src/controllers/download-prefs.ts`, `downloads-in-progress.ts`, `downloaded-songs.ts`: Wi-Fi only and quality (saving wakes the queue), In progress with Pause all / Resume all, storage summary, Downloaded with remove. Search results link to it with Manage.
- Also done: A4b In my library / Online toggle (`searchLibrarySongs`), A4c recent searches (`src/models/recent-searches.ts`), A9 albums and playlists (`searchCollections`, `collectionTracks`, `src/app/collection.tsx`, Songs / Albums / Playlists chips; `src/components/remote-song-list.tsx` shared by Search and the collection screen). Every step in `docs/app-plan.md` is ticked.
- Next: the phone check: new EAS dev build (`expo-secure-store`, `expo-network`), `git pull` and restart on the server (B9), then on mobile data search, download in both qualities, kill the app mid-download and reopen, and play both in airplane mode.
- Blocked on: nothing.

## 2026-12-01 · Home server live behind a Cloudflare Tunnel

- Done: `README.md`: the server setup uses a Cloudflare Tunnel (`cloudflared` to `127.0.0.1:8000`) instead of Caddy and port forwarding, and step 1 gives the `uv` install command for `/usr/local/bin`. `backend/deploy/Caddyfile`: removed. `DECISIONS.md`: the tunnel decision (user; the ISP uses CGNAT). `docs/backend-plan.md`: B5 Live and B8 Live ticked.
- Verified (user, on the home server): `curl /health` gave `{"status":"ok"}` through the tunnel. From a laptop on the phone's mobile hotspot, `/search` with the key returned songs, and `/download/<id>` returned 200 for Normal and High; both files played. `sudo journalctl -u musika-backend` showed the client's public IPv6 address, so the rate limit sees each client's own address through `cloudflared`.
- Not done / known issues: the rate limit keys on the exact IPv6 address, so a client can rotate addresses inside its `/64` for more requests; accepted for a few personal users. B8 Result waits for the app's server client. Cloudflare terminates TLS, so it can see the key and traffic.
- Next: plan the app side: server settings screen (URL and key in secure storage), Search screen, and download queue.
- Blocked on: nothing.

## 2026-11-30 · Backend B8: deploy files

- Done: `backend/deploy/musika-backend.service`: uvicorn on `127.0.0.1:8000`, one worker, `--proxy-headers --forwarded-allow-ips 127.0.0.1`, no `Server` header, runs as user `musika` with `/etc/musika/backend.env`, Node on `PATH`, yt-dlp cache in `/var/cache/musika`, and systemd sandboxing (`ProtectSystem=strict`, `ProtectHome`, `PrivateTmp`, `NoNewPrivileges`, empty capability set). `musika-ytdlp-upgrade.service` and `.timer`: weekly `uv sync --no-dev --upgrade-package yt-dlp`, then restart. Both the README's first sync and the upgrade set `UV_PYTHON_INSTALL_DIR=/opt/musika-python`: without it, on a server with no system Python 3.12, uv puts Python in `/root` and the `musika` user can't run the venv (found by the reviewer subagent; the fix was approved on re-review). `backend/deploy/Caddyfile`: TLS by Caddy, 16 KB body cap, proxy to uvicorn. `README.md`: "Backend server" setup steps. `DECISIONS.md`: the relaxed download speed gate (user) and the deploy layout. `OPEN-QUESTIONS.md`: the gate question is answered and removed. `docs/backend-plan.md`: B5 Perf ticked (worst case 1.2x the bare CLI), B8 files ticked.
- Verified: `systemd-analyze verify` on all three units: the only message is that `/opt/musika/backend/.venv/bin/uvicorn` doesn't exist on this PC. uvicorn started with the service's flags: 61 calls with `X-Forwarded-For: 198.51.100.1` gave 60 x 200 and 1 x 429; another forwarded address got 200; `X-Forwarded-For: 203.0.113.50, 198.51.100.1` still got 429, so a client can't dodge the limit by adding an address; no `Server` header. In a scratch folder, `UV_PYTHON_INSTALL_DIR=<dir> uv sync --no-dev --python-preference only-managed` made the venv's `python` resolve into `<dir>`, imported `uvicorn`, `yt_dlp` and `ytmusicapi`, and installed no pytest.
- Not done / known issues: the Caddyfile was not validated (no Caddy, Docker or Podman here). Nothing ran on the home server. B5's phone playback and B8's mobile-data check wait for the user. The upgrade timer changes `uv.lock` on the server, so `git pull` there may need `git checkout backend/uv.lock` first.
- Next: user sets up the home server from the README, then searches and downloads from the phone on mobile data.
- Blocked on: the user's server setup and phone checks.

## 2026-11-30 · Backend B5: download route

- Done: `backend/app/routers/download.py`: `GET /download/{video_id}?quality=normal|high` behind `require_key`. The id must match `^[A-Za-z0-9_-]{11}$`; `quality` defaults to `normal`. The body is the whole file with its `Content-Type` and `Content-Length`. Any download error goes through `from_youtube`: logged, then 502 before any byte is sent, so a failure is never a partial 200. `backend/app/models/downloader.py`: past 2 running and 8 waiting (`MAX_QUEUED`), `download` raises `DownloadBusy` at once and the route answers 503 with `Retry-After: 10`. Each waiting download holds a server thread, so this keeps one key holder from using all 40 and stalling search. `backend/app/main.py` creates one `Downloader` on `app.state.downloader` and includes the router. `backend/tests/test_download.py`: 11 tests with a fake downloader; `backend/tests/test_downloader.py`: 2 new queue tests. `docs/backend-plan.md`: B5 ticked except Live and Perf.
- Verified: `uv run pytest` 91 passed, 3 runs. `ruff check` and `ruff format --check` clean. Reviewer subagent approved. Live with an invented key, `BSTsnWoslP4`: Normal 200, `audio/mp4`, 5 732 065 bytes, `ftypisom`, first byte at 8.72 s, done at 8.72 s; High 200, `audio/webm`, 5 954 015 bytes, WebM magic, 9.36 s. Three Normal downloads started together finished at 7.4 s, 9.4 s and 15.1 s: the third waited for a slot.
- Not done / known issues: the files were not played on the phone. Time to first byte equals total time, because the file is downloaded fully before sending. A download keeps running if the phone disconnects, because the thread can't be cancelled; it only wastes bandwidth. The 503 queue cap was added after the live run and is checked by unit tests only. The timing gate is an open question.
- Next: user plays a downloaded Normal and High file on the phone; then B8 deploy, which is release config and needs the user.
- Blocked on: the phone check and the timing-gate question.

## 2026-11-30 · Backend B5: downloader

- Done: `backend/pyproject.toml`, `backend/uv.lock`: `yt-dlp[default]` 2026.11.23, approved by user. `backend/app/models/downloader.py`: `Downloader.download(video_id, quality)` builds the YouTube URL itself, maps Normal to format 140 (`audio/mp4`) and High to 251 (`audio/webm`), runs yt-dlp with `js_runtimes` node into a temporary folder, reads the one file into memory and deletes the folder. `max_filesize` is 50 MB; yt-dlp skips a bigger file silently, so anything but exactly one file raises `DownloadFailed`. A `BoundedSemaphore` lets 2 downloads run at once and queues the rest. It checks the video id against `^[A-Za-z0-9_-]{11}$` itself, and checks the file size after download, because yt-dlp only enforces `max_filesize` when YouTube sends a length. `backend/tests/test_downloader.py`: 11 tests with a fake fetch.
- Verified: `uv run pytest` 78 passed. `ruff check` and `ruff format --check` clean. Reviewer subagent approved. Live on the dev PC, `BSTsnWoslP4` (5:55): Normal 5 732 065 bytes starting `ftypisom` in 9.72 s; High 5 954 015 bytes starting with the WebM magic `1A 45 DF A3` in 8.53 s; with the cap patched to 100 000 bytes the download raised `DownloadFailed` and left no file.
- Timing: the plan's gate (total under 2x the B0 time of 2 to 4 s) fails, and the server isn't the cause. The bare yt-dlp CLI took 8.44 s and 7.79 s for the same song today. `yt-dlp -v` shows `Sleeping 4.00 seconds as required by the site`; extraction took 3.4 to 3.7 s and the transfer 0.35 s. The wait is YouTube's, and skipping it risks refused downloads.
- Not done / known issues: no route yet. Node must be installed on the server. The whole file is held in memory until sent; the download slot is freed before sending, so peak memory is up to 50 MB per response still in flight. The relaxed timing gate waits on the user (`OPEN-QUESTIONS.md`).
- Next: B5 `GET /download/{video_id}?quality=` route, with its test.
- Blocked on: nothing for the route; the timing gate is an open question.

## 2026-11-30 · Backend B4: album and playlist routes (B4 done)

- Done: `backend/app/routers/collections.py`: `GET /albums/{browse_id}` and `GET /playlists/{playlist_id}` behind `require_key`, returning `{"tracks": [...]}`. Ids are checked by pattern before YouTube is called. `backend/app/routers/upstream.py`: `get_gateway` and `from_youtube` (any gateway error is logged and becomes 502) moved out of `search.py`, which now uses them. `backend/app/main.py` includes the router. `backend/tests/test_collections.py`: 14 tests; `backend/tests/test_search.py` imports `get_gateway` from its new place. `docs/backend-plan.md`: B4 ticked.
- Verified: `uv run pytest` 67 passed. `ruff check` and `ruff format --check` clean. Reviewer subagent approved. Live with an invented key: the album gave 12 tracks; the 79-track playlist gave 79 in order in 0.70 s; `/albums/nope` got 422; `/albums/MPREb_doesnotexist000` got 502.
- Not done / known issues: an unknown id of the right shape gets 502 rather than 404. An encoded `/` in an id (`%2F`) gets 404 from routing, before any check runs.
- Next: B5 download. It adds `yt-dlp`, which needs the user's approval first.
- Blocked on: user approval for the `yt-dlp` dependency.

## 2026-11-30 · Backend B4: album and playlist tracks in the gateway

- Done: `backend/app/models/ytmusic.py`: `album_tracks(browse_id)` and `playlist_tracks(playlist_id)` return `Song` lists in YouTube's order. `parse_track` is shared with search: album tracks have no thumbnails or artist of their own, so they take the album's widest artwork, title and first artist; a track's album can be a string (album pages), a dict or null (playlists). Unavailable tracks are dropped (`DECISIONS.md`). Playlists are fetched up to `MAX_PLAYLIST_TRACKS` = 5000, YouTube's playlist maximum. `backend/tests/test_ytmusic.py`: 3 new tests.
- Verified: `uv run pytest` 53 passed. `ruff check` and `ruff format --check` clean. Live: "A Night At The Opera" gave 12 tracks with the album's 544 px artwork; the 79-track playlist `RDCLAK5uy_nFD4lodGvr1kb0xlJOOfEi0tGWI7cQKK0` gave 79 songs in the same order as ytmusicapi's raw list, in 0.67 s.
- Not done / known issues: no route yet, so ids are not validated yet. A playlist of thousands of tracks takes one page request per 100 tracks. Reviewer subagent approved.
- Next: B4 `GET /albums/{browse_id}` and `GET /playlists/{playlist_id}` routes with id patterns.
- Blocked on: nothing.

## 2026-11-30 · Backend B3: search route (B3 done)

- Done: `backend/app/routers/search.py`: `GET /search?q=&kind=songs|albums|playlists` behind `require_key`. `q` is 1 to 200 characters with at least one non-space and is trimmed; `kind` defaults to `songs`. The response is `{"results": [...]}` in the `Song`, `Album` or `Playlist` shape. Any gateway error is logged and returned as 502 `{"error": "bad_gateway"}`. `backend/app/main.py` builds one `YTMusicGateway(YTMusic())` on `app.state.ytmusic` and includes the router. `backend/tests/test_search.py`: 11 tests with a fake gateway through `dependency_overrides`. `docs/backend-plan.md`: B2 and B3 ticked, with the perf baseline.
- Verified: `uv run pytest` 50 passed. `ruff check` and `ruff format --check` clean. Reviewer subagent approved. Live on a running server with an invented key: "bohemian rhapsody" returned 20 songs, the first `BSTsnWoslP4` (11 characters), Queen; albums and playlists returned 20 each in their shapes; a wrong key and no key got 401. Search latency, 10 calls of one query: p50 0.69 s, min 0.55 s, max 1.98 s.
- Not done / known issues: the latency was measured from the dev PC with one repeated query, not from the home server or with varied queries. ytmusicapi's default request timeout is 30 s, so a hung YouTube call holds a worker thread that long.
- Next: B4 album and playlist tracks, or B5 download; both depend only on what is built. B5 adds `yt-dlp`, so ask first.
- Blocked on: nothing.

## 2026-11-30 · Backend B3: YouTube Music search gateway

- Done: `backend/pyproject.toml`, `backend/uv.lock`: `ytmusicapi` 1.12.4, approved by user. `backend/app/schemas/search.py`: `Song`, `Album`, `Playlist` (Pydantic) and `VideoId` (`^[A-Za-z0-9_-]{11}$`). `backend/app/models/ytmusic.py`: `YTMusicGateway.search(query, kind, limit)` passes `kind` as ytmusicapi's filter, keeps only results of the matching `resultType`, drops unavailable songs and any result that fails to parse, takes the first artist and the widest thumbnail, strips `VL` from playlist ids, and cuts to `limit` (YouTube Music ignores it and returns 20). `backend/tests/test_ytmusic.py`: 11 tests on invented data with a fake client.
- Verified: `uv run pytest` 39 passed. `ruff check` and `ruff format --check` clean. Live from the dev PC: "bohemian rhapsody" returned 20 songs, 20 albums and 20 playlists; every song id is 11 characters; one call each took 1.24 s (first, cold), 0.59 s and 0.64 s.
- Not done / known issues: no route yet. Song artwork from search is at most 120 px; album and playlist artwork is 544 px or more. The `q` length limit and the 502 on gateway failure belong to the route.
- Next: B3 `GET /search` route behind `require_key`, with its test.
- Blocked on: nothing.

## 2026-11-30 · Backend B2: rate limit

- Done: `backend/app/limits.py`: `RateLimit` ASGI middleware, a token bucket per client address (`scope["client"]`): burst `BURST` = 60, refill `PER_SECOND` = 1. Past it: 429 `{"error": "too_many_requests"}` with `Retry-After`. It runs before routing, so 401s and 404s count, which holds a key guesser to one try a second. Idle buckets are swept once 10 000 addresses are tracked. `backend/app/main.py` adds it outermost. `backend/tests/test_limits.py`: 7 new tests with a fake clock. `docs/backend-plan.md`: B2 ticked except Result and Live.
- Verified: `uv run pytest` 28 passed. `ruff check` and `ruff format --check` clean. Mutants caught: no cap on refill, no token spent, sweep forgetting busy addresses. Live: 62 quick `curl /health` calls after a startup probe gave 59 × 200 and 3 × 429, with `Retry-After: 1`.
- Not done / known issues: behind a proxy every client shares the proxy's address until B8 runs uvicorn with `--proxy-headers` and `--forwarded-allow-ips` set to the proxy. `test_app_limits_each_address_to_the_burst` uses the real clock and fails if 61 requests take over a second. No route uses `require_key` yet.
- Next: B3 search. It adds `ytmusicapi`, so ask first.
- Blocked on: nothing.

## 2026-11-30 · Backend B2: shared access key replaces Google sign-in

- Done: the user dropped Google sign-in, the email allowlist and YouTube Music account linking (`DECISIONS.md`, 2026-11-30). A Google ID token check was built first and thrown away before commit.
  - `backend/app/config.py`: `API_KEY` is the only setting. Missing, blank or shorter than 32 characters stops startup without echoing the value. The key is left out of `repr`.
  - `backend/app/auth.py`: `require_key` compares the `Authorization: Bearer` key with `hmac.compare_digest` on bytes. Anything else gets 401 with `WWW-Authenticate: Bearer`.
  - `backend/.env.example`, `backend/tests/conftest.py`, `backend/tests/test_config.py`, `backend/tests/test_auth.py` updated. `google-auth` was added and removed again; `pyproject.toml` and `uv.lock` are unchanged.
  - `docs/backend-plan.md`: B2 rewritten for the key; B6 and B7 deleted; endpoint table and open decision 1 updated.
- Verified: `uv run pytest` 21 passed. `ruff check` and `ruff format --check` clean. A mutant that compares only a prefix of the key fails the tests. Live: `API_KEY=short` stops uvicorn with `API_KEY must be at least 32 characters`; a 43-character key starts it and `/health` returns `{"status":"ok"}`.
- Not done / known issues: no route uses `require_key` yet; B3 adds it. The rate limiter, the other half of B2, is not built.
- Next: B2 in-memory per-address rate limiter, with its test.
- Blocked on: nothing.

## 2026-11-30 · Backend B1: request body cap (B1 done)

- Done: `backend/app/limits.py`: `BodySizeLimit` ASGI middleware caps request bodies at 16 KiB (`MAX_BODY_BYTES`). A declared `Content-Length` over the cap gets 413 before the route runs. A chunked body is counted as the route reads it and stops with 413 past the cap. Both return `{"error": "request_entity_too_large"}`. `backend/app/main.py` adds it. `backend/tests/test_limits.py`: 3 tests. `docs/backend-plan.md`: B1 ticked.
- Verified: `uv run pytest` 17 passed. `ruff check` and `ruff format --check` clean. Without the middleware 2 of the 3 tests fail; without the byte counting the chunked test fails. Live: a 20000-byte POST gets 413 with the error body; `/health` still 200.
- Not done / known issues: a route that never reads its body never sees the chunked check; no route reads a body yet.
- Next: B2 (app-user auth and rate limit). It adds `google-auth`, so ask first.
- Blocked on: nothing.

## 2026-11-30 · Backend B1: minimal error body

- Done: `backend/app/errors.py`: `install_error_handlers` makes every error return `{"error": "<code>"}`, the code taken from the HTTP status phrase (`not_found`, `method_not_allowed`, `unprocessable_entity`, `internal_server_error`). Validation detail is never sent. Headers on HTTP errors (such as `Allow` on 405) are kept. Unhandled errors are logged with method and path and return 500. `backend/app/main.py` installs them. `backend/tests/test_errors.py`: 4 tests.
- Verified: `uv run pytest` 14 passed. `ruff check` and `ruff format --check` clean. The 4 new tests fail without the handlers. Live: `curl /nope` returns `{"error":"not_found"}`, `curl -X POST /health` returns `{"error":"method_not_allowed"}`.
- Not done / known issues: the request body size cap, the last part of B1.
- Next: B1 request body size cap, with its test.
- Blocked on: nothing.

## 2026-11-30 · Backend B1: settings at startup

- Done: `backend/app/config.py`: `load_settings` reads `GOOGLE_CLIENT_ID`, `GOOGLE_TV_CLIENT_ID`, `GOOGLE_TV_CLIENT_SECRET` and `ALLOWED_EMAILS` into a frozen `Settings` once, at import of `app.main`. A missing or blank one stops startup with a message that names it, never its value. Emails are trimmed and lowercased. The secret is left out of `repr`. `create_app(settings)` keeps them on `app.state.settings`. `backend/.env.example` lists all four. `backend/tests/conftest.py` sets invented values before collection; `backend/tests/test_config.py` covers the above. `CLAUDE.md` run command is now `uv run --env-file .env uvicorn ...`.
- Verified: `uv run pytest` 10 passed. `ruff check` and `ruff format --check` clean. Live: without the env, `uvicorn app.main:app` prints `Missing required settings: ...` and exits 1. With an invented env file, `curl /health` returns `{"status":"ok"}`.
- Not done / known issues: the rest of B1, the `{"error": "<code>"}` error body and the request body size cap. The `routers/`, `models/`, `schemas/` folders are not created yet; each comes with its first file.
- Next: B1 error body for unknown routes and validation errors, with its test.
- Blocked on: nothing.

## 2026-11-29 · Performance fixes: queue rows, batched writes

- Done (one commit each):
  - `src/app/queue.tsx`: each queue row is a `memo` component (`QueueRow`) with plain props and stable callbacks, so lifting or hovering a row redraws only the rows whose props changed. `src/__tests__/app/queue.test.tsx`: the `useReorder` mock returns one stable object like the real hook, and a new test checks that lifting a row doesn't redraw the others.
  - `src/models/playlists.ts`: songs are added to a playlist in multi-row inserts of 300. New test adds 700 songs and keeps their order.
  - `src/controllers/folder-sync.ts`: songs whose files are gone are deleted in chunks of 500 with `WHERE id IN (...)`. New test removes 599 of 600.
- Verified: `npm test` 462 passed. `npx tsc --noEmit` and `npx expo lint` clean. The new queue test fails on the old screen. On the phone (user, 2026-11-29): checked and fine.
- Not done / known issues: no frame rate or timing was measured, before or after. An index on `songs(album_id, added_at, id)` for the Albums list needs a migration and was left out; it only matters at tens of thousands of songs.
- Next: B1 of `docs/backend-plan.md` when the user returns to the backend.
- Blocked on: nothing.

## 2026-11-29 · Backend plan and download spike

- Done: `docs/backend-plan.md`, the backend plan in 9 PRs (B0 to B8) with dependencies and checks. B0, the download spike, is done and recorded there.
- Verified: on the dev PC (home connection), ytmusicapi song search worked without sign-in, and yt-dlp 2026.11.23 downloaded formats 140 and 251 for 3 songs in 2 to 4 s each, with no bot check. `yt-dlp[default]` with `--js-runtimes node` clears the missing JS runtime warning. On the phone (user), the 140 m4a and the 251 file (renamed to `.opus`) both scanned and played.
- Not done / known issues: nothing in `backend/` changed. The 251 file under its own `.webm` name was not tried. Nothing was tested from mobile data or a data-centre IP.
- Next: B1 (config and folder layout), deferred by the user for other work.
- Blocked on: nothing.

## 2026-11-28 · Queue drag: edge auto-scroll

- Done:
  - `src/components/reorder-row.tsx`: the drag state lives in `Reorder` (one drag per list). `useEdgeScroll` runs one Reanimated frame loop while a row is held. When the floating row's centre is within 72 px of the top or bottom edge (above the bottom bars), and the finger is heading that way, it scrolls the list by up to 14 px a frame (`edgeSpeed`). The drop slot counts the finger and the scrolled distance (`slotFor`), so the gap follows during a scroll with the finger still. The settle animation subtracts the scrolled distance.
  - `src/app/queue.tsx`: tracks the list offset with `onScroll`, and scrolls with `scrollToOffset`.
  - `src/__tests__/components/reorder-row.test.tsx`: tests for `slotFor` and `edgeSpeed`.
- Verified: `npm test` 459 passed. `npx tsc --noEmit` and `npx expo lint` clean. On the phone (user, 2026-11-28): long drags both ways, with and without auto-scroll, work. Drops don't flash the old order.
- Not done / known issues: each scroll step crosses to JS and back (`scheduleOnRN`, then `onScroll`), so it may scroll a little unevenly. The frame loop and the scroll reaction are untested in jest, because the Reanimated mock skips them.
- Next: nothing open for queue drag.
- Blocked on: nothing.

## 2026-11-28 · Queue drag: floating row, move once on drop

- Done:
  - `src/components/reorder-row.tsx`: `ReorderRow` only runs the gesture. It reports `onLift`, `onHover(to)` for each slot the finger crosses, and `onDrop(to)` once the floating copy has settled. It never moves itself. `LiftedRow` is the raised copy, drawn in an overlay above the list and moved by the finger on the UI thread. `useReorder(area)` holds the finger offset and the row's measured frame.
  - `src/app/queue.tsx`: `lift: { from, to }` is React state. The list shows the queue in lifted order (`order`, an index array), with the held row hidden as the gap. Neighbours move by React layout, animated with `LayoutAnimation` and FlashList's `prepareForLayoutAnimationRender`. On drop, `moveInQueue(from, to)` and clearing `lift` land in one render. The order shown doesn't change at that moment, so the old order can't flash. The `Cell` z-index raise is deleted.
  - Why not Reanimated shifts for the neighbours: their reset can't land in the same commit as React's new order, and that caused a one-frame flash of the old order. FlashList keeps an item's React key when its index changes (`RenderStackManager.stableIdMap`), so the held row moves without remounting and its gesture survives.
  - Tests: `src/__tests__/components/reorder-row.test.tsx` (lift, hover, single drop after every hover, clamping, settle, hidden gap) and `src/__tests__/app/queue.test.tsx` (floating copy, gap moves, queue changes only on drop).
- Verified: `npm test` 457 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues:
  - Not tried on the phone. `LayoutAnimation` under Fabric on Android, and gesture continuity while the held row's cell moves, are unverified on a device.
  - The overlay and the gap appear one JS round trip after the drag starts.
  - No auto-scroll at the list edges yet.
- Next: try a drag on the phone, then add edge auto-scroll.
- Blocked on: nothing.

## 2026-11-28 · Lists keep their place when you switch screens

- Done (`89f44dc`):
  - `src/components/screen.tsx`: `useStopScrollOnBlur(list)` scrolls a FlashList to its last offset, with no animation, when its screen loses focus. That cancels a fling still running.
  - `src/app/index.tsx`, `src/app/queue.tsx`: both lists use it. Queue's scroll-to-current on every focus is deleted; `initialScrollIndex` still opens it at the current song the first time.
  - `src/__tests__/components/screen.test.tsx`: one test (blur stops the list once, refocus doesn't scroll). It fails if the hook listens to the wrong event.
- Verified: `npm test` 457 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: not tried on the phone. That a non-animated `scrollTo` cancels an Android fling is a guess from common practice.
- Checked on the phone (user, 2026-11-28): flinging and switching tabs mid-fling keeps each list's place.
- Next: nothing open.
- Blocked on: nothing.

## 2026-11-28 · Play queue races: fixed

- Done (`cdfd5f6`):
  - `src/controllers/player.tsx`: handlers read `playlist.currentIndex` and `trackCount` directly. The status listener reads them again through `readNative`, so an event emitted before a tap can't undo that tap. `index` follows this copy when no fill runs and the counts match. `skipFrom` and `statusIndex` are removed. Shuffle's removals pick their target when they run (`removeOne`), and a last `rebuild` step fills the new order around whichever song survived.
  - `src/__tests__/controllers/player.test.tsx`: a "when the player reports late" group with one test per finding (5 tests, all fail on the old code). The old "both are blocked until the player reports" test now checks that two quick Nexts show the right song. The shuffle test also checks that the current song holds before the reorder frames.
  - `formal/play-queue/PlayQueue.tla`, `formal/check.sh`, `PlayQueueRaces.cfg`, `.claude/skills/verify-play-queue/SKILL.md`: the model matches the new code. `PlayQueueRaces` passes and runs by default.
- Verified:
  - `npm test` 456 passed. `npx tsc --noEmit` and `npx expo lint` clean.
  - `formal/check.sh`: PASS on all three configs (2.6 M, 2.0 M and 1.5 M distinct states).
  - Model mutants: `RemoveFromQueue` from `idx + 1`, `Kept` ignoring the survivor, and `RemoveOneAt` ignoring the playing track all FAIL `PlayQueueRaces`. Dropping the `~loading` sync guard passes TLC (the bad index is transient), but the jest shuffle assertion fails.
- Not done / known issues:
  - Nothing tried on the phone. The fix assumes Media3 updates `currentIndex` as soon as `next`, `insert` and the other calls return.
  - Each status event now costs two synchronous main-thread reads. A fill sends about 20 events per frame.
  - The user's `package.json` upgrade (`expo` 58.1.0 and patch bumps) is committed on its own. It changes several `~` ranges to `^`.
- Checked on the phone (user, 2026-11-28): Previous, Remove and Shuffle right after a track change behave.
- Next: nothing open.
- Blocked on: nothing.

## 2026-11-28 · Audit findings: fixes

- Done (one commit each):
  - `0e28cc4` `src/models/audio-tags.ts`, `src/controllers/lyrics.ts`: lyrics read tags with `{ cover: false }`, so they no longer read the whole file to look for a cover. A tag cut off at 256 KB still fails to parse and falls back to the whole file (checked with music-metadata on a hand-built ID3 tag).
  - `bb55f29` `src/models/plays.ts`: recording a play replaces the item's earlier plays, so the table holds one row per item. Every query reads only `MAX(played_at)`. Rows from before this change stay until the item is played again.
  - `f2051a2` `app.json`: `android.allowBackup: false`. `npx expo config --type introspect` shows `android:allowBackup="false"` in the manifest.
  - `bd85e5c` `eas.json`: a `production` profile with `autoIncrement`. `eas config --profile production -p android` resolves it to `distribution: store`.
  - `8abc926` `.github/workflows/ci.yml`: `uv audit --locked --preview-features audit` in the backend job. It reports no issues on `uv.lock`, and exits 1 on a scratch project that pins `requests==2.19.0`.
  - `03e6815` `src/models/audio-files.ts`: the folder walk yields to the UI every 50 entries (`FILES_PER_YIELD`), not only between folders.
- Not changed, with reason:
  - `httpx2` is the intended package. Starlette 1.10's `TestClient` imports `httpx2 as httpx` first, and Pydantic maintains it.
  - The 20 moderate `npm audit` issues: the only fix npm offers is a downgrade to Expo 52 or Jest 29. CI still fails on high.
  - `Directory.list()` itself stays one blocking call per folder. The only async listing is the deprecated SAF `readDirectoryAsync`, which needs another native call per file.
- Tests: `models/audio-tags.test.ts` (new, 2), `models/plays.test.ts` +1, `models/audio-files.test.ts` +1. Each new test fails on the old code.
- Verified: `npm test` 451 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues:
  - Nothing tried on the phone.
  - `node_modules` was missing `@shopify/flash-list`, so I ran `npm ci` before testing.
  - `allowBackup: false` means a new phone starts with an empty library and queue until the user adds folders again.
  - `uv audit` is a uv preview feature, and CI installs the latest uv, so the command could change.
- Next: the play queue race question in `OPEN-QUESTIONS.md`.
- Blocked on: that question.

## 2026-11-28 · Formal check of the play queue (TLA+)

- Done:
  - `formal/play-queue/PlayQueue.tla`: a model of the queue handlers in `src/controllers/player.tsx`, the native playlist, and the writes in `src/models/queue.ts`. Invariants: `CopiesAgree` (once everything has landed, all three copies match) and `PlayingTrackKept` (no edit removes the playing track).
  - Configs: `PlayQueue.cfg` and `PlayQueueOneFrame.cfg` (no races, must pass), and `PlayQueueRaces.cfg` (late or merged status events, and a track ending mid-fill).
  - `formal/check.sh`: downloads TLC v1.7.4 (SHA-256 checked) into `formal/.tools/`, which is git-ignored, then runs the configs.
  - `.claude/skills/verify-play-queue/SKILL.md`: when to run it, how to read results, the known findings, the model-to-code map, scope, and coverage with sync commit `d082fa7`.
- Verified:
  - `formal/check.sh`: both configs PASS (2.0 M and 1.5 M distinct states, about 1.5 min).
  - `formal/check.sh PlayQueueRaces` FAILs on the findings.
  - Three model mutants all fail: `moveInQueue` without `setList`, remove at `at - 1`, and the `playNext` target from `queue`.
  - A scratch break in `player.tsx` (dropped `if (!shuffle) setList(order)`), mirrored in the model, fails `PlayQueue`. I reverted both and re-ran: PASS.
  - No app code changed, so I didn't rerun `npm test`, `tsc` or lint.
- Not done / known issues:
  - Four race findings are unfixed (see the skill and `OPEN-QUESTIONS.md`).
  - Bounds are 3 songs and 3 events. A 4-event run ran out of disk after 56 M states, with no error so far.
  - Not modelled: stop, the missing-file reload, restore on launch, repeat modes, the lock screen.
  - The Media3 index rules are assumed, not checked on the phone.
  - The user skipped the app-driving verification skill: no phone is connected and there is no emulator.
- Next: the user decides whether to fix the queue races. If yes, fix one, then update the model and run `formal/check.sh PlayQueueRaces`.
- Blocked on: the race-fix question in `OPEN-QUESTIONS.md`.

## 2026-11-28 · Performance and security audit: scan and database fixes

- Audit (read-only, nothing measured on a device). Security is in good shape: every SQL value is a bound parameter, artwork file names come from a content hash, `/debug-tags` only works in `__DEV__`, and the backend hides `/docs`. The fixes below came from the performance findings.
- Done (one commit each):
  - `e7f1d9b` `src/controllers/folder-sync.ts`: a scan writes 50 songs per transaction. Tags and covers are read first, outside the transaction.
  - `e35c172` `src/models/db.ts`: `inTransaction` waits for the previous transaction on the same `Db`, so a queue save during a scan no longer fails on a second `BEGIN`. Nested `inTransaction` calls would now deadlock; none exist.
  - `46de7bc` `src/app/_layout.tsx`: `PRAGMA journal_mode = WAL` before migrating (expo-sqlite doesn't turn it on).
  - `5c37c11` migration 4 adds `songs.file_size` and `songs.file_modified_at`. `findAudioFiles` keeps the `size` and `lastModified` the phone reports (none if either is 0 or null). A rescan skips a known file whose stamp is unchanged. A new file whose tags failed gets no stamp, so the next scan tries again.
- Tests: `controllers/folder-sync.test.ts` +4 (4 commits for 120 files; a failed write keeps the rest of its batch; unchanged files skipped; failed new file reread). `models/db.test.ts` +2 (overlapping transactions both save; a failed one doesn't block the next; both fail on the old code). `models/audio-files.test.ts` +1 (stamp from the listing).
- Verified: `npm test` 447 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues:
  - Nothing tried on the phone. Whether SAF reports a real `lastModified` for SD card and USB files is unknown; if it reports 0, those files are still reread on every scan.
  - Reading `size` and `lastModified` is two native calls per file during listing.
  - The first rescan after updating rereads everything, since old songs have no stamp yet.
  - Audit findings not fixed:
    - Lyrics call `readTags` on every song change, which can read the whole file (`src/controllers/lyrics.ts:17`).
    - `Directory.list()` is synchronous on the JS thread.
    - The `plays` table grows without limit.
    - `eas.json` has no production profile.
    - `android.allowBackup` is left at Expo's default (true).
    - The backend dev dependency is `httpx2`, not `httpx`; confirm it's the intended package.
    - CI has no Python dependency audit.
    - `npm audit --omit=dev` shows 20 moderate issues (minimatch/glob in Jest and `@expo/fingerprint`).
- Checked on the phone (user, 2026-11-28): a second rescan of a large folder is fast, so `lastModified` works on SAF.
- Next: nothing open.
- Blocked on: nothing.

## 2026-11-19 to 2026-11-26 · Earlier work (summary)

Full entries are in git history (`git log -p PROGRESS.md`).

- 2026-11-19: project setup, FastAPI backend skeleton, local file tag reader and its debug screen, Android development build, native UI dependencies.
- 2026-11-20: design tokens and fonts, floating pill tab bar, Library filter chips, greeting and sort menu, library database (songs, artists, albums, playlists), local folder scanner, loading skeleton, playback with mini player.
- 2026-11-21: Now playing overlay (controls, seek bar, cover art from tags, swipe down to close), stop playback, swipe the mini player away, lyrics from tags and `.lrc` files, player views pill, queue loading across frames, lock-screen crash fix attempt.
- 2026-11-23: rescans keep tags and covers on failure, parser chunk fix for no-dev builds, second audit fixes (security, engineering practices, WCAG), library scrolling performance, queue research.
- 2026-11-26: queue plan and tables (migration 3), queue model with save and restore, Play next and Add to queue, shared bottom sheet and song actions, Queue page with swipe to remove, Clear queue and drag to reorder, missing-file handling, a crash after adding songs with lock-screen controls on, a Queue tab stutter fix.
