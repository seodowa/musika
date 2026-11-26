import { useReleasingSharedObject } from 'expo';
import {
  createAudioPlaylist,
  setAudioModeAsync,
  useAudioPlaylistStatus,
  type AudioMetadata,
  type AudioPlaylist,
} from 'expo-audio';
import { useSQLiteContext } from 'expo-sqlite';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { songPlayed } from '@/controllers/library';
import { recordPlay } from '@/models/plays';
import { listSongs, type SongRow } from '@/models/songs';
import { loadQueue, saveQueue, saveQueuePlace, saveRepeat, type Repeat } from '@/models/queue';
import type { LibrarySort } from '@/models/sort-key';

export type { Repeat };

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
  artworkUrl: song.artworkPath ?? undefined
});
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
  const restoring = useRef(true);
  const restored = useRef<SongRow | null>(null);
  const writes = useRef<Promise<unknown>>(Promise.resolve());
  const save = useCallback((work: () => Promise<unknown>) => {
    writes.current = writes.current.then(work).catch(() => {});
  }, []);
  const fillRun = useRef(0);
  const [loading, setLoading] = useState(false);
  const [skipFrom, setSkipFrom] = useState<number | null>(null);
  if (skipFrom !== null && status.currentIndex !== skipFrom) setSkipFrom(null);
  const [index, setIndex] = useState(status.currentIndex);
  const [statusIndex, setStatusIndex] = useState(status.currentIndex);
  if (status.currentIndex !== statusIndex && status.trackCount === queue.length) {
    setStatusIndex(status.currentIndex);
    setIndex(status.currentIndex);
  }

  const current = queue[index] ?? null;

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!current || current === restored.current) return;
    restored.current = null;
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
    if (lockScreenActive.current) {
      playlist.updateLockScreenMetadata(metadata(current));
    } else if (!loading) {
      playlist.setActiveForLockScreen(true, metadata(current));
      lockScreenActive.current = true;
    }
  }, [playlist, current, loading]);

  const fillInFrames = useCallback(async (steps: (() => void)[]) => {
    const run = ++fillRun.current;
    setLoading(true);
    setSkipFrom(null);
    for (let i = 0; i < steps.length; i += FILL_BATCH) {
      await nextFrame();
      if (fillRun.current !== run) return;
      steps.slice(i, i + FILL_BATCH).forEach((step) => step());
    }
    setLoading(false);
  }, []);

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
      fillRun.current++;
      playlist.clear();
      playlist.add(source(start));
      playlist.play();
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
      const playing = queue[index];
      if (!playing) return;
      const playingAt = playlist.currentIndex;
      const removals = Array.from({ length: playlist.trackCount }, (_, i) => playlist.trackCount - 1 - i)
        .filter((i) => i !== playingAt)
        .map((i) => () => playlist.remove(i));
      const others = list.filter((song) => song !== playing);
      const rest = on ? shuffled(others) : others;
      const at = on ? 0 : list.indexOf(playing);
      const order = on ? [playing, ...rest] : list;
      setQueue(order);
      setIndex(at);
      fillInFrames([...removals, ...queueAround(order, at)]);
      const positionMs = Math.round(playlist.currentTime * 1000);
      save(() => saveQueue(db, { items: entries(order, list), index: at, positionMs, shuffle: on, repeat }));
    },
    [db, playlist, list, queue, index, repeat, save, fillInFrames, queueAround],
  );

  const cycleRepeat = useCallback(() => {
    const next = NEXT_REPEAT[repeat];
    setLoop(playlist, next);
    setRepeat(next);
    save(() => saveRepeat(db, next));
  }, [db, playlist, repeat, save]);

  const stop = useCallback(() => {
    restoring.current = false;
    fillRun.current++;
    playlist.pause();
    if (lockScreenActive.current) playlist.setActiveForLockScreen(false);
    lockScreenActive.current = false;
    setSession((count) => count + 1);
    setList([]);
    setQueue([]);
    setIndex(0);
    setStatusIndex(0);
    setLoading(false);
    setSkipFrom(null);
    save(() => saveQueue(db, { items: [], index: 0, positionMs: 0, shuffle: false, repeat: 'off' }));
  }, [db, playlist, save]);

  useEffect(() => {
    loadQueue(db).then((saved) => {
      if (!saved || !restoring.current) return;
      restoring.current = false;
      const start = saved.items[saved.index];
      restored.current = start;
      setLoop(playlist, saved.repeat);
      playlist.add(source(start));
      playlist.seekTo(saved.positionMs / 1000).catch(() => {});
      setShuffleFlag(saved.shuffle);
      setRepeat(saved.repeat);
      setList([...saved.items].sort((a, b) => a.listPosition - b.listPosition));
      setQueue(saved.items);
      setIndex(saved.index);
      fillInFrames(queueAround(saved.items, saved.index));
    }, () => {});
  }, [db, playlist, fillInFrames, queueAround]);

  useEffect(() => {
    let stopped = false;
    const subscription = playlist.addListener('playlistStatusUpdate', (update) => {
      if (stopped || update.trackCount === 0 || update.isLoaded || update.isBuffering) return;
      stopped = true;
      stop();
    });
    return () => subscription.remove();
  }, [playlist, stop]);

  const toggle = useCallback(() => (playlist.playing ? playlist.pause() : playlist.play()), [playlist]);
  const canSkip = !loading && skipFrom === null;
  const skip = useCallback(
    (step: 1 | -1) => {
      if (!canSkip) return;
      const at = status.currentIndex;
      const moves = status.trackCount > 1 && (repeat === 'all' || (step === 1 ? at < status.trackCount - 1 : at > 0));
      if (moves) setSkipFrom(at);
      if (step === 1) playlist.next();
      else playlist.previous();
    },
    [playlist, canSkip, status.currentIndex, status.trackCount, repeat],
  );
  const next = useCallback(() => skip(1), [skip]);
  const previous = useCallback(() => skip(-1), [skip]);
  const seekTo = useCallback((seconds: number) => playlist.seekTo(seconds).then(() => true, () => false), [playlist]);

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
    }),
    [current, status.playing, shuffle, repeat, canSkip, play, playSong, toggle, next, previous, seekTo, setShuffle, cycleRepeat, stop],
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
