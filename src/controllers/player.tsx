import {
  setAudioModeAsync,
  useAudioPlaylist,
  useAudioPlaylistStatus,
  type AudioMetadata,
} from 'expo-audio';
import { useSQLiteContext } from 'expo-sqlite';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { libraryChanged } from '@/controllers/library';
import { recordPlay } from '@/models/plays';
import { listSongs, type SongRow } from '@/models/songs';
import type { LibrarySort } from '@/models/sort-key';

export type Repeat = 'off' | 'all' | 'one';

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
const metadata = (song: SongRow): AudioMetadata => ({
  title: song.title,
  artist: song.artistName ?? undefined,
  albumTitle: song.albumTitle ?? undefined,
  artworkUrl: song.artworkPath ?? undefined
});

function usePlayerState() {
  const db = useSQLiteContext();
  const playlist = useAudioPlaylist();
  const status = useAudioPlaylistStatus(playlist);
  const [list, setList] = useState<SongRow[]>([]);
  const [queue, setQueue] = useState<SongRow[]>([]);
  const [shuffle, setShuffleFlag] = useState(false);
  const [repeat, setRepeat] = useState<Repeat>('off');
  const lockScreenActive = useRef(false);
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
    if (!current) return;
    recordPlay(db, 'song', current.id).then(libraryChanged, () => {});
    if (lockScreenActive.current) {
      playlist.updateLockScreenMetadata(metadata(current));
    } else {
      playlist.setActiveForLockScreen(true, metadata(current));
      lockScreenActive.current = true;
    }
  }, [db, playlist, current]);

  const play = useCallback(
    (songs: SongRow[], startIndex: number) => {
      const start = songs[startIndex];
      if (!start) return;
      const order = shuffle ? [start, ...shuffled(songs.filter((_, i) => i !== startIndex))] : songs;
      const at = shuffle ? 0 : startIndex;
      playlist.clear();
      playlist.add(source(start));
      playlist.play();
      order.slice(at + 1).forEach((song) => playlist.add(source(song)));
      order.slice(0, at).forEach((song, i) => playlist.insert(source(song), i));
      setList(songs);
      setQueue(order);
      setIndex(at);
    },
    [playlist, shuffle],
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
      const playing = queue[playlist.currentIndex];
      if (!playing) return;
      for (let i = queue.length - 1; i >= 0; i--) if (i !== playlist.currentIndex) playlist.remove(i);
      const others = list.filter((song) => song !== playing);
      if (on) {
        const rest = shuffled(others);
        rest.forEach((song) => playlist.add(source(song)));
        setQueue([playing, ...rest]);
      } else {
        const at = list.indexOf(playing);
        list.slice(0, at).forEach((song, i) => playlist.insert(source(song), i));
        list.slice(at + 1).forEach((song) => playlist.add(source(song)));
        setQueue(list);
      }
      setIndex(playlist.currentIndex);
    },
    [playlist, list, queue],
  );

  const cycleRepeat = useCallback(() => {
    setRepeat((was) => {
      const next = NEXT_REPEAT[was];
      playlist.loop = LOOP_FOR[next];
      return next;
    });
  }, [playlist]);

  const toggle = useCallback(() => (playlist.playing ? playlist.pause() : playlist.play()), [playlist]);
  const next = useCallback(() => playlist.next(), [playlist]);
  const previous = useCallback(() => playlist.previous(), [playlist]);
  const seekTo = useCallback((seconds: number) => playlist.seekTo(seconds).then(() => true, () => false), [playlist]);

  return useMemo(
    () => ({
      current,
      playing: status.playing,
      position: status.currentTime,
      duration: status.duration,
      shuffle,
      repeat,
      play,
      playSong,
      toggle,
      next,
      previous,
      seekTo,
      setShuffle,
      cycleRepeat,
    }),
    [current, status.playing, status.currentTime, status.duration, shuffle, repeat, play, playSong, toggle, next, previous, seekTo, setShuffle, cycleRepeat],
  );
}

type Player = ReturnType<typeof usePlayerState>;

const PlayerContext = createContext<Player | null>(null);

export function PlayerProvider({ children }: { children: ReactNode }) {
  return <PlayerContext.Provider value={usePlayerState()}>{children}</PlayerContext.Provider>;
}

export function useMiniPlayerShown(): boolean {
  return Boolean(useContext(PlayerContext)?.current);
}

export function usePlayer(): Player {
  const player = useContext(PlayerContext);
  if (!player) throw new Error('usePlayer needs a PlayerProvider');
  return player;
}
