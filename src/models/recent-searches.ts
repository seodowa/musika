import type { Db } from '@/models/db';

export const RECENT_SEARCHES_KEPT = 8;

export async function addRecentSearch(db: Db, query: string, now = Date.now()) {
  const text = query.trim();
  if (!text) return;
  await db.runAsync(
    `INSERT INTO recent_searches (query, searched_at) VALUES (?, ?)
     ON CONFLICT (query) DO UPDATE SET query = excluded.query, searched_at = excluded.searched_at`,
    [text, now],
  );
  await db.runAsync(
    `DELETE FROM recent_searches WHERE query NOT IN (
       SELECT query FROM recent_searches ORDER BY searched_at DESC LIMIT ${RECENT_SEARCHES_KEPT})`,
    [],
  );
}

export async function listRecentSearches(db: Db): Promise<string[]> {
  const rows = await db.getAllAsync<{ query: string }>(
    'SELECT query FROM recent_searches ORDER BY searched_at DESC',
    [],
  );
  return rows.map((row) => row.query);
}

export async function removeRecentSearch(db: Db, query: string) {
  await db.runAsync('DELETE FROM recent_searches WHERE query = ?', [query]);
}

export async function clearRecentSearches(db: Db) {
  await db.runAsync('DELETE FROM recent_searches', []);
}
