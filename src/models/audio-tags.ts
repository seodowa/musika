import { File } from 'expo-file-system';
import { parseBuffer } from 'music-metadata';

export const TAG_READ_BYTES = 256 * 1024;
export const MAX_FULL_READ_BYTES = 64 * 1024 * 1024;

export type AudioTags = {
  title?: string;
  artist?: string;
  album?: string;
};

export async function parseTags(bytes: Uint8Array, path?: string): Promise<AudioTags> {
  const { common } = await parseBuffer(bytes, { path }, { duration: false, skipCovers: true });
  return { title: common.title, artist: common.artist, album: common.album };
}

export async function readTags(uri: string): Promise<AudioTags> {
  const handle = new File(uri).open();
  try {
    const head = await handle.readBytes(TAG_READ_BYTES);
    try {
      return await parseTags(head, uri);
    } catch {}
    const size = handle.size ?? 0;
    if (size <= head.length || size > MAX_FULL_READ_BYTES) return {};
    const whole = new Uint8Array(size);
    whole.set(head);
    whole.set(await handle.readBytes(size - head.length), head.length);
    return await parseTags(whole, uri).catch(() => ({}));
  } finally {
    handle.close();
  }
}
