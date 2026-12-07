import { beforeEach, expect, jest, test } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';
import { Platform, ToastAndroid } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { openMemoryDb } from '../../../jest/node-sqlite';
import { NewPlaylistButton } from '@/components/new-playlist-button';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';
import { listPlaylists } from '@/models/playlists';

let mockDb: Db;

jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('@/controllers/player', () => ({ useMiniPlayerShown: () => false }));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, bottom: 34, left: 0, right: 0 },
};
const toast = jest.spyOn(ToastAndroid, 'show').mockImplementation(() => {});

beforeEach(async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  toast.mockClear();
  mockDb = openMemoryDb().db;
  await migrate(mockDb);
});

async function renderButton() {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <NewPlaylistButton />
    </SafeAreaProvider>,
  );
  return userEvent.setup();
}

test('is a button labelled New playlist', async () => {
  await renderButton();

  expect(screen.getByRole('button', { name: 'New playlist' })).toBeTruthy();
});

test('Create stays off while the name is blank or only spaces', async () => {
  const user = await renderButton();
  await user.press(screen.getByRole('button', { name: 'New playlist' }));

  expect(screen.getByRole('button', { name: 'Create', disabled: true })).toBeTruthy();
  await user.type(screen.getByLabelText('Playlist name'), '   ');
  expect(screen.getByRole('button', { name: 'Create', disabled: true })).toBeTruthy();
});

test('Create stores the trimmed playlist, says so and closes the sheet', async () => {
  const user = await renderButton();
  await user.press(screen.getByRole('button', { name: 'New playlist' }));
  await user.type(screen.getByLabelText('Playlist name'), '  Road trip  ');

  await user.press(screen.getByRole('button', { name: 'Create' }));

  expect((await listPlaylists(mockDb, 'name')).map((p) => p.name)).toEqual(['Road trip']);
  expect(toast).toHaveBeenCalledWith('Playlist created', ToastAndroid.SHORT);
  expect(screen.queryByLabelText('Playlist name')).toBeNull();
});

test('a failed create keeps the sheet open and the typed name, and says so', async () => {
  const user = await renderButton();
  await user.press(screen.getByRole('button', { name: 'New playlist' }));
  await user.type(screen.getByLabelText('Playlist name'), 'Road trip');
  await mockDb.execAsync('DROP TABLE playlists;');

  await user.press(screen.getByRole('button', { name: 'Create' }));

  expect(toast).toHaveBeenCalledWith('Couldn’t create the playlist', ToastAndroid.SHORT);
  expect(screen.getByLabelText('Playlist name').props.value).toBe('Road trip');
});

test('reopening the sheet after closing it shows an empty name', async () => {
  const user = await renderButton();
  await user.press(screen.getByRole('button', { name: 'New playlist' }));
  await user.type(screen.getByLabelText('Playlist name'), 'Road trip');
  await user.press(screen.getByRole('button', { name: 'Close new playlist' }));

  await user.press(screen.getByRole('button', { name: 'New playlist' }));

  expect(screen.getByLabelText('Playlist name').props.value).toBe('');
});
