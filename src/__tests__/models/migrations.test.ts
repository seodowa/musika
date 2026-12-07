import { beforeEach, describe, expect, test } from '@jest/globals';

import { openMemoryDb } from '../../../jest/node-sqlite';
import { migrate, MIGRATIONS } from '@/models/migrations';

let db: ReturnType<typeof openMemoryDb>['db'];
let raw: ReturnType<typeof openMemoryDb>['raw'];

beforeEach(async () => {
  ({ db, raw } = openMemoryDb());
  await migrate(db);
});

const version = () => (raw.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
const count = (table: string) => (raw.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;
const run = (sql: string, ...params: (string | number | null)[]) => raw.prepare(sql).run(...params);

function addScanPath() {
  return Number(run('INSERT INTO scan_paths (uri, added_at) VALUES (?, ?)', 'content://music', 1).lastInsertRowid);
}

function addLocalSong(scanPathId: number, uri = 'content://music/glass-hours.mp3') {
  return Number(
    run(
      `INSERT INTO songs (title, title_key, source, file_uri, scan_path_id, added_at)
       VALUES ('Glass Hours', 'glass hours', 'local', ?, ?, 1)`,
      uri,
      scanPathId,
    ).lastInsertRowid,
  );
}

test('creates the library and queue tables and records the latest version', () => {
  const tables = raw
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all()
    .map((row) => (row as { name: string }).name);

  expect(tables).toEqual([
    'albums',
    'artists',
    'download_prefs',
    'downloads',
    'playlist_pending',
    'playlist_songs',
    'playlists',
    'plays',
    'queue_items',
    'queue_state',
    'recent_searches',
    'scan_paths',
    'song_lyrics',
    'songs',
  ]);
  expect(version()).toBe(MIGRATIONS.length);
});

test('running again changes nothing', async () => {
  await migrate(db);

  expect(version()).toBe(MIGRATIONS.length);
});

test('a failed migration is rolled back and keeps the old version', async () => {
  const fresh = openMemoryDb();

  await expect(migrate(fresh.db, ['CREATE TABLE ok (x);', 'CREATE TABLE half (x); NOT VALID SQL;'])).rejects.toThrow();

  const tables = fresh.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
  expect(tables).toEqual([{ name: 'ok' }]);
  expect((fresh.raw.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(1);
});

describe('deleting', () => {
  test('a song removes its playlist entries and play history', () => {
    const songId = addLocalSong(addScanPath());
    const playlistId = Number(
      run("INSERT INTO playlists (name, name_key, created_at, updated_at) VALUES ('Late Drive', 'late drive', 1, 1)").lastInsertRowid,
    );
    run('INSERT INTO playlist_songs (playlist_id, position, song_id) VALUES (?, 0, ?)', playlistId, songId);
    run('INSERT INTO plays (played_at, song_id) VALUES (1, ?)', songId);

    run('DELETE FROM songs WHERE id = ?', songId);

    expect(count('playlist_songs')).toBe(0);
    expect(count('plays')).toBe(0);
    expect(count('playlists')).toBe(1);
  });

  test('a song removes its saved lyrics', () => {
    const songId = addLocalSong(addScanPath());
    run("INSERT INTO song_lyrics (song_id, text, source) VALUES (?, 'Words', 'Source: X')", songId);

    run('DELETE FROM songs WHERE id = ?', songId);

    expect(count('song_lyrics')).toBe(0);
  });

  test('a scan folder removes the songs found in it', () => {
    const scanPathId = addScanPath();
    addLocalSong(scanPathId, 'content://music/a.mp3');
    addLocalSong(scanPathId, 'content://music/b.mp3');

    run('DELETE FROM scan_paths WHERE id = ?', scanPathId);

    expect(count('songs')).toBe(0);
  });

  test('an artist keeps their songs, with no artist', () => {
    const artistId = Number(run("INSERT INTO artists (name, name_key) VALUES ('Northbound Static', 'northbound static')").lastInsertRowid);
    const songId = addLocalSong(addScanPath());
    run('UPDATE songs SET artist_id = ? WHERE id = ?', artistId, songId);

    run('DELETE FROM artists WHERE id = ?', artistId);

    expect(raw.prepare('SELECT artist_id FROM songs').get()).toEqual({ artist_id: null });
  });
});

describe('songs', () => {
  test('a YouTube song needs its video id and quality, and no scan folder', () => {
    const insert = (videoId: string | null, quality: string | null) =>
      run(
        `INSERT INTO songs (title, title_key, source, yt_video_id, quality, file_uri, added_at)
         VALUES ('Low Tide', 'low tide', 'youtube', ?, ?, ?, 1)`,
        videoId,
        quality,
        `file:///downloads/${videoId}.m4a`,
      );

    expect(() => insert(null, 'normal')).toThrow(/CHECK/);
    expect(() => insert('abc123', null)).toThrow(/CHECK/);
    expect(() => insert('abc123', 'normal')).not.toThrow();
  });

  test('a local song needs its scan folder', () => {
    expect(() =>
      run(
        `INSERT INTO songs (title, title_key, source, file_uri, added_at)
         VALUES ('Glass Hours', 'glass hours', 'local', 'content://music/x.mp3', 1)`,
      ),
    ).toThrow(/CHECK/);
  });

  test('every song needs a file, and two songs cannot share one', () => {
    const scanPathId = addScanPath();
    addLocalSong(scanPathId, 'content://music/same.mp3');

    expect(() => addLocalSong(scanPathId, 'content://music/same.mp3')).toThrow(/UNIQUE/);
    expect(() =>
      run(
        `INSERT INTO songs (title, title_key, source, scan_path_id, added_at)
         VALUES ('No File', 'no file', 'local', ?, 1)`,
        scanPathId,
      ),
    ).toThrow(/NOT NULL/);
  });

  test('links to a missing artist are refused', () => {
    const songId = addLocalSong(addScanPath());

    expect(() => run('UPDATE songs SET artist_id = 999 WHERE id = ?', songId)).toThrow(/FOREIGN KEY/);
  });
});

test('an album title is unique, whatever its artists', () => {
  const insert = () => run("INSERT INTO albums (title, title_key) VALUES ('Low Tide', 'low tide')");

  insert();
  expect(() => insert()).toThrow(/UNIQUE/);
});

test('version 2 merges albums that share a title, keeping their songs and plays', async () => {
  const old = openMemoryDb();
  await migrate(old.db, MIGRATIONS.slice(0, 1));
  const sql = (text: string) => old.raw.prepare(text).run();
  sql("INSERT INTO scan_paths (id, uri, added_at) VALUES (1, 'content://music', 1)");
  sql("INSERT INTO artists (id, name, name_key) VALUES (1, 'Ozzy Osbourne', 'ozzy osbourne'), (2, 'Metallica', 'metallica')");
  sql(`INSERT INTO albums (id, title, title_key, artist_id, artwork_path) VALUES
    (1, 'Download', 'download', 1, NULL), (2, 'Download', 'download', 2, 'file:///art/download.jpg'), (3, 'Aura', 'aura', NULL, NULL)`);
  sql(`INSERT INTO songs (id, title, title_key, artist_id, album_id, source, file_uri, scan_path_id, added_at) VALUES
    (1, 'Crazy Train', 'crazy train', 1, 1, 'local', 'content://music/a.mp3', 1, 1),
    (2, 'Orion', 'orion', 2, 2, 'local', 'content://music/b.mp3', 1, 2),
    (3, 'Aura', 'aura', NULL, 3, 'local', 'content://music/c.mp3', 1, 3)`);
  sql('INSERT INTO plays (played_at, album_id) VALUES (5, 2)');

  await migrate(old.db, MIGRATIONS.slice(0, 2));

  const all = (text: string) => old.raw.prepare(text).all();
  expect((old.raw.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(2);
  expect(all('SELECT * FROM albums ORDER BY id')).toEqual([
    { id: 1, title: 'Download', title_key: 'download', artwork_path: 'file:///art/download.jpg', yt_browse_id: null },
    { id: 3, title: 'Aura', title_key: 'aura', artwork_path: null, yt_browse_id: null },
  ]);
  expect(all('SELECT id, album_id FROM songs ORDER BY id')).toEqual([
    { id: 1, album_id: 1 },
    { id: 2, album_id: 1 },
    { id: 3, album_id: 3 },
  ]);
  expect(all('SELECT album_id FROM plays')).toEqual([{ album_id: 1 }]);
  expect(all('PRAGMA foreign_key_check')).toEqual([]);
  expect(all('PRAGMA foreign_keys')).toEqual([{ foreign_keys: 1 }]);
});

test('a play points at exactly one song, playlist or album', () => {
  const songId = addLocalSong(addScanPath());
  const albumId = Number(run("INSERT INTO albums (title, title_key) VALUES ('Low Tide', 'low tide')").lastInsertRowid);

  expect(() => run('INSERT INTO plays (played_at) VALUES (1)')).toThrow(/CHECK/);
  expect(() => run('INSERT INTO plays (played_at, song_id, album_id) VALUES (1, ?, ?)', songId, albumId)).toThrow(/CHECK/);
  expect(() => run('INSERT INTO plays (played_at, album_id) VALUES (1, ?)', albumId)).not.toThrow();
});

describe('queue', () => {
  const addItem = (songId: number, position: number) =>
    Number(run('INSERT INTO queue_items (song_id, position, list_position) VALUES (?, ?, ?)', songId, position, position).lastInsertRowid);

  test('deleting a song takes it out of the queue and clears it as the current song', () => {
    const scanPathId = addScanPath();
    const kept = addLocalSong(scanPathId, 'content://music/a.mp3');
    const gone = addLocalSong(scanPathId, 'content://music/b.mp3');
    addItem(kept, 0);
    const current = addItem(gone, 1);
    run("INSERT INTO queue_state (id, current_item_id, position_ms, shuffle, repeat) VALUES (1, ?, 5000, 0, 'off')", current);

    run('DELETE FROM songs WHERE id = ?', gone);

    expect(raw.prepare('SELECT song_id FROM queue_items').all()).toEqual([{ song_id: kept }]);
    expect(raw.prepare('SELECT current_item_id FROM queue_state').get()).toEqual({ current_item_id: null });
  });

  test('a song can be queued twice', () => {
    const songId = addLocalSong(addScanPath());
    addItem(songId, 0);

    expect(() => addItem(songId, 1)).not.toThrow();
  });

  test('the queue state is a single row with a known repeat mode', () => {
    const insert = (id: number, repeat: string) =>
      run('INSERT INTO queue_state (id, position_ms, shuffle, repeat) VALUES (?, 0, 0, ?)', id, repeat);

    expect(() => insert(2, 'off')).toThrow(/CHECK/);
    expect(() => insert(1, 'twice')).toThrow(/CHECK/);
    expect(() => insert(1, 'all')).not.toThrow();
  });
});

test('downloads start with Normal quality and Wi-Fi only off', () => {
  expect(raw.prepare('SELECT quality, wifi_only AS wifiOnly FROM download_prefs').all()).toEqual([{ quality: 'normal', wifiOnly: 0 }]);
});

test('a download has a known quality and state, once per video', () => {
  const add = (videoId: string, quality: string, state: string) =>
    run(`INSERT INTO downloads (yt_video_id, title, quality, state, added_at) VALUES (?, 'Undertow', ?, ?, 1)`, videoId, quality, state);
  add('BSTsnWoslP4', 'high', 'queued');

  expect(() => add('BSTsnWoslP4', 'normal', 'queued')).toThrow();
  expect(() => add('aaaaaaaaaaa', 'lossless', 'queued')).toThrow();
  expect(() => add('bbbbbbbbbbb', 'normal', 'done')).toThrow();
  expect(count('downloads')).toBe(1);
});

test('a recent search is kept once, whatever its case', () => {
  run(`INSERT INTO recent_searches (query, searched_at) VALUES ('Undertow', 1)`);

  expect(() => run(`INSERT INTO recent_searches (query, searched_at) VALUES ('undertow', 2)`)).toThrow();
});

test('version 7 keeps existing playlists, with no YouTube id', async () => {
  const old = openMemoryDb();
  await migrate(old.db, MIGRATIONS.slice(0, 6));
  old.raw.prepare("INSERT INTO playlists (name, name_key, created_at, updated_at) VALUES ('Late Drive', 'late drive', 1, 1)").run();

  await migrate(old.db);

  expect(old.raw.prepare('SELECT name, yt_playlist_id FROM playlists').all()).toEqual([{ name: 'Late Drive', yt_playlist_id: null }]);
});

describe('YouTube playlists', () => {
  const addPlaylist = (ytId: string | null) =>
    run("INSERT INTO playlists (name, name_key, created_at, updated_at, yt_playlist_id) VALUES ('P', 'p', 1, 1, ?)", ytId);

  test('a YouTube playlist is saved once, but many playlists can have no YouTube id', () => {
    addPlaylist(null);
    addPlaylist(null);
    addPlaylist('PLabc');

    expect(() => addPlaylist('PLabc')).toThrow(/UNIQUE/);
  });

  test('deleting a playlist removes its pending tracks', () => {
    const id = Number(addPlaylist('PLabc').lastInsertRowid);
    run("INSERT INTO playlist_pending (playlist_id, position, yt_video_id) VALUES (?, 0, 'aaaaaaaaaaa')", id);

    run('DELETE FROM playlists WHERE id = ?', id);

    expect(count('playlist_pending')).toBe(0);
  });
});
