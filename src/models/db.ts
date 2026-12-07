export type BindValue = string | number | null;

export type Db = {
  execAsync(sql: string): Promise<void>;
  getFirstAsync<T>(sql: string, params: BindValue[]): Promise<T | null>;
  getAllAsync<T>(sql: string, params: BindValue[]): Promise<T[]>;
  runAsync(sql: string, params: BindValue[]): Promise<{ lastInsertRowId: number; changes: number }>;
};

const lastTransaction = new WeakMap<Db, Promise<unknown>>();

export function inTransaction<T>(db: Db, work: () => Promise<T>): Promise<T> {
  const run = (lastTransaction.get(db) ?? Promise.resolve()).then(async () => {
    await db.execAsync('BEGIN;');
    try {
      const result = await work();
      await db.execAsync('COMMIT;');
      return result;
    } catch (error) {
      await db.execAsync('ROLLBACK;').catch(() => {});
      throw error;
    }
  });
  lastTransaction.set(
    db,
    run.catch(() => {}),
  );
  return run;
}
