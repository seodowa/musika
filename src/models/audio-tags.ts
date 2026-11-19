import { File } from 'expo-file-system';
import { parseBuffer } from 'music-metadata';

export const TAG_READ_BYTES = 256 * 1024;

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
    const bytes = await handle.readBytes(TAG_READ_BYTES);
    return await parseTags(bytes, uri).catch(() => ({}));
  } finally {
    handle.close();
  }
}
