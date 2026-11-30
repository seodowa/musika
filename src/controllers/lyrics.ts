import { useEffect, useState } from 'react';

import { readTags, type AudioTags, type LyricLine, type Lyrics } from '@/models/audio-tags';
import { readLrcFor } from '@/models/lrc';

export type LyricsState = { status: 'off' } | { status: 'loading' } | { status: 'none' } | { status: 'ready'; lyrics: Lyrics };

export function currentLine(lines: LyricLine[], position: number): number {
  let found = -1;
  lines.forEach((line, index) => {
    if (line.at !== null && line.at <= position) found = index;
  });
  return found;
}

async function loadLyrics(fileUri: string): Promise<Lyrics | null> {
  const [{ lyrics: embedded }, fromLrc] = await Promise.all([readTags(fileUri, { cover: false }).catch(() => ({}) as AudioTags), readLrcFor(fileUri)]);
  if (embedded?.synced) return embedded;
  return fromLrc ?? embedded ?? null;
}

export function useLyrics(fileUri: string | null): LyricsState {
  const [loaded, setLoaded] = useState<{ uri: string; lyrics: Lyrics | null } | null>(null);

  useEffect(() => {
    if (!fileUri) return;
    let current = true;
    loadLyrics(fileUri).then((lyrics) => {
      if (current) setLoaded({ uri: fileUri, lyrics });
    });
    return () => {
      current = false;
    };
  }, [fileUri]);

  if (!fileUri) return { status: 'off' };
  if (loaded?.uri !== fileUri) return { status: 'loading' };
  return loaded.lyrics ? { status: 'ready', lyrics: loaded.lyrics } : { status: 'none' };
}
