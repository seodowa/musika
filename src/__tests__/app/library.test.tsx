import { beforeEach, expect, jest, test } from '@jest/globals';
import { userEvent } from '@testing-library/react-native';
import { Slot } from 'expo-router';
import { StyleSheet, ToastAndroid } from 'react-native';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { fakeAudio } from '../../../jest/fake-audio';
import { openMemoryDb } from '../../../jest/node-sqlite';
import LibraryScreen from '@/app/index';
import AppTabs from '@/components/app-tabs';
import { TAB_BAR_CLEARANCE } from '@/components/pill-tab-bar';
import { Space } from '@/constants/design';
import { NEW_PLAYLIST_BUTTON_SIZE } from '@/components/new-playlist-button';
import { NowPlayingHost } from '@/components/now-playing';
import { PlayerProvider } from '@/controllers/player';
import { findOrCreateAlbum } from '@/models/albums';
import { findOrCreateArtist } from '@/models/artists';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';
import { addSongsToPlaylist, createPlaylist } from '@/models/playlists';
import { recordPlay } from '@/models/plays';
import { addSong } from '@/models/songs';

let mockDb: Db;
let scanPathId: number;

jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));

beforeEach(async () => {
  const opened = openMemoryDb();
  mockDb = opened.db;
  await migrate(mockDb);
  scanPathId = Number(opened.raw.prepare("INSERT INTO scan_paths (uri, added_at) VALUES ('content://music', 1)").run().lastInsertRowid);
});

async function seed() {
  const artistId = await findOrCreateArtist(mockDb, 'Northbound Static');
  const albumId = await findOrCreateAlbum(mockDb, 'Low Tide');
  const glass = await addSong(mockDb, {
    source: 'local',
    title: 'Glass Hours',
    fileUri: 'content://music/glass.mp3',
    scanPathId,
    artistId,
    albumId,
    addedAt: 1,
  });
  await addSong(mockDb, { source: 'local', title: 'Afterglow', fileUri: 'content://music/a.mp3', scanPathId, addedAt: 2 });
  const drive = await createPlaylist(mockDb, 'Late Drive', 1);
  await addSongsToPlaylist(mockDb, drive, [glass]);
  await createPlaylist(mockDb, 'Rainy Commute', 2);
  await recordPlay(mockDb, 'playlist', drive, 10);
}

function WithPlayer() {
  return (
    <PlayerProvider>
      <NowPlayingHost>
        <Slot />
      </NowPlayingHost>
    </PlayerProvider>
  );
}

const nowPlaying = () => screen.queryByRole('header', { name: 'Now playing' });

async function closeNowPlaying(user: ReturnType<typeof userEvent.setup>) {
  await user.press(screen.getByRole('button', { name: 'Close Now playing' }));
  await waitFor(() => expect(nowPlaying()).toBeNull());
}

async function openLibrary() {
  const user = userEvent.setup();
  await renderRouter({ _layout: WithPlayer, index: LibraryScreen });
  return user;
}

const songTitles = () => screen.getAllByText(/^(Afterglow|Glass Hours|Zephyr)$/).map((t) => t.props.children);

test('opens on your songs by name, with their artists and Recently played', async () => {
  await seed();
  await addSong(mockDb, { source: 'local', title: 'Zephyr', fileUri: 'content://music/z.mp3', scanPathId, addedAt: 3 });
  await openLibrary();

  expect(await screen.findByRole('header', { name: 'Your songs' })).toBeTruthy();
  expect(screen.getByRole('radio', { name: 'Songs', checked: true })).toBeTruthy();
  expect(screen.getByLabelText('Afterglow, Unknown artist')).toBeTruthy();
  expect(screen.getByLabelText('Glass Hours, Northbound Static')).toBeTruthy();
  expect(songTitles()).toEqual(['Afterglow', 'Glass Hours', 'Zephyr']);
  expect(screen.getByRole('header', { name: 'Recently played' })).toBeTruthy();
  expect(screen.getByLabelText('Late Drive, Playlist')).toBeTruthy();
});

test('hides the New playlist button on Songs', async () => {
  await seed();
  await openLibrary();
  await screen.findByRole('header', { name: 'Your songs' });

  expect(screen.queryByRole('button', { name: 'New playlist' })).toBeNull();
});

test('shows the New playlist button on Playlists only', async () => {
  await seed();
  const user = await openLibrary();
  await screen.findByRole('header', { name: 'Your songs' });

  await user.press(screen.getByRole('radio', { name: 'Playlists' }));
  expect(await screen.findByRole('button', { name: 'New playlist' })).toBeTruthy();

  await user.press(screen.getByRole('radio', { name: 'Songs' }));
  expect(screen.queryByRole('button', { name: 'New playlist' })).toBeNull();
});

test('switching to Playlists lists playlists with their song counts', async () => {
  await seed();
  const user = await openLibrary();
  await screen.findByRole('header', { name: 'Your songs' });

  await user.press(screen.getByRole('radio', { name: 'Playlists' }));

  expect(await screen.findByRole('header', { name: 'Your playlists' })).toBeTruthy();
  expect(screen.getByLabelText('Rainy Commute, 0 songs')).toBeTruthy();
  expect(screen.getByLabelText('Late Drive, 1 song')).toBeTruthy();
});

test('sorting by artist reorders the list', async () => {
  await seed();
  const user = await openLibrary();
  await screen.findByRole('header', { name: 'Your songs' });

  await user.press(screen.getByRole('button', { name: 'Sort' }));
  await user.press(screen.getByRole('radio', { name: 'Artist' }));

  await waitFor(() => expect(songTitles()).toEqual(['Glass Hours', 'Afterglow']));
});

test('an empty library says what will appear and where from', async () => {
  const user = await openLibrary();

  expect(await screen.findByText('No songs yet')).toBeTruthy();
  expect(screen.getByText('Songs you download from Search will appear here.')).toBeTruthy();
  expect(screen.queryByRole('header', { name: 'Recently played' })).toBeNull();

  await user.press(screen.getByRole('radio', { name: 'Playlists' }));

  expect(await screen.findByText('No playlists yet')).toBeTruthy();
});

test('a failed load explains itself and can be retried', async () => {
  await mockDb.execAsync('ALTER TABLE plays RENAME TO plays_away;');
  const user = await openLibrary();

  expect(await screen.findByText('Couldn’t load your library')).toBeTruthy();

  await mockDb.execAsync('ALTER TABLE plays_away RENAME TO plays;');
  await user.press(screen.getByRole('button', { name: 'Try again' }));

  expect(await screen.findByText('No songs yet')).toBeTruthy();
});

test('a large library draws only the first screenful of rows at once', async () => {
  for (let i = 0; i < 300; i++) {
    const n = String(i).padStart(3, '0');
    await addSong(mockDb, { source: 'local', title: `Song ${n}`, fileUri: `content://music/${n}.mp3`, scanPathId, addedAt: i });
  }
  await openLibrary();

  await screen.findByRole('header', { name: 'Your songs' });
  const drawn = screen.getAllByLabelText(/^Song \d{3}, Unknown artist$/).length;
  expect(drawn).toBeGreaterThan(0);
  expect(drawn).toBeLessThan(30);
});

test('opening the Library loads it once', async () => {
  await seed();
  const getAll = jest.spyOn(mockDb, 'getAllAsync');
  await openLibrary();
  await screen.findByRole('header', { name: 'Your songs' });
  await act(async () => {});

  expect(getAll.mock.calls.filter(([sql]) => sql.includes('WITH recent AS'))).toHaveLength(1);
});

test('coming back to the Library reloads it', async () => {
  await seed();
  const user = userEvent.setup();
  await renderRouter({ _layout: AppTabs, index: LibraryScreen, search: () => null, settings: () => null });
  await screen.findByLabelText('Glass Hours, Northbound Static');

  await user.press(screen.getByRole('tab', { name: 'Search' }));
  await addSong(mockDb, { source: 'local', title: 'Sunday Reset', fileUri: 'content://music/sunday.mp3', scanPathId, addedAt: 3 });
  await user.press(screen.getByRole('tab', { name: 'Library' }));

  expect(await screen.findByLabelText('Sunday Reset, Unknown artist')).toBeTruthy();
});

test('tapping a song plays the Songs list from that song, in the order shown', async () => {
  await seed();
  const user = await openLibrary();

  await user.press(await screen.findByRole('button', { name: 'Glass Hours, Northbound Static' }));

  const playlist = fakeAudio.latest!;
  expect(playlist.sources.map((s) => s.uri)).toEqual(['content://music/a.mp3', 'content://music/glass.mp3']);
  expect(playlist.currentIndex).toBe(1);
  expect(playlist.playing).toBe(true);
  expect(nowPlaying()).toBeTruthy();
});

test('tapping a song while one is already playing switches songs without opening Now playing', async () => {
  await seedPlayedSong();
  const user = await openLibrary();
  await user.press(await screen.findByRole('button', { name: 'Glass Hours, Northbound Static' }));
  await closeNowPlaying(user);

  await user.press(await screen.findByRole('button', { name: /^Afterglow,/ }));
  expect(nowPlaying()).toBeNull();
  await user.press(screen.getByRole('button', { name: 'Glass Hours, Song' }));

  await waitFor(() => expect(fakeAudio.latest!.sources.map((s) => s.uri)).toEqual(['content://music/a.mp3', 'content://music/glass.mp3']));
  expect(fakeAudio.latest!.currentIndex).toBe(1);
  expect(nowPlaying()).toBeNull();
});

test('tapping the song that is already playing opens Now playing without starting it over', async () => {
  await seedPlayedSong();
  const user = await openLibrary();
  await user.press(await screen.findByRole('button', { name: 'Glass Hours, Northbound Static' }));
  await closeNowPlaying(user);
  const playlist = fakeAudio.latest!;
  const clears = playlist.clear.mock.calls.length;

  await user.press(await screen.findByRole('button', { name: 'Glass Hours, Northbound Static' }));
  expect(nowPlaying()).toBeTruthy();
  await closeNowPlaying(user);
  await user.press(screen.getByRole('button', { name: 'Glass Hours, Song' }));

  expect(nowPlaying()).toBeTruthy();
  expect(playlist.clear).toHaveBeenCalledTimes(clears);
  expect(fakeAudio.latest).toBe(playlist);
});

async function seedPlayedSong() {
  await seed();
  const glass = (await mockDb.getFirstAsync<{ id: number }>("SELECT id FROM songs WHERE title = 'Glass Hours'", []))!.id;
  await recordPlay(mockDb, 'song', glass, 20);
}

test('every Recently played tile can be pressed, and a song tile plays the library from that song', async () => {
  await seedPlayedSong();
  const user = await openLibrary();
  await screen.findByRole('header', { name: 'Your songs' });

  await user.press(screen.getByRole('button', { name: 'Late Drive, Playlist' }));
  await user.press(screen.getByRole('button', { name: 'Glass Hours, Song' }));

  await waitFor(() => expect(nowPlaying()).toBeTruthy());
  expect(fakeAudio.latest!.playing).toBe(true);
  expect(fakeAudio.latest!.sources.map((s) => s.uri)).toEqual(['content://music/a.mp3', 'content://music/glass.mp3']);
  expect(fakeAudio.latest!.currentIndex).toBe(1);
});

test('a Recently played song queues the library in the chosen sort', async () => {
  await seedPlayedSong();
  const user = await openLibrary();
  await screen.findByRole('header', { name: 'Your songs' });
  await user.press(screen.getByRole('button', { name: 'Sort' }));
  await user.press(screen.getByRole('radio', { name: 'Artist' }));

  await user.press(screen.getByRole('button', { name: 'Glass Hours, Song' }));

  await waitFor(() => expect(fakeAudio.latest!.playing).toBe(true));
  expect(fakeAudio.latest!.sources.map((s) => s.uri)).toEqual(['content://music/glass.mp3', 'content://music/a.mp3']);
  expect(fakeAudio.latest!.currentIndex).toBe(0);
});

test('the list runs under the floating bars and ends with room to scroll its last row clear of them', async () => {
  await seed();
  const user = await openLibrary();
  await screen.findByRole('header', { name: 'Your songs' });

  const padding = () => StyleSheet.flatten(screen.getByTestId('library-list').props.contentContainerStyle).paddingBottom;
  expect(padding()).toBe(Space.xl + TAB_BAR_CLEARANCE);

  await user.press(screen.getByRole('radio', { name: 'Playlists' }));
  await screen.findByRole('header', { name: 'Your playlists' });
  expect(padding()).toBe(Space.xl + TAB_BAR_CLEARANCE + NEW_PLAYLIST_BUTTON_SIZE);
});

test('a song row opens a menu that queues the song to play next, paused, when nothing is playing', async () => {
  await seed();
  const toast = jest.spyOn(ToastAndroid, 'show').mockImplementation(() => {});
  const user = await openLibrary();

  await user.press(await screen.findByRole('button', { name: 'More options for Glass Hours' }));
  expect(screen.getByRole('header', { name: 'Glass Hours' })).toBeTruthy();
  await user.press(screen.getByRole('button', { name: 'Play next' }));

  const playlist = fakeAudio.latest!;
  expect(playlist.sources.map((s) => s.uri)).toEqual(['content://music/glass.mp3']);
  expect(playlist.playing).toBe(false);
  expect(screen.queryByRole('header', { name: 'Glass Hours' })).toBeNull();
  expect(nowPlaying()).toBeNull();
  toast.mockRestore();
});

test('a song row has Play next and Add to queue for screen readers', async () => {
  await seed();
  await openLibrary();

  const row = await screen.findByRole('button', { name: 'Glass Hours, Northbound Static' });

  expect(row.props.accessibilityActions).toEqual([
    { name: 'playNext', label: 'Play next' },
    { name: 'addToQueue', label: 'Add to queue' },
    { name: 'delete', label: 'Delete' },
  ]);
});

test('playlist rows have no more options yet', async () => {
  await seed();
  const user = await openLibrary();

  await user.press(await screen.findByRole('radio', { name: 'Playlists' }));

  await screen.findByRole('header', { name: 'Your playlists' });
  expect(screen.getByLabelText('Late Drive, 1 song')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^More options/ })).toBeNull();
});

test('tapping a playlist row opens that playlist', async () => {
  await seed();
  const user = userEvent.setup();
  await renderRouter({ _layout: WithPlayer, index: LibraryScreen, playlist: () => null });
  await user.press(await screen.findByRole('radio', { name: 'Playlists' }));

  await user.press(await screen.findByRole('button', { name: 'Late Drive, 1 song' }));

  expect(screen).toHavePathname('/playlist');
  expect(screen).toHaveSearchParams({ id: '1' });
});
