import { File } from 'expo-file-system';
import { parseBuffer, selectCover, TimestampFormat, type ILyricsTag } from 'music-metadata';

export const TAG_READ_BYTES = 256 * 1024;
export const MAX_FULL_READ_BYTES = 64 * 1024 * 1024;

export type AudioTags = {
  title?: string;
  artist?: string;
  album?: string;
  cover?: Cover;
  lyrics?: Lyrics;
};

export type Cover = { format: string; data: Uint8Array };
export type LyricLine = { text: string; at: number | null };
export type Lyrics = { synced: boolean; lines: LyricLine[] };

function lyricsFrom(tags: ILyricsTag[] = []): Lyrics | undefined {
  const timed = tags.find((tag) => tag.timeStampFormat === TimestampFormat.milliseconds && tag.syncText.length > 0);
  if (timed) {
    const lines = timed.syncText.map((line) => ({ text: line.text.trim(), at: (line.timestamp ?? 0) / 1000 }));
    return { synced: true, lines: lines.sort((a, b) => a.at - b.at) };
  }
  const text = tags.find((tag) => tag.text?.trim())?.text;
  if (!text) return undefined;
  return { synced: false, lines: text.trim().split(/\r\n|\r|\n/).map((line) => ({ text: line.trim(), at: null })) };
}

export async function parseTags(bytes: Uint8Array, path?: string): Promise<AudioTags> {
  const { common } = await parseBuffer(bytes, { path }, { duration: false });
  const picture = selectCover(common.picture);
  const cover = picture ? { format: picture.format, data: picture.data } : undefined;
  return { title: common.title, artist: common.artist, album: common.album, cover, lyrics: lyricsFrom(common.lyrics) };
}

const hasNames = (tags: AudioTags) => Boolean(tags.title || tags.artist || tags.album);

export class UnknownSizeError extends Error {}

export async function readTagsOrThrow(uri: string, { cover = true } = {}): Promise<AudioTags> {
  const file = new File(uri);
  const handle = file.open();
  try {
    const head = await handle.readBytes(TAG_READ_BYTES);
    const fromHead = await parseTags(head, uri).catch((error: unknown) => error);
    const headTags = fromHead instanceof Error ? null : (fromHead as AudioTags);
    const named = headTags !== null && hasNames(headTags);
    const size = handle.size || file.size;
    if (headTags && ((size && size <= head.length) || (named && (headTags.cover || !cover)))) return headTags;
    const canReadRest = Boolean(size && size > head.length && size <= MAX_FULL_READ_BYTES);
    if (!canReadRest && named) return headTags;
    const why = headTags ? 'no title, artist or album' : (fromHead as Error).message;
    if (!size) {
      throw new UnknownSizeError(`First ${head.length} bytes: ${why}. The phone didn't report the file size, so the whole file wasn't read.`);
    }
    if (!canReadRest) {
      throw new Error(`First ${head.length} bytes: ${why}. File size ${size}, so the whole file wasn't read.`);
    }
    const whole = new Uint8Array(size);
    whole.set(head);
    whole.set(await handle.readBytes(size - head.length), head.length);
    return await parseTags(whole, uri).catch((error: unknown) => {
      if (named) return headTags;
      throw error;
    });
  } finally {
    handle.close();
  }
}

export const readTags = readTagsOrThrow;
