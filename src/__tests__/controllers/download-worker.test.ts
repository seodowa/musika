import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';

import { fakeFiles as mockFiles } from '../../../jest/fake-file-system';
import { openMemoryDb } from '../../../jest/node-sqlite';
import { startDownload } from '@/controllers/download-worker';
import type { Db } from '@/models/db';
import { partialFile } from '@/models/download-files';
import { enqueueDownload, listDownloads, type Download } from '@/models/downloads';
import { migrate } from '@/models/migrations';
import type { RemoteSong } from '@/models/musika-api';

type MockOptions = { headers?: Record<string, string>; onProgress?: (p: { bytesWritten: number; totalBytes: number }) => void };
type MockSaved = { url: string; fileUri: string; headers?: Record<string, string>; resumeData?: string };
type MockCall = { kind: 'download' | 'resume'; url: string; uri: string; headers: Record<string, string>; resumeData?: string };

const mockCalls: MockCall[] = [];
let mockRespond: (call: MockCall, task: { paused: boolean; cancelled: boolean }) => Promise<Uint8Array | null>;

jest.mock('expo-file-system', () => {
  const fake = jest.requireActual<typeof import('../../../jest/fake-file-system')>('../../../jest/fake-file-system');
  class MockDownloadTask {
    paused = false;
    cancelled = false;
    state = 'idle';
    resumeData?: string;
    url: string;
    dest: { uri: string };
    options: MockOptions;
    constructor(mockUrl: string, mockDest: { uri: string }, mockOptions: MockOptions = {}) {
      this.url = mockUrl;
      this.dest = mockDest;
      this.options = mockOptions;
    }
    static fromSavable(state: MockSaved, options: MockOptions) {
      const task = new MockDownloadTask(
        state.url,
        { uri: state.fileUri },
        {
          ...options,
          headers: { ...state.headers, ...options.headers },
        },
      );
      task.resumeData = state.resumeData;
      task.state = 'paused';
      return task;
    }
    private async run(kind: MockCall['kind']) {
      const call = { kind, url: this.url, uri: this.dest.uri, headers: this.options.headers ?? {}, resumeData: this.resumeData };
      mockCalls.push(call);
      this.state = 'active';
      const bytes = await mockRespond(call, this);
      if (this.cancelled) return new Promise<never>(() => {});
      if (!bytes) {
        this.state = 'paused';
        return null;
      }
      this.state = 'completed';
      this.options.onProgress?.({ bytesWritten: bytes.length, totalBytes: bytes.length });
      fake.fakeFiles.set(this.dest.uri, bytes);
      return { uri: this.dest.uri };
    }
    downloadAsync() {
      return this.run('download');
    }
    resumeAsync() {
      return this.run('resume');
    }
    pause() {
      if (this.state !== 'active') throw new Error(`Cannot call pause() in state "${this.state}"`);
      this.paused = true;
    }
    cancel() {
      this.cancelled = true;
      this.state = 'cancelled';
    }
    release() {}
  }
  return { ...fake.expoFileSystemMock, DownloadTask: MockDownloadTask };
});

const SETTINGS = { url: 'https://music.example.com', key: 'k'.repeat(32) };
const SONG: RemoteSong = {
  videoId: 'BSTsnWoslP4',
  title: 'Bohemian Rhapsody',
  artist: 'Queen',
  album: null,
  durationMs: 355_000,
  artworkUrl: null,
};
const PART = 'file:///docs/downloads/BSTsnWoslP4.part';

let db: Db;

beforeEach(async () => {
  ({ db } = openMemoryDb());
  await migrate(db);
  mockFiles.clear();
  mockCalls.length = 0;
  mockRespond = async () => Uint8Array.from([1, 2, 3]);
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function queued(song = SONG): Promise<Download> {
  await enqueueDownload(db, song, 'high', 1);
  return (await listDownloads(db))[0];
}

const libraryFiles = () => db.getAllAsync<{ fileUri: string }>('SELECT file_uri AS fileUri FROM songs', []);

test('downloads a new song with the key and saves it to the library', async () => {
  const progress: number[] = [];
  const running = startDownload(db, await queued(), SETTINGS, (fraction) => progress.push(fraction));

  expect(await running.done).toBe('saved');
  expect(mockCalls).toEqual([
    {
      kind: 'download',
      url: 'https://music.example.com/download/BSTsnWoslP4?quality=high',
      uri: PART,
      headers: { Authorization: `Bearer ${SETTINGS.key}` },
      resumeData: undefined,
    },
  ]);
  expect(progress).toEqual([1]);
  expect(await libraryFiles()).toEqual([{ fileUri: 'file:///docs/downloads/BSTsnWoslP4.opus' }]);
  expect(await listDownloads(db)).toEqual([]);
});

test('resumes from a partial file, sending its size and hash', async () => {
  mockFiles.set(PART, Uint8Array.from([1, 2]));

  expect(await startDownload(db, await queued(), SETTINGS, () => {}).done).toBe('saved');

  expect(mockCalls[0]).toMatchObject({
    kind: 'resume',
    resumeData: '2',
    headers: { Authorization: `Bearer ${SETTINGS.key}`, 'X-Partial-SHA256': 'fake-sha256-1.2' },
  });
});

test('pausing mid-transfer keeps the partial file and marks the download paused', async () => {
  mockFiles.set(PART, Uint8Array.from([1]));
  let started: () => void = () => {};
  let letGo: () => void = () => {};
  const transferStarted = new Promise<void>((resolve) => (started = resolve));
  const paused = new Promise<void>((resolve) => (letGo = resolve));
  mockRespond = async (_call, task) => {
    started();
    await paused;
    return task.paused ? null : Uint8Array.from([1, 2]);
  };
  const running = startDownload(db, await queued(), SETTINGS, () => {});
  await transferStarted;
  running.pause();
  letGo();

  expect(await running.done).toBe('paused');
  expect(mockCalls).toHaveLength(1);
  expect((await listDownloads(db))[0].state).toBe('paused');
  expect(mockFiles.get(PART)).toEqual(Uint8Array.from([1]));
  expect(await libraryFiles()).toEqual([]);
});

test('pausing before the transfer starts marks the download paused', async () => {
  const running = startDownload(db, await queued(), SETTINGS, () => {});
  running.pause();

  expect(await running.done).toBe('paused');
  expect(mockCalls).toHaveLength(0);
});

test('pausing after the song is saved changes nothing', async () => {
  const running = startDownload(db, await queued(), SETTINGS, () => {});
  expect(await running.done).toBe('saved');

  expect(() => running.pause()).not.toThrow();
  expect(() => running.cancel()).not.toThrow();
});

test('cancelling mid-transfer finishes even if the transfer never settles', async () => {
  let started: () => void = () => {};
  const transferStarted = new Promise<void>((resolve) => (started = resolve));
  mockRespond = async () => {
    started();
    return Uint8Array.from([1]);
  };
  const running = startDownload(db, await queued(), SETTINGS, () => {});
  await transferStarted;
  running.cancel();

  expect(await running.done).toBe('cancelled');
  expect(await listDownloads(db)).toEqual([]);
});

test('cancelling deletes the partial file and the queue entry', async () => {
  mockFiles.set(PART, Uint8Array.from([1]));
  const running = startDownload(db, await queued(), SETTINGS, () => {});
  running.cancel();

  expect(await running.done).toBe('cancelled');
  expect(mockFiles.has(PART)).toBe(false);
  expect(await listDownloads(db)).toEqual([]);
});

test.each([
  ['HTTP 401', 'unauthorized'],
  ['HTTP 503', 'busy'],
  ['HTTP 500', 'server'],
  ['timeout', 'offline'],
])('a failure (%s) is kept as %s with its partial file', async (message, error) => {
  mockFiles.set(PART, Uint8Array.from([1]));
  mockRespond = async () => {
    throw new Error(`Unable to download a file: ${message}`);
  };

  expect(await startDownload(db, await queued(), SETTINGS, () => {}).done).toBe('failed');

  expect((await listDownloads(db))[0]).toMatchObject({ state: 'failed', error });
  expect(mockFiles.has(PART)).toBe(true);
});

test('a partial file the server can’t extend is dropped and the song queued again', async () => {
  mockFiles.set(PART, Uint8Array.from([1]));
  mockRespond = async () => {
    throw new Error('Unable to download a file: HTTP 416');
  };

  expect(await startDownload(db, await queued(), SETTINGS, () => {}).done).toBe('restart');

  expect(mockFiles.has(PART)).toBe(false);
  expect((await listDownloads(db))[0].state).toBe('queued');
});

test('a song that can’t be saved is marked as a storage failure', async () => {
  await db.runAsync(`CREATE TRIGGER no_songs BEFORE INSERT ON songs BEGIN SELECT RAISE(ABORT, 'disk full'); END`, []);

  expect(await startDownload(db, await queued(), SETTINGS, () => {}).done).toBe('failed');

  expect((await listDownloads(db))[0]).toMatchObject({ state: 'failed', error: 'storage' });
  expect(mockFiles.get(partialFile(SONG.videoId).uri)).toEqual(Uint8Array.from([1, 2, 3]));
});

test('fetches the artwork after saving, without waiting for it', async () => {
  let release: (response: Response) => void = () => {};
  jest.spyOn(globalThis, 'fetch').mockReturnValue(new Promise((resolve) => (release = resolve)));

  expect(await startDownload(db, await queued({ ...SONG, artworkUrl: 'https://art.example/a.jpg' }), SETTINGS, () => {}).done).toBe(
    'saved',
  );
  expect(globalThis.fetch).toHaveBeenCalledWith('https://art.example/a.jpg');
  release(new Response(null, { status: 404 }));
});

test('skips a download paused or cancelled before it could start', async () => {
  const download = await queued();
  await db.runAsync(`UPDATE downloads SET state = 'paused'`, []);

  expect(await startDownload(db, download, SETTINGS, () => {}).done).toBe('skipped');
  expect(mockCalls).toEqual([]);
  expect((await listDownloads(db))[0].state).toBe('paused');
});
