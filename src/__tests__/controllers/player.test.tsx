import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { requestNotificationPermissionsAsync, setAudioModeAsync } from 'expo-audio';
import type { ReactNode } from 'react';

import { fakeAudio, type FakePlaylist } from '../../../jest/fake-audio';
import { openMemoryDb } from '../../../jest/node-sqlite';
import { PlayerProvider, usePlayer } from '@/controllers/player';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';
import type { SongRow } from '@/models/songs';

let mockDb: Db;

jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));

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

let mockPlaylist: FakePlaylist;

beforeEach(async () => {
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
  mockPlaylist = fakeAudio.latest!;
  return hook.result;
}

test('plays the list in its order from the chosen song', async () => {
  const player = await startPlayer();

  await act(async () => player.current.play(songs, 2));

  expect(titles()).toEqual(['Afterglow', 'Bloom', 'Coast', 'Drift', 'Ember']);
  expect(player.current.current?.title).toBe('Coast');
  expect(player.current.playing).toBe(true);
});

test('playing one song queues the whole library in the chosen sort from that song', async () => {
  const player = await startPlayer();

  let found: boolean | undefined;
  await act(async () => {
    found = await player.current.playSong(4, 'name');
  });

  expect(found).toBe(true);
  expect(titles()).toEqual(['Afterglow', 'Bloom', 'Coast', 'Drift', 'Ember']);
  expect(player.current.current?.title).toBe('Drift');
});

test('playing one song follows the sort, newest first for recently added', async () => {
  await mockDb.runAsync('UPDATE songs SET added_at = id', []);
  const player = await startPlayer();

  await act(async () => player.current.playSong(2, 'recentlyAdded'));

  expect(titles()).toEqual(['Ember', 'Drift', 'Coast', 'Bloom', 'Afterglow']);
  expect(player.current.current?.title).toBe('Bloom');
});

test('playing one song with shuffle on plays it first and shuffles the rest of the library', async () => {
  jest.spyOn(Math, 'random').mockReturnValue(0);
  const player = await startPlayer();
  await act(async () => player.current.setShuffle(true));

  await act(async () => player.current.playSong(3, 'name'));

  expect(titles()[0]).toBe('Coast');
  expect([...titles()].sort()).toEqual(['Afterglow', 'Bloom', 'Coast', 'Drift', 'Ember']);
  expect(player.current.current?.title).toBe('Coast');
  jest.mocked(Math.random).mockRestore();
});

test('playing a song that is no longer in the library does nothing', async () => {
  const player = await startPlayer();

  let found: boolean | undefined;
  await act(async () => {
    found = await player.current.playSong(99, 'name');
  });

  expect(found).toBe(false);
  expect(titles()).toEqual([]);
  expect(player.current.current).toBeNull();
});

test('plays the chosen song on its own first, then fills the queue around it without skipping', async () => {
  const player = await startPlayer();
  const play = mockPlaylist.play.bind(mockPlaylist);
  let queuedAtPlay: string[] = [];
  jest.spyOn(mockPlaylist, 'play').mockImplementation(() => {
    queuedAtPlay = titles();
    play();
  });

  await act(async () => player.current.play(songs, 3));

  expect(queuedAtPlay).toEqual(['Drift']);
  expect(mockPlaylist.skipTo).not.toHaveBeenCalled();
  expect(titles()).toEqual(['Afterglow', 'Bloom', 'Coast', 'Drift', 'Ember']);
  expect(mockPlaylist.currentIndex).toBe(3);
  expect(player.current.current?.title).toBe('Drift');
});

test('ignores the playlist position while the queue is still filling', async () => {
  const player = await startPlayer();
  await act(async () => player.current.play(songs, 3));
  const full = mockPlaylist.sources;

  await act(async () => {
    mockPlaylist.sources = full.slice(2);
    mockPlaylist.currentIndex = 1;
    mockPlaylist.emit();
  });
  expect(player.current.current?.title).toBe('Drift');

  await act(async () => {
    mockPlaylist.sources = full;
    mockPlaylist.currentIndex = 3;
    mockPlaylist.emit();
  });
  expect(player.current.current?.title).toBe('Drift');
  await waitFor(async () => expect(await mockDb.getAllAsync('SELECT song_id FROM plays', [])).toEqual([{ song_id: 4 }]));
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

test('seeking moves the playlist to that point in the song', async () => {
  const player = await startPlayer();
  await act(async () => player.current.play(songs, 0));

  await act(async () => player.current.seekTo(42));

  expect(mockPlaylist.seekTo).toHaveBeenCalledWith(42);
  expect(player.current.position).toBe(42);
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

test('plays in the background and never asks for notification permission', async () => {
  const player = await startPlayer();

  await act(async () => player.current.play(songs, 0));
  await act(async () => player.current.play(songs, 1));

  expect(setAudioModeAsync).toHaveBeenCalledWith({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' });
  expect(requestNotificationPermissionsAsync).not.toHaveBeenCalled();
});
