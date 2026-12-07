import { expect, jest, test } from '@jest/globals';

import { FILES_PER_YIELD, findAudioFiles } from '@/models/audio-files';

type Entry = { uri: string; name: string; size?: number; lastModified?: number | null; list?: () => Entry[] };

const fileEntry = (path: string): Entry => ({ uri: `content://music/${path}`, name: path.split('/').pop()! });
const folder = (path: string, children: Entry[]): Entry => ({
  uri: `content://music/${path}`,
  name: path.split('/').pop()!,
  list: () => children,
});

test('finds audio files in a folder and its subfolders, in listing order', async () => {
  const root = folder('Music', [
    fileEntry('Music/Glass Hours.MP3'),
    fileEntry('Music/cover.jpg'),
    folder('Music/Low Tide', [fileEntry('Music/Low Tide/01 Bloom.flac'), fileEntry('Music/Low Tide/notes.txt')]),
    fileEntry('Music/memo.m4a'),
  ]);

  expect((await findAudioFiles(root as { list(): Entry[] })).map((f) => f.name)).toEqual(['Glass Hours.MP3', '01 Bloom.flac', 'memo.m4a']);
});

test('keeps the size and modified time the phone reports, and none when either is unknown', async () => {
  const root = folder('Music', [
    { ...fileEntry('Music/a.mp3'), size: 4096, lastModified: 1700 },
    { ...fileEntry('Music/b.mp3'), size: 0, lastModified: 1700 },
    { ...fileEntry('Music/c.mp3'), size: 4096, lastModified: null },
  ]);

  expect((await findAudioFiles(root as { list(): Entry[] })).map((f) => f.stamp)).toEqual([
    { size: 4096, modifiedAt: 1700 },
    undefined,
    undefined,
  ]);
});

test('recognises every supported audio type', async () => {
  const names = ['a.mp3', 'b.m4a', 'c.aac', 'd.flac', 'e.ogg', 'f.opus', 'g.wav', 'h.wma', 'mp3', 'i.'];
  const root = folder(
    'Music',
    names.map((n) => fileEntry(`Music/${n}`)),
  );

  expect((await findAudioFiles(root as { list(): Entry[] })).map((f) => f.name)).toEqual([
    'a.mp3',
    'b.m4a',
    'c.aac',
    'd.flac',
    'e.ogg',
    'f.opus',
    'g.wav',
  ]);
});

test('skips hidden folders and files', async () => {
  const root = folder('Music', [
    folder('Music/.thumbnails', [fileEntry('Music/.thumbnails/x.mp3')]),
    fileEntry('Music/.hidden.mp3'),
    fileEntry('Music/shown.mp3'),
  ]);

  expect((await findAudioFiles(root as { list(): Entry[] })).map((f) => f.name)).toEqual(['shown.mp3']);
});

test('stops going deeper than the limit', async () => {
  const deep = folder('a/b/c', [fileEntry('a/b/c/too-deep.mp3')]);
  const root = folder('a', [fileEntry('a/top.mp3'), folder('a/b', [fileEntry('a/b/ok.mp3'), deep])]);

  expect((await findAudioFiles(root as { list(): Entry[] }, 1)).map((f) => f.name)).toEqual(['top.mp3', 'ok.mp3']);
});

test('lets the app draw before listing each folder', async () => {
  const inner = jest.fn(() => [fileEntry('Music/Live/b.mp3')]);
  const outer = jest.fn(() => [fileEntry('Music/a.mp3'), { uri: 'content://music/Music/Live', name: 'Live', list: inner }]);

  const walk = findAudioFiles({ list: outer });
  expect(outer).not.toHaveBeenCalled();

  expect((await walk).map((f) => f.name)).toEqual(['a.mp3', 'b.mp3']);
});

test('lets the app draw while reading a large folder', async () => {
  let read = 0;
  let readWhenAppDrew = -1;
  const entries = Array.from({ length: FILES_PER_YIELD * 2 }, (_, i) => ({
    uri: `content://music/Music/${i}.mp3`,
    name: `${i}.mp3`,
    get size() {
      if (read++ === 0) setTimeout(() => (readWhenAppDrew = read), 0);
      return 4096;
    },
  }));

  await findAudioFiles({ list: () => entries });

  expect(readWhenAppDrew).toBeGreaterThan(0);
  expect(readWhenAppDrew).toBeLessThan(entries.length);
});
