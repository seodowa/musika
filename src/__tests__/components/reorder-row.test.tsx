import { expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { GestureHandlerRootView, State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import * as Reanimated from 'react-native-reanimated';

import { ReorderRow } from '@/components/reorder-row';

const ROW_HEIGHT = 68;
const GAP = 4;
const STRIDE = ROW_HEIGHT + GAP;

const onDrag = jest.fn<(dragging: boolean) => void>();

async function renderRow(onMove = jest.fn<(step: 1 | -1) => boolean | void>(), room = { above: 3, below: 3 }) {
  onDrag.mockClear();
  await render(
    <ReorderRow testID="row-drag" place={1} {...room} gap={GAP} onMove={onMove} onDrag={onDrag}>
      <Text>Glass Hours</Text>
    </ReorderRow>,
    { wrapper: GestureHandlerRootView },
  );
  await fireEvent(screen.getByTestId('row-drag-row'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: ROW_HEIGHT } },
  });
  return onMove;
}

const drag = (...path: number[]) =>
  act(() =>
    fireGestureHandler(getByGestureTestId('row-drag'), [
      { state: State.BEGAN },
      ...path.map((translationY) => ({ state: State.ACTIVE, translationY })),
      { state: State.END, translationY: path[path.length - 1] },
    ]),
  );

test('moves one place once the row passes half of the next row, while dragging', async () => {
  const onMove = await renderRow();

  await drag(10, 30, STRIDE / 2 + 1);

  expect(onMove.mock.calls).toEqual([[1]]);
});

test('asks for one place at a time, until the list has moved the row', async () => {
  const onMove = await renderRow();

  await drag(10, STRIDE / 2 + 1, STRIDE, STRIDE * 1.5 + 1, STRIDE * 2);

  expect(onMove.mock.calls).toEqual([[1]]);
});

test('after a refused move it stops trying for the rest of the drag', async () => {
  const onMove = await renderRow(jest.fn(() => false));

  await drag(10, STRIDE / 2 + 1, STRIDE, STRIDE * 2);

  expect(onMove.mock.calls).toEqual([[1]]);
});

test('dragging up moves it up', async () => {
  const onMove = await renderRow();

  await drag(-10, -(STRIDE / 2 + 1));

  expect(onMove.mock.calls).toEqual([[-1]]);
});

test('a drag shorter than half a row leaves it in place', async () => {
  const onMove = await renderRow();

  await drag(10, 20, 30);

  expect(onMove).not.toHaveBeenCalled();
});

test('stops at the end of the upcoming songs, either way', async () => {
  const onMove = await renderRow(undefined, { above: 0, below: 1 });

  await drag(STRIDE / 2 + 1, STRIDE, STRIDE * 2, STRIDE * 3);
  await drag(-STRIDE, -STRIDE * 2);

  expect(onMove.mock.calls).toEqual([[1]]);
});

test('says when a drag starts and ends', async () => {
  await renderRow();

  await drag(STRIDE);

  expect(onDrag.mock.calls).toEqual([[true], [false]]);
});

test('on release the row settles into its place', async () => {
  const timing = jest.spyOn(Reanimated, 'withTiming');
  await renderRow();
  timing.mockClear();

  await drag(STRIDE / 2 + 1, STRIDE * 0.7);

  expect(timing.mock.calls.map((call) => call[0])).toEqual([0]);
  timing.mockRestore();
});

test('the handle is hidden from screen readers, which use the row actions instead', async () => {
  await renderRow();

  expect(screen.getByTestId('row-drag-handle', { includeHiddenElements: true }).props.importantForAccessibility).toBe(
    'no-hide-descendants',
  );
});

test('a drag calls the latest onMove, not one from an earlier render', async () => {
  const first = await renderRow();
  const second = jest.fn<(step: 1 | -1) => boolean | void>();
  await screen.rerender(
    <ReorderRow testID="row-drag" place={1} above={3} below={3} gap={GAP} onMove={second}>
      <Text>Glass Hours</Text>
    </ReorderRow>,
  );

  await drag(10, STRIDE);

  expect(second).toHaveBeenCalledWith(1);
  expect(first).not.toHaveBeenCalled();
});
