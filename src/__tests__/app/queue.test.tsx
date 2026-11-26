import { beforeEach, expect, jest, test } from '@jest/globals';
import { userEvent } from '@testing-library/react-native';
import { Slot } from 'expo-router';
import { useEffect } from 'react';
import { act, renderRouter, screen } from 'expo-router/testing-library';

import { fakeAudio } from '../../../jest/fake-audio';
import { openMemoryDb } from '../../../jest/node-sqlite';
import QueueScreen from '@/app/queue';
import { PlayerProvider, usePlayer } from '@/controllers/player';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';
import type { SongRow } from '@/models/songs';

let mockDb: Db;

jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));

const songs: SongRow[] = ['Afterglow', 'Bloom', 'Coast'].map((title, i) => ({
  id: i + 1,
  title,
  artistName: i === 1 ? null : 'Northbound Static',
  albumTitle: null,
  durationMs: null,
  artworkPath: null,
  fileUri: `content://music/${title}.mp3`,
}));

let pendingFrames: FrameRequestCallback[] = [];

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
  pendingFrames = [];
  jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((callback: FrameRequestCallback) => {
    pendingFrames.push(callback);
    return pendingFrames.length;
  });
});

let player: ReturnType<typeof usePlayer>;

function Capture() {
  const current = usePlayer();
  useEffect(() => {
    player = current;
  }, [current]);
  return null;
}

function WithPlayer() {
  return (
    <PlayerProvider>
      <Capture />
      <Slot />
    </PlayerProvider>
  );
}

async function openQueue() {
  await renderRouter({ _layout: WithPlayer, index: QueueScreen });
  return userEvent.setup();
}

async function playFrom(start: number) {
  await act(async () => player.play(songs, start));
  await act(async () => {
    for (let i = 0; i < 5; i++) {
      pendingFrames.splice(0).forEach((callback) => callback(0));
      await Promise.resolve();
    }
  });
}

test('with nothing queued, says how songs get there', async () => {
  await openQueue();

  expect(screen.getByRole('header', { name: 'Queue' })).toBeTruthy();
  expect(screen.getByText('Nothing in the queue')).toBeTruthy();
  expect(screen.getByText('Songs you play, or add with Play next and Add to queue, will appear here.')).toBeTruthy();
});

test('lists played songs, the current song and what comes next, in order', async () => {
  await openQueue();

  await playFrom(1);

  expect(screen.getByRole('button', { name: 'Afterglow, Northbound Static, played' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Bloom, Unknown artist, now playing' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Coast, Northbound Static' })).toBeTruthy();
  expect(screen.queryByText('Nothing in the queue')).toBeNull();
});

test('tapping a song plays it from the queue', async () => {
  const user = await openQueue();
  await playFrom(0);

  await user.press(screen.getByRole('button', { name: 'Coast, Northbound Static' }));

  expect(fakeAudio.latest!.skipTo).toHaveBeenCalledWith(2);
  expect(screen.getByRole('button', { name: 'Coast, Northbound Static, now playing' })).toBeTruthy();
});
