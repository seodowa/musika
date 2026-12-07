import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, renderHook, waitFor } from '@testing-library/react-native';

import { openMemoryDb } from '../../../jest/node-sqlite';
import { currentLine, useLyrics } from '@/controllers/lyrics';
import type { AudioTags, Lyrics } from '@/models/audio-tags';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';
import type { ServerSettings } from '@/models/server-settings';
import { loadSongLyrics, saveSongLyrics } from '@/models/song-lyrics';
import { addSong } from '@/models/songs';

let mockDb: Db;
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
const mockReadTags = jest.fn<(uri: string) => Promise<AudioTags>>();
jest.mock('@/models/audio-tags', () => ({ readTags: (uri: string) => mockReadTags(uri) }));
const mockReadLrc = jest.fn<(uri: string) => Promise<Lyrics | undefined>>();
jest.mock('@/models/lrc', () => ({ readLrcFor: (uri: string) => mockReadLrc(uri) }));
let mockSettings: ServerSettings | null;
jest.mock('@/models/server-settings', () => ({ loadServerSettings: async () => mockSettings }));

const timed = {
  synced: true,
  lines: [
    { text: 'One', at: 2 },
    { text: 'Two', at: 5 },
    { text: 'Three', at: 9 },
  ],
};

const plain = { synced: false, lines: [{ text: 'Plain', at: null }] };
const fromLrc = { synced: true, lines: [{ text: 'From the lrc file', at: 1 }] };
const fromServer = {
  synced: false,
  lines: [
    { text: 'Line one', at: null },
    { text: 'Line two', at: null },
  ],
};

let fetchMock: jest.SpiedFunction<typeof fetch>;

beforeEach(async () => {
  ({ db: mockDb } = openMemoryDb());
  await migrate(mockDb);
  mockReadTags.mockReset();
  mockReadTags.mockResolvedValue({});
  mockReadLrc.mockReset();
  mockReadLrc.mockResolvedValue(undefined);
  mockSettings = { url: 'https://music.example.com', key: 'k'.repeat(32) };
  jest.restoreAllMocks();
  fetchMock = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(JSON.stringify({ text: 'Line one\nLine two', source: 'Source: Musixmatch' })));
});

const localSong = (fileUri = 'content://music/a.mp3') => ({ id: 1, fileUri });

async function downloadedSong() {
  const fileUri = 'file:///docs/downloads/BSTsnWoslP4.m4a';
  const id = await addSong(mockDb, { source: 'youtube', ytVideoId: 'BSTsnWoslP4', quality: 'normal', title: 'Undertow', fileUri });
  return { id, fileUri };
}

test('the current line is the last one that has started', () => {
  expect(currentLine(timed.lines, 0)).toBe(-1);
  expect(currentLine(timed.lines, 2)).toBe(0);
  expect(currentLine(timed.lines, 8.9)).toBe(1);
  expect(currentLine(timed.lines, 60)).toBe(2);
  expect(currentLine([{ text: 'Plain', at: null }], 30)).toBe(-1);
});

test('reads nothing while lyrics are off', async () => {
  const { result } = await renderHook(() => useLyrics(null));

  expect(result.current).toEqual({ status: 'off' });
  expect(mockReadTags).not.toHaveBeenCalled();
});

test('says it is loading until the file has been read', async () => {
  let finish = (_tags: AudioTags) => {};
  mockReadTags.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
  const { result } = await renderHook(() => useLyrics(localSong()));

  expect(result.current).toEqual({ status: 'loading' });

  await act(async () => finish({ lyrics: timed }));
  expect(result.current).toEqual({ status: 'ready', lyrics: timed });
});

test('loads the lyrics of the next song when it changes, or says there are none', async () => {
  mockReadTags.mockImplementation(async (uri) => (uri.endsWith('a.mp3') ? { lyrics: timed } : {}));
  const { result, rerender } = await renderHook(({ uri }: { uri: string }) => useLyrics(localSong(uri)), {
    initialProps: { uri: 'content://music/a.mp3' },
  });
  await waitFor(() => expect(result.current).toEqual({ status: 'ready', lyrics: timed }));

  await rerender({ uri: 'content://music/b.mp3' });

  await waitFor(() => expect(result.current).toEqual({ status: 'none' }));
  expect(mockReadTags).toHaveBeenLastCalledWith('content://music/b.mp3');
  expect(fetchMock).not.toHaveBeenCalled();
});

test.each([
  ['timed lyrics in the song win over a lyrics file', { lyrics: timed }, fromLrc, timed],
  ['a lyrics file beside the song wins over plain lyrics in it', { lyrics: plain }, fromLrc, fromLrc],
  ['a lyrics file is used when the song has none', {}, fromLrc, fromLrc],
  ['plain lyrics in the song are used when there is no lyrics file', { lyrics: plain }, undefined, plain],
])('%s', async (_name, tags, lrc, expected) => {
  mockReadTags.mockResolvedValue(tags as AudioTags);
  mockReadLrc.mockResolvedValue(lrc as Lyrics | undefined);
  const { result } = await renderHook(() => useLyrics(localSong('content://music/fall-for-you.mp3')));

  await waitFor(() => expect(result.current).toEqual({ status: 'ready', lyrics: expected }));
  expect(mockReadLrc).toHaveBeenCalledWith('content://music/fall-for-you.mp3');
});

test('a downloaded song with lyrics in its file never asks the server', async () => {
  mockReadTags.mockResolvedValue({ lyrics: plain });
  const song = await downloadedSong();
  const { result } = await renderHook(() => useLyrics(song));

  await waitFor(() => expect(result.current).toEqual({ status: 'ready', lyrics: plain }));
  expect(fetchMock).not.toHaveBeenCalled();
});

test('a downloaded song without file lyrics gets them from the server, with their source, and keeps them', async () => {
  const song = await downloadedSong();
  const { result } = await renderHook(() => useLyrics(song));

  await waitFor(() => expect(result.current).toEqual({ status: 'ready', lyrics: fromServer, source: 'Source: Musixmatch' }));
  expect(fetchMock.mock.calls[0][0]).toBe('https://music.example.com/lyrics/BSTsnWoslP4');
  expect(await loadSongLyrics(mockDb, song.id)).toEqual({ text: 'Line one\nLine two', source: 'Source: Musixmatch' });
});

test('saved lyrics show without the server', async () => {
  const song = await downloadedSong();
  await saveSongLyrics(mockDb, song.id, { text: 'Line one\nLine two', source: null });
  fetchMock.mockRejectedValue(new TypeError('Network request failed'));
  const { result } = await renderHook(() => useLyrics(song));

  await waitFor(() => expect(result.current).toEqual({ status: 'ready', lyrics: fromServer }));
  expect(fetchMock).not.toHaveBeenCalled();
});

test('offline, a downloaded song without saved lyrics cannot fetch them', async () => {
  fetchMock.mockRejectedValue(new TypeError('Network request failed'));
  const song = await downloadedSong();
  const { result } = await renderHook(() => useLyrics(song));

  await waitFor(() => expect(result.current).toEqual({ status: 'unavailable' }));
  expect(await loadSongLyrics(mockDb, song.id)).toBeNull();
});

test('with no server set up, a downloaded song cannot fetch lyrics', async () => {
  mockSettings = null;
  const song = await downloadedSong();
  const { result } = await renderHook(() => useLyrics(song));

  await waitFor(() => expect(result.current).toEqual({ status: 'unavailable' }));
  expect(fetchMock).not.toHaveBeenCalled();
});

test('a downloaded song YT Music has no lyrics for says there are none', async () => {
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: 'not_found' }), { status: 404 }));
  const song = await downloadedSong();
  const { result } = await renderHook(() => useLyrics(song));

  await waitFor(() => expect(result.current).toEqual({ status: 'none' }));
});
