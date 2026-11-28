import { beforeEach, expect, jest, test } from '@jest/globals';

import { readTags, TAG_READ_BYTES } from '@/models/audio-tags';

let mockBytes = new Uint8Array();
const mockReads: number[] = [];
jest.mock('expo-file-system', () => ({
  File: class {
    get size() {
      return mockBytes.length;
    }
    open() {
      let offset = 0;
      return {
        size: mockBytes.length,
        readBytes(length: number) {
          mockReads.push(length);
          const chunk = mockBytes.slice(offset, offset + length);
          offset += length;
          return Promise.resolve(chunk);
        },
        close() {},
      };
    }
  },
}));

const ascii = (text: string) => Array.from(text, (char) => char.charCodeAt(0));
const frame = (id: string, body: number[]) => [...ascii(id), 0, 0, (body.length >> 8) & 255, body.length & 255, 0, 0, ...body];

function mp3WithoutCover(size: number) {
  const frames = [...frame('TIT2', [0, ...ascii('Fall for You')]), ...frame('USLT', [0, ...ascii('eng'), 0, ...ascii('First line')])];
  const tag = [...ascii('ID3'), 3, 0, 0, 0, 0, (frames.length >> 7) & 127, frames.length & 127, ...frames];
  const bytes = new Uint8Array(size);
  bytes.set(tag);
  return bytes;
}

beforeEach(() => {
  mockReads.length = 0;
  mockBytes = mp3WithoutCover(4 * TAG_READ_BYTES);
});

test('reads the whole file to look for a cover the first part lacks', async () => {
  await readTags('content://music/a.mp3');

  expect(mockReads.reduce((sum, length) => sum + length, 0)).toBe(mockBytes.length);
});

test('reads only the first part when no cover is wanted and the tags fit in it', async () => {
  const tags = await readTags('content://music/a.mp3', { cover: false });

  expect(tags.title).toBe('Fall for You');
  expect(tags.lyrics).toEqual({ synced: false, lines: [{ text: 'First line', at: null }] });
  expect(mockReads).toEqual([TAG_READ_BYTES]);
});
