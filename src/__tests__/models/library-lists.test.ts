import { beforeEach, describe, expect, test } from '@jest/globals';

import { openMemoryDb } from '../../../jest/node-sqlite';
import { findOrCreateAlbum, listAlbums } from '@/models/albums';
import { findOrCreateArtist, listArtists } from '@/models/artists';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';
import { recordPlay } from '@/models/plays';
import { addSong } from '@/models/songs';
import type { LibrarySort } from '@/models/sort-key';

let db: Db;
let raw: ReturnType<typeof openMemoryDb>['raw'];
let scanPathId: number;

beforeEach(async () => {
  ({ db, raw } = openMemoryDb());
  await migrate(db);
  scanPathId = Number(raw.prepare("INSERT INTO scan_paths (uri, added_at) VALUES ('content://music', 1)").run().lastInsertRowid);
});

async function song(title: string, { artist, album, addedAt = 1 }: { artist?: string; album?: string; addedAt?: number } = {}) {
  const artistId = await findOrCreateArtist(db, artist);
  const albumId = await findOrCreateAlbum(db, album);
  return addSong(db, { source: 'local', title, fileUri: `content://music/${title}.mp3`, scanPathId, artistId, albumId, addedAt });
}

const albumTitles = async (sort: LibrarySort) => (await listAlbums(db, sort)).map((a) => a.title);
const artistNames = async (sort: LibrarySort) => (await listArtists(db, sort)).map((a) => a.name);

describe('listAlbums', () => {
  test('shows albums that have songs, with artist and song count', async () => {
    await song('Glass Hours', { artist: 'Northbound Static', album: 'Low Tide' });
    await song('Static Bloom', { artist: 'Northbound Static', album: 'Low Tide' });
    await findOrCreateAlbum(db, 'Empty Album');

    expect(await listAlbums(db, 'name')).toEqual([
      { id: expect.any(Number), title: 'Low Tide', artistName: 'Northbound Static', artistCount: 1, artworkPath: null, songCount: 2 },
    ]);
  });

  test('one album per title, led by the artist of its earliest song', async () => {
    await song('Orion', { artist: 'Metallica', album: 'Download', addedAt: 2 });
    await song('Crazy Train', { artist: 'Ozzy Osbourne', album: 'Download', addedAt: 1 });
    await song('Enter Sandman', { artist: 'Metallica', album: 'Download', addedAt: 3 });
    await song('Paranoid', { artist: 'Black Sabbath', album: 'download', addedAt: 4 });
    await song('Untagged', { album: 'Download', addedAt: 0 });

    expect(await listAlbums(db, 'name')).toEqual([
      { id: expect.any(Number), title: 'Download', artistName: 'Ozzy Osbourne', artistCount: 3, artworkPath: null, songCount: 5 },
    ]);
  });

  test('an album with no tagged artists has none', async () => {
    await song('a', { album: 'Basement Tapes' });

    expect(await listAlbums(db, 'name')).toMatchObject([{ artistName: null, artistCount: 0 }]);
  });

  test('by name, by artist (no artist last), by recently added', async () => {
    await song('a', { artist: 'Zed Coast', album: 'Afterlight', addedAt: 3 });
    await song('b', { artist: 'Northbound Static', album: 'Low Tide', addedAt: 1 });
    await song('c', { album: 'Basement Tapes', addedAt: 2 });

    expect(await albumTitles('name')).toEqual(['Afterlight', 'Basement Tapes', 'Low Tide']);
    expect(await albumTitles('artist')).toEqual(['Low Tide', 'Afterlight', 'Basement Tapes']);
    expect(await albumTitles('recentlyAdded')).toEqual(['Afterlight', 'Basement Tapes', 'Low Tide']);
  });

  test('by recently played album, never-played last', async () => {
    await song('a', { album: 'Afterlight' });
    await song('b', { album: 'Low Tide' });
    await song('c', { album: 'Basement Tapes' });
    const lowTide = (await findOrCreateAlbum(db, 'Low Tide'))!;
    await recordPlay(db, 'album', lowTide, 5);

    expect(await albumTitles('recentlyPlayed')).toEqual(['Low Tide', 'Afterlight', 'Basement Tapes']);
  });
});

describe('listArtists', () => {
  test('shows artists that have songs, with song count', async () => {
    await song('Glass Hours', { artist: 'Northbound Static' });
    await song('Static Bloom', { artist: 'Northbound Static' });
    await findOrCreateArtist(db, 'Nobody Yet');

    expect(await listArtists(db, 'name')).toEqual([{ id: expect.any(Number), name: 'Northbound Static', songCount: 2 }]);
  });

  test('by name (also for the artist sort) and by newest song', async () => {
    await song('a', { artist: 'zed coast', addedAt: 1 });
    await song('b', { artist: 'Northbound Static', addedAt: 3 });
    await song('c', { artist: 'Afterhours', addedAt: 2 });

    expect(await artistNames('name')).toEqual(['Afterhours', 'Northbound Static', 'zed coast']);
    expect(await artistNames('artist')).toEqual(['Afterhours', 'Northbound Static', 'zed coast']);
    expect(await artistNames('recentlyAdded')).toEqual(['Northbound Static', 'Afterhours', 'zed coast']);
  });

  test('by latest play of their songs or albums, never-played last', async () => {
    const a = await song('a', { artist: 'Afterhours' });
    await song('b', { artist: 'Northbound Static', album: 'Low Tide' });
    await song('c', { artist: 'Zed Coast' });
    const lowTide = (await findOrCreateAlbum(db, 'Low Tide'))!;
    await recordPlay(db, 'song', a, 10);
    await recordPlay(db, 'album', lowTide, 20);

    expect(await artistNames('recentlyPlayed')).toEqual(['Northbound Static', 'Afterhours', 'Zed Coast']);
  });
});
