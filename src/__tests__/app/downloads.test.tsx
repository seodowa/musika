import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, userEvent, waitFor } from '@testing-library/react-native';
import { renderRouter, screen } from 'expo-router/testing-library';

import { openMemoryDb } from '../../../jest/node-sqlite';
import DownloadsScreen from '@/app/downloads';
import SettingsScreen from '@/app/settings';
import AppTabs from '@/components/app-tabs';
import type { Db } from '@/models/db';
import { enqueueDownload, loadDownloadPrefs, saveDownloadPrefs } from '@/models/downloads';
import { migrate } from '@/models/migrations';
import { addSong } from '@/models/songs';
import { findOrCreateArtist } from '@/models/artists';
import { Alert } from 'react-native';

let mockDb: Db;

jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('expo-file-system', () =>
  jest.requireActual<typeof import('../../../jest/fake-file-system')>('../../../jest/fake-file-system').expoFileSystemMock,
);
const mockStarted: string[] = [];
const mockPaused: string[] = [];
let mockProgress: (fraction: number) => void = () => {};

jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  getItemAsync: async () => JSON.stringify({ url: 'https://music.example.com', key: 'k'.repeat(32) }),
}));
jest.mock('expo-network', () => ({
  NetworkStateType: { WIFI: 'WIFI', CELLULAR: 'CELLULAR' },
  getNetworkStateAsync: async () => ({ type: 'CELLULAR', isConnected: true }),
  addNetworkStateListener: () => ({ remove: () => {} }),
}));
jest.mock('@/controllers/download-worker', () => ({
  startDownload: (
    _db: unknown,
    download: { song: { videoId: string } },
    _settings: unknown,
    onProgress: (fraction: number) => void,
  ) => {
    mockStarted.push(download.song.videoId);
    mockProgress = onProgress;
    return { done: new Promise(() => {}), pause: () => mockPaused.push(download.song.videoId), cancel: () => {} };
  },
}));

beforeEach(async () => {
  ({ db: mockDb } = openMemoryDb());
  await migrate(mockDb);
  mockStarted.length = 0;
  mockPaused.length = 0;
});

async function openDownloads() {
  const user = userEvent.setup();
  const router = await renderRouter(
    { _layout: AppTabs, index: () => null, search: () => null, settings: SettingsScreen, downloads: DownloadsScreen },
    { initialUrl: '/downloads' },
  );
  await screen.findByLabelText('Download on Wi-Fi only');
  return { user, router };
}

test('Settings opens Downloads', async () => {
  const user = userEvent.setup();
  const router = await renderRouter(
    { _layout: AppTabs, index: () => null, search: () => null, settings: SettingsScreen, downloads: DownloadsScreen },
    { initialUrl: '/settings' },
  );

  await user.press(screen.getByRole('link', { name: 'Downloads' }));

  expect(router.getPathname()).toBe('/downloads');
  expect(await screen.findByLabelText('Download on Wi-Fi only')).toBeTruthy();
});

test('shows the saved download settings', async () => {
  await openDownloads();

  expect(screen.getByLabelText('Download on Wi-Fi only').props.value).toBe(false);
  expect(screen.getByRole('radio', { name: 'Normal' }).props.accessibilityState).toMatchObject({ checked: true });
});

test('saves Wi-Fi only and the audio quality', async () => {
  const { user } = await openDownloads();

  await fireEvent(screen.getByLabelText('Download on Wi-Fi only'), 'valueChange', true);
  await user.press(screen.getByRole('radio', { name: 'High' }));

  expect(await loadDownloadPrefs(mockDb)).toEqual({ quality: 'high', wifiOnly: true });
  expect(screen.getByRole('radio', { name: 'High' }).props.accessibilityState).toMatchObject({ checked: true });
});

test('Back to Settings returns to Settings', async () => {
  const { user, router } = await openDownloads();

  await user.press(screen.getByRole('button', { name: 'Back to Settings' }));

  expect(router.getPathname()).toBe('/settings');
});

test('turning Wi-Fi only off on mobile data starts waiting downloads', async () => {
  await saveDownloadPrefs(mockDb, { quality: 'normal', wifiOnly: true });
  await enqueueDownload(mockDb, { videoId: 'BSTsnWoslP4', title: 'Bohemian Rhapsody', artist: null, album: null, durationMs: null, artworkUrl: null }, 'normal');
  await openDownloads();
  expect(mockStarted).toEqual([]);

  await fireEvent(screen.getByLabelText('Download on Wi-Fi only'), 'valueChange', false);

  await waitFor(() => expect(mockStarted).toEqual(['BSTsnWoslP4']));
});

const song = (videoId: string, title: string) => ({ videoId, title, artist: null, album: null, durationMs: null, artworkUrl: null });

test('lists downloads in progress, and Pause all pauses each one', async () => {
  await enqueueDownload(mockDb, song('aaaaaaaaaaa', 'Undertow'), 'normal', 1);
  await enqueueDownload(mockDb, song('bbbbbbbbbbb', 'Salt Window'), 'normal', 2);
  const { user } = await openDownloads();
  await waitFor(() => expect(mockStarted).toEqual(['aaaaaaaaaaa']));

  expect(screen.getByLabelText('Salt Window, Waiting')).toBeTruthy();
  await act(async () => mockProgress(0.42));
  expect(await screen.findByLabelText('Undertow, 42%')).toBeTruthy();
  await user.press(screen.getByRole('button', { name: 'Pause all' }));

  expect(mockPaused).toEqual(['aaaaaaaaaaa']);
  expect(await screen.findByLabelText('Salt Window, Paused')).toBeTruthy();
});

test('Resume all restarts paused and failed downloads, and failures say why', async () => {
  await enqueueDownload(mockDb, song('aaaaaaaaaaa', 'Undertow'), 'normal', 1);
  await enqueueDownload(mockDb, song('bbbbbbbbbbb', 'Salt Window'), 'normal', 2);
  await mockDb.runAsync(`UPDATE downloads SET state = 'paused' WHERE yt_video_id = 'aaaaaaaaaaa'`, []);
  await mockDb.runAsync(`UPDATE downloads SET state = 'failed', error = 'unauthorized' WHERE yt_video_id = 'bbbbbbbbbbb'`, []);
  const { user } = await openDownloads();

  expect(await screen.findByLabelText(/Salt Window, The server didn’t accept the access key/)).toBeTruthy();
  await user.press(screen.getByRole('button', { name: 'Resume all' }));

  await waitFor(() => expect(mockStarted).toEqual(['aaaaaaaaaaa']));
  expect(await screen.findByLabelText('Salt Window, Waiting')).toBeTruthy();
});

test('shows no In progress section when nothing is downloading', async () => {
  await openDownloads();

  expect(screen.queryByText('In progress')).toBeNull();
});

async function addDownloaded(title: string, videoId: string, size: number) {
  const artistId = await findOrCreateArtist(mockDb, 'Harbor Lights');
  return addSong(mockDb, {
    source: 'youtube',
    ytVideoId: videoId,
    quality: 'normal',
    title,
    artistId,
    fileUri: `file:///docs/downloads/${videoId}.m4a`,
    stamp: { size, modifiedAt: 1 },
  });
}

test('shows how many songs are downloaded, their size and the free space', async () => {
  await addDownloaded('Undertow', 'aaaaaaaaaaa', 7_600_000);
  await addDownloaded('Breakwater', 'bbbbbbbbbbb', 8_400_000);
  await openDownloads();

  expect(await screen.findByText('2 songs · 16.0 MB')).toBeTruthy();
  expect(screen.getByText('8.2 GB free')).toBeTruthy();
  expect(screen.getByLabelText('Undertow, Harbor Lights · 7.6 MB')).toBeTruthy();
});

test('removing a download asks first, then deletes it', async () => {
  await addDownloaded('Undertow', 'aaaaaaaaaaa', 7_600_000);
  const alert = jest.spyOn(Alert, 'alert');
  const { user } = await openDownloads();

  await user.press(await screen.findByRole('button', { name: 'Remove download of Undertow' }));
  const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
  await act(async () => buttons.find((button) => button.text === 'Remove')?.onPress?.());

  await waitFor(() => expect(screen.queryByLabelText(/^Undertow,/)).toBeNull());
  expect(await mockDb.getAllAsync('SELECT * FROM songs', [])).toEqual([]);
  expect(screen.getByText('0 songs · 0.0 MB')).toBeTruthy();
});
