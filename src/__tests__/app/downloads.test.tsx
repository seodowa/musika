import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, userEvent, waitFor } from '@testing-library/react-native';
import { renderRouter, screen } from 'expo-router/testing-library';

import { openMemoryDb } from '../../../jest/node-sqlite';
import DownloadsScreen from '@/app/downloads';
import AppTabs from '@/components/app-tabs';
import type { Db } from '@/models/db';
import { enqueueDownload, loadDownloadPrefs, saveDownloadPrefs } from '@/models/downloads';
import { migrate } from '@/models/migrations';

let mockDb: Db;

jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
const mockStarted: string[] = [];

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
  startDownload: (_db: unknown, download: { song: { videoId: string } }) => {
    mockStarted.push(download.song.videoId);
    return { done: new Promise(() => {}), pause: () => {}, cancel: () => {} };
  },
}));

beforeEach(async () => {
  ({ db: mockDb } = openMemoryDb());
  await migrate(mockDb);
  mockStarted.length = 0;
});

async function openDownloads() {
  const user = userEvent.setup();
  const router = await renderRouter(
    { _layout: AppTabs, index: () => null, search: () => null, profile: () => null, downloads: DownloadsScreen },
    { initialUrl: '/downloads' },
  );
  await screen.findByLabelText('Download on Wi-Fi only');
  return { user, router };
}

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

test('Back to Search returns to Search', async () => {
  const { user, router } = await openDownloads();

  await user.press(screen.getByRole('button', { name: 'Back to Search' }));

  expect(router.getPathname()).toBe('/search');
});

test('turning Wi-Fi only off on mobile data starts waiting downloads', async () => {
  await saveDownloadPrefs(mockDb, { quality: 'normal', wifiOnly: true });
  await enqueueDownload(mockDb, { videoId: 'BSTsnWoslP4', title: 'Bohemian Rhapsody', artist: null, album: null, durationMs: null, artworkUrl: null }, 'normal');
  await openDownloads();
  expect(mockStarted).toEqual([]);

  await fireEvent(screen.getByLabelText('Download on Wi-Fi only'), 'valueChange', false);

  await waitFor(() => expect(mockStarted).toEqual(['BSTsnWoslP4']));
});
