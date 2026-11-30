import { beforeEach, expect, jest, test } from '@jest/globals';

import { openMemoryDb } from '../../../jest/node-sqlite';
import { removeUnusedArtwork, saveArtwork, thumbnailFor } from '@/models/artwork-files';
import { findOrCreateAlbum } from '@/models/albums';
import { migrate } from '@/models/migrations';
import { addScanPath } from '@/models/scan-paths';
import { addSong } from '@/models/songs';

const mockFiles = new Map<string, Uint8Array>();
const mockCreate = jest.fn();
const mockResize = jest.fn();
const mockRender = jest.fn(async () => ({
  saveAsync: async () => {
    mockFiles.set('file:///cache/rendered.jpg', Uint8Array.from([7]));
    return { uri: 'file:///cache/rendered.jpg' };
  },
  release: () => {},
}));

jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: () => {
      const context = {
        resize: (size: { width: number }) => {
          mockResize(size);
          return context;
        },
        renderAsync: () => mockRender(),
        release: () => {},
      };
      return context;
    },
  },
}));

jest.mock('expo-file-system', () => {
  class MockFile {
    uri: string;
    constructor(folder: { uri: string } | string, name?: string) {
      this.uri = typeof folder === 'string' ? folder : `${folder.uri}${name}`;
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    async write(data: Uint8Array) {
      mockFiles.set(this.uri, data);
    }
    delete() {
      mockFiles.delete(this.uri);
    }
    move(to: { uri: string }) {
      mockFiles.set(to.uri, mockFiles.get(this.uri)!);
      mockFiles.delete(this.uri);
    }
  }
  return {
    Paths: { document: { uri: 'file:///docs/' } },
    File: MockFile,
    Directory: class {
      uri: string;
      create = mockCreate;
      constructor(parent: { uri: string }, name: string) {
        this.uri = `${parent.uri}${name}/`;
      }
      get exists() {
        return [...mockFiles.keys()].some((uri) => uri.startsWith(this.uri));
      }
      list() {
        return [...mockFiles.keys()].filter((uri) => uri.startsWith(this.uri)).map((uri) => new MockFile({ uri: this.uri }, uri.slice(this.uri.length)));
      }
    },
  };
});

const jpeg = (...bytes: number[]) => ({ format: 'image/jpeg', data: Uint8Array.from(bytes) });

beforeEach(() => {
  mockFiles.clear();
  mockCreate.mockClear();
  mockResize.mockClear();
  mockRender.mockClear();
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
  expect([...mockFiles.keys()].filter((uri) => !uri.includes('.thumb.'))).toHaveLength(2);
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

test('removing unused artwork keeps covers a song or album uses and deletes the rest', async () => {
  const { db } = openMemoryDb();
  await migrate(db);
  const songArt = (await saveArtwork(jpeg(1)))!;
  const albumArt = (await saveArtwork(jpeg(2)))!;
  const unused = (await saveArtwork(jpeg(3)))!;
  const folder = await addScanPath(db, 'content://music/tree/primary%3AMusic', 1);
  await addSong(db, { source: 'local', title: 'Glass Hours', fileUri: 'content://music/a.mp3', scanPathId: folder, artworkPath: songArt });
  await findOrCreateAlbum(db, 'Low Tide', { artworkPath: albumArt });

  await removeUnusedArtwork(db);

  expect([...mockFiles.keys()].sort()).toEqual([songArt, albumArt, thumbnailFor(songArt), thumbnailFor(albumArt)].sort());
  expect(mockFiles.has(unused)).toBe(false);
  expect(mockFiles.has(thumbnailFor(unused))).toBe(false);
});

test('saving a cover also saves a 192 px wide JPEG thumbnail beside it, once', async () => {
  const uri = (await saveArtwork({ format: 'image/png', data: Uint8Array.from([1, 2]) }))!;
  await saveArtwork({ format: 'image/png', data: Uint8Array.from([1, 2]) });

  expect(thumbnailFor(uri)).toBe(uri.replace(/\.png$/, '.thumb.jpg'));
  expect(mockFiles.get(thumbnailFor(uri))).toEqual(Uint8Array.from([7]));
  expect(mockResize).toHaveBeenCalledWith({ width: 192 });
  expect(mockRender).toHaveBeenCalledTimes(1);
});

test('a thumbnail that cannot be made still saves the cover', async () => {
  mockRender.mockRejectedValueOnce(new Error('bad image'));

  const uri = await saveArtwork(jpeg(5));

  expect(mockFiles.has(uri!)).toBe(true);
  expect(mockFiles.has(thumbnailFor(uri!))).toBe(false);
});
