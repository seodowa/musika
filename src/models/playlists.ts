import { inTransaction, type Db } from '@/models/db';
import { SONG_ROWS, type SongRow } from '@/models/songs';
import { sortKey, tidyName, type LibrarySort } from '@/models/sort-key';

export type PlaylistRow = {
  id: number;
  name: string;
  songCount: number;
  updatedAt: number;
};

const INSERT_BATCH = 300;

const ORDER: Record<LibrarySort, string> = {
  name: 'pl.name_key, pl.id',
  artist: 'pl.name_key, pl.id',
  recentlyPlayed: 'p.last_played IS NULL, p.last_played DESC, pl.name_key, pl.id',
  recentlyAdded: 'pl.created_at DESC, pl.id DESC',
};

export async function createPlaylist(db: Db, name: string, now = Date.now()): Promise<number> {
  const clean = tidyName(name);
  if (!clean) throw new Error('A playlist needs a name.');

  const { lastInsertRowId } = await db.runAsync('INSERT INTO playlists (name, name_key, created_at, updated_at) VALUES (?, ?, ?, ?)', [
    clean,
    sortKey(clean),
    now,
    now,
  ]);
  return lastInsertRowId;
}

export async function addSongsToPlaylist(db: Db, playlistId: number, songIds: number[], now = Date.now()) {
  if (songIds.length === 0) return;

  await inTransaction(db, async () => {
    const last = await db.getFirstAsync<{ position: number | null }>(
      'SELECT MAX(position) AS position FROM playlist_songs WHERE playlist_id = ?',
      [playlistId],
    );
    const first = (last?.position ?? -1) + 1;
    for (let start = 0; start < songIds.length; start += INSERT_BATCH) {
      const batch = songIds.slice(start, start + INSERT_BATCH);
      await db.runAsync(
        `INSERT INTO playlist_songs (playlist_id, position, song_id) VALUES ${batch.map(() => '(?, ?, ?)').join(', ')}`,
        batch.flatMap((songId, i) => [playlistId, first + start + i, songId]),
      );
    }
    await db.runAsync('UPDATE playlists SET updated_at = ? WHERE id = ?', [now, playlistId]);
  });
}

export async function playlistHasSong(db: Db, playlistId: number, songId: number): Promise<boolean> {
  const row = await db.getFirstAsync('SELECT 1 FROM playlist_songs WHERE playlist_id = ? AND song_id = ?', [playlistId, songId]);
  return row !== null;
}

export async function listPlaylists(db: Db, sort: LibrarySort): Promise<PlaylistRow[]> {
  return db.getAllAsync<PlaylistRow>(
    `SELECT pl.id, pl.name, pl.updated_at AS updatedAt,
       (SELECT count(*) FROM playlist_songs ps WHERE ps.playlist_id = pl.id) AS songCount
     FROM playlists pl
     LEFT JOIN (
       SELECT playlist_id, MAX(played_at) AS last_played FROM plays WHERE playlist_id IS NOT NULL GROUP BY playlist_id
     ) p ON p.playlist_id = pl.id
     ORDER BY ${ORDER[sort]}`,
    [],
  );
}

export async function listPlaylistSongs(db: Db, playlistId: number): Promise<SongRow[]> {
  return db.getAllAsync<SongRow>(
    `${SONG_ROWS}
     JOIN playlist_songs ps ON ps.song_id = s.id
     WHERE ps.playlist_id = ?
     ORDER BY ps.position`,
    [playlistId],
  );
}

export async function getPlaylist(db: Db, id: number): Promise<{ id: number; name: string } | null> {
  return db.getFirstAsync<{ id: number; name: string }>('SELECT id, name FROM playlists WHERE id = ?', [id]);
}
