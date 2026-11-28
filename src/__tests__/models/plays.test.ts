import { beforeEach, expect, test } from '@jest/globals';

import { openMemoryDb } from '../../../jest/node-sqlite';
import { findOrCreateAlbum } from '@/models/albums';
import { findOrCreateArtist } from '@/models/artists';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';
import { createPlaylist } from '@/models/playlists';
import { listRecentlyPlayed, recordPlay } from '@/models/plays';
import { addSong } from '@/models/songs';

let db: Db;
let raw: ReturnType<typeof openMemoryDb>['raw'];
let scanPathId: number;

beforeEach(async () => {
  ({ db, raw } = openMemoryDb());
  await migrate(db);
  scanPathId = Number(raw.prepare("INSERT INTO scan_paths (uri, added_at) VALUES ('content://music', 1)").run().lastInsertRowid);
});

const song = (title: string, artistId: number | null = null, albumId: number | null = null) =>
  addSong(db, { source: 'local', title, fileUri: `content://music/${title}.mp3`, scanPathId, artistId, albumId, addedAt: 1 });

test('records a play of a song, playlist or album', async () => {
  const songId = await song('Glass Hours');
  const playlistId = await createPlaylist(db, 'Late Drive', 1);
  const albumId = (await findOrCreateAlbum(db, 'Low Tide'))!;

  await recordPlay(db, 'song', songId, 10);
  await recordPlay(db, 'playlist', playlistId, 20);
  await recordPlay(db, 'album', albumId, 30);

  expect(raw.prepare('SELECT played_at, song_id, playlist_id, album_id FROM plays ORDER BY played_at').all()).toEqual([
    { played_at: 10, song_id: songId, playlist_id: null, album_id: null },
    { played_at: 20, song_id: null, playlist_id: playlistId, album_id: null },
    { played_at: 30, song_id: null, playlist_id: null, album_id: albumId },
  ]);
});

test('mixes songs, playlists and albums, newest first, with names and artists', async () => {
  const artistId = await findOrCreateArtist(db, 'Northbound Static');
  const songId = await song('Glass Hours', artistId);
  const playlistId = await createPlaylist(db, 'Late Drive', 1);
  const albumId = (await findOrCreateAlbum(db, 'Low Tide', { artworkPath: 'file:///art/low-tide.jpg' }))!;
  await song('Static Bloom', artistId, albumId);
  await song('Undertow', await findOrCreateArtist(db, 'Zed Coast'), albumId);

  await recordPlay(db, 'album', albumId, 10);
  await recordPlay(db, 'song', songId, 20);
  await recordPlay(db, 'playlist', playlistId, 30);

  expect(await listRecentlyPlayed(db)).toEqual([
    { kind: 'playlist', id: playlistId, title: 'Late Drive', artistName: null, artworkPath: null, playedAt: 30 },
    { kind: 'song', id: songId, title: 'Glass Hours', artistName: 'Northbound Static', artworkPath: null, playedAt: 20 },
    {
      kind: 'album',
      id: albumId,
      title: 'Low Tide',
      artistName: 'Northbound Static',
      artworkPath: 'file:///art/low-tide.jpg',
      playedAt: 10,
    },
  ]);
});

test('shows each item once, at its latest play', async () => {
  const a = await song('Afterglow');
  const b = await song('Bloom');
  await recordPlay(db, 'song', a, 10);
  await recordPlay(db, 'song', b, 20);
  await recordPlay(db, 'song', a, 30);

  expect((await listRecentlyPlayed(db)).map((item) => [item.title, item.playedAt])).toEqual([
    ['Afterglow', 30],
    ['Bloom', 20],
  ]);
});

test('keeps one play per item however often it is played', async () => {
  const a = await song('Afterglow');
  const playlistId = await createPlaylist(db, 'Late Drive', 1);
  for (const at of [10, 20, 30]) await recordPlay(db, 'song', a, at);
  await recordPlay(db, 'playlist', playlistId, 40);

  expect(raw.prepare('SELECT played_at, song_id, playlist_id FROM plays ORDER BY played_at').all()).toEqual([
    { played_at: 30, song_id: a, playlist_id: null },
    { played_at: 40, song_id: null, playlist_id: playlistId },
  ]);
});

test('a song and a playlist with the same id are different items', async () => {
  const songId = await song('Glass Hours');
  const playlistId = await createPlaylist(db, 'Late Drive', 1);
  expect(songId).toBe(playlistId);

  await recordPlay(db, 'song', songId, 10);
  await recordPlay(db, 'playlist', playlistId, 20);

  expect((await listRecentlyPlayed(db)).map((item) => item.kind)).toEqual(['playlist', 'song']);
});

test('shows at most 10 items', async () => {
  for (let i = 0; i < 12; i++) await recordPlay(db, 'song', await song(`Song ${i}`), i);

  const recent = await listRecentlyPlayed(db);
  expect(recent).toHaveLength(10);
  expect(recent[0].title).toBe('Song 11');
  expect(recent[9].title).toBe('Song 2');
});

test('forgets plays of deleted songs', async () => {
  const songId = await song('Glass Hours');
  await recordPlay(db, 'song', songId, 10);

  raw.prepare('DELETE FROM songs WHERE id = ?').run(songId);

  expect(await listRecentlyPlayed(db)).toEqual([]);
});
