import type { Db } from '@/models/db';
import { sortKey, tidyName } from '@/models/sort-key';

type AlbumDetails = {
  ytBrowseId?: string | null;
  artworkPath?: string | null;
};

export async function findOrCreateAlbum(
  db: Db,
  title: string | null | undefined,
  artistId: number | null,
  { ytBrowseId = null, artworkPath = null }: AlbumDetails = {},
): Promise<number | null> {
  const clean = tidyName(title);
  if (!clean) return null;

  if (ytBrowseId) {
    const byBrowseId = await db.getFirstAsync<{ id: number }>('SELECT id FROM albums WHERE yt_browse_id = ?', [ytBrowseId]);
    if (byBrowseId) return byBrowseId.id;
  }

  const key = sortKey(clean);
  await db.runAsync(
    `INSERT INTO albums (title, title_key, artist_id, yt_browse_id, artwork_path)
     VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
    [clean, key, artistId, ytBrowseId, artworkPath],
  );
  const row = await db.getFirstAsync<{ id: number }>(
    'SELECT id FROM albums WHERE title_key = ? AND IFNULL(artist_id, 0) = IFNULL(?, 0)',
    [key, artistId],
  );
  if (!row) throw new Error(`Could not save album "${clean}"`);

  if (ytBrowseId || artworkPath) {
    await db.runAsync(
      `UPDATE albums SET yt_browse_id = COALESCE(yt_browse_id, ?), artwork_path = COALESCE(artwork_path, ?)
       WHERE id = ?`,
      [ytBrowseId, artworkPath, row.id],
    );
  }
  return row.id;
}
