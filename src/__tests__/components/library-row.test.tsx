import { describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { LibraryRow } from '@/components/library-row';
import { Palette } from '@/constants/design';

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

describe('with more options', () => {
  const actions = [
    { name: 'playNext', label: 'Play next', run: jest.fn() },
    { name: 'addToQueue', label: 'Add to queue', run: jest.fn() },
  ];

  async function renderRow() {
    const onPress = jest.fn();
    const onMore = jest.fn();
    await render(
      <LibraryRow title="Glass Hours" subtitle="Northbound Static" artworkPath={null} onPress={onPress} onMore={onMore} actions={actions} />,
    );
    return { onPress, onMore, user: userEvent.setup() };
  }

  test('has a named more options button next to the row', async () => {
    const { user, onMore, onPress } = await renderRow();

    await user.press(screen.getByRole('button', { name: 'More options for Glass Hours' }));

    expect(onMore).toHaveBeenCalledTimes(1);
    expect(onPress).not.toHaveBeenCalled();
  });

  test('a long press opens more options instead of playing', async () => {
    const { user, onMore, onPress } = await renderRow();

    await user.longPress(screen.getByRole('button', { name: 'Glass Hours, Northbound Static' }));

    expect(onMore).toHaveBeenCalledTimes(1);
    expect(onPress).not.toHaveBeenCalled();
  });

  test('screen readers get the actions on the row itself', async () => {
    await renderRow();
    const row = screen.getByRole('button', { name: 'Glass Hours, Northbound Static' });

    expect(row.props.accessibilityActions).toEqual([
      { name: 'playNext', label: 'Play next' },
      { name: 'addToQueue', label: 'Add to queue' },
    ]);
    fireEvent(row, 'accessibilityAction', { nativeEvent: { actionName: 'addToQueue' } });
    expect(actions[1].run).toHaveBeenCalledTimes(1);
    expect(actions[0].run).not.toHaveBeenCalled();
  });
});

test('a played song is muted and says so', async () => {
  await render(<LibraryRow title="Glass Hours" subtitle="Northbound Static" artworkPath={null} state="played" onPress={jest.fn()} />);

  const row = screen.getByRole('button', { name: 'Glass Hours, Northbound Static, played' });
  expect(row).toBeTruthy();
  expect(StyleSheet.flatten(screen.getByText('Glass Hours').props.style).color).toBe(Palette.textMuted);
});

test('the current song is marked as now playing', async () => {
  await render(<LibraryRow title="Glass Hours" subtitle="Northbound Static" artworkPath={null} state="current" onPress={jest.fn()} />);

  const row = screen.getByRole('button', { name: 'Glass Hours, Northbound Static, now playing' });
  expect(row.props.accessibilityState).toMatchObject({ selected: true });
  expect(StyleSheet.flatten(row.props.style).backgroundColor).toBe(Palette.surface);
});
