import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, renderHook, waitFor } from '@testing-library/react-native';

import { openMemoryDb } from '../../../jest/node-sqlite';
import { albumArtists, libraryChanged, loadLibrary, songCount, songPlayed, useLibrary, type LibraryFilter } from '@/controllers/library';
import { findOrCreateAlbum } from '@/models/albums';
import { findOrCreateArtist } from '@/models/artists';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';
import { addSongsToPlaylist, createPlaylist, saveYoutubePlaylist } from '@/models/playlists';
import { recordPlay } from '@/models/plays';
import { addSong } from '@/models/songs';

let mockDb: Db;
let scanPathId: number;

jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));

beforeEach(async () => {
  const opened = openMemoryDb();
  mockDb = opened.db;
  await migrate(mockDb);
  scanPathId = Number(opened.raw.prepare("INSERT INTO scan_paths (uri, added_at) VALUES ('content://music', 1)").run().lastInsertRowid);
});

async function seed() {
  const artistId = await findOrCreateArtist(mockDb, 'Northbound Static');
  const albumId = await findOrCreateAlbum(mockDb, 'Low Tide');
  const glass = await addSong(mockDb, {
    source: 'local',
    title: 'Glass Hours',
    fileUri: 'content://music/glass.mp3',
    scanPathId,
    artistId,
    albumId,
  });
  await addSong(mockDb, { source: 'local', title: 'Untagged', fileUri: 'content://music/untagged.mp3', scanPathId });
  const playlistId = await createPlaylist(mockDb, 'Late Drive');
  await addSongsToPlaylist(mockDb, playlistId, [glass]);
  await recordPlay(mockDb, 'playlist', playlistId, 10);
}

const rows = async (filter: LibraryFilter) =>
  (await loadLibrary(mockDb, filter, 'name')).items.map(({ kind, title, subtitle }) => [kind, title, subtitle]);

test('counts songs in words', () => {
  expect(songCount(0)).toBe('0 songs');
  expect(songCount(1)).toBe('1 song');
  expect(songCount(42)).toBe('42 songs');
});

test('names an album’s first artist and counts the rest', () => {
  expect(albumArtists('Ozzy Osbourne', 1)).toBe('Ozzy Osbourne');
  expect(albumArtists('Ozzy Osbourne', 2)).toBe('Ozzy Osbourne and 1 other');
  expect(albumArtists('Ozzy Osbourne', 5)).toBe('Ozzy Osbourne and 4 others');
  expect(albumArtists(null, 0)).toBeNull();
});

describe('loadLibrary', () => {
  beforeEach(seed);

  test('songs show their artist, or Unknown artist', async () => {
    expect(await rows('songs')).toEqual([
      ['song', 'Glass Hours', 'Northbound Static'],
      ['song', 'Untagged', 'Unknown artist'],
    ]);
  });

  test('playlists, albums and artists show what the design shows', async () => {
    expect(await rows('playlists')).toEqual([['playlist', 'Late Drive', '1 song']]);
    expect(await rows('albums')).toEqual([['album', 'Low Tide', 'Northbound Static']]);
    expect(await rows('artists')).toEqual([['artist', 'Northbound Static', '1 song']]);
  });

  test('a playlist with pending tracks says how many are not downloaded yet', async () => {
    const t = { title: 'T', artist: null, album: null, durationMs: null, artworkUrl: null };
    await saveYoutubePlaylist(mockDb, { id: 'PL1', name: 'Road Trip' }, [{ ...t, videoId: 'aaaaaaaaaaa' }], 1);
    await saveYoutubePlaylist(
      mockDb,
      { id: 'PL2', name: 'Zed' },
      [
        { ...t, videoId: 'aaaaaaaaaaa' },
        { ...t, videoId: 'bbbbbbbbbbb' },
      ],
      1,
    );

    expect(await rows('playlists')).toEqual([
      ['playlist', 'Late Drive', '1 song'],
      ['playlist', 'Road Trip', '0 songs · 1 not downloaded yet'],
      ['playlist', 'Zed', '0 songs · 2 not downloaded yet'],
    ]);
  });

  test('an album with several artists names the first and counts the others', async () => {
    const lowTide = (await findOrCreateAlbum(mockDb, 'Low Tide'))!;
    const zed = await findOrCreateArtist(mockDb, 'Zed Coast');
    await addSong(mockDb, {
      source: 'local',
      title: 'Undertow',
      fileUri: 'content://music/undertow.mp3',
      scanPathId,
      artistId: zed,
      albumId: lowTide,
      addedAt: Date.now() + 1000,
    });

    expect(await rows('albums')).toEqual([['album', 'Low Tide', 'Northbound Static and 1 other']]);
  });

  test('every item has a key that is unique across kinds', async () => {
    const keys = (await loadLibrary(mockDb, 'songs', 'name')).items.map((item) => item.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.every((key) => key.startsWith('song-'))).toBe(true);
  });

  test('includes Recently played', async () => {
    expect((await loadLibrary(mockDb, 'songs', 'name')).recent.map((r) => r.title)).toEqual(['Late Drive']);
  });
});

describe('useLibrary', () => {
  test('loads the library and reloads on demand', async () => {
    const { result } = await renderHook(() => useLibrary('songs', 'name'));

    await waitFor(() => expect(result.current.data).toEqual({ filter: 'songs', recent: [], items: [], songs: [] }));

    await seed();
    await act(async () => result.current.reload());

    await waitFor(() => expect(result.current.data?.items).toHaveLength(2));
    expect(result.current.error).toBeNull();
  });

  test('reloads when the filter changes, labelling each result with its own filter', async () => {
    await seed();
    const { result, rerender } = await renderHook(({ filter }: { filter: LibraryFilter }) => useLibrary(filter, 'name'), {
      initialProps: { filter: 'songs' },
    });
    await waitFor(() => expect(result.current.data?.filter).toBe('songs'));

    await rerender({ filter: 'artists' });

    await waitFor(() => expect(result.current.data?.filter).toBe('artists'));
    expect(result.current.data?.items.every((item) => item.kind === 'artist')).toBe(true);
  });

  test('reports a database error instead of hiding it', async () => {
    await mockDb.execAsync('DROP TABLE plays;');

    const { result } = await renderHook(() => useLibrary('songs', 'name'));

    await waitFor(() => expect(result.current.error?.message).toMatch(/plays/));
  });
});

describe('useLibrary loading', () => {
  const breakDatabase = () => mockDb.execAsync('ALTER TABLE plays RENAME TO plays_away;');

  test('switching to a filter gives no list until it has loaded, but keeps Recently played', async () => {
    await seed();
    const { result, rerender } = await renderHook(({ filter }: { filter: LibraryFilter }) => useLibrary(filter, 'name'), {
      initialProps: { filter: 'songs' },
    });
    await waitFor(() => expect(result.current.data?.filter).toBe('songs'));

    await breakDatabase();
    await rerender({ filter: 'albums' });

    expect(result.current.data).toBeNull();
    expect(result.current.recent.map((r) => r.title)).toEqual(['Late Drive']);
  });

  test('switching back to an earlier filter loads it again', async () => {
    await seed();
    const { result, rerender } = await renderHook(({ filter }: { filter: LibraryFilter }) => useLibrary(filter, 'name'), {
      initialProps: { filter: 'songs' },
    });
    await waitFor(() => expect(result.current.data?.filter).toBe('songs'));
    await rerender({ filter: 'artists' });
    await waitFor(() => expect(result.current.data?.filter).toBe('artists'));

    await breakDatabase();
    await rerender({ filter: 'songs' });

    expect(result.current.data).toBeNull();
    await waitFor(() => expect(result.current.error).not.toBeNull());
  });

  test('a reload shows changes', async () => {
    await seed();
    const { result } = await renderHook(() => useLibrary('songs', 'name'));
    await waitFor(() => expect(result.current.data?.items).toHaveLength(2));

    await addSong(mockDb, { source: 'local', title: 'Coast', fileUri: 'content://music/coast.mp3', scanPathId });
    await act(async () => result.current.reload());

    await waitFor(() => expect(result.current.data?.items).toHaveLength(3));
  });

  test('reloads when told the library changed elsewhere', async () => {
    await seed();
    const { result } = await renderHook(() => useLibrary('songs', 'name'));
    await waitFor(() => expect(result.current.data?.items).toHaveLength(2));

    await addSong(mockDb, { source: 'local', title: 'Coast', fileUri: 'content://music/coast.mp3', scanPathId });
    await act(async () => libraryChanged());

    await waitFor(() => expect(result.current.data?.items).toHaveLength(3));
  });

  test('a played song refreshes Recently played without reloading the list', async () => {
    await seed();
    const { result } = await renderHook(() => useLibrary('songs', 'name'));
    await waitFor(() => expect(result.current.data?.items).toHaveLength(2));
    const list = result.current.data;
    const song = result.current.data!.songs[0];

    await recordPlay(mockDb, 'song', song.id, 20);
    await act(async () => songPlayed());

    await waitFor(() => expect(result.current.recent[0]).toMatchObject({ kind: 'song', id: song.id }));
    expect(result.current.data).toBe(list);
  });

  test('a played song reloads the list when it is sorted by recently played', async () => {
    await seed();
    const { result } = await renderHook(() => useLibrary('songs', 'recentlyPlayed'));
    await waitFor(() => expect(result.current.data?.items).toHaveLength(2));
    const untagged = result.current.data!.songs.find((s) => s.title === 'Untagged')!;

    await recordPlay(mockDb, 'song', untagged.id, 20);
    await act(async () => songPlayed());

    await waitFor(() => expect(result.current.data?.items[0].title).toBe('Untagged'));
  });
});
