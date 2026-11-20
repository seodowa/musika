import { expect, jest, test } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { MiniPlayer } from '@/components/mini-player';

const props = {
  title: 'Glass Hours',
  artist: 'Northbound Static',
  artworkPath: null,
  playing: true,
  progress: 0.38,
  onToggle: () => {},
};

test('reads the song and its artist as one item', async () => {
  await render(<MiniPlayer {...props} />);

  expect(screen.getByLabelText('Glass Hours, Northbound Static')).toBeTruthy();
  expect(screen.getByText('Glass Hours')).toBeTruthy();
  expect(screen.getByText('Northbound Static')).toBeTruthy();
});

test('a song with no artist says Unknown artist', async () => {
  await render(<MiniPlayer {...props} artist={null} />);

  expect(screen.getByLabelText('Glass Hours, Unknown artist')).toBeTruthy();
});

test('the button pauses while playing and plays while paused', async () => {
  const onToggle = jest.fn();
  const user = userEvent.setup();
  const { rerender } = await render(<MiniPlayer {...props} onToggle={onToggle} />);

  await user.press(screen.getByRole('button', { name: 'Pause' }));
  expect(onToggle).toHaveBeenCalledTimes(1);

  await rerender(<MiniPlayer {...props} playing={false} onToggle={onToggle} />);
  expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
});

test('the progress line fills to how far the song has played, kept between empty and full', async () => {
  const fill = () => StyleSheet.flatten(screen.getByTestId('mini-player-progress', { includeHiddenElements: true }).props.style).width;
  const { rerender } = await render(<MiniPlayer {...props} />);
  expect(fill()).toBe('38%');

  await rerender(<MiniPlayer {...props} progress={Number.NaN} />);
  expect(fill()).toBe('0%');

  await rerender(<MiniPlayer {...props} progress={1.4} />);
  expect(fill()).toBe('100%');
});
