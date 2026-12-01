import { beforeEach, expect, test } from '@jest/globals';

import { openMemoryDb } from '../../../jest/node-sqlite';
import type { Db } from '@/models/db';
import { enqueueDownload, listDownloads, requeueInterrupted } from '@/models/downloads';
import { migrate } from '@/models/migrations';
import type { RemoteSong } from '@/models/musika-api';
import { addSong } from '@/models/songs';

let db: Db;

beforeEach(async () => {
  ({ db } = openMemoryDb());
  await migrate(db);
});

const song = (videoId: string, title = 'Undertow'): RemoteSong => ({
  videoId,
  title,
  artist: 'Harbor Lights',
  album: null,
  durationMs: 198_000,
  artworkUrl: 'https://lh3.googleusercontent.com/art=w120',
});

test('queues songs in the order they were added', async () => {
  expect(await enqueueDownload(db, song('bbbbbbbbbbb', 'Salt Window'), 'high', 2)).toBe(true);
  expect(await enqueueDownload(db, song('aaaaaaaaaaa'), 'normal', 1)).toBe(true);

  expect(await listDownloads(db)).toEqual([
    { id: 2, song: song('aaaaaaaaaaa'), quality: 'normal', state: 'queued', error: null, etag: null, addedAt: 1 },
    { id: 1, song: song('bbbbbbbbbbb', 'Salt Window'), quality: 'high', state: 'queued', error: null, etag: null, addedAt: 2 },
  ]);
});

test('skips a song already queued', async () => {
  await enqueueDownload(db, song('aaaaaaaaaaa'), 'normal', 1);

  expect(await enqueueDownload(db, song('aaaaaaaaaaa'), 'high', 2)).toBe(false);
  expect(await listDownloads(db)).toHaveLength(1);
  expect((await listDownloads(db))[0].quality).toBe('normal');
});

test('skips a song already in the library', async () => {
  await addSong(db, {
    source: 'youtube',
    ytVideoId: 'aaaaaaaaaaa',
    quality: 'normal',
    title: 'Undertow',
    fileUri: 'file:///downloads/aaaaaaaaaaa.m4a',
  });

  expect(await enqueueDownload(db, song('aaaaaaaaaaa'), 'normal')).toBe(false);
  expect(await listDownloads(db)).toEqual([]);
});

test('puts downloads cut off by a closed app back in the queue', async () => {
  await enqueueDownload(db, song('aaaaaaaaaaa'), 'normal', 1);
  await enqueueDownload(db, song('bbbbbbbbbbb'), 'normal', 2);
  await db.runAsync(`UPDATE downloads SET state = 'running' WHERE yt_video_id = 'aaaaaaaaaaa'`, []);
  await db.runAsync(`UPDATE downloads SET state = 'paused' WHERE yt_video_id = 'bbbbbbbbbbb'`, []);

  await requeueInterrupted(db);

  expect((await listDownloads(db)).map((d) => d.state)).toEqual(['queued', 'paused']);
});
