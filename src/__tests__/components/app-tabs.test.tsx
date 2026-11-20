import { expect, test } from '@jest/globals';
import { userEvent } from '@testing-library/react-native';
import { renderRouter, screen } from 'expo-router/testing-library';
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

test('hides the tab bar on screens that are not tabs', async () => {
  await renderRouter(routes(), { initialUrl: '/debug-tags' });

  expect(screen.getByText('Debug screen')).toBeTruthy();
  expect(screen.queryByRole('tablist')).toBeNull();
});
