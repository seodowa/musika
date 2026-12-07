import type { Lyrics } from '@/models/audio-tags';
import type { Db } from '@/models/db';

export type SavedLyrics = { text: string; source: string | null };

export const plainLyrics = (text: string): Lyrics => ({
  synced: false,
  lines: text
    .trim()
    .split(/\r\n|\r|\n/)
    .map((line) => ({ text: line.trim(), at: null })),
});

export async function saveSongLyrics(db: Db, songId: number, lyrics: SavedLyrics) {
  await db.runAsync(
    `INSERT INTO song_lyrics (song_id, text, source) VALUES (?, ?, ?)
     ON CONFLICT (song_id) DO UPDATE SET text = excluded.text, source = excluded.source`,
    [songId, lyrics.text, lyrics.source],
  );
}

export async function loadSongLyrics(db: Db, songId: number): Promise<SavedLyrics | null> {
  return db.getFirstAsync<SavedLyrics>('SELECT text, source FROM song_lyrics WHERE song_id = ?', [songId]);
}
