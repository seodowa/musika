import { expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { GestureHandlerRootView, State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import * as Reanimated from 'react-native-reanimated';

import { ReorderRow } from '@/components/reorder-row';

const ROW_HEIGHT = 68;
const GAP = 4;

const onDrag = jest.fn<(dragging: boolean) => void>();

async function renderRow(onMove = jest.fn<(steps: number) => boolean | void>()) {
  onDrag.mockClear();
  await render(
    <ReorderRow testID="row-drag" place={1} gap={GAP} onMove={onMove} onDrag={onDrag}>
      <Text>Glass Hours</Text>
    </ReorderRow>,
    { wrapper: GestureHandlerRootView },
  );
  await fireEvent(screen.getByTestId('row-drag-row'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: ROW_HEIGHT } },
  });
  return onMove;
}

const drag = (translationY: number) =>
  act(() =>
    fireGestureHandler(getByGestureTestId('row-drag'), [
      { state: State.BEGAN },
      { state: State.ACTIVE, translationY: translationY / 2 },
      { state: State.END, translationY },
    ]),
  );

test('dragging the handle down moves the row by the rows passed', async () => {
  const onMove = await renderRow();

  await drag(2 * (ROW_HEIGHT + GAP) + 10);

  expect(onMove).toHaveBeenCalledWith(2);
});

test('dragging up moves it up', async () => {
  const onMove = await renderRow();

  await drag(-(ROW_HEIGHT + GAP));

  expect(onMove).toHaveBeenCalledWith(-1);
});

test('a drag shorter than half a row leaves it in place', async () => {
  const onMove = await renderRow();

  await drag(20);

  expect(onMove).not.toHaveBeenCalled();
});

test('the handle is hidden from screen readers, which use the row actions instead', async () => {
  await renderRow();

  expect(screen.getByTestId('row-drag-handle', { includeHiddenElements: true }).props.importantForAccessibility).toBe(
    'no-hide-descendants',
  );
});

test('a drag calls the latest onMove, not one from an earlier render', async () => {
  const first = await renderRow();
  const second = jest.fn<(steps: number) => boolean | void>();
  await screen.rerender(
    <ReorderRow testID="row-drag" place={1} gap={GAP} onMove={second}>
      <Text>Glass Hours</Text>
    </ReorderRow>,
  );

  await drag(ROW_HEIGHT + GAP);

  expect(second).toHaveBeenCalledWith(1);
  expect(first).not.toHaveBeenCalled();
});

test('says when a drag starts and ends', async () => {
  await renderRow();

  await drag(ROW_HEIGHT + GAP);

  expect(onDrag.mock.calls).toEqual([[true], [false]]);
});

test('a short drag or a refused move slides the row back', async () => {
  const timing = jest.spyOn(Reanimated, 'withTiming');
  await renderRow(jest.fn(() => false));
  timing.mockClear();

  await drag(20);
  await drag(ROW_HEIGHT + GAP);

  expect(timing.mock.calls.map((call) => call[0])).toEqual([0, 0]);
  timing.mockRestore();
});

test('an accepted move keeps the row where it was dropped until the list reorders', async () => {
  const timing = jest.spyOn(Reanimated, 'withTiming');
  await renderRow(jest.fn(() => true));
  timing.mockClear();

  await drag(ROW_HEIGHT + GAP);

  expect(timing).not.toHaveBeenCalled();
  timing.mockRestore();
});
