import { findOrCreateAlbum, removeEmptyAlbumsAndArtists } from '@/models/albums';
import type { AudioFile } from '@/models/audio-files';
import { findOrCreateArtist } from '@/models/artists';
import { saveArtwork } from '@/models/artwork-files';
import type { AudioTags } from '@/models/audio-tags';
import { inTransaction, type Db } from '@/models/db';
import { addSong } from '@/models/songs';

export type SyncResult = { added: number; removed: number; failed: number };

type ReadTags = (uri: string) => Promise<AudioTags>;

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

  const gone = stored.filter((song) => !found.has(song.uri));
  await inTransaction(db, async () => {
    for (const song of gone) await db.runAsync('DELETE FROM songs WHERE id = ?', [song.id]);
  });

  const known = new Set((await db.getAllAsync<{ uri: string }>('SELECT file_uri AS uri FROM songs', [])).map((s) => s.uri));
  let added = 0;
  let failed = 0;

  for (const file of files) {
    if (known.has(file.uri)) continue;
    try {
      const tags = await readTags(file.uri);
      const artworkPath = await saveArtwork(tags.cover).catch(() => null);
      const artistId = await findOrCreateArtist(db, tags.artist);
      const albumId = await findOrCreateAlbum(db, tags.album, { artworkPath });
      await addSong(db, {
        source: 'local',
        title: tags.title?.trim() || titleFromFileName(file.name),
        fileUri: file.uri,
        scanPathId,
        artistId,
        albumId,
        artworkPath,
        addedAt: now,
      });
      known.add(file.uri);
      added++;
    } catch {
      failed++;
    }
  }

  await removeEmptyAlbumsAndArtists(db);
  return { added, removed: gone.length, failed };
}
