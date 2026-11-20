import { DatabaseSync } from 'node:sqlite';

import type { Db } from '@/models/migrations';

export function openMemoryDb() {
  const raw = new DatabaseSync(':memory:');
  const db: Db = {
    async execAsync(sql) {
      raw.exec(sql);
    },
    async getFirstAsync<T>(sql: string) {
      return (raw.prepare(sql).get() ?? null) as T | null;
    },
  };
  return { db, raw };
}
