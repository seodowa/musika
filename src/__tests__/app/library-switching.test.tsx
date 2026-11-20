import { expect, jest, test } from '@jest/globals';
import { userEvent } from '@testing-library/react-native';
import { renderRouter, screen } from 'expo-router/testing-library';

import LibraryScreen from '@/app/index';
import type { LibraryData } from '@/controllers/library';

const mockPlaylistsResult: LibraryData = { filter: 'playlists', recent: [], items: [] };

jest.mock('@/controllers/library', () => ({
  useLibrary: () => ({ data: mockPlaylistsResult, error: null, reload: () => {} }),
}));

test('while a new filter loads, the screen keeps describing the result it has', async () => {
  const user = userEvent.setup();
  await renderRouter({ index: LibraryScreen });
  expect(await screen.findByText('No playlists yet')).toBeTruthy();

  await user.press(screen.getByRole('radio', { name: 'Songs' }));

  expect(screen.getByRole('radio', { name: 'Songs', checked: true })).toBeTruthy();
  expect(screen.queryByText('No songs yet')).toBeNull();
  expect(screen.getByText('No playlists yet')).toBeTruthy();
});
