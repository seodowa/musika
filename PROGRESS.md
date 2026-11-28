# Progress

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
- Next: fling Library and Queue on the phone, switch tabs mid-fling, and come back.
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
- Next: play a long list on the phone and tap Previous, Remove and Shuffle right after a track change.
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
- Next: rescan a large folder on the phone and check that the second rescan is fast (that proves `lastModified` works on SAF).
- Blocked on: nothing.

## 2026-11-26 · Queue drag reorders as you drag

- Found on the phone (user): holding a row's drag handle and moving made the row bump toward its neighbour and stop; the list didn't scroll. Likely cause: the row had to travel out of its own FlashList cell to pass a neighbour, where it was clipped or drawn under the next (opaque) row.
- Done:
  - `src/components/reorder-row.tsx`: while dragging, each time the row passes half of the next row it calls `onMove(1 | -1)` and keeps following the finger from its new place, so it never needs to leave its cell by more than half a row. New `above` / `below` props say how many rows it may pass each way; the room is fixed when the drag starts, so the worklet doesn't wait on JavaScript to learn where the ends are (`scheduleOnRN` answers later). A step the screen refuses (queue busy) is rolled back. On release the leftover offset settles to 0. The `place` reset is skipped mid-drag.
  - `src/app/queue.tsx`: passes `above` / `below`, moves one place per step, and tracks the raised cell by song (`keyOf`) since the dragged row changes place during the drag. The old clamp is gone.
  - After review: one step at a time. After asking for a step, the row waits until the list has moved it (its `place` changes) before asking again; two quick steps against the same stale queue would have lost a song and duplicated another in the native playlist. The row's offset subtracts only the moves the list has made, adjusted in a layout effect when `place` changes, so it stays under the finger without a flash. A refused step (queue busy) stops stepping for the rest of that drag, so the busy toast shows once. A move that lands after release still settles smoothly. The row reports the drag as ended if it unmounts mid-drag.
  - Tests: `components/reorder-row.test.tsx` (10: a step once past half a row, one step at a time until the list moves it, a refused step stops the drag's stepping (both checked to fail without the gate), up, short drag, stops at both ends, drag start/end, settles on release, handle hidden, latest `onMove`); `app/queue.test.tsx` checks a row can only be dragged within the upcoming songs.
- Verified: `npm test` 438 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: needs the phone. No auto-scroll at the list's edges, so a song can't be dragged past what is on screen. Each step saves the queue and moves the song in the native playlist while the finger is down, so a fast drag moves at most one place per list update. Up to half a row of the dragged row can still sit under its neighbour. The layout-effect offset adjustment and the unmount case aren't covered by tests (the Reanimated mock doesn't keep shared values; the gesture helper always ends a gesture).
- Next: try the drag on the phone.
- Blocked on: nothing.

## 2026-11-26 · Queue: stop marking earlier songs as played

- Done: `src/components/library-row.tsx`: `state: 'played' | 'current'` is now `current?: boolean`; no muted title or ", played" in the name. `src/app/queue.tsx` marks only the current song. Reason (user): jumping over a song left it above the current one, marked as played. `DECISIONS.md` updated.
- Tests: `components/library-row.test.tsx` loses the played test; `app/queue.test.tsx` checks an earlier song has a plain name and normal text colour (fails on the old code).
- Verified: `npm test` 438 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Next: hold-to-reorder that stops at the neighbouring row.
- Blocked on: nothing.

## 2026-11-26 · Queue tab stutter: let FlashList reuse rows

- Found on the phone (user): scrolling the Queue tab stutters in `--no-dev --minify`.
- Likely cause: each upcoming row was wrapped in `<SwipeAway key={keyOf(item)}>`. A `key` inside `renderItem` makes FlashList mount a brand-new row (with two gesture handlers and animated views) every time it reuses a cell for another song, instead of reusing it.
- Done: `src/app/queue.tsx`: no per-row `key`; `getItemType` tells FlashList that upcoming rows (swipe and drag) and played/current rows are different shapes, so it reuses cells only within a shape. `src/components/swipe-away.tsx`: new `id` prop; when a reused row shows a different song it slides back to place (the reason for the old `key`). `ReorderRow` already resets on `place`.
- Tests: 1 in `components/swipe-away.test.tsx` (a new `id` resets the offset; checked to fail without the effect).
- Verified: `npm test` 439 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: whether it is smooth now can only be seen on the phone. Rows still re-render on every song change (their `renderItem` depends on the current place), and every upcoming row still has two gesture handlers.
- Next: check the Queue tab scroll and the crash fix on the phone.
- Blocked on: nothing.

## 2026-11-26 · Crash after adding songs while the lock-screen controls are on

- Found on the phone (user): from an empty queue, Add to queue twice, then tapping the second song on the Queue tab crashed with `Invalid PlayerInfo update, old index: 0 (count=1), new index = 1`. The user confirmed it also crashes when a song is added to a long playing list and then tapped. Likely cause, from reading expo-audio 58.0.12: `service/MetadataInjectingPlayer.kt` wraps the session player's listeners with `Player.Listener by listener`, overriding only `onMediaMetadataChanged` and `onEvents`; Media3's callbacks are Java default methods, which Kotlin delegation doesn't forward, so the session never gets `onTimelineChanged` and keeps the song count it started with. Not confirmed on a device. Same pattern as the earlier `count=1, new index = 11` and `count=4, new index = 4` crashes.
- Done: `src/controllers/player.tsx`: the lock-screen effect remembers the native song count when it turned the controls on (`lockScreenTracks`, read from `playlist.trackCount`); if the count grows and nothing is loading, it calls `setActiveForLockScreen(true, …)` again, which in expo-audio (`setPlayableOptions`) rebuilds the session in place without hiding the notification. `play()` with a list longer than the session knows turns the controls off before loading (they come back once it has loaded), so the index can't pass the old session's count mid-load. Other changes still only update the shown song.
- Tests: 5 in `controllers/player.test.tsx` (adding to a one-song queue, Play next while playing, a new longer list off while loading and on after, a shorter new list keeps them on, removal or Next only updating the song).
- Verified: `npm test` 439 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: needs the phone to confirm the crash is gone. Starting a longer list hides the notification while it loads (under about 2 seconds). Shuffle or a move reorders the list without a new session, so the notification's idea of neighbouring songs may be stale (its Next/Previous go through the app, so no crash). Worth reporting upstream to Expo.
- Next: the Queue tab stutter in `--no-dev --minify` (likely the per-row `key` defeating FlashList's recycling).
- Blocked on: nothing.

## 2026-11-26 · A queued song whose file is missing

- Decided first (user, after the agent raised a conflict with the 2026-11-23 SD-card rule): a missing file only leaves the queue, never the library; files aren't checked on restore. See `DECISIONS.md`.
- Done:
  - `src/controllers/player.tsx`: a status update with Media3's file-not-found error (`2005`) no longer stops playback. Every copy of the current song leaves the queue, "<title> couldn’t be found and was skipped" is said, and playback continues from the next song on a fresh native playlist (an ExoPlayer that hit an error stays idle, and expo-audio only prepares a playlist when it is created). If nothing is left (or the last song is missing with Repeat off), playback stops. The saved queue is rewritten. Other errors still stop playback, as before. The restore and this reload share one loader (`load`), run when the new playlist is created.
  - `src/controllers/announce.ts`: `tell` and `BUSY` moved here from `src/components/song-actions.tsx` so the player controller can use them without importing a view; `song-actions.tsx` and `src/app/queue.tsx` import them from here.
  - `jest/fake-audio.ts`: `failToOpen(code)` reports a playback error like the native playlist (status plus `error: { code, message }`).
  - After review: the missing song is taken from the error's own `currentIndex` once the queue has fully loaded (the app's last-rendered index can lag right after a track change); playback after the skip continues only if it was meant to be playing (`wantsToPlay`, set by play, a jump or the play button, cleared by pause, stop, a restore or a paused one-song queue), so a missing file in a restored queue doesn't start playback.
  - Tests: 8 in `controllers/player.test.tsx` (skipped and continues on a fresh player with the library untouched, and a later idle status doesn't stop it; every copy leaves; reached by Next, the right song is skipped (checked to fail without the fix); Repeat all wraps; a restored queue stays paused; a paused song stays paused; the last song missing stops with the message; other errors still stop).
- Verified: `npm test` 433 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: not checked on the phone. That Media3 sends the error status before an idle status without the error (otherwise the old stop path would win) and that a missing `content://` file gives `2005` (not, say, `2006` no permission) are from reading Media3, not observed. While a queue is still loading the app's index is used, which is the chosen song, the one playing. A pause made from the notification or a headset isn't seen by `wantsToPlay`, so a missing song reached that way would resume playback. Skipping a missing song in a restored or paused queue records a play in Recently played for the next song although it didn't play (fix: move `unplayed` to it when not playing).
- Next: try the whole queue on the phone (restore, Play next / Add to queue, Queue page swipe and drag, a deleted file), after rebuilding the dev client.
- Blocked on: nothing.

## 2026-11-26 · Drag to reorder the queue

- Done:
  - `src/controllers/player.tsx`: `moveInQueue(from, to)` moves an upcoming song to another upcoming place: removed and inserted again in the native playlist (never the current song, so playback isn't touched), reordered in the app queue, also in the unshuffled list when shuffle is off, and saved (`moveQueueItem`). It refuses (returns `false`) the current and played places, no-op moves, and while a queue is loading or a skip is landing. A move forgets the last Play next song, so the next Play next goes right after the current song.
  - `src/components/reorder-row.tsx` (`ReorderRow`): a 44 dp drag handle (two muted lines) beside the row, built on react-native-gesture-handler and Reanimated with no new dependency. While dragging, the row follows the finger (raised above its neighbours); on release it reports how many rows it passed (`round(drag / (row height + gap))`; the height comes from `onLayout`, always attached). Other rows don't make room while dragging; the list reorders on release. The handle is hidden from screen readers.
  - `src/app/queue.tsx`: upcoming rows get the handle (inside the swipe) and "Move up" / "Move down" screen reader actions where a move is possible (not above the first upcoming song or below the last). A drag past the ends stops at the first or last upcoming place. A refused move shows the busy message.
  - After review: a drag that clamps back to its own place does nothing and says nothing (it showed the busy message); the dragged row's FlashList cell is raised (`CellRendererComponent` with `zIndex` and Android `elevation`, from a `Dragging` context set by `onDrag`), since `zIndex` inside a cell can't lift it over the neighbouring cells; the row stays where it was dropped until the list reorders (reset when its `place` changes) and slides back for a short drag or a refused move; the handle's pan fails on sideways movement so a swipe that starts on it still swipes; Move up / Move down announce "Moved <title> up/down".
  - Tests: 5 in `controllers/player.test.tsx`, `components/reorder-row.test.tsx` (8: down by rows passed, up, short drag stays, handle hidden from screen readers, latest `onMove`, drag start and end reported, slide back on a short drag or refused move, stays after an accepted move), 3 in `app/queue.test.tsx` (handle wiring on upcoming rows only, Move up/down actions with the announcement, a clamped no-op drag stays quiet — checked to fail without the fix).
- Verified: `npm test` 425 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: not tried on the phone: whether the handle's vertical drag wins over the list's scroll, whether the raised cell draws over its neighbours on Android (the `Cell` renderer isn't covered by a test), and the feel without neighbours moving aside. The screen test replaces `ReorderRow` with a stand-in, as with `SwipeAway`. Moves, like removals, work from the last render's queue.
- Next: a queued song whose file is gone (step 9).
- Blocked on: nothing.

## 2026-11-26 · Swipe to remove and Clear queue

- Done:
  - `src/controllers/player.tsx`: `removeFromQueue(at)` removes an upcoming song from the native playlist, the queue, the list and the saved queue (`removeQueueItem`). It refuses (returns `false`) the current and played songs, and while a queue is loading or a skip is landing. Removing the last Play next song moves that marker back to the song before it, so later Play next songs still line up.
  - `src/components/swipe-away.tsx`: `onAway` may return `false` to spring the view back (a refused removal leaves the row visible); the gesture always calls the latest `onAway` through a ref, so a reused row never removes an old song.
  - `src/app/queue.tsx`: upcoming rows are wrapped in `SwipeAway` (keyed per queue entry, so a reused row starts back in place) and get a "Remove from queue" screen reader action; played and current rows have neither. A refused removal shows the busy message (`tell`/`BUSY`, now exported from `src/components/song-actions.tsx`). A "Clear queue" button in the header (only when something is queued) asks "Clear the queue?" ("Playback stops and every song leaves the queue. Your library doesn’t change.", Cancel / Clear queue) and then calls `stop()`.
  - Tests: 4 in `controllers/player.test.tsx` (remove upcoming, refuse current and played, refuse while loading, Play next order after removing the last one), 3 in `app/queue.test.tsx` (swipe wiring on upcoming rows only, Remove from queue action, Clear queue confirms then empties), 3 in `components/swipe-away.test.tsx` (the latest `onAway` is called, a refused swipe slides back, an accepted one stays away; the first two checked to fail without the change).
- Verified: `npm test` 409 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: the queue screen test replaces `SwipeAway` with a stand-in: driving the real gesture inside FlashList with `react-native-gesture-handler/jest-utils` never reached the row's handler, so the swipe inside the list is only covered by `swipe-away.test.tsx` and needs a try on the phone. Whether a horizontal swipe and the list's vertical scroll get along is unchecked. A removal refused because the song became current during the slide also says the queue is loading (rare). Like the other queue edits, `removeFromQueue` works from the last render's queue, so two removals landing in the same frame could undo each other.
- Next: drag to reorder upcoming songs (step 8).
- Blocked on: nothing.

## 2026-11-26 · Shared swipe-away gesture

- Done: `src/components/swipe-away.tsx` (`SwipeAway`): the mini player's sideways swipe (follows the finger; past 120 dp or faster than 800 dp/s it slides off and calls `onAway`, otherwise springs back; vertical moves fail it) taken out of `src/components/mini-player.tsx`, which now wraps its card in it with no change in behaviour. Refactor only, so queue rows can be swiped away next. Test `components/swipe-away.test.tsx` (2); the 12 `mini-player` tests pass unchanged.
- Verified: `npm test` 399 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: nothing new on screen. From the step 6 review: if a tap lands in the frame where the app's queue place and the native one disagree, `skipFrom` may never clear and Next/Previous/jump stay blocked until the next play or stop (`skip()` has the same window).
- Next: swipe to remove and Clear queue on the Queue page (step 7).
- Blocked on: nothing.

## 2026-11-26 · Queue page list

- Done:
  - `src/controllers/player.tsx`: the player exposes `queue` (play order) and `index`, and `jumpTo(at)` plays the song at that place: it skips there and plays, or just resumes when it is the current song. Like Next and Previous, it does nothing while the queue is loading or a skip is landing, and blocks them until the player reports the new song.
  - `src/components/library-row.tsx`: `state: 'played' | 'current'`. Played rows have a muted title (`#8197b3`, 6.19:1 on the page) and ", played" in their name; the current row sits on the card colour, is marked selected and says ", now playing", so neither state relies on colour alone.
  - `src/app/queue.tsx`: the Queue tab lists the whole queue (FlashList, one row per entry, keys per queued object so a song queued twice gets two rows), played songs above the current one. It scrolls to the current song each time the tab gains focus (`useIsFocused`, with the latest place read through `useEffectEvent`, so song changes while you are on the page don't pull the list). Tapping a row calls `jumpTo`. Empty: "Nothing in the queue".
  - Tests: 4 in `controllers/player.test.tsx` (queue and index exposed, jump, jump to current resumes, jump waits while loading), 2 in `components/library-row.test.tsx`, `app/queue.test.tsx` (3: empty, played/current/upcoming in order, tap to jump).
- Verified: `npm test` 397 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: the scroll to the current song isn't tested (FlashList's scrolling isn't observable in Jest) and not seen on the phone. The Queue screen has no design; it reuses the Library row. No swipe, drag or Clear queue yet (steps 7–8).
- Next: swipe to remove and Clear queue (step 7).
- Blocked on: nothing.

## 2026-11-26 · Song actions: More options, long press, Play next and Add to queue

- Done:
  - `src/components/library-row.tsx`: optional `onMore` and `actions`. With `onMore`, a 44 dp "More options for <title>" button (three dots, muted) sits beside the row, and a long press on the row opens the same menu. `actions` become screen reader actions on the row (`accessibilityActions` / `onAccessibilityAction`).
  - `src/components/song-actions.tsx`: `SongActions` (a `BottomSheet` headed by the song title, with Play next and Add to queue; closes after a choice or a tap outside) and `useQueueActions()`, which calls the player and says what happened: "<title> will play next", "Added <title> to the queue", "Song already in queue", or "Your queue is still loading. Try again in a moment." On Android it is a short toast (TalkBack reads toasts); elsewhere it is announced to screen readers.
  - `src/app/index.tsx`: song rows get the button, long press and the two screen reader actions; playlist, album and artist rows don't.
  - Tests: 3 in `components/library-row.test.tsx`, 4 in `components/song-actions.test.tsx`, 3 in `app/library.test.tsx` (menu → Play next makes a paused one-song queue without opening Now playing; row actions; no menu on playlist rows).
- Verified: `npm test` 388 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: not seen on the phone. The design canvas wasn't available here, so the dots icon, its colour and the button's place are my reading of "More options"; check against "Midnight × Deck". Toasts show only on Android; iOS and web only announce to screen readers, with nothing visible. Song rows in other lists (playlist and album pages) don't exist yet.
- Next: the Queue page list (played songs dimmed, current, upcoming; tap to jump) (step 6).
- Blocked on: nothing.

## 2026-11-26 · Shared bottom sheet

- Done: `src/components/bottom-sheet.tsx`: `BottomSheet` (modal with dimmed backdrop that closes on tap, heading up to two lines, safe-area padding) and `SheetOption` (52 dp row with a role, state and optional trailing icon), taken out of `src/components/sort-button.tsx`, which now uses them with no change in behaviour. Refactor only, so the song actions sheet can reuse it. Test `components/bottom-sheet.test.tsx` (3); the 4 `sort-button` tests pass unchanged.
- Verified: `npm test` 378 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: nothing new on screen.
- Next: the song actions sheet, the "More options" button and long press on song rows (step 5).
- Blocked on: nothing.

## 2026-11-26 · Play next and Add to queue in the player

- Done: `src/controllers/player.tsx`: `playNext(song)` and `addToQueue(song)` return `'queued'`, `'alreadyQueued'` or `'busy'`.
  - Play next puts the song after the current one, after earlier Play next songs (`lastNext`). An upcoming copy is moved there, else a played copy; the current song itself doesn't count, so Play next on it adds a copy. With shuffle on, a new song joins the unshuffled list after the same song it follows; a moved song keeps its list place.
  - Add to queue appends a copy; a song still coming up gives `'alreadyQueued'` and nothing changes.
  - With nothing playing, both make a paused one-song queue; it isn't recorded as played (`unplayed`, renamed from `restored`). While a queue is still loading, both return `'busy'` and change nothing.
  - New entries are copies (`{ ...song }`), so a song queued twice is two objects and `indexOf` stays right. The native playlist, the in-memory queue and list, and the saved queue (`insertQueueSong` / `moveQueueItem`) change together.
  - Failed queue writes now `console.warn` instead of vanishing (review of step 3).
- `src/models/queue.ts`: `loadQueue` returns list positions as ranks (0, 1, 2… with no gaps), so they can be passed back as indexes (review of step 2).
- After review: the remembered last Play next song is forgotten on a new queue, shuffle toggle and stop (otherwise a shuffled-away song pulled later Play next songs down the queue), and both actions also return `'busy'` while a Next/Previous press is landing.
- Tests: 14 in `controllers/player.test.tsx` (order of two Play next songs, same song twice, Play next after a shuffle toggle (fails without the fix), Play next on the playing song, moves of upcoming and played copies with saved list positions checked, a move with shuffle on keeps the list place, empty queue for both actions, append, already queued, played copy added again, busy while loading, shuffle), 1 in `models/queue.test.ts` (ranks after a delete).
- Verified: `npm test` 375 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: nothing in the UI calls these yet (step 5), so the `'alreadyQueued'` and `'busy'` messages aren't shown. A song queued paused from an empty queue, or restored, isn't recorded as played when you then press play; it is once the next song starts. From step 3's review, still open: if the restore's seek hasn't landed when loading ends, the saved position may be overwritten with 0:00; scans and playlist writes use transactions on the same connection outside the queue's write chain. Not checked on the phone.
- Next: the song actions sheet with the "More options" button and long press (step 5).
- Blocked on: nothing.

## 2026-11-26 · The player saves and restores the queue

- Done: `src/controllers/player.tsx`:
  - Saves: `play` and `setShuffle` save the whole queue (`saveQueue`, with each song's place in the unshuffled list), `cycleRepeat` saves the repeat mode, `stop` clears the saved queue. The current song and position are saved (`saveQueuePlace`) when the song changes, on play and pause, when a queue finishes loading, and when the app goes to the background (`AppState`).
  - All queue writes run one after another through one promise chain (`save`), so two transactions never overlap on the shared connection (review finding from step 2). A failed write is dropped silently.
  - Restore: on start, `loadQueue` brings the queue back paused: the saved song is added and seeked to the saved position, shuffle and repeat are set, and the rest loads over frames as for a tap. The restored song isn't recorded as a new play. If a song is played or playback stopped before the saved queue loads, the restore is dropped.
  - `playlist.loop` is set through a small `setLoop` helper (React Compiler lint refuses assigning to a hook's value directly).
- Tests in `controllers/player.test.tsx` (10): play saves, restore paused at the place with shuffle and repeat, unshuffle after a restore uses the saved list order, no play recorded on restore, a play before the restore wins (checked to fail without the guard), pause, song change and background save the position, shuffle and repeat saved, stop clears.
- Verified: `npm test` 360 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: not checked on the phone. Whether `seekTo` works right after `add` before the track is prepared is unknown (the fake always succeeds); if not, a restore starts at 0:00. The lock screen controls turn on (paused) once the restored queue has loaded. Missing files aren't checked on restore yet (step 9). `loadQueue` still returns raw list positions (fix planned with step 4).
- Next: Play next and Add to queue in the player (step 4).
- Blocked on: nothing.

## 2026-11-26 · Queue model

- Done: `src/models/queue.ts`:
  - `saveQueue` replaces the whole saved queue in one transaction (songs in play order with their `listPosition`, current index, position, shuffle, repeat; 300 rows per statement; an empty queue clears it). Used for a new queue and shuffle toggles.
  - Per-edit functions that touch only the rows that move (user's choice over rewriting the whole queue each edit): `insertQueueSong(songId, index, listIndex)`, `moveQueueItem(from, to)` (also moves the list order when shuffle is off), `removeQueueItem(index)`. Item ids stay the same, so the current song stays current.
  - `saveQueuePlace` (current index and position), `saveRepeat`, and `loadQueue` (songs with details and list positions in play order, plus settings, or `null`).
  - Indexes are ranks in row order, so gaps left by deleted songs don't matter. `Repeat` moved here; `src/controllers/player.tsx` re-exports it.
  - Test `models/queue.test.ts` (18, real SQLite): round trip, a song twice, replace, clear, 1200 songs, place and repeat updates, deleted songs, insert in both orders and at the end, insert before current, moves with shuffle off and on, a move across a gap, remove.
- Verified: `npm test` 350 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: nothing calls it yet. Indexes from the player aren't range-checked (a move to a rank past the end does nothing). If the current song is deleted between sessions, the restored queue starts at its first song rather than the one after.
- Next: the player saves the queue and restores it paused on app open (step 3).
- Blocked on: nothing.

## 2026-11-26 · Queue tables (migration 3)

- Done: `src/models/migrations.ts` `V3_QUEUE`: `queue_items` (own `id`, `song_id … ON DELETE CASCADE`, `position` = play order, `list_position` = order with shuffle off) and `queue_state` (one row: `current_item_id … ON DELETE SET NULL`, `position_ms`, `shuffle`, `repeat`). Positions are indexed, not `UNIQUE`, so renumbering rows in one `UPDATE` can't trip a uniqueness check. Tests in `models/migrations.test.ts`: deleting a song empties its queue rows and clears it as current, a song can be queued twice, the state is one row with a known repeat mode; the version 2 test now migrates to version 2 only.
- Verified: `npm test` 332 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: nothing reads or writes these tables yet. Not run on the phone (the app migrates on its next start).
- Next: the queue model (`src/models/queue.ts`): save and load the queue and its state.
- Blocked on: nothing.

## 2026-11-26 · Queue plan settled

- Done: the user answered every queue question; the plan is in `DECISIONS.md` (2026-11-26). `OPEN-QUESTIONS.md` is empty; `docs/queue-research.md` points to the decisions. Back to one component and its test per run.
- Verified: docs only, no code changed.
- Not done / known issues: nothing built. The FlashList commit (`d5b4e72`) still has no entry of its own.
- Next: the queue table (migration 3, `queue_items` with its own id, `song_id … ON DELETE CASCADE`, played and original order) and its model with tests.
- Blocked on: nothing.

## 2026-11-23 · Queue research

- Done: `docs/queue-research.md`: online sources on restoring a queue after the app closes, when to save the position, storing the order, and noticing deleted files; the user's first answers; points to settle. `OPEN-QUESTIONS.md` points to it.
- Verified: docs only, no code changed.
- Not done / known issues: nothing decided. The FlashList commit (`d5b4e72`) has no entry of its own.
- Next: the user reviews `docs/queue-research.md`, then the agent grills the user on the queue plan.
- Blocked on: the user's review.

## 2026-11-23 · Library scrolling: FlatLists, player progress context, cover thumbnails

- Done: Local folders and Lyrics use `FlatList` (lyrics follow the current line with `scrollToIndex`). `src/controllers/player.tsx`: `position`/`duration` moved to `usePlayerProgress()` (used by the mini player and Now playing). `src/app/index.tsx`: `choose`, row presses and `renderItem` are `useCallback`s. `src/models/artwork-files.ts`: `saveArtwork` also writes a 192 px JPEG thumbnail (`thumbnailFor`), `removeUnusedArtwork` keeps thumbnails of used covers; `src/components/artwork.tsx` uses the thumbnail at 64 dp or less and falls back to the full cover on error. New dependency `expo-image-manipulator` ~58.0.16.
- Verified: `npm test` 329 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: the user still saw stutter after the context and `useCallback` changes (in a dev build?); thumbnails not checked on the phone. The dev client must be rebuilt for `expo-image-manipulator`, and folders rescanned so existing songs get thumbnails. The React Compiler is on, so manual `useCallback` may change little.
- Next: rebuild the dev client, rescan, and compare scrolling in `--no-dev --minify`.
- Blocked on: nothing.

## 2026-11-23 · Second audit fixes (security, engineering practices, WCAG)

- Done:
  - Unreachable folder: `src/controllers/local-folders.ts` checks `Directory.exists` before scanning ("Couldn’t reach X. If it’s on an SD card or USB drive, connect it and scan again."); `src/controllers/folder-sync.ts` throws instead of deleting when the listing is empty but the folder has songs.
  - Covers: `src/models/audio-tags.ts` reads the whole file when the start has names but no cover, and keeps the names from the start if the rest can't be read or is over 64 MB.
  - `src/models/artwork-files.ts` `removeUnusedArtwork(db)`, called after a scan and after removing a folder.
  - `src/controllers/library.ts` `songPlayed()`: refreshes only Recently played (full reload when sorted by recently played); `src/controllers/player.tsx` calls it instead of `libraryChanged`.
  - Scan summary: "N files’ details couldn’t be read. New ones are named after the file."
  - `.github/workflows/ci.yml` (app: tsc, lint, jest, npm audit high; backend: uv sync, ruff, pytest).
  - Removed 7 unused packages and the Expo template leftovers (see `DECISIONS.md`); `src/app/debug-tags.tsx` uses `Screen` and `design.ts`; README "Get a fresh project" section removed.
  - Tests: `__tests__/babel/inline-imports.test.ts` (the Babel plugin turns music-metadata imports into requires in a production transform; fails without it), unreachable and empty folder tests, FLAC cover past the first read, names kept when the rest is too big, unused artwork removal, Recently played refresh.
- Verified: `npm test` 324 passed. `npx tsc --noEmit` and `npx expo lint` clean. Backend `ruff check`, `ruff format --check`, `pytest` (2) pass. The CI workflow itself hasn't run (not pushed).
- Not done / known issues: the development client must be rebuilt (`npx eas-cli build -p android --profile development`) because native packages were removed. Not checked on the phone (SD card removal, covers, artwork cleanup). The Babel test imports `@babel/core`, which is installed through Expo but isn't listed in `package.json`. `npm audit` still reports 20 moderate issues in build tools (`glob`, `minimatch`); CI fails only on high.
- Next: rebuild the dev client and check a rescan with the SD card out.
- Blocked on: nothing.

## 2026-11-23 · Rescans keep tags and covers when a read or cover save fails

- Done: `src/models/audio-tags.ts`: `readTagsOrThrow` returns the parsed (empty) tags when the first read already covered the whole file, and throws only when the file couldn't be read or parsed; `readTags` is now the same function (it no longer turns errors into no tags). `src/controllers/folder-sync.ts`: any read error is counted (`failed`, or `unsized` for no size); a song already in the library is left as it was, a new file is added under its file name; a cover that can't be saved leaves the old cover. `src/models/songs.ts`: `updateSongTags` keeps `artwork_path` when `artworkPath` is `undefined`.
- Tests: `folder-sync.test.ts` (a failed read keeps the song; a failed cover save keeps the old cover; a new unreadable file is added by name), `audio-tags.test.ts` (`readTags` rejects when the file can't be read; the "says why" test now uses a file over 64 MB).
- Verified: `npm test` 314 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: the scan summary still says "N files couldn’t be read." for files that were added under their file name. Not checked on the phone. Audit findings 2–8 are still open.
- Next: audit finding 2 (large FLAC covers lost because the reader stops after the first 256 KB).
- Blocked on: nothing.

## 2026-11-23 · Unknown artist in no-dev builds: parsers were split into chunks

- Cause: with `npx expo start --no-dev --minify`, every tag read failed with "Unable to determine the production URL where additional JavaScript chunks are hosted because the global "location" variable is not defined." `music-metadata` loads each format parser with `import()`, and in no-dev builds Expo turns those into separate chunks fetched by URL, which native can't do. Dev builds worked.
- Done: `babel/inline-imports.js` turns `import('literal')` into `Promise.resolve().then(() => require('literal'))`; `babel.config.js` applies it to `node_modules/music-metadata` only.
- Verified: a minified Android bundle (`npx expo export:embed --dev false --minify true`) now has the mpeg loader as a plain `require` with no chunk paths. `npm test` 311 passed. `npx expo lint` and `npx tsc --noEmit` clean.
- Verified on phone: after a rescan in a no-dev build (`--no-dev --minify`), songs show their artists. Found with temporary `[tags]` console logs, now removed.
- Not done / known issues: not checked in an EAS release build.
- Next: the Queue page (still an open question in `OPEN-QUESTIONS.md`).
- Blocked on: the queue plan.

## 2026-11-23 · Rescans reread every file; warning for files with no reported size; tag tests for other formats

- Done:
  - `src/controllers/folder-sync.ts`: `syncScanPath` rereads the tags of every file in the folder, not only new ones. Songs already in the library keep their id (so playlists and Recently played stay) and get their title, artist, album and artwork updated when the tags changed (`updated` count). Files already in the library through another folder are still skipped. `SyncResult` gains `updated` and `unsized`.
  - `src/models/songs.ts`: `updateSongTags` (updates only when something differs, returns whether it did).
  - `src/models/audio-tags.ts`: when the file handle reports no size, the reader falls back to `File.size`. If neither gives a size and the first 256 KB has no names, it throws `UnknownSizeError`; `readTags` passes that error on (other errors still give no tags). A new file with no size is added under its file name; a known one keeps the tags it has. Both are counted.
  - `src/controllers/local-folders.ts`: `scanSummary` says "Updated N songs." and "N files couldn’t be scanned for tags because the phone didn’t report their size."
  - `src/controllers/lyrics.ts`: treats a tag read error as no embedded lyrics.
  - Tests: `models/audio-tags.test.ts` parses hand-built FLAC, Opus, Ogg Vorbis, M4A and WAV files, an M4A with its metadata after the audio (whole-file read), the `File.size` fallback, and `UnknownSizeError`. `controllers/folder-sync.test.ts`: rescan updates tags and keeps playlist entries, a changed album drops the old empty one, no-size files new and known. `app/local-folders.test.tsx`: the new summary lines.
- Verified: `npm test` 311 passed. `npx expo lint` clean. `npx tsc --noEmit` shows only the existing `@/global.css` error in `src/constants/theme.ts` (also there before this change).
- Not done / known issues: not checked on the phone, so it isn't confirmed that this fixes "Unknown artist" there; the next step is to rescan the folder and read the summary. Every rescan now reads every file's tags, so scans of big folders are slower. If `readTags` gives no tags for an I/O error (not a size error), a rescan clears that song's names until the next scan. Cover files that no song uses any more are not deleted. Format tests use hand-built minimal files, not real encoder output; AAC (ADTS) has no tag test.
- Next: on the phone, Rescan the folder in Local folders and check that artists appear and what the summary says.
- Blocked on: nothing.

## 2026-11-21 · Lyrics view (with .lrc files) and player views pill in Now playing

- Done:
  - `src/models/lrc.ts`: `parseLrc` (timed lines in order, several timestamps per line, `[ar:]`-style tag lines skipped, BOM stripped; plain text if there are no timestamps), `lrcUrisFor` (the song's address with `.lrc`/`.LRC`, also for percent-encoded SAF document ids) and `readLrcFor` (reads the first that exists). Test `models/lrc.test.ts` (4).
  - `src/controllers/lyrics.ts`: `useLyrics(fileUri)` reads the song's tags and its `.lrc` file while Lyrics is on (`off`, `loading`, `none`, `ready`), and again when the song changes, preferring timed embedded lyrics, then the `.lrc` file, then plain embedded lyrics; `currentLine(lines, position)` gives the last timed line that has started.
  - `src/components/lyrics.tsx` (`Lyrics`): "Loading lyrics…", "No lyrics in this file", or the lines in Montserrat 22/29. Timed lyrics: current line cream, others muted, each line a button ("Plays from this line") that seeks, and the list scrolls to keep the current line a third of the way down. Plain lyrics: one block in cream, not buttons. Empty lines are stanza gaps.
  - `src/components/now-playing.tsx`: the player views pill at the bottom; Lyrics toggles the lyrics view (header "Lyrics", a 48 dp artwork row with title, artist and a "Synced" badge for timed lyrics, the lyrics, then the seek bar and controls); Android back leaves Lyrics first; Queue switches to the Queue tab underneath and slides Now playing away. The artwork now fills the space left (measured with `onLayout`, capped at the screen width minus the gutters) instead of 42% of the screen height, so the pill fits on short screens.
  - Tests: `controllers/lyrics.test.tsx` (8, including the lyrics order), `components/lyrics.test.tsx` (3), 4 more in `components/now-playing.test.tsx` (lyrics toggle, Synced badge and none, back leaves Lyrics first, Queue).
- Verified: `npm test` 297 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: not checked on the phone (layout on short screens, scroll-to-current feel, and whether the `.lrc` file beside a song can be opened through the folder's access grant on Android). LRC `[offset:]` tags are ignored. The Queue tab is still an empty page. Scrolling lyrics by hand while timed lyrics play gets pulled back to the current line at the next line change. Lyrics are read from the file each time Lyrics is opened for a song (no cache).
- Next: the Queue page (what it lists and does is still an open question in `OPEN-QUESTIONS.md`).
- Blocked on: the queue plan.

## 2026-11-21 · Tag reader tries the whole file when the start has no names

- Done: `src/models/audio-tags.ts`: `readTagsOrThrow` parses the first 256 KB; if that throws or gives no title, artist or album, it reads and parses the whole file (up to 64 MB), and throws with the reason when it can't (including the file size the handle reported). `readTags` is `readTagsOrThrow` with errors turned into no tags, as before. `src/app/debug-tags.tsx` uses `readTagsOrThrow`, so the dev-only Tags screen on Profile shows why a file gave no tags. Tests in `src/models/audio-tags.test.ts`: an MP3 with only an ID3v1 tag at the end now gives its names (fails on the old code); the strict reader explains a failure.
- Cause: the user saw every song as Unknown artist. Found in Jest that music-metadata returns empty tags, without an error, for bytes where it finds none, so the old reader returned the empty result from the first 256 KB and never tried the whole file. The new reader shows the right artist for an affected song on the phone; the old one wasn't run against the same file, so the exact layout of those files isn't known.
- Verified: `npm test` 278 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: songs already in the library keep their missing names, because a scan skips files it already has; re-adding the folder rereads them (and drops them from playlists and Recently played). Untagged files now get a whole-file read during scans (slower scans for those). If the handle reports no size on the phone, the whole file still can't be read: the Tags screen would say "File size null".
- Verified on phone: the user picked an affected song on Profile → Tags (debug) (dev bundle; the link is hidden with `--no-dev`) and it showed the artist correctly with the new reader.
- Next: re-add the folder (or a rescan that rereads songs with no artist) so existing songs get their names; then the Lyrics view.
- Blocked on: nothing.

## 2026-11-21 · Scanning status survives leaving Local folders

- Done: `src/controllers/local-folders.ts`: the running scan is its own state (`scanning`, the folder name), separate from the message (`status`). While a scan runs the status line shows "Scanning X…" and the buttons stay disabled; `clearStatus` (called when the screen loses focus) only clears finished messages. Before, "Scanning…" was the message itself, so leaving to Profile and coming back erased it while the scan kept running. Tests in `app/local-folders.test.tsx`: leaving mid-scan keeps "Scanning Music…" and then shows the result (fails on the old code); leaving after a scan clears its result. The tests capture the screen's focus effect to simulate leaving and can hold `readTags` open.
- Verified: `npm test` 276 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: not checked on the phone. A scan's result that finishes while you're away still shows when you come back (only leaving again clears it).
- Next: the Lyrics view in Now playing, with the player views pill at the bottom.
- Blocked on: nothing.

## 2026-11-21 · Player views pill

- Done: `src/components/player-views.tsx` (`PlayerViews`, `PLAYER_VIEWS_HEIGHT`): the design's pill (64 dp, card colour, 1 px outline like the other floating bars) with a Lyrics toggle (cream with its label when on, `togglebutton` with checked state) and a Queue button ("Opens the Queue tab"). Not placed in Now playing yet. Test `components/player-views.test.tsx` (2).
- Verified: `npm test` 274 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: not on screen yet. No animation between the two states (the tab bar's pill slides; this one just switches).
- Next: the Lyrics view in Now playing, with the pill at the bottom.
- Blocked on: nothing.

## 2026-11-21 · Lyrics from the tag reader

- Done: `src/models/audio-tags.ts`: `parseTags`/`readTags` also return `lyrics` (`Lyrics`: `synced` and `lines` of `{ text, at }`). Timed lyrics (`SYLT`, or LRC that music-metadata turns into timed lines, with millisecond timestamps) come back sorted, `at` in seconds; otherwise the first plain lyrics text is split into lines with `at: null`. Tests in `src/models/audio-tags.test.ts`: plain lines, timed lines in order, none.
- Verified: `npm test` 272 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: nothing shows lyrics yet. Timed lyrics counted in MPEG frames are treated as missing. Only tested on hand-built ID3 frames, not FLAC/M4A lyrics.
- Next: the player views pill (Lyrics toggle, Queue) in Now playing.
- Blocked on: nothing.

## 2026-11-21 · Now playing as an overlay

- Done: `src/app/now-playing.tsx` moved to `src/components/now-playing.tsx`. `NowPlayingHost` owns whether Now playing is open, gives `useOpenNowPlaying()` to the Library and the mini player, hides the page from screen readers while open, and draws `NowPlaying` (absolutely positioned, `accessibilityViewIsModal`) on top. It mounts at the bottom and slides up; close and Android back slide it down, then unmount. It closes when the current song goes away. `src/components/app-tabs.tsx` wraps the tabs in the host and drops the `now-playing` route; `src/app/index.tsx` uses `useOpenNowPlaying()`. `tabHref` in `src/constants/tabs.ts` was only used for closing and is removed. Tests: `src/__tests__/app/now-playing.test.tsx` moved to `src/__tests__/components/now-playing.test.tsx` (opens over the tab, which stays drawn; closing leaves the tab as it was; Android back; stopping closes it; controls; seek bar); `app/library.test.tsx` checks for the overlay instead of the `/now-playing` path.
- Verified: `npm test` 269 passed (the `tabHref` test was removed). `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: not checked on the phone. The slide itself can't be checked in Jest. There is no `/now-playing` link any more.
- Next: the Lyrics and Queue pill.
- Blocked on: nothing.

## 2026-11-21 · Now playing slides down on close

- Done: `src/app/now-playing.tsx`: `close()` animates the screen down (`SLIDE_DOWN`, 190 ms ease-in, timing set by the user) and navigates to the opening tab when the slide finishes (`scheduleOnRN`). Losing focus puts the screen back below the bottom edge. That fixes the "Now playing" header flashing at the top when reopening: the screen used to stay mounted at its open position after an instant close and showed there for a frame before the slide-up started. `now-playing.test.tsx` waits for the navigation after closing.
- Verified: `npm test` 270 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: not checked on the phone. Neither the slide nor the flash fix can be tested in Jest (the Reanimated mock doesn't keep shared values). The page background shows behind the screen while it slides; the tab appears when the slide ends.
- Next: the Lyrics and Queue pill.
- Blocked on: nothing.

## 2026-11-21 · Swipe the mini player away

- Done: `src/components/mini-player.tsx`: a horizontal pan (`usePanGesture` from react-native-gesture-handler 3, `testID` `mini-player-swipe`) moves the card with the finger; past 120 dp or faster than 800 dp/s it slides off screen and calls the new `onStop` prop (`scheduleOnRN` from react-native-worklets), otherwise it springs back. Vertical moves fail the gesture. The song button has a "Stop playback" screen reader action. `src/components/app-tabs.tsx` wraps everything in `GestureHandlerRootView` and passes the player's `stop`. `jest/setup.js` loads `react-native-gesture-handler/jestSetup`. Tests in `components/mini-player.test.tsx`: swipe either way stops, a short slow swipe doesn't, a quick flick does, the screen reader action stops (all fail on the old component); the other tests render with `GestureHandlerRootView` as wrapper.
- Verified: `npm test` 270 passed. `npx tsc --noEmit` and `npx expo lint` clean. react-native-gesture-handler has been in `package.json` since the first commit, so the current development build already has it.
- Not done / known issues: not checked on the phone; the feel of the thresholds and whether the card's buttons still take taps cleanly need a try. The swipe gesture's position isn't animated in tests (Reanimated mock).
- Next: the Lyrics and Queue pill.
- Blocked on: nothing.

## 2026-11-21 · Tapping the playing song opens Now playing

- Done: `src/app/index.tsx`: both song taps go through one `choose(songId, start)`: the current song opens Now playing without restarting; any other song plays, and opens Now playing only if nothing was playing. Tests in `app/library.test.tsx`: a new test for the current song (fails on the old screen); the switching test now switches between two different songs.
- Verified: `npm test` 266 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: not checked on the phone. "Current" means the same song, wherever it was tapped from; a different list or sort with that song still opens Now playing rather than replacing the queue.
- Next: the swipe on the mini player (left or right), with a screen reader action that does the same.
- Blocked on: nothing.

## 2026-11-21 · Stop playback

- Done: `src/controllers/player.tsx` has `stop()`: cancels any queue load, pauses, turns off the lock screen, empties the queue (the mini player hides) and swaps in a new native playlist (`useReleasingSharedObject` from `expo` with `createAudioPlaylist`, keyed by a session counter; the old one is released; the new one keeps the repeat mode). A status update with songs queued but neither loaded nor buffering (ExoPlayer idle, which happens when the paused notification is swiped away) calls `stop()` once. `jest/fake-audio.ts`: `createAudioPlaylist`, `release`, `addListener`, `isLoaded`/`isBuffering` and `stopFromSystem()`. Tests in `controllers/player.test.tsx`: stop then play again, a system stop stops the app, repeat carries over.
- Bug fixed: after swiping the paused notification away, the mini player stayed and no song would play. Cause: Android stops the session, ExoPlayer goes idle, and expo-audio's playlist only calls `prepare()` when created.
- Verified: `npm test` 265 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: not checked on the phone. A playback error also leaves ExoPlayer idle, so a song that fails to load now stops the queue too. The swipe on the mini player isn't built yet.
- Next: the swipe on the mini player (left or right), with a screen reader action that does the same.
- Blocked on: nothing.

## 2026-11-21 · Now playing controls stay at the bottom

- Done: `src/app/now-playing.tsx`: the seek bar and controls are in one view with `marginTop: 'auto'` (and `marginBottom: 16`, added by the user), so they stay at the bottom when a title wraps to two lines.
- Verified: `npm test` 262 passed. `npx tsc --noEmit` and `npx expo lint` clean. No test: Jest doesn't lay out the screen.
- Not done / known issues: not checked on the phone; on a short screen the artwork still takes its full size.
- Next: the Lyrics and Queue pill.
- Blocked on: nothing.

## 2026-11-21 · Lock screen waits for the queue (crash fix attempt)

- Done: `src/controllers/player.tsx`: recording a play and the lock screen are separate effects. `setActiveForLockScreen` (which makes expo-audio build a new Media3 session) waits until the first queue has loaded; later songs only update the metadata. Tests in `controllers/player.test.tsx`: the lock screen turns on only after loading (fails on the old code), and a play is still recorded while loading.
- Crash seen by the user when tapping Next/Previous quickly while playing: `IllegalStateException: Invalid PlayerInfo update, old index: 3 (count=4), new index = 4` from `MediaControllerImplBase.onPlayerInfoChanged` → `MediaUtils.mergePlayerInfo`. Same check as the earlier `count=1, new index = 11` crash. The controller's copy of the playlist was shorter than the player's; the likely moment is the controller connecting to the fresh session while songs were still being added. Disabling skips during loading and after a press (previous entry) did not stop it.
- Verified: `npm test` 262 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Verified on phone: the user tapped Next and Previous rapidly and it no longer crashed.
- Not done / known issues: the cause is inferred, not proven. If it comes back, the next suspects are Media3 1.9.1's session itself (expo-audio's `MetadataInjectingPlayer` sends its own metadata events) and playlist changes while a controller is connected (shuffle).
- Next: the Lyrics and Queue pill.
- Blocked on: nothing.

## 2026-11-21 · Next and Previous wait for the song

- Done: `src/controllers/player.tsx` exposes `canSkip`: false while `fillInFrames` is loading a queue or shuffle reorder, and after Next or Previous until the native status reports a different `currentIndex` (no timer). A press that can't move (last song with Repeat off, first song for Previous, one-song queue) doesn't block. `src/components/player-controls.tsx` and `src/components/mini-player.tsx` take `canSkip` (default `true`) and disable, dim and mark the two buttons disabled; `src/app/now-playing.tsx` and `src/components/app-tabs.tsx` pass it. Tests: 3 in `controllers/player.test.tsx` (blocked while loading, blocked after a press until the new song, no block at the end), 1 each in `components/player-controls.test.tsx` and `components/mini-player.test.tsx` (both fail on the old components).
- Verified: `npm test` 260 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: not checked on the phone. The buttons stay off for the whole load (under a second for a large library), not just until the neighbouring song is in, because native positions shift as earlier songs are inserted. Whether the index out of bounds crash is gone is unknown.
- Next: check song taps, shuffle and the controls on the phone; get the crash text if it happens again.
- Blocked on: nothing.

## 2026-11-21 · Queue loads across frames

- Done: rules in `DECISIONS.md`: optimistic UI by default (not for network results, scans, destructive actions, or the player controls), and avoid `setTimeout`. `src/controllers/player.tsx`: `play()` clears the native playlist, adds and plays the chosen song, and updates the app's queue inside the tap; the other songs load through `fillInFrames`, 20 per frame via `requestAnimationFrame`, alternating next and previous outward from the chosen song (`queueAround`) so both neighbours are there after one frame. `setShuffle` updates the queue and the shuffle state at once and does its removals and re-adds the same way, starting from the native track count, so it also works mid-load. A newer `play` or `setShuffle` stops the older load. `jest/fake-audio.ts` has `trackCount`. Tests in `controllers/player.test.tsx` control frames by hand: the tap loads only the chosen song, shuffle shows at once and reorders over frames (both fail on the old code), neighbours load in the first frame, and a newer pick stops the old load.
- Optimistic play/pause and next/previous (`useExpected`) were built and then removed at the user's request: the app sometimes crashed with an index out of bounds error while they were in. The cause wasn't found; native `add`, `insert` and `remove` ignore out-of-range positions, so it isn't those.
- Verified: `npm test` 255 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Cause found: every expo-audio playlist call (`add`, `insert`, `remove`) uses `runOnMain`, which is `runBlocking` on Android's main thread (`AudioModule.kt`), so a full library meant hundreds of blocking calls before the screen could update.
- Not done / known issues: not checked on the phone. Next or Previous pressed in the first frame after starting a list does nothing (only the chosen song is loaded). If the song ends mid-load the order of the remaining loads isn't adjusted. Loading a large library still takes the same total time, now spread over frames.
- Next: check song taps, shuffle and the controls on the phone; get the index out of bounds error text if it happens again.
- Blocked on: nothing.

## 2026-11-21 · Seek bar without a timer

- Done: `src/components/seek-bar.tsx`: the 1 s hold timer is gone. After letting go (or a screen reader step), the handle shows the target until the player reports a position within 1 s of it, or, once `onSeek` resolves, until the next position report. If the seek fails, the handle goes back and "Couldn’t move to that point in the song" is announced. `onSeek` now returns whether the seek worked (`seekTo` in `src/controllers/player.tsx` resolves to `true` or `false`). Tests in `components/seek-bar.test.tsx`: the hold test now holds while the seek runs; new tests for a failed seek and a seek that lands elsewhere (both fail on the old code).
- Verified: `npm test` 259 passed. `npx tsc --noEmit` and `npx expo lint` clean. The only `setTimeout` left in `src` is `yieldToUi` in `src/models/audio-files.ts`, kept on purpose.
- Not done / known issues: not checked on the phone. If the seek lands away from the target while paused, the handle stays at the target until the next position report (pressing play or seeking again).
- Next: check the controls and seek bar on the phone, then the Lyrics and Queue pill.
- Blocked on: nothing.

## 2026-11-21 · Open Now playing for the first song

- Done: `src/app/index.tsx`: tapping a song in Your songs or a song tile in Recently played opens Now playing (`from` = Library) when nothing was playing; with the mini player already showing, it only switches songs. `playSong` in `src/controllers/player.tsx` returns whether it found the song, so a song no longer in the library opens nothing. Tests in `app/library.test.tsx` (opens for the first song, not when one is playing; the second fails on an always-open version) and `controllers/player.test.tsx` (`playSong` result).
- Verified: `npm test` 250 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: not checked on the phone.
- Next: draw Now playing before the mini player when the first song is tapped.
- Blocked on: nothing.

## 2026-11-21 · Steadier seek bar

- Done:
  - `src/components/seek-bar.tsx`: drags are measured from the finger's screen position (`pageX`) against where the bar starts, instead of `locationX`, which can jump during a move on Android. After letting go, the handle stays where it was dropped until the player reports a position within 1 s of it, or for at most 1 s.
  - Tests: 3 seek bar tests (`components/seek-bar.test.tsx`), all failing on the old code.
- Verified: `npm test` 249 passed (with the uncommitted song-tap change in the tree). `npx tsc --noEmit` and `npx expo lint` clean.
- Not done / known issues: whether the twitch is gone can only be seen on the phone; the `locationX` jump is the likely cause but was not reproduced on the phone. Songs scanned before cover art was read still have no art.
- Next: check the seek bar on the phone. Opening Now playing from a song tap is built but not committed; the user is deciding whether to keep it.
- Blocked on: nothing.

## 2026-11-21 · Cover art from file tags

- Done:
  - `src/models/audio-tags.ts`: `parseTags` and `readTags` also return the front cover (`cover`: image type and bytes, via `selectCover`). `src/app/debug-tags.tsx` lists only the text fields.
  - `src/models/artwork-files.ts` `saveArtwork`: writes a cover to `<documents>/artwork/<content hash>-<bytes>.<jpg|png|webp>` and returns its address. The same image is stored once; unknown image types and empty covers are not saved.
  - `src/controllers/folder-sync.ts`: each new song gets its cover's address in `artwork_path`, and its album gets the first cover found. A cover that fails to save leaves the song without art instead of failing it.
  - Tests: a cover test in `models/audio-tags.test.ts`, `models/artwork-files.test.ts` (4), 2 cover tests in `controllers/folder-sync.test.ts`.
- Verified: `npm test` 246 passed. `npx expo lint` clean. `npx tsc --noEmit` shows 2 errors, both stale generated route types in `.expo/types` (`/queue`, `/now-playing`), in files this change doesn't touch.
- Not done / known issues: songs already in the library keep no art, because a scan skips files it already has; removing and re-adding the folder brings the art but also drops the songs from playlists and Recently played. Cover files are never deleted when their songs go. Covers in files over 64 MB, or in tags the reader can't parse, are not found. Not checked on the phone.
- Next: decide how existing songs get their art, then A1 (the twitchy seek bar).
- Blocked on: the backfill choice for existing songs.

## 2026-11-21 · Now playing

- Done:
  - Queue tab icon from the design's player-views pill (three lines and a filled play triangle) in `src/components/pill-tab-bar.tsx`; tab icons get `color` so `currentColor` works.
  - `src/components/seek-bar.tsx` (`SeekBar`, `formatTime`): the design's track, fill and round handle with elapsed and total time. Tap or drag to seek (seeks once on release; a cancelled drag doesn't seek); screen readers hear "Song position, 1:24 of 3:41" and adjust it 10 s per step. `seekTo` added to `src/controllers/player.tsx`.
  - `src/components/player-controls.tsx` (`PlayerControls`): shuffle (a switch), previous, play/pause (80 dp cream), next, repeat (value Off / All songs / One song). Shuffle and repeat show a dot when on; repeat one draws a 1.
  - `src/app/now-playing.tsx`: close button, "Now playing", artwork, title and artist, seek bar and controls; slides up when focused; Android back and close return to the `from` tab (`tabForRoute`, falling back to Library); redirects to Library when nothing is playing. Registered in `src/components/app-tabs.tsx`; the mini player's song area is now a button ("Opens Now playing") that opens it with `from` set to the current tab. `tabHref` is back in `src/constants/tabs.ts`.
  - Tests: `components/seek-bar.test.tsx` (6), `components/player-controls.test.tsx` (5), `app/now-playing.test.tsx` (6), a seek test in `controllers/player.test.tsx`, an open test in `components/mini-player.test.tsx`, `tabHref` back in `constants/tabs.test.ts`. `jest/fake-audio.ts` has `seekTo`, `currentTime` and `duration`.
- Verified: `npm test` 239 passed. `npx tsc --noEmit` and `npx expo lint` clean.
- Seen on the phone (user): the seek bar is twitchy; sliding it repeatedly sometimes jumps too far.
- Not done / known issues: the slide-up and artwork size on short screens are not checked on the phone. The bottom pill (Lyrics, Queue) is not built. After a seek the handle may jump back briefly until the player reports the new position. Long titles wrap to two lines; very long artist names are cut to one.
- To do (user):
  - Fix the twitchy seek bar.
  - Read each song's artwork from its file's tags in the metadata reader (`src/models/audio-tags.ts`), so songs show their cover art.
  - Tapping a song (Songs list, Recently played) should open Now playing as well as start playback.
- Next: the Lyrics and Queue pill. Plan to confirm: Queue navigates to `/queue`; Lyrics reads the lyrics tag from the song's file when opened (extend `readTags` in `src/models/audio-tags.ts`), with no database change, and shows the design's Lyrics view or "No lyrics in this file".
- Blocked on: nothing.

## 2026-11-21 · Recently played queue, queue loading fix, optimistic tabs

- Done:
  - `src/models/audio-files.ts`: the folder walk `visit` is its own function; `nextFrame` renamed `yieldToUi` (it yields the JS thread, it doesn't wait for a frame).
  - Recently played song tiles play the whole library in the current sort from that song (`playSong(id, sort)` in `src/controllers/player.tsx`, sort passed from `src/app/index.tsx`). `findSong` removed (unused).
  - Queue loading (`play()` in `src/controllers/player.tsx`): the chosen song is added and played first, songs after it appended, songs before it inserted at the front; no `skipTo`. The index is set from what we know, and the native position is only followed once its `trackCount` matches the queue, so mid-load positions don't flash earlier songs or record plays for them. `jest/fake-audio.ts` now reports `trackCount` and emits on add, insert and remove like the native playlist.
  - `src/components/app-tabs.tsx`: the pressed tab is selected at once and navigation runs in `startTransition`.
  - `src/components/pill-tab-bar.tsx`: a tab drops its pressed colour when it becomes selected. The user saw a grey shape slide before the pill turned cream when switching to Library: `Pressable` keeps the pressed state at least 130 ms (`DEFAULT_MIN_PRESS_DURATION`), so `onPress` fires before `onPressOut`, and the tab's pressed background, drawn above the pill, covered it while the tab widened.
  - Tests: 4 `playSong` tests and 2 queue loading tests in `controllers/player.test.tsx`, 2 Recently played tests in `app/library.test.tsx`, a tab-selected-before-the-screen-draws test and a blocked-press check in `components/app-tabs.test.tsx`, a pressed-colour test in `components/pill-tab-bar.test.tsx`. The loading, tab and pressed-colour tests fail on the old code.
  - Queue tab (user): `src/app/queue.tsx` (an empty Queue screen), second tab after Library. The tab list now lives in `src/constants/tabs.ts` (`TABS`, `TabName`, `tabForRoute`); `pill-tab-bar.tsx` and `app-tabs.tsx` read from it, and tab icons are a `Record<TabName, …>` so a new tab can't miss one. Test `constants/tabs.test.ts` (1).
  - Removed the template `.web` files (`app-tabs.web.tsx`, `animated-icon.web.tsx`, `use-color-scheme.web.ts`) and the web-only `animated-icon.module.css`; web now uses the same files as Android. Also removed the unused template components `external-link.tsx`, `web-badge.tsx`, `hint-row.tsx` and `ui/collapsible.tsx`.
  - Library opens on Songs sorted by Name (user, `src/app/index.tsx`). `app/library.test.tsx` and `app/library-switching.test.tsx` now start from Songs and switch to Playlists.
- Verified: `npm test` 219 passed. `npx tsc --noEmit` and `npx expo lint` are clean for the first time (both template errors were in the removed `.web` files).
- Not done / known issues: the Queue tab has no icon yet (`queue: null` in `ICON_SHAPES`) and its screen is empty. Four tabs make the bar wider than 225 dp; not seen on the phone. `npx expo export --platform web` fails: expo-sqlite's web worker imports `wa-sqlite.wasm`, which Metro can't resolve without a `metro.config.js` adding `wasm` to asset extensions (broken since the database was added on 2026-11-20, not by removing the `.web` files). `expo-web-browser` is no longer imported anywhere (only `external-link.tsx` used it); removing the dependency needs the user's OK. Nothing here is checked on the phone. Whether the PlayerInfo crash is gone can only be seen there, and it was never reproduced on purpose. If a song's file can't be loaded natively, the native track count never matches the queue and the mini player would stop following the position. `setShuffle` still removes and re-adds one by one and reads `playlist.currentIndex` right after, which may be stale on Android. Pressing a tab and then the old tab before the first switch lands ends on the first tab pressed. Tapping a Recently played song that is no longer in the library does nothing.
- Next: on the phone, check the pill moves at once with no grey before it, a Recently played song queues the library, and the crash no longer appears. Then the rest of the queue or Now playing.
- Blocked on: the rest of the queue plan (`OPEN-QUESTIONS.md`).

## 2026-11-20 · Floating bars, and the queue left for planning

- Done: Library content scrolls under the mini player and pill tab bar (`useBottomBarSpace()` in `src/components/screen.tsx`, list end padding in `src/app/index.tsx`). Both bars have a 1 px `Palette.outline` (`#8197b3`) border; the sliding pill is offset by the border width (`src/components/pill-tab-bar.tsx`).
- Verified: `npm test` 209 passed; type-check and lint show only the template errors. Not yet seen on the phone: check the pill still lines up with the active tab after the border.
- Not done / known issues — the queue needs a plan from the user before more work (do not build on it without one):
  - How it works now (`src/controllers/player.tsx`): the native `expo-audio` playlist plays; a JS `queue` mirrors it with song details, `list` keeps the original sort order for unshuffling, `index` follows the native status and is read back directly after a reorder. `play(songs, start)` does `clear()`, one `add()` per song, `skipTo(start)`; `playSong(id)` (Recently played song tiles) plays a one-song queue; `setShuffle` removes all but the current song one by one, then re-adds; repeat sets the native `loop`.
  - Error seen occasionally on the phone: `java.lang.IllegalStateException: Invalid PlayerInfo update, old index: 0 (count=1), new index = 11`. Raised by a Media3 controller (notification, lock screen, Bluetooth) when it is told about index 11 while it still thinks the queue has 1 song. Likely trigger: going from a one-song queue (Recently played tile) to a long list, because `play()` sends a burst of single-song changes before `skipTo`. Unconfirmed. Idea not built: add the chosen song first and play it, append the songs after it, then insert earlier songs at the front one by one, so every step is a valid small change.
  - Other gaps: one native call per song in `play()` and `setShuffle()`; queue is not saved across restarts; no play next, add to queue, reorder or remove; the queue does not follow library changes (removed folders or files stay queued); what a Recently played tile should queue (just that song, or more) is undecided.
- Next: the user plans the queue (including Recently played). Otherwise the Now playing screen.
- Blocked on: the user's queue plan.

## 2026-11-20 · Playback, mini player and pressed feedback

- Done: albums merge by title with artists from their songs (migration 2, `src/models/albums.ts`). `src/controllers/player.tsx`: `PlayerProvider`/`usePlayer` on `expo-audio`'s native playlist (play a list from a song, `playSong(id)`, toggle, next, previous, shuffle, repeat off/all/one, lock-screen metadata, background playback, each started song recorded in Recently played). `src/components/mini-player.tsx` above the pill tab bar on tab screens (artwork, title, artist, previous, play/pause, next, progress line); screens add room for it. Tapping a song in Songs plays that list in its sort; Recently played song tiles play that song, playlist and album tiles do nothing yet. `src/components/touchable.tsx` gives every touchable a pressed colour by tone; tabs do it through their own pressed state; Recently played tiles shrink 2 px per edge instead. No notification permission is requested (media notifications are exempt). Shared fake `expo-audio` in `jest/fake-audio.ts`.
- Verified: `npm test` 205 passed; type-check and lint show only the template errors; `npx expo export --platform android` bundles. On the phone the user saw the player in the notification area.
- Not done / known issues: pressed colours (except tabs) and the tile shrink are only checkable on the phone. Tapping the mini player does nothing until Now playing exists. Shuffle and repeat have no controls yet (Now playing). Playlist, album and artist rows and tiles have no screens yet.
- Next: the Now playing screen.
- Blocked on: nothing.

## 2026-11-20 · Library refresh after a scan

- Done: `libraryChanged()` in `src/controllers/library.ts` makes every mounted `useLibrary` reload; `src/controllers/local-folders.ts` calls it when a scan or removal finishes. Leaving Local folders mid-scan had shown a Library snapshot without the songs and tags saved afterwards. Separately, `readTags` (`src/models/audio-tags.ts`) now reads the whole file (up to 64 MB) when the first 256 KB doesn't parse, for tags with large cover art.
- Verified: `npm test` 181 passed. Lint and type-check show only the known template errors. On the phone, a `[tags]` log showed tags are read from scanned files (untagged `ezmp3.cc` files return none), and artists and albums appeared after a cold restart.
- Not done / known issues: the refresh fix itself is not yet checked on the phone. None of the phone's files needed the whole-file read.
- Next: check on the phone that Library updates when a scan finishes, then the mini player and playback.
- Blocked on: nothing.

## 2026-11-20 · Code review fixes

- Done (one commit each, with a test that fails on the old code): `folderName` no longer throws on a stray `%` (`src/models/scan-paths.ts`); saving or removing a folder reports failures (`src/controllers/local-folders.ts`); a folder inside or around one already added is refused with a message (`isInside`); `findAudioFiles` is async and yields before each folder so "Scanning…" shows (`src/models/audio-files.ts`); `inTransaction` keeps the original error when ROLLBACK fails (`src/models/db.ts`); Library loads once on open instead of twice (`src/app/index.tsx`); artists and albums with no songs are deleted after a sync or folder removal, which also drops their plays (`removeEmptyAlbumsAndArtists` in `src/models/albums.ts`); Local folders sends Android back to Profile, clears its status when left, and has no tab bar padding (`Screen` `withTabBar`).
- Not changed: an empty `eyebrow` renders nothing (React skips `''`), so no bug. Android already keeps folder access after restart (`FilePickerContract.kt` takes a persistable grant); iOS would lose it (no bookmark), but iOS isn't built.
- Verified: `npm test` 178 passed. `npx expo lint` shows only the template's color-scheme error (needed `npm install`, ESLint was missing from `node_modules`). `npx tsc --noEmit` shows 8 errors, all stale typed routes in `.expo` (one more `router.navigate('/profile')`).
- Not done / known issues: none of this is checked on the phone. The walk still blocks while one large folder is listed. `debug-tags` still pads for a tab bar.
- Next: try the scanner on the phone, then the mini player and playback.
- Blocked on: nothing.

## 2026-11-20 · Library loading skeleton and list window (no cache)

- Done: `src/components/library-skeleton.tsx` (six placeholder rows in the list row's shape, announced once as "Loading your library"), shown by `src/app/index.tsx` whenever the chosen filter and sort haven't loaded yet. Filter switches are optimistic: the chip and the skeleton change at once (the user found the skeleton never appeared when the previous list stayed until the new one arrived). `useLibrary` returns Recently played separately (`recent`, from the latest load) so it stays put while the list loads; returning to the tab keeps the current list while it reloads. A per-filter in-memory cache was built, then removed at the user's request to compare: the user still saw a short delay switching back to a filter with the cache, also with `--no-dev --minify`, so the delay looks like drawing, not loading. The Library `FlatList` now draws 12 rows first, 12 per batch, and keeps 7 screens of rows instead of the default 21, with off-screen rows detached on Android. Tests: `library-skeleton.test.tsx` (2), 3 loading tests in `controllers/library.test.tsx`, 3 switching tests in `app/library-switching.test.tsx`, and in `app/library.test.tsx` 300 songs draw only the first 12 rows at once (the smaller window itself can't be checked in Jest).
- Verified: `npm test` 156 passed. `npx tsc --noEmit` and `npx expo lint` show only the known template errors. `npx expo export --platform android` bundles with no errors. On the phone the user found switching much more instantaneous without the cache than with it, so the cache stays out.
- Not done / known issues: the cache could come back later if loads get slow; the cached version is in this session's history (results per filter and sort in React state, seeded from a per-database map, unchanged reloads kept so the list isn't redrawn). If drawing is still slow, next is keeping each visited filter's list mounted and measuring with React's Profiler. Thousands of songs would need paging.
- Next: the mini player and playback.
- Blocked on: nothing.

## 2026-11-20 · Library filter switch flash

- Done: switching filters (e.g. an empty Playlists to Songs) briefly showed "No songs yet" before the songs loaded, because the empty message followed the chip while the list still held the previous result. `loadLibrary` now labels each result with its filter (`LibraryData.filter`), and `src/app/index.tsx` takes the "Your …" heading and the empty message from the result, so the previous result stays on screen until the new one arrives. Regression test `src/__tests__/app/library-switching.test.tsx` (fails on the old code); `controllers/library.test.tsx` checks the label.
- Verified: `npm test` 148 passed. `npx tsc --noEmit` and `npx expo lint` show only the known template errors. User confirmed on the phone that adding a folder works.
- Not done / known issues: the fix itself is not yet checked on the phone.
- Next: the mini player and playback.
- Blocked on: nothing.

## 2026-11-20 · Local folder scanner

- Done (one commit each):
  - `src/models/scan-paths.ts`: `addScanPath` (find or create by address), `listScanPaths` (with song counts), `removeScanPath` (its songs go too), `folderName` (readable name from a folder address).
  - `src/controllers/folder-sync.ts` `syncScanPath`: adds a folder's new audio files with tags, artists and albums (named after the file when untagged), deletes songs whose files are gone, skips files already in the library, counts unreadable files instead of stopping.
  - `src/models/audio-files.ts` `findAudioFiles`: mp3, m4a, aac, flac, ogg, opus and wav in a folder and its subfolders, skipping hidden entries, at most 12 folders deep. Holds the `AudioFile` type.
  - `src/controllers/local-folders.ts` (`useLocalFolders`, `scanSummary`) and `src/app/local-folders.tsx`: the Local folders screen, opened from a "Local folders" link on Profile. Add a folder with the system folder picker (no storage permission; the picker grants lasting read access to that folder only), scan a folder again, or remove it after a confirmation that says its songs leave the library, playlists and Recently played while the files stay. A spoken status line reports results ("Added 12 songs from Music."), unreadable folders and picker failures; cancelling the picker is silent.
  - Tests: `scan-paths.test.ts` (7), `folder-sync.test.ts` (6), `audio-files.test.ts` (4), `app/local-folders.test.tsx` (9, the real screen on real SQLite with the picker, file system and tag reader mocked).
- Verified: `npm test` 147 passed. `npx tsc --noEmit` and `npx expo lint` show only the known template errors. `npx expo export --platform android` bundles with no errors.
- Not done / known issues: not run on the phone, so the folder picker, persistent folder access and `Directory.list()` on real Android storage are unproven; the picker-cancel error code (`ERR_PICKER_CANCELLED`) is inferred from the native exception name, with a message fallback. Listing runs on the JS thread, so a very large folder may pause the app while it is walked. Removing a folder doesn't release Android's lasting access grant. Picking a folder and also one inside it gives different file addresses, so the same file could be added twice. Tag reading still covers title, artist and album only (no duration, artwork or album artist). Scans only happen when asked; nothing rescans on app start.
- Next: try the scanner on the phone (add the Music folder, then check Library), then the mini player and playback.
- Blocked on: nothing.

## 2026-11-20 · Library shows real data

- Done (one commit each; the user lifted the one-component-per-run and ask-before-commit rules until further notice):
  - `src/models/plays.ts`: `recordPlay` and `listRecentlyPlayed` (up to 10 distinct songs, playlists or albums at their latest play, with names, artists and artwork).
  - `src/models/albums.ts` `listAlbums`, `src/models/artists.ts` `listArtists`: only albums and artists with stored songs, with song counts and the four sorts.
  - `src/controllers/library.ts`: `loadLibrary` (filter and sort → display rows with title, subtitle and artwork, plus Recently played) and `useLibrary` (loads from the app database, reloads on change or on demand, reports errors, ignores stale results).
  - `src/components/artwork.tsx` (image or the design's slate-and-cream placeholder, round for artists, hidden from screen readers), `library-row.tsx` (artwork, one-line title and subtitle, read as one item, a button only when it can open something), `recently-played.tsx` (heading over a sideways row of square tiles, three visible, hidden when empty).
  - `src/app/index.tsx`: Library lists the chosen filter under a "Your …" heading with Recently played above, sorted by the sort menu, reloads when the tab is focused, and shows an empty message per filter or an error with "Try again".
  - Tests: `plays.test.ts` (6), `library-lists.test.ts` (6), `controllers/library.test.tsx` (8), `artwork.test.tsx` (3), `library-row.test.tsx` (4), `recently-played.test.tsx` (3), `app/library.test.tsx` (5, the real screen on real SQLite through expo-router's test router).
- Verified: `npm test` 121 passed. `npx tsc --noEmit` and `npx expo lint` show only the known template errors. `npx expo export --platform android` bundles with no errors.
- Not done / known issues: not checked on the phone; the phone's library is empty until downloads or the folder scanner exist, so only the empty state will show there. Rows and tiles don't open anything (no detail screens yet); the design's "More options" button is left out until it has actions. The song subtitle uses the 500-weight meta style where the design draws 400. No paging for very large libraries. The mini player is not built.
- Next: the local folder scanner (pick a folder, read tags, store songs with artists and albums), so the Library has something to show on the phone.
- Blocked on: nothing.

## 2026-11-20 · Playlists model

- Done: `src/models/playlists.ts`: `createPlaylist` (tidied name, refuses a blank one), `addSongsToPlaylist` (appends in the order given, all or nothing in one transaction, bumps `updated_at`), `listPlaylists` (with song count; sorted by name, recently played, recently added; the artist sort falls back to name) and `listPlaylistSongs` (songs in playlist order). `src/models/db.ts` gains `inTransaction`, now also used by `migrate`. `SongSort` is renamed `LibrarySort` and lives in `src/models/sort-key.ts`. `src/models/songs.ts` exports `SONG_ROWS`, the shared song select used by both song lists. Test `src/__tests__/models/playlists.test.ts` (9 tests on real SQLite).
- Verified: `npm test` 86 passed. `npx tsc --noEmit` and `npx expo lint` show only the known template errors. `npx expo export --platform android` bundles with no errors.
- Not done / known issues: nothing calls these yet. Removing, reordering and renaming playlist songs aren't built. Deleted songs leave gaps in `position`; order is still correct.
- Next: play history (record a play, list "Recently played" up to 10), one component with its test.
- Blocked on: nothing.

## 2026-11-20 · Artists and albums models

- Done: `src/models/artists.ts` (`findOrCreateArtist`) and `src/models/albums.ts` (`findOrCreateAlbum`): take a name or title from tags or a download and return the row's id, creating it only the first time (matched by sort key; albums per artist, including no artist). A YouTube channel or browse id is matched first and filled in on rows first seen from tags; album artwork is filled in only when missing. Blank names return no artist or album. Inserts use `ON CONFLICT DO NOTHING` so concurrent scans can't create duplicates. `src/models/sort-key.ts` gains `tidyName` (trim, collapse spaces), shared by both. Test `src/__tests__/models/artists-albums.test.ts` (10 tests on real SQLite).
- Verified: `npm test` 77 passed. `npx tsc --noEmit` and `npx expo lint` show only the known template errors. `npx expo export --platform android` bundles with no errors.
- Not done / known issues: nothing calls these yet. The tag reader only returns title, artist and album, so an album's artist is the song's artist; compilations with different track artists will split into one album per artist until `albumartist` is read. The first spelling of an artist or album name seen is the one shown. Albums and Artists lists for the Library filters are not built.
- Next: playlists model (create, add songs in order, list), one component with its test.
- Blocked on: nothing.

## 2026-11-20 · Songs model

- Done: `src/models/db.ts` holds the `Db` interface (exec, get first, get all, run, always with a parameter list) that `expo-sqlite` and the Jest helper both satisfy; `migrations.ts` and `jest/node-sqlite.ts` use it. `src/models/sort-key.ts` (`sortKey`: trim, collapse spaces, lowercase). `src/models/songs.ts`: `addSong` stores a downloaded song (video id, quality) or a scanned file (scan folder) with its sort key and `added_at` (now by default); `listSongs` returns songs with artist and album names, sorted by name, artist (no-artist songs last), recently played (latest solo play first, never-played last by name) or recently added (newest first). Each sort is a fixed `ORDER BY`; all values are bound parameters. Test `src/__tests__/models/songs.test.ts` (9 tests on real SQLite).
- Verified: `npm test` 67 passed. `npx tsc --noEmit` and `npx expo lint` show only the known template errors. `npx expo export --platform android` bundles with no errors.
- Not done / known issues: nothing calls the model yet; the Library screen still shows no songs. "Recently played" for songs only counts plays of a song on its own, since starting a playlist or album records the playlist or album (decision of 2026-11-20); songs heard inside a playlist won't move up in this sort. No paging yet; fine for now, needed for large libraries.
- Next: albums and artists (find-or-create by name for scanned tags and downloads), one component with its test.
- Blocked on: nothing.

## 2026-11-20 · Library database setup

- Done: designed the Library database with the user (ERD artifact "Musika Library Database", revision 3, approved; answers in `DECISIONS.md`). `src/models/migrations.ts`: migration 1 creates the 7 tables with foreign keys, CHECK rules and sorting indexes; `migrate()` turns foreign keys on, runs each pending migration in a transaction and records it in `PRAGMA user_version`. `src/app/_layout.tsx` opens `musika.db` with `SQLiteProvider` and runs `migrate` before the app renders. Test helper `jest/node-sqlite.ts` (Node's built-in SQLite behind the same `Db` interface) with types in `jest/node-sqlite-types.d.ts`. Test `src/__tests__/models/migrations.test.ts` (12 tests on real SQLite: tables and version, re-run is a no-op, failed migration rolls back, cascades on deleting songs, scan folders and artists, song CHECK rules, unique files, foreign keys, unique album per artist, plays point at exactly one thing).
- Verified: `npm test` 58 passed. `npx tsc --noEmit` and `npx expo lint` show only the known template errors. `npx expo export --platform android` bundles with no errors.
- Not done / known issues: not run on the phone, so `SQLiteProvider` opening `musika.db` and running the migration there is unproven. If the migration fails on the phone the app shows the error and does not start (the provider's default); there is no friendlier error screen yet. Nothing reads or writes the tables yet.
- Next: the songs model (add a song, list songs with the four sorts), one component with its test.
- Blocked on: nothing.

## 2026-11-20 · Library sort button and menu

- Done: `src/components/sort-button.tsx` (`SortButton`: the design's 44×44 sort button; screen readers hear "Sort" plus the current sort; opens a bottom-sheet menu designed by the agent: "Sort by" header, one radio row per option with a cream check on the current one; picking an option or tapping outside or pressing back closes it). `src/components/screen.tsx` lays the eyebrow and title out in a header row with an optional `action` on the right. `src/app/index.tsx` puts the sort button beside the title with Name, Artist, Recently played, Recently added (default Recently added). Sorting doesn't change anything yet: there is no list to sort. Tests: `sort-button.test.tsx` (4), one new `Screen` test for the action; the padding test now reads the screen container through its content.
- Verified: `npm test` 46 passed. `npx tsc --noEmit` and `npx expo lint` show only the known template errors. `npx expo export --platform android` bundles with no errors.
- Not done / known issues: not checked on the phone. The menu's look is the agent's and needs the user's review. The menu fades in rather than sliding up. "Recently played", the list below the chips and the mini player are not built, and there is no data layer for them yet.
- Next: the SQLite models the Library list needs (songs, playlists, albums, artists, play history), designed before coding.
- Blocked on: nothing.

## 2026-11-20 · Library filter chips and greeting

- Done: `src/components/filter-chips.tsx` (`FilterChips`, a single-select row for any string options; screen readers hear a named radio group of radios with checked state; 44 dp tall, 14 radius, surface or cream from the design). The row scrolls sideways with no scrollbar (the user's choice) so chips stay reachable at large font sizes, and an optional `bleed` lets it scroll to the screen edge while lining up with the title at rest. `src/components/screen.tsx` exports `SCREEN_GUTTER` (20 dp side padding) and takes an optional `eyebrow` line above the title. `src/controllers/greeting.ts` returns Good morning (05:00–11:59), Good afternoon (12:00–17:59) or Good evening. `src/app/index.tsx` shows the greeting above "Library" and the chips (Songs, Playlists, Albums, Artists, chosen by the user; Playlists selected) bleeding to the screen edge. The chips don't filter anything yet. Logged four Library questions in `OPEN-QUESTIONS.md`; the user answered them and they are now in `DECISIONS.md`. Tests: `filter-chips.test.tsx` (4), `controllers/greeting.test.ts` (7 hour boundaries), one new `Screen` test for the greeting line.
- Verified: `npm test` 41 passed. `npx tsc --noEmit` and `npx expo lint` show only the known template errors. `npx expo export --platform android` bundles with no errors.
- Not done / known issues: not checked on the phone. The greeting is worked out when Library renders, so it won't change if the app stays open past a boundary. The sort button, "Recently played", the list below the chips and the mini player are not built.
- Next: the sort button and its sort menu (name, artist, recently played, recently added).
- Blocked on: nothing.

## 2026-11-20 · Tab bar review fixes

- Done: fixed all 9 findings from a code review of the tab bar work. `src/components/app-tabs.tsx`: pressing a tab now emits `tabPress` (screens can block it or react to a re-press) and only navigates when the tab isn't already open; `TAB_FOR_ROUTE` is a plain typed object. `src/components/pill-tab-bar.tsx`: tabs slide with the pill's easing; the bar uses `minWidth: 225` so it grows with large font scale; exports `TAB_BAR_GAP` and `TAB_BAR_CLEARANCE`. New `src/components/screen.tsx` (title header, top safe-area padding, bottom padding clear of the floating bar) used by `index.tsx`, `search.tsx`, `profile.tsx`. `src/app/debug-tags.tsx`: "Back to Profile" button, and release builds redirect to Library. `src/components/app-tabs.web.tsx`: tabs are Library, Search, Profile. Tests added for tabPress, the back button, the release redirect, the bar's min width and `Screen`.
- Verified: `npm test` 29 passed. `npx tsc --noEmit` and `npx expo lint` show only the known template errors. `npx expo export --platform web` builds.
- Not done / known issues: not checked on the phone. The easing change can't be unit-tested (the Reanimated mock drops animation config). Web tabs not opened in a browser. Android hardware back on the debug screen still goes to Library, not Profile.
- Next: check the tab bar on the phone, then build the Library screen.
- Blocked on: nothing.

## 2026-11-20 · Sliding pill in the tab bar

- Done: `src/components/pill-tab-bar.tsx` draws the cream pill as one Reanimated view behind the tabs. Every tab listens to `onLayout`; when the active tab's frame arrives the pill is placed there on first layout and slides there with `withTiming` (240 ms, ease-out cubic) afterwards. Fixed a bug the user saw on the phone where the pill stopped following after 2–3 switches: only the active tab had `onLayout`, and React Native skips a layout event whose frame equals the last one it sent, so a tab returning to its earlier active frame sent nothing. Regression test added (every tab has a layout listener; fails on the old code). The user saw a brief white flash when switching tabs: `src/app/_layout.tsx` used the light `DefaultTheme` when the phone is in light mode, so the navigator's own near-white background could show for a frame. The navigation theme is now always `DarkTheme` with the design colours (background, card, text, border, primary). That alone did not stop it (the user still saw it on every switch). Second fix: the tabs navigator detaches the old screen and attaches the new one, and on Android there can be a frame where neither is attached, so the white Android window background showed through. `_layout.tsx` now wraps everything in a root `View` painted `Palette.background`. No unit test: a one-frame flash can't be caught in Jest. Tabs use `LinearTransition` so they glide as the active tab widens, and the label fades in. Each tab (new `Tab` sub-component) stacks a light and a dark copy of its icon and crossfades them over the same 240 ms, so colours change as the pill arrives. Added `jest/setup.js` (Worklets and Reanimated official mocks, plus a mock of Reanimated's startup module) and `setupFiles` in `jest.config.js`.
- Verified: `npm test` 22 passed. `npx tsc --noEmit` 1 error, the known one in template `app-tabs.web.tsx`. `npx expo lint` 1 error, the known one in template `use-color-scheme.web.ts`. `npx expo export --platform android` bundles with no errors. The user saw the slide on the phone before the fix.
- Verified on phone: the user confirmed the white flash is gone after the root `View` fix, and that the pill follows every switch.
- Not done / known issues: `app.json` still has `"userInterfaceStyle": "automatic"` (system bars and native views can follow light mode); changing it to `"dark"` is build config and needs a new EAS build, so it was not done. The slide is not unit-tested (the Reanimated mock resets shared values every render). The icon size still switches instantly (22 to 20) and the old tab's label disappears at once rather than fading out.
- Next: build the Library screen.
- Blocked on: nothing.

## 2026-11-20 · Pill tab bar wired into the layout

- Done: `src/components/app-tabs.tsx` now uses expo-router's JS `Tabs` (`expo-router/tabs`) with `PillTabBar` as its `tabBar`, centered 24 px above the bottom safe-area inset, scenes on the page background. Routes: `index` (Library, placeholder), new `search.tsx` and `profile.tsx` (placeholders), `debug-tags`. The bar hides on routes that are not tabs. Profile shows a dev-only "Tags (debug)" link. Deleted the template `src/app/explore.tsx`; the template `app-tabs.web.tsx` now links Search instead. Test `src/__tests__/components/app-tabs.test.tsx` (3 tests with `renderRouter`: opens on Library, pressing a tab navigates, bar hidden on the debug screen). Added `standard-navigation` (an ESM dependency of expo-router's tabs) to Jest's transform list in `jest.config.js`.
- Verified: `npm test` 21 passed. `npx tsc --noEmit` 1 error, the known one in template `app-tabs.web.tsx`. `npx expo lint` 1 error, the known one in template `use-color-scheme.web.ts`. `npx expo export --platform android` bundles with no errors.
- Not done / known issues: not checked on the phone. Screens are placeholders with only a title and no bottom padding for the bar yet. The tab icon PNGs in `assets/images/tabIcons/` and the rest of the template (`theme.ts`, themed components, `.web` files) are unused or template-only and wait for a cleanup.
- Next: check the tab bar on the phone in the development build, then build the Library screen.
- Blocked on: nothing.

## 2026-11-20 · Floating pill tab bar and ESLint

- Done: `src/components/pill-tab-bar.tsx` (`PillTabBar`, controlled by `active` and `onSelect`; Library, Search, Profile; inline SVG icons; the active tab is a cream pill with its label). Sizes from the design's Library artboard (300×64 pill, 48×48 tabs). Test `src/__tests__/components/pill-tab-bar.test.tsx` (3 tests: order and screen-reader names, selected state and label, press reports the tab). Set up ESLint with `npx expo lint`: dev dependencies `eslint` ^9 and `eslint-config-expo` ~58.0.4, new `eslint.config.js`. Ran `npm install` on this machine (node_modules was missing).
- Verified: `npm test` 18 passed. `npx tsc --noEmit` 3 errors, all in template files (`animated-icon.web.tsx`, `app-tabs.web.tsx`, `constants/theme.ts`). `npx expo lint` 1 error, in template file `use-color-scheme.web.ts` (setState in an effect).
- Not done / known issues: the tab bar is not wired into the layout yet; `app-tabs.tsx` still uses `NativeTabs` with the template's Home and Explore routes. Not checked on the phone. Positioning (24 px above the bottom plus safe-area inset, centered) belongs to the wiring step. `npm audit` reports 22 moderate issues. eslint 9.39.5 is marked deprecated upstream but is what `eslint-config-expo` 58 asks for.
- Next: wire `PillTabBar` into the layout with Library, Search and Profile routes, replacing the template tabs.
- Blocked on: nothing.

## 2026-11-20 · Design tokens and fonts

- Done: `src/constants/design.ts` with colors, type styles, radii, spacing, minimum touch target, and `useDesignFonts()` loading Inter 400/500/600 and Montserrat 700/800 (imported per weight). `src/app/_layout.tsx` waits for fonts before rendering, keeping the splash screen up. Test `src/__tests__/constants/design.test.ts` checks WCAG AA contrast for every text/background pair in use and that every type style uses a loaded font.
- Verified: `npm test` 15 passed. `npx tsc --noEmit` only the known `app-tabs.web.tsx` template error. `npx expo export --platform android` bundles only the 5 font files used.
- Not done / known issues: no screen uses the tokens yet. Not checked on the phone. Android development build with the new native dependencies still running on EAS.
- Next: the custom floating pill tab bar from the design, one component with its test.
- Blocked on: nothing.

## 2026-11-19 · Native dependencies for the UI

- Done: added `react-native-svg` 15.16.0, `expo-sqlite`, `expo-audio`, `expo-asset` (required by `expo-audio`), `expo-network`, `@expo-google-fonts/montserrat`, `@expo-google-fonts/inter`. Configured the `expo-audio` plugin in `app.json` (background playback on, microphone off). Started a new Android development build on EAS.
- Verified: `npx expo-doctor` 20/20. Android permissions include background media playback and no `RECORD_AUDIO`. `npm test` 8 passed.
- Not done / known issues: build not yet installed on the phone. Undesigned screens (Profile, Playlist detail, Now playing's Queue and "This phone" tabs) wait for the user's direction.
- Next: theme tokens and fonts from the design, one component with its test.
- Blocked on: nothing.

## 2026-11-19 · Tag reader debug screen

- Done: `src/app/debug-tags.tsx` (pick an audio file with the system picker, show its title, artist and album via `readTags`, or the error). Shown as a "Tags (debug)" tab in development builds only (`src/components/app-tabs.tsx`). Test in `src/__tests__/app/debug-tags.test.tsx` (3 tests). Added dev dependencies `@testing-library/react-native`, `test-renderer`, `@babel/plugin-transform-unicode-sets-regex`. Jest maps `.css` imports to `jest/empty-module.js`. Fixed two Hermes compile errors from `file-type`: regex `v` flag (Babel plugin) and a variable `import()` (local plugin `babel/reject-runtime-imports.js`, 2 tests). First Android development build finished on EAS.
- Verified: `npm test` 8 passed. `npx tsc --noEmit` shows only 1 known template-file error (`app-tabs.web.tsx`). `npx expo export --platform android` produces a Hermes bundle with no errors.
- Verified on phone: the user picked a real file in the development build and saw its title, artist and album.
- Not done / known issues: tested by the user with one file; which formats were covered was not reported. Some songs have incomplete or wrong tags in the files themselves. The dev-only tab has no icon.
- Next: the local folder scanner (`scan_paths` table and scanning a picked folder), as one component with its test.
- Blocked on: nothing.

## 2026-11-19 · Android development build

- Done: added `expo-dev-client`. Set `com.seodowa.musika` in `app.json` and linked the EAS project `@seodowa/musika` (project ID and owner added to `app.json` by `eas init`). Added `eas.json` with a `development` profile (dev client, internal distribution, APK). EAS generated and stores the Android signing key. Started the first cloud build. Updated the build command in `AGENTS.md`.
- Verified: `npx expo-doctor` 20/20 checks passed. Build upload succeeded.
- Not done / known issues: the first cloud build had not finished at commit time. Not yet installed on a phone.
- Next: a debug screen that runs `readTags` on real files, then test it on a phone with the development build.
- Blocked on: nothing.

## 2026-11-19 · Local file tag reader

- Done: `src/models/audio-tags.ts` (`readTags` reads the first 256 KB of a file with `expo-file-system` and parses title, artist and album with `music-metadata`, returning no tags when parsing fails; `parseTags` parses bytes). `src/models/audio-tags.test.ts` (3 tests on a hand-built ID3v2.3 tag). Added `jest.config.js`, `babel.config.js`, `npm test` script. New dependencies: `expo-file-system`, `music-metadata`, dev `jest`, `jest-expo`, `@types/jest`, `@babel/plugin-transform-dynamic-import`. Updated test commands in `AGENTS.md`.
- Verified: `npm test` 3 passed. `npx tsc --noEmit` shows only the 3 known template-file errors.
- Not done / known issues: not yet run on a phone, so `music-metadata` under Metro and Hermes is still unproven. Tested only with an mp3 tag, not flac or m4a. `npx expo lint` not run (installs ESLint on first use). `npx expo install` fails with an `--allow-scripts` npm error, so packages were installed with `npm install` at SDK-matched versions. `npm audit` reports 3 moderate issues inside `expo` (via `minimatch`).
- Next: run `readTags` on a phone in a development build against real mp3, flac and m4a files.
- Blocked on: nothing.

## 2026-11-19 · Project setup and backend skeleton

- Done: filled `AGENTS.md` placeholders (project, stack, commands, generated paths, branch rule). Added `DECISIONS.md`, `OPEN-QUESTIONS.md`, this file. Scaffolded `backend/` (`pyproject.toml`, `.python-version` 3.12, `app/main.py` with `GET /health` and API docs disabled, `tests/test_health.py`, `.env.example`, `.gitignore`).
- Verified: `cd backend && uv run pytest` 2 passed. `uv run ruff check` and `uv run ruff format --check` clean.
- Not done / known issues: `npx tsc --noEmit` fails with 3 errors, all in Expo template files (`animated-icon.web.tsx`, `app-tabs.web.tsx`, `constants/theme.ts`) that the planned UI replaces. `npx expo lint` not run because it installs ESLint on first use. App test runner (`jest-expo`) not added yet.
- Next: add `jest-expo` and the first app component with its test: a device check that `music-metadata` parses tags under Metro and Hermes.
- Blocked on: nothing.
