import { beforeEach, expect, jest, test } from '@jest/globals';

import { MAX_FULL_READ_BYTES, parseTags, readTags, readTagsOrThrow, TAG_READ_BYTES, UnknownSizeError } from './audio-tags';

const mockHandle = {
  readBytes: jest.fn<(length: number) => Promise<Uint8Array>>(),
  close: jest.fn(),
  size: 0 as number | null,
};
const mockFile = { size: 0 };

jest.mock('expo-file-system', () => ({
  File: jest.fn().mockImplementation(() => ({ open: () => mockHandle, size: mockFile.size })),
}));

function latin1(text: string): number[] {
  return [...text].map((char) => char.charCodeAt(0));
}

function textFrame(id: string, text: string): number[] {
  const body = [0x00, ...latin1(text)];
  const size = body.length;
  return [...latin1(id), (size >>> 24) & 0xff, (size >>> 16) & 0xff, (size >>> 8) & 0xff, size & 0xff, 0x00, 0x00, ...body];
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

const taggedMp3 = id3v23([textFrame('TIT2', 'Glass Hours'), textFrame('TPE1', 'Northbound Static'), textFrame('TALB', 'Low Tide')]);

beforeEach(() => {
  mockHandle.readBytes.mockReset();
  mockHandle.close.mockReset();
  mockFile.size = 0;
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
  const tags = await parseTags(
    id3v23([textFrame('TIT2', 'Glass Hours'), plainLyrics('Streetlights counting down\nEvery window holds a different blue\n')]),
    'song.mp3',
  );

  expect(tags.lyrics).toEqual({
    synced: false,
    lines: [
      { text: 'Streetlights counting down', at: null },
      { text: 'Every window holds a different blue', at: null },
    ],
  });
});

test('parseTags returns timed lyrics in seconds, in order', async () => {
  const tags = await parseTags(
    id3v23([
      timedLyrics([
        ['Glass hours', 62000],
        ['Streetlights', 1500],
      ]),
    ]),
    'song.mp3',
  );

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
  mockHandle.size = 4;
  mockHandle.readBytes.mockResolvedValue(Uint8Array.from([1, 2, 3, 4]));

  await expect(readTags('file:///music/notes.mp3')).resolves.toEqual({});
  expect(mockHandle.close).toHaveBeenCalledTimes(1);
});

test('readTags reads the whole file when the tag is bigger than the first read', async () => {
  const file = id3v23([coverFrame(400_000), textFrame('TPE1', 'Northbound Static'), textFrame('TALB', 'Low Tide')]);
  mockHandle.size = file.length;
  mockHandle.readBytes
    .mockImplementationOnce(async (n) => file.slice(0, n))
    .mockImplementationOnce(async (n) => file.slice(TAG_READ_BYTES, TAG_READ_BYTES + n));

  await expect(readTags('file:///music/cover.mp3')).resolves.toMatchObject({ artist: 'Northbound Static', album: 'Low Tide' });
  expect(mockHandle.close).toHaveBeenCalledTimes(1);
});

function mp3WithId3v1AtEnd(frames: number): Uint8Array {
  const field = (text: string, size: number) => [...latin1(text), ...new Array(size - text.length).fill(0)];
  const tag = [
    ...latin1('TAG'),
    ...field('Glass Hours', 30),
    ...field('Northbound Static', 30),
    ...field('Low Tide', 30),
    ...field('2026', 4),
    ...field('', 30),
    255,
  ];
  const mpegFrame = [0xff, 0xfb, 0x90, 0x64, ...new Array(413).fill(0)];
  return Uint8Array.from([...Array.from({ length: frames }, () => mpegFrame).flat(), ...tag]);
}

test('readTags reads the whole file when the start has no names, for tags kept at the end', async () => {
  const file = mp3WithId3v1AtEnd(700);
  mockHandle.size = file.length;
  mockHandle.readBytes
    .mockImplementationOnce(async (n) => file.slice(0, n))
    .mockImplementationOnce(async (n) => file.slice(TAG_READ_BYTES, TAG_READ_BYTES + n));

  await expect(readTags('file:///music/old.mp3')).resolves.toMatchObject({
    title: 'Glass Hours',
    artist: 'Northbound Static',
    album: 'Low Tide',
  });
  expect(mockHandle.close).toHaveBeenCalledTimes(1);
});

test('readTags rejects when the file cannot be read, and still closes it', async () => {
  mockHandle.size = 1000;
  mockHandle.readBytes.mockRejectedValue(new Error('permission denied'));

  await expect(readTags('file:///music/song.mp3')).rejects.toThrow('permission denied');
  expect(mockHandle.close).toHaveBeenCalledTimes(1);
});

test('readTagsOrThrow says why a file could not be read, and still closes it', async () => {
  mockHandle.size = MAX_FULL_READ_BYTES + 1;
  mockHandle.readBytes.mockResolvedValue(Uint8Array.from([1, 2, 3, 4]));

  await expect(readTagsOrThrow('file:///music/huge.wav')).rejects.toThrow(/First 4 bytes: .*File size \d+, so the whole file wasn't read/);
  expect(mockHandle.close).toHaveBeenCalledTimes(1);
});

function serve(file: Uint8Array) {
  mockHandle.size = file.length;
  mockHandle.readBytes
    .mockImplementationOnce(async (n) => file.slice(0, n))
    .mockImplementationOnce(async (n) => file.slice(TAG_READ_BYTES, TAG_READ_BYTES + n));
}

test('readTags uses the file size when the handle reports none', async () => {
  const file = mp3WithId3v1AtEnd(700);
  serve(file);
  mockHandle.size = null;
  mockFile.size = file.length;

  await expect(readTags('file:///music/old.mp3')).resolves.toMatchObject({ artist: 'Northbound Static' });
});

test('readTags throws UnknownSizeError when the phone reports no size and the start has no names', async () => {
  mockHandle.size = null;
  mockHandle.readBytes.mockResolvedValue(mp3WithId3v1AtEnd(700).slice(0, TAG_READ_BYTES));

  await expect(readTags('file:///music/old.mp3')).rejects.toBeInstanceOf(UnknownSizeError);
  expect(mockHandle.close).toHaveBeenCalledTimes(1);
});

const u32le = (n: number) => [0, 8, 16, 24].map((shift) => (n >>> shift) & 0xff);
const u32be = (n: number) => [24, 16, 8, 0].map((shift) => (n >>> shift) & 0xff);
const utf8 = (text: string) => [...new TextEncoder().encode(text)];

function vorbisComments(fields: Record<string, string>): number[] {
  const entries = Object.entries(fields).map(([key, value]) => utf8(`${key}=${value}`));
  return [...u32le(6), ...latin1('musika'), ...u32le(entries.length), ...entries.flatMap((entry) => [...u32le(entry.length), ...entry])];
}

const NAMES = { TITLE: 'Glass Hours', ARTIST: 'Northbound Static', ALBUM: 'Low Tide' };
const EXPECTED = { title: 'Glass Hours', artist: 'Northbound Static', album: 'Low Tide' };

function flac(coverBytes = 0): Uint8Array {
  const block = (type: number, last: boolean, body: number[]) => [(last ? 0x80 : 0) | type, ...u32be(body.length).slice(1), ...body];
  const packed = (BigInt(44100) << 44n) | (1n << 41n) | (15n << 36n);
  const streamInfo = [
    0x10,
    0x00,
    0x10,
    0x00,
    0,
    0,
    0,
    0,
    0,
    0,
    ...[56, 48, 40, 32, 24, 16, 8, 0].map((shift) => Number((packed >> BigInt(shift)) & 0xffn)),
    ...new Array(16).fill(0),
  ];
  const picture = [
    ...u32be(3),
    ...u32be(10),
    ...latin1('image/jpeg'),
    ...u32be(0),
    ...new Array(16).fill(0),
    ...u32be(coverBytes),
    ...new Array(coverBytes).fill(0x55),
  ];
  const comments = block(4, coverBytes === 0, vorbisComments(NAMES));
  return Uint8Array.from([...latin1('fLaC'), ...block(0, false, streamInfo), ...comments, ...(coverBytes ? block(6, true, picture) : [])]);
}

function oggPage(sequence: number, headerType: number, packet: number[]): number[] {
  const segments = [...new Array(Math.floor(packet.length / 255)).fill(255), packet.length % 255];
  return [
    ...latin1('OggS'),
    0,
    headerType,
    ...new Array(8).fill(0),
    ...u32le(1),
    ...u32le(sequence),
    ...u32le(0),
    segments.length,
    ...segments,
    ...packet,
  ];
}

function opus(): Uint8Array {
  const head = [...latin1('OpusHead'), 1, 2, 0x38, 0x01, ...u32le(48000), 0, 0, 0];
  return Uint8Array.from([...oggPage(0, 0x02, head), ...oggPage(1, 0, [...latin1('OpusTags'), ...vorbisComments(NAMES)])]);
}

function vorbis(): Uint8Array {
  const id = [0x01, ...latin1('vorbis'), ...u32le(0), 2, ...u32le(44100), ...u32le(0), ...u32le(128000), ...u32le(0), 0xb8, 0x01];
  const comments = [0x03, ...latin1('vorbis'), ...vorbisComments(NAMES), 0x01];
  return Uint8Array.from([...oggPage(0, 0x02, id), ...oggPage(1, 0, comments)]);
}

function atom(type: string | number[], ...children: number[][]): number[] {
  const body = children.flat();
  return [...u32be(body.length + 8), ...(typeof type === 'string' ? latin1(type) : type), ...body];
}

function m4a(mdatBytes = 0): Uint8Array {
  const item = (name: string, text: string) => atom([0xa9, ...latin1(name)], atom('data', u32be(1), u32be(0), utf8(text)));
  const hdlr = atom('hdlr', u32be(0), u32be(0), latin1('mdir'), latin1('appl'), new Array(9).fill(0));
  const moov = atom(
    'moov',
    atom(
      'udta',
      atom('meta', u32be(0), hdlr, atom('ilst', item('nam', 'Glass Hours'), item('ART', 'Northbound Static'), item('alb', 'Low Tide'))),
    ),
  );
  const ftyp = atom('ftyp', latin1('M4A '), u32be(0), latin1('M4A mp42isom'));
  return Uint8Array.from([...ftyp, ...atom('mdat', new Array(mdatBytes).fill(0)), ...moov]);
}

function wav(): Uint8Array {
  const u16le = (n: number) => [n & 0xff, (n >>> 8) & 0xff];
  const chunk = (id: string, body: number[]) => [...latin1(id), ...u32le(body.length), ...body, ...(body.length % 2 ? [0] : [])];
  const info = (id: string, text: string) => chunk(id, [...latin1(text), 0]);
  const fmt = [...u16le(1), ...u16le(2), ...u32le(44100), ...u32le(176400), ...u16le(4), ...u16le(16)];
  const list = chunk('LIST', [
    ...latin1('INFO'),
    ...info('INAM', 'Glass Hours'),
    ...info('IART', 'Northbound Static'),
    ...info('IPRD', 'Low Tide'),
  ]);
  const body = [...latin1('WAVE'), ...chunk('fmt ', fmt), ...chunk('data', new Array(8).fill(0)), ...list];
  return Uint8Array.from([...latin1('RIFF'), ...u32le(body.length), ...body]);
}

test.each([
  ['song.flac', () => flac()],
  ['song.opus', opus],
  ['song.ogg', vorbis],
  ['song.m4a', () => m4a()],
  ['song.wav', wav],
])('parseTags reads title, artist and album from %s', async (name, build) => {
  await expect(parseTags(build(), name)).resolves.toMatchObject(EXPECTED);
});

test('readTags reads the whole file for an M4A whose metadata comes after the audio', async () => {
  serve(m4a(300_000));

  await expect(readTags('file:///music/song.m4a')).resolves.toMatchObject(EXPECTED);
  expect(mockHandle.readBytes).toHaveBeenCalledTimes(2);
});

test('readTags reads the whole file when the start has names but its cover is cut off', async () => {
  serve(flac(400_000));

  const tags = await readTags('file:///music/song.flac');

  expect(tags).toMatchObject(EXPECTED);
  expect(tags.cover?.data.length).toBe(400_000);
});

test('readTags keeps the names from the start when the rest of the file is too big to read', async () => {
  mockHandle.size = MAX_FULL_READ_BYTES + 1;
  mockHandle.readBytes.mockResolvedValue(taggedMp3);

  await expect(readTags('file:///music/huge.mp3')).resolves.toMatchObject({ title: 'Glass Hours', artist: 'Northbound Static' });
  expect(mockHandle.readBytes).toHaveBeenCalledTimes(1);
});
