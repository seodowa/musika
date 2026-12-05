import { beforeAll, expect, jest, test } from '@jest/globals';
import { fireEvent, userEvent } from '@testing-library/react-native';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { BackHandler, Pressable, Text } from 'react-native';

import { fakeAudio } from '../../../jest/fake-audio';
import { openMemoryDb } from '../../../jest/node-sqlite';
import AppTabs from '@/components/app-tabs';
import { usePlayer } from '@/controllers/player';
import { migrate } from '@/models/migrations';
import type { SongRow } from '@/models/songs';

const mockDb = openMemoryDb().db;
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
beforeAll(() => migrate(mockDb));
const mockReadTags = jest.fn(async (_uri: string) => ({}));
jest.mock('@/models/audio-tags', () => ({ readTags: (uri: string) => mockReadTags(uri) }));

const songs: SongRow[] = ['Glass Hours', 'Afterglow'].map((title, i) => ({
  id: i + 1,
  title,
  artistName: i === 0 ? 'Northbound Static' : null,
  albumTitle: null,
  durationMs: null,
  artworkPath: null,
  fileUri: `content://music/${i}.mp3`,
}));

function Start({ name }: { name: string }) {
  const { play } = usePlayer();
  return (
    <Pressable accessibilityRole="button" onPress={() => play(songs, 0)}>
      <Text>{name} screen</Text>
    </Pressable>
  );
}

function routes() {
  return {
    _layout: AppTabs,
    index: () => <Start name="Library" />,
    queue: () => <Start name="Queue" />,
    search: () => <Start name="Search" />,
    settings: () => <Start name="Settings" />,
  };
}

async function openFrom(initialUrl = '/') {
  const user = userEvent.setup();
  const router = await renderRouter(routes(), { initialUrl });
  await user.press(screen.getByRole('button', { name: /screen$/ }));
  await user.press(screen.getByRole('button', { name: 'Glass Hours, Northbound Static' }));
  return { user, router };
}

const nowPlaying = () => screen.queryByRole('header', { name: 'Now playing' });

test('tapping the mini player opens Now playing on top of the tab, which stays drawn underneath', async () => {
  const { router } = await openFrom('/search');

  expect(nowPlaying()).toBeTruthy();
  expect(screen.getByText('Glass Hours')).toBeTruthy();
  expect(screen.getByText('Northbound Static')).toBeTruthy();
  expect(router.getPathname()).toBe('/search');
  expect(screen.queryByText('Search screen')).toBeNull();
  expect(screen.getByText('Search screen', { includeHiddenElements: true })).toBeTruthy();
  expect(screen.queryByRole('tablist')).toBeNull();
});

test('closing slides it away and leaves the tab as it was', async () => {
  const { user, router } = await openFrom('/search');

  await user.press(screen.getByRole('button', { name: 'Close Now playing' }));

  await waitFor(() => expect(nowPlaying()).toBeNull());
  expect(router.getPathname()).toBe('/search');
  expect(screen.getByRole('tab', { name: 'Search', selected: true })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Glass Hours, Northbound Static' })).toBeTruthy();
});

test('Android back closes it', async () => {
  const handlers: ((...args: never[]) => unknown)[] = [];
  const spy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
    handlers.push(handler);
    return { remove: () => handlers.splice(handlers.indexOf(handler), 1) };
  });
  await openFrom();

  await act(async () => expect(handlers.at(-1)?.()).toBe(true));

  await waitFor(() => expect(nowPlaying()).toBeNull());
  spy.mockRestore();
});

test('the controls drive the player', async () => {
  const { user } = await openFrom();
  const playlist = fakeAudio.latest!;

  await user.press(screen.getByRole('button', { name: 'Pause' }));
  expect(playlist.playing).toBe(false);

  await user.press(screen.getByRole('button', { name: 'Next song' }));
  expect(screen.getByText('Afterglow')).toBeTruthy();
  expect(screen.getByText('Unknown artist')).toBeTruthy();

  await user.press(screen.getByRole('switch', { name: 'Shuffle' }));
  expect(screen.getByRole('switch', { name: 'Shuffle', checked: true })).toBeTruthy();

  await user.press(screen.getByRole('button', { name: 'Repeat' }));
  expect(playlist.loop).toBe('all');
  expect(screen.getByRole('button', { name: 'Repeat' }).props.accessibilityValue).toEqual({ text: 'All songs' });
});

test('the seek bar moves through the song', async () => {
  await openFrom();
  const playlist = fakeAudio.latest!;
  await act(async () => {
    playlist.duration = 200;
    playlist.currentTime = 30;
    playlist.emit();
  });

  await fireEvent(screen.getByRole('adjustable', { name: 'Song position' }), 'accessibilityAction', {
    nativeEvent: { actionName: 'increment' },
  });

  expect(playlist.seekTo).toHaveBeenCalledWith(40);
});

test('stopping playback while it is open closes it', async () => {
  await openFrom();
  const playlist = fakeAudio.latest!;

  await act(async () => playlist.stopFromSystem());

  expect(nowPlaying()).toBeNull();
  expect(screen.getByText('Library screen')).toBeTruthy();
});

const lyricsToggle = () => screen.getByRole('togglebutton', { name: 'Lyrics' });

test('Lyrics shows the song\u2019s lyrics under a small song row, and pressing it again goes back', async () => {
  mockReadTags.mockResolvedValueOnce({ lyrics: { synced: false, lines: [{ text: 'Streetlights counting down', at: null }] } });
  const { user } = await openFrom();

  await user.press(lyricsToggle());

  expect(await screen.findByText('Streetlights counting down')).toBeTruthy();
  expect(screen.getByRole('header', { name: 'Lyrics' })).toBeTruthy();
  expect(mockReadTags).toHaveBeenCalledWith('content://music/0.mp3');
  expect(lyricsToggle().props.accessibilityState).toMatchObject({ checked: true });
  expect(screen.queryByText('Synced')).toBeNull();

  await user.press(lyricsToggle());
  expect(screen.getByRole('header', { name: 'Now playing' })).toBeTruthy();
  expect(screen.queryByText('Streetlights counting down')).toBeNull();
});

test('timed lyrics show the Synced badge; a song without lyrics says so', async () => {
  mockReadTags.mockResolvedValueOnce({ lyrics: { synced: true, lines: [{ text: 'Glass hours', at: 0 }] } });
  const { user } = await openFrom();
  await user.press(lyricsToggle());
  expect(await screen.findByText('Synced')).toBeTruthy();

  mockReadTags.mockResolvedValueOnce({});
  await user.press(screen.getByRole('button', { name: 'Next song' }));
  expect(await screen.findByText('No lyrics for this song')).toBeTruthy();
});

test('Android back leaves Lyrics before it closes Now playing', async () => {
  const handlers: ((...args: never[]) => unknown)[] = [];
  const spy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
    handlers.push(handler);
    return { remove: () => handlers.splice(handlers.indexOf(handler), 1) };
  });
  const { user } = await openFrom();
  await user.press(lyricsToggle());

  await act(async () => expect(handlers.at(-1)?.()).toBe(true));
  expect(screen.getByRole('header', { name: 'Now playing' })).toBeTruthy();

  await act(async () => expect(handlers.at(-1)?.()).toBe(true));
  await waitFor(() => expect(nowPlaying()).toBeNull());
  spy.mockRestore();
});

test('Queue switches to the Queue tab and closes Now playing', async () => {
  const { user, router } = await openFrom();

  await user.press(screen.getByRole('button', { name: 'Queue' }));

  await waitFor(() => expect(nowPlaying()).toBeNull());
  expect(router.getPathname()).toBe('/queue');
  expect(screen.getByRole('tab', { name: 'Queue', selected: true })).toBeTruthy();
});
