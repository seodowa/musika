import { expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { PillTabBar } from '@/components/pill-tab-bar';
import { Palette } from '@/constants/design';

test('shows the tabs in order, Library first, each named for screen readers', async () => {
  await render(<PillTabBar active="library" onSelect={() => {}} />);

  const names = screen.getAllByRole('tab').map((tab) => tab.props.accessibilityLabel);
  expect(names).toEqual(['Library', 'Queue', 'Search', 'Settings']);
});

test('marks only the active tab as selected and shows only its label', async () => {
  await render(<PillTabBar active="search" onSelect={() => {}} />);

  expect(screen.getByRole('tab', { name: 'Search', selected: true })).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'Library', selected: false })).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'Settings', selected: false })).toBeTruthy();
  expect(screen.getByText('Search')).toBeTruthy();
  expect(screen.queryByText('Library')).toBeNull();
  expect(screen.queryByText('Settings')).toBeNull();
});

test('reports the pressed tab', async () => {
  const onSelect = jest.fn();
  const user = userEvent.setup();
  await render(<PillTabBar active="library" onSelect={onSelect} />);

  await user.press(screen.getByRole('tab', { name: 'Settings' }));

  expect(onSelect).toHaveBeenCalledWith('settings');
});

test('listens to every tab’s layout, not just the active one', async () => {
  await render(<PillTabBar active="search" onSelect={() => {}} />);

  for (const tab of screen.getAllByRole('tab')) {
    expect(tab.props.onLayout).toEqual(expect.any(Function));
  }
});

test('lets the bar grow past its design width when text is scaled up', async () => {
  await render(<PillTabBar active="library" onSelect={() => {}} />);

  const style = StyleSheet.flatten(screen.getAllByRole('tab')[0].parent?.props.style);
  expect(style.width).toBeUndefined();
  expect(style.minWidth).toBe(225);
});

test('a tab changes colour while it is held', async () => {
  await render(<PillTabBar active="library" onSelect={() => {}} />);
  const search = screen.getByRole('tab', { name: 'Search' });
  const background = () => StyleSheet.flatten(search.props.style).backgroundColor;

  await fireEvent(search, 'pressIn');
  expect(background()).toBe(Palette.surfaceStrong);

  await fireEvent(search, 'pressOut');
  expect(background()).toBeUndefined();
});

test('a held tab drops its pressed colour once it is selected, so the pill shows at once', async () => {
  const { rerender } = await render(<PillTabBar active="search" onSelect={() => {}} />);
  const background = () => StyleSheet.flatten(screen.getByRole('tab', { name: 'Library' }).props.style).backgroundColor;

  await fireEvent(screen.getByRole('tab', { name: 'Library' }), 'pressIn');
  expect(background()).toBe(Palette.surfaceStrong);

  await rerender(<PillTabBar active="library" onSelect={() => {}} />);
  expect(background()).toBeUndefined();
});

test('has a thin outline that stands out from the page', async () => {
  await render(<PillTabBar active="library" onSelect={() => {}} />);
  const bar = StyleSheet.flatten(screen.getByRole('tab', { name: 'Library' }).parent?.props.style);

  expect(bar.borderWidth).toBe(1);
  expect(bar.borderColor).toBe(Palette.outline);
});
