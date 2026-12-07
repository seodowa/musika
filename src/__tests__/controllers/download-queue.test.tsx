import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { fakeFiles as mockFiles } from '../../../jest/fake-file-system';
import { openMemoryDb } from '../../../jest/node-sqlite';
import { DownloadQueueProvider, useDownloadQueue } from '@/controllers/download-queue';
import * as library from '@/controllers/library';
import * as downloads from '@/models/downloads';
import type { DownloadOutcome } from '@/controllers/download-worker';
import type { Db } from '@/models/db';
import { enqueueDownload, listDownloads, removeDownload, saveDownloadPrefs, type Download } from '@/models/downloads';
import { migrate } from '@/models/migrations';
import type { RemoteSong } from '@/models/musika-api';

let mockDb: Db;
let mockNetworkType = 'WIFI';
let mockNetworkListener: (event: { isConnected: boolean }) => void = () => {};
const mockStarted: { download: Download; finish: (outcome: DownloadOutcome) => void; pause: jest.Mock; cancel: jest.Mock }[] = [];

jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock(
  'expo-file-system',
  () => jest.requireActual<typeof import('../../../jest/fake-file-system')>('../../../jest/fake-file-system').expoFileSystemMock,
);
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  getItemAsync: async () => JSON.stringify({ url: 'https://music.example.com', key: 'k'.repeat(32) }),
}));
jest.mock('expo-network', () => ({
  NetworkStateType: { WIFI: 'WIFI', CELLULAR: 'CELLULAR' },
  getNetworkStateAsync: async () => ({ type: mockNetworkType, isConnected: true }),
  addNetworkStateListener: (listener: (event: { isConnected: boolean }) => void) => {
    mockNetworkListener = listener;
    return { remove: () => {} };
  },
}));
jest.mock('@/controllers/download-worker', () => ({
  startDownload: (_db: unknown, download: Download) => {
    let finish: (outcome: DownloadOutcome) => void = () => {};
    const done = new Promise<DownloadOutcome>((resolve) => (finish = resolve));
    const started = { download, finish, pause: jest.fn(), cancel: jest.fn() };
    mockStarted.push(started);
    return { done, pause: started.pause, cancel: started.cancel };
  },
}));

const song = (videoId: string): RemoteSong => ({
  videoId,
  title: `Song ${videoId}`,
  artist: null,
  album: null,
  durationMs: null,
  artworkUrl: null,
});

beforeEach(async () => {
  ({ db: mockDb } = openMemoryDb());
  await migrate(mockDb);
  mockStarted.length = 0;
  mockNetworkType = 'WIFI';
  mockFiles.clear();
});

afterEach(() => {
  jest.restoreAllMocks();
});

const wrapper = ({ children }: { children: ReactNode }) => <DownloadQueueProvider>{children}</DownloadQueueProvider>;

async function renderQueue() {
  const hook = await renderHook(() => useDownloadQueue(), { wrapper });
  await act(async () => {});
  return hook;
}

async function finishSaved(index: number) {
  const { download, finish } = mockStarted[index];
  await removeDownload(mockDb, download.id);
  await act(async () => finish('saved'));
}

test('downloads queued songs one at a time, in order, with the saved quality', async () => {
  await saveDownloadPrefs(mockDb, { quality: 'high', wifiOnly: false });
  const { result } = await renderQueue();

  await act(async () => {
    await result.current.enqueue(song('aaaaaaaaaaa'));
    await result.current.enqueue(song('bbbbbbbbbbb'));
  });

  expect(mockStarted.map((s) => s.download.song.videoId)).toEqual(['aaaaaaaaaaa']);
  expect(mockStarted[0].download.quality).toBe('high');
  expect(result.current.downloads.map((d) => d.song.videoId)).toEqual(['aaaaaaaaaaa', 'bbbbbbbbbbb']);

  await finishSaved(0);

  await waitFor(() => expect(mockStarted.map((s) => s.download.song.videoId)).toEqual(['aaaaaaaaaaa', 'bbbbbbbbbbb']));
});

test('picks up a download cut off by a closed app', async () => {
  await enqueueDownload(mockDb, song('aaaaaaaaaaa'), 'normal');
  await mockDb.runAsync(`UPDATE downloads SET state = 'running'`, []);

  await renderQueue();

  await waitFor(() => expect(mockStarted).toHaveLength(1));
});

test('with Wi-Fi only on, waits for Wi-Fi', async () => {
  await saveDownloadPrefs(mockDb, { quality: 'normal', wifiOnly: true });
  mockNetworkType = 'CELLULAR';
  const { result } = await renderQueue();

  await act(async () => result.current.enqueue(song('aaaaaaaaaaa')));
  expect(mockStarted).toHaveLength(0);

  mockNetworkType = 'WIFI';
  await act(async () => mockNetworkListener({ isConnected: true }));

  await waitFor(() => expect(mockStarted).toHaveLength(1));
});

test('retries a download that failed while offline when the network comes back', async () => {
  const { result } = await renderQueue();
  await act(async () => result.current.enqueue(song('aaaaaaaaaaa')));
  await mockDb.runAsync(`UPDATE downloads SET state = 'failed', error = 'offline'`, []);
  await act(async () => mockStarted[0].finish('failed'));

  await act(async () => mockNetworkListener({ isConnected: true }));

  await waitFor(() => expect(mockStarted).toHaveLength(2));
});

test('pause and cancel reach the running download', async () => {
  const { result } = await renderQueue();
  await act(async () => result.current.enqueue(song('aaaaaaaaaaa')));
  const id = mockStarted[0].download.id;

  await act(async () => result.current.pause(id));
  await act(async () => result.current.cancel(id));

  expect(mockStarted[0].pause).toHaveBeenCalled();
  expect(mockStarted[0].cancel).toHaveBeenCalled();
});

test('cancelling a paused download deletes its partial file and queue entry', async () => {
  await enqueueDownload(mockDb, song('aaaaaaaaaaa'), 'normal');
  await mockDb.runAsync(`UPDATE downloads SET state = 'paused'`, []);
  mockFiles.set('file:///docs/downloads/aaaaaaaaaaa.part', Uint8Array.from([1]));
  const { result } = await renderQueue();

  await act(async () => result.current.cancel(result.current.downloads[0].id));

  expect(await listDownloads(mockDb)).toEqual([]);
  expect(result.current.downloads).toEqual([]);
  expect(mockFiles.size).toBe(0);
});

test('cancelling a download refreshes the Library', async () => {
  const changed = jest.spyOn(library, 'libraryChanged');
  await enqueueDownload(mockDb, song('aaaaaaaaaaa'), 'normal');
  await mockDb.runAsync(`UPDATE downloads SET state = 'paused'`, []);
  const { result } = await renderQueue();

  await act(async () => result.current.cancel(result.current.downloads[0].id));

  expect(changed).toHaveBeenCalled();
});

test('a running download that is cancelled refreshes the Library', async () => {
  const changed = jest.spyOn(library, 'libraryChanged');
  const { result } = await renderQueue();
  await act(async () => result.current.enqueue(song('aaaaaaaaaaa')));
  await removeDownload(mockDb, mockStarted[0].download.id);

  await act(async () => mockStarted[0].finish('cancelled'));

  expect(changed).toHaveBeenCalled();
});

test('resuming a paused download queues and starts it', async () => {
  await enqueueDownload(mockDb, song('aaaaaaaaaaa'), 'normal');
  await mockDb.runAsync(`UPDATE downloads SET state = 'paused'`, []);
  const { result } = await renderQueue();
  expect(mockStarted).toHaveLength(0);

  await act(async () => result.current.resume(result.current.downloads[0].id));

  expect(mockStarted).toHaveLength(1);
});

test('resuming while the download is still pausing starts it again once it has stopped', async () => {
  const { result } = await renderQueue();
  await act(async () => result.current.enqueue(song('aaaaaaaaaaa')));
  const id = mockStarted[0].download.id;

  await act(async () => {
    await result.current.pause(id);
    const resumed = result.current.resume(id);
    await mockDb.runAsync(`UPDATE downloads SET state = 'paused'`, []);
    mockStarted[0].finish('paused');
    await resumed;
  });

  await waitFor(() => expect(mockStarted).toHaveLength(2));
});

test('leaving the app shell stops the queue and keeps the download queued', async () => {
  const { result, unmount } = await renderQueue();
  await act(async () => {
    await result.current.enqueue(song('aaaaaaaaaaa'));
    await result.current.enqueue(song('bbbbbbbbbbb'));
  });

  await act(async () => unmount());
  await mockDb.runAsync(`UPDATE downloads SET state = 'paused' WHERE id = ?`, [mockStarted[0].download.id]);
  await act(async () => mockStarted[0].finish('paused'));

  expect(mockStarted[0].pause).toHaveBeenCalled();
  expect(mockStarted).toHaveLength(1);
  await waitFor(async () => expect((await listDownloads(mockDb)).map((d) => d.state)).toEqual(['queued', 'queued']));
});

async function queuedWhileBlocked(result: { current: ReturnType<typeof useDownloadQueue> }) {
  await saveDownloadPrefs(mockDb, { quality: 'normal', wifiOnly: true });
  mockNetworkType = 'CELLULAR';
  await act(async () => result.current.enqueue(song('aaaaaaaaaaa')));
  expect(mockStarted).toHaveLength(0);
  return result.current.downloads[0].id;
}

async function startWhileWaiting() {
  mockNetworkType = 'WIFI';
  mockNetworkListener({ isConnected: true });
  await waitFor(() => expect(mockStarted).toHaveLength(1));
}

test('cancelling a row the worker claims meanwhile cancels the run instead of deleting under it', async () => {
  const { result } = await renderQueue();
  const id = await queuedWhileBlocked(result);
  jest.spyOn(downloads, 'removeIdleDownload').mockImplementation(async () => {
    await startWhileWaiting();
    return null;
  });

  await act(async () => result.current.cancel(id));

  expect(mockStarted[0].cancel).toHaveBeenCalled();
  expect(await listDownloads(mockDb)).toHaveLength(1);
});

test('pausing a row the worker claims meanwhile pauses the run', async () => {
  const { result } = await renderQueue();
  const id = await queuedWhileBlocked(result);
  jest.spyOn(downloads, 'pauseQueued').mockImplementation(startWhileWaiting);

  await act(async () => result.current.pause(id));

  expect(mockStarted[0].pause).toHaveBeenCalled();
});

test('a failed list refresh still waits for the running download before starting the next', async () => {
  const { result } = await renderQueue();
  const list = downloads.listDownloads;
  let calls = 0;
  jest.spyOn(downloads, 'listDownloads').mockImplementation(async (db) => {
    calls += 1;
    if (calls === 3) throw new Error('database busy');
    return list(db);
  });
  await act(async () => result.current.enqueue(song('aaaaaaaaaaa')));
  jest.restoreAllMocks();
  await act(async () => result.current.enqueue(song('bbbbbbbbbbb')));
  expect(mockStarted).toHaveLength(1);

  await finishSaved(0);

  await waitFor(() => expect(mockStarted).toHaveLength(2));
});

test('a download the user paused stays paused after the app shell closes', async () => {
  const { result, unmount } = await renderQueue();
  await act(async () => result.current.enqueue(song('aaaaaaaaaaa')));
  const id = mockStarted[0].download.id;
  await act(async () => result.current.pause(id));

  await act(async () => unmount());
  await mockDb.runAsync(`UPDATE downloads SET state = 'paused'`, []);
  await act(async () => mockStarted[0].finish('paused'));

  expect((await listDownloads(mockDb))[0].state).toBe('paused');
});
