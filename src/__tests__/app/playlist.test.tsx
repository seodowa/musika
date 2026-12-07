import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, userEvent } from '@testing-library/react-native';
import { Slot } from 'expo-router';
import { renderRouter, screen } from 'expo-router/testing-library';

import { fakeAudio } from '../../../jest/fake-audio';
import { openMemoryDb } from '../../../jest/node-sqlite';
import LibraryScreen from '@/app/index';
import PlaylistScreen from '@/app/playlist';
import AppTabs from '@/components/app-tabs';
import { NowPlayingHost } from '@/components/now-playing';
import { deleteFromLibrary, libraryChanged } from '@/controllers/library';
import { PlayerProvider } from '@/controllers/player';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';
import { addSongsToPlaylist, attachPendingSong, createPlaylist, saveYoutubePlaylist } from '@/models/playlists';
import { addSong } from '@/models/songs';

let mockDb: Db;
let playlistId: number;
let emptyId: number;
let zephyrId: number;

jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));

beforeEach(async () => {
  const opened = openMemoryDb();
  mockDb = opened.db;
  await migrate(mockDb);
  const scanPathId = Number(
    opened.raw.prepare("INSERT INTO scan_paths (uri, added_at) VALUES ('content://music', 1)").run().lastInsertRowid,
  );
  const song = (title: string, file: string) =>
    addSong(mockDb, { source: 'local', title, fileUri: `content://music/${file}.mp3`, scanPathId, addedAt: 1 });
  const zephyr = await song('Zephyr', 'z');
  const afterglow = await song('Afterglow', 'a');
  zephyrId = zephyr;
  playlistId = await createPlaylist(mockDb, 'Late Drive', 1);
  await addSongsToPlaylist(mockDb, playlistId, [zephyr, afterglow]);
  emptyId = await createPlaylist(mockDb, 'Rainy Commute', 2);
});

function WithPlayer() {
  return (
    <PlayerProvider>
      <NowPlayingHost>
        <Slot />
      </NowPlayingHost>
    </PlayerProvider>
  );
}

async function openPlaylist(query: string) {
  const user = userEvent.setup();
  await renderRouter({ _layout: WithPlayer, index: LibraryScreen, playlist: PlaylistScreen }, { initialUrl: `/playlist${query}` });
  return user;
}

test('shows the name and the songs in playlist order', async () => {
  await openPlaylist(`?id=${playlistId}`);

  expect(await screen.findByRole('header', { name: 'Late Drive' })).toBeTruthy();
  const titles = screen.getAllByText(/^(Afterglow|Zephyr)$/).map((t) => t.props.children);
  expect(titles).toEqual(['Zephyr', 'Afterglow']);
});

test('says how to add songs to an empty playlist', async () => {
  await openPlaylist(`?id=${emptyId}`);

  expect(await screen.findByText('No songs yet')).toBeTruthy();
  expect(screen.getByText('Add songs with Add to playlist in a song’s menu.')).toBeTruthy();
});

const remote = (videoId: string) => ({ videoId, title: videoId, artist: null, album: null, durationMs: null, artworkUrl: null });

test('says how many songs are not downloaded yet, singular and plural', async () => {
  const one = (await saveYoutubePlaylist(mockDb, { id: 'PL1', name: 'One' }, [remote('aaaaaaaaaaa')], 1)).playlistId;
  const two = (await saveYoutubePlaylist(mockDb, { id: 'PL2', name: 'Two' }, [remote('aaaaaaaaaaa'), remote('bbbbbbbbbbb')], 1)).playlistId;

  await openPlaylist(`?id=${one}`);
  expect(await screen.findByText('1 song not downloaded yet')).toBeTruthy();
  await openPlaylist(`?id=${two}`);
  expect(await screen.findByText('2 songs not downloaded yet')).toBeTruthy();
});

test('shows no pending line when nothing is pending', async () => {
  await openPlaylist(`?id=${playlistId}`);

  await screen.findByText('Zephyr');
  expect(screen.queryByText(/not downloaded yet/)).toBeNull();
});

test('an all-pending playlist says songs appear as they download', async () => {
  const id = (await saveYoutubePlaylist(mockDb, { id: 'PL1', name: 'One' }, [remote('aaaaaaaaaaa')], 1)).playlistId;
  await openPlaylist(`?id=${id}`);

  expect(await screen.findByText('Songs appear here as they finish downloading.')).toBeTruthy();
  expect(screen.queryByText('No songs yet')).toBeNull();
  expect(screen.queryByText(/Add songs with Add to playlist/)).toBeNull();
});

test('the pending line drops when a download finishes', async () => {
  const id = (await saveYoutubePlaylist(mockDb, { id: 'PL1', name: 'One' }, [remote('aaaaaaaaaaa'), remote('bbbbbbbbbbb')], 1)).playlistId;
  await openPlaylist(`?id=${id}`);
  await screen.findByText('2 songs not downloaded yet');
  const saved = await addSong(mockDb, {
    source: 'youtube',
    ytVideoId: 'aaaaaaaaaaa',
    quality: 'normal',
    title: 'Fresh',
    fileUri: 'file:///a.m4a',
  });

  await act(async () => {
    await attachPendingSong(mockDb, 'aaaaaaaaaaa', saved);
    libraryChanged();
  });

  expect(await screen.findByText('1 song not downloaded yet')).toBeTruthy();
  expect(screen.getByText('Fresh')).toBeTruthy();
});

test.each(['?id=abc', '?id=0', '?id=-3', '?id=1.5', '', '?id=999'])('shows not found for %j', async (query) => {
  await openPlaylist(query);

  expect(await screen.findByText('Playlist not found')).toBeTruthy();
});

test('a bad id makes no database call', async () => {
  const getFirst = jest.spyOn(mockDb, 'getFirstAsync');
  const getAll = jest.spyOn(mockDb, 'getAllAsync');
  const touchesPlaylist = (calls: unknown[][]) => calls.some(([sql]) => /playlist/i.test(String(sql)));
  await openPlaylist('?id=abc');

  await screen.findByText('Playlist not found');
  expect(touchesPlaylist(getFirst.mock.calls)).toBe(false);
  expect(touchesPlaylist(getAll.mock.calls)).toBe(false);
});

test('tapping a song plays the playlist from that song and opens Now playing', async () => {
  const user = await openPlaylist(`?id=${playlistId}`);

  await user.press(await screen.findByRole('button', { name: 'Afterglow, Unknown artist' }));

  const queue = fakeAudio.latest!;
  expect(queue.sources.map((s) => s.uri)).toEqual(['content://music/z.mp3', 'content://music/a.mp3']);
  expect(queue.currentIndex).toBe(1);
  expect(queue.playing).toBe(true);
  expect(screen.queryByRole('header', { name: 'Now playing' })).toBeTruthy();
});

test('Back to Library goes to the Library', async () => {
  const user = await openPlaylist(`?id=${playlistId}`);

  await user.press(await screen.findByRole('button', { name: 'Back to Library' }));

  expect(screen).toHavePathname('/');
});

test('Back on the not found screen goes to the Library', async () => {
  const user = await openPlaylist('?id=abc');

  await user.press(await screen.findByRole('button', { name: 'Back to Library' }));

  expect(screen).toHavePathname('/');
});

test('keeps the Library tab active', async () => {
  await renderRouter(
    { _layout: AppTabs, index: () => null, search: () => null, settings: () => null, queue: () => null, playlist: PlaylistScreen },
    { initialUrl: `/playlist?id=${playlistId}` },
  );

  expect(await screen.findByRole('tab', { name: 'Library', selected: true })).toBeTruthy();
});

test('shows the same song at two positions without a duplicate key warning', async () => {
  const error = jest.spyOn(console, 'error').mockImplementation(() => {});
  await addSongsToPlaylist(mockDb, playlistId, [zephyrId]);
  await openPlaylist(`?id=${playlistId}`);

  await screen.findByRole('header', { name: 'Late Drive' });
  const titles = screen.getAllByText(/^(Afterglow|Zephyr)$/).map((t) => t.props.children);
  expect(titles).toEqual(['Zephyr', 'Afterglow', 'Zephyr']);
  expect(error.mock.calls.some(([m]) => /same key/i.test(String(m)))).toBe(false);
  error.mockRestore();
});

test('Try again reloads after a failed load', async () => {
  jest.spyOn(mockDb, 'getFirstAsync').mockRejectedValueOnce(new Error('db down'));
  const user = await openPlaylist(`?id=${playlistId}`);

  expect(await screen.findByText('Couldn’t load this playlist')).toBeTruthy();
  await user.press(screen.getByRole('button', { name: 'Try again' }));

  expect(await screen.findByText('Afterglow')).toBeTruthy();
  expect(screen.queryByText('Couldn’t load this playlist')).toBeNull();
});

test('a song deleted from the library disappears from the playlist', async () => {
  await openPlaylist(`?id=${playlistId}`);
  await screen.findByText('Zephyr');

  await act(async () => {
    await deleteFromLibrary(mockDb, zephyrId);
  });

  expect(await screen.findByText('Afterglow')).toBeTruthy();
  expect(screen.queryByText('Zephyr')).toBeNull();
});
