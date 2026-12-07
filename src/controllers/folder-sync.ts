import { findOrCreateAlbum, removeEmptyAlbumsAndArtists } from '@/models/albums';
import type { AudioFile, FileStamp } from '@/models/audio-files';
import { findOrCreateArtist } from '@/models/artists';
import { saveArtwork } from '@/models/artwork-files';
import { UnknownSizeError, type AudioTags } from '@/models/audio-tags';
import { inTransaction, type Db } from '@/models/db';
import { addSong, saveSongStamp, updateSongTags } from '@/models/songs';

export type SyncResult = { added: number; updated: number; removed: number; failed: number; unsized: number };

type ReadTags = (uri: string) => Promise<AudioTags>;

const WRITE_BATCH = 50;
const DELETE_BATCH = 500;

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
  const stored = await db.getAllAsync<{ id: number; uri: string; size: number | null; modifiedAt: number | null }>(
    'SELECT id, file_uri AS uri, file_size AS size, file_modified_at AS modifiedAt FROM songs WHERE scan_path_id = ?',
    [scanPathId],
  );

  if (files.length === 0 && stored.length > 0) throw new Error('The folder listed no songs, so none were removed.');
  const gone = stored.filter((song) => !found.has(song.uri));
  await inTransaction(db, async () => {
    for (let start = 0; start < gone.length; start += DELETE_BATCH) {
      const batch = gone.slice(start, start + DELETE_BATCH);
      await db.runAsync(
        `DELETE FROM songs WHERE id IN (${batch.map(() => '?').join(', ')})`,
        batch.map((song) => song.id),
      );
    }
  });

  const ours = new Map(stored.map((song) => [song.uri, song]));
  const known = new Set((await db.getAllAsync<{ uri: string }>('SELECT file_uri AS uri FROM songs', [])).map((s) => s.uri));
  const result: SyncResult = { added: 0, updated: 0, removed: gone.length, failed: 0, unsized: 0 };

  for (let start = 0; start < files.length; start += WRITE_BATCH) {
    const read: { file: AudioFile; id: number | undefined; tags: AudioTags; artworkPath: string | null | undefined; stamp?: FileStamp }[] =
      [];
    for (const file of files.slice(start, start + WRITE_BATCH)) {
      const song = ours.get(file.uri);
      const id = song?.id;
      if (song === undefined) {
        if (known.has(file.uri)) continue;
        known.add(file.uri);
      } else if (file.stamp && file.stamp.size === song.size && file.stamp.modifiedAt === song.modifiedAt) {
        continue;
      }
      let tags: AudioTags;
      let stamp = file.stamp;
      try {
        tags = await readTags(file.uri);
      } catch (error) {
        if (error instanceof UnknownSizeError) result.unsized++;
        else result.failed++;
        if (id !== undefined) continue;
        tags = {};
        stamp = undefined;
      }
      read.push({ file, id, tags, stamp, artworkPath: await saveArtwork(tags.cover).catch(() => undefined) });
    }

    await inTransaction(db, async () => {
      for (const { file, id, tags, artworkPath, stamp } of read) {
        try {
          const artistId = await findOrCreateArtist(db, tags.artist);
          const albumId = await findOrCreateAlbum(db, tags.album, { artworkPath: artworkPath ?? null });
          const title = tags.title?.trim() || titleFromFileName(file.name);
          if (id !== undefined) {
            if (await updateSongTags(db, id, { title, artistId, albumId, artworkPath })) result.updated++;
            await saveSongStamp(db, id, stamp);
            continue;
          }
          await addSong(db, {
            source: 'local',
            title,
            fileUri: file.uri,
            scanPathId,
            artistId,
            albumId,
            artworkPath: artworkPath ?? null,
            addedAt: now,
            stamp,
          });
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
