# Local playlists plan

Goal: people can make their own playlists on the phone. "Download all" on a YouTube playlist saves a local copy of that playlist, not only its songs. Local playlists never sync with YouTube.

One component and its test per run, in this order. Each step follows the agent pipeline in `CLAUDE.md`.

## P0 · Prettier

- [x] Add `prettier` and `eslint-config-prettier` as devDependencies (exact versions). Add a `.prettierrc.json` that matches the current style, plus `format` and `format:check` scripts. Add `eslint-config-prettier` last in `eslint.config.js`.
- [x] Format the whole repo once, in its own `chore:` commit.

## P1 · New Playlist button

- [x] `src/components/new-playlist-button.tsx`: a round floating button at the bottom right of the Library (`src/app/index.tsx`), shown only under the Playlists chip. It sits above the mini player and tab bar (`useBottomBarSpace`) and doesn't scroll with the list. Its accessible label is "New playlist".
- [x] Tapping it opens a `BottomSheet` with a Name field and a Create button. Create is off while the name is blank. It calls `createPlaylist` and `libraryChanged()`, closes the sheet, and says "Playlist created".
- [x] Test: tap, type a name, then Create. The playlist is in the database and the Library list.

## P2 · Playlist screen

- [x] A Library playlist row opens `src/app/playlist.tsx` (`/playlist?id=`). It shows the name and songs from `listPlaylistSongs`, and plays from the tapped song. An empty playlist says how to add songs.

## P3 · Add to playlist

- [x] "Add to playlist" in the song menu (`src/components/song-actions.tsx`) lists the playlists and adds the song at the end (`addSongsToPlaylist`).

## P4 · Downloaded playlists

- [x] Migration: `playlists.yt_playlist_id TEXT UNIQUE` (null for local ones). Add a table `playlist_pending (playlist_id REFERENCES playlists ON DELETE CASCADE, position, yt_video_id, PRIMARY KEY (playlist_id, position))`.
- [x] "Download all" on a playlist finds or creates the local playlist by its YouTube id. Track `i` goes in at position `i` with `INSERT OR IGNORE`, so pressing it again changes nothing already there. A track already in the library joins `playlist_songs` straight away. Any other track is queued and added to `playlist_pending`.
- [x] `saveDownloadedSong` moves pending rows for its video id into `playlist_songs` in the same transaction. Cancelling a download (`removeIdleDownload`) deletes its pending rows.
- [x] Albums keep the current behaviour: songs only.
- [x] P4c: the playlist screen and the Library row say how many songs are still downloading (pending slots).
