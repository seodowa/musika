import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { Directory } from 'expo-file-system';
import { Alert } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { openMemoryDb } from '../../../jest/node-sqlite';
import LocalFoldersScreen from '@/app/local-folders';
import * as library from '@/controllers/library';
import { scanSummary } from '@/controllers/local-folders';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';

const MUSIC = 'content://com.android.externalstorage.documents/tree/primary%3AMusic';

type Entry = { uri: string; name: string };

let mockDb: Db;
const mockListing = jest.fn<(uri: string) => Entry[]>();
const mockExists = jest.fn((_uri: string) => true);

jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
const mockFocus = jest.fn<(effect: () => (() => void) | void) => void>();
const mockReadTags = jest.fn(async (_uri: string) => ({}));
jest.mock('expo-router', () => ({
  router: { navigate: jest.fn() },
  useFocusEffect: (effect: () => (() => void) | void) => mockFocus(effect),
}));
jest.mock('@/models/audio-tags', () => ({ readTags: (uri: string) => mockReadTags(uri) }));
jest.mock('expo-file-system', () => {
  class MockDirectory {
    static pickDirectoryAsync = jest.fn();
    uri: string;
    constructor(mockUri: string) {
      this.uri = mockUri;
    }
    get exists() {
      return mockExists(this.uri);
    }
    list() {
      return mockListing(this.uri);
    }
  }
  return { Directory: MockDirectory };
});

const pickDirectoryAsync = Directory.pickDirectoryAsync as unknown as jest.Mock<() => Promise<{ uri: string }>>;
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, bottom: 0, left: 0, right: 0 } };
const song = (name: string): Entry => ({ uri: `${MUSIC}/document/${name}`, name });

beforeEach(async () => {
  ({ db: mockDb } = openMemoryDb());
  await migrate(mockDb);
  pickDirectoryAsync.mockReset();
  mockListing.mockReset();
  mockExists.mockReset().mockReturnValue(true);
  mockFocus.mockClear();
  mockReadTags.mockClear();
});

async function leaveScreen() {
  const cleanup = mockFocus.mock.lastCall?.[0]();
  await act(async () => cleanup?.());
}

async function open() {
  const user = userEvent.setup();
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <LocalFoldersScreen />
    </SafeAreaProvider>,
  );
  await screen.findByText('No folders yet.');
  return user;
}

describe('scanSummary', () => {
  test.each([
    [{ added: 12, updated: 0, removed: 0, failed: 0, unsized: 0 }, 'Added 12 songs from Music.'],
    [
      { added: 1, updated: 0, removed: 2, failed: 1, unsized: 0 },
      'Added 1 song from Music. Removed 2 songs no longer in Music. 1 file’s details couldn’t be read. If it’s new, it’s named after the file.',
    ],
    [{ added: 0, updated: 0, removed: 0, failed: 3, unsized: 0 }, '3 files’ details couldn’t be read. New ones are named after the file.'],
    [{ added: 0, updated: 4, removed: 0, failed: 0, unsized: 0 }, 'Updated 4 songs.'],
    [
      { added: 0, updated: 0, removed: 0, failed: 0, unsized: 1 },
      '1 file couldn’t be scanned for tags because the phone didn’t report its size.',
    ],
    [
      { added: 2, updated: 0, removed: 0, failed: 0, unsized: 2 },
      'Added 2 songs from Music. 2 files couldn’t be scanned for tags because the phone didn’t report their size.',
    ],
    [{ added: 0, updated: 0, removed: 0, failed: 0, unsized: 0 }, 'Music is up to date.'],
  ])('%j → %s', (result, text) => {
    expect(scanSummary('Music', result)).toBe(text);
  });
});

test('adding a folder scans it and lists it with its songs', async () => {
  pickDirectoryAsync.mockResolvedValue({ uri: MUSIC });
  mockListing.mockReturnValue([song('a.mp3'), song('b.flac'), song('cover.jpg')]);
  const user = await open();

  await user.press(screen.getByRole('button', { name: 'Add folder' }));

  expect(await screen.findByText('Added 2 songs from Music.')).toBeTruthy();
  expect(await screen.findByLabelText('Music, 2 songs')).toBeTruthy();
});

test('leaving and coming back during a scan still shows it is scanning', async () => {
  let finish = () => {};
  mockReadTags.mockImplementationOnce(() => new Promise((resolve) => (finish = () => resolve({}))));
  pickDirectoryAsync.mockResolvedValue({ uri: MUSIC });
  mockListing.mockReturnValue([song('a.mp3')]);
  const user = await open();

  await user.press(screen.getByRole('button', { name: 'Add folder' }));
  await waitFor(() => expect(mockReadTags).toHaveBeenCalled());
  await leaveScreen();

  expect(screen.getByText('Scanning Music…')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Add folder' }).props.accessibilityState).toMatchObject({ disabled: true });

  await act(async () => finish());
  expect(await screen.findByText('Added 1 song from Music.')).toBeTruthy();
});

test('leaving after a scan clears its result', async () => {
  pickDirectoryAsync.mockResolvedValue({ uri: MUSIC });
  mockListing.mockReturnValue([song('a.mp3')]);
  const user = await open();
  await user.press(screen.getByRole('button', { name: 'Add folder' }));
  await screen.findByText('Added 1 song from Music.');

  await leaveScreen();

  expect(screen.queryByText('Added 1 song from Music.')).toBeNull();
});

test('cancelling the picker changes nothing and shows no error', async () => {
  pickDirectoryAsync.mockRejectedValue(
    Object.assign(new Error('The file picker was cancelled by the user'), { code: 'ERR_PICKER_CANCELLED' }),
  );
  const user = await open();

  await user.press(screen.getByRole('button', { name: 'Add folder' }));

  expect(screen.getByText('No folders yet.')).toBeTruthy();
  expect(screen.queryByText(/Couldn’t/)).toBeNull();
});

test('scanning again picks up new files and drops missing ones', async () => {
  pickDirectoryAsync.mockResolvedValue({ uri: MUSIC });
  mockListing.mockReturnValue([song('a.mp3'), song('b.mp3')]);
  const user = await open();
  await user.press(screen.getByRole('button', { name: 'Add folder' }));
  await screen.findByLabelText('Music, 2 songs');

  mockListing.mockReturnValue([song('b.mp3'), song('c.mp3'), song('d.mp3')]);
  await user.press(screen.getByRole('button', { name: 'Scan Music again' }));

  expect(await screen.findByText('Added 2 songs from Music. Removed 1 song no longer in Music.')).toBeTruthy();
  expect(await screen.findByLabelText('Music, 3 songs')).toBeTruthy();
});

test('a folder whose storage is gone keeps its songs and says to reconnect it', async () => {
  pickDirectoryAsync.mockResolvedValue({ uri: MUSIC });
  mockListing.mockReturnValue([song('a.mp3'), song('b.mp3')]);
  const user = await open();
  await user.press(screen.getByRole('button', { name: 'Add folder' }));
  await screen.findByLabelText('Music, 2 songs');

  mockExists.mockReturnValue(false);
  mockListing.mockReturnValue([]);
  await user.press(screen.getByRole('button', { name: 'Scan Music again' }));

  expect(await screen.findByText('Couldn’t reach Music. If it’s on an SD card or USB drive, connect it and scan again.')).toBeTruthy();
  expect(screen.getByLabelText('Music, 2 songs')).toBeTruthy();
});

test('a folder that suddenly lists no songs keeps them and says what to do', async () => {
  pickDirectoryAsync.mockResolvedValue({ uri: MUSIC });
  mockListing.mockReturnValue([song('a.mp3')]);
  const user = await open();
  await user.press(screen.getByRole('button', { name: 'Add folder' }));
  await screen.findByLabelText('Music, 1 song');

  mockListing.mockReturnValue([]);
  await user.press(screen.getByRole('button', { name: 'Scan Music again' }));

  expect(await screen.findByText('Couldn’t read Music. If it was moved or deleted, remove it and add it again.')).toBeTruthy();
  expect(screen.getByLabelText('Music, 1 song')).toBeTruthy();
});

test('a folder that can no longer be read says what to do', async () => {
  pickDirectoryAsync.mockResolvedValue({ uri: MUSIC });
  mockListing.mockImplementation(() => {
    throw new Error('Permission denial');
  });
  const user = await open();

  await user.press(screen.getByRole('button', { name: 'Add folder' }));

  expect(await screen.findByText('Couldn’t read Music. If it was moved or deleted, remove it and add it again.')).toBeTruthy();
});

test('removing asks first, then removes the folder', async () => {
  pickDirectoryAsync.mockResolvedValue({ uri: MUSIC });
  mockListing.mockReturnValue([song('a.mp3')]);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const user = await open();
  await user.press(screen.getByRole('button', { name: 'Add folder' }));
  await screen.findByLabelText('Music, 1 song');

  await user.press(screen.getByRole('button', { name: 'Remove Music' }));

  expect(alert).toHaveBeenCalledWith('Remove Music?', expect.stringContaining('files stay on your phone'), expect.any(Array));
  expect(screen.getByLabelText('Music, 1 song')).toBeTruthy();

  const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
  buttons.find((b) => b.text === 'Remove')!.onPress!();

  await waitFor(() => expect(screen.getByText('No folders yet.')).toBeTruthy());
  alert.mockRestore();
});

test('a folder that can’t be saved says so', async () => {
  pickDirectoryAsync.mockResolvedValue({ uri: MUSIC });
  const user = await open();
  const runAsync = mockDb.runAsync.bind(mockDb);
  jest
    .spyOn(mockDb, 'runAsync')
    .mockImplementation((sql, params) =>
      sql.includes('INSERT INTO scan_paths') ? Promise.reject(new Error('disk full')) : runAsync(sql, params),
    );

  await user.press(screen.getByRole('button', { name: 'Add folder' }));

  expect(await screen.findByText('Couldn’t add Music. Try again.')).toBeTruthy();
  expect(screen.getByText('No folders yet.')).toBeTruthy();
});

test('a folder that can’t be removed says so and stays listed', async () => {
  pickDirectoryAsync.mockResolvedValue({ uri: MUSIC });
  mockListing.mockReturnValue([song('a.mp3')]);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const user = await open();
  await user.press(screen.getByRole('button', { name: 'Add folder' }));
  await screen.findByLabelText('Music, 1 song');
  const runAsync = mockDb.runAsync.bind(mockDb);
  jest
    .spyOn(mockDb, 'runAsync')
    .mockImplementation((sql, params) =>
      sql.includes('DELETE FROM scan_paths') ? Promise.reject(new Error('locked')) : runAsync(sql, params),
    );

  await user.press(screen.getByRole('button', { name: 'Remove Music' }));
  const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
  buttons.find((b) => b.text === 'Remove')!.onPress!();

  expect(await screen.findByText('Couldn’t remove Music. Try again.')).toBeTruthy();
  expect(screen.getByLabelText('Music, 1 song')).toBeTruthy();
  alert.mockRestore();
});

test('a folder inside one already added is refused', async () => {
  pickDirectoryAsync.mockResolvedValue({ uri: MUSIC });
  mockListing.mockReturnValue([song('a.mp3')]);
  const user = await open();
  await user.press(screen.getByRole('button', { name: 'Add folder' }));
  await screen.findByLabelText('Music, 1 song');

  pickDirectoryAsync.mockResolvedValue({ uri: `${MUSIC}%2FRock` });
  await user.press(screen.getByRole('button', { name: 'Add folder' }));

  expect(await screen.findByText('Rock is already scanned as part of Music.')).toBeTruthy();
  expect(screen.queryByLabelText(/^Rock,/)).toBeNull();
});

test('a folder holding one already added is refused', async () => {
  pickDirectoryAsync.mockResolvedValue({ uri: `${MUSIC}%2FRock` });
  mockListing.mockReturnValue([song('a.mp3')]);
  const user = await open();
  await user.press(screen.getByRole('button', { name: 'Add folder' }));
  await screen.findByLabelText('Rock, 1 song');

  pickDirectoryAsync.mockResolvedValue({ uri: MUSIC });
  await user.press(screen.getByRole('button', { name: 'Add folder' }));

  expect(await screen.findByText('Music holds Rock, which is already added. Remove Rock first, then add Music.')).toBeTruthy();
  expect(screen.queryByLabelText(/^Music,/)).toBeNull();
});

test('the Library is told when a scan or removal finishes', async () => {
  const changed = jest.spyOn(library, 'libraryChanged');
  pickDirectoryAsync.mockResolvedValue({ uri: MUSIC });
  mockListing.mockReturnValue([song('a.mp3')]);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const user = await open();

  await user.press(screen.getByRole('button', { name: 'Add folder' }));
  await screen.findByLabelText('Music, 1 song');
  expect(changed).toHaveBeenCalledTimes(1);

  await user.press(screen.getByRole('button', { name: 'Remove Music' }));
  const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
  buttons.find((b) => b.text === 'Remove')!.onPress!();
  await screen.findByText('No folders yet.');
  expect(changed).toHaveBeenCalledTimes(2);
  alert.mockRestore();
});
