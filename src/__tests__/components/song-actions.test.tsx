import { beforeEach, expect, jest, test } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';
import { Platform, ToastAndroid } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SongActions } from '@/components/song-actions';
import type { QueueResult } from '@/controllers/player';
import type { SongRow } from '@/models/songs';

const mockPlayer = {
  playNext: jest.fn<(song: SongRow) => QueueResult>(),
  addToQueue: jest.fn<(song: SongRow) => QueueResult>(),
};

jest.mock('@/controllers/player', () => ({ usePlayer: () => mockPlayer }));

const song: SongRow = {
  id: 7,
  title: 'Glass Hours',
  artistName: 'Northbound Static',
  albumTitle: null,
  durationMs: null,
  artworkPath: null,
  fileUri: 'content://music/glass-hours.mp3',
};
const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, bottom: 34, left: 0, right: 0 },
};

const toast = jest.spyOn(ToastAndroid, 'show').mockImplementation(() => {});

beforeEach(() => {
  jest.replaceProperty(Platform, 'OS', 'android');
  toast.mockClear();
  mockPlayer.playNext.mockReset().mockReturnValue('queued');
  mockPlayer.addToQueue.mockReset().mockReturnValue('queued');
});

async function renderSheet(shown: SongRow | null = song) {
  const onClose = jest.fn();
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SongActions song={shown} onClose={onClose} />
    </SafeAreaProvider>,
  );
  return { onClose, user: userEvent.setup() };
}

test('is headed by the song and closes from outside', async () => {
  const { user, onClose } = await renderSheet();

  expect(screen.getByRole('header', { name: 'Glass Hours' })).toBeTruthy();
  await user.press(screen.getByRole('button', { name: 'Close song menu' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('shows nothing without a song', async () => {
  await renderSheet(null);

  expect(screen.queryByRole('button', { name: 'Play next' })).toBeNull();
});

test('play next queues the song, says so and closes', async () => {
  const { user, onClose } = await renderSheet();

  await user.press(screen.getByRole('button', { name: 'Play next' }));

  expect(mockPlayer.playNext).toHaveBeenCalledWith(song);
  expect(toast).toHaveBeenCalledWith('Glass Hours will play next', ToastAndroid.SHORT);
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('add to queue says when the song is added, already queued, or the queue is busy', async () => {
  const { user } = await renderSheet();
  const messages: [QueueResult, string][] = [
    ['queued', 'Added Glass Hours to the queue'],
    ['alreadyQueued', 'Song already in queue'],
    ['busy', 'Your queue is still loading. Try again in a moment.'],
  ];

  for (const [result, message] of messages) {
    mockPlayer.addToQueue.mockReturnValueOnce(result);
    await user.press(screen.getByRole('button', { name: 'Add to queue' }));
    expect(toast).toHaveBeenLastCalledWith(message, ToastAndroid.SHORT);
  }
});
