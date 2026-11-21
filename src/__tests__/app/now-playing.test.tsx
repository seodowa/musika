import { expect, jest, test } from '@jest/globals';
import { fireEvent, userEvent } from '@testing-library/react-native';
import { router as appRouter } from 'expo-router';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Pressable, Text } from 'react-native';

import { fakeAudio } from '../../../jest/fake-audio';
import { openMemoryDb } from '../../../jest/node-sqlite';
import NowPlayingScreen from '@/app/now-playing';
import AppTabs from '@/components/app-tabs';
import { usePlayer } from '@/controllers/player';
import type { SongRow } from '@/models/songs';

const mockDb = openMemoryDb().db;
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));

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
    profile: () => <Start name="Profile" />,
    'now-playing': NowPlayingScreen,
  };
}

async function openFrom(initialUrl = '/') {
  const user = userEvent.setup();
  const router = await renderRouter(routes(), { initialUrl });
  await user.press(screen.getByRole('button', { name: /screen$/ }));
  await user.press(screen.getByRole('button', { name: 'Glass Hours, Northbound Static' }));
  return { user, router };
}

test('tapping the mini player opens Now playing for the current song, without the tab bar', async () => {
  const { router } = await openFrom();

  expect(router.getPathname()).toBe('/now-playing');
  expect(screen.getByRole('header', { name: 'Now playing' })).toBeTruthy();
  expect(screen.getByText('Glass Hours')).toBeTruthy();
  expect(screen.getByText('Northbound Static')).toBeTruthy();
  expect(screen.queryByRole('tablist')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Glass Hours, Northbound Static' })).toBeNull();
});

test('closing goes back to the tab it was opened from', async () => {
  const { user, router } = await openFrom('/search');

  await user.press(screen.getByRole('button', { name: 'Close Now playing' }));

  await waitFor(() => expect(router.getPathname()).toBe('/search'));
  expect(screen.getByRole('tab', { name: 'Search', selected: true })).toBeTruthy();
});

test('an unknown starting point closes to Library', async () => {
  const { user, router } = await openFrom('/search');
  await act(() => appRouter.navigate('/now-playing?from=debug-tags'));

  await user.press(screen.getByRole('button', { name: 'Close Now playing' }));

  await waitFor(() => expect(router.getPathname()).toBe('/'));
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

test('with nothing playing, Now playing goes to Library', async () => {
  const router = await renderRouter(routes(), { initialUrl: '/now-playing' });

  expect(router.getPathname()).toBe('/');
  expect(screen.getByText('Library screen')).toBeTruthy();
});
