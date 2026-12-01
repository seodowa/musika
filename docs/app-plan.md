# App plan: server, search and downloads (draft, 2026-12-01)

Goal: from the phone, search YouTube Music through the home server and download songs as audio files that then play offline like any other library song. Follows `DECISIONS.md` and `docs/backend-plan.md` (shared access key, Normal/High quality, MVC layout). Playback never depends on the server.

Today: `src/app/search.tsx` is an empty `Screen`. Profile has only links. The `songs` table already accepts `source = 'youtube'` rows with `yt_video_id` and `quality` (`src/models/songs.ts` `NewSong`). There is no network code in the app.

Design: the "Midnight × Deck" canvas boards `D-Search`, `D-Results` and `D-Downloads` (https://claude.ai/artifact/FARRubsreYRHiSXqb7zzzz). Departures from them are listed under each step and in `DECISIONS.md` (2026-12-01).

## Decisions made while planning (user, 2026-12-01)

- The server URL and key live in `expo-secure-store` (new dependency, approved).
- Downloads keep running while the app is closed to the background, as long as Android keeps the process alive. When the app is killed (by the user or by Android), they resume on the next launch from the bytes already on the phone. Android `expo-file-system` downloads run in the app process (OkHttp); a native DownloadManager module is out of scope.
- Resume uses HTTP `Range` from the phone to the server (B9). yt-dlp's own resume does not apply: it only covers the server's fetch from YouTube, and the server keeps no file between requests.
- A High download (`audio/webm`, Opus) is saved with the `.opus` extension. Normal (`audio/mp4`) is saved as `.m4a`.
- Search covers songs first. Albums and playlists, with "download all", come after songs work end to end.
- Results chips are Songs, Albums, Playlists. The design's Artists chip and "Top result · Artist" card are left out: the server has no artist search.
- The design's Browse tiles are left out: nothing backs them.
- Audio quality (Normal/High) sits on the Downloads screen, as in the design. Lossless is left out: YouTube doesn't serve it.
- "Download on Wi-Fi only" is in scope, with `expo-network` (new dependency, approved). Off by default.

## Data shapes

```ts
type ServerSettings = { url: string; key: string }; // secure store

type DownloadPrefs = { quality: 'normal' | 'high'; wifiOnly: boolean }; // SQLite

// Parsed from the server at the boundary; anything else is rejected.
type RemoteSong = {
  videoId: string; // ^[A-Za-z0-9_-]{11}$
  title: string;
  artist: string | null;
  album: string | null;
  durationMs: number | null;
  artworkUrl: string | null;
};

type ApiError = 'unauthorized' | 'rate_limited' | 'busy' | 'bad_gateway' | 'server' | 'offline' | 'bad_response';

// downloads table row. A finished download is deleted and becomes a songs row.
type Download = {
  id: number;
  song: RemoteSong;
  quality: 'normal' | 'high';
  state: 'queued' | 'running' | 'paused' | 'failed';
  etag: string | null; // unused: the phone can't read response headers, see X-Partial-SHA256
  error: ApiError | null;
  addedAt: number;
};
```

## Steps in landing order

```
A1 server settings model
 └─ A3 API client
     ├─ A2 server settings screen (its Test button calls A3)
     ├─ A4 Search screen + song results
     └─ A5 downloads tables ─┐
B9 backend Range support ────┴─ A6 download worker ── A7 Results download buttons ── A8 Downloads screen ── A9 albums/playlists
```

Each step is one component plus its test. Review-gated: A1 (secrets storage, new dependency), A5 (schema migration), A6 (new dependency), B9 (public API change).

## A1 · Server settings model

- [x] Files: `package.json`, `src/models/server-settings.ts`, test (mocks `expo-secure-store` inline)
- [x] Change: `loadServerSettings()` and `saveServerSettings()`. The URL must be `https:` (plain `http:` allowed only in `__DEV__`), with no path, query or credentials; a trailing `/` is trimmed. The key must be at least 32 characters, matching the server. The key is never logged.
- [x] Unit: round trip; rejects `http:` in release, a short key, a URL with a path or credentials.

## A2 · Server settings screen

- [x] Files: `src/app/server.tsx`, `src/controllers/server-settings.ts`, Profile link, test in `src/__tests__/app`
- [x] Change: URL field, key field (secure text entry), Save. A "Test" button makes one keyed request (a search for "test", since the backend has no keyed health route) and shows OK, wrong key or unreachable. No design: built in the style of the existing screens.
- [x] Accessibility: labelled fields, errors announced.

## A3 · API client

- [x] Files: `src/models/musika-api.ts`, test
- [x] Change: `searchSongs(settings, q, signal?)` and `downloadRequest(settings, videoId, quality)` returning URL and headers. Parses JSON at the boundary into `RemoteSong`; album/playlist shapes come with A9. Maps 401, 429, 503, 502, other errors, network failure and bad JSON to `ApiError`, with `Retry-After` in ms. No timer: the caller aborts a stale search with its `AbortSignal`, which rethrows.
- [x] Unit: each status maps to its error; a malformed result is dropped, not trusted.

## A4 · Search screen and song results

Design: `D-Search` (field, "In my library" / "Online" toggle, Recent with "Clear all" and remove) and `D-Results` (back, query, chips, song rows). No Browse tiles, no artist card; only the Songs chip until A9.

- [x] A4a, online songs: `src/app/search.tsx`, `src/controllers/search.ts`, test. Search on submit; each new query, Back to search and leaving the screen abort the search in flight (no timer). States: hint, loading, results with count announced, nothing found, no server (button to settings), error with Try again. Results reuse `LibraryRow`; the back button sits beside the field instead of the design's query pill.
- [x] A4b, "In my library" / "Online" toggle (`FilterChips`): "In my library" searches titles, artists and albums in the local `songs` table, works offline, and plays a tapped song. Switching scope repeats the search.
- [x] A4c, Recent searches with "Clear all" and remove, stored in the A5 table (`src/models/recent-searches.ts`, latest 8, shown before a search in both scopes).
- [ ] Songs already in the library show as downloaded (with A7's row button).

## A5 · Downloads tables

- [x] Files: `src/models/migrations.ts` (V5), `src/models/downloads.ts`, test
- [x] Change: `downloads` table (`yt_video_id UNIQUE`), one-row `download_prefs` (quality, wifi only; Normal and off to start), `recent_searches` (case-insensitive). `enqueueDownload` skips songs already downloaded or queued. On launch, `requeueInterrupted` puts `running` rows back to `queued`. `downloads.error` has no CHECK yet: A6 may add errors beyond `ApiError`, such as a full disk.

## B9 · Backend: resumable downloads

- [x] Files: `backend/app/routers/download.py`, `backend/tests/test_download.py`, `docs/backend-plan.md`
- [x] Change: every 200 carries `ETag` (quoted SHA-256 of the body) and `Accept-Ranges: bytes`. `Range: bytes=N-` gets `206` with `Content-Range` and only the bytes from N. `If-Range` that doesn't match the new file's ETag gets a full `200`, so the phone never joins two different files. A start past the end gets `416`. yt-dlp still runs on every request; only the transfer is saved.
- [x] Unit: 206 body and headers; If-Range mismatch gives 200; 416; a missing or malformed `Range` gives 200.
- [x] Live: an interrupted `curl -C -` resume gives a file identical to a full download.

Done 2026-12-01. Live on the dev PC: a full Normal download of `BSTsnWoslP4` (5 732 065 bytes) cut to 2 000 000 bytes, then `curl -C -` with `If-Range` got `206` `bytes 2000000-5732064/5732065`, and the joined file was byte-identical to the full one (yt-dlp gave the same bytes on the second run). A `Range` start longer than 18 digits is ignored (full 200) rather than parsed.

Follow-up (2026-12-01): `expo-file-system` never shows the phone the response headers, so it can't send `If-Range`. `X-Partial-SHA256: <hex SHA-256 of the first N bytes>` with `Range: bytes=N-` gets `206` only when the server's first N bytes match; a mismatch or a malformed hash gets the whole file.

## A6 · Download worker

- [x] A6a `src/models/download-files.ts`: finished download → library song.
- [x] A6b `src/controllers/download-worker.ts`: `startDownload` runs one download with pause, cancel and resume.
- [x] A6c `src/controllers/download-queue.tsx`: `DownloadQueueProvider` in `AppTabs` runs one download at a time, honours Wi-Fi only (`expo-network`), restarts rows a killed app left running, requeues passing failures on reconnect, foreground or a saved server (`wake`). A8's Wi-Fi only switch must call `wake` too.

- [ ] Files: `package.json` (`expo-network`), `src/controllers/downloads.ts`, test
- [ ] Change: one download at a time. Downloads to a temp file in the app's documents folder, then moves it to `downloads/<videoId>.m4a` or `.opus` and adds the `songs` row and removes the queue entry in one transaction. Artwork is fetched afterwards and not awaited, so a stalled image server never holds up the queue. Waits while "Wi-Fi only" is on and the phone is not on Wi-Fi. A 503 or other passing failure is retried on the next reconnect, foreground or `wake`, not on a timer. Pause stops the transfer and keeps the partial file. Resume, and a restart after the app is killed, send `Range` from the partial file's size with `X-Partial-SHA256` set to the partial file's `File.digest('SHA-256')`; a 200 starts the file over. A failure marks the row `failed` and keeps the partial file for retry. A song row is only added once the file is complete; cancel deletes the partial file.
- [ ] Live check on the phone: a High `.opus` and a Normal `.m4a` download both play, and a download finishes with the app in the background, and a download killed halfway resumes on relaunch and plays.

## A7 · Download buttons on results

- [x] Design: `D-Results` row button: download icon, progress ring with stop (cancel), check (downloaded). "Download all" and the "Downloading N songs… Manage" line.

Done 2026-12-01: `src/components/download-button.tsx` and `useResultDownloads` in `src/controllers/search.ts`. The check is not a button yet: removing a download is A8. "Manage" waits for the A8 Downloads screen.

## A8 · Downloads screen

- [x] A8a `src/app/downloads.tsx`, `src/controllers/download-prefs.ts`: Wi-Fi only switch and Normal/High quality (saving wakes the queue), reached from "Manage" on Search results.
- [x] A8b In progress list with progress, status (Waiting, %, Paused or the failure reason), Pause all / Resume all.
- [x] A8c Downloaded list with remove (asks first; deletes file, row, empty artist/album, unused artwork), song count, size and free space. Sizes are saved with each download.

- [x] Design: `D-Downloads`: songs count and size, free space, "Download on Wi-Fi only" switch, Normal/High quality, "In progress" with "Pause all" / "Resume all", "Downloaded" with remove. Reached from "Manage" on results.
- [x] Remove deletes the file, artwork and `songs` row.

## A9 · Albums and playlists

- [x] A9a `src/models/musika-api.ts`: `searchCollections` (albums, playlists) and `collectionTracks`, ids checked against the backend's patterns before any request; one shared `getList` for all list endpoints.
- [x] A9b1 `src/app/collection.tsx` (`/collection?kind=album|playlist&id=&title=`) with `useCollectionTracks`: the tracks, each with its download button, Download all, and the saved count. Reuses `RemoteSongList`.
- [x] A9b2 Songs / Albums / Playlists chips on Online results (`FilterChips`, shown once a search has run); an album or playlist opens its screen.

- [x] Change: Albums and Playlists chips on results, album/playlist track list, "Download all".

## Done when

On mobile data, search a song, download it in both qualities, put the phone in airplane mode, and both play from the library. This is also the backend plan's B8 Result.
