import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { userEvent, waitFor } from '@testing-library/react-native';
import { renderRouter, screen } from 'expo-router/testing-library';

import { openMemoryDb } from '../../../jest/node-sqlite';
import CollectionScreen from '@/app/collection';
import AppTabs from '@/components/app-tabs';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';
import { addSong } from '@/models/songs';
import { tell } from '@/controllers/announce';

let mockDb: Db;
let mockRaw: ReturnType<typeof openMemoryDb>['raw'];
let mockServer: string | null = null;
const mockStarted: string[] = [];

jest.mock('@/controllers/announce', () => ({ tell: jest.fn() }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('expo-secure-store', () => ({ AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1, getItemAsync: async () => mockServer }));
jest.mock('@/controllers/download-worker', () => ({
  startDownload: (_db: unknown, download: { song: { videoId: string } }) => {
    mockStarted.push(download.song.videoId);
    return { done: new Promise(() => {}), pause: () => {}, cancel: () => {} };
  },
}));

const TRACK = {
  video_id: 'BSTsnWoslP4',
  title: 'Bohemian Rhapsody',
  artist: 'Queen',
  album: null,
  duration_seconds: 355,
  artwork_url: null,
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(async () => {
  ({ db: mockDb, raw: mockRaw } = openMemoryDb());
  await migrate(mockDb);
  mockServer = JSON.stringify({ url: 'https://music.example.com', key: 'k'.repeat(32) });
  mockStarted.length = 0;
  jest.mocked(tell).mockClear();
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function openCollection(url = '/collection?kind=album&id=MPREb_abc123&title=A%20Night%20At%20The%20Opera') {
  const user = userEvent.setup();
  const router = await renderRouter(
    { _layout: AppTabs, index: () => null, search: () => null, settings: () => null, server: () => null, collection: CollectionScreen },
    { initialUrl: url },
  );
  return { user, router };
}

test('lists an album’s tracks and downloads them all', async () => {
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ tracks: [TRACK] }));
  const { user } = await openCollection();

  expect(await screen.findByRole('header', { name: 'A Night At The Opera' })).toBeTruthy();
  expect(await screen.findByLabelText('Bohemian Rhapsody, Queen · 5:55')).toBeTruthy();
  expect(fetchMock.mock.calls[0][0]).toBe('https://music.example.com/albums/MPREb_abc123');

  await user.press(screen.getByRole('button', { name: 'Download all' }));

  expect(await screen.findByText('Downloading 1 song for offline play')).toBeTruthy();
  expect(mockStarted).toEqual(['BSTsnWoslP4']);
});

test('a playlist link loads the playlist', async () => {
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ tracks: [] }));
  await openCollection('/collection?kind=playlist&id=PL123&title=Chill');

  expect(await screen.findByText('No tracks can be downloaded from this one.')).toBeTruthy();
  expect(fetchMock.mock.calls[0][0]).toBe('https://music.example.com/playlists/PL123');
});

test('explains a failure and tries again', async () => {
  jest
    .spyOn(globalThis, 'fetch')
    .mockImplementationOnce(async () => json({ error: 'bad_gateway' }, 502))
    .mockImplementation(async () => json({ tracks: [TRACK] }));
  const { user } = await openCollection();

  expect(await screen.findByText(/couldn’t reach YouTube Music/)).toBeTruthy();
  await user.press(screen.getByRole('button', { name: 'Try again' }));

  expect(await screen.findByLabelText('Bohemian Rhapsody, Queen · 5:55')).toBeTruthy();
});

test('offers server settings when none is saved', async () => {
  mockServer = null;
  await openCollection();

  expect(await screen.findByRole('button', { name: 'Set up server' })).toBeTruthy();
});

test('an id that could change the request path is refused without a request', async () => {
  const fetchMock = jest.spyOn(globalThis, 'fetch');
  await openCollection('/collection?kind=playlist&id=..%2Fdownload&title=x');

  expect(await screen.findByText('Couldn’t load the tracks')).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();
});

test('Back to Search returns to Search', async () => {
  jest.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ tracks: [] }));
  const { user, router } = await openCollection();

  await user.press(screen.getByRole('button', { name: 'Back to Search' }));

  expect(router.getPathname()).toBe('/search');
});

const PLAYLIST_URL = '/collection?kind=playlist&id=PLroad&title=Road%20Trip';
const TRACK_B = { ...TRACK, video_id: 'bbbbbbbbbbb', title: 'Under Pressure' };
const playlists = () => mockRaw.prepare('SELECT name, yt_playlist_id AS yt FROM playlists').all();
const addToLibrary = (videoId: string, title: string) =>
  addSong(mockDb, { source: 'youtube', ytVideoId: videoId, quality: 'normal', title, fileUri: `file:///${videoId}.m4a` });

test('playlist Download all saves a local copy and queues only missing songs', async () => {
  jest.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ tracks: [TRACK, TRACK_B] }));
  await addToLibrary('bbbbbbbbbbb', 'Under Pressure');
  const { user } = await openCollection(PLAYLIST_URL);

  await user.press(await screen.findByRole('button', { name: 'Download all' }));

  expect(await screen.findByText('Downloading 1 song for offline play')).toBeTruthy();
  expect(mockStarted).toEqual(['BSTsnWoslP4']);
  expect(playlists()).toEqual([{ name: 'Road Trip', yt: 'PLroad' }]);
  expect(tell).toHaveBeenCalledWith('Saved to your playlists');
});

test('pressing playlist Download all again makes no second copy', async () => {
  jest.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ tracks: [TRACK] }));
  const { user } = await openCollection(PLAYLIST_URL);

  await user.press(await screen.findByRole('button', { name: 'Download all' }));
  await screen.findByText('Downloading 1 song for offline play');

  expect(screen.queryByRole('button', { name: 'Download all' })).toBeNull();
  expect(playlists()).toHaveLength(1);
});

test('a playlist already in the library can still be saved', async () => {
  jest.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ tracks: [TRACK] }));
  await addToLibrary('BSTsnWoslP4', 'Bohemian Rhapsody');
  const { user } = await openCollection(PLAYLIST_URL);

  await user.press(await screen.findByRole('button', { name: 'Save playlist' }));

  expect(playlists()).toEqual([{ name: 'Road Trip', yt: 'PLroad' }]);
  expect(mockStarted).toEqual([]);
  expect(tell).toHaveBeenCalledWith('Saved to your playlists');
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Save playlist' })).toBeNull());
});

test('album Download all makes no playlist', async () => {
  jest.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ tracks: [TRACK] }));
  const { user } = await openCollection();

  await user.press(await screen.findByRole('button', { name: 'Download all' }));
  await screen.findByText('Downloading 1 song for offline play');

  expect(playlists()).toEqual([]);
  expect(tell).not.toHaveBeenCalled();
});

test('a failed save tells the error and queues nothing', async () => {
  jest.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ tracks: [TRACK] }));
  const { user } = await openCollection(PLAYLIST_URL);
  await screen.findByLabelText('Bohemian Rhapsody, Queen · 5:55');
  mockRaw.exec('DROP TABLE playlist_pending');

  await user.press(screen.getByRole('button', { name: 'Download all' }));

  await waitFor(() => expect(tell).toHaveBeenCalledWith('Couldn’t save the playlist'));
  expect(mockStarted).toEqual([]);
});

test('a failed queue tells the error after the playlist is saved', async () => {
  jest.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ tracks: [TRACK] }));
  const { user } = await openCollection(PLAYLIST_URL);
  await screen.findByLabelText('Bohemian Rhapsody, Queen · 5:55');
  mockRaw.exec('DROP TABLE downloads');

  await user.press(screen.getByRole('button', { name: 'Download all' }));

  await waitFor(() => expect(tell).toHaveBeenCalledWith('Couldn’t queue some downloads'));
  expect(playlists()).toEqual([{ name: 'Road Trip', yt: 'PLroad' }]);
  expect(tell).toHaveBeenCalledWith('Saved to your playlists');
});
