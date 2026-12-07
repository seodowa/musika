import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { requestNotificationPermissionsAsync, setAudioModeAsync } from 'expo-audio';
import type { ReactNode } from 'react';
import { AccessibilityInfo, AppState, type AppStateStatus } from 'react-native';

import { fakeAudio, type FakePlaylist } from '../../../jest/fake-audio';
import { openMemoryDb } from '../../../jest/node-sqlite';
import { PlayerProvider, usePlayer, usePlayerProgress } from '@/controllers/player';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';
import { loadQueue, saveQueue } from '@/models/queue';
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

let pendingFrames: FrameRequestCallback[] = [];

beforeEach(() => {
  pendingFrames = [];
  jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((callback: FrameRequestCallback) => {
    pendingFrames.push(callback);
    return pendingFrames.length;
  });
});

const frames = () =>
  act(async () => {
    for (let i = 0; i < 10; i++) {
      pendingFrames.splice(0).forEach((callback) => callback(0));
      await Promise.resolve();
    }
  });

async function startPlayer() {
  const hook = await renderHook(() => ({ ...usePlayer(), ...usePlayerProgress() }), { wrapper });
  mockPlaylist = fakeAudio.latest!;
  return hook.result;
}

test('plays the list in its order from the chosen song', async () => {
  const player = await startPlayer();

  await act(async () => player.current.play(songs, 2));
  await frames();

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
  await frames();

  expect(found).toBe(true);
  expect(titles()).toEqual(['Afterglow', 'Bloom', 'Coast', 'Drift', 'Ember']);
  expect(player.current.current?.title).toBe('Drift');
});

test('playing one song follows the sort, newest first for recently added', async () => {
  await mockDb.runAsync('UPDATE songs SET added_at = id', []);
  const player = await startPlayer();

  await act(async () => player.current.playSong(2, 'recentlyAdded'));
  await frames();

  expect(titles()).toEqual(['Ember', 'Drift', 'Coast', 'Bloom', 'Afterglow']);
  expect(player.current.current?.title).toBe('Bloom');
});

test('playing one song with shuffle on plays it first and shuffles the rest of the library', async () => {
  jest.spyOn(Math, 'random').mockReturnValue(0);
  const player = await startPlayer();
  await act(async () => player.current.setShuffle(true));

  await act(async () => player.current.playSong(3, 'name'));
  await frames();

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
  await frames();

  expect(queuedAtPlay).toEqual(['Drift']);
  expect(mockPlaylist.skipTo).not.toHaveBeenCalled();
  expect(titles()).toEqual(['Afterglow', 'Bloom', 'Coast', 'Drift', 'Ember']);
  expect(mockPlaylist.currentIndex).toBe(3);
  expect(player.current.current?.title).toBe('Drift');
});

test('the chosen song plays and shows within the tap, and the rest of the queue loads over the next frames', async () => {
  const player = await startPlayer();

  await act(async () => player.current.play(songs, 3));
  expect(titles()).toEqual(['Drift']);
  expect(player.current.current?.title).toBe('Drift');
  expect(player.current.playing).toBe(true);

  await frames();
  expect(titles()).toEqual(['Afterglow', 'Bloom', 'Coast', 'Drift', 'Ember']);
  expect(player.current.current?.title).toBe('Drift');
});

test('turning shuffle on shows at once and reorders the queue over the next frames', async () => {
  jest.spyOn(Math, 'random').mockReturnValue(0);
  const player = await startPlayer();
  await act(async () => player.current.play(songs, 2));
  await frames();

  await act(async () => player.current.setShuffle(true));
  expect(player.current.shuffle).toBe(true);
  expect(titles()).toEqual(['Afterglow', 'Bloom', 'Coast', 'Drift', 'Ember']);
  expect(player.current.current?.title).toBe('Coast');

  await frames();
  expect(titles()[0]).toBe('Coast');
  expect(player.current.current?.title).toBe('Coast');
  jest.mocked(Math.random).mockRestore();
});

test('the songs either side of the chosen one load first, so next and previous work after one frame', async () => {
  const player = await startPlayer();
  pendingFrames = [];
  const many = Array.from({ length: 50 }, (_, i) => ({
    ...songs[0],
    id: 100 + i,
    title: `Song ${i}`,
    fileUri: `content://music/Song ${i}.mp3`,
  }));
  await act(async () => player.current.play(many, 25));

  await act(async () => pendingFrames.splice(0).forEach((callback) => callback(0)));

  expect(titles()).toHaveLength(21);
  expect(titles().slice(9, 12)).toEqual(['Song 24', 'Song 25', 'Song 26']);
});

test('next and previous are blocked until the queue has loaded', async () => {
  const player = await startPlayer();
  await act(async () => player.current.play(songs, 2));
  expect(player.current.canSkip).toBe(false);

  await act(async () => player.current.next());
  expect(mockPlaylist.currentIndex).toBe(0);

  await frames();
  expect(player.current.canSkip).toBe(true);
});

test('next twice before the player reports either shows the song it plays', async () => {
  const player = await startPlayer();
  await act(async () => player.current.play(songs, 2));
  await frames();
  mockPlaylist.emit = () => {};

  await act(async () => player.current.next());
  await act(async () => player.current.next());

  expect(mockPlaylist.currentIndex).toBe(4);
  expect(player.current.current?.title).toBe('Ember');
  expect(player.current.canSkip).toBe(true);
});

describe('when the player reports late', () => {
  const many = Array.from({ length: 50 }, (_, i) => ({
    ...songs[0],
    id: 100 + i,
    title: `Song ${i}`,
    fileUri: `content://music/Song ${i}.mp3`,
  }));
  const quiet = () => {
    mockPlaylist.emit = () => {};
  };
  const playingTitle = () => titles()[mockPlaylist.currentIndex];

  test('previous right after a long queue loads shows the song it plays', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play(many, 25));
    quiet();
    await frames();

    await act(async () => player.current.previous());

    expect(playingTitle()).toBe('Song 24');
    expect(player.current.current?.title).toBe('Song 24');
    expect(player.current.index).toBe(24);
  });

  test('a song that has just started cannot be removed or moved', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 2));
    await frames();
    quiet();
    mockPlaylist.next();

    let removed: boolean | undefined;
    let moved: boolean | undefined;
    await act(async () => {
      removed = player.current.removeFromQueue(3);
      moved = player.current.moveInQueue(3, 4);
    });

    expect(removed).toBe(false);
    expect(moved).toBe(false);
    expect(titles()).toEqual(['Afterglow', 'Bloom', 'Coast', 'Drift', 'Ember']);
    expect(playingTitle()).toBe('Drift');
  });

  test('play next goes after a song that has just started', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 1));
    await frames();
    quiet();
    mockPlaylist.next();

    await act(async () => player.current.playNext(songs[4]));

    expect(titles()).toEqual(['Afterglow', 'Bloom', 'Coast', 'Ember', 'Drift']);
    expect(playingTitle()).toBe('Coast');
  });

  test('a track that ends while shuffle reorders the queue keeps playing, and no song is lost or doubled', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 2));
    await frames();

    await act(async () => player.current.setShuffle(true));
    mockPlaylist.next();
    await frames();

    expect(playingTitle()).toBe('Drift');
    expect(player.current.current?.title).toBe('Drift');
    expect([...titles()].sort()).toEqual(['Afterglow', 'Bloom', 'Coast', 'Drift', 'Ember']);
    expect(player.current.queue.map((s) => s.title)).toEqual(titles());
    jest.mocked(Math.random).mockRestore();
  });

  test('shuffle right after a new list as long as the last reported one rebuilds around the new song', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 3));
    await frames();
    const real = { sources: mockPlaylist.sources, currentIndex: mockPlaylist.currentIndex };
    await act(async () => {
      mockPlaylist.sources = real.sources.slice(1);
      mockPlaylist.currentIndex = 2;
      mockPlaylist.emit();
    });
    Object.assign(mockPlaylist, real);
    quiet();

    await act(async () => player.current.play(songs.slice(1), 3));
    await act(async () => player.current.setShuffle(true));
    await frames();

    expect(playingTitle()).toBe('Ember');
    expect(player.current.current?.title).toBe('Ember');
    expect([...titles()].sort()).toEqual(['Bloom', 'Coast', 'Drift', 'Ember']);
    expect(player.current.queue.map((s) => s.title)).toEqual(titles());
    jest.mocked(Math.random).mockRestore();
  });
});

test('next on the last song with repeat off does not block the buttons', async () => {
  const player = await startPlayer();
  await act(async () => player.current.play(songs, 4));
  await frames();

  await act(async () => player.current.next());

  expect(player.current.current?.title).toBe('Ember');
  expect(player.current.canSkip).toBe(true);
});

test('picking another song while the queue is still loading stops the old load', async () => {
  const player = await startPlayer();
  await act(async () => player.current.play(songs, 0));
  await act(async () => player.current.play(songs.slice(3), 0));
  await frames();

  expect(titles()).toEqual(['Drift', 'Ember']);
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
  await frames();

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
  await frames();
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
  await frames();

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
  await frames();
  mockPlaylist.skipTo.mockClear();

  await act(async () => player.current.setShuffle(true));
  await frames();
  expect(player.current.current?.title).toBe('Coast');
  expect(titles()[0]).toBe('Coast');

  await act(async () => player.current.setShuffle(false));
  await frames();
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
  await frames();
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

test('turns on the lock screen only once the first queue has loaded', async () => {
  const player = await startPlayer();
  await act(async () => player.current.play(songs, 2));
  expect(mockPlaylist.setActiveForLockScreen).not.toHaveBeenCalled();

  await frames();
  expect(mockPlaylist.setActiveForLockScreen).toHaveBeenCalledTimes(1);
  expect(mockPlaylist.setActiveForLockScreen).toHaveBeenCalledWith(true, expect.objectContaining({ title: 'Coast' }));
  expect(mockPlaylist.sources).toHaveLength(5);
});

describe('lock screen controls after the queue grows', () => {
  const calls = () => mockPlaylist.setActiveForLockScreen.mock.calls.map((call) => call[0]);

  test('adding to a one-song queue rebuilds the controls with the longer list, without turning them off', async () => {
    const player = await startPlayer();
    await act(async () => player.current.addToQueue(songs[0]));
    expect(calls()).toEqual([true]);

    await act(async () => player.current.addToQueue(songs[1]));

    expect(calls()).toEqual([true, true]);
    expect(mockPlaylist.setActiveForLockScreen).toHaveBeenLastCalledWith(true, expect.objectContaining({ title: 'Afterglow' }));
  });

  test('play next while playing does the same', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play([songs[0], songs[1]], 0));
    await frames();

    await act(async () => player.current.playNext(songs[2]));

    expect(calls()).toEqual([true, true]);
  });

  test('a new, longer list turns the controls off while it loads and back on once it has loaded', async () => {
    const player = await startPlayer();
    await act(async () => player.current.addToQueue(songs[0]));

    await act(async () => player.current.play(songs, 2));
    expect(calls()).toEqual([true, false]);
    await frames();

    expect(calls()).toEqual([true, false, true]);
    expect(mockPlaylist.setActiveForLockScreen).toHaveBeenLastCalledWith(true, expect.objectContaining({ title: 'Coast' }));
  });

  test('a new list no longer than the one the controls know keeps them on', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 0));
    await frames();

    await act(async () => player.current.play([songs[1], songs[2]], 0));
    await frames();

    expect(calls()).toEqual([true]);
  });

  test('removing a song or changing songs only updates the shown song', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 0));
    await frames();

    await act(async () => player.current.removeFromQueue(4));
    await act(async () => player.current.next());

    expect(calls()).toEqual([true]);
    expect(mockPlaylist.updateLockScreenMetadata).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Bloom' }));
  });
});

test('a song still goes into Recently played while the queue loads', async () => {
  const player = await startPlayer();
  await act(async () => player.current.play(songs, 2));

  await waitFor(async () => expect(await mockDb.getAllAsync('SELECT song_id FROM plays', [])).toEqual([{ song_id: 3 }]));
});

test('stopping empties the queue, hides the lock screen and starts a fresh player that can play again', async () => {
  const player = await startPlayer();
  await act(async () => player.current.play(songs, 2));
  await frames();
  const old = mockPlaylist;

  await act(async () => player.current.stop());

  expect(player.current.current).toBeNull();
  expect(old.setActiveForLockScreen).toHaveBeenLastCalledWith(false);
  expect(old.release).toHaveBeenCalled();
  expect(fakeAudio.latest).not.toBe(old);

  mockPlaylist = fakeAudio.latest!;
  await act(async () => player.current.play(songs, 0));
  expect(titles()).toEqual(['Afterglow']);
  expect(mockPlaylist.playing).toBe(true);
  expect(player.current.current?.title).toBe('Afterglow');
});

test('when the system stops the player (the notification is swiped away), the app stops too', async () => {
  const player = await startPlayer();
  await act(async () => player.current.play(songs, 2));
  await frames();
  await act(async () => mockPlaylist.pause());

  await act(async () => mockPlaylist.stopFromSystem());

  expect(player.current.current).toBeNull();
  expect(fakeAudio.latest).not.toBe(mockPlaylist);
});

test('a fresh player keeps the repeat mode', async () => {
  const player = await startPlayer();
  await act(async () => player.current.cycleRepeat());
  await act(async () => player.current.play(songs, 0));

  await act(async () => player.current.stop());

  expect(fakeAudio.latest!.loop).toBe('all');
  expect(player.current.repeat).toBe('all');
});

test('plays in the background and never asks for notification permission', async () => {
  const player = await startPlayer();

  await act(async () => player.current.play(songs, 0));
  await act(async () => player.current.play(songs, 1));

  expect(setAudioModeAsync).toHaveBeenCalledWith({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' });
  expect(requestNotificationPermissionsAsync).not.toHaveBeenCalled();
});

test('moving through the song does not re-render screens that only read the player', async () => {
  let renders = 0;
  const hook = await renderHook(
    () => {
      renders++;
      return usePlayer();
    },
    { wrapper },
  );
  mockPlaylist = fakeAudio.latest!;
  await act(async () => hook.result.current.play(songs, 0));
  await frames();
  const before = renders;

  await act(async () => hook.result.current.seekTo(42));

  expect(renders).toBe(before);
});

describe('saved queue', () => {
  const savedTitles = async () => (await loadQueue(mockDb))?.items.map((item) => item.title);
  const saveSample = (overrides: Partial<Parameters<typeof saveQueue>[1]> = {}) =>
    saveQueue(mockDb, {
      items: [
        { songId: 3, listPosition: 2 },
        { songId: 1, listPosition: 0 },
        { songId: 2, listPosition: 1 },
      ],
      index: 1,
      positionMs: 42000,
      shuffle: true,
      repeat: 'all',
      ...overrides,
    });

  test('playing a list saves it as the queue', async () => {
    const player = await startPlayer();

    await act(async () => player.current.play(songs, 2));
    await frames();

    await waitFor(async () => expect(await loadQueue(mockDb)).toMatchObject({ index: 2, shuffle: false, repeat: 'off' }));
    expect(await savedTitles()).toEqual(['Afterglow', 'Bloom', 'Coast', 'Drift', 'Ember']);
  });

  test('opening the app brings the saved queue back paused at the saved place', async () => {
    await saveSample();

    const player = await startPlayer();
    await waitFor(() => expect(player.current.current?.title).toBe('Afterglow'));
    await frames();

    expect(titles()).toEqual(['Coast', 'Afterglow', 'Bloom']);
    expect(player.current.playing).toBe(false);
    expect(mockPlaylist.seekTo).toHaveBeenCalledWith(42);
    expect(player.current.shuffle).toBe(true);
    expect(player.current.repeat).toBe('all');
    expect(mockPlaylist.loop).toBe('all');
  });

  test('turning shuffle off after a restore goes back to the saved list order', async () => {
    await saveSample();
    const player = await startPlayer();
    await waitFor(() => expect(player.current.current?.title).toBe('Afterglow'));
    await frames();

    await act(async () => player.current.setShuffle(false));
    await frames();

    expect(titles()).toEqual(['Afterglow', 'Bloom', 'Coast']);
  });

  test('a restored song is not recorded as played again', async () => {
    await saveSample();
    const player = await startPlayer();
    await waitFor(() => expect(player.current.current?.title).toBe('Afterglow'));
    await frames();

    expect(await mockDb.getAllAsync('SELECT * FROM plays', [])).toEqual([]);
  });

  test('a song played before the saved queue loads wins', async () => {
    await saveSample();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const getFirst = mockDb.getFirstAsync.bind(mockDb);
    mockDb.getFirstAsync = (async (sql: string, params: never[]) => {
      if (sql.includes('FROM queue_state')) await gate;
      return getFirst(sql, params);
    }) as Db['getFirstAsync'];
    const player = await startPlayer();

    await act(async () => player.current.play(songs, 4));
    await act(async () => release());
    await frames();

    expect(player.current.current?.title).toBe('Ember');
    expect(titles()).toEqual(['Afterglow', 'Bloom', 'Coast', 'Drift', 'Ember']);
  });

  test('pausing saves the position', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 1));
    await frames();

    mockPlaylist.currentTime = 61.5;
    await act(async () => player.current.toggle());

    await waitFor(async () => expect(await loadQueue(mockDb)).toMatchObject({ index: 1, positionMs: 61500 }));
  });

  test('a new song saves its place in the queue', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 1));
    await frames();

    await act(async () => player.current.next());

    await waitFor(async () => expect(await loadQueue(mockDb)).toMatchObject({ index: 2 }));
  });

  test('going to the background saves the position', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 0));
    await frames();

    mockPlaylist.currentTime = 12;
    const calls = jest.mocked(AppState.addEventListener).mock.calls;
    const onChange = calls[calls.length - 1][1] as (state: AppStateStatus) => void;
    await act(async () => onChange('background'));

    await waitFor(async () => expect(await loadQueue(mockDb)).toMatchObject({ positionMs: 12000 }));
  });

  test('shuffle and repeat changes are saved', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 0));
    await frames();

    await act(async () => player.current.setShuffle(true));
    await frames();
    await act(async () => player.current.cycleRepeat());

    await waitFor(async () => expect(await loadQueue(mockDb)).toMatchObject({ shuffle: true, repeat: 'all', index: 0 }));
    expect(await savedTitles()).toEqual(titles());
    jest.mocked(Math.random).mockRestore();
  });

  test('stopping clears the saved queue', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 0));
    await frames();

    await act(async () => player.current.stop());

    await waitFor(async () => expect(await loadQueue(mockDb)).toBeNull());
  });
});

describe('play next and add to queue', () => {
  const [a, b, c, d, e] = songs;
  const queued = () =>
    titles()
      .map((title) => title[0])
      .join('');

  async function playing(list: SongRow[], start: number) {
    const player = await startPlayer();
    await act(async () => player.current.play(list, start));
    await frames();
    return player;
  }

  test('play next goes after the current song, after earlier play next songs', async () => {
    const player = await playing([a, b, c], 0);

    await act(async () => expect(player.current.playNext(d)).toBe('queued'));
    await act(async () => expect(player.current.playNext(e)).toBe('queued'));

    expect(queued()).toBe('ADEBC');
    expect(player.current.current?.title).toBe('Afterglow');
    await waitFor(async () => expect((await loadQueue(mockDb))?.items.map((item) => item.title[0]).join('')).toBe('ADEBC'));
  });

  test('play next twice on the same song leaves it next', async () => {
    const player = await playing([a, b, c], 0);

    await act(async () => player.current.playNext(d));
    await act(async () => player.current.playNext(d));

    expect(queued()).toBe('ADBC');
  });

  test('after a shuffle toggle, play next goes right after the current song again', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    const player = await playing([a, b, c], 0);
    await act(async () => player.current.playNext(d));

    await act(async () => player.current.setShuffle(true));
    await frames();
    expect(queued()).toBe('ABCD');
    await act(async () => player.current.playNext(e));

    expect(queued()).toBe('AEBCD');
    jest.mocked(Math.random).mockRestore();
  });

  test('play next on the playing song adds a copy after it', async () => {
    const player = await playing([a, b], 0);

    await act(async () => player.current.playNext(a));

    expect(queued()).toBe('AAB');
    await waitFor(async () => expect((await loadQueue(mockDb))?.items).toHaveLength(3));
  });

  test('with shuffle on, a moved song keeps its list place', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    const player = await startPlayer();
    await act(async () => player.current.setShuffle(true));
    await act(async () => player.current.play(songs, 0));
    await frames();

    await act(async () => player.current.playNext(e));
    await waitFor(async () => expect((await loadQueue(mockDb))?.items.map((item) => item.title[0]).join('')).toBe(queued()));
    const saved = await loadQueue(mockDb);
    expect(
      [...saved!.items]
        .sort((x, y) => x.listPosition - y.listPosition)
        .map((item) => item.title[0])
        .join(''),
    ).toBe('ABCDE');

    await act(async () => player.current.setShuffle(false));
    await frames();
    expect(queued()).toBe('ABCDE');
    jest.mocked(Math.random).mockRestore();
  });

  test('play next moves a song already coming up instead of copying it', async () => {
    const player = await playing(songs, 0);

    await act(async () => player.current.playNext(d));

    expect(queued()).toBe('ADBCE');
    await waitFor(async () => {
      const saved = await loadQueue(mockDb);
      expect(saved?.items.map((item) => `${item.title[0]}${item.listPosition}`).join(' ')).toBe('A0 D1 B2 C3 E4');
    });
  });

  test('play next moves a song already played and keeps the current song', async () => {
    const player = await playing(songs, 2);

    await act(async () => player.current.playNext(a));

    expect(queued()).toBe('BCADE');
    expect(player.current.current?.title).toBe('Coast');
    await waitFor(async () => expect(await loadQueue(mockDb)).toMatchObject({ index: 1 }));
  });

  test.each(['playNext', 'addToQueue'] as const)('with nothing playing, %s makes a paused one-song queue', async (action) => {
    const player = await startPlayer();

    await act(async () => expect(player.current[action](d)).toBe('queued'));

    expect(queued()).toBe('D');
    expect(player.current.current?.title).toBe('Drift');
    expect(player.current.playing).toBe(false);
    await waitFor(async () => expect((await loadQueue(mockDb))?.items.map((item) => item.title)).toEqual(['Drift']));
    expect(await mockDb.getAllAsync('SELECT * FROM plays', [])).toEqual([]);
  });

  test('add to queue puts the song at the end', async () => {
    const player = await playing([a, b], 0);

    await act(async () => expect(player.current.addToQueue(e)).toBe('queued'));

    expect(queued()).toBe('ABE');
    await waitFor(async () => expect((await loadQueue(mockDb))?.items).toHaveLength(3));
  });

  test('add to queue leaves a song that is still coming up where it is', async () => {
    const player = await playing(songs, 0);

    await act(async () => expect(player.current.addToQueue(c)).toBe('alreadyQueued'));

    expect(queued()).toBe('ABCDE');
  });

  test('add to queue adds another copy of a song already played', async () => {
    const player = await playing(songs, 1);

    await act(async () => expect(player.current.addToQueue(a)).toBe('queued'));

    expect(queued()).toBe('ABCDEA');
  });

  test('both wait while the queue is still loading', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 0));

    await act(async () => expect(player.current.playNext(d)).toBe('busy'));
    await act(async () => expect(player.current.addToQueue(d)).toBe('busy'));
  });

  test('with shuffle on, play next still goes after the current song, and joins the list after it', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    const player = await startPlayer();
    await act(async () => player.current.setShuffle(true));
    await act(async () => player.current.play([a, b, c], 1));
    await frames();
    const before = queued();

    await act(async () => player.current.playNext(d));
    expect(queued()).toBe(before[0] + 'D' + before.slice(1));

    await act(async () => player.current.setShuffle(false));
    await frames();
    expect(queued()).toBe('ABDC');
    jest.mocked(Math.random).mockRestore();
  });
});

describe('jumping in the queue', () => {
  test('exposes the queue and the current place', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 2));
    await frames();

    expect(player.current.queue.map((song) => song.title)).toEqual(songs.map((song) => song.title));
    expect(player.current.index).toBe(2);
  });

  test('jumpTo plays the song at that place', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 0));
    await frames();
    await act(async () => player.current.toggle());

    await act(async () => player.current.jumpTo(3));

    expect(mockPlaylist.skipTo).toHaveBeenCalledWith(3);
    expect(player.current.current?.title).toBe('Drift');
    expect(player.current.playing).toBe(true);
  });

  test('jumpTo the current song resumes it without starting over', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 1));
    await frames();
    await act(async () => player.current.toggle());
    mockPlaylist.skipTo.mockClear();

    await act(async () => player.current.jumpTo(1));

    expect(mockPlaylist.skipTo).not.toHaveBeenCalled();
    expect(player.current.playing).toBe(true);
  });

  test('jumpTo waits while the queue is loading', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 0));
    mockPlaylist.skipTo.mockClear();

    await act(async () => player.current.jumpTo(3));

    expect(mockPlaylist.skipTo).not.toHaveBeenCalled();
  });
});

describe('removing from the queue', () => {
  const order = () =>
    titles()
      .map((title) => title[0])
      .join('');

  test('removes an upcoming song from the player, the queue and the saved queue', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 1));
    await frames();

    await act(async () => expect(player.current.removeFromQueue(3)).toBe(true));

    expect(order()).toBe('ABCE');
    expect(player.current.queue.map((song) => song.title[0]).join('')).toBe('ABCE');
    expect(player.current.current?.title).toBe('Bloom');
    await waitFor(async () => expect((await loadQueue(mockDb))?.items.map((item) => item.title[0]).join('')).toBe('ABCE'));
  });

  test('leaves the current and played songs alone', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 2));
    await frames();

    await act(async () => expect(player.current.removeFromQueue(2)).toBe(false));
    await act(async () => expect(player.current.removeFromQueue(0)).toBe(false));

    expect(order()).toBe('ABCDE');
  });

  test('waits while the queue is loading', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 0));

    await act(async () => expect(player.current.removeFromQueue(3)).toBe(false));
  });

  test('removing the last Play next song keeps later Play next songs in order', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play([songs[0], songs[1]], 0));
    await frames();
    await act(async () => player.current.playNext(songs[2]));
    await act(async () => player.current.playNext(songs[3]));

    await act(async () => player.current.removeFromQueue(2));
    await act(async () => player.current.playNext(songs[4]));

    expect(order()).toBe('ACEB');
  });
});

describe('moving in the queue', () => {
  const order = () =>
    titles()
      .map((title) => title[0])
      .join('');
  const saved = async () => (await loadQueue(mockDb))?.items.map((item) => item.title[0]).join('');

  test('moves an upcoming song down or up, in the player and the saved queue', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 0));
    await frames();

    await act(async () => expect(player.current.moveInQueue(1, 3)).toBe(true));
    expect(order()).toBe('ACDBE');
    await act(async () => expect(player.current.moveInQueue(4, 1)).toBe(true));
    expect(order()).toBe('AECDB');

    expect(player.current.queue.map((song) => song.title[0]).join('')).toBe('AECDB');
    expect(player.current.current?.title).toBe('Afterglow');
    await waitFor(async () => expect(await saved()).toBe('AECDB'));
  });

  test('only moves among the upcoming songs', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 2));
    await frames();

    await act(async () => expect(player.current.moveInQueue(3, 2)).toBe(false));
    await act(async () => expect(player.current.moveInQueue(2, 4)).toBe(false));
    await act(async () => expect(player.current.moveInQueue(3, 5)).toBe(false));
    await act(async () => expect(player.current.moveInQueue(3, 3)).toBe(false));

    expect(order()).toBe('ABCDE');
  });

  test('waits while the queue is loading', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 0));

    await act(async () => expect(player.current.moveInQueue(1, 2)).toBe(false));
  });

  test('with shuffle off, a move also changes the unshuffled order', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 0));
    await frames();

    await act(async () => player.current.moveInQueue(4, 1));
    await act(async () => player.current.setShuffle(true));
    await frames();
    await act(async () => player.current.setShuffle(false));
    await frames();

    expect(order()).toBe('AEBCD');
    jest.mocked(Math.random).mockRestore();
  });

  test('after a move, play next goes right after the current song', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play([songs[0], songs[1], songs[2]], 0));
    await frames();
    await act(async () => player.current.playNext(songs[3]));

    await act(async () => player.current.moveInQueue(1, 3));
    await act(async () => player.current.playNext(songs[4]));

    expect(order()).toBe('AEBCD');
  });
});

describe('a song whose file is missing', () => {
  const playing = () => fakeAudio.latest!;
  const order = () =>
    playing()
      .sources.map((s) => s.uri.split('/').pop()!.replace('.mp3', '')[0])
      .join('');

  test('is taken out of the queue, said, and the next song plays on a fresh player', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 1));
    await frames();
    const before = playing();

    await act(async () => before.failToOpen());
    await act(async () => before.emit());
    await frames();

    expect(playing()).not.toBe(before);
    expect(order()).toBe('ACDE');
    expect(player.current.current?.title).toBe('Coast');
    expect(playing().playing).toBe(true);
    expect(announce).toHaveBeenCalledWith('Bloom couldn’t be found and was skipped');
    await waitFor(async () => expect((await loadQueue(mockDb))?.items.map((item) => item.title[0]).join('')).toBe('ACDE'));
    expect(await mockDb.getAllAsync('SELECT id FROM songs WHERE id = 2', [])).toEqual([{ id: 2 }]);
    announce.mockRestore();
  });

  test('every copy of it leaves the queue', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play([songs[0], songs[1], songs[2]], 1));
    await frames();
    await act(async () => player.current.addToQueue(songs[1]));
    expect(order()).toBe('ABCB');

    await act(async () => playing().failToOpen());
    await frames();

    expect(order()).toBe('AC');
    expect(player.current.current?.title).toBe('Coast');
    expect(player.current.index).toBe(1);
  });

  test('the last song missing with Repeat off stops playback', async () => {
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    const player = await startPlayer();
    await act(async () => player.current.play([songs[0], songs[1]], 1));
    await frames();

    await act(async () => playing().failToOpen());
    await frames();

    expect(player.current.current).toBeNull();
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith('Bloom couldn’t be found and was skipped');
    await waitFor(async () => expect(await loadQueue(mockDb)).toBeNull());
    jest.mocked(AccessibilityInfo.announceForAccessibility).mockRestore();
  });

  test('found on reaching it by Next, the right song is skipped', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 0));
    await frames();

    await act(async () => {
      playing().next();
      playing().failToOpen();
    });
    await frames();

    expect(order()).toBe('ACDE');
    expect(player.current.current?.title).toBe('Coast');
  });

  test('with Repeat all, a missing last song wraps to the first', async () => {
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    const player = await startPlayer();
    await act(async () => player.current.cycleRepeat());
    await act(async () => player.current.play([songs[0], songs[1], songs[2]], 2));
    await frames();

    await act(async () => playing().failToOpen());
    await frames();

    expect(order()).toBe('AB');
    expect(player.current.current?.title).toBe('Afterglow');
    jest.mocked(AccessibilityInfo.announceForAccessibility).mockRestore();
  });

  test('in a restored queue, it is skipped without starting playback', async () => {
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    await saveQueue(mockDb, {
      items: [1, 2, 3].map((songId, i) => ({ songId, listPosition: i })),
      index: 0,
      positionMs: 0,
      shuffle: false,
      repeat: 'off',
    });
    const player = await startPlayer();
    await waitFor(() => expect(player.current.current?.title).toBe('Afterglow'));
    await frames();

    await act(async () => playing().failToOpen());
    await frames();

    expect(order()).toBe('BC');
    expect(player.current.current?.title).toBe('Bloom');
    expect(playing().playing).toBe(false);
    jest.mocked(AccessibilityInfo.announceForAccessibility).mockRestore();
  });

  test('a paused song that turns out missing skips without starting playback', async () => {
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 0));
    await frames();
    await act(async () => player.current.toggle());

    await act(async () => {
      playing().next();
      playing().failToOpen();
    });
    await frames();

    expect(player.current.current?.title).toBe('Coast');
    expect(playing().playing).toBe(false);
    jest.mocked(AccessibilityInfo.announceForAccessibility).mockRestore();
  });

  test('other playback errors still stop playback', async () => {
    const player = await startPlayer();
    await act(async () => player.current.play(songs, 1));
    await frames();

    await act(async () => playing().failToOpen(1000));

    expect(player.current.current).toBeNull();
  });
});
