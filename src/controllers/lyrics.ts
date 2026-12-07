import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';

import { readTags, type AudioTags, type LyricLine, type Lyrics } from '@/models/audio-tags';
import type { Db } from '@/models/db';
import { readLrcFor } from '@/models/lrc';
import { songLyrics } from '@/models/musika-api';
import { loadServerSettings } from '@/models/server-settings';
import { loadSongLyrics, plainLyrics, saveSongLyrics, type SavedLyrics } from '@/models/song-lyrics';
import { songVideoId } from '@/models/songs';

export type LyricsState =
  | { status: 'off' }
  | { status: 'loading' }
  | { status: 'none' }
  | { status: 'unavailable' }
  | { status: 'ready'; lyrics: Lyrics; source?: string };

type Loaded = Exclude<LyricsState, { status: 'off' } | { status: 'loading' }>;
type LyricsSong = { id: number; fileUri: string };

export function currentLine(lines: LyricLine[], position: number): number {
  let found = -1;
  lines.forEach((line, index) => {
    if (line.at !== null && line.at <= position) found = index;
  });
  return found;
}

async function fileLyrics(fileUri: string): Promise<Lyrics | null> {
  const [{ lyrics: embedded }, fromLrc] = await Promise.all([
    readTags(fileUri, { cover: false }).catch(() => ({}) as AudioTags),
    readLrcFor(fileUri),
  ]);
  if (embedded?.synced) return embedded;
  return fromLrc ?? embedded ?? null;
}

const online = ({ text, source }: SavedLyrics): Loaded => ({ status: 'ready', lyrics: plainLyrics(text), ...(source ? { source } : {}) });

async function loadLyrics(db: Db, song: LyricsSong): Promise<Loaded> {
  const lyrics = await fileLyrics(song.fileUri);
  if (lyrics) return { status: 'ready', lyrics };
  const saved = await loadSongLyrics(db, song.id);
  if (saved) return online(saved);
  const videoId = await songVideoId(db, song.id);
  if (!videoId) return { status: 'none' };
  const settings = await loadServerSettings().catch(() => null);
  if (!settings) return { status: 'unavailable' };
  const result = await songLyrics(settings, videoId);
  if (!result.ok) return { status: 'unavailable' };
  if (!result.value) return { status: 'none' };
  await saveSongLyrics(db, song.id, result.value).catch(() => {});
  return online(result.value);
}

export function useLyrics(song: LyricsSong | null): LyricsState {
  const db = useSQLiteContext();
  const [loaded, setLoaded] = useState<{ key: string; state: Loaded } | null>(null);
  const key = song ? `${song.id}:${song.fileUri}` : null;

  useEffect(() => {
    if (!song || !key) return;
    let current = true;
    loadLyrics(db, song)
      .catch((): Loaded => ({ status: 'unavailable' }))
      .then((state) => {
        if (current) setLoaded({ key, state });
      });
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key stands for the song
  }, [db, key]);

  if (!key) return { status: 'off' };
  if (loaded?.key !== key) return { status: 'loading' };
  return loaded.state;
}
