import { inTransaction, type Db } from '@/models/db';
import { SONG_ROWS, type SongRow } from '@/models/songs';

export type Repeat = 'off' | 'all' | 'one';
export type QueueEntry = { songId: number; listPosition: number };
export type QueueSettings = { index: number; positionMs: number; shuffle: boolean; repeat: Repeat };
export type QueuedSong = SongRow & { listPosition: number };
export type SavedQueue = QueueSettings & { items: QueuedSong[] };

const INSERT_BATCH = 300;
const ITEM_AT = '(SELECT id FROM queue_items ORDER BY position LIMIT 1 OFFSET ?)';

export async function saveQueue(db: Db, { items, index, positionMs, shuffle, repeat }: QueueSettings & { items: QueueEntry[] }) {
  await inTransaction(db, async () => {
    await db.execAsync('DELETE FROM queue_state; DELETE FROM queue_items;');
    if (items.length === 0) return;

    for (let start = 0; start < items.length; start += INSERT_BATCH) {
      const batch = items.slice(start, start + INSERT_BATCH);
      await db.runAsync(
        `INSERT INTO queue_items (song_id, position, list_position) VALUES ${batch.map(() => '(?, ?, ?)').join(', ')}`,
        batch.flatMap((item, i) => [item.songId, start + i, item.listPosition]),
      );
    }
    await db.runAsync(
      `INSERT INTO queue_state (id, current_item_id, position_ms, shuffle, repeat) VALUES (1, ${ITEM_AT}, ?, ?, ?)`,
      [index, positionMs, shuffle ? 1 : 0, repeat],
    );
  });
}

type Order = 'position' | 'list_position';

async function valueAt(db: Db, order: Order, rank: number) {
  const row = await db.getFirstAsync<{ value: number }>(
    `SELECT ${order} AS value FROM queue_items ORDER BY ${order} LIMIT 1 OFFSET ?`,
    [rank],
  );
  return row?.value ?? null;
}

async function openGap(db: Db, order: Order, rank: number) {
  let value = await valueAt(db, order, rank);
  if (value === null) {
    const last = await db.getFirstAsync<{ value: number | null }>(`SELECT MAX(${order}) AS value FROM queue_items`, []);
    value = (last?.value ?? -1) + 1;
  }
  await db.runAsync(`UPDATE queue_items SET ${order} = ${order} + 1 WHERE ${order} >= ?`, [value]);
  return value;
}

async function moveIn(db: Db, order: Order, itemId: number, to: number) {
  const item = await db.getFirstAsync<{ value: number }>(`SELECT ${order} AS value FROM queue_items WHERE id = ?`, [itemId]);
  const target = await valueAt(db, order, to);
  if (!item || target === null || target === item.value) return;

  if (item.value < target) {
    await db.runAsync(`UPDATE queue_items SET ${order} = ${order} - 1 WHERE ${order} > ? AND ${order} <= ?`, [item.value, target]);
  } else {
    await db.runAsync(`UPDATE queue_items SET ${order} = ${order} + 1 WHERE ${order} >= ? AND ${order} < ?`, [target, item.value]);
  }
  await db.runAsync(`UPDATE queue_items SET ${order} = ? WHERE id = ?`, [target, itemId]);
}

const itemAt = async (db: Db, index: number) =>
  (await db.getFirstAsync<{ id: number }>('SELECT id FROM queue_items ORDER BY position LIMIT 1 OFFSET ?', [index]))?.id;

export async function insertQueueSong(db: Db, songId: number, index: number, listIndex: number) {
  await inTransaction(db, async () => {
    const position = await openGap(db, 'position', index);
    const listPosition = await openGap(db, 'list_position', listIndex);
    await db.runAsync('INSERT INTO queue_items (song_id, position, list_position) VALUES (?, ?, ?)', [
      songId,
      position,
      listPosition,
    ]);
  });
}

export async function moveQueueItem(db: Db, from: number, to: number) {
  await inTransaction(db, async () => {
    const id = await itemAt(db, from);
    if (id === undefined) return;
    const state = await db.getFirstAsync<{ shuffle: number }>('SELECT shuffle FROM queue_state', []);
    await moveIn(db, 'position', id, to);
    if (state?.shuffle === 0) await moveIn(db, 'list_position', id, to);
  });
}

export async function removeQueueItem(db: Db, index: number) {
  await db.runAsync(`DELETE FROM queue_items WHERE id = ${ITEM_AT}`, [index]);
}

export async function saveQueuePlace(db: Db, index: number, positionMs: number) {
  await db.runAsync(`UPDATE queue_state SET current_item_id = ${ITEM_AT}, position_ms = ?`, [index, positionMs]);
}

export async function saveRepeat(db: Db, repeat: Repeat) {
  await db.runAsync('UPDATE queue_state SET repeat = ?', [repeat]);
}

export async function loadQueue(db: Db): Promise<SavedQueue | null> {
  const state = await db.getFirstAsync<{ current_item_id: number | null; position_ms: number; shuffle: number; repeat: Repeat }>(
    'SELECT current_item_id, position_ms, shuffle, repeat FROM queue_state',
    [],
  );
  if (!state) return null;

  const rows = await db.getAllAsync<QueuedSong & { itemId: number }>(
    `SELECT r.*, q.id AS itemId, ROW_NUMBER() OVER (ORDER BY q.list_position) - 1 AS listPosition
     FROM queue_items q JOIN (${SONG_ROWS}) r ON r.id = q.song_id
     ORDER BY q.position`,
    [],
  );
  if (rows.length === 0) return null;

  const index = rows.findIndex((row) => row.itemId === state.current_item_id);
  return {
    items: rows.map(({ itemId: _, ...song }) => song),
    index: Math.max(index, 0),
    positionMs: index < 0 ? 0 : state.position_ms,
    shuffle: state.shuffle === 1,
    repeat: state.repeat,
  };
}
