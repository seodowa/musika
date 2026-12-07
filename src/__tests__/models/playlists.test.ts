import { beforeEach, describe, expect, test } from '@jest/globals';

import { openMemoryDb } from '../../../jest/node-sqlite';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';
import { addSongsToPlaylist, createPlaylist, getPlaylist, listPlaylists, listPlaylistSongs, playlistHasSong } from '@/models/playlists';
import { addSong } from '@/models/songs';

let db: Db;
let raw: ReturnType<typeof openMemoryDb>['raw'];
let scanPathId: number;

beforeEach(async () => {
  ({ db, raw } = openMemoryDb());
  await migrate(db);
  scanPathId = Number(raw.prepare("INSERT INTO scan_paths (uri, added_at) VALUES ('content://music', 1)").run().lastInsertRowid);
});

const song = (title: string) => addSong(db, { source: 'local', title, fileUri: `content://music/${title}.mp3`, scanPathId, addedAt: 1 });

const songTitles = async (playlistId: number) => (await listPlaylistSongs(db, playlistId)).map((s) => s.title);

describe('createPlaylist', () => {
  test('stores the tidied name, its sort key and the time', async () => {
    const id = await createPlaylist(db, '  Late   Drive ', 100);

    expect(raw.prepare('SELECT name, name_key, created_at, updated_at FROM playlists WHERE id = ?').get(id)).toEqual({
      name: 'Late Drive',
      name_key: 'late drive',
      created_at: 100,
      updated_at: 100,
    });
  });

  test('refuses a blank name', async () => {
    await expect(createPlaylist(db, '   ')).rejects.toThrow('A playlist needs a name.');
  });
});

describe('addSongsToPlaylist', () => {
  test('keeps songs in the order given, appending on later adds', async () => {
    const playlistId = await createPlaylist(db, 'Late Drive', 1);
    const [a, b, c] = [await song('Afterglow'), await song('Bloom'), await song('Coast')];

    await addSongsToPlaylist(db, playlistId, [b, a], 2);
    await addSongsToPlaylist(db, playlistId, [c], 3);

    expect(await songTitles(playlistId)).toEqual(['Bloom', 'Afterglow', 'Coast']);
    expect(raw.prepare('SELECT updated_at FROM playlists WHERE id = ?').get(playlistId)).toEqual({ updated_at: 3 });
  });

  test('keeps the order of a large add', async () => {
    const playlistId = await createPlaylist(db, 'Everything', 1);
    const titles = Array.from({ length: 700 }, (_, i) => `Song ${String(i).padStart(3, '0')}`);
    const ids = [];
    for (const title of titles) ids.push(await song(title));

    await addSongsToPlaylist(db, playlistId, ids.toReversed(), 2);

    expect(await songTitles(playlistId)).toEqual(titles.toReversed());
  });

  test('adds nothing if any song is missing', async () => {
    const playlistId = await createPlaylist(db, 'Late Drive', 1);
    const a = await song('Afterglow');

    await expect(addSongsToPlaylist(db, playlistId, [a, 999], 2)).rejects.toThrow(/FOREIGN KEY/);

    expect(await songTitles(playlistId)).toEqual([]);
    expect(raw.prepare('SELECT updated_at FROM playlists WHERE id = ?').get(playlistId)).toEqual({ updated_at: 1 });
  });

  test('keeps the rest in order after a song is deleted, and still appends at the end', async () => {
    const playlistId = await createPlaylist(db, 'Late Drive', 1);
    const [a, b, c] = [await song('Afterglow'), await song('Bloom'), await song('Coast')];
    await addSongsToPlaylist(db, playlistId, [a, b, c]);

    raw.prepare('DELETE FROM songs WHERE id = ?').run(b);
    await addSongsToPlaylist(db, playlistId, [a]);

    expect(await songTitles(playlistId)).toEqual(['Afterglow', 'Coast', 'Afterglow']);
  });
});

describe('listPlaylists', () => {
  test('shows each playlist with its song count', async () => {
    const id = await createPlaylist(db, 'Late Drive', 1);
    await addSongsToPlaylist(db, id, [await song('Afterglow'), await song('Bloom')], 5);

    expect(await listPlaylists(db, 'name')).toEqual([{ id, name: 'Late Drive', songCount: 2, updatedAt: 5 }]);
  });

  test('by name, and by name for the artist sort', async () => {
    await createPlaylist(db, 'sunday slow', 1);
    await createPlaylist(db, 'Late Drive', 2);
    await createPlaylist(db, 'Rainy Commute', 3);

    const names = async (sort: 'name' | 'artist') => (await listPlaylists(db, sort)).map((p) => p.name);
    expect(await names('name')).toEqual(['Late Drive', 'Rainy Commute', 'sunday slow']);
    expect(await names('artist')).toEqual(['Late Drive', 'Rainy Commute', 'sunday slow']);
  });

  test('by recently played, then never-played by name', async () => {
    const drive = await createPlaylist(db, 'Late Drive', 1);
    const rainy = await createPlaylist(db, 'Rainy Commute', 2);
    await createPlaylist(db, 'Sunday Slow', 3);
    raw.prepare('INSERT INTO plays (played_at, playlist_id) VALUES (?, ?)').run(10, drive);
    raw.prepare('INSERT INTO plays (played_at, playlist_id) VALUES (?, ?)').run(20, rainy);

    expect((await listPlaylists(db, 'recentlyPlayed')).map((p) => p.name)).toEqual(['Rainy Commute', 'Late Drive', 'Sunday Slow']);
  });

  test('by recently added, newest first', async () => {
    await createPlaylist(db, 'Old', 1);
    await createPlaylist(db, 'Newest', 3);
    await createPlaylist(db, 'Middle', 2);

    expect((await listPlaylists(db, 'recentlyAdded')).map((p) => p.name)).toEqual(['Newest', 'Middle', 'Old']);
  });
});

describe('playlistHasSong', () => {
  test('is true only for a song in that playlist', async () => {
    const drive = await createPlaylist(db, 'Late Drive', 1);
    const other = await createPlaylist(db, 'Other', 2);
    const [a, b] = [await song('Afterglow'), await song('Bloom')];
    await addSongsToPlaylist(db, drive, [a]);

    expect(await playlistHasSong(db, drive, a)).toBe(true);
    expect(await playlistHasSong(db, drive, b)).toBe(false);
    expect(await playlistHasSong(db, other, a)).toBe(false);
  });
});

describe('getPlaylist', () => {
  test('returns the id and name, or null for an unknown id', async () => {
    const id = await createPlaylist(db, 'Late Drive', 1);

    expect(await getPlaylist(db, id)).toEqual({ id, name: 'Late Drive' });
    expect(await getPlaylist(db, id + 1)).toBeNull();
  });
});
