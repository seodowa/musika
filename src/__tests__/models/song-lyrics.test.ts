import { beforeEach, expect, test } from '@jest/globals';

import { openMemoryDb } from '../../../jest/node-sqlite';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';
import { loadSongLyrics, saveSongLyrics } from '@/models/song-lyrics';
import { addSong } from '@/models/songs';

let db: Db;
let songId: number;

beforeEach(async () => {
  ({ db } = openMemoryDb());
  await migrate(db);
  songId = await addSong(db, {
    source: 'youtube',
    ytVideoId: 'aaaaaaaaaa1',
    quality: 'normal',
    title: 'Undertow',
    fileUri: 'file:///docs/downloads/aaaaaaaaaa1.m4a',
  });
});

test('a song has no saved lyrics until some are saved', async () => {
  expect(await loadSongLyrics(db, songId)).toBeNull();

  await saveSongLyrics(db, songId, { text: 'Line one\nLine two', source: 'Source: Musixmatch' });

  expect(await loadSongLyrics(db, songId)).toEqual({ text: 'Line one\nLine two', source: 'Source: Musixmatch' });
});

test('saving again replaces the lyrics', async () => {
  await saveSongLyrics(db, songId, { text: 'Old', source: 'Source: Musixmatch' });
  await saveSongLyrics(db, songId, { text: 'New', source: null });

  expect(await loadSongLyrics(db, songId)).toEqual({ text: 'New', source: null });
});
