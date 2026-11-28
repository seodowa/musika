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
formal/check.sh                     # all three configs, must print PASS three times (about 2.5 min)
formal/check.sh PlayQueueRaces      # only the races config (about 45 s)
```

The script downloads `tla2tools.jar` v1.7.4 into `formal/.tools/` (git-ignored) and checks its SHA-256. It needs Java 11 or newer. The full TLC output for each config goes to `formal/.tools/<config>.out`.

| Config | Races | FillBatch | Meaning |
| --- | --- | --- | --- |
| `PlayQueue.cfg` | FALSE | 1 | A queue over 20 songs, filled over several frames. |
| `PlayQueueOneFrame.cfg` | FALSE | 20 | The real batch size: the modelled queues fill in one frame. |
| `PlayQueueRaces.cfg` | TRUE | 1 | Status events may arrive late and merge, and a track may end while the playlist fills. |

With `Races = FALSE`, React's copy of the playlist position is never behind, and no track ends while a fill runs. Those two configs show that the index arithmetic in each handler and in each SQLite write is right when nothing races. `PlayQueueRaces` adds the timing the phone really has.

Bounds: songs `a`, `b`, `c`, and at most 3 events (taps or track ends) after the first. Status deliveries, frames, renders and writes are not counted. A run with 4 events found no error in 56 million states, then ran out of disk after 13 minutes. Treat it as unfinished.

## Reading a result

Read every TLC result with the pstack `/statechart` skill. It turns a violation into its shortest path in plain words. On a pass, it draws how the queue moves between states.

When TLC reports a violation:

1. Find the first step where the copies differ, or where `harm` becomes TRUE.
2. Find the code line that step stands for. Each action in the model is named after its handler (see the map below).
3. If the code does the same, it is a real bug. If the model does something the code does not, it is a modelling error. Fix the model, not the property.

`Error: The third argument of SubSeq must be in the domain...` means an index went out of range. The code would either throw there or quietly clamp the index. Treat it as a bug in the code or in the model, never as a pass.

## Fixed findings

`PlayQueueRaces` used to fail on four races, each a tap within a few milliseconds to one frame of a track change, a fill or a new play. All four shared one premise: handlers trusted React's copy of the playlist position, and that copy lags. The fix:

- Handlers read `playlist.currentIndex` and `playlist.trackCount` directly. These getters are synchronous on Android (`runOnMain` in expo-audio's `AudioModule.kt`).
- The status listener reads the playlist again when an event lands, not the event's own values. An event emitted before a tap's own changes can land after it.
- `index` follows that copy whenever no fill runs and the counts match. `skipFrom` and `statusIndex` are gone.
- Shuffle's removals pick their target when they run, so they always spare the track playing at that time. A last `rebuild` step finds the song that survived (by file URI) and fills the new order around it.

The findings, kept as regression cases:

1. **Merged status hid a skip.** Previous before the status from a long fill reached React. The phone played song N-1 while the app showed and saved song N.
2. **An edit hit the song that had just started.** A track ended, and Play next, Remove or a drag then touched the new track before React heard of it.
3. **A track ended before shuffle's removals.** The removals, computed at the tap, deleted the song that had just started.
4. **An old status after a new play.** The old status count matched the new queue length, so `index` took the old position. A shuffle right after then left one song twice and another missing.

The jest tests under "when the player reports late" in `src/__tests__/controllers/player.test.tsx` replay each one.

TLC can't see one guard: `index` doesn't sync while `loading`. Without it, a shuffle shows and records the wrong song until its fill ends, but every copy agrees once the fill has landed. The jest assertion in "turning shuffle on shows at once" covers it.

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
| `Frame` | one `await nextFrame()` turn of `fillInFrames`, `FILL_BATCH` steps, with the `readNative` after the last |
| `QueueAround`, `Removals`, `RemoveOneAt`, `Kept` | `queueAround`, and `removeOne` and `rebuild` in `setShuffle` |
| `Render` | the render-phase `index` sync from `native`, and the `saveQueuePlace` effect |
| `DeliverStatus` | the `playlistStatusUpdate` listener calling `readNative` |
| `TrackEnds` | expo-audio moving to the next track on its own |
| `ApplyWrite` | one queued `save(...)` call: `saveQueue`, `insertQueueSong`, `moveQueueItem`, `removeQueueItem`, `saveQueuePlace` in `src/models/queue.ts` |
| `NAdd`, `NInsert`, `NRemove` | `playlist.add`, `insert`, `remove`, with Media3's rules for the current track |

A handler is one synchronous JavaScript call, so it is one step. A transaction is one step, because `inTransaction` in `src/models/db.ts` runs them one at a time.

## When the code changes

1. Check whether the diff touches a covered function (see Coverage). If not, you do not need this check.
2. Change the matching action in `PlayQueue.tla` so it does what the new code does. Keep the names the code uses.
3. Run `formal/check.sh`. All three configs must PASS. A violation is a regression until you prove otherwise.
4. Check that the check can still fail. Break the model the way a code bug would, run `formal/check.sh PlayQueueRaces`, confirm that TLC fails, then revert the break. Breaks that must fail: `RemoveFromQueue` ranging from `idx + 1` instead of `ncur + 1`, `Kept` always returning `playing`, and `RemoveOneAt` always returning `Len(p.n) - 1`.
5. Update the sync commit below only after you have confirmed that the model matches the code at the new commit.

## Scope and assumptions

Verified: the handlers and writes in the map, within the bounds above.

Assumed, not verified:
- expo-audio follows Media3's rules. Inserting at or before the current track moves the current index up by one. Removing an earlier track moves it down. Removing the current track keeps the index, clamped to the end. An out-of-range `remove` does nothing.
- `previous()` always moves back one track. Restart-on-seek behaviour is not modelled.
- Each tap runs on the handler from the latest render. Two taps never share one render.
- `playlist.currentIndex` and `trackCount` reflect a `next`, `previous`, `skipTo`, `add`, `insert` or `remove` as soon as the call returns. Media3 masks its state this way, but nobody has checked it on the phone.
- Copies of one song in the queue share a file, so the model compares the native playlist with the queue song by song.
- The SQL in `src/models/queue.ts` does what `ApplyWrite` says. TLC does not run SQLite.

Left out: `startPaused`, `stop`, `skipMissing` and the reload after a missing file, restoring the queue on launch (`loadQueue`), repeat modes (`loop` is always `none`), the lock-screen calls, `recordPlay`, positions in milliseconds, and the end of the last track.

## Coverage

- `src/controllers/player.tsx`: `usePlayerState`, as listed in the map, and `readNative`.
- `src/models/queue.ts`: `saveQueue`, `insertQueueSong`, `moveQueueItem`, `removeQueueItem`, `saveQueuePlace`.
- `src/models/db.ts`: `inTransaction` (one at a time).

Sync commit: `d082fa7`. Run `git diff d082fa7 -- src/controllers/player.tsx src/models/queue.ts src/models/db.ts` to see what changed since.
