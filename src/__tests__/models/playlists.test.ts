import { beforeEach, describe, expect, test } from '@jest/globals';

import { openMemoryDb } from '../../../jest/node-sqlite';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';
import {
  addSongsToPlaylist,
  attachPendingSong,
  createPlaylist,
  getPlaylist,
  listPlaylists,
  listPlaylistSongs,
  playlistHasSong,
  saveYoutubePlaylist,
  hasYoutubePlaylist,
} from '@/models/playlists';
import type { RemoteSong } from '@/models/musika-api';
import { findOrCreateArtist } from '@/models/artists';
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

    expect(await listPlaylists(db, 'name')).toEqual([{ id, name: 'Late Drive', songCount: 2, pendingCount: 0, updatedAt: 5 }]);
  });

  test('counts pending tracks apart from songs, and drops them once attached', async () => {
    const t = { title: 'T', artist: null, album: null, durationMs: null, artworkUrl: null };
    const { playlistId } = await saveYoutubePlaylist(
      db,
      { id: 'PL1', name: 'One' },
      [
        { ...t, videoId: 'aaaaaaaaaaa' },
        { ...t, videoId: 'bbbbbbbbbbb' },
      ],
      1,
    );
    const counts = async () => (await listPlaylists(db, 'name')).map(({ songCount, pendingCount }) => ({ songCount, pendingCount }));

    expect(await counts()).toEqual([{ songCount: 0, pendingCount: 2 }]);
    await attachPendingSong(db, 'aaaaaaaaaaa', await song('A'), 2);
    expect(await counts()).toEqual([{ songCount: 1, pendingCount: 1 }]);
    expect((await getPlaylist(db, playlistId))?.pendingCount).toBe(1);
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

    expect(await getPlaylist(db, id)).toEqual({ id, name: 'Late Drive', pendingCount: 0 });
    expect(await getPlaylist(db, id + 1)).toBeNull();
  });
});

describe('saveYoutubePlaylist', () => {
  const track = (videoId: string, title = videoId, artist: string | null = null): RemoteSong => ({
    videoId,
    title,
    artist,
    album: null,
    durationMs: null,
    artworkUrl: null,
  });
  const yt = (videoId: string, title: string, artistId?: number | null) =>
    addSong(db, { source: 'youtube', ytVideoId: videoId, quality: 'normal', title, fileUri: `file:///${videoId}.m4a`, artistId });
  const pending = (playlistId: number) =>
    raw.prepare('SELECT position, yt_video_id AS videoId FROM playlist_pending WHERE playlist_id = ? ORDER BY position').all(playlistId);
  const slots = (playlistId: number) =>
    raw.prepare('SELECT position, song_id AS songId FROM playlist_songs WHERE playlist_id = ? ORDER BY position').all(playlistId);

  test('keeps order, attaches library tracks and parks missing ones', async () => {
    const a = await yt('aaaaaaaaaaa', 'A');
    const c = await yt('ccccccccccc', 'C');
    const tracks = [track('aaaaaaaaaaa'), track('bbbbbbbbbbb'), track('ccccccccccc'), track('ddddddddddd')];

    const { playlistId, missing } = await saveYoutubePlaylist(db, { id: 'PLabc', name: '  Road   Trip ' }, tracks, 5);

    expect(missing).toEqual([tracks[1], tracks[3]]);
    expect(slots(playlistId)).toEqual([
      { position: 0, songId: a },
      { position: 2, songId: c },
    ]);
    expect(pending(playlistId)).toEqual([
      { position: 1, videoId: 'bbbbbbbbbbb' },
      { position: 3, videoId: 'ddddddddddd' },
    ]);
    expect(raw.prepare('SELECT name, yt_playlist_id, updated_at FROM playlists WHERE id = ?').get(playlistId)).toEqual({
      name: 'Road Trip',
      yt_playlist_id: 'PLabc',
      updated_at: 5,
    });
    expect(await songTitles(playlistId)).toEqual(['A', 'C']);
  });

  test('caps the stored name at 100 characters', async () => {
    const { playlistId } = await saveYoutubePlaylist(db, { id: 'PLlong', name: 'x'.repeat(150) }, [], 1);

    expect(raw.prepare('SELECT name FROM playlists WHERE id = ?').get(playlistId)).toEqual({ name: 'x'.repeat(100) });
  });

  test('pressing it again changes nothing and keeps the name', async () => {
    await yt('aaaaaaaaaaa', 'A');
    const tracks = [track('aaaaaaaaaaa'), track('bbbbbbbbbbb')];
    const first = await saveYoutubePlaylist(db, { id: 'PLabc', name: 'Road Trip' }, tracks, 1);
    await createPlaylist(db, 'Other', 1);

    const second = await saveYoutubePlaylist(db, { id: 'PLabc', name: 'Renamed' }, tracks, 2);

    expect(second.playlistId).toBe(first.playlistId);
    expect(second.missing).toEqual([tracks[1]]);
    expect(slots(first.playlistId)).toHaveLength(1);
    expect(pending(first.playlistId)).toHaveLength(1);
    expect(raw.prepare('SELECT count(*) AS n FROM playlists').get()).toEqual({ n: 2 });
    expect(raw.prepare('SELECT name FROM playlists WHERE id = ?').get(first.playlistId)).toEqual({ name: 'Road Trip' });
  });

  test('a blank name becomes Playlist', async () => {
    const { playlistId } = await saveYoutubePlaylist(db, { id: 'PLabc', name: '  ' }, [track('aaaaaaaaaaa')]);

    expect((await getPlaylist(db, playlistId))?.name).toBe('Playlist');
  });

  test('a title and artist match counts as in the library', async () => {
    const nova = await findOrCreateArtist(db, 'Nova');
    const id = await yt('xxxxxxxxxxx', 'Glass Hours', nova);

    const { playlistId, missing } = await saveYoutubePlaylist(db, { id: 'PLabc', name: 'P' }, [
      track('ccccccccccc', ' glass  hours', 'NOVA'),
    ]);

    expect(missing).toEqual([]);
    expect(slots(playlistId)).toEqual([{ position: 0, songId: id }]);
  });

  test('a track that is now in the library replaces its pending row on a re-run', async () => {
    const tracks = [track('aaaaaaaaaaa'), track('bbbbbbbbbbb')];
    const { playlistId } = await saveYoutubePlaylist(db, { id: 'PLabc', name: 'P' }, tracks);
    const a = await yt('aaaaaaaaaaa', 'A');

    await saveYoutubePlaylist(db, { id: 'PLabc', name: 'P' }, tracks);

    expect(slots(playlistId)).toEqual([{ position: 0, songId: a }]);
    expect(pending(playlistId)).toEqual([{ position: 1, videoId: 'bbbbbbbbbbb' }]);
  });

  test('deleting the playlist removes its pending tracks', async () => {
    const { playlistId } = await saveYoutubePlaylist(db, { id: 'PLabc', name: 'P' }, [track('aaaaaaaaaaa')]);

    raw.prepare('DELETE FROM playlists WHERE id = ?').run(playlistId);

    expect(pending(playlistId)).toEqual([]);
  });

  test('songs the user adds never take a pending slot', async () => {
    const { playlistId } = await saveYoutubePlaylist(db, { id: 'PLabc', name: 'P' }, [track('aaaaaaaaaaa'), track('bbbbbbbbbbb')]);
    const mine = await song('Mine');

    await addSongsToPlaylist(db, playlistId, [mine]);

    expect(slots(playlistId)).toEqual([{ position: 2, songId: mine }]);
  });

  test('a re-save leaves a track out of missing when a user song holds its slot', async () => {
    const two = [track('aaaaaaaaaaa'), track('bbbbbbbbbbb')];
    const { playlistId } = await saveYoutubePlaylist(db, { id: 'PLabc', name: 'P' }, two);
    const mine = await song('Mine');
    await addSongsToPlaylist(db, playlistId, [mine]);

    const { missing } = await saveYoutubePlaylist(db, { id: 'PLabc', name: 'P' }, [...two, track('ccccccccccc')]);

    expect(pending(playlistId)).toEqual([
      { position: 0, videoId: 'aaaaaaaaaaa' },
      { position: 1, videoId: 'bbbbbbbbbbb' },
    ]);
    expect(missing.map((m) => m.videoId)).toEqual(['aaaaaaaaaaa', 'bbbbbbbbbbb']);
    expect(slots(playlistId)).toEqual([{ position: 2, songId: mine }]);
  });

  test('a video at two positions is missing once and attaches at both', async () => {
    const { playlistId, missing } = await saveYoutubePlaylist(db, { id: 'PLabc', name: 'P' }, [
      track('aaaaaaaaaaa'),
      track('bbbbbbbbbbb'),
      track('aaaaaaaaaaa'),
    ]);

    expect(missing.map((m) => m.videoId)).toEqual(['aaaaaaaaaaa', 'bbbbbbbbbbb']);
    expect(pending(playlistId)).toHaveLength(3);

    await attachPendingSong(db, 'aaaaaaaaaaa', await song('A'));

    expect(slots(playlistId).map((r: any) => r.position)).toEqual([0, 2]);
  });
});

describe('attachPendingSong', () => {
  test('moves every pending row for that video into its playlist and bumps updated_at', async () => {
    const t = { title: 'T', artist: null, album: null, durationMs: null, artworkUrl: null };
    const one = await saveYoutubePlaylist(
      db,
      { id: 'PL1', name: 'One' },
      [
        { ...t, videoId: 'aaaaaaaaaaa' },
        { ...t, videoId: 'bbbbbbbbbbb' },
      ],
      1,
    );
    const two = await saveYoutubePlaylist(db, { id: 'PL2', name: 'Two' }, [{ ...t, videoId: 'bbbbbbbbbbb' }], 1);
    const id = await song('B');

    await attachPendingSong(db, 'bbbbbbbbbbb', id, 9);

    expect(await songTitles(one.playlistId)).toEqual(['B']);
    expect(await songTitles(two.playlistId)).toEqual(['B']);
    expect(raw.prepare('SELECT position FROM playlist_songs WHERE playlist_id = ?').get(one.playlistId)).toEqual({ position: 1 });
    expect(raw.prepare('SELECT count(*) AS n FROM playlist_pending WHERE yt_video_id = ?').get('bbbbbbbbbbb')).toEqual({ n: 0 });
    expect(raw.prepare('SELECT count(*) AS n FROM playlist_pending').get()).toEqual({ n: 1 });
    expect(raw.prepare('SELECT updated_at FROM playlists ORDER BY id').all()).toEqual([{ updated_at: 9 }, { updated_at: 9 }]);
  });
});

describe('hasYoutubePlaylist', () => {
  test('is true only once the playlist has been saved', async () => {
    expect(await hasYoutubePlaylist(db, 'PLabc')).toBe(false);

    await saveYoutubePlaylist(db, { id: 'PLabc', name: 'Road Trip' }, []);

    expect(await hasYoutubePlaylist(db, 'PLabc')).toBe(true);
    expect(await hasYoutubePlaylist(db, 'PLother')).toBe(false);
  });
});
