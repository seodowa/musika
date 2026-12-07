import { expect, test } from '@jest/globals';

import { tabForRoute } from '@/constants/tabs';

test('finds the tab for a route, and none for a screen that is not a tab', () => {
  expect(tabForRoute('index')?.name).toBe('library');
  expect(tabForRoute('queue')?.name).toBe('queue');
  expect(tabForRoute('local-folders')).toBeUndefined();
});

test('the playlist screen counts as the Library tab', () => {
  expect(tabForRoute('playlist')?.name).toBe('library');
});
