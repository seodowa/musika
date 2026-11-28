import { ALBUM_ARTISTS } from '@/models/albums';
import { inTransaction, type Db } from '@/models/db';

export const RECENTLY_PLAYED_LIMIT = 10;

export type PlayKind = 'song' | 'playlist' | 'album';

export type RecentItem = {
  kind: PlayKind;
  id: number;
  title: string;
  artistName: string | null;
  artworkPath: string | null;
  playedAt: number;
};

const COLUMN: Record<PlayKind, string> = {
  song: 'song_id',
  playlist: 'playlist_id',
  album: 'album_id',
};

// Every reader only wants each item's latest play, so older rows are dropped to keep the table from growing with each play.
export async function recordPlay(db: Db, kind: PlayKind, id: number, at = Date.now()) {
  await inTransaction(db, async () => {
    await db.runAsync(`DELETE FROM plays WHERE ${COLUMN[kind]} = ?`, [id]);
    await db.runAsync(`INSERT INTO plays (played_at, ${COLUMN[kind]}) VALUES (?, ?)`, [at, id]);
  });
}

export async function listRecentlyPlayed(db: Db, limit = RECENTLY_PLAYED_LIMIT): Promise<RecentItem[]> {
  return db.getAllAsync<RecentItem>(
    `WITH recent AS (
       SELECT
         CASE WHEN song_id IS NOT NULL THEN 'song' WHEN playlist_id IS NOT NULL THEN 'playlist' ELSE 'album' END AS kind,
         COALESCE(song_id, playlist_id, album_id) AS item_id,
         MAX(played_at) AS playedAt
       FROM plays
       GROUP BY kind, item_id
       ORDER BY playedAt DESC
       LIMIT ?
     )
     SELECT r.kind, r.item_id AS id, r.playedAt,
       COALESCE(s.title, pl.name, al.title) AS title,
       CASE r.kind WHEN 'song' THEN sa.name WHEN 'album' THEN aa.name END AS artistName,
       CASE r.kind WHEN 'song' THEN s.artwork_path WHEN 'album' THEN al.artwork_path END AS artworkPath
     FROM recent r
     LEFT JOIN songs s ON r.kind = 'song' AND s.id = r.item_id
     LEFT JOIN artists sa ON sa.id = s.artist_id
     LEFT JOIN playlists pl ON r.kind = 'playlist' AND pl.id = r.item_id
     LEFT JOIN albums al ON r.kind = 'album' AND al.id = r.item_id
     LEFT JOIN (${ALBUM_ARTISTS}) ala ON ala.album_id = al.id
     LEFT JOIN artists aa ON aa.id = ala.first_artist_id
     ORDER BY r.playedAt DESC`,
    [limit],
  );
}
