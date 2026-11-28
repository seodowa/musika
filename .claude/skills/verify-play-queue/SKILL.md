---
name: verify-play-queue
description: Model-check Musika's play queue with TLA+. Use when a change touches the queue handlers in src/controllers/player.tsx (play, setShuffle, playNext, addToQueue, removeFromQueue, moveInQueue, skip, jumpTo, fillInFrames, queueAround, the index sync or the saveQueuePlace effect) or the queue writes in src/models/queue.ts. It checks that the native playlist, React state and SQLite keep the same songs in the same order, and that no queue edit removes the playing track.
---

# Verify the play queue

The queue lives in three places: React state in `usePlayerState` (`queue`, `list`, `index`), the native expo-audio playlist, and SQLite (`queue_items`, `queue_state`). Every handler updates all three. The playlist fills over several frames, status events reach React later, and database writes run one by one through the `save` chain. A wrong order between these loses songs, duplicates them, or saves the wrong current song.

`formal/play-queue/PlayQueue.tla` models this. TLC tries every order of taps, frames, status events, writes and track ends, within the bounds below.

## Properties

- **CopiesAgree.** Once every frame, write and status event has landed, the native playlist equals `queue`, the native current track equals `index`, SQLite's order equals `queue`, its list order equals `list`, and its current item is `queue[index]`. Harm if broken: the phone plays one song while the app shows or saves another, or the queue loses or repeats songs.
- **PlayingTrackKept.** No queue edit (Play next, Remove, drag, or shuffle's rebuild) removes the track the phone is playing at that moment. Harm if broken: playback jumps or restarts in the middle of a song.

## Run

```
formal/check.sh                     # regression checks, must print PASS twice (about 1.5 min)
formal/check.sh PlayQueueRaces      # findings check, FAILs on the known findings below
```

The script downloads `tla2tools.jar` v1.7.4 into `formal/.tools/` (git-ignored) and checks its SHA-256. It needs Java 11 or newer. The full TLC output for each config goes to `formal/.tools/<config>.out`.

| Config | Races | FillBatch | Meaning |
| --- | --- | --- | --- |
| `PlayQueue.cfg` | FALSE | 1 | A queue over 20 songs, filled over several frames. |
| `PlayQueueOneFrame.cfg` | FALSE | 20 | The real batch size: the modelled queues fill in one frame. |
| `PlayQueueRaces.cfg` | TRUE | 1 | Status events may arrive late and merge, and a track may end while the playlist fills. |

With `Races = FALSE`, React always reads the playlist's latest status, and no track ends while a fill runs. The two regression configs show that the index arithmetic in each handler and in each SQLite write is right when nothing races. `PlayQueueRaces` adds the timing the phone really has.

Bounds: songs `a`, `b`, `c`, and at most 3 events (taps or track ends) after the first. Status deliveries, frames, renders and writes are not counted. A run with 4 events found no error in 56 million states, then ran out of disk after 13 minutes. Treat it as unfinished.

## Reading a result

Read every TLC result with the pstack `/statechart` skill. It turns a violation into its shortest path in plain words. On a pass, it draws how the queue moves between states.

When TLC reports a violation:

1. Find the first step where the copies differ, or where `harm` becomes TRUE.
2. Find the code line that step stands for. Each action in the model is named after its handler (see the map below).
3. If the code does the same, it is a real bug. If the model does something the code does not, it is a modelling error. Fix the model, not the property.

`Error: The third argument of SubSeq must be in the domain...` means an index went out of range. The code would either throw there or quietly clamp the index. Treat it as a bug in the code or in the model, never as a pass.

## Known findings (code at the sync commit)

`PlayQueueRaces` fails on these. None is fixed. Each one needs a tap inside a gap of a few milliseconds to one frame.

1. **Merged status hides a skip (CopiesAgree).** A song starts from a list longer than 20 songs, so `fillInFrames` inserts earlier songs over several frames. Before the status for that reaches React, the user taps Previous. `skip` reads the old status, sees no room to move back, and sets no `skipFrom`. The playlist still moves back. The status events merge into one render whose `currentIndex` equals `statusIndex`, so `index` never updates. The phone plays song N-1, while the app shows and saves song N as current.
2. **Edit hits the song that just started (PlayingTrackKept).** A track ends and the playlist moves on. Before that status reaches React, the user taps Play next, Remove or a drag on the song that just started. `index` still points at the old song, so the guard `at <= index` lets the edit through. `playlist.remove(from)` then removes the playing track.
3. **Track ends before shuffle's removals (PlayingTrackKept).** `setShuffle` computes its removals from `playlist.currentIndex` and runs them on the next frame. If the track ends in that gap, the removals delete the song that just started.
4. **Old status after a new play (CopiesAgree).** `play()` renders before the new status arrives. If the previous queue's last-seen `trackCount` equals the new queue's length, the render sets `index` to the old `currentIndex`. A shuffle toggle before the next status rebuilds the order around the wrong song. The native playlist then has one song twice and another missing, and nothing repairs it. TLC first found this before the model's `Races` switch existed. With `Races = TRUE` it is the same path: Play, Play, then SetShuffle.

TLC stops at the first violation. To see a different finding, run `PlayQueueRaces.cfg` with one invariant, or bring the code and model in line on the finding already reported.

## Model to code map

| Model | Code |
| --- | --- |
| `Play` | `play` in `src/controllers/player.tsx` (also `playSong`, which calls it) |
| `SetShuffle` | `setShuffle` |
| `PlayNext` | `playNext`, including `lastNext` and the anchor rule |
| `AddToQueue` | `addToQueue` |
| `RemoveFromQueue` | `removeFromQueue` |
| `MoveInQueue` | `moveInQueue` |
| `Skip`, `JumpTo` | `skip`, `jumpTo` |
| `Frame` | one `await nextFrame()` turn of `fillInFrames`, `FILL_BATCH` steps |
| `QueueAround`, `Removals` | `queueAround`, the `removals` list in `setShuffle` |
| `Render` | the render-phase `skipFrom` and `statusIndex` sync, and the `saveQueuePlace` effect |
| `DeliverStatus` | a `useAudioPlaylistStatus` update reaching React |
| `TrackEnds` | expo-audio moving to the next track on its own |
| `ApplyWrite` | one queued `save(...)` call: `saveQueue`, `insertQueueSong`, `moveQueueItem`, `removeQueueItem`, `saveQueuePlace` in `src/models/queue.ts` |
| `NAdd`, `NInsert`, `NRemove` | `playlist.add`, `insert`, `remove`, with Media3's rules for the current track |

A handler is one synchronous JavaScript call, so it is one step. A transaction is one step, because `inTransaction` in `src/models/db.ts` runs them one at a time.

## When the code changes

1. Check whether the diff touches a covered function (see Coverage). If not, you do not need this check.
2. Change the matching action in `PlayQueue.tla` so it does what the new code does. Keep the names the code uses.
3. Run `formal/check.sh`. Both configs must PASS. Then run `formal/check.sh PlayQueueRaces`. A finding that a change fixed should disappear. A new violation is a regression until you prove otherwise.
4. Check that the check can still fail. Break the model the way a code bug would. For example, drop `list' = IF shuffle THEN list ELSE order` in `MoveInQueue`, or write `at - 1` in the `remove` write. Confirm that TLC fails, then revert the break.
5. Update the sync commit below only after you have confirmed that the model matches the code at the new commit.

## Scope and assumptions

Verified: the handlers and writes in the map, within the bounds above.

Assumed, not verified:
- expo-audio follows Media3's rules. Inserting at or before the current track moves the current index up by one. Removing an earlier track moves it down. Removing the current track keeps the index, clamped to the end. An out-of-range `remove` does nothing.
- `previous()` always moves back one track. Restart-on-seek behaviour is not modelled.
- Each tap runs on the handler from the latest render. Two taps never share one render.
- The SQL in `src/models/queue.ts` does what `ApplyWrite` says. TLC does not run SQLite.

Left out: `startPaused`, `stop`, `skipMissing` and the reload after a missing file, restoring the queue on launch (`loadQueue`), repeat modes (`loop` is always `none`), the lock-screen calls, `recordPlay`, positions in milliseconds, and the end of the last track.

## Coverage

- `src/controllers/player.tsx`: `usePlayerState`, as listed in the map.
- `src/models/queue.ts`: `saveQueue`, `insertQueueSong`, `moveQueueItem`, `removeQueueItem`, `saveQueuePlace`.
- `src/models/db.ts`: `inTransaction` (one at a time).

Sync commit: `d082fa7`. Run `git diff d082fa7 -- src/controllers/player.tsx src/models/queue.ts src/models/db.ts` to see what changed since.
