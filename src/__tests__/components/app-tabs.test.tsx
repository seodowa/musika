import { expect, jest, test } from '@jest/globals';
import { userEvent } from '@testing-library/react-native';
import { router, useNavigation } from 'expo-router';
import { act, renderRouter, screen } from 'expo-router/testing-library';
import { useEffect } from 'react';
import { Pressable, Text } from 'react-native';

import { openMemoryDb } from '../../../jest/node-sqlite';
import AppTabs from '@/components/app-tabs';
import { MINI_PLAYER_CLEARANCE } from '@/components/mini-player';
import { TAB_BAR_CLEARANCE } from '@/components/pill-tab-bar';
import { Screen, useBottomBarSpace } from '@/components/screen';
import { usePlayer } from '@/controllers/player';
import type { SongRow } from '@/models/songs';

const mockDb = openMemoryDb().db;
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));

function routes() {
  return {
    _layout: AppTabs,
    index: () => <Text>Library screen</Text>,
    search: () => <Text>Search screen</Text>,
    settings: () => <Text>Settings screen</Text>,
    'debug-tags': () => <Text>Debug screen</Text>,
  };
}

test('opens on Library with the Library tab selected', async () => {
  await renderRouter(routes());

  expect(screen.getByText('Library screen')).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'Library', selected: true })).toBeTruthy();
});

test('pressing a tab goes to its screen', async () => {
  const user = userEvent.setup();
  const router = await renderRouter(routes());

  await user.press(screen.getByRole('tab', { name: 'Search' }));

  expect(router.getPathname()).toBe('/search');
  expect(screen.getByRole('tab', { name: 'Search', selected: true })).toBeTruthy();
});

test('the pressed tab is selected before its screen draws', async () => {
  let selectedWhenDrawn: boolean | undefined;
  function Search() {
    selectedWhenDrawn ??= screen.queryByRole('tab', { name: 'Search', selected: true }) !== null;
    return <Text>Search screen</Text>;
  }
  const user = userEvent.setup();
  await renderRouter({ ...routes(), search: Search });

  await user.press(screen.getByRole('tab', { name: 'Search' }));

  expect(selectedWhenDrawn).toBe(true);
  expect(screen.getByText('Search screen')).toBeTruthy();
});

function GuardedSearch() {
  const navigation = useNavigation();
  useEffect(
    () => navigation.addListener('tabPress' as never, (e: { preventDefault: () => void }) => e.preventDefault()),
    [navigation],
  );
  return <Text>Search screen</Text>;
}

test('a screen can block its tab press', async () => {
  const user = userEvent.setup();
  const router = await renderRouter({ ...routes(), search: GuardedSearch }, { initialUrl: '/search' });
  await user.press(screen.getByRole('tab', { name: 'Library' }));

  await user.press(screen.getByRole('tab', { name: 'Search' }));

  expect(router.getPathname()).toBe('/');
  expect(screen.getByRole('tab', { name: 'Library', selected: true })).toBeTruthy();
});

test('pressing the open tab tells its screen', async () => {
  const onTabPress = jest.fn();
  function Library() {
    const navigation = useNavigation();
    useEffect(() => navigation.addListener('tabPress' as never, onTabPress), [navigation]);
    return <Text>Library screen</Text>;
  }
  const user = userEvent.setup();
  const router = await renderRouter({ ...routes(), index: Library });

  await user.press(screen.getByRole('tab', { name: 'Library' }));

  expect(onTabPress).toHaveBeenCalledTimes(1);
  expect(router.getPathname()).toBe('/');
});

test('hides the tab bar on screens that are not tabs', async () => {
  await renderRouter(routes(), { initialUrl: '/debug-tags' });

  expect(screen.getByText('Debug screen')).toBeTruthy();
  expect(screen.queryByRole('tablist')).toBeNull();
});

const glassHours: SongRow = {
  id: 1,
  title: 'Glass Hours',
  artistName: 'Northbound Static',
  albumTitle: null,
  durationMs: null,
  artworkPath: null,
  fileUri: 'content://music/glass.mp3',
};

function PlayingLibrary() {
  const { play } = usePlayer();
  return (
    <Screen title="Library">
      <Pressable accessibilityRole="button" onPress={() => play([glassHours], 0)}>
        <Text>Start</Text>
      </Pressable>
      <Text testID="room">{useBottomBarSpace()}</Text>
    </Screen>
  );
}

const bottomPadding = () => Number(screen.getByTestId('room').props.children);

test('the mini player shows above the tab bar once a song plays, and makes room for itself', async () => {
  const user = userEvent.setup();
  await renderRouter({ ...routes(), index: PlayingLibrary });
  expect(screen.queryByLabelText('Glass Hours, Northbound Static')).toBeNull();
  expect(bottomPadding()).toBe(TAB_BAR_CLEARANCE);

  await user.press(screen.getByRole('button', { name: 'Start' }));

  expect(screen.getByLabelText('Glass Hours, Northbound Static')).toBeTruthy();
  expect(bottomPadding()).toBe(TAB_BAR_CLEARANCE + MINI_PLAYER_CLEARANCE);

  await user.press(screen.getByRole('button', { name: 'Pause' }));
  expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
});

test('the mini player stays off screens that are not tabs', async () => {
  const user = userEvent.setup();
  await renderRouter({ ...routes(), index: PlayingLibrary });
  await user.press(screen.getByRole('button', { name: 'Start' }));

  await act(() => router.navigate('/debug-tags'));

  expect(screen.getByText('Debug screen')).toBeTruthy();
  expect(screen.queryByLabelText('Glass Hours, Northbound Static')).toBeNull();
});
