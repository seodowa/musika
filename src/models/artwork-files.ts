import { Directory, File, Paths } from 'expo-file-system';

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

const artworkFolder = () => new Directory(Paths.document, 'artwork');
const fileName = (uri: string) => uri.split('/').pop();

export async function saveArtwork(cover: Cover | undefined): Promise<string | null> {
  const extension = cover && EXTENSIONS[cover.format.toLowerCase()];
  if (!cover || !extension || cover.data.length === 0) return null;
  const folder = artworkFolder();
  folder.create({ intermediates: true, idempotent: true });
  const file = new File(folder, `${contentHash(cover.data)}.${extension}`);
  if (!file.exists) await file.write(cover.data);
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
  const used = new Set(rows.map((row) => fileName(row.path)));
  for (const entry of folder.list()) {
    if (entry instanceof File && !used.has(fileName(entry.uri))) entry.delete();
  }
}
