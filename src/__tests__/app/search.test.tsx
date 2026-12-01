import { beforeEach, afterEach, expect, jest, test } from '@jest/globals';
import { userEvent } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { renderRouter, screen } from 'expo-router/testing-library';
import * as SecureStore from 'expo-secure-store';

import { openMemoryDb } from '../../../jest/node-sqlite';
import SearchScreen from '@/app/search';
import AppTabs from '@/components/app-tabs';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';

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
