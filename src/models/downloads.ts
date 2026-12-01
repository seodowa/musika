import type { Db } from '@/models/db';
import type { ApiError, Quality, RemoteSong } from '@/models/musika-api';

export type DownloadState = 'queued' | 'running' | 'paused' | 'failed';

export type DownloadError = ApiError | 'storage';

export type Download = {
  id: number;
  song: RemoteSong;
  quality: Quality;
  state: DownloadState;
  error: DownloadError | null;
  etag: string | null;
  addedAt: number;
};

type DownloadRow = {
  id: number;
  videoId: string;
  title: string;
  artist: string | null;
  album: string | null;
  durationMs: number | null;
  artworkUrl: string | null;
  quality: Quality;
  state: DownloadState;
  error: DownloadError | null;
  etag: string | null;
  addedAt: number;
};

export async function enqueueDownload(db: Db, song: RemoteSong, quality: Quality, now = Date.now()): Promise<boolean> {
  const { changes } = await db.runAsync(
    `INSERT INTO downloads (yt_video_id, title, artist, album, duration_ms, artwork_url, quality, state, added_at)
     SELECT ?, ?, ?, ?, ?, ?, ?, 'queued', ?
     WHERE NOT EXISTS (SELECT 1 FROM songs WHERE yt_video_id = ?)
     ON CONFLICT (yt_video_id) DO NOTHING`,
    [song.videoId, song.title, song.artist, song.album, song.durationMs, song.artworkUrl, quality, now, song.videoId],
  );
  return changes > 0;
}

export async function listDownloads(db: Db): Promise<Download[]> {
  const rows = await db.getAllAsync<DownloadRow>(
    `SELECT id, yt_video_id AS videoId, title, artist, album, duration_ms AS durationMs, artwork_url AS artworkUrl,
       quality, state, error, etag, added_at AS addedAt
     FROM downloads ORDER BY added_at, id`,
    [],
  );
  return rows.map(({ videoId, title, artist, album, durationMs, artworkUrl, ...rest }) => ({
    ...rest,
    song: { videoId, title, artist, album, durationMs, artworkUrl },
  }));
}

export async function requeueInterrupted(db: Db) {
  await db.runAsync(`UPDATE downloads SET state = 'queued' WHERE state = 'running'`, []);
}

export async function setDownloadState(db: Db, id: number, state: DownloadState, error: DownloadError | null = null) {
  await db.runAsync('UPDATE downloads SET state = ?, error = ? WHERE id = ?', [state, error, id]);
}

export async function removeDownload(db: Db, id: number) {
  await db.runAsync('DELETE FROM downloads WHERE id = ?', [id]);
}
