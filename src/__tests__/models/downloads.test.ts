import { beforeEach, expect, test } from '@jest/globals';

import { openMemoryDb } from '../../../jest/node-sqlite';
import type { Db } from '@/models/db';
import {
  claimDownload,
  enqueueDownload,
  listDownloads,
  loadDownloadPrefs,
  pauseQueued,
  removeDownload,
  removeIdleDownload,
  requeueInterrupted,
  requeueTransientFailures,
  saveDownloadPrefs,
  setDownloadState,
} from '@/models/downloads';
import { migrate } from '@/models/migrations';
import type { RemoteSong } from '@/models/musika-api';
import { saveYoutubePlaylist } from '@/models/playlists';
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

test('download preferences start at Normal with Wi-Fi only off, and save', async () => {
  expect(await loadDownloadPrefs(db)).toEqual({ quality: 'normal', wifiOnly: false });

  await saveDownloadPrefs(db, { quality: 'high', wifiOnly: true });

  expect(await loadDownloadPrefs(db)).toEqual({ quality: 'high', wifiOnly: true });
});

test('failures that may pass on their own go back in the queue; the rest stay failed', async () => {
  await enqueueDownload(db, song('aaaaaaaaaaa'), 'normal', 1);
  await enqueueDownload(db, song('bbbbbbbbbbb'), 'normal', 2);
  await enqueueDownload(db, song('ccccccccccc'), 'normal', 3);
  const [offline, unauthorized, paused] = await listDownloads(db);
  await setDownloadState(db, offline.id, 'failed', 'offline');
  await setDownloadState(db, unauthorized.id, 'failed', 'unauthorized');
  await setDownloadState(db, paused.id, 'paused');

  await requeueTransientFailures(db);

  expect((await listDownloads(db)).map((d) => [d.state, d.error])).toEqual([
    ['queued', null],
    ['failed', 'unauthorized'],
    ['paused', null],
  ]);
});

test('a download is claimed only while queued', async () => {
  await enqueueDownload(db, song('aaaaaaaaaaa'), 'normal', 1);
  const [{ id }] = await listDownloads(db);

  expect(await claimDownload(db, id)).toBe(true);
  expect(await claimDownload(db, id)).toBe(false);
  expect((await listDownloads(db))[0].state).toBe('running');
});

test('only a queued download can be paused this way', async () => {
  await enqueueDownload(db, song('aaaaaaaaaaa'), 'normal', 1);
  await enqueueDownload(db, song('bbbbbbbbbbb'), 'normal', 2);
  const [queuedRow, runningRow] = await listDownloads(db);
  await claimDownload(db, runningRow.id);

  await pauseQueued(db, queuedRow.id);
  await pauseQueued(db, runningRow.id);

  expect((await listDownloads(db)).map((d) => d.state)).toEqual(['paused', 'running']);
});

test('a download is removed only when it is not running', async () => {
  await enqueueDownload(db, song('aaaaaaaaaaa'), 'normal', 1);
  await enqueueDownload(db, song('bbbbbbbbbbb'), 'normal', 2);
  const [idle, running] = await listDownloads(db);
  await claimDownload(db, running.id);

  expect(await removeIdleDownload(db, idle.id)).toBe('aaaaaaaaaaa');
  expect(await removeIdleDownload(db, running.id)).toBeNull();
  expect((await listDownloads(db)).map((d) => d.song.videoId)).toEqual(['bbbbbbbbbbb']);
});

test('cancelling a download clears its pending playlist tracks', async () => {
  const song = { videoId: 'aaaaaaaaaaa', title: 'A', artist: null, album: null, durationMs: null, artworkUrl: null };
  await enqueueDownload(db, song, 'normal', 1);
  await saveYoutubePlaylist(db, { id: 'PLabc', name: 'P' }, [song, { ...song, videoId: 'bbbbbbbbbbb' }]);
  const [download] = await listDownloads(db);

  await removeIdleDownload(db, download.id);

  expect(await db.getAllAsync('SELECT yt_video_id AS videoId FROM playlist_pending', [])).toEqual([{ videoId: 'bbbbbbbbbbb' }]);
});

test('removing a running download clears its pending playlist tracks', async () => {
  const song = { videoId: 'aaaaaaaaaaa', title: 'A', artist: null, album: null, durationMs: null, artworkUrl: null };
  await enqueueDownload(db, song, 'normal', 1);
  await saveYoutubePlaylist(db, { id: 'PLabc', name: 'P' }, [song]);
  const [download] = await listDownloads(db);
  await claimDownload(db, download.id);

  await removeDownload(db, download.id);

  expect(await db.getAllAsync('SELECT yt_video_id FROM playlist_pending', [])).toEqual([]);
});
