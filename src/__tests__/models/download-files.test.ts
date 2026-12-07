import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { File } from 'expo-file-system';

import { fakeFiles as mockFiles } from '../../../jest/fake-file-system';
import { openMemoryDb } from '../../../jest/node-sqlite';
import type { Db } from '@/models/db';
import { addOnlineArtwork, deleteSong, listDownloadedSongs, partialFile, saveDownloadedSong } from '@/models/download-files';
import { enqueueDownload, listDownloads, type Download } from '@/models/downloads';
import { migrate } from '@/models/migrations';
import { addScanPath } from '@/models/scan-paths';
import { saveYoutubePlaylist, listPlaylistSongs } from '@/models/playlists';
import { addSong } from '@/models/songs';
import type { RemoteSong } from '@/models/musika-api';

jest.mock(
  'expo-file-system',
  () => jest.requireActual<typeof import('../../../jest/fake-file-system')>('../../../jest/fake-file-system').expoFileSystemMock,
);
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: () => {
      throw new Error('no thumbnails in tests');
    },
  },
}));

const SONG: RemoteSong = {
  videoId: 'BSTsnWoslP4',
  title: 'Bohemian Rhapsody',
  artist: 'Queen',
  album: 'A Night At The Opera',
  durationMs: 355_000,
  artworkUrl: 'https://lh3.googleusercontent.com/art=w120',
};

let db: Db;

beforeEach(async () => {
  ({ db } = openMemoryDb());
  await migrate(db);
  mockFiles.clear();
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function queued(song: RemoteSong, quality: 'normal' | 'high'): Promise<Download> {
  await enqueueDownload(db, song, quality, 1);
  return (await listDownloads(db))[0];
}

function downloaded(videoId: string) {
  const partial = partialFile(videoId);
  mockFiles.set(partial.uri, Uint8Array.from([1, 2, 3]));
  return partial;
}

const songs = () =>
  db.getAllAsync<Record<string, unknown>>(
    `SELECT s.title, s.source, s.yt_video_id AS videoId, s.quality, s.file_uri AS fileUri, s.duration_ms AS durationMs,
       s.artwork_path AS artworkPath, s.added_at AS addedAt, a.name AS artist, al.title AS album, al.artwork_path AS albumArt
     FROM songs s LEFT JOIN artists a ON a.id = s.artist_id LEFT JOIN albums al ON al.id = s.album_id`,
    [],
  );

const image = (bytes: number[], init: ResponseInit = {}) =>
  new Response(Uint8Array.from(bytes), {
    ...init,
    headers: { 'Content-Type': 'image/jpeg; charset=binary', 'Content-Length': String(bytes.length), ...init.headers },
  });

test('a finished Normal download becomes a library song and leaves the queue', async () => {
  const download = await queued(SONG, 'normal');

  const id = await saveDownloadedSong(db, download, downloaded(SONG.videoId), 5);

  expect(id).toBeGreaterThan(0);
  expect((await songs())[0]).toEqual({
    title: 'Bohemian Rhapsody',
    source: 'youtube',
    videoId: 'BSTsnWoslP4',
    quality: 'normal',
    fileUri: 'file:///docs/downloads/BSTsnWoslP4.m4a',
    durationMs: 355_000,
    artworkPath: null,
    addedAt: 5,
    artist: 'Queen',
    album: 'A Night At The Opera',
    albumArt: null,
  });
  expect(mockFiles.get('file:///docs/downloads/BSTsnWoslP4.m4a')).toEqual(Uint8Array.from([1, 2, 3]));
  expect(mockFiles.has(partialFile(SONG.videoId).uri)).toBe(false);
  expect(await listDownloads(db)).toEqual([]);
});

test('a High download is saved as .opus', async () => {
  const download = await queued(SONG, 'high');

  await saveDownloadedSong(db, download, downloaded(SONG.videoId));

  expect((await songs())[0].fileUri).toBe('file:///docs/downloads/BSTsnWoslP4.opus');
});

test('replaces a song file left by an earlier attempt', async () => {
  mockFiles.set('file:///docs/downloads/BSTsnWoslP4.opus', Uint8Array.from([0]));
  const download = await queued(SONG, 'high');

  await saveDownloadedSong(db, download, downloaded(SONG.videoId));

  expect(mockFiles.get('file:///docs/downloads/BSTsnWoslP4.opus')).toEqual(Uint8Array.from([1, 2, 3]));
});

test('a failed save keeps the downloaded bytes and the queue entry for a retry', async () => {
  const download = await queued(SONG, 'normal');
  await db.runAsync(`CREATE TRIGGER no_songs BEFORE INSERT ON songs BEGIN SELECT RAISE(ABORT, 'disk full'); END`, []);

  await expect(saveDownloadedSong(db, download, downloaded(SONG.videoId))).rejects.toThrow('disk full');

  expect(mockFiles.get(partialFile(SONG.videoId).uri)).toEqual(Uint8Array.from([1, 2, 3]));
  expect(mockFiles.has('file:///docs/downloads/BSTsnWoslP4.m4a')).toBe(false);
  expect(await listDownloads(db)).toHaveLength(1);
});

describe('online artwork', () => {
  async function savedSong() {
    return saveDownloadedSong(db, await queued(SONG, 'normal'), downloaded(SONG.videoId));
  }

  test('is added to the song and its album', async () => {
    const id = await savedSong();
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(image([9, 9]));

    await addOnlineArtwork(db, id, SONG.artworkUrl!);

    const [song] = await songs();
    expect(song.artworkPath).toMatch(/^file:\/\/\/docs\/artwork\/.+\.jpg$/);
    expect(song.albumArt).toBe(song.artworkPath);
  });

  test.each([
    ['not an image', new Response('<html>', { headers: { 'Content-Type': 'text/html', 'Content-Length': '6' } })],
    ['an error page', image([9], { status: 404 })],
    ['too big', image([9], { headers: { 'Content-Length': String(6 * 1024 * 1024) } })],
    ['of unknown size', new Response(Uint8Array.from([9]), { headers: { 'Content-Type': 'image/jpeg' } })],
  ])('is skipped when %s', async (_case, response) => {
    const id = await savedSong();
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(response);

    await addOnlineArtwork(db, id, SONG.artworkUrl!);

    expect((await songs())[0].artworkPath).toBeNull();
  });
});

test('the partial file lives in the downloads folder', () => {
  expect(partialFile('BSTsnWoslP4')).toBeInstanceOf(File);
  expect(partialFile('BSTsnWoslP4').uri).toBe('file:///docs/downloads/BSTsnWoslP4.part');
});

describe('downloaded songs', () => {
  test('saving one fills the pending slot of a saved YouTube playlist', async () => {
    const { playlistId } = await saveYoutubePlaylist(db, { id: 'PLabc', name: 'P' }, [{ ...SONG, videoId: 'aaaaaaaaaa1' }, SONG]);

    await saveDownloadedSong(db, await queued(SONG, 'normal'), downloaded(SONG.videoId));

    expect((await listPlaylistSongs(db, playlistId)).map((s) => s.title)).toEqual([SONG.title]);
    expect(await db.getAllAsync('SELECT position, yt_video_id AS videoId FROM playlist_pending', [])).toEqual([
      { position: 0, videoId: 'aaaaaaaaaa1' },
    ]);
    expect(await db.getAllAsync('SELECT position FROM playlist_songs', [])).toEqual([{ position: 1 }]);
  });

  test('are listed newest first with their size; local songs are not', async () => {
    const first = await saveDownloadedSong(db, await queued(SONG, 'normal'), downloaded(SONG.videoId), 1);
    const other = { ...SONG, videoId: 'aaaaaaaaaa1', title: 'Somebody to Love', artist: null };
    const second = await saveDownloadedSong(db, await queued(other, 'high'), downloaded(other.videoId), 2);
    const folder = await addScanPath(db, 'content://music', 1);
    await addSong(db, { source: 'local', title: 'Mine', fileUri: 'content://music/mine.mp3', scanPathId: folder });

    expect(await listDownloadedSongs(db)).toEqual([
      { id: second, title: 'Somebody to Love', artist: null, artworkPath: null, bytes: 3 },
      { id: first, title: 'Bohemian Rhapsody', artist: 'Queen', artworkPath: null, bytes: 3 },
    ]);
  });

  test('deleting one deletes its file, its row and its now-empty artist and album', async () => {
    const id = await saveDownloadedSong(db, await queued(SONG, 'normal'), downloaded(SONG.videoId));

    await deleteSong(db, id);

    expect(await listDownloadedSongs(db)).toEqual([]);
    expect(mockFiles.has('file:///docs/downloads/BSTsnWoslP4.m4a')).toBe(false);
    expect(await db.getAllAsync('SELECT * FROM artists', [])).toEqual([]);
    expect(await db.getAllAsync('SELECT * FROM albums', [])).toEqual([]);
  });

  test('deleting a local song deletes its file from the folder too', async () => {
    const folder = await addScanPath(db, 'content://music', 1);
    const local = await addSong(db, { source: 'local', title: 'Mine', fileUri: 'content://music/mine.mp3', scanPathId: folder });
    mockFiles.set('content://music/mine.mp3', Uint8Array.from([1]));

    await deleteSong(db, local);

    expect(await db.getAllAsync('SELECT title FROM songs', [])).toEqual([]);
    expect(mockFiles.has('content://music/mine.mp3')).toBe(false);
  });

  test('a file that can’t be deleted keeps its song; a missing song changes nothing', async () => {
    const folder = await addScanPath(db, 'content://music', 1);
    const local = await addSong(db, { source: 'local', title: 'Mine', fileUri: 'content://music/mine.mp3', scanPathId: folder });
    mockFiles.set('content://music/mine.mp3', Uint8Array.from([1]));
    jest.spyOn(File.prototype, 'delete').mockImplementation(() => {
      throw new Error('no permission');
    });

    await expect(deleteSong(db, local)).rejects.toThrow('no permission');
    await deleteSong(db, 999);

    expect(await db.getAllAsync('SELECT title FROM songs', [])).toEqual([{ title: 'Mine' }]);
  });
});
