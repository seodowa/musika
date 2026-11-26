import { expect, jest, test } from '@jest/globals';
import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { GestureHandlerRootView, State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import * as Reanimated from 'react-native-reanimated';

import { SwipeAway } from '@/components/swipe-away';

const swipe = (translationX: number, velocityX = 0) =>
  act(() =>
    fireGestureHandler(getByGestureTestId('row-swipe'), [
      { state: State.BEGAN },
      { state: State.ACTIVE, translationX: translationX / 2 },
      { state: State.END, translationX, velocityX },
    ]),
  );

async function renderSwipe(onAway = jest.fn<() => boolean | void>()) {
  await render(
    <SwipeAway testID="row-swipe" onAway={onAway}>
      <Text>Glass Hours</Text>
    </SwipeAway>,
    { wrapper: GestureHandlerRootView },
  );
  return onAway;
}

test('a long swipe or a quick flick either way sends it away', async () => {
  const onAway = await renderSwipe();

  await swipe(-200);
  await swipe(60, 1200);

  expect(onAway).toHaveBeenCalledTimes(2);
});

test('a short, slow swipe springs back', async () => {
  const onAway = await renderSwipe();

  await swipe(60, 100);

  expect(onAway).not.toHaveBeenCalled();
});

test('a swipe calls the latest onAway, not one from an earlier render', async () => {
  const first = jest.fn<() => void>();
  const second = jest.fn<() => void>();
  await renderSwipe(first);
  await screen.rerender(
    <SwipeAway testID="row-swipe" onAway={second}>
      <Text>Glass Hours</Text>
    </SwipeAway>,
  );

  await swipe(-200);

  expect(second).toHaveBeenCalledTimes(1);
  expect(first).not.toHaveBeenCalled();
});

test('a refused swipe slides back into place', async () => {
  const timing = jest.spyOn(Reanimated, 'withTiming');
  await renderSwipe(jest.fn(() => false));
  timing.mockClear();

  await swipe(-200);

  expect(timing.mock.calls.map((call) => call[0])).toEqual([expect.any(Number), 0]);
  expect(timing.mock.calls[0][0]).toBeLessThan(0);
  timing.mockRestore();
});

test('an accepted swipe stays away', async () => {
  const timing = jest.spyOn(Reanimated, 'withTiming');
  await renderSwipe(jest.fn(() => undefined));
  timing.mockClear();

  await swipe(-200);

  expect(timing.mock.calls.map((call) => call[0])).toEqual([expect.any(Number)]);
  timing.mockRestore();
});

test('a reused row showing a different item starts back in place', async () => {
  const set = jest.fn();
  const shared = { value: 0, get: () => 0, set };
  const spy = jest.spyOn(Reanimated, 'useSharedValue').mockReturnValue(shared as never);
  await render(
    <SwipeAway testID="row-swipe" id="a" onAway={jest.fn<() => void>()}>
      <Text>Glass Hours</Text>
    </SwipeAway>,
    { wrapper: GestureHandlerRootView },
  );
  set.mockClear();

  await screen.rerender(
    <SwipeAway testID="row-swipe" id="b" onAway={jest.fn<() => void>()}>
      <Text>Afterglow</Text>
    </SwipeAway>,
  );

  expect(set).toHaveBeenCalledWith(0);
  spy.mockRestore();
});
