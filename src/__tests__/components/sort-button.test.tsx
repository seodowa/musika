import { expect, jest, test } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SortButton } from '@/components/sort-button';

const SORTS = ['Name', 'Artist', 'Recently played', 'Recently added'] as const;
const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, bottom: 34, left: 0, right: 0 },
};

async function renderButton(onSelect = jest.fn()) {
  const user = userEvent.setup();
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SortButton options={SORTS} selected="Recently added" onSelect={onSelect} />
    </SafeAreaProvider>,
  );
  return { user, onSelect };
}

test('is a named button that announces the current sort', async () => {
  await renderButton();

  const button = screen.getByRole('button', { name: 'Sort' });
  expect(button.props.accessibilityValue).toEqual({ text: 'Recently added' });
  expect(screen.queryByText('Sort by')).toBeNull();
});

test('opens a menu with every sort option and the current one checked', async () => {
  const { user } = await renderButton();

  await user.press(screen.getByRole('button', { name: 'Sort' }));

  expect(screen.getByRole('header', { name: 'Sort by' })).toBeTruthy();
  expect(screen.getAllByRole('radio')).toHaveLength(SORTS.length);
  expect(screen.getByRole('radio', { name: 'Recently added', checked: true })).toBeTruthy();
  expect(screen.getByRole('radio', { name: 'Name', checked: false })).toBeTruthy();
});

test('picking an option reports it and closes the menu', async () => {
  const { user, onSelect } = await renderButton();
  await user.press(screen.getByRole('button', { name: 'Sort' }));

  await user.press(screen.getByRole('radio', { name: 'Artist' }));

  expect(onSelect).toHaveBeenCalledWith('Artist');
  expect(screen.queryByText('Sort by')).toBeNull();
});

test('tapping outside closes the menu without changing the sort', async () => {
  const { user, onSelect } = await renderButton();
  await user.press(screen.getByRole('button', { name: 'Sort' }));

  await user.press(screen.getByRole('button', { name: 'Close sort menu' }));

  expect(onSelect).not.toHaveBeenCalled();
  expect(screen.queryByText('Sort by')).toBeNull();
});
