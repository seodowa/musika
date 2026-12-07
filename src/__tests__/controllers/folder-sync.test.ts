import { beforeEach, expect, jest, test } from '@jest/globals';

import { openMemoryDb } from '../../../jest/node-sqlite';
import { syncScanPath } from '@/controllers/folder-sync';
import type { AudioFile } from '@/models/audio-files';
import { UnknownSizeError, type AudioTags } from '@/models/audio-tags';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';
import { addSongsToPlaylist, createPlaylist, listPlaylistSongs } from '@/models/playlists';
import { addScanPath } from '@/models/scan-paths';

jest.mock('@/models/artwork-files', () => ({
  saveArtwork: jest.fn(async (cover?: { data: Uint8Array }) => {
    if (!cover) return null;
    if (cover.data[0] === 0) throw new Error('disk full');
    return `file:///docs/artwork/${cover.data[0]}.jpg`;
  }),
}));

const ROOT = 'content://music/tree/primary%3AMusic/document';

let db: Db;
let raw: ReturnType<typeof openMemoryDb>['raw'];
let music: number;

beforeEach(async () => {
  ({ db, raw } = openMemoryDb());
  await migrate(db);
  music = await addScanPath(db, 'content://music/tree/primary%3AMusic', 1);
});

const file = (name: string): AudioFile => ({ uri: `${ROOT}/${encodeURIComponent(name)}`, name });

function tagsBy(table: Record<string, AudioTags>) {
  return jest.fn(async (uri: string) => {
    const name = decodeURIComponent(uri.split('/').pop()!);
    if (name.startsWith('broken')) throw new Error('unreadable');
    if (name.startsWith('nosize')) throw new UnknownSizeError('no size');
    return table[name] ?? {};
  });
}

const songs = () =>
  raw
    .prepare(
      `SELECT s.title, a.name AS artist, al.title AS album, s.scan_path_id AS folder, s.added_at AS addedAt
       FROM songs s LEFT JOIN artists a ON a.id = s.artist_id LEFT JOIN albums al ON al.id = s.album_id
       ORDER BY s.title`,
    )
    .all();

test('adds new files with their tags, artists and albums', async () => {
  const readTags = tagsBy({
    'glass.mp3': { title: 'Glass Hours', artist: 'Northbound Static', album: 'Low Tide' },
    'bloom.flac': { title: 'Static Bloom', artist: 'northbound static', album: 'Low Tide' },
  });

  const result = await syncScanPath(db, music, [file('glass.mp3'), file('bloom.flac')], readTags, 50);

  expect(result).toEqual({ added: 2, updated: 0, removed: 0, failed: 0, unsized: 0 });
  expect(songs()).toEqual([
    { title: 'Glass Hours', artist: 'Northbound Static', album: 'Low Tide', folder: music, addedAt: 50 },
    { title: 'Static Bloom', artist: 'Northbound Static', album: 'Low Tide', folder: music, addedAt: 50 },
  ]);
  expect(raw.prepare('SELECT count(*) AS n FROM albums').get()).toEqual({ n: 1 });
});

test('names untagged files after the file, with no artist or album', async () => {
  await syncScanPath(db, music, [file('Voice Memo 12.m4a')], tagsBy({}), 1);

  expect(songs()).toEqual([{ title: 'Voice Memo 12', artist: null, album: null, folder: music, addedAt: 1 }]);
});

test('scanning again rereads every file and updates changed tags, keeping the song in playlists', async () => {
  await syncScanPath(db, music, [file('glass.mp3'), file('drift.mp3')], tagsBy({ 'drift.mp3': { title: 'Drift' } }), 1);
  const playlist = await createPlaylist(db, 'Late Drive');
  await addSongsToPlaylist(
    db,
    playlist,
    (raw.prepare('SELECT id FROM songs').all() as { id: number }[]).map((r) => r.id),
  );
  const readTags = tagsBy({
    'glass.mp3': { title: 'Glass Hours', artist: 'Northbound Static', album: 'Low Tide' },
    'drift.mp3': { title: 'Drift' },
  });

  const result = await syncScanPath(db, music, [file('glass.mp3'), file('drift.mp3'), file('b.mp3')], readTags, 2);

  expect(result).toEqual({ added: 1, updated: 1, removed: 0, failed: 0, unsized: 0 });
  expect(readTags).toHaveBeenCalledTimes(3);
  expect(songs()).toEqual([
    { title: 'Drift', artist: null, album: null, folder: music, addedAt: 1 },
    { title: 'Glass Hours', artist: 'Northbound Static', album: 'Low Tide', folder: music, addedAt: 1 },
    { title: 'b', artist: null, album: null, folder: music, addedAt: 2 },
  ]);
  expect((await listPlaylistSongs(db, playlist)).map((s) => s.title).sort()).toEqual(['Drift', 'Glass Hours']);
});

test('a song whose tags changed album drops the old, now-empty album', async () => {
  await syncScanPath(db, music, [file('glass.mp3')], tagsBy({ 'glass.mp3': { album: 'Demo' } }));

  await syncScanPath(db, music, [file('glass.mp3')], tagsBy({ 'glass.mp3': { album: 'Low Tide' } }));

  expect(raw.prepare('SELECT title FROM albums').all()).toEqual([{ title: 'Low Tide' }]);
});

test('a new file with no reported size is added under its file name and counted', async () => {
  const result = await syncScanPath(db, music, [file('nosize song.mp3')], tagsBy({}), 1);

  expect(result).toEqual({ added: 1, updated: 0, removed: 0, failed: 0, unsized: 1 });
  expect(songs()).toEqual([{ title: 'nosize song', artist: null, album: null, folder: music, addedAt: 1 }]);
});

test('a known file with no reported size keeps the tags it has', async () => {
  await syncScanPath(db, music, [file('nosize.mp3')], async () => ({ title: 'Glass Hours', artist: 'Northbound Static' }));

  const result = await syncScanPath(db, music, [file('nosize.mp3')], tagsBy({}));

  expect(result).toEqual({ added: 0, updated: 0, removed: 0, failed: 0, unsized: 1 });
  expect(songs()).toMatchObject([{ title: 'Glass Hours', artist: 'Northbound Static' }]);
});

test('an empty listing for a folder with songs removes nothing and throws', async () => {
  await syncScanPath(db, music, [file('a.mp3')], tagsBy({}));

  await expect(syncScanPath(db, music, [], tagsBy({}))).rejects.toThrow('none were removed');
  expect(songs()).toHaveLength(1);
});

test('removes songs whose files are gone, including from playlists', async () => {
  await syncScanPath(db, music, [file('a.mp3'), file('b.mp3')], tagsBy({}));
  const playlist = await createPlaylist(db, 'Late Drive');
  const ids = (raw.prepare('SELECT id FROM songs ORDER BY title').all() as { id: number }[]).map((r) => r.id);
  await addSongsToPlaylist(db, playlist, ids);

  const result = await syncScanPath(db, music, [file('b.mp3')], tagsBy({}));

  expect(result).toEqual({ added: 0, updated: 0, removed: 1, failed: 0, unsized: 0 });
  expect((await listPlaylistSongs(db, playlist)).map((s) => s.title)).toEqual(['b']);
});

test('skips a file that is already in the library through another folder', async () => {
  const inner = await addScanPath(db, 'content://music/tree/primary%3AMusic%2FRoad', 2);
  await syncScanPath(db, music, [file('a.mp3')], tagsBy({}));

  const result = await syncScanPath(db, inner, [file('a.mp3')], tagsBy({}));

  expect(result).toEqual({ added: 0, updated: 0, removed: 0, failed: 0, unsized: 0 });
  expect(songs()).toHaveLength(1);
});

test('a new file whose tags cannot be read is counted and added under its file name', async () => {
  const result = await syncScanPath(db, music, [file('broken.mp3'), file('fine.mp3')], tagsBy({}));

  expect(result).toEqual({ added: 2, updated: 0, removed: 0, failed: 1, unsized: 0 });
  expect(songs().map((s) => (s as { title: string }).title)).toEqual(['broken', 'fine']);
});

test('files that are gone take their now-empty artists and albums with them', async () => {
  const readTags = tagsBy({
    'glass.mp3': { title: 'Glass Hours', artist: 'Northbound Static', album: 'Low Tide' },
    'drift.mp3': { title: 'Drift', artist: 'Pale Harbor', album: 'Shoreline' },
  });
  await syncScanPath(db, music, [file('glass.mp3'), file('drift.mp3')], readTags, 1);

  await syncScanPath(db, music, [file('drift.mp3')], readTags, 2);

  expect(raw.prepare('SELECT name FROM artists').all()).toEqual([{ name: 'Pale Harbor' }]);
  expect(raw.prepare('SELECT title FROM albums').all()).toEqual([{ title: 'Shoreline' }]);
});

test('stores each song cover and gives its album the first one found', async () => {
  const cover = (n: number) => ({ format: 'image/jpeg', data: Uint8Array.from([n]) });
  const readTags = tagsBy({
    'glass.mp3': { title: 'Glass Hours', album: 'Low Tide', cover: cover(1) },
    'bloom.mp3': { title: 'Static Bloom', album: 'Low Tide', cover: cover(2) },
    'memo.mp3': { title: 'Memo' },
  });

  await syncScanPath(db, music, [file('glass.mp3'), file('bloom.mp3'), file('memo.mp3')], readTags);

  expect(raw.prepare('SELECT title, artwork_path AS art FROM songs ORDER BY title').all()).toEqual([
    { title: 'Glass Hours', art: 'file:///docs/artwork/1.jpg' },
    { title: 'Memo', art: null },
    { title: 'Static Bloom', art: 'file:///docs/artwork/2.jpg' },
  ]);
  expect(raw.prepare('SELECT artwork_path AS art FROM albums').all()).toEqual([{ art: 'file:///docs/artwork/1.jpg' }]);
});

test('a cover that cannot be saved still adds the song, without art', async () => {
  const readTags = tagsBy({ 'glass.mp3': { title: 'Glass Hours', cover: { format: 'image/jpeg', data: Uint8Array.from([0]) } } });

  const result = await syncScanPath(db, music, [file('glass.mp3')], readTags);

  expect(result).toEqual({ added: 1, updated: 0, removed: 0, failed: 0, unsized: 0 });
  expect(raw.prepare('SELECT artwork_path AS art FROM songs').all()).toEqual([{ art: null }]);
});

test('a rescan whose tag read fails keeps the song as it was', async () => {
  await syncScanPath(db, music, [file('glass.mp3')], async () => ({
    title: 'Glass Hours',
    artist: 'Northbound Static',
    album: 'Low Tide',
  }));

  const result = await syncScanPath(db, music, [file('glass.mp3')], async () => {
    throw new Error('unreadable');
  });

  expect(result).toEqual({ added: 0, updated: 0, removed: 0, failed: 1, unsized: 0 });
  expect(songs()).toMatchObject([{ title: 'Glass Hours', artist: 'Northbound Static', album: 'Low Tide' }]);
});

const stamped = (name: string, size: number, modifiedAt: number): AudioFile => ({ ...file(name), stamp: { size, modifiedAt } });

test('a rescan skips files whose size and modified time are unchanged and rereads the rest', async () => {
  await syncScanPath(db, music, [stamped('glass.mp3', 10, 1), stamped('drift.mp3', 20, 1), file('memo.mp3')], tagsBy({}), 1);
  const readTags = tagsBy({ 'drift.mp3': { title: 'Drift' } });

  const result = await syncScanPath(db, music, [stamped('glass.mp3', 10, 1), stamped('drift.mp3', 20, 2), file('memo.mp3')], readTags, 2);

  expect(readTags.mock.calls.map(([uri]) => decodeURIComponent(uri.split('/').pop()!))).toEqual(['drift.mp3', 'memo.mp3']);
  expect(result).toEqual({ added: 0, updated: 1, removed: 0, failed: 0, unsized: 0 });
  expect(await syncScanPath(db, music, [stamped('glass.mp3', 10, 1), stamped('drift.mp3', 20, 2)], readTags, 3)).toEqual({
    added: 0,
    updated: 0,
    removed: 1,
    failed: 0,
    unsized: 0,
  });
  expect(readTags).toHaveBeenCalledTimes(2);
});

test('a new file whose tags could not be read is read again on the next scan', async () => {
  await syncScanPath(db, music, [stamped('broken.mp3', 10, 1)], tagsBy({}), 1);
  const readTags = jest.fn(async () => ({ title: 'Glass Hours' }));

  await syncScanPath(db, music, [stamped('broken.mp3', 10, 1)], readTags, 2);

  expect(readTags).toHaveBeenCalledTimes(1);
  expect(songs()).toMatchObject([{ title: 'Glass Hours' }]);
});

test('saves a large folder in a few commits, not one per song', async () => {
  const exec = jest.spyOn(db, 'execAsync');
  const many = Array.from({ length: 120 }, (_, i) => file(`song ${i}.mp3`));

  const result = await syncScanPath(db, music, many, tagsBy({}));

  expect(result.added).toBe(120);
  expect(songs()).toHaveLength(120);
  expect(exec.mock.calls.filter(([sql]) => sql === 'COMMIT;')).toHaveLength(4);
});

test('a song that cannot be saved does not undo the others saved with it', async () => {
  const failing: Db = {
    ...db,
    runAsync: (sql, params) => (params.includes('Bad Song') ? Promise.reject(new Error('disk I/O error')) : db.runAsync(sql, params)),
  };
  const readTags = tagsBy({ 'a.mp3': { title: 'Good Song' }, 'b.mp3': { title: 'Bad Song' }, 'c.mp3': { title: 'Also Good' } });

  const result = await syncScanPath(failing, music, [file('a.mp3'), file('b.mp3'), file('c.mp3')], readTags, 1);

  expect(result).toEqual({ added: 2, updated: 0, removed: 0, failed: 1, unsized: 0 });
  expect(songs().map((s) => (s as { title: string }).title)).toEqual(['Also Good', 'Good Song']);
});

test('a rescan whose cover cannot be saved keeps the old cover', async () => {
  const withCover = (n: number) => async () => ({ title: 'Glass Hours', cover: { format: 'image/jpeg', data: Uint8Array.from([n]) } });
  await syncScanPath(db, music, [file('glass.mp3')], withCover(1));

  await syncScanPath(db, music, [file('glass.mp3')], withCover(0));

  expect(raw.prepare('SELECT artwork_path AS art FROM songs').all()).toEqual([{ art: 'file:///docs/artwork/1.jpg' }]);
});

test('removes every gone song from a large folder', async () => {
  const files = Array.from({ length: 600 }, (_, i) => file(`Song ${i}.mp3`));
  await syncScanPath(db, music, files, tagsBy({}), 1);

  const result = await syncScanPath(db, music, files.slice(0, 1), tagsBy({}), 2);

  expect(result.removed).toBe(599);
  expect(songs()).toEqual([expect.objectContaining({ title: 'Song 0' })]);
});
