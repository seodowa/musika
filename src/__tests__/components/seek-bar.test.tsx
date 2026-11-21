import { expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { SeekBar, formatTime } from '@/components/seek-bar';

const track = () => screen.getByRole('adjustable', { name: 'Song position' });
const fillWidth = () => StyleSheet.flatten(screen.getByTestId('seek-fill').props.style).width;
const time = (text: string) => screen.getByText(text, { includeHiddenElements: true });
const at = (locationX: number) => ({ nativeEvent: { locationX } });

async function renderBar(onSeek = jest.fn(), position = 84, duration = 221) {
  await render(<SeekBar position={position} duration={duration} onSeek={onSeek} />);
  await fireEvent(track(), 'layout', { nativeEvent: { layout: { width: 200 } } });
  return onSeek;
}

test('formats seconds as minutes and seconds', () => {
  expect(formatTime(0)).toBe('0:00');
  expect(formatTime(84.9)).toBe('1:24');
  expect(formatTime(3725)).toBe('62:05');
  expect(formatTime(Number.NaN)).toBe('0:00');
});

test('shows the elapsed and total time and fills to the position', async () => {
  await renderBar();

  expect(time('1:24')).toBeTruthy();
  expect(time('3:41')).toBeTruthy();
  expect(fillWidth()).toBe(`${(84 / 221) * 100}%`);
  expect(track().props.accessibilityValue).toEqual({ text: '1:24 of 3:41' });
});

test('dragging follows the finger and seeks once, where it is let go', async () => {
  const onSeek = await renderBar();

  await fireEvent(track(), 'responderGrant', at(20));
  await fireEvent(track(), 'responderMove', at(100));
  expect(time('1:50')).toBeTruthy();
  expect(onSeek).not.toHaveBeenCalled();

  await fireEvent(track(), 'responderRelease', at(100));
  expect(onSeek).toHaveBeenCalledTimes(1);
  expect(onSeek).toHaveBeenCalledWith(110.5);
});

test('a drag that is taken away does not seek', async () => {
  const onSeek = await renderBar();

  await fireEvent(track(), 'responderGrant', at(150));
  await fireEvent(track(), 'responderTerminate');

  expect(onSeek).not.toHaveBeenCalled();
  expect(time('1:24')).toBeTruthy();
});

test('screen readers move it ten seconds at a time, within the song', async () => {
  const onSeek = await renderBar(jest.fn(), 215);

  await fireEvent(track(), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
  await fireEvent(track(), 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });

  expect(onSeek.mock.calls).toEqual([[221], [205]]);
});

test('cannot be dragged before the song length is known', async () => {
  await renderBar(jest.fn(), 0, 0);

  expect(track().props.onStartShouldSetResponder()).toBe(false);
  expect(screen.getAllByText('0:00', { includeHiddenElements: true })).toHaveLength(2);
});
