import { beforeEach, expect, test } from '@jest/globals';

import { openMemoryDb } from '../../../jest/node-sqlite';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';
import {
  addRecentSearch,
  clearRecentSearches,
  listRecentSearches,
  RECENT_SEARCHES_KEPT,
  removeRecentSearch,
} from '@/models/recent-searches';

let db: Db;

beforeEach(async () => {
  ({ db } = openMemoryDb());
  await migrate(db);
});

test('lists searches newest first, trimmed, once each whatever the case', async () => {
  await addRecentSearch(db, ' harbor lights ', 1);
  await addRecentSearch(db, 'glass hours', 2);
  await addRecentSearch(db, 'Harbor Lights', 3);
  await addRecentSearch(db, '   ', 4);

  expect(await listRecentSearches(db)).toEqual(['Harbor Lights', 'glass hours']);
});

test(`keeps only the latest ${RECENT_SEARCHES_KEPT}`, async () => {
  for (let i = 1; i <= RECENT_SEARCHES_KEPT + 2; i++) await addRecentSearch(db, `query ${i}`, i);

  const kept = await listRecentSearches(db);
  expect(kept).toHaveLength(RECENT_SEARCHES_KEPT);
  expect(kept[0]).toBe(`query ${RECENT_SEARCHES_KEPT + 2}`);
  expect(kept).not.toContain('query 1');
});

test('removes one search, or all of them', async () => {
  await addRecentSearch(db, 'a', 1);
  await addRecentSearch(db, 'b', 2);

  await removeRecentSearch(db, 'A');
  expect(await listRecentSearches(db)).toEqual(['b']);

  await clearRecentSearches(db);
  expect(await listRecentSearches(db)).toEqual([]);
});
