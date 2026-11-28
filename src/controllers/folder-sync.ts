import { findOrCreateAlbum, removeEmptyAlbumsAndArtists } from '@/models/albums';
import type { AudioFile } from '@/models/audio-files';
import { findOrCreateArtist } from '@/models/artists';
import { saveArtwork } from '@/models/artwork-files';
import { UnknownSizeError, type AudioTags } from '@/models/audio-tags';
import { inTransaction, type Db } from '@/models/db';
import { addSong, updateSongTags } from '@/models/songs';

export type SyncResult = { added: number; updated: number; removed: number; failed: number; unsized: number };

type ReadTags = (uri: string) => Promise<AudioTags>;

const WRITE_BATCH = 50;

function titleFromFileName(name: string) {
  return name.replace(/\.[^.]+$/, '').trim() || name;
}

export async function syncScanPath(
  db: Db,
  scanPathId: number,
  files: AudioFile[],
  readTags: ReadTags,
  now = Date.now(),
): Promise<SyncResult> {
  const found = new Set(files.map((file) => file.uri));
  const stored = await db.getAllAsync<{ id: number; uri: string }>(
    'SELECT id, file_uri AS uri FROM songs WHERE scan_path_id = ?',
    [scanPathId],
  );

  if (files.length === 0 && stored.length > 0) throw new Error('The folder listed no songs, so none were removed.');
  const gone = stored.filter((song) => !found.has(song.uri));
  await inTransaction(db, async () => {
    for (const song of gone) await db.runAsync('DELETE FROM songs WHERE id = ?', [song.id]);
  });

  const ours = new Map(stored.map((song) => [song.uri, song.id]));
  const known = new Set((await db.getAllAsync<{ uri: string }>('SELECT file_uri AS uri FROM songs', [])).map((s) => s.uri));
  const result: SyncResult = { added: 0, updated: 0, removed: gone.length, failed: 0, unsized: 0 };

  for (let start = 0; start < files.length; start += WRITE_BATCH) {
    const read: { file: AudioFile; id: number | undefined; tags: AudioTags; artworkPath: string | null | undefined }[] = [];
    for (const file of files.slice(start, start + WRITE_BATCH)) {
      const id = ours.get(file.uri);
      if (id === undefined) {
        if (known.has(file.uri)) continue;
        known.add(file.uri);
      }
      let tags: AudioTags;
      try {
        tags = await readTags(file.uri);
      } catch (error) {
        if (error instanceof UnknownSizeError) result.unsized++;
        else result.failed++;
        if (id !== undefined) continue;
        tags = {};
      }
      read.push({ file, id, tags, artworkPath: await saveArtwork(tags.cover).catch(() => undefined) });
    }

    await inTransaction(db, async () => {
      for (const { file, id, tags, artworkPath } of read) {
        try {
          const artistId = await findOrCreateArtist(db, tags.artist);
          const albumId = await findOrCreateAlbum(db, tags.album, { artworkPath: artworkPath ?? null });
          const title = tags.title?.trim() || titleFromFileName(file.name);
          if (id !== undefined) {
            if (await updateSongTags(db, id, { title, artistId, albumId, artworkPath })) result.updated++;
            continue;
          }
          await addSong(db, { source: 'local', title, fileUri: file.uri, scanPathId, artistId, albumId, artworkPath: artworkPath ?? null, addedAt: now });
          result.added++;
        } catch {
          result.failed++;
        }
      }
    });
  }

  await removeEmptyAlbumsAndArtists(db);
  return result;
}
