import { expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';
import { GestureHandlerRootView, State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import * as Reanimated from 'react-native-reanimated';
import { useAnimatedRef } from 'react-native-reanimated';

import { edgeSpeed, ReorderRow, slotFor, useReorder } from '@/components/reorder-row';

const ROW_HEIGHT = 68;
const GAP = 4;
const STRIDE = ROW_HEIGHT + GAP;
const PLACE = 4;

type Handlers = { onLift: jest.Mock<() => void>; onHover: jest.Mock<(to: number) => void>; onDrop: jest.Mock<(to: number) => void> };
const handlers = (): Handlers => ({ onLift: jest.fn(), onHover: jest.fn(), onDrop: jest.fn() });

function Row({ on, above = 3, below = 3, hidden }: { on: Handlers; above?: number; below?: number; hidden?: boolean }) {
  const reorder = useReorder(useAnimatedRef());
  return (
    <ReorderRow testID="row-drag" reorder={reorder} place={PLACE} above={above} below={below} gap={GAP} hidden={hidden} {...on}>
      <Text>Glass Hours</Text>
    </ReorderRow>
  );
}

async function renderRow(room: { above?: number; below?: number } = {}) {
  const on = handlers();
  await render(<Row on={on} {...room} />, { wrapper: GestureHandlerRootView });
  await fireEvent(screen.getByTestId('row-drag-row'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: ROW_HEIGHT } },
  });
  return on;
}

const drag = (...path: number[]) =>
  act(() =>
    fireGestureHandler(getByGestureTestId('row-drag'), [
      { state: State.BEGAN },
      ...path.map((translationY) => ({ state: State.ACTIVE, translationY })),
      { state: State.END, translationY: path[path.length - 1] },
    ]),
  );

test('lifts on drag start, reports each slot it hovers, and drops once on release', async () => {
  const on = await renderRow();

  await drag(10, STRIDE / 2 + 1, STRIDE, STRIDE * 2 - 10);

  expect(on.onLift).toHaveBeenCalledTimes(1);
  expect(on.onHover.mock.calls).toEqual([[PLACE + 1], [PLACE + 2]]);
  expect(on.onDrop.mock.calls).toEqual([[PLACE + 2]]);
});

test('the drop comes after every hover', async () => {
  const on = await renderRow();

  await drag(10, STRIDE, STRIDE * 2);

  const lastHover = Math.max(...on.onHover.mock.invocationCallOrder);
  expect(on.onDrop.mock.invocationCallOrder[0]).toBeGreaterThan(lastHover);
});

test('dragging up hovers and drops above', async () => {
  const on = await renderRow();

  await drag(-10, -(STRIDE / 2 + 1));

  expect(on.onDrop.mock.calls).toEqual([[PLACE - 1]]);
});

test('a short drag, or one back to the start, drops where it began', async () => {
  const on = await renderRow();

  await drag(10, 20, 30);
  await drag(10, STRIDE * 2, 5);

  expect(on.onDrop.mock.calls).toEqual([[PLACE], [PLACE]]);
});

test('stops at the end of the upcoming songs, either way', async () => {
  const on = await renderRow({ above: 0, below: 1 });

  await drag(10, STRIDE, STRIDE * 3);
  await drag(-10, -STRIDE, -STRIDE * 2);

  expect(on.onDrop.mock.calls).toEqual([[PLACE + 1], [PLACE]]);
});

test('on release the floating copy settles into the slot it lands in', async () => {
  const timing = jest.spyOn(Reanimated, 'withTiming');
  await renderRow();
  timing.mockClear();

  await drag(10, STRIDE * 0.7);

  expect(timing.mock.calls.map((call) => call[0])).toEqual([STRIDE]);
  timing.mockRestore();
});

test('the drop slot counts the finger and the rows the list scrolled past, within the room', () => {
  const room = { up: 2, down: 5 };
  expect(slotFor(4, 10 + STRIDE * 2, STRIDE, room)).toBe(6);
  expect(slotFor(4, STRIDE * 2 - STRIDE * 2, STRIDE, room)).toBe(4);
  expect(slotFor(4, STRIDE * 20, STRIDE, room)).toBe(9);
  expect(slotFor(4, -STRIDE * 20, STRIDE, room)).toBe(2);
  expect(slotFor(4, STRIDE * 3, 0, room)).toBe(4);
});

test('the list scrolls faster the closer the floating row gets to an edge, and not in the middle', () => {
  expect(edgeSpeed(300, 600)).toBe(0);
  expect(edgeSpeed(36, 600)).toBeLessThan(0);
  expect(edgeSpeed(0, 600)).toBeLessThan(edgeSpeed(36, 600));
  expect(edgeSpeed(600, 600)).toBeGreaterThan(edgeSpeed(564, 600));
  expect(edgeSpeed(564, 600)).toBeGreaterThan(0);
  expect(edgeSpeed(-500, 600)).toBe(edgeSpeed(0, 600));
});

test('the handle is hidden from screen readers, which use the row actions instead', async () => {
  await renderRow();

  expect(screen.getByTestId('row-drag-handle', { includeHiddenElements: true }).props.importantForAccessibility).toBe(
    'no-hide-descendants',
  );
});

test('a drag calls the latest onDrop, not one from an earlier render', async () => {
  const first = await renderRow();
  const second = jest.fn<(to: number) => void>();
  await screen.rerender(<Row on={{ ...first, onDrop: second }} />);

  await drag(10, STRIDE);

  expect(second).toHaveBeenCalledWith(PLACE + 1);
  expect(first.onDrop).not.toHaveBeenCalled();
});

test('a hidden row is the gap the floating copy will drop into', async () => {
  await render(<Row on={handlers()} hidden />, { wrapper: GestureHandlerRootView });

  expect(StyleSheet.flatten(screen.getByTestId('row-drag-row').props.style).opacity).toBe(0);
});
