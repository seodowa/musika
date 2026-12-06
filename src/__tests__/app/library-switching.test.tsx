import { beforeEach, expect, jest, test } from '@jest/globals';
import { userEvent } from '@testing-library/react-native';
import { renderRouter, screen } from 'expo-router/testing-library';

import LibraryScreen from '@/app/index';
import type { LibraryData, LibraryFilter } from '@/controllers/library';
import type { RecentItem } from '@/models/plays';

const mockRecent: RecentItem[] = [
  { kind: 'playlist', id: 1, title: 'Late Drive', artistName: null, artworkPath: null, playedAt: 1 },
];
let mockLoaded: Partial<Record<LibraryFilter, LibraryData>>;

jest.mock('@/controllers/library', () => ({
  useLibrary: (filter: LibraryFilter) => ({
    data: mockLoaded[filter] ?? null,
    recent: mockRecent,
    error: null,
    reload: () => {},
  }),
}));

jest.mock('@/controllers/player', () => ({ usePlayer: () => ({ play: () => {}, playSong: () => {} }), useMiniPlayerShown: () => false }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => null }));

beforeEach(() => {
  mockLoaded = { songs: { filter: 'songs', recent: mockRecent, items: [], songs: [] } };
});

test('switching to a filter that has not loaded shows the skeleton at once, never its empty message', async () => {
  const user = userEvent.setup();
  await renderRouter({ index: LibraryScreen });
  expect(await screen.findByText('No songs yet')).toBeTruthy();

  await user.press(screen.getByRole('radio', { name: 'Playlists' }));

  expect(screen.getByRole('radio', { name: 'Playlists', checked: true })).toBeTruthy();
  expect(screen.getByLabelText('Loading your library')).toBeTruthy();
  expect(screen.queryByText('No playlists yet')).toBeNull();
  expect(screen.queryByText('No songs yet')).toBeNull();
});

test('Recently played stays while the list loads', async () => {
  const user = userEvent.setup();
  await renderRouter({ index: LibraryScreen });
  await screen.findByText('No songs yet');

  await user.press(screen.getByRole('radio', { name: 'Playlists' }));

  expect(screen.getByLabelText('Late Drive, Playlist')).toBeTruthy();
});

test('switching to a filter that has loaded shows it at once', async () => {
  mockLoaded.playlists = {
    filter: 'playlists',
    recent: mockRecent,
    items: [{ key: 'playlist-2', kind: 'playlist', id: 2, title: 'Rainy Commute', subtitle: '0 songs', artworkPath: null }],
    songs: [],
  };
  const user = userEvent.setup();
  await renderRouter({ index: LibraryScreen });
  await screen.findByText('No songs yet');

  await user.press(screen.getByRole('radio', { name: 'Playlists' }));

  expect(screen.getByLabelText('Rainy Commute, 0 songs')).toBeTruthy();
  expect(screen.queryByLabelText('Loading your library')).toBeNull();
});
