import { expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView, State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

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
  onStop: () => {},
};

test('tapping the song opens Now playing', async () => {
  const onOpen = jest.fn();
  await render(<MiniPlayer {...props} onOpen={onOpen} />, { wrapper: GestureHandlerRootView });
  const song = screen.getByRole('button', { name: 'Glass Hours, Northbound Static' });

  await userEvent.setup().press(song);

  expect(song.props.accessibilityHint).toBe('Opens Now playing');
  expect(onOpen).toHaveBeenCalledTimes(1);
});

test('reads the song and its artist as one item', async () => {
  await render(<MiniPlayer {...props} />, { wrapper: GestureHandlerRootView });

  expect(screen.getByLabelText('Glass Hours, Northbound Static')).toBeTruthy();
  expect(screen.getByText('Glass Hours')).toBeTruthy();
  expect(screen.getByText('Northbound Static')).toBeTruthy();
});

test('a song with no artist says Unknown artist', async () => {
  await render(<MiniPlayer {...props} artist={null} />, { wrapper: GestureHandlerRootView });

  expect(screen.getByLabelText('Glass Hours, Unknown artist')).toBeTruthy();
});

test('the button pauses while playing and plays while paused', async () => {
  const onToggle = jest.fn();
  const user = userEvent.setup();
  const { rerender } = await render(<MiniPlayer {...props} onToggle={onToggle} />, { wrapper: GestureHandlerRootView });

  await user.press(screen.getByRole('button', { name: 'Pause' }));
  expect(onToggle).toHaveBeenCalledTimes(1);

  await rerender(<MiniPlayer {...props} playing={false} onToggle={onToggle} />);
  expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
});

test('the progress line fills to how far the song has played, kept between empty and full', async () => {
  const fill = () => StyleSheet.flatten(screen.getByTestId('mini-player-progress', { includeHiddenElements: true }).props.style).width;
  const { rerender } = await render(<MiniPlayer {...props} />, { wrapper: GestureHandlerRootView });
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
  await render(<MiniPlayer {...props} onPrevious={onPrevious} onNext={onNext} />, { wrapper: GestureHandlerRootView });

  await user.press(screen.getByRole('button', { name: 'Previous song' }));
  await user.press(screen.getByRole('button', { name: 'Next song' }));

  expect(onPrevious).toHaveBeenCalledTimes(1);
  expect(onNext).toHaveBeenCalledTimes(1);
});

test('has a thin outline that stands out from the page', async () => {
  await render(<MiniPlayer {...props} />, { wrapper: GestureHandlerRootView });
  const card = StyleSheet.flatten(screen.getByLabelText('Glass Hours, Northbound Static').parent?.props.style);

  expect(card.borderWidth).toBe(1);
  expect(card.borderColor).toBe(Palette.outline);
});

test('previous and next can be turned off while a song loads', async () => {
  const onPrevious = jest.fn();
  const onNext = jest.fn();
  const user = userEvent.setup();
  await render(<MiniPlayer {...props} canSkip={false} onPrevious={onPrevious} onNext={onNext} />, { wrapper: GestureHandlerRootView });

  await user.press(screen.getByRole('button', { name: 'Previous song', disabled: true }));
  await user.press(screen.getByRole('button', { name: 'Next song', disabled: true }));

  expect(onPrevious).not.toHaveBeenCalled();
  expect(onNext).not.toHaveBeenCalled();
});

const swipe = (translationX: number, velocityX = 0) =>
  act(() =>
    fireGestureHandler(getByGestureTestId('mini-player-swipe'), [
      { state: State.BEGAN },
      { state: State.ACTIVE, translationX: translationX / 2 },
      { state: State.END, translationX, velocityX },
    ]),
  );

test('swiping the mini player away in either direction stops playback', async () => {
  const onStop = jest.fn();
  await render(<MiniPlayer {...props} onStop={onStop} />, { wrapper: GestureHandlerRootView });

  await swipe(-200);
  await swipe(200);

  expect(onStop).toHaveBeenCalledTimes(2);
});

test('a short, slow swipe springs back and keeps playing', async () => {
  const onStop = jest.fn();
  await render(<MiniPlayer {...props} onStop={onStop} />, { wrapper: GestureHandlerRootView });

  await swipe(60, 100);

  expect(onStop).not.toHaveBeenCalled();
});

test('a quick flick counts as a swipe even if short', async () => {
  const onStop = jest.fn();
  await render(<MiniPlayer {...props} onStop={onStop} />, { wrapper: GestureHandlerRootView });

  await swipe(60, 1200);

  expect(onStop).toHaveBeenCalledTimes(1);
});

test('screen readers can stop playback from the song', async () => {
  const onStop = jest.fn();
  await render(<MiniPlayer {...props} onStop={onStop} />, { wrapper: GestureHandlerRootView });
  const song = screen.getByRole('button', { name: 'Glass Hours, Northbound Static' });

  expect(song.props.accessibilityActions).toEqual([{ name: 'stop', label: 'Stop playback' }]);
  await fireEvent(song, 'accessibilityAction', { nativeEvent: { actionName: 'stop' } });

  expect(onStop).toHaveBeenCalledTimes(1);
});
