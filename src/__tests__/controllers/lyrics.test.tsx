import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, renderHook, waitFor } from '@testing-library/react-native';

import { currentLine, useLyrics } from '@/controllers/lyrics';
import type { AudioTags, Lyrics } from '@/models/audio-tags';

const mockReadTags = jest.fn<(uri: string) => Promise<AudioTags>>();
jest.mock('@/models/audio-tags', () => ({ readTags: (uri: string) => mockReadTags(uri) }));
const mockReadLrc = jest.fn<(uri: string) => Promise<Lyrics | undefined>>();
jest.mock('@/models/lrc', () => ({ readLrcFor: (uri: string) => mockReadLrc(uri) }));

const timed = { synced: true, lines: [{ text: 'One', at: 2 }, { text: 'Two', at: 5 }, { text: 'Three', at: 9 }] };

const plain = { synced: false, lines: [{ text: 'Plain', at: null }] };
const fromLrc = { synced: true, lines: [{ text: 'From the lrc file', at: 1 }] };

beforeEach(() => {
  mockReadTags.mockReset();
  mockReadLrc.mockReset();
  mockReadLrc.mockResolvedValue(undefined);
});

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
  const { result } = await renderHook(() => useLyrics('content://music/a.mp3'));

  expect(result.current).toEqual({ status: 'loading' });

  await act(async () => finish({ lyrics: timed }));
  expect(result.current).toEqual({ status: 'ready', lyrics: timed });
});

test('loads the lyrics of the next song when it changes, or says there are none', async () => {
  mockReadTags.mockImplementation(async (uri) => (uri.endsWith('a.mp3') ? { lyrics: timed } : {}));
  const { result, rerender } = await renderHook(({ uri }: { uri: string }) => useLyrics(uri), {
    initialProps: { uri: 'content://music/a.mp3' },
  });
  await waitFor(() => expect(result.current).toEqual({ status: 'ready', lyrics: timed }));

  await rerender({ uri: 'content://music/b.mp3' });

  await waitFor(() => expect(result.current).toEqual({ status: 'none' }));
  expect(mockReadTags).toHaveBeenLastCalledWith('content://music/b.mp3');
});

test.each([
  ['timed lyrics in the song win over a lyrics file', { lyrics: timed }, fromLrc, timed],
  ['a lyrics file beside the song wins over plain lyrics in it', { lyrics: plain }, fromLrc, fromLrc],
  ['a lyrics file is used when the song has none', {}, fromLrc, fromLrc],
  ['plain lyrics in the song are used when there is no lyrics file', { lyrics: plain }, undefined, plain],
])('%s', async (_name, tags, lrc, expected) => {
  mockReadTags.mockResolvedValue(tags as AudioTags);
  mockReadLrc.mockResolvedValue(lrc as Lyrics | undefined);
  const { result } = await renderHook(() => useLyrics('content://music/fall-for-you.mp3'));

  await waitFor(() => expect(result.current).toEqual({ status: 'ready', lyrics: expected }));
  expect(mockReadLrc).toHaveBeenCalledWith('content://music/fall-for-you.mp3');
});
