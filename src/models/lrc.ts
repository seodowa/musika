import { File } from 'expo-file-system';

import type { Lyrics } from '@/models/audio-tags';

const TIMESTAMP = /\[(\d+):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const TAG_LINE = /^\[[a-z]+:.*\]$/i;

export function parseLrc(text: string): Lyrics | undefined {
  const timed: { text: string; at: number }[] = [];
  const plain: string[] = [];
  for (const raw of text.replace(/^﻿/, '').split(/\r\n|\r|\n/)) {
    const line = raw.trim();
    const stamps = [...line.matchAll(TIMESTAMP)];
    if (stamps.length === 0) {
      if (!TAG_LINE.test(line)) plain.push(line);
      continue;
    }
    const words = line.replace(TIMESTAMP, '').trim();
    for (const [, minutes, seconds, fraction = '0'] of stamps) {
      const at = Number(minutes) * 60 + Number(seconds) + Number(fraction.padEnd(3, '0')) / 1000;
      timed.push({ text: words, at });
    }
  }
  if (timed.length > 0) return { synced: true, lines: timed.sort((a, b) => a.at - b.at) };
  const lines = plain.join('\n').trim();
  return lines ? { synced: false, lines: lines.split('\n').map((line) => ({ text: line, at: null })) } : undefined;
}

export function lrcUrisFor(audioUri: string): string[] {
  const dot = audioUri.lastIndexOf('.');
  const folderEnd = Math.max(audioUri.lastIndexOf('/'), audioUri.toLowerCase().lastIndexOf('%2f'));
  if (dot <= folderEnd) return [];
  const base = audioUri.slice(0, dot);
  return [`${base}.lrc`, `${base}.LRC`];
}

export async function readLrcFor(audioUri: string): Promise<Lyrics | undefined> {
  for (const uri of lrcUrisFor(audioUri)) {
    try {
      const file = new File(uri);
      if (file.exists) return parseLrc(await file.text());
    } catch {}
  }
  return undefined;
}
