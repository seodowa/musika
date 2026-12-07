import type { Db } from '@/models/db';
import { sortKey, tidyName, type LibrarySort } from '@/models/sort-key';

export async function findOrCreateArtist(
  db: Db,
  name: string | null | undefined,
  ytChannelId: string | null = null,
): Promise<number | null> {
  const clean = tidyName(name);
  if (!clean) return null;

  if (ytChannelId) {
    const byChannel = await db.getFirstAsync<{ id: number }>('SELECT id FROM artists WHERE yt_channel_id = ?', [ytChannelId]);
    if (byChannel) return byChannel.id;
  }

  const key = sortKey(clean);
  await db.runAsync('INSERT INTO artists (name, name_key, yt_channel_id) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', [
    clean,
    key,
    ytChannelId,
  ]);
  const row = await db.getFirstAsync<{ id: number }>('SELECT id FROM artists WHERE name_key = ?', [key]);
  if (!row) throw new Error(`Could not save artist "${clean}"`);

  if (ytChannelId) {
    await db.runAsync('UPDATE artists SET yt_channel_id = COALESCE(yt_channel_id, ?) WHERE id = ?', [ytChannelId, row.id]);
  }
  return row.id;
}

export type ArtistRow = {
  id: number;
  name: string;
  songCount: number;
};

const ARTIST_ORDER: Record<LibrarySort, string> = {
  name: 'a.name_key, a.id',
  artist: 'a.name_key, a.id',
  recentlyPlayed: 'p.last_played IS NULL, p.last_played DESC, a.name_key, a.id',
  recentlyAdded: 'c.last_added DESC, a.id DESC',
};

export async function listArtists(db: Db, sort: LibrarySort): Promise<ArtistRow[]> {
  return db.getAllAsync<ArtistRow>(
    `SELECT a.id, a.name, c.song_count AS songCount
     FROM artists a
     JOIN (
       SELECT artist_id, count(*) AS song_count, MAX(added_at) AS last_added FROM songs
       WHERE artist_id IS NOT NULL GROUP BY artist_id
     ) c ON c.artist_id = a.id
     LEFT JOIN (
       SELECT artist_id, MAX(played_at) AS last_played FROM (
         SELECT s.artist_id, pl.played_at FROM plays pl JOIN songs s ON s.id = pl.song_id
         UNION ALL
         SELECT s.artist_id, pl.played_at FROM plays pl JOIN songs s ON s.album_id = pl.album_id
       ) WHERE artist_id IS NOT NULL GROUP BY artist_id
     ) p ON p.artist_id = a.id
     ORDER BY ${ARTIST_ORDER[sort]}`,
    [],
  );
}
