import { expect, jest, test } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { LibraryRow } from '@/components/library-row';

test('shows the title and subtitle, read as one item', async () => {
  await render(<LibraryRow title="Late Drive" subtitle="42 songs" artworkPath={null} />);

  expect(screen.getByText('Late Drive')).toBeTruthy();
  expect(screen.getByText('42 songs')).toBeTruthy();
  expect(screen.getByLabelText('Late Drive, 42 songs').props.accessible).toBe(true);
  expect(screen.queryByRole('button')).toBeNull();
});

test('is a named button when it can be opened', async () => {
  const onPress = jest.fn();
  const user = userEvent.setup();
  await render(<LibraryRow title="Late Drive" subtitle="42 songs" artworkPath={null} onPress={onPress} />);

  await user.press(screen.getByRole('button', { name: 'Late Drive, 42 songs' }));

  expect(onPress).toHaveBeenCalledTimes(1);
});

test('uses round artwork for artists', async () => {
  await render(<LibraryRow title="Northbound Static" subtitle="12 songs" artworkPath={null} round />);

  const art = screen.getByTestId('artwork-placeholder', { includeHiddenElements: true });
  expect(StyleSheet.flatten(art.props.style).borderRadius).toBe(28);
});

test('keeps long titles to one line', async () => {
  await render(<LibraryRow title="A very long playlist name that will not fit" subtitle="1 song" artworkPath={null} />);

  expect(screen.getByText('A very long playlist name that will not fit').props.numberOfLines).toBe(1);
});
