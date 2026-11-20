import { expect, test } from '@jest/globals';

import { findAudioFiles } from '@/models/audio-files';

type Entry = { uri: string; name: string; list?: () => Entry[] };

const fileEntry = (path: string): Entry => ({ uri: `content://music/${path}`, name: path.split('/').pop()! });
const folder = (path: string, children: Entry[]): Entry => ({
  uri: `content://music/${path}`,
  name: path.split('/').pop()!,
  list: () => children,
});

test('finds audio files in a folder and its subfolders, in listing order', () => {
  const root = folder('Music', [
    fileEntry('Music/Glass Hours.MP3'),
    fileEntry('Music/cover.jpg'),
    folder('Music/Low Tide', [fileEntry('Music/Low Tide/01 Bloom.flac'), fileEntry('Music/Low Tide/notes.txt')]),
    fileEntry('Music/memo.m4a'),
  ]);

  expect(findAudioFiles(root as { list(): Entry[] }).map((f) => f.name)).toEqual(['Glass Hours.MP3', '01 Bloom.flac', 'memo.m4a']);
});

test('recognises every supported audio type', () => {
  const names = ['a.mp3', 'b.m4a', 'c.aac', 'd.flac', 'e.ogg', 'f.opus', 'g.wav', 'h.wma', 'mp3', 'i.'];
  const root = folder('Music', names.map((n) => fileEntry(`Music/${n}`)));

  expect(findAudioFiles(root as { list(): Entry[] }).map((f) => f.name)).toEqual([
    'a.mp3',
    'b.m4a',
    'c.aac',
    'd.flac',
    'e.ogg',
    'f.opus',
    'g.wav',
  ]);
});

test('skips hidden folders and files', () => {
  const root = folder('Music', [
    folder('Music/.thumbnails', [fileEntry('Music/.thumbnails/x.mp3')]),
    fileEntry('Music/.hidden.mp3'),
    fileEntry('Music/shown.mp3'),
  ]);

  expect(findAudioFiles(root as { list(): Entry[] }).map((f) => f.name)).toEqual(['shown.mp3']);
});

test('stops going deeper than the limit', () => {
  const deep = folder('a/b/c', [fileEntry('a/b/c/too-deep.mp3')]);
  const root = folder('a', [fileEntry('a/top.mp3'), folder('a/b', [fileEntry('a/b/ok.mp3'), deep])]);

  expect(findAudioFiles(root as { list(): Entry[] }, 1).map((f) => f.name)).toEqual(['top.mp3', 'ok.mp3']);
});
