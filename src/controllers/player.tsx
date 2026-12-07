import { useReleasingSharedObject } from 'expo';
import { createAudioPlaylist, setAudioModeAsync, useAudioPlaylistStatus, type AudioMetadata, type AudioPlaylist } from 'expo-audio';
import { useSQLiteContext } from 'expo-sqlite';
import { createContext, useCallback, useContext, useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { tell } from '@/controllers/announce';
import { songPlayed } from '@/controllers/library';
import { recordPlay } from '@/models/plays';
import { listSongs, type SongRow } from '@/models/songs';
import {
  insertQueueSong,
  loadQueue,
  moveQueueItem,
  removeQueueItem,
  saveQueue,
  saveQueuePlace,
  saveRepeat,
  type Repeat,
} from '@/models/queue';
import type { LibrarySort } from '@/models/sort-key';

export type { Repeat };
export type QueueResult = 'queued' | 'alreadyQueued' | 'busy';

const NEXT_REPEAT: Record<Repeat, Repeat> = { off: 'all', all: 'one', one: 'off' };
const LOOP_FOR: Record<Repeat, 'none' | 'all' | 'single'> = { off: 'none', all: 'all', one: 'single' };

function shuffled<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

const source = (song: SongRow) => ({ uri: song.fileUri });
const FILL_BATCH = 20;
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
const metadata = (song: SongRow): AudioMetadata => ({
  title: song.title,
  artist: song.artistName ?? undefined,
  albumTitle: song.albumTitle ?? undefined,
  artworkUrl: song.artworkPath ?? undefined,
});
const FILE_NOT_FOUND = 2005;
type Reload = { items: SongRow[]; list: SongRow[]; index: number; positionMs: number; play: boolean };
type StatusWithError = { currentIndex: number; trackCount: number; error?: { code?: number } };
type Step = () => void | Step[];

const setLoop = (playlist: AudioPlaylist, repeat: Repeat) => {
  playlist.loop = LOOP_FOR[repeat];
};
const entries = (order: SongRow[], list: SongRow[]) => {
  const rank = new Map(list.map((song, i) => [song, i]));
  return order.map((song) => ({ songId: song.id, listPosition: rank.get(song) ?? 0 }));
};

function usePlayerState() {
  const db = useSQLiteContext();
  const [shuffle, setShuffleFlag] = useState(false);
  const [repeat, setRepeat] = useState<Repeat>('off');
  const [session, setSession] = useState(0);
  const playlist = useReleasingSharedObject(() => createAudioPlaylist({ loop: LOOP_FOR[repeat] }), [session]);
  const status = useAudioPlaylistStatus(playlist);
  const [list, setList] = useState<SongRow[]>([]);
  const [queue, setQueue] = useState<SongRow[]>([]);
  const lockScreenActive = useRef(false);
  const lockScreenTracks = useRef(0);
  const restoring = useRef(true);
  const unplayed = useRef<SongRow | null>(null);
  const lastNext = useRef<SongRow | null>(null);
  const pendingReload = useRef<Reload | null>(null);
  const wantsToPlay = useRef(false);
  const writes = useRef<Promise<unknown>>(Promise.resolve());
  const save = useCallback((work: () => Promise<unknown>) => {
    writes.current = writes.current.then(work).catch((error) => console.warn('Couldn’t save the queue', error));
  }, []);
  const fillRun = useRef(0);
  const [loading, setLoading] = useState(false);
  const [index, setIndex] = useState(0);
  const [native, setNative] = useState({ at: 0, count: 0 });
  // Status events can be emitted before a tap's own playlist changes, so the playlist is read when they land instead.
  const readNative = useCallback(() => {
    const at = playlist.currentIndex;
    const count = playlist.trackCount;
    setNative((last) => (last.at === at && last.count === count ? last : { at, count }));
  }, [playlist]);
  if (!loading && native.count === queue.length && native.at !== index) setIndex(native.at);

  const current = queue[index] ?? null;

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!current || current === unplayed.current) return;
    unplayed.current = null;
    recordPlay(db, 'song', current.id).then(songPlayed, () => {});
  }, [db, current]);

  useEffect(() => {
    if (!current || loading) return;
    save(() => saveQueuePlace(db, index, Math.round(playlist.currentTime * 1000)));
  }, [db, playlist, save, current, index, loading, status.playing]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'background' || !current || loading) return;
      save(() => saveQueuePlace(db, index, Math.round(playlist.currentTime * 1000)));
    });
    return () => subscription.remove();
  }, [db, playlist, save, current, index, loading]);

  useEffect(() => {
    if (!current) return;
    const grew = status.trackCount > lockScreenTracks.current;
    if (lockScreenActive.current && (!grew || loading)) {
      playlist.updateLockScreenMetadata(metadata(current));
    } else if (!loading) {
      // expo-audio's lock-screen session never hears about songs added after it starts, and Media3 crashes on an index past them.
      playlist.setActiveForLockScreen(true, metadata(current));
      lockScreenActive.current = true;
      lockScreenTracks.current = playlist.trackCount;
    }
  }, [playlist, current, loading, status.trackCount]);

  const fillInFrames = useCallback(
    async (steps: Step[]) => {
      const run = ++fillRun.current;
      setLoading(true);
      const todo = [...steps];
      while (todo.length > 0) {
        await nextFrame();
        if (fillRun.current !== run) return;
        todo.splice(0, FILL_BATCH).forEach((step) => todo.push(...(step() ?? [])));
      }
      readNative();
      setLoading(false);
    },
    [readNative],
  );

  const queueAround = useCallback(
    (order: SongRow[], at: number) => {
      const after = order.slice(at + 1);
      const before = order.slice(0, at).reverse();
      return Array.from({ length: Math.max(after.length, before.length) }).flatMap((_, k) => [
        ...(k < after.length ? [() => playlist.add(source(after[k]))] : []),
        ...(k < before.length ? [() => playlist.insert(source(before[k]), 0)] : []),
      ]);
    },
    [playlist],
  );

  const play = useCallback(
    (songs: SongRow[], startIndex: number) => {
      const start = songs[startIndex];
      if (!start) return;
      const order = shuffle ? [start, ...shuffled(songs.filter((_, i) => i !== startIndex))] : songs;
      const at = shuffle ? 0 : startIndex;
      restoring.current = false;
      lastNext.current = null;
      fillRun.current++;
      if (lockScreenActive.current && songs.length > lockScreenTracks.current) {
        playlist.setActiveForLockScreen(false);
        lockScreenActive.current = false;
      }
      playlist.clear();
      playlist.add(source(start));
      playlist.play();
      wantsToPlay.current = true;
      setList(songs);
      setQueue(order);
      setIndex(at);
      fillInFrames(queueAround(order, at));
      save(() => saveQueue(db, { items: entries(order, songs), index: at, positionMs: 0, shuffle, repeat }));
    },
    [db, playlist, shuffle, repeat, save, fillInFrames, queueAround],
  );

  const playSong = useCallback(
    async (id: number, sort: LibrarySort) => {
      const songs = await listSongs(db, sort);
      const start = songs.findIndex((song) => song.id === id);
      if (start < 0) return false;
      play(songs, start);
      return true;
    },
    [db, play],
  );

  const setShuffle = useCallback(
    (on: boolean) => {
      setShuffleFlag(on);
      lastNext.current = null;
      const playing = queue[index];
      if (!playing) return;
      // A track can end before these frames run, so each removal spares whichever track is playing by then.
      const removeOne = () => {
        const last = playlist.trackCount - 1;
        playlist.remove(playlist.currentIndex < last ? last : 0);
      };
      const others = list.filter((song) => song !== playing);
      const rest = on ? shuffled(others) : others;
      const at = on ? 0 : list.indexOf(playing);
      const order = on ? [playing, ...rest] : list;
      const rebuild = () => {
        const uri = playlist.sources[0]?.uri;
        const kept = uri === playing.fileUri ? playing : (order.find((song) => song.fileUri === uri) ?? playing);
        return queueAround(order, order.indexOf(kept));
      };
      setQueue(order);
      setIndex(at);
      fillInFrames([...Array.from({ length: playlist.trackCount - 1 }, () => removeOne), rebuild]);
      const positionMs = Math.round(playlist.currentTime * 1000);
      save(() => saveQueue(db, { items: entries(order, list), index: at, positionMs, shuffle: on, repeat }));
    },
    [db, playlist, list, queue, index, repeat, save, fillInFrames, queueAround],
  );

  const startPaused = useCallback(
    (song: SongRow) => {
      const item = { ...song };
      restoring.current = false;
      lastNext.current = null;
      unplayed.current = item;
      wantsToPlay.current = false;
      fillRun.current++;
      playlist.clear();
      playlist.add(source(item));
      setList([item]);
      setQueue([item]);
      setIndex(0);
      save(() => saveQueue(db, { items: [{ songId: item.id, listPosition: 0 }], index: 0, positionMs: 0, shuffle, repeat }));
    },
    [db, playlist, shuffle, repeat, save],
  );

  const playNext = useCallback(
    (song: SongRow): QueueResult => {
      if (!current) {
        startPaused(song);
        return 'queued';
      }
      if (loading) return 'busy';
      const playingAt = playlist.currentIndex;
      const playing = queue[playingAt];
      const upcoming = queue.findIndex((s, i) => i > playingAt && s.id === song.id);
      const from = upcoming >= 0 ? upcoming : queue.findIndex((s, i) => i < playingAt && s.id === song.id);
      const item = from >= 0 ? queue[from] : { ...song };
      const lastAt = lastNext.current ? queue.indexOf(lastNext.current) : -1;
      let anchor = lastAt > playingAt ? queue[lastAt] : playing;
      if (anchor === item) anchor = queue[from - 1];
      const rest = from >= 0 ? queue.filter((_, i) => i !== from) : queue;
      const to = rest.indexOf(anchor) + 1;
      const order = [...rest.slice(0, to), item, ...rest.slice(to)];
      let nextList = order;
      let listTo = to;
      if (shuffle) {
        const others = list.filter((s) => s !== item);
        listTo = from >= 0 ? list.indexOf(item) : others.indexOf(anchor) + 1;
        nextList = from >= 0 ? list : [...others.slice(0, listTo), item, ...others.slice(listTo)];
      }
      if (from >= 0) playlist.remove(from);
      playlist.insert(source(item), to);
      lastNext.current = item;
      readNative();
      setList(nextList);
      setQueue(order);
      setIndex(order.indexOf(playing));
      save(() => (from >= 0 ? moveQueueItem(db, from, to) : insertQueueSong(db, item.id, to, listTo)));
      return 'queued';
    },
    [db, playlist, current, loading, queue, list, shuffle, save, readNative, startPaused],
  );

  const addToQueue = useCallback(
    (song: SongRow): QueueResult => {
      if (!current) {
        startPaused(song);
        return 'queued';
      }
      if (loading) return 'busy';
      const playingAt = playlist.currentIndex;
      if (queue.some((s, i) => i > playingAt && s.id === song.id)) return 'alreadyQueued';
      const item = { ...song };
      playlist.add(source(item));
      readNative();
      setQueue([...queue, item]);
      setList([...list, item]);
      save(() => insertQueueSong(db, item.id, queue.length, list.length));
      return 'queued';
    },
    [db, playlist, current, loading, queue, list, save, readNative, startPaused],
  );

  const removeFromQueue = useCallback(
    (at: number) => {
      const item = queue[at];
      if (loading || !item) return false;
      const playingAt = playlist.currentIndex;
      if (at <= playingAt) return false;
      if (lastNext.current === item) lastNext.current = at - 1 > playingAt ? queue[at - 1] : null;
      playlist.remove(at);
      readNative();
      setQueue(queue.filter((_, i) => i !== at));
      setList(list.filter((song) => song !== item));
      save(() => removeQueueItem(db, at));
      return true;
    },
    [db, playlist, loading, queue, list, save, readNative],
  );

  const moveInQueue = useCallback(
    (from: number, to: number) => {
      const item = queue[from];
      if (loading || from === to || !item || !queue[to]) return false;
      const playingAt = playlist.currentIndex;
      if (from <= playingAt || to <= playingAt) return false;
      const order = queue.filter((_, i) => i !== from);
      order.splice(to, 0, item);
      lastNext.current = null;
      playlist.remove(from);
      playlist.insert(source(item), to);
      readNative();
      setQueue(order);
      if (!shuffle) setList(order);
      save(() => moveQueueItem(db, from, to));
      return true;
    },
    [db, playlist, loading, queue, shuffle, save, readNative],
  );

  const cycleRepeat = useCallback(() => {
    const next = NEXT_REPEAT[repeat];
    setLoop(playlist, next);
    setRepeat(next);
    save(() => saveRepeat(db, next));
  }, [db, playlist, repeat, save]);

  const stop = useCallback(() => {
    restoring.current = false;
    lastNext.current = null;
    wantsToPlay.current = false;
    fillRun.current++;
    playlist.pause();
    if (lockScreenActive.current) playlist.setActiveForLockScreen(false);
    lockScreenActive.current = false;
    setSession((count) => count + 1);
    setList([]);
    setQueue([]);
    setIndex(0);
    setLoading(false);
    save(() => saveQueue(db, { items: [], index: 0, positionMs: 0, shuffle: false, repeat: 'off' }));
  }, [db, playlist, save]);

  const load = useCallback(
    (next: Reload) => {
      playlist.add(source(next.items[next.index]));
      if (next.positionMs > 0) playlist.seekTo(next.positionMs / 1000).catch(() => {});
      if (next.play) playlist.play();
      wantsToPlay.current = next.play;
      setList(next.list);
      setQueue(next.items);
      setIndex(next.index);
      fillInFrames(queueAround(next.items, next.index));
    },
    [playlist, fillInFrames, queueAround],
  );

  useEffect(() => {
    const reload = pendingReload.current;
    if (reload) {
      pendingReload.current = null;
      load(reload);
      return;
    }
    loadQueue(db).then(
      (saved) => {
        if (!saved || !restoring.current) return;
        restoring.current = false;
        unplayed.current = saved.items[saved.index];
        setLoop(playlist, saved.repeat);
        setShuffleFlag(saved.shuffle);
        setRepeat(saved.repeat);
        const sorted = [...saved.items].sort((a, b) => a.listPosition - b.listPosition);
        load({ items: saved.items, list: sorted, index: saved.index, positionMs: saved.positionMs, play: false });
      },
      () => {},
    );
  }, [db, playlist, load]);

  const skipMissing = useEffectEvent((update: StatusWithError) => {
    const failed = update.trackCount === queue.length ? update.currentIndex : index;
    const missing = queue[failed];
    if (!missing) return stop();
    const kept = (song: SongRow) => song.id !== missing.id;
    const items = queue.filter(kept);
    const nextList = list.filter(kept);
    let at = queue.slice(0, failed).filter(kept).length;
    if (at >= items.length) at = repeat === 'all' && items.length > 0 ? 0 : -1;
    tell(`${missing.title} couldn’t be found and was skipped`);
    if (at < 0) return stop();
    fillRun.current++;
    if (lockScreenActive.current) playlist.setActiveForLockScreen(false);
    lockScreenActive.current = false;
    lastNext.current = null;
    pendingReload.current = { items, list: nextList, index: at, positionMs: 0, play: wantsToPlay.current };
    setLoading(true);
    setSession((count) => count + 1);
    save(() => saveQueue(db, { items: entries(items, nextList), index: at, positionMs: 0, shuffle, repeat }));
  });

  useEffect(() => {
    const subscription = playlist.addListener('playlistStatusUpdate', readNative);
    return () => subscription.remove();
  }, [playlist, readNative]);

  useEffect(() => {
    let stopped = false;
    const subscription = playlist.addListener('playlistStatusUpdate', (update) => {
      if (stopped) return;
      if ((update as StatusWithError).error?.code === FILE_NOT_FOUND) {
        stopped = true;
        skipMissing(update);
        return;
      }
      if (update.trackCount === 0 || update.isLoaded || update.isBuffering) return;
      stopped = true;
      stop();
    });
    return () => subscription.remove();
  }, [playlist, stop]);

  const toggle = useCallback(() => {
    wantsToPlay.current = !playlist.playing;
    if (wantsToPlay.current) playlist.play();
    else playlist.pause();
  }, [playlist]);
  const canSkip = !loading;
  const skip = useCallback(
    (step: 1 | -1) => {
      if (!canSkip) return;
      if (step === 1) playlist.next();
      else playlist.previous();
      readNative();
    },
    [playlist, canSkip, readNative],
  );
  const jumpTo = useCallback(
    (at: number) => {
      if (!canSkip || !queue[at]) return;
      if (at !== playlist.currentIndex) playlist.skipTo(at);
      playlist.play();
      readNative();
      wantsToPlay.current = true;
    },
    [playlist, canSkip, queue, readNative],
  );
  const next = useCallback(() => skip(1), [skip]);
  const previous = useCallback(() => skip(-1), [skip]);
  const seekTo = useCallback(
    (seconds: number) =>
      playlist.seekTo(seconds).then(
        () => true,
        () => false,
      ),
    [playlist],
  );

  const player = useMemo(
    () => ({
      current,
      playing: status.playing,
      shuffle,
      repeat,
      canSkip,
      play,
      playSong,
      toggle,
      next,
      previous,
      seekTo,
      setShuffle,
      cycleRepeat,
      stop,
      playNext,
      addToQueue,
      queue,
      index,
      jumpTo,
      removeFromQueue,
      moveInQueue,
    }),
    [
      current,
      status.playing,
      shuffle,
      repeat,
      canSkip,
      play,
      playSong,
      toggle,
      next,
      previous,
      seekTo,
      setShuffle,
      cycleRepeat,
      stop,
      playNext,
      addToQueue,
      queue,
      index,
      jumpTo,
      removeFromQueue,
      moveInQueue,
    ],
  );
  const progress = useMemo(() => ({ position: status.currentTime, duration: status.duration }), [status.currentTime, status.duration]);
  return { player, progress };
}

type Player = ReturnType<typeof usePlayerState>['player'];
type Progress = ReturnType<typeof usePlayerState>['progress'];

const PlayerContext = createContext<Player | null>(null);
const ProgressContext = createContext<Progress>({ position: 0, duration: 0 });

export function PlayerProvider({ children }: { children: ReactNode }) {
  const { player, progress } = usePlayerState();
  return (
    <PlayerContext.Provider value={player}>
      <ProgressContext.Provider value={progress}>{children}</ProgressContext.Provider>
    </PlayerContext.Provider>
  );
}

export function usePlayerProgress(): Progress {
  return useContext(ProgressContext);
}

export function useMiniPlayerShown(): boolean {
  return Boolean(useContext(PlayerContext)?.current);
}

export function usePlayer(): Player {
  const player = useContext(PlayerContext);
  if (!player) throw new Error('usePlayer needs a PlayerProvider');
  return player;
}
