import { beforeEach, describe, expect, test } from '@jest/globals';

import { openMemoryDb } from '../../../jest/node-sqlite';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';
import { insertQueueSong, loadQueue, moveQueueItem, removeQueueItem, saveQueue, saveQueuePlace, saveRepeat } from '@/models/queue';
import { addSong } from '@/models/songs';

let db: Db;
let raw: ReturnType<typeof openMemoryDb>['raw'];
let scanPathId: number;

beforeEach(async () => {
  ({ db, raw } = openMemoryDb());
  await migrate(db);
  scanPathId = Number(raw.prepare("INSERT INTO scan_paths (uri, added_at) VALUES ('content://music', 1)").run().lastInsertRowid);
});

const song = (title: string) => addSong(db, { source: 'local', title, fileUri: `content://music/${title}.mp3`, scanPathId, addedAt: 1 });

const settings = { index: 0, positionMs: 0, shuffle: false, repeat: 'off' as const };

const titles = async () => (await loadQueue(db))?.items.map((item) => item.title);

test('nothing saved loads as no queue', async () => {
  expect(await loadQueue(db)).toBeNull();
});

test('loads the songs in play order with their list positions and the saved settings', async () => {
  const [a, b, c] = [await song('Afterglow'), await song('Bloom'), await song('Coast')];

  await saveQueue(db, {
    items: [
      { songId: c, listPosition: 2 },
      { songId: a, listPosition: 0 },
      { songId: b, listPosition: 1 },
    ],
    index: 1,
    positionMs: 84000,
    shuffle: true,
    repeat: 'all',
  });

  const saved = await loadQueue(db);
  expect(saved?.items.map((item) => [item.title, item.listPosition])).toEqual([
    ['Coast', 2],
    ['Afterglow', 0],
    ['Bloom', 1],
  ]);
  expect(saved?.items[0]).toMatchObject({ id: c, fileUri: 'content://music/Coast.mp3' });
  expect(saved).toMatchObject({ index: 1, positionMs: 84000, shuffle: true, repeat: 'all' });
});

test('a song can be queued twice', async () => {
  const a = await song('Afterglow');

  await saveQueue(db, {
    ...settings,
    items: [
      { songId: a, listPosition: 0 },
      { songId: a, listPosition: 1 },
    ],
  });

  expect(await titles()).toEqual(['Afterglow', 'Afterglow']);
});

test('saving again replaces the old queue', async () => {
  const [a, b] = [await song('Afterglow'), await song('Bloom')];
  await saveQueue(db, { ...settings, items: [{ songId: a, listPosition: 0 }] });

  await saveQueue(db, { ...settings, items: [{ songId: b, listPosition: 0 }] });

  expect(await titles()).toEqual(['Bloom']);
});

test('saving an empty queue clears it', async () => {
  const a = await song('Afterglow');
  await saveQueue(db, { ...settings, items: [{ songId: a, listPosition: 0 }] });

  await saveQueue(db, { ...settings, items: [] });

  expect(await loadQueue(db)).toBeNull();
  expect(raw.prepare('SELECT count(*) AS n FROM queue_state').get()).toEqual({ n: 0 });
});

test('keeps every song of a long queue in order', async () => {
  const a = await song('Afterglow');
  const items = Array.from({ length: 1200 }, (_, i) => ({ songId: a, listPosition: 1199 - i }));

  await saveQueue(db, { ...settings, items });

  const saved = await loadQueue(db);
  expect(saved?.items).toHaveLength(1200);
  expect(saved?.items.map((item) => item.listPosition)).toEqual(items.map((item) => item.listPosition));
});

test('saveQueuePlace moves the current song and position without touching the queue', async () => {
  const [a, b] = [await song('Afterglow'), await song('Bloom')];
  await saveQueue(db, {
    ...settings,
    items: [
      { songId: a, listPosition: 0 },
      { songId: b, listPosition: 1 },
    ],
  });

  await saveQueuePlace(db, 1, 30500);

  expect(await loadQueue(db)).toMatchObject({ index: 1, positionMs: 30500 });
  expect(await titles()).toEqual(['Afterglow', 'Bloom']);
});

test('saveRepeat changes only the repeat mode', async () => {
  const a = await song('Afterglow');
  await saveQueue(db, { ...settings, items: [{ songId: a, listPosition: 0 }], positionMs: 1000 });

  await saveRepeat(db, 'one');

  expect(await loadQueue(db)).toMatchObject({ repeat: 'one', positionMs: 1000 });
});

describe('a deleted song', () => {
  test('leaves the queue, and the current song stays current', async () => {
    const [a, b, c] = [await song('Afterglow'), await song('Bloom'), await song('Coast')];
    await saveQueue(db, {
      ...settings,
      items: [a, b, c].map((songId, i) => ({ songId, listPosition: i })),
      index: 2,
      positionMs: 5000,
    });

    raw.prepare('DELETE FROM songs WHERE id = ?').run(a);

    expect(await loadQueue(db)).toMatchObject({ index: 1, positionMs: 5000 });
    expect(await titles()).toEqual(['Bloom', 'Coast']);
  });

  test('that was current starts the queue from the top', async () => {
    const [a, b] = [await song('Afterglow'), await song('Bloom')];
    await saveQueue(db, {
      ...settings,
      items: [a, b].map((songId, i) => ({ songId, listPosition: i })),
      index: 1,
      positionMs: 5000,
    });

    raw.prepare('DELETE FROM songs WHERE id = ?').run(b);

    expect(await loadQueue(db)).toMatchObject({ index: 0, positionMs: 0 });
  });

  test('leaves list positions that count from 0 with no gap', async () => {
    const [a, b, c] = [await song('Afterglow'), await song('Bloom'), await song('Coast')];
    await saveQueue(db, { ...settings, items: [a, b, c].map((songId, i) => ({ songId, listPosition: i })) });

    raw.prepare('DELETE FROM songs WHERE id = ?').run(a);

    expect((await loadQueue(db))?.items.map((item) => item.listPosition)).toEqual([0, 1]);
  });

  test('that was the whole queue leaves no queue', async () => {
    const a = await song('Afterglow');
    await saveQueue(db, { ...settings, items: [{ songId: a, listPosition: 0 }] });

    raw.prepare('DELETE FROM songs WHERE id = ?').run(a);

    expect(await loadQueue(db)).toBeNull();
  });
});

describe('editing', () => {
  let ids: number[];

  const queueOf = async (shuffle: boolean, index = 0) => {
    ids = [await song('Afterglow'), await song('Bloom'), await song('Coast'), await song('Dusk')];
    await saveQueue(db, { ...settings, shuffle, index, items: ids.map((songId, i) => ({ songId, listPosition: i })) });
  };
  const order = async () => {
    const saved = await loadQueue(db);
    const items = saved?.items ?? [];
    return {
      play: items.map((item) => item.title[0]).join(''),
      list: [...items]
        .sort((x, y) => x.listPosition - y.listPosition)
        .map((item) => item.title[0])
        .join(''),
      current: items[saved?.index ?? 0]?.title[0],
    };
  };

  test('insertQueueSong puts a song at a place in the play order and in the list order', async () => {
    await queueOf(true);
    const e = await song('Echo');

    await insertQueueSong(db, e, 1, 3);

    expect(await order()).toMatchObject({ play: 'AEBCD', list: 'ABCED' });
  });

  test('insertQueueSong at the end appends', async () => {
    await queueOf(false);
    const e = await song('Echo');

    await insertQueueSong(db, e, 4, 4);

    expect(await order()).toMatchObject({ play: 'ABCDE', list: 'ABCDE' });
  });

  test('inserting before the current song keeps it current', async () => {
    await queueOf(false, 2);

    await insertQueueSong(db, await song('Echo'), 0, 0);

    expect(await order()).toMatchObject({ play: 'EABCD', current: 'C' });
  });

  test('with shuffle off, moving a song moves it in both orders', async () => {
    await queueOf(false, 1);

    await moveQueueItem(db, 3, 1);
    expect(await order()).toEqual({ play: 'ADBC', list: 'ADBC', current: 'B' });

    await moveQueueItem(db, 0, 2);
    expect(await order()).toEqual({ play: 'DBAC', list: 'DBAC', current: 'B' });
  });

  test('with shuffle on, moving a song changes only the play order', async () => {
    await queueOf(true);

    await moveQueueItem(db, 0, 3);

    expect(await order()).toMatchObject({ play: 'BCDA', list: 'ABCD' });
  });

  test('moving works around the gap a deleted song leaves', async () => {
    await queueOf(false);
    raw.prepare('DELETE FROM songs WHERE id = ?').run(ids[1]);

    await moveQueueItem(db, 2, 0);

    expect(await order()).toMatchObject({ play: 'DAC', list: 'DAC' });
  });

  test('removeQueueItem takes out only the song at that place', async () => {
    await queueOf(false);

    await removeQueueItem(db, 2);

    expect(await order()).toMatchObject({ play: 'ABD', list: 'ABD' });
  });
});
