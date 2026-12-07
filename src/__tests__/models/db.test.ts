import { expect, test } from '@jest/globals';

import { openMemoryDb } from '../../../jest/node-sqlite';
import { inTransaction, type Db } from '@/models/db';

test('transactions started at the same time run one after the other and both save', async () => {
  const { db, raw } = openMemoryDb();
  raw.exec('CREATE TABLE t (n INTEGER)');
  const insert = (n: number) =>
    inTransaction(db, async () => {
      await db.runAsync('INSERT INTO t (n) VALUES (?)', [n]);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

  await Promise.all([insert(1), insert(2)]);

  expect(raw.prepare('SELECT n FROM t ORDER BY n').all()).toEqual([{ n: 1 }, { n: 2 }]);
});

test('a failed transaction does not block the next one', async () => {
  const { db, raw } = openMemoryDb();
  raw.exec('CREATE TABLE t (n INTEGER)');

  const failed = inTransaction(db, async () => {
    await db.runAsync('INSERT INTO t (n) VALUES (?)', [1]);
    throw new Error('nope');
  });
  const next = inTransaction(db, () => db.runAsync('INSERT INTO t (n) VALUES (?)', [2]));

  await expect(failed).rejects.toThrow('nope');
  await next;
  expect(raw.prepare('SELECT n FROM t').all()).toEqual([{ n: 2 }]);
});

test('a failed rollback still reports the original error', async () => {
  const db = {
    execAsync: async (sql: string) => {
      if (sql === 'ROLLBACK;') throw new Error('cannot rollback - no transaction is active');
    },
  } as Db;

  await expect(
    inTransaction(db, async () => {
      throw new Error('migration failed');
    }),
  ).rejects.toThrow('migration failed');
});
