import { beforeEach, describe, expect, test } from '@jest/globals';

import { openMemoryDb } from '../../../jest/node-sqlite';
import { findOrCreateAlbum } from '@/models/albums';
import { findOrCreateArtist } from '@/models/artists';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';

let db: Db;
let raw: ReturnType<typeof openMemoryDb>['raw'];

beforeEach(async () => {
  ({ db, raw } = openMemoryDb());
  await migrate(db);
});

const count = (table: string) => (raw.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;

describe('findOrCreateArtist', () => {
  test('creates an artist once and reuses it, ignoring case and extra spaces', async () => {
    const first = await findOrCreateArtist(db, 'Northbound Static');
    const again = await findOrCreateArtist(db, '  northbound   STATIC ');

    expect(again).toBe(first);
    expect(count('artists')).toBe(1);
    expect(raw.prepare('SELECT name, name_key FROM artists').get()).toEqual({
      name: 'Northbound Static',
      name_key: 'northbound static',
    });
  });

  test('a blank or missing name means no artist', async () => {
    expect(await findOrCreateArtist(db, '   ')).toBeNull();
    expect(await findOrCreateArtist(db, undefined)).toBeNull();
    expect(count('artists')).toBe(0);
  });

  test('a YouTube channel id is filled in on an artist first seen in tags', async () => {
    const fromTags = await findOrCreateArtist(db, 'Northbound Static');
    const fromDownload = await findOrCreateArtist(db, 'Northbound Static', 'UC123');

    expect(fromDownload).toBe(fromTags);
    expect(raw.prepare('SELECT yt_channel_id FROM artists').get()).toEqual({ yt_channel_id: 'UC123' });
  });

  test('a known channel id wins over the name', async () => {
    const id = await findOrCreateArtist(db, 'Northbound Static', 'UC123');

    expect(await findOrCreateArtist(db, 'Northbound Static (Official)', 'UC123')).toBe(id);
    expect(count('artists')).toBe(1);
  });
});

describe('findOrCreateAlbum', () => {
  test('creates an album once per artist and reuses it', async () => {
    const artistId = await findOrCreateArtist(db, 'Northbound Static');
    const first = await findOrCreateAlbum(db, 'Low Tide', artistId);

    expect(await findOrCreateAlbum(db, ' low  tide ', artistId)).toBe(first);
    expect(count('albums')).toBe(1);
  });

  test('the same title by different artists is two albums', async () => {
    const a = await findOrCreateArtist(db, 'Northbound Static');
    const b = await findOrCreateArtist(db, 'Zed Coast');

    expect(await findOrCreateAlbum(db, 'Low Tide', a)).not.toBe(await findOrCreateAlbum(db, 'Low Tide', b));
  });

  test('an album with no artist is reused too', async () => {
    const first = await findOrCreateAlbum(db, 'Untitled Mixes', null);

    expect(await findOrCreateAlbum(db, 'Untitled Mixes', null)).toBe(first);
    expect(count('albums')).toBe(1);
  });

  test('a blank or missing title means no album', async () => {
    expect(await findOrCreateAlbum(db, '', null)).toBeNull();
    expect(await findOrCreateAlbum(db, null, null)).toBeNull();
    expect(count('albums')).toBe(0);
  });

  test('a known YouTube browse id wins over the title', async () => {
    const id = await findOrCreateAlbum(db, 'Low Tide', null, { ytBrowseId: 'MPREb_1' });

    expect(await findOrCreateAlbum(db, 'Low Tide (Deluxe)', null, { ytBrowseId: 'MPREb_1' })).toBe(id);
    expect(count('albums')).toBe(1);
  });

  test('fills in missing artwork and browse id without overwriting what is there', async () => {
    const id = await findOrCreateAlbum(db, 'Low Tide', null, { artworkPath: 'file:///art/first.jpg' });
    await findOrCreateAlbum(db, 'Low Tide', null, { artworkPath: 'file:///art/second.jpg', ytBrowseId: 'MPREb_1' });

    expect(raw.prepare('SELECT artwork_path, yt_browse_id FROM albums WHERE id = ?').get(id)).toEqual({
      artwork_path: 'file:///art/first.jpg',
      yt_browse_id: 'MPREb_1',
    });
  });
});
