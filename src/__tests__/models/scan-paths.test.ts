import { beforeEach, describe, expect, test } from '@jest/globals';

import { openMemoryDb } from '../../../jest/node-sqlite';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';
import { addScanPath, folderName, isInside, listScanPaths, removeScanPath } from '@/models/scan-paths';
import { addSong } from '@/models/songs';
import { findOrCreateAlbum } from '@/models/albums';
import { findOrCreateArtist } from '@/models/artists';
import { listRecentlyPlayed, recordPlay } from '@/models/plays';

const MUSIC = 'content://com.android.externalstorage.documents/tree/primary%3AMusic';

let db: Db;

beforeEach(async () => {
  ({ db } = openMemoryDb());
  await migrate(db);
});

const song = (scanPathId: number, name: string) =>
  addSong(db, { source: 'local', title: name, fileUri: `${MUSIC}/document/${name}`, scanPathId, addedAt: 1 });

test('adding the same folder twice keeps one', async () => {
  const first = await addScanPath(db, MUSIC, 1);

  expect(await addScanPath(db, MUSIC, 2)).toBe(first);
  expect(await listScanPaths(db)).toEqual([{ id: first, uri: MUSIC, addedAt: 1, songCount: 0 }]);
});

test('lists folders in the order they were added, with song counts', async () => {
  const music = await addScanPath(db, MUSIC, 1);
  const podcasts = await addScanPath(db, `${MUSIC}%2FPodcasts`, 2);
  await song(music, 'a.mp3');
  await song(music, 'b.mp3');

  expect((await listScanPaths(db)).map((f) => [f.id, f.songCount])).toEqual([
    [music, 2],
    [podcasts, 0],
  ]);
});

test('removing a folder removes its songs from the library', async () => {
  const music = await addScanPath(db, MUSIC, 1);
  await song(music, 'a.mp3');

  await removeScanPath(db, music);

  expect(await listScanPaths(db)).toEqual([]);
  expect(await db.getAllAsync('SELECT id FROM songs', [])).toEqual([]);
});

test('removing a folder drops its albums and artists from the library and Recently played', async () => {
  const music = await addScanPath(db, MUSIC, 1);
  const artistId = await findOrCreateArtist(db, 'Northbound Static');
  const albumId = (await findOrCreateAlbum(db, 'Low Tide'))!;
  await addSong(db, {
    source: 'local',
    title: 'Glass Hours',
    fileUri: `${MUSIC}/document/a.mp3`,
    scanPathId: music,
    artistId,
    albumId,
    addedAt: 1,
  });
  await recordPlay(db, 'album', albumId, 5);

  await removeScanPath(db, music);

  expect(await listRecentlyPlayed(db)).toEqual([]);
  expect(await db.getAllAsync('SELECT id FROM albums', [])).toEqual([]);
  expect(await db.getAllAsync('SELECT id FROM artists', [])).toEqual([]);
});

describe('folderName', () => {
  test.each([
    [MUSIC, 'Music'],
    ['content://com.android.externalstorage.documents/tree/primary%3AMusic%2FRoad%20Trip', 'Road Trip'],
    ['content://com.android.externalstorage.documents/tree/1A2B-3C4D%3A', 'Folder'],
    ['file:///storage/emulated/0/Music/', 'Music'],
    ['content://com.android.externalstorage.documents/tree/primary%3AMix%2F100%', '100%'],
  ])('%s → %s', (uri, name) => {
    expect(folderName(uri)).toBe(name);
  });
});

describe('isInside', () => {
  const ROOT = 'content://com.android.externalstorage.documents/tree/primary%3A';
  test.each([
    [`${MUSIC}%2FRock`, MUSIC, true],
    [`${MUSIC}%2FRock%2FLive`, MUSIC, true],
    [MUSIC, ROOT, true],
    [MUSIC, MUSIC, false],
    [`${MUSIC}Videos`, MUSIC, false],
    [MUSIC, `${MUSIC}%2FRock`, false],
    ['content://com.android.externalstorage.documents/tree/1A2B-3C4D%3AMusic', ROOT, false],
    ['file:///storage/emulated/0/Music/Rock', 'file:///storage/emulated/0/Music/', true],
  ])('%s inside %s → %s', (inner, outer, expected) => {
    expect(isInside(inner, outer)).toBe(expected);
  });
});
