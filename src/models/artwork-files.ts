import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import type { Cover } from '@/models/audio-tags';
import type { Db } from '@/models/db';

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function contentHash(bytes: Uint8Array) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (const byte of bytes) {
    h1 = Math.imul(h1 ^ byte, 2654435761);
    h2 = Math.imul(h2 ^ byte, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16)}${(h1 >>> 0).toString(16)}-${bytes.length}`;
}

export const THUMBNAIL_MAX_SIZE = 64;
const THUMBNAIL_WIDTH = THUMBNAIL_MAX_SIZE * 3;

const artworkFolder = () => new Directory(Paths.document, 'artwork');
const coverKey = (uri: string) =>
  uri
    .split('/')
    .pop()
    ?.replace(/(\.thumb)?\.[^.]+$/, '');

export const thumbnailFor = (uri: string) => uri.replace(/\.[^./]+$/, '.thumb.jpg');

async function saveThumbnail(cover: File) {
  const thumbnail = new File(thumbnailFor(cover.uri));
  if (thumbnail.exists) return;
  const context = ImageManipulator.manipulate(cover.uri).resize({ width: THUMBNAIL_WIDTH });
  const image = await context.renderAsync();
  try {
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
    new File(saved.uri).move(thumbnail);
  } finally {
    image.release();
    context.release();
  }
}

export async function saveArtwork(cover: Cover | undefined): Promise<string | null> {
  const extension = cover && EXTENSIONS[cover.format.toLowerCase()];
  if (!cover || !extension || cover.data.length === 0) return null;
  const folder = artworkFolder();
  folder.create({ intermediates: true, idempotent: true });
  const file = new File(folder, `${contentHash(cover.data)}.${extension}`);
  if (!file.exists) await file.write(cover.data);
  await saveThumbnail(file).catch(() => {});
  return file.uri;
}

export async function removeUnusedArtwork(db: Db) {
  const folder = artworkFolder();
  if (!folder.exists) return;
  const rows = await db.getAllAsync<{ path: string }>(
    `SELECT artwork_path AS path FROM songs WHERE artwork_path IS NOT NULL
     UNION SELECT artwork_path FROM albums WHERE artwork_path IS NOT NULL`,
    [],
  );
  const used = new Set(rows.map((row) => coverKey(row.path)));
  for (const entry of folder.list()) {
    if (entry instanceof File && !used.has(coverKey(entry.uri))) entry.delete();
  }
}
