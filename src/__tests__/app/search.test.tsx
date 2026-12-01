import { beforeEach, afterEach, expect, jest, test } from '@jest/globals';
import { userEvent, waitFor, within } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { renderRouter, screen } from 'expo-router/testing-library';
import * as SecureStore from 'expo-secure-store';

import { fakeAudio } from '../../../jest/fake-audio';
import { openMemoryDb } from '../../../jest/node-sqlite';
import SearchScreen from '@/app/search';
import AppTabs from '@/components/app-tabs';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';
import { addRecentSearch } from '@/models/recent-searches';
import { addSong } from '@/models/songs';

let mockDb: Db;
const mockStored = new Map<string, string>();

jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  getItemAsync: async (key: string) => mockStored.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => {
    mockStored.set(key, value);
  },
}));

const mockStarted: string[] = [];
jest.mock('@/controllers/download-worker', () => ({
  startDownload: (_db: unknown, download: { song: { videoId: string } }) => {
    mockStarted.push(download.song.videoId);
    return { done: new Promise(() => {}), pause: () => {}, cancel: () => {} };
  },
}));

const SERVER = { url: 'https://music.example.com', key: 'k'.repeat(32) };
const SONG = {
  video_id: 'BSTsnWoslP4',
  title: 'Bohemian Rhapsody',
  artist: 'Queen',
  album: 'A Night At The Opera',
  duration_seconds: 355,
  artwork_url: null,
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(async () => {
  ({ db: mockDb } = openMemoryDb());
  await migrate(mockDb);
  mockStored.clear();
  mockStored.set('musika.server', JSON.stringify(SERVER));
  mockStarted.length = 0;
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function openSearch() {
  const user = userEvent.setup();
  const router = await renderRouter({
    _layout: AppTabs,
    index: () => null,
    search: SearchScreen,
    profile: () => null,
    server: () => null,
    downloads: () => null,
    collection: () => null,
  });
  await user.press(screen.getByRole('tab', { name: 'Search' }));
  return { user, router };
}

async function submit(user: ReturnType<typeof userEvent.setup>, query: string) {
  await user.type(screen.getByLabelText('Search songs'), query, { submitEditing: true });
}

test('starts with a hint', async () => {
  await openSearch();

  expect(screen.getByText('Search YouTube Music for songs to download.')).toBeTruthy();
});

test('lists the songs the server finds', async () => {
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(json({ results: [SONG] }));
  const { user } = await openSearch();

  await submit(user, 'queen');

  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
  expect(await screen.findByLabelText('Bohemian Rhapsody, Queen · 5:55')).toBeTruthy();
  expect(announce).toHaveBeenLastCalledWith('1 song found.');
  expect(fetchMock.mock.calls[0][0]).toBe('https://music.example.com/search?q=queen&kind=songs');
});

test('says when nothing is found', async () => {
  jest.spyOn(globalThis, 'fetch').mockResolvedValue(json({ results: [] }));
  const { user } = await openSearch();

  await submit(user, 'zzzz');

  expect(await screen.findByText('No songs found for “zzzz”.')).toBeTruthy();
});

test('sends you to server settings when none is saved', async () => {
  mockStored.clear();
  const fetchMock = jest.spyOn(globalThis, 'fetch');
  const { user, router } = await openSearch();

  await submit(user, 'queen');
  await user.press(await screen.findByRole('button', { name: 'Set up server' }));

  expect(router.getPathname()).toBe('/server');
  expect(fetchMock).not.toHaveBeenCalled();
});

test('offers server settings when the saved server can’t be read', async () => {
  jest.spyOn(SecureStore, 'getItemAsync').mockRejectedValue(new Error('keystore locked'));
  const { user } = await openSearch();

  await submit(user, 'queen');

  expect(await screen.findByRole('button', { name: 'Set up server' })).toBeTruthy();
});

test('explains a failure and tries the same search again', async () => {
  const fetchMock = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(json({ error: 'bad_gateway' }, 502))
    .mockResolvedValueOnce(json({ results: [SONG] }));
  const { user } = await openSearch();

  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
  await submit(user, 'queen');
  expect(await screen.findByText(/couldn’t reach YouTube Music/)).toBeTruthy();
  expect(announce).toHaveBeenLastCalledWith(expect.stringContaining('Search didn’t work.'));
  await user.clear(screen.getByLabelText('Search songs'));
  await user.press(screen.getByRole('button', { name: 'Try again' }));

  expect(await screen.findByLabelText('Bohemian Rhapsody, Queen · 5:55')).toBeTruthy();
  expect(fetchMock.mock.calls[1][0]).toBe('https://music.example.com/search?q=queen&kind=songs');
});

test('a new search cancels the one still running', async () => {
  const signals: (AbortSignal | null | undefined)[] = [];
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    signals.push(init?.signal);
    if (signals.length === 1) {
      return new Promise<Response>((_resolve, reject) =>
        init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))),
      );
    }
    return json({ results: [SONG] });
  });
  const { user } = await openSearch();

  await submit(user, 'slow');
  await submit(user, ' again');

  expect(await screen.findByLabelText('Bohemian Rhapsody, Queen · 5:55')).toBeTruthy();
  expect(signals[0]?.aborted).toBe(true);
  expect(screen.queryByText('Search didn’t work')).toBeNull();
});

test('leaving the tab cancels a search still running', async () => {
  let signal: AbortSignal | null | undefined;
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    signal = init?.signal;
    return new Promise<Response>((_resolve, reject) =>
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))),
    );
  });
  const { user } = await openSearch();
  await submit(user, 'slow');
  await screen.findByLabelText('Searching');

  await user.press(screen.getByRole('tab', { name: 'Library' }));
  await user.press(screen.getByRole('tab', { name: 'Search' }));

  expect(signal?.aborted).toBe(true);
  expect(screen.queryByLabelText('Searching')).toBeNull();
});

test('Back to search clears the results and the query', async () => {
  jest.spyOn(globalThis, 'fetch').mockResolvedValue(json({ results: [SONG] }));
  const { user } = await openSearch();
  await submit(user, 'queen');
  await screen.findByLabelText('Bohemian Rhapsody, Queen · 5:55');

  await user.press(screen.getByRole('button', { name: 'Back to search' }));

  expect(screen.queryByLabelText('Bohemian Rhapsody, Queen · 5:55')).toBeNull();
  expect(screen.getByLabelText('Search songs').props.value).toBe('');
  expect(screen.getByText('Search YouTube Music for songs to download.')).toBeTruthy();
});

const OTHER = { ...SONG, video_id: 'aaaaaaaaaa1', title: 'Somebody to Love' };

test('a result can be downloaded, then shows its progress', async () => {
  jest.spyOn(globalThis, 'fetch').mockResolvedValue(json({ results: [SONG] }));
  const { user } = await openSearch();
  await submit(user, 'queen');

  await user.press(await screen.findByRole('button', { name: 'Download Bohemian Rhapsody' }));

  expect(await screen.findByRole('button', { name: 'Cancel download of Bohemian Rhapsody, 0%' })).toBeTruthy();
  expect(mockStarted).toEqual(['BSTsnWoslP4']);
});

test('a song already in the library shows as downloaded', async () => {
  await addSong(mockDb, { source: 'youtube', ytVideoId: 'BSTsnWoslP4', quality: 'normal', title: 'Bohemian Rhapsody', fileUri: 'file:///a.m4a' });
  jest.spyOn(globalThis, 'fetch').mockResolvedValue(json({ results: [SONG, OTHER] }));
  const { user } = await openSearch();
  await submit(user, 'queen');

  expect(await screen.findByLabelText('Bohemian Rhapsody is downloaded')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Download Somebody to Love' })).toBeTruthy();
  expect(screen.getByText('1 of 2 saved for offline play')).toBeTruthy();
});

test('Download all queues every song not yet downloaded', async () => {
  await addSong(mockDb, { source: 'youtube', ytVideoId: 'BSTsnWoslP4', quality: 'normal', title: 'Bohemian Rhapsody', fileUri: 'file:///a.m4a' });
  jest.spyOn(globalThis, 'fetch').mockResolvedValue(json({ results: [SONG, OTHER] }));
  const { user } = await openSearch();
  await submit(user, 'queen');
  await screen.findByLabelText('Bohemian Rhapsody is downloaded');

  await user.press(screen.getByRole('button', { name: 'Download all' }));

  expect(await screen.findByText('Downloading 1 song for offline play')).toBeTruthy();
  expect(mockStarted).toEqual(['aaaaaaaaaa1']);
  expect(screen.queryByRole('button', { name: 'Download all' })).toBeNull();
});

test('Manage opens the Downloads screen', async () => {
  jest.spyOn(globalThis, 'fetch').mockResolvedValue(json({ results: [SONG] }));
  const { user, router } = await openSearch();
  await submit(user, 'queen');

  await user.press(await screen.findByRole('link', { name: 'Manage downloads' }));

  expect(router.getPathname()).toBe('/downloads');
});

test('In my library searches the songs on this phone, without the server', async () => {
  await addSong(mockDb, { source: 'youtube', ytVideoId: 'BSTsnWoslP4', quality: 'normal', title: 'Bohemian Rhapsody', fileUri: 'file:///a.m4a' });
  const fetchMock = jest.spyOn(globalThis, 'fetch');
  const { user } = await openSearch();

  await user.press(screen.getByRole('radio', { name: 'In my library' }));
  expect(screen.getByText('Search the songs on this phone, even offline.')).toBeTruthy();
  await submit(user, 'rhap');

  expect(await screen.findByRole('button', { name: /^Bohemian Rhapsody/ })).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();
});

test('switching scope repeats the search in the other place', async () => {
  jest.spyOn(globalThis, 'fetch').mockResolvedValue(json({ results: [SONG] }));
  const { user } = await openSearch();
  await submit(user, 'zzz');
  await screen.findByLabelText('Bohemian Rhapsody, Queen · 5:55');

  await user.press(screen.getByRole('radio', { name: 'In my library' }));

  expect(await screen.findByText('No songs in your library match “zzz”.')).toBeTruthy();
});

async function searchLibraryFor(user: ReturnType<typeof userEvent.setup>, query: string) {
  await user.press(screen.getByRole('radio', { name: 'In my library' }));
  await submit(user, query);
}

test('tapping a song found in the library plays it', async () => {
  await addSong(mockDb, { source: 'youtube', ytVideoId: 'BSTsnWoslP4', quality: 'normal', title: 'Bohemian Rhapsody', fileUri: 'file:///a.m4a' });
  const { user } = await openSearch();
  await searchLibraryFor(user, 'rhap');

  await user.press(await screen.findByRole('button', { name: /^Bohemian Rhapsody/ }));

  await waitFor(() => expect(fakeAudio.latest?.sources.map((s) => s.uri)).toEqual(['file:///a.m4a']));
});

test('Back to search clears library results', async () => {
  await addSong(mockDb, { source: 'youtube', ytVideoId: 'BSTsnWoslP4', quality: 'normal', title: 'Bohemian Rhapsody', fileUri: 'file:///a.m4a' });
  const { user } = await openSearch();
  await searchLibraryFor(user, 'rhap');
  await screen.findByRole('button', { name: /^Bohemian Rhapsody/ });

  await user.press(screen.getByRole('button', { name: 'Back to search' }));

  expect(screen.getByText('Search the songs on this phone, even offline.')).toBeTruthy();
});

test('library results are fresh when the tab is opened again', async () => {
  const id = await addSong(mockDb, { source: 'youtube', ytVideoId: 'BSTsnWoslP4', quality: 'normal', title: 'Bohemian Rhapsody', fileUri: 'file:///a.m4a' });
  const { user } = await openSearch();
  await searchLibraryFor(user, 'rhap');
  await screen.findByRole('button', { name: /^Bohemian Rhapsody/ });

  await user.press(screen.getByRole('tab', { name: 'Library' }));
  await mockDb.runAsync('DELETE FROM songs WHERE id = ?', [id]);
  await user.press(screen.getByRole('tab', { name: 'Search' }));

  expect(await screen.findByText('No songs in your library match “rhap”.')).toBeTruthy();
});

test('a search is remembered and can be run again from Recent', async () => {
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ results: [SONG] }));
  const { user } = await openSearch();
  await submit(user, 'queen');
  await screen.findByLabelText('Bohemian Rhapsody, Queen · 5:55');
  await user.press(screen.getByRole('button', { name: 'Back to search' }));

  await user.press(await screen.findByRole('button', { name: 'Search for queen again' }));

  expect(await screen.findByLabelText('Bohemian Rhapsody, Queen · 5:55')).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(screen.getByLabelText('Search songs').props.value).toBe('queen');
});

test('recent searches can be removed one by one or all at once', async () => {
  await addRecentSearch(mockDb, 'harbor lights', 1);
  await addRecentSearch(mockDb, 'glass hours', 2);
  const { user } = await openSearch();

  await user.press(await screen.findByRole('button', { name: 'Remove glass hours from recent searches' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Search for glass hours again' })).toBeNull());
  expect(screen.getByRole('button', { name: 'Search for harbor lights again' })).toBeTruthy();

  await user.press(screen.getByRole('button', { name: 'Clear all recent searches' }));
  await waitFor(() => expect(screen.queryByText('Recent')).toBeNull());
});

test('recent searches show in the library scope too, inside the scrolling list', async () => {
  await addRecentSearch(mockDb, 'harbor lights', 1);
  const { user } = await openSearch();

  await user.press(screen.getByRole('radio', { name: 'In my library' }));

  expect(await screen.findByRole('button', { name: 'Search for harbor lights again' })).toBeTruthy();
  expect(within(screen.getByTestId('library-results')).getByText('Recent')).toBeTruthy();
});

test('Albums shows album results, and one opens its tracks', async () => {
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
    String(url).includes('kind=albums')
      ? json({ results: [{ browse_id: 'MPREb_abc123', title: 'A Night At The Opera', artist: 'Queen', year: '1975', artwork_url: null }] })
      : json({ results: [SONG] }),
  );
  const { user, router } = await openSearch();
  await submit(user, 'queen');
  await screen.findByLabelText('Bohemian Rhapsody, Queen · 5:55');

  await user.press(screen.getByRole('radio', { name: 'Albums' }));
  await user.press(await screen.findByRole('button', { name: 'A Night At The Opera, Queen · 1975' }));

  expect(fetchMock.mock.calls[1][0]).toBe('https://music.example.com/search?q=queen&kind=albums');
  expect(router.getPathname()).toBe('/collection');
  expect(router.getSearchParams()).toEqual({ kind: 'album', id: 'MPREb_abc123', title: 'A Night At The Opera' });
});

test('Playlists says when none are found', async () => {
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
    String(url).includes('kind=playlists') ? json({ results: [] }) : json({ results: [SONG] }),
  );
  const { user } = await openSearch();
  await submit(user, 'zzz');
  await screen.findByLabelText('Bohemian Rhapsody, Queen · 5:55');

  await user.press(screen.getByRole('radio', { name: 'Playlists' }));

  expect(await screen.findByText('No playlists found for “zzz”.')).toBeTruthy();
});

test('the chosen kind stays for retries and new searches, and Back still shows recent searches', async () => {
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
    String(url).includes('kind=albums')
      ? json({ results: [{ browse_id: 'MPREb_abc123', title: 'A Night At The Opera', artist: 'Queen', year: null, artwork_url: null }] })
      : json({ results: [SONG] }),
  );
  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
  const { user } = await openSearch();
  await submit(user, 'queen');
  await screen.findByLabelText('Bohemian Rhapsody, Queen · 5:55');
  await user.press(screen.getByRole('radio', { name: 'Albums' }));
  await screen.findByRole('button', { name: 'A Night At The Opera, Queen' });
  expect(announce).toHaveBeenLastCalledWith('1 album found.');

  await user.press(screen.getByRole('button', { name: 'Back to search' }));
  expect(await screen.findByRole('button', { name: 'Search for queen again' })).toBeTruthy();
  await submit(user, 'opera');

  await screen.findByRole('button', { name: 'A Night At The Opera, Queen' });
  expect(fetchMock.mock.calls.at(-1)?.[0]).toBe('https://music.example.com/search?q=opera&kind=albums');
});
