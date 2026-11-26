import { expect, jest, test } from '@jest/globals';
import { act, render } from '@testing-library/react-native';
import { Text } from 'react-native';
import { GestureHandlerRootView, State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import { SwipeAway } from '@/components/swipe-away';

const swipe = (translationX: number, velocityX = 0) =>
  act(() =>
    fireGestureHandler(getByGestureTestId('row-swipe'), [
      { state: State.BEGAN },
      { state: State.ACTIVE, translationX: translationX / 2 },
      { state: State.END, translationX, velocityX },
    ]),
  );

async function renderSwipe() {
  const onAway = jest.fn();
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
