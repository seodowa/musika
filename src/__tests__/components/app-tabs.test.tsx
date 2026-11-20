import { expect, jest, test } from '@jest/globals';
import { userEvent } from '@testing-library/react-native';
import { useNavigation } from 'expo-router';
import { renderRouter, screen } from 'expo-router/testing-library';
import { useEffect } from 'react';
import { Text } from 'react-native';

import AppTabs from '@/components/app-tabs';

function routes() {
  return {
    _layout: AppTabs,
    index: () => <Text>Library screen</Text>,
    search: () => <Text>Search screen</Text>,
    profile: () => <Text>Profile screen</Text>,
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
