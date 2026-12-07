import { beforeEach, expect, jest, test } from '@jest/globals';

import { lrcUrisFor, parseLrc, readLrcFor } from '@/models/lrc';

const mockFiles = new Map<string, string>();
jest.mock('expo-file-system', () => ({
  File: class {
    uri: string;
    constructor(mockUri: string) {
      this.uri = mockUri;
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    async text() {
      return mockFiles.get(this.uri)!;
    }
  },
}));

const SONG = 'content://com.android.externalstorage.documents/tree/primary%3AMusic/document/primary%3AMusic%2FFall%20For%20You.mp3';
const LRC = 'content://com.android.externalstorage.documents/tree/primary%3AMusic/document/primary%3AMusic%2FFall%20For%20You.lrc';

beforeEach(() => {
  mockFiles.clear();
});

test('parses timed lines in order, with several times on one line, skipping tag lines', () => {
  const text =
    '﻿[ar:Secondhand Serenade]\n[ti:Fall For You]\n[00:12.50]The best thing about tonight\n[01:05.00][00:20.1]Fall for you\n[00:30]\n';

  expect(parseLrc(text)).toEqual({
    synced: true,
    lines: [
      { text: 'The best thing about tonight', at: 12.5 },
      { text: 'Fall for you', at: 20.1 },
      { text: '', at: 30 },
      { text: 'Fall for you', at: 65 },
    ],
  });
});

test('a file without times is plain lyrics; an empty one is none', () => {
  expect(parseLrc('[ti:Fall For You]\nThe best thing\r\nabout tonight\n')).toEqual({
    synced: false,
    lines: [
      { text: 'The best thing', at: null },
      { text: 'about tonight', at: null },
    ],
  });
  expect(parseLrc('[ti:Fall For You]\n\n')).toBeUndefined();
});

test('the lyrics file sits beside the song with the same name', () => {
  expect(lrcUrisFor(SONG)).toEqual([LRC, LRC.replace('.lrc', '.LRC')]);
  expect(lrcUrisFor('file:///music/no-extension')).toEqual([]);
  expect(lrcUrisFor('content://x/document/primary%3AMusic.d%2Fsong')).toEqual([]);
});

test('reads the lyrics file beside the song, or nothing when there is none', async () => {
  await expect(readLrcFor(SONG)).resolves.toBeUndefined();

  mockFiles.set(LRC, '[00:01.00]Fall for you');
  await expect(readLrcFor(SONG)).resolves.toEqual({ synced: true, lines: [{ text: 'Fall for you', at: 1 }] });
});
