export type BindValue = string | number | null;

export type Db = {
  execAsync(sql: string): Promise<void>;
  getFirstAsync<T>(sql: string, params: BindValue[]): Promise<T | null>;
  getAllAsync<T>(sql: string, params: BindValue[]): Promise<T[]>;
  runAsync(sql: string, params: BindValue[]): Promise<{ lastInsertRowId: number; changes: number }>;
};

export async function inTransaction<T>(db: Db, work: () => Promise<T>): Promise<T> {
  await db.execAsync('BEGIN;');
  try {
    const result = await work();
    await db.execAsync('COMMIT;');
    return result;
  } catch (error) {
    await db.execAsync('ROLLBACK;').catch(() => {});
    throw error;
  }
}
