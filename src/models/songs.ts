import { removeEmptyAlbumsAndArtists } from '@/models/albums';
import { findOrCreateArtist } from '@/models/artists';
import type { FileStamp } from '@/models/audio-files';
import { inTransaction, type Db } from '@/models/db';
import type { RemoteSong } from '@/models/musika-api';
import { sortKey, tidyName, type LibrarySort } from '@/models/sort-key';

type SongDetails = {
  title: string;
  fileUri: string;
  artistId?: number | null;
  albumId?: number | null;
  durationMs?: number | null;
  artworkPath?: string | null;
  addedAt?: number;
  stamp?: FileStamp;
};

export type NewSong =
  | (SongDetails & { source: 'youtube'; ytVideoId: string; quality: 'normal' | 'high' })
  | (SongDetails & { source: 'local'; scanPathId: number });

export type SongRow = {
  id: number;
  title: string;
  artistName: string | null;
  albumTitle: string | null;
  durationMs: number | null;
  artworkPath: string | null;
  fileUri: string;
};

const ORDER: Record<LibrarySort, string> = {
  name: 's.title_key, s.id',
  artist: 'a.name_key IS NULL, a.name_key, s.title_key, s.id',
  recentlyPlayed: 'p.last_played IS NULL, p.last_played DESC, s.title_key, s.id',
  recentlyAdded: 's.added_at DESC, s.id DESC',
};

export async function addSong(db: Db, song: NewSong): Promise<number> {
  const youtube = song.source === 'youtube';
  const { lastInsertRowId } = await db.runAsync(
    `INSERT INTO songs (title, title_key, artist_id, album_id, source, yt_video_id, file_uri,
       quality, duration_ms, artwork_path, scan_path_id, added_at, file_size, file_modified_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      song.title,
      sortKey(song.title),
      song.artistId ?? null,
      song.albumId ?? null,
      song.source,
      youtube ? song.ytVideoId : null,
      song.fileUri,
      youtube ? song.quality : null,
      song.durationMs ?? null,
      song.artworkPath ?? null,
      youtube ? null : song.scanPathId,
      song.addedAt ?? Date.now(),
      song.stamp?.size ?? null,
      song.stamp?.modifiedAt ?? null,
    ],
  );
  return lastInsertRowId;
}

export async function saveSongStamp(db: Db, id: number, stamp: FileStamp | undefined) {
  await db.runAsync('UPDATE songs SET file_size = ?, file_modified_at = ? WHERE id = ?', [
    stamp?.size ?? null,
    stamp?.modifiedAt ?? null,
    id,
  ]);
}

export type SongTags = { title: string; artistId: number | null; albumId: number | null; artworkPath?: string | null };

export async function updateSongTags(db: Db, id: number, tags: SongTags): Promise<boolean> {
  const keep = tags.artworkPath === undefined ? 1 : 0;
  const art = tags.artworkPath ?? null;
  const { changes } = await db.runAsync(
    `UPDATE songs SET title = ?, title_key = ?, artist_id = ?, album_id = ?, artwork_path = IIF(?, artwork_path, ?)
     WHERE id = ? AND (title IS NOT ? OR artist_id IS NOT ? OR album_id IS NOT ? OR (NOT ? AND artwork_path IS NOT ?))`,
    [tags.title, sortKey(tags.title), tags.artistId, tags.albumId, keep, art, id, tags.title, tags.artistId, tags.albumId, keep, art],
  );
  return changes > 0;
}

export async function renameSong(db: Db, id: number, title: string, artist: string) {
  await inTransaction(db, async () => {
    const artistId = await findOrCreateArtist(db, artist);
    await db.runAsync('UPDATE songs SET title = ?, title_key = ?, artist_id = ? WHERE id = ?', [
      tidyName(title),
      sortKey(title),
      artistId,
      id,
    ]);
    await removeEmptyAlbumsAndArtists(db);
  });
}

export async function songVideoId(db: Db, songId: number): Promise<string | null> {
  const row = await db.getFirstAsync<{ videoId: string | null }>('SELECT yt_video_id AS videoId FROM songs WHERE id = ?', [songId]);
  return row?.videoId ?? null;
}

export const SONG_ROWS = `
  SELECT s.id, s.title, a.name AS artistName, al.title AS albumTitle,
    s.duration_ms AS durationMs, s.artwork_path AS artworkPath, s.file_uri AS fileUri
  FROM songs s
  LEFT JOIN artists a ON a.id = s.artist_id
  LEFT JOIN albums al ON al.id = s.album_id`;

export async function listSongs(db: Db, sort: LibrarySort): Promise<SongRow[]> {
  return db.getAllAsync<SongRow>(
    `${SONG_ROWS}
     LEFT JOIN (
       SELECT song_id, MAX(played_at) AS last_played FROM plays WHERE song_id IS NOT NULL GROUP BY song_id
     ) p ON p.song_id = s.id
     ORDER BY ${ORDER[sort]}`,
    [],
  );
}

type LibraryMatch = Pick<RemoteSong, 'videoId' | 'title' | 'artist'>;

export async function librarySongIds(db: Db, songs: readonly LibraryMatch[]): Promise<Map<string, number>> {
  if (songs.length === 0) return new Map();
  const rows = await db.getAllAsync<{ videoId: string; songId: number }>(
    `WITH r(id, title_key, artist_key) AS (VALUES ${songs.map(() => '(?, ?, ?)').join(', ')})
     SELECT r.id AS videoId,
       COALESCE(
         (SELECT MIN(s.id) FROM songs s WHERE s.yt_video_id = r.id),
         (SELECT MIN(s.id) FROM songs s JOIN artists a ON a.id = s.artist_id WHERE s.title_key = r.title_key AND a.name_key = r.artist_key)
       ) AS songId
     FROM r
     WHERE songId IS NOT NULL`,
    songs.flatMap((song) => [song.videoId, sortKey(song.title), song.artist ? sortKey(song.artist) : null]),
  );
  return new Map(rows.map((row) => [row.videoId, row.songId]));
}

export async function songsInLibrary(db: Db, songs: readonly LibraryMatch[]): Promise<Set<string>> {
  return new Set((await librarySongIds(db, songs)).keys());
}

const LIBRARY_SEARCH_LIMIT = 100;
const likePattern = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export async function searchLibrarySongs(db: Db, query: string): Promise<SongRow[]> {
  const text = query.trim();
  if (!text) return [];
  const pattern = likePattern(text);
  return db.getAllAsync<SongRow>(
    `${SONG_ROWS}
     WHERE s.title LIKE ? ESCAPE '\\' OR a.name LIKE ? ESCAPE '\\' OR al.title LIKE ? ESCAPE '\\'
     ORDER BY s.title_key, s.id
     LIMIT ${LIBRARY_SEARCH_LIMIT}`,
    [pattern, pattern, pattern],
  );
}
