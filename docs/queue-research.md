# Play queue research (2026-11-23)

Background for the open queue question in `OPEN-QUESTIONS.md`. Nothing here is decided yet. Next step: the user reviews this, then the agent grills the user on the plan.

## What the user has said so far

- A new database table for the queue, so songs can be added, removed and reordered.
- Queued songs leave the queue when they finish playing or are removed by hand. ("Leave the library" was written; to confirm it means the queue.)
- Unsure how to notice a queued song deleted from storage. A cheap scan every few seconds was suggested; better approaches were asked for.

## 1. Restoring the queue after the app is closed

- Android Media3 offers `onPlaybackResumption` (opt-in, needs a media button receiver). The app saves the playlist, index and position itself and returns them as `MediaItemsWithStartPosition`. It is called when Bluetooth or the system media controls ask to play after the app was killed, even after a reboot. Shuffle, repeat and speed should be set before the player prepares. ([Background playback](https://developer.android.com/media/media3/session/background-playback), [MediaItemsWithStartPosition](https://developer.android.com/reference/androidx/media3/session/MediaSession.MediaItemsWithStartPosition))
- `expo-audio` does not implement `onPlaybackResumption` (checked in `node_modules/expo-audio/android`). Without native work, the queue can only be restored when the app itself opens, not from a headset play button after the app was killed.
- VLC users ask for the saved queue to reopen paused, not playing ([VLC #2861](https://code.videolan.org/videolan/vlc-android/-/issues/2861), [VLC MR 867](https://code.videolan.org/videolan/vlc-android/-/merge_requests/867)). Ubuntu's music app weighed restoring on launch against restoring only when play is pressed with an empty queue ([bug](https://bugs.launchpad.net/music-app/+bug/1299102), [merge](https://code.launchpad.net/~vthompson/music-app/remix-remember-queue/+merge/238810)). Namida saves every queue change and restores it on launch ([docs](https://www.mintlify.com/namidaco/namida/features/queue)).
- Race: in Symfonium a play command arrived before the restore finished, and the saved queue was lost ([thread](https://support.symfonium.app/t/song-mix-queue-restarts-at-beginning-or-is-forgotten/5383/1)). Musika already enables lock screen controls only after the first queue loads; a restore needs the same ordering.
- Poweramp users report shuffle restarting from the first song after the app is killed ([forum](https://forum.powerampapp.com/topic/28013-shuffle-restarts-from-first-song-whenever-the-app-is-killed-and-its-extremely-annoying)). To avoid that, save the order actually being played, not only the unshuffled list.

## 2. When to save the position

- VLC saves only on pause or stop, so killing the app mid-song loses the position; maintainers suggested also saving at track end ([VLC #1603](https://code.videolan.org/videolan/vlc-android/-/issues/1603), [VLC #3090](https://code.videolan.org/videolan/vlc-android/-/issues/3090)).
- Android Automotive's local player first saved only the queue and index, then added the position within the track ([AOSP commit](https://android.googlesource.com/platform/packages/apps/Car/LocalMediaPlayer/+/android-8.0.0_r27%5E2)).
- Some devices (car head units) cut power without letting apps save ([Poweramp forum](https://forum.powerampapp.com/topic/27804-configuring-poweramp-for-specific-playback-behavior/)), which argues for occasional saves during playback. No source gives an interval.
- Suggested by the agent: save the queue on every change, the index on track change, and the position on pause plus occasionally from the player's existing position updates (no `setTimeout`).

## 3. Storing the order

- Options ([begriffs](https://begriffs.com/posts/2018-03-20-user-defined-order.html), [vlcn](https://vlcn.io/blog/fractional-indexing), [SQLite forum](https://sqlite.org/forum/info/65a52ad3def88fd0?t=h)):
  - Integer position: a move or insert renumbers the rows after it. Fine for a few thousand rows.
  - Gapped or fractional position: one row per move, but needs occasional renumbering.
  - Linked list: about 3 rows per move, but awkward to read in order.
- AntennaPod keeps a separate `Queue` table pointing at episodes ([forum](https://forum.antennapod.org/t/in-database-how-to-get-elements-in-feedmedia-table-from-an-element-in-feeditems-table/6359)).
- Musika's `playlist_songs` already uses `(playlist_id, position)` with `song_id … ON DELETE CASCADE`. A queue table could follow it, so songs deleted by a scan leave the queue automatically.
- Auxio notes that changing the shuffle order makes the player reload everything ([Auxio #770](https://www.github.com/OxygenCobalt/Auxio/issues/770)).

## 4. A queued song deleted from storage

- Android does not announce deletion of one file inside a folder picked with the Storage Access Framework. `FileObserver` is blocked on most shared storage since Android 10; a `ContentObserver` only covers MediaStore and fires for every change. Workarounds list the folder again and compare. ([SO](https://kiwix.lema.org/stackoverflow.com_en_all_2023-11/questions/58794468/how-to-replace-fileobserver-in-android-10), [Scoped Storage Stories](https://www.goodreads.com/author_blog_posts/19205353-scoped-storage-stories-listfiles-woe?tab=book), [Android docs](https://developer.android.com/training/data-storage/shared/documents-files))
- A missing file is a fast, permanent error; retrying is pointless. ExoPlayer has a specific error code for it ([ExoPlayer error handling](https://medium.com/google-exoplayer/load-error-handling-in-exoplayer-488ab6908137), [ExoPlaybackException](https://developer.android.com/reference/androidx/media3/exoplayer/ExoPlaybackException)).
- `expo-audio`'s playlist sends `error: { message, code }` in its status update (`AudioPlaylist.kt`, `onPlayerError`), so the app can see it.
- Suggested by the agent instead of polling (repeated storage reads, battery, almost always finds nothing):
  1. On a "file not found" error from the player, remove the song from the queue (and library), say so, and play the next one.
  2. On restore at launch, check that each saved song's file exists.
  3. Rescans already delete missing songs; with a cascading delete the queue follows.

## Points to settle

- Whether "leave the library" means leave the queue. If finished songs drop off the queue, Previous only works within the current song or through Recently played.
- Restore on app launch only, or also native `onPlaybackResumption` (needs a fork or config plugin of `expo-audio`).
- Restored queue starts paused or playing.
- How shuffle is stored (played order, original order, or both).
- Still open from before: play next vs add to queue, and what playlist and album tiles queue.
