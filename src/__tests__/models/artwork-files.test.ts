import { beforeEach, expect, jest, test } from '@jest/globals';

import { saveArtwork } from '@/models/artwork-files';

const mockFiles = new Map<string, Uint8Array>();
const mockCreate = jest.fn();

jest.mock('expo-file-system', () => ({
  Paths: { document: { uri: 'file:///docs/' } },
  Directory: class {
    uri: string;
    create = mockCreate;
    constructor(parent: { uri: string }, name: string) {
      this.uri = `${parent.uri}${name}/`;
    }
  },
  File: class {
    uri: string;
    constructor(folder: { uri: string }, name: string) {
      this.uri = `${folder.uri}${name}`;
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    async write(data: Uint8Array) {
      mockFiles.set(this.uri, data);
    }
  },
}));

const jpeg = (...bytes: number[]) => ({ format: 'image/jpeg', data: Uint8Array.from(bytes) });

beforeEach(() => {
  mockFiles.clear();
  mockCreate.mockClear();
});

test('stores a cover in the artwork folder and returns its address', async () => {
  const uri = await saveArtwork(jpeg(1, 2, 3));

  expect(uri).toMatch(/^file:\/\/\/docs\/artwork\/[0-9a-f]+-3\.jpg$/);
  expect(mockFiles.get(uri!)).toEqual(Uint8Array.from([1, 2, 3]));
  expect(mockCreate).toHaveBeenCalledWith({ intermediates: true, idempotent: true });
});

test('the same cover is stored once, a different one gets its own file', async () => {
  const first = await saveArtwork(jpeg(1, 2, 3));
  const again = await saveArtwork(jpeg(1, 2, 3));
  const other = await saveArtwork(jpeg(1, 2, 4));

  expect(again).toBe(first);
  expect(other).not.toBe(first);
  expect(mockFiles.size).toBe(2);
});

test('keeps the image type in the file name', async () => {
  await expect(saveArtwork({ format: 'image/png', data: Uint8Array.from([9]) })).resolves.toMatch(/\.png$/);
});

test('saves nothing for no cover, an empty one or an unknown image type', async () => {
  await expect(saveArtwork(undefined)).resolves.toBeNull();
  await expect(saveArtwork(jpeg())).resolves.toBeNull();
  await expect(saveArtwork({ format: 'image/x-icon', data: Uint8Array.from([1]) })).resolves.toBeNull();
  expect(mockFiles.size).toBe(0);
});
