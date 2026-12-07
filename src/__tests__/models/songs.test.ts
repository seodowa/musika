import { beforeEach, describe, expect, test } from '@jest/globals';

import { openMemoryDb } from '../../../jest/node-sqlite';
import type { Db } from '@/models/db';
import { findOrCreateAlbum } from '@/models/albums';
import { findOrCreateArtist } from '@/models/artists';
import { migrate } from '@/models/migrations';
import { addSong, listSongs, librarySongIds, renameSong, searchLibrarySongs, songsInLibrary } from '@/models/songs';
import { sortKey, type LibrarySort } from '@/models/sort-key';

let db: Db;
let raw: ReturnType<typeof openMemoryDb>['raw'];
let scanPathId: number;

beforeEach(async () => {
  ({ db, raw } = openMemoryDb());
  await migrate(db);
  scanPathId = Number(raw.prepare("INSERT INTO scan_paths (uri, added_at) VALUES ('content://music', 1)").run().lastInsertRowid);
});

function addArtist(name: string) {
  return Number(raw.prepare('INSERT INTO artists (name, name_key) VALUES (?, ?)').run(name, sortKey(name)).lastInsertRowid);
}

function addLocal(title: string, addedAt: number, artistId: number | null = null) {
  return addSong(db, { source: 'local', title, fileUri: `content://music/${title}.mp3`, scanPathId, addedAt, artistId });
}

function play(songId: number, at: number) {
  raw.prepare('INSERT INTO plays (played_at, song_id) VALUES (?, ?)').run(at, songId);
}

const titles = async (sort: LibrarySort) => (await listSongs(db, sort)).map((song) => song.title);

test('sort keys ignore case and extra spaces', () => {
  expect(sortKey('  Glass   Hours ')).toBe('glass hours');
});

describe('addSong', () => {
  test('stores a downloaded song with its video id, quality and sort key', async () => {
    const id = await addSong(db, {
      source: 'youtube',
      title: 'Low Tide',
      ytVideoId: 'abc123',
      quality: 'high',
      fileUri: 'file:///downloads/abc123.opus',
      durationMs: 201000,
      addedAt: 5,
    });

    expect(raw.prepare('SELECT * FROM songs WHERE id = ?').get(id)).toMatchObject({
      title: 'Low Tide',
      title_key: 'low tide',
      source: 'youtube',
      yt_video_id: 'abc123',
      quality: 'high',
      scan_path_id: null,
      duration_ms: 201000,
      added_at: 5,
    });
  });

  test('stores a scanned file with its folder and no video id', async () => {
    const id = await addLocal('Glass Hours', 3);

    expect(raw.prepare('SELECT source, yt_video_id, quality, scan_path_id FROM songs WHERE id = ?').get(id)).toEqual({
      source: 'local',
      yt_video_id: null,
      quality: null,
      scan_path_id: scanPathId,
    });
  });

  test('records when it was added if no time is given', async () => {
    const before = Date.now();
    const id = await addSong(db, { source: 'local', title: 'Now', fileUri: 'content://music/now.mp3', scanPathId });

    const { added_at } = raw.prepare('SELECT added_at FROM songs WHERE id = ?').get(id) as { added_at: number };
    expect(added_at).toBeGreaterThanOrEqual(before);
  });
});

describe('listSongs', () => {
  test('includes the artist and album names', async () => {
    const artistId = addArtist('Northbound Static');
    const albumId = Number(raw.prepare("INSERT INTO albums (title, title_key) VALUES ('Low Tide', 'low tide')").run().lastInsertRowid);
    const id = await addLocal('Glass Hours', 1, artistId);
    raw.prepare('UPDATE songs SET album_id = ? WHERE id = ?').run(albumId, id);

    expect(await listSongs(db, 'name')).toEqual([
      {
        id,
        title: 'Glass Hours',
        artistName: 'Northbound Static',
        albumTitle: 'Low Tide',
        durationMs: null,
        artworkPath: null,
        fileUri: 'content://music/Glass Hours.mp3',
      },
    ]);
  });

  test('by name, ignoring case', async () => {
    await addLocal('low tide', 1);
    await addLocal('Glass Hours', 2);
    await addLocal('Afterglow', 3);

    expect(await titles('name')).toEqual(['Afterglow', 'Glass Hours', 'low tide']);
  });

  test('by artist, then title, with songs that have no artist last', async () => {
    const zed = addArtist('Zed Coast');
    const north = addArtist('Northbound Static');
    await addLocal('Untagged', 1);
    await addLocal('Wire', 2, zed);
    await addLocal('Static Bloom', 3, north);
    await addLocal('Glass Hours', 4, north);

    expect(await titles('artist')).toEqual(['Glass Hours', 'Static Bloom', 'Wire', 'Untagged']);
  });

  test('by recently played, latest play first, never-played songs last by name', async () => {
    const a = await addLocal('Afterglow', 1);
    const b = await addLocal('Bloom', 2);
    await addLocal('Zero', 3);
    await addLocal('Coast', 4);
    play(a, 10);
    play(b, 20);
    play(a, 30);

    expect(await titles('recentlyPlayed')).toEqual(['Afterglow', 'Bloom', 'Coast', 'Zero']);
  });

  test('by recently added, newest first', async () => {
    await addLocal('Old', 1);
    await addLocal('Newest', 3);
    await addLocal('Middle', 2);

    expect(await titles('recentlyAdded')).toEqual(['Newest', 'Middle', 'Old']);
  });
});

describe('renameSong', () => {
  const artists = () => raw.prepare('SELECT name FROM artists ORDER BY name').all();

  test('changes the title and moves the song to the new artist, dropping the old one when empty', async () => {
    const id = await addLocal('glass hours', 1, addArtist('Nova'));

    await renameSong(db, id, '  Glass   Hours ', 'Northbound Static');

    expect(await listSongs(db, 'name')).toMatchObject([{ id, title: 'Glass Hours', artistName: 'Northbound Static' }]);
    expect(artists()).toEqual([{ name: 'Northbound Static' }]);
  });

  test('an existing artist is reused, and a blank artist clears it', async () => {
    const nova = addArtist('Nova');
    await addLocal('Keep', 1, nova);
    const id = await addLocal('Move', 1);

    await renameSong(db, id, 'Move', 'nova');
    expect(await listSongs(db, 'name')).toMatchObject([{ title: 'Keep' }, { title: 'Move', artistName: 'Nova' }]);

    await renameSong(db, id, 'Move', '  ');
    expect(await listSongs(db, 'name')).toMatchObject([{ title: 'Keep' }, { title: 'Move', artistName: null }]);
  });
});

describe('songsInLibrary', () => {
  const remote = (videoId: string, title: string, artist: string | null) => ({ videoId, title, artist });

  test('matches by video id', async () => {
    await addSong(db, { source: 'youtube', ytVideoId: 'aaaaaaaaaaa', quality: 'normal', title: 'A', fileUri: 'file:///a.m4a' });

    expect(await songsInLibrary(db, [remote('aaaaaaaaaaa', 'A', null), remote('bbbbbbbbbbb', 'B', null)])).toEqual(
      new Set(['aaaaaaaaaaa']),
    );
    expect(await songsInLibrary(db, [])).toEqual(new Set());
  });

  test('matches a different video id with the same title and artist, ignoring case and spaces', async () => {
    const artistId = await findOrCreateArtist(db, 'Nova');
    await addSong(db, {
      source: 'youtube',
      ytVideoId: 'aaaaaaaaaaa',
      quality: 'normal',
      title: 'Glass Hours',
      fileUri: 'file:///a.m4a',
      artistId,
    });

    expect(await songsInLibrary(db, [remote('ccccccccccc', ' glass  hours', 'NOVA')])).toEqual(new Set(['ccccccccccc']));
  });

  test('needs the artist to match too', async () => {
    const artistId = await findOrCreateArtist(db, 'Nova');
    await addLocal('Glass Hours', 1, artistId);
    await addLocal('Untitled', 1);

    expect(await songsInLibrary(db, [remote('ccccccccccc', 'Glass Hours', 'Other'), remote('ddddddddddd', 'Untitled', null)])).toEqual(
      new Set(),
    );
  });
});

describe('searching the library', () => {
  beforeEach(async () => {
    const add = (title: string, fileUri: string) =>
      addSong(db, { source: 'youtube', ytVideoId: fileUri.slice(-11), quality: 'normal', title, fileUri });
    await add('Glass Hours', 'file:///aaaaaaaaaa1');
    await add('Harbor Lights', 'file:///aaaaaaaaaa2');
    await add('100% Pure', 'file:///aaaaaaaaaa3');
  });

  test('matches part of a title, ignoring case, in title order', async () => {
    expect((await searchLibrarySongs(db, ' HOUR ')).map((s) => s.title)).toEqual(['Glass Hours']);
    expect((await searchLibrarySongs(db, 's')).map((s) => s.title)).toEqual(['Glass Hours', 'Harbor Lights']);
  });

  test('treats % and _ as plain text', async () => {
    expect((await searchLibrarySongs(db, '%')).map((s) => s.title)).toEqual(['100% Pure']);
    expect(await searchLibrarySongs(db, '_')).toEqual([]);
  });

  test('matches an artist or an album too', async () => {
    const artistId = await findOrCreateArtist(db, 'Mira Okafor');
    const albumId = await findOrCreateAlbum(db, 'Paper Lanterns');
    await addSong(db, { source: 'youtube', ytVideoId: 'aaaaaaaaaa4', quality: 'normal', title: 'One', fileUri: 'file:///4', artistId });
    await addSong(db, { source: 'youtube', ytVideoId: 'aaaaaaaaaa5', quality: 'normal', title: 'Two', fileUri: 'file:///5', albumId });

    expect((await searchLibrarySongs(db, 'okafor')).map((s) => s.title)).toEqual(['One']);
    expect((await searchLibrarySongs(db, 'lantern')).map((s) => s.title)).toEqual(['Two']);
  });

  test('a blank query finds nothing', async () => {
    expect(await searchLibrarySongs(db, '  ')).toEqual([]);
  });
});

describe('librarySongIds', () => {
  const remote = (videoId: string, title: string, artist: string | null) => ({ videoId, title, artist });

  test('maps a video id to its library song, preferring the same video id, then the lowest id', async () => {
    const artistId = await findOrCreateArtist(db, 'Nova');
    const same = { title: 'Glass Hours', artistId, fileUri: '' };
    const first = await addSong(db, { ...same, source: 'youtube', ytVideoId: 'xxxxxxxxxxx', quality: 'normal', fileUri: 'file:///1.m4a' });
    const second = await addSong(db, { ...same, source: 'youtube', ytVideoId: 'ccccccccccc', quality: 'normal', fileUri: 'file:///2.m4a' });

    const ids = await librarySongIds(db, [
      remote('ccccccccccc', 'Glass Hours', 'Nova'),
      remote('ddddddddddd', 'Glass Hours', 'Nova'),
      remote('eeeeeeeeeee', 'Nope', null),
    ]);

    expect(ids).toEqual(
      new Map([
        ['ccccccccccc', second],
        ['ddddddddddd', first],
      ]),
    );
    expect(await librarySongIds(db, [])).toEqual(new Map());
  });
});
