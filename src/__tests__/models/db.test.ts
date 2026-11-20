import { expect, test } from '@jest/globals';

import { inTransaction, type Db } from '@/models/db';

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
