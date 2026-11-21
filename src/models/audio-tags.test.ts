import { beforeEach, expect, jest, test } from '@jest/globals';

import { parseTags, readTags, readTagsOrThrow, TAG_READ_BYTES } from './audio-tags';

const mockHandle = {
  readBytes: jest.fn<(length: number) => Promise<Uint8Array>>(),
  close: jest.fn(),
  size: 0 as number | null,
};

jest.mock('expo-file-system', () => ({
  File: jest.fn().mockImplementation(() => ({ open: () => mockHandle })),
}));

function latin1(text: string): number[] {
  return [...text].map((char) => char.charCodeAt(0));
}

function textFrame(id: string, text: string): number[] {
  const body = [0x00, ...latin1(text)];
  const size = body.length;
  return [
    ...latin1(id),
    (size >>> 24) & 0xff,
    (size >>> 16) & 0xff,
    (size >>> 8) & 0xff,
    size & 0xff,
    0x00,
    0x00,
    ...body,
  ];
}

function coverFrame(size: number): number[] {
  const body = [0x00, ...latin1('image/jpeg'), 0x00, 0x03, 0x00, ...new Array(size).fill(0x55)];
  return [...latin1('APIC'), ...[24, 16, 8, 0].map((shift) => (body.length >>> shift) & 0xff), 0x00, 0x00, ...body];
}

function frame(id: string, body: number[]): number[] {
  return [...latin1(id), ...[24, 16, 8, 0].map((shift) => (body.length >>> shift) & 0xff), 0x00, 0x00, ...body];
}

function plainLyrics(text: string): number[] {
  return frame('USLT', [0x00, ...latin1('eng'), 0x00, ...latin1(text)]);
}

function timedLyrics(lines: [string, number][]): number[] {
  const body = lines.flatMap(([text, ms]) => [...latin1(text), 0x00, ...[24, 16, 8, 0].map((shift) => (ms >>> shift) & 0xff)]);
  return frame('SYLT', [0x00, ...latin1('eng'), 0x02, 0x01, 0x00, ...body]);
}

function id3v23(frames: number[][]): Uint8Array {
  const body = frames.flat();
  const size = body.length;
  const syncsafe = [21, 14, 7, 0].map((shift) => (size >>> shift) & 0x7f);
  return Uint8Array.from([...latin1('ID3'), 0x03, 0x00, 0x00, ...syncsafe, ...body]);
}

const taggedMp3 = id3v23([
  textFrame('TIT2', 'Glass Hours'),
  textFrame('TPE1', 'Northbound Static'),
  textFrame('TALB', 'Low Tide'),
]);

beforeEach(() => {
  mockHandle.readBytes.mockReset();
  mockHandle.close.mockReset();
});

test('parseTags reads title, artist and album from an ID3v2.3 tag', async () => {
  await expect(parseTags(taggedMp3, 'song.mp3')).resolves.toEqual({
    title: 'Glass Hours',
    artist: 'Northbound Static',
    album: 'Low Tide',
  });
});

test('parseTags returns the front cover with its image type', async () => {
  const tags = await parseTags(id3v23([textFrame('TIT2', 'Glass Hours'), coverFrame(4)]), 'song.mp3');

  expect(tags.cover).toEqual({ format: 'image/jpeg', data: Uint8Array.from([0x55, 0x55, 0x55, 0x55]) });
});

test('parseTags splits plain lyrics into lines', async () => {
  const tags = await parseTags(id3v23([textFrame('TIT2', 'Glass Hours'), plainLyrics('Streetlights counting down\nEvery window holds a different blue\n')]), 'song.mp3');

  expect(tags.lyrics).toEqual({
    synced: false,
    lines: [
      { text: 'Streetlights counting down', at: null },
      { text: 'Every window holds a different blue', at: null },
    ],
  });
});

test('parseTags returns timed lyrics in seconds, in order', async () => {
  const tags = await parseTags(id3v23([timedLyrics([['Glass hours', 62000], ['Streetlights', 1500]])]), 'song.mp3');

  expect(tags.lyrics).toEqual({
    synced: true,
    lines: [
      { text: 'Streetlights', at: 1.5 },
      { text: 'Glass hours', at: 62 },
    ],
  });
});

test('parseTags returns no lyrics when the file has none', async () => {
  await expect(parseTags(taggedMp3, 'song.mp3')).resolves.toMatchObject({ lyrics: undefined });
});

test('readTags reads only the start of the file and closes it', async () => {
  mockHandle.readBytes.mockResolvedValue(taggedMp3);

  await expect(readTags('file:///music/song.mp3')).resolves.toMatchObject({ title: 'Glass Hours' });
  expect(mockHandle.readBytes).toHaveBeenCalledWith(TAG_READ_BYTES);
  expect(mockHandle.close).toHaveBeenCalledTimes(1);
});

test('readTags returns no tags for unreadable bytes and still closes the file', async () => {
  mockHandle.readBytes.mockResolvedValue(Uint8Array.from([1, 2, 3, 4]));

  await expect(readTags('file:///music/notes.mp3')).resolves.toEqual({});
  expect(mockHandle.close).toHaveBeenCalledTimes(1);
});

test('readTags reads the whole file when the tag is bigger than the first read', async () => {
  const file = id3v23([coverFrame(400_000), textFrame('TPE1', 'Northbound Static'), textFrame('TALB', 'Low Tide')]);
  mockHandle.size = file.length;
  mockHandle.readBytes.mockImplementationOnce(async (n) => file.slice(0, n)).mockImplementationOnce(async (n) => file.slice(TAG_READ_BYTES, TAG_READ_BYTES + n));

  await expect(readTags('file:///music/cover.mp3')).resolves.toMatchObject({ artist: 'Northbound Static', album: 'Low Tide' });
  expect(mockHandle.close).toHaveBeenCalledTimes(1);
});

function mp3WithId3v1AtEnd(frames: number): Uint8Array {
  const field = (text: string, size: number) => [...latin1(text), ...new Array(size - text.length).fill(0)];
  const tag = [...latin1('TAG'), ...field('Glass Hours', 30), ...field('Northbound Static', 30), ...field('Low Tide', 30), ...field('2026', 4), ...field('', 30), 255];
  const mpegFrame = [0xff, 0xfb, 0x90, 0x64, ...new Array(413).fill(0)];
  return Uint8Array.from([...Array.from({ length: frames }, () => mpegFrame).flat(), ...tag]);
}

test('readTags reads the whole file when the start has no names, for tags kept at the end', async () => {
  const file = mp3WithId3v1AtEnd(700);
  mockHandle.size = file.length;
  mockHandle.readBytes.mockImplementationOnce(async (n) => file.slice(0, n)).mockImplementationOnce(async (n) => file.slice(TAG_READ_BYTES, TAG_READ_BYTES + n));

  await expect(readTags('file:///music/old.mp3')).resolves.toMatchObject({ title: 'Glass Hours', artist: 'Northbound Static', album: 'Low Tide' });
  expect(mockHandle.close).toHaveBeenCalledTimes(1);
});

test('readTagsOrThrow says why a file could not be read, and still closes it', async () => {
  mockHandle.size = 4;
  mockHandle.readBytes.mockResolvedValue(Uint8Array.from([1, 2, 3, 4]));

  await expect(readTagsOrThrow('file:///music/notes.mp3')).rejects.toThrow(/First 4 bytes: .*File size 4, so the whole file wasn't read/);
  expect(mockHandle.close).toHaveBeenCalledTimes(1);
});
