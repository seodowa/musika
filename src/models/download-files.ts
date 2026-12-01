import { Directory, File, Paths } from 'expo-file-system';

import { findOrCreateAlbum, removeEmptyAlbumsAndArtists } from '@/models/albums';
import { findOrCreateArtist } from '@/models/artists';
import { saveArtwork } from '@/models/artwork-files';
import type { Cover } from '@/models/audio-tags';
import { inTransaction, type Db } from '@/models/db';
import { removeDownload, type Download } from '@/models/downloads';
import type { Quality } from '@/models/musika-api';
import { addSong } from '@/models/songs';

const EXTENSIONS: Record<Quality, string> = { normal: 'm4a', high: 'opus' };
const MAX_ARTWORK_BYTES = 5 * 1024 * 1024;

const downloadsFolder = () => new Directory(Paths.document, 'downloads');

export function partialFile(videoId: string) {
  const folder = downloadsFolder();
  folder.create({ intermediates: true, idempotent: true });
  return new File(folder, `${videoId}.part`);
}

export const songFile = (videoId: string, quality: Quality) =>
  new File(downloadsFolder(), `${videoId}.${EXTENSIONS[quality]}`);

async function fetchArtwork(url: string): Promise<Cover | undefined> {
  const response = await fetch(url);
  const format = (response.headers.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase();
  const length = Number(response.headers.get('Content-Length'));
  if (!response.ok || !format.startsWith('image/') || !(length > 0 && length <= MAX_ARTWORK_BYTES)) return undefined;
  const data = new Uint8Array(await response.arrayBuffer());
  return data.length <= MAX_ARTWORK_BYTES ? { format, data } : undefined;
}

export async function saveDownloadedSong(db: Db, download: Download, partial: File, now = Date.now()): Promise<number> {
  const { song, quality } = download;
  const target = songFile(song.videoId, quality);
  if (target.exists) target.delete();
  await partial.move(target);
  try {
    return await inTransaction(db, async () => {
      const artistId = await findOrCreateArtist(db, song.artist);
      const albumId = await findOrCreateAlbum(db, song.album);
      const id = await addSong(db, {
        source: 'youtube',
        ytVideoId: song.videoId,
        quality,
        title: song.title,
        fileUri: target.uri,
        artistId,
        albumId,
        durationMs: song.durationMs,
        addedAt: now,
        stamp: { size: target.size, modifiedAt: now },
      });
      await removeDownload(db, download.id);
      return id;
    });
  } catch (error) {
    await target.move(partialFile(song.videoId)).catch(() => {});
    throw error;
  }
}

export async function addOnlineArtwork(db: Db, songId: number, url: string) {
  const artworkPath = await saveArtwork(await fetchArtwork(url));
  if (!artworkPath) return;
  await db.runAsync('UPDATE songs SET artwork_path = ? WHERE id = ?', [artworkPath, songId]);
  await db.runAsync(
    'UPDATE albums SET artwork_path = ? WHERE artwork_path IS NULL AND id = (SELECT album_id FROM songs WHERE id = ?)',
    [artworkPath, songId],
  );
}

export type DownloadedSong = { id: number; title: string; artist: string | null; artworkPath: string | null; bytes: number };

export async function listDownloadedSongs(db: Db): Promise<DownloadedSong[]> {
  const rows = await db.getAllAsync<Omit<DownloadedSong, 'bytes'> & { fileUri: string; fileSize: number | null }>(
    `SELECT s.id, s.title, a.name AS artist, s.artwork_path AS artworkPath, s.file_uri AS fileUri, s.file_size AS fileSize
     FROM songs s LEFT JOIN artists a ON a.id = s.artist_id
     WHERE s.source = 'youtube'
     ORDER BY s.added_at DESC, s.id DESC`,
    [],
  );
  return rows.map(({ fileUri, fileSize, ...song }) => {
    const file = new File(fileUri);
    return { ...song, bytes: fileSize ?? (file.exists ? file.size : 0) };
  });
}

export async function removeDownloadedSong(db: Db, id: number) {
  const row = await db.getFirstAsync<{ fileUri: string }>(
    `SELECT file_uri AS fileUri FROM songs WHERE id = ? AND source = 'youtube'`,
    [id],
  );
  if (!row) return;
  await inTransaction(db, async () => {
    await db.runAsync('DELETE FROM songs WHERE id = ?', [id]);
    await removeEmptyAlbumsAndArtists(db);
  });
  try {
    const file = new File(row.fileUri);
    if (file.exists) file.delete();
  } catch {
    // shortcut: a file that can't be deleted stays on disk, unused; it has no row, so nothing plays it.
  }
}
