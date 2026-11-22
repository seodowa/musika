import { expect, jest, test } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { PlayerControls } from '@/components/player-controls';
import type { Repeat } from '@/controllers/player';

async function renderControls(overrides: Partial<{ playing: boolean; shuffle: boolean; repeat: Repeat; canSkip: boolean }> = {}) {
  const handlers = {
    onToggle: jest.fn(),
    onPrevious: jest.fn(),
    onNext: jest.fn(),
    onShuffle: jest.fn(),
    onRepeat: jest.fn(),
  };
  const view = await render(<PlayerControls playing shuffle={false} repeat="off" {...overrides} {...handlers} />);
  return { view, ...handlers };
}

const dotShown = (index: number) => StyleSheet.flatten(screen.getAllByTestId('mode-dot')[index].props.style).opacity !== 0;

test('the buttons say what they do and call through', async () => {
  const { onToggle, onPrevious, onNext, onShuffle, onRepeat } = await renderControls();
  await screen.findByRole('button', { name: 'Pause' });
  const user = userEvent.setup();

  await user.press(screen.getByRole('button', { name: 'Pause' }));
  await user.press(screen.getByRole('button', { name: 'Previous song' }));
  await user.press(screen.getByRole('button', { name: 'Next song' }));
  await user.press(screen.getByRole('switch', { name: 'Shuffle' }));
  await user.press(screen.getByRole('button', { name: 'Repeat' }));

  expect(onToggle).toHaveBeenCalledTimes(1);
  expect(onPrevious).toHaveBeenCalledTimes(1);
  expect(onNext).toHaveBeenCalledTimes(1);
  expect(onShuffle).toHaveBeenCalledWith(true);
  expect(onRepeat).toHaveBeenCalledTimes(1);
});

test('shows Play while paused', async () => {
  await renderControls({ playing: false });

  expect(await screen.findByRole('button', { name: 'Play' })).toBeTruthy();
});

test('shuffle reports its state, shows a dot when on, and turns off when pressed again', async () => {
  const { onShuffle } = await renderControls({ shuffle: true });
  const toggle = await screen.findByRole('switch', { name: 'Shuffle', checked: true });

  expect(dotShown(0)).toBe(true);
  await userEvent.setup().press(toggle);
  expect(onShuffle).toHaveBeenCalledWith(false);
});

test('repeat says which mode it is in', async () => {
  await renderControls({ repeat: 'off' });
  expect((await screen.findByRole('button', { name: 'Repeat' })).props.accessibilityValue).toEqual({ text: 'Off' });
  expect(dotShown(1)).toBe(false);
  expect(screen.queryByTestId('repeat-one')).toBeNull();
});

test('repeat one shows a dot and a 1 on the icon', async () => {
  await renderControls({ repeat: 'one' });

  expect((await screen.findByRole('button', { name: 'Repeat' })).props.accessibilityValue).toEqual({ text: 'One song' });
  expect(dotShown(1)).toBe(true);
  expect(screen.getByTestId('repeat-one')).toBeTruthy();
});

test('previous and next can be turned off while a song loads', async () => {
  const { onPrevious, onNext } = await renderControls({ canSkip: false });
  const user = userEvent.setup();

  await user.press(screen.getByRole('button', { name: 'Previous song', disabled: true }));
  await user.press(screen.getByRole('button', { name: 'Next song', disabled: true }));

  expect(onPrevious).not.toHaveBeenCalled();
  expect(onNext).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Pause', disabled: false })).toBeTruthy();
});
