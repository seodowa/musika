import { inTransaction, type Db } from '@/models/db';
import type { RemoteSong } from '@/models/musika-api';
import { librarySongIds, SONG_ROWS, type SongRow } from '@/models/songs';
import { sortKey, tidyName, type LibrarySort } from '@/models/sort-key';

export type PlaylistRow = {
  id: number;
  name: string;
  songCount: number;
  pendingCount: number;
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
      `SELECT MAX(position) AS position FROM (
         SELECT position FROM playlist_songs WHERE playlist_id = ?1
         UNION ALL SELECT position FROM playlist_pending WHERE playlist_id = ?1
       )`,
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
       (SELECT count(*) FROM playlist_songs ps WHERE ps.playlist_id = pl.id) AS songCount,
       (SELECT count(*) FROM playlist_pending pp WHERE pp.playlist_id = pl.id) AS pendingCount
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

export async function getPlaylist(db: Db, id: number): Promise<{ id: number; name: string; pendingCount: number } | null> {
  return db.getFirstAsync<{ id: number; name: string; pendingCount: number }>(
    'SELECT id, name, (SELECT count(*) FROM playlist_pending WHERE playlist_id = playlists.id) AS pendingCount FROM playlists WHERE id = ?',
    [id],
  );
}

export async function saveYoutubePlaylist(
  db: Db,
  playlist: { id: string; name: string },
  tracks: readonly RemoteSong[],
  now = Date.now(),
): Promise<{ playlistId: number; missing: RemoteSong[] }> {
  const name = tidyName(playlist.name).slice(0, 100) || 'Playlist';
  return inTransaction(db, async () => {
    await db.runAsync(
      'INSERT INTO playlists (name, name_key, created_at, updated_at, yt_playlist_id) VALUES (?, ?, ?, ?, ?) ON CONFLICT(yt_playlist_id) DO NOTHING',
      [name, sortKey(name), now, now, playlist.id],
    );
    const row = await db.getFirstAsync<{ id: number }>('SELECT id FROM playlists WHERE yt_playlist_id = ?', [playlist.id]);
    const playlistId = row!.id;
    const inLibrary = await librarySongIds(db, tracks);
    const missing: RemoteSong[] = [];
    for (const [i, track] of tracks.entries()) {
      const songId = inLibrary.get(track.videoId);
      if (songId !== undefined) {
        await db.runAsync('INSERT OR IGNORE INTO playlist_songs (playlist_id, position, song_id) VALUES (?, ?, ?)', [
          playlistId,
          i,
          songId,
        ]);
        await db.runAsync('DELETE FROM playlist_pending WHERE playlist_id = ? AND position = ?', [playlistId, i]);
        continue;
      }
      await db.runAsync(
        `INSERT OR IGNORE INTO playlist_pending (playlist_id, position, yt_video_id)
         SELECT ?1, ?2, ?3 WHERE NOT EXISTS (SELECT 1 FROM playlist_songs WHERE playlist_id = ?1 AND position = ?2)`,
        [playlistId, i, track.videoId],
      );
      const slot = await db.getFirstAsync<{ yt_video_id: string }>(
        'SELECT yt_video_id FROM playlist_pending WHERE playlist_id = ? AND position = ?',
        [playlistId, i],
      );
      if (slot?.yt_video_id === track.videoId && !missing.some((m) => m.videoId === track.videoId)) missing.push(track);
    }
    await db.runAsync('UPDATE playlists SET updated_at = ? WHERE id = ?', [now, playlistId]);
    return { playlistId, missing };
  });
}

export async function hasYoutubePlaylist(db: Db, ytId: string): Promise<boolean> {
  return (await db.getFirstAsync('SELECT 1 FROM playlists WHERE yt_playlist_id = ?', [ytId])) !== null;
}

export async function attachPendingSong(db: Db, videoId: string, songId: number, now = Date.now()) {
  await db.runAsync(`UPDATE playlists SET updated_at = ? WHERE id IN (SELECT playlist_id FROM playlist_pending WHERE yt_video_id = ?)`, [
    now,
    videoId,
  ]);
  await db.runAsync(
    `INSERT OR IGNORE INTO playlist_songs (playlist_id, position, song_id)
     SELECT playlist_id, position, ? FROM playlist_pending WHERE yt_video_id = ?`,
    [songId, videoId],
  );
  await db.runAsync('DELETE FROM playlist_pending WHERE yt_video_id = ?', [videoId]);
}
