import type { Db } from '@/models/db';
import { sortKey, tidyName, type LibrarySort } from '@/models/sort-key';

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

export type AlbumRow = {
  id: number;
  title: string;
  artistName: string | null;
  artworkPath: string | null;
  songCount: number;
};

const ALBUM_ORDER: Record<LibrarySort, string> = {
  name: 'al.title_key, al.id',
  artist: 'a.name_key IS NULL, a.name_key, al.title_key, al.id',
  recentlyPlayed: 'p.last_played IS NULL, p.last_played DESC, al.title_key, al.id',
  recentlyAdded: 'c.last_added DESC, al.id DESC',
};

export async function listAlbums(db: Db, sort: LibrarySort): Promise<AlbumRow[]> {
  return db.getAllAsync<AlbumRow>(
    `SELECT al.id, al.title, a.name AS artistName, al.artwork_path AS artworkPath, c.song_count AS songCount
     FROM albums al
     JOIN (
       SELECT album_id, count(*) AS song_count, MAX(added_at) AS last_added FROM songs
       WHERE album_id IS NOT NULL GROUP BY album_id
     ) c ON c.album_id = al.id
     LEFT JOIN artists a ON a.id = al.artist_id
     LEFT JOIN (
       SELECT album_id, MAX(played_at) AS last_played FROM plays WHERE album_id IS NOT NULL GROUP BY album_id
     ) p ON p.album_id = al.id
     ORDER BY ${ALBUM_ORDER[sort]}`,
    [],
  );
}

export async function removeEmptyAlbumsAndArtists(db: Db) {
  await db.runAsync('DELETE FROM albums WHERE id NOT IN (SELECT album_id FROM songs WHERE album_id IS NOT NULL)', []);
  await db.runAsync(
    `DELETE FROM artists
     WHERE id NOT IN (SELECT artist_id FROM songs WHERE artist_id IS NOT NULL)
       AND id NOT IN (SELECT artist_id FROM albums WHERE artist_id IS NOT NULL)`,
    [],
  );
}
