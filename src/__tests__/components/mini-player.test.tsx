import { expect, jest, test } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { MiniPlayer } from '@/components/mini-player';
import { Palette } from '@/constants/design';

const props = {
  title: 'Glass Hours',
  artist: 'Northbound Static',
  artworkPath: null,
  playing: true,
  progress: 0.38,
  onToggle: () => {},
  onPrevious: () => {},
  onNext: () => {},
  onOpen: () => {},
};

test('tapping the song opens Now playing', async () => {
  const onOpen = jest.fn();
  await render(<MiniPlayer {...props} onOpen={onOpen} />);
  const song = screen.getByRole('button', { name: 'Glass Hours, Northbound Static' });

  await userEvent.setup().press(song);

  expect(song.props.accessibilityHint).toBe('Opens Now playing');
  expect(onOpen).toHaveBeenCalledTimes(1);
});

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

test('previous and next skip through the queue', async () => {
  const onPrevious = jest.fn();
  const onNext = jest.fn();
  const user = userEvent.setup();
  await render(<MiniPlayer {...props} onPrevious={onPrevious} onNext={onNext} />);

  await user.press(screen.getByRole('button', { name: 'Previous song' }));
  await user.press(screen.getByRole('button', { name: 'Next song' }));

  expect(onPrevious).toHaveBeenCalledTimes(1);
  expect(onNext).toHaveBeenCalledTimes(1);
});

test('has a thin outline that stands out from the page', async () => {
  await render(<MiniPlayer {...props} />);
  const card = StyleSheet.flatten(screen.getByLabelText('Glass Hours, Northbound Static').parent?.props.style);

  expect(card.borderWidth).toBe(1);
  expect(card.borderColor).toBe(Palette.outline);
});

test('previous and next can be turned off while a song loads', async () => {
  const onPrevious = jest.fn();
  const onNext = jest.fn();
  const user = userEvent.setup();
  await render(<MiniPlayer {...props} canSkip={false} onPrevious={onPrevious} onNext={onNext} />);

  await user.press(screen.getByRole('button', { name: 'Previous song', disabled: true }));
  await user.press(screen.getByRole('button', { name: 'Next song', disabled: true }));

  expect(onPrevious).not.toHaveBeenCalled();
  expect(onNext).not.toHaveBeenCalled();
});
