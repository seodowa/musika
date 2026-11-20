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

beforeEach(() => {
  mockLoaded = { playlists: { filter: 'playlists', recent: mockRecent, items: [], songs: [] } };
});

test('switching to a filter that has not loaded shows the skeleton at once, never its empty message', async () => {
  const user = userEvent.setup();
  await renderRouter({ index: LibraryScreen });
  expect(await screen.findByText('No playlists yet')).toBeTruthy();

  await user.press(screen.getByRole('radio', { name: 'Songs' }));

  expect(screen.getByRole('radio', { name: 'Songs', checked: true })).toBeTruthy();
  expect(screen.getByLabelText('Loading your library')).toBeTruthy();
  expect(screen.queryByText('No songs yet')).toBeNull();
  expect(screen.queryByText('No playlists yet')).toBeNull();
});

test('Recently played stays while the list loads', async () => {
  const user = userEvent.setup();
  await renderRouter({ index: LibraryScreen });
  await screen.findByText('No playlists yet');

  await user.press(screen.getByRole('radio', { name: 'Songs' }));

  expect(screen.getByLabelText('Late Drive, Playlist')).toBeTruthy();
});

test('switching to a filter that has loaded shows it at once', async () => {
  mockLoaded.songs = {
    filter: 'songs',
    recent: mockRecent,
    items: [{ key: 'song-1', kind: 'song', id: 1, title: 'Glass Hours', subtitle: 'Northbound Static', artworkPath: null }],
    songs: [],
  };
  const user = userEvent.setup();
  await renderRouter({ index: LibraryScreen });
  await screen.findByText('No playlists yet');

  await user.press(screen.getByRole('radio', { name: 'Songs' }));

  expect(screen.getByLabelText('Glass Hours, Northbound Static')).toBeTruthy();
  expect(screen.queryByLabelText('Loading your library')).toBeNull();
});
