import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { requestNotificationPermissionsAsync, setAudioModeAsync } from 'expo-audio';
import type { ReactNode } from 'react';

import { openMemoryDb } from '../../../jest/node-sqlite';
import { PlayerProvider, usePlayer } from '@/controllers/player';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';
import type { SongRow } from '@/models/songs';

type Source = { uri: string };

class FakePlaylist {
  sources: Source[] = [];
  currentIndex = 0;
  playing = false;
  loop = 'none';
  listeners = new Set<() => void>();
  setActiveForLockScreen = jest.fn();
  updateLockScreenMetadata = jest.fn();
  clear = jest.fn(() => {
    this.sources = [];
    this.currentIndex = 0;
    this.emit();
  });
  add(source: Source) {
    this.sources.push(source);
  }
  insert(source: Source, index: number) {
    this.sources.splice(index, 0, source);
    if (index <= this.currentIndex) this.currentIndex++;
  }
  remove(index: number) {
    this.sources.splice(index, 1);
    if (index < this.currentIndex) this.currentIndex--;
  }
  skipTo = jest.fn((index: number) => {
    this.currentIndex = index;
    this.emit();
  });
  play() {
    this.playing = true;
    this.emit();
  }
  pause() {
    this.playing = false;
    this.emit();
  }
  next() {
    if (this.currentIndex < this.sources.length - 1) this.currentIndex++;
    this.emit();
  }
  previous() {
    if (this.currentIndex > 0) this.currentIndex--;
    this.emit();
  }
  emit() {
    this.listeners.forEach((listener) => listener());
  }
}

let mockDb: Db;
let mockPlaylist: FakePlaylist;

jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('expo-audio', () => {
  const { useEffect, useState } = jest.requireActual<typeof import('react')>('react');
  const snapshot = () => ({
    currentIndex: mockPlaylist.currentIndex,
    playing: mockPlaylist.playing,
    currentTime: 0,
    duration: 0,
  });
  return {
    useAudioPlaylist: () => mockPlaylist,
    useAudioPlaylistStatus: () => {
      const [status, setStatus] = useState(snapshot);
      useEffect(() => {
        const listener = () => setStatus(snapshot());
        mockPlaylist.listeners.add(listener);
        return () => {
          mockPlaylist.listeners.delete(listener);
        };
      }, []);
      return status;
    },
    setAudioModeAsync: jest.fn(async () => {}),
    requestNotificationPermissionsAsync: jest.fn(async () => ({ granted: true })),
  };
});

const songs: SongRow[] = ['Afterglow', 'Bloom', 'Coast', 'Drift', 'Ember'].map((title, i) => ({
  id: i + 1,
  title,
  artistName: 'Northbound Static',
  albumTitle: 'Low Tide',
  durationMs: null,
  artworkPath: null,
  fileUri: `content://music/${title}.mp3`,
}));

const titles = () => mockPlaylist.sources.map((s) => s.uri.split('/').pop()!.replace('.mp3', ''));

beforeEach(async () => {
  mockPlaylist = new FakePlaylist();
  ({ db: mockDb } = openMemoryDb());
  await migrate(mockDb);
  const scan = Number((await mockDb.runAsync("INSERT INTO scan_paths (uri, added_at) VALUES ('content://music', 1)", [])).lastInsertRowId);
  for (const s of songs) {
    await mockDb.runAsync(
      "INSERT INTO songs (id, title, title_key, source, file_uri, scan_path_id, added_at) VALUES (?, ?, ?, 'local', ?, ?, 1)",
      [s.id, s.title, s.title.toLowerCase(), s.fileUri, scan],
    );
  }
  jest.mocked(requestNotificationPermissionsAsync).mockClear();
});

const wrapper = ({ children }: { children: ReactNode }) => <PlayerProvider>{children}</PlayerProvider>;

async function startPlayer() {
  const hook = await renderHook(() => usePlayer(), { wrapper });
  return hook.result;
}

test('plays the list in its order from the chosen song', async () => {
  const player = await startPlayer();

  await act(async () => player.current.play(songs, 2));

  expect(titles()).toEqual(['Afterglow', 'Bloom', 'Coast', 'Drift', 'Ember']);
  expect(player.current.current?.title).toBe('Coast');
  expect(player.current.playing).toBe(true);
});

test('next, previous and pause go through to the playlist', async () => {
  const player = await startPlayer();
  await act(async () => player.current.play(songs, 2));

  await act(async () => player.current.next());
  expect(player.current.current?.title).toBe('Drift');

  await act(async () => player.current.previous());
  await act(async () => player.current.previous());
  expect(player.current.current?.title).toBe('Bloom');

  await act(async () => player.current.toggle());
  expect(player.current.playing).toBe(false);
});

test('each song that starts goes into Recently played', async () => {
  const player = await startPlayer();
  await act(async () => player.current.play(songs, 2));
  await act(async () => player.current.next());

  await waitFor(async () =>
    expect(await mockDb.getAllAsync('SELECT song_id FROM plays ORDER BY id', [])).toEqual([{ song_id: 3 }, { song_id: 4 }]),
  );
});

test('with shuffle on, the chosen song plays first and the rest follow in a random order', async () => {
  jest.spyOn(Math, 'random').mockReturnValue(0);
  const player = await startPlayer();

  await act(async () => player.current.setShuffle(true));
  await act(async () => player.current.play(songs, 2));

  expect(titles()[0]).toBe('Coast');
  expect([...titles()].sort()).toEqual(['Afterglow', 'Bloom', 'Coast', 'Drift', 'Ember']);
  expect(titles()).not.toEqual(['Coast', 'Afterglow', 'Bloom', 'Drift', 'Ember']);
  expect(player.current.current?.title).toBe('Coast');
  jest.mocked(Math.random).mockRestore();
});

test('turning shuffle on and off keeps the current song playing', async () => {
  jest.spyOn(Math, 'random').mockReturnValue(0);
  const player = await startPlayer();
  await act(async () => player.current.play(songs, 2));
  mockPlaylist.skipTo.mockClear();

  await act(async () => player.current.setShuffle(true));
  expect(player.current.current?.title).toBe('Coast');
  expect(titles()[0]).toBe('Coast');

  await act(async () => player.current.setShuffle(false));
  expect(titles()).toEqual(['Afterglow', 'Bloom', 'Coast', 'Drift', 'Ember']);
  expect(player.current.current?.title).toBe('Coast');
  expect(mockPlaylist.clear).toHaveBeenCalledTimes(1);
  expect(mockPlaylist.skipTo).not.toHaveBeenCalled();
  jest.mocked(Math.random).mockRestore();
});

test('repeat goes off, all, one and back to off', async () => {
  const player = await startPlayer();
  const seen: [string, string][] = [];

  for (let i = 0; i < 3; i++) {
    await act(async () => player.current.cycleRepeat());
    seen.push([player.current.repeat, mockPlaylist.loop]);
  }

  expect(seen).toEqual([
    ['all', 'all'],
    ['one', 'single'],
    ['off', 'none'],
  ]);
});

test('shows the song on the lock screen and keeps it up to date', async () => {
  const player = await startPlayer();
  await act(async () => player.current.play(songs, 0));
  await act(async () => player.current.next());

  expect(mockPlaylist.setActiveForLockScreen).toHaveBeenCalledTimes(1);
  expect(mockPlaylist.setActiveForLockScreen).toHaveBeenCalledWith(true, {
    title: 'Afterglow',
    artist: 'Northbound Static',
    albumTitle: 'Low Tide',
  });
  expect(mockPlaylist.updateLockScreenMetadata).toHaveBeenLastCalledWith({
    title: 'Bloom',
    artist: 'Northbound Static',
    albumTitle: 'Low Tide',
  });
});

test('plays in the background and asks for notifications once, on the first play', async () => {
  const player = await startPlayer();

  await act(async () => player.current.play(songs, 0));
  await act(async () => player.current.play(songs, 1));

  expect(setAudioModeAsync).toHaveBeenCalledWith({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' });
  expect(requestNotificationPermissionsAsync).toHaveBeenCalledTimes(1);
});
