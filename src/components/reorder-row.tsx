import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  measure,
  useAnimatedReaction,
  useAnimatedRef,
  useFrameCallback,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type AnimatedRef,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Path } from 'react-native-svg';

import { MinTouchTarget, Palette, Radius, Space } from '@/constants/design';

const EDGE = 72;
const MAX_SCROLL_PER_FRAME = 14;

export type Reorder = {
  area: AnimatedRef<Animated.View>;
  dragging: SharedValue<boolean>;
  y: SharedValue<number>;
  frame: SharedValue<{ x: number; y: number; width: number; height: number }>;
  viewport: SharedValue<number>;
  stride: SharedValue<number>;
  origin: SharedValue<number>;
  target: SharedValue<number>;
  room: SharedValue<{ up: number; down: number }>;
  scroll: SharedValue<number>;
  start: SharedValue<number>;
};

export function useReorder(area: AnimatedRef<Animated.View>): Reorder {
  const dragging = useSharedValue(false);
  const y = useSharedValue(0);
  const frame = useSharedValue({ x: 0, y: 0, width: 0, height: 0 });
  const viewport = useSharedValue(0);
  const stride = useSharedValue(0);
  const origin = useSharedValue(0);
  const target = useSharedValue(0);
  const room = useSharedValue({ up: 0, down: 0 });
  const scroll = useSharedValue(0);
  const start = useSharedValue(0);
  return useMemo(
    () => ({ area, dragging, y, frame, viewport, stride, origin, target, room, scroll, start }),
    [area, dragging, y, frame, viewport, stride, origin, target, room, scroll, start],
  );
}

export function slotFor(origin: number, moved: number, stride: number, room: { up: number; down: number }) {
  'worklet';
  if (stride <= 0) return origin;
  return origin + Math.min(room.down, Math.max(-room.up, Math.round(moved / stride)));
}

function retarget(reorder: Reorder) {
  'worklet';
  const moved = reorder.y.get() + reorder.scroll.get() - reorder.start.get();
  const next = slotFor(reorder.origin.get(), moved, reorder.stride.get(), reorder.room.get());
  if (next === reorder.target.get()) return null;
  reorder.target.set(next);
  return next;
}

export function edgeSpeed(at: number, length: number) {
  'worklet';
  if (at < EDGE) return -MAX_SCROLL_PER_FRAME * Math.min(1, (EDGE - at) / EDGE);
  if (at > length - EDGE) return MAX_SCROLL_PER_FRAME * Math.min(1, (at - length + EDGE) / EDGE);
  return 0;
}

export function useEdgeScroll(
  reorder: Reorder,
  active: boolean,
  bottomInset: number,
  scrollBy: (delta: number) => void,
  onHover: (to: number) => void,
) {
  const { dragging, y, frame, viewport, scroll } = reorder;
  const loop = useFrameCallback(() => {
    if (!dragging.get()) return;
    const { y: top, height } = frame.get();
    const speed = edgeSpeed(top + y.get() + height / 2, viewport.get() - bottomInset);
    // A row picked up near an edge waits until the finger heads that way.
    if (speed !== 0 && Math.sign(speed) === Math.sign(y.get())) scheduleOnRN(scrollBy, speed);
  }, false);
  useEffect(() => {
    loop.setActive(active);
  }, [loop, active]);
  useAnimatedReaction(
    () => scroll.get(),
    () => {
      if (!dragging.get()) return;
      const next = retarget(reorder);
      if (next !== null) scheduleOnRN(onHover, next);
    },
  );
}

type Props = {
  testID: string;
  reorder: Reorder;
  place: number;
  above: number;
  below: number;
  gap: number;
  hidden?: boolean;
  onLift: () => void;
  onHover: (to: number) => void;
  onDrop: (to: number) => void;
  children: ReactNode;
};

export function ReorderRow({ testID, reorder, place, above, below, gap, hidden, onLift, onHover, onDrop, children }: Props) {
  const { area, dragging, y, frame, viewport, stride, origin, target, room, scroll, start } = reorder;
  const [height, setHeight] = useState(0);
  const self = useAnimatedRef<Animated.View>();
  const holding = useSharedValue(false);
  const latest = useRef({ onLift, onHover, onDrop });
  useLayoutEffect(() => {
    latest.current = { onLift, onHover, onDrop };
  });

  useEffect(
    () => () => {
      if (!holding.get()) return;
      dragging.set(false);
      latest.current.onDrop(origin.get());
    },
    [holding, dragging, origin],
  );

  const lift = () => latest.current.onLift();
  const hover = (to: number) => latest.current.onHover(to);
  const drop = (to: number) => {
    holding.set(false);
    latest.current.onDrop(to);
  };

  const drag = usePanGesture({
    testID,
    activeOffsetY: [-4, 4],
    failOffsetX: [-12, 12],
    onActivate: () => {
      'worklet';
      const row = measure(self);
      const list = measure(area);
      if (row && list) {
        frame.set({ x: row.pageX - list.pageX, y: row.pageY - list.pageY, width: row.width, height: row.height });
        viewport.set(list.height);
      }
      holding.set(true);
      dragging.set(true);
      y.set(0);
      stride.set(height > 0 ? height + gap : 0);
      origin.set(place);
      target.set(place);
      room.set({ up: above, down: below });
      start.set(scroll.get());
      scheduleOnRN(lift);
    },
    onUpdate: (event) => {
      'worklet';
      y.set(event.translationY);
      const next = retarget(reorder);
      if (next !== null) scheduleOnRN(hover, next);
    },
    onDeactivate: () => {
      'worklet';
      dragging.set(false);
      const to = target.get();
      const slot = (to - origin.get()) * stride.get() - (scroll.get() - start.get());
      y.set(withTiming(slot, undefined, (finished) => finished && scheduleOnRN(drop, to)));
    },
  });

  return (
    <Animated.View
      ref={self}
      testID={`${testID}-row`}
      onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
      style={[styles.row, hidden && styles.hidden]}>
      <View style={styles.content}>{children}</View>
      <GestureDetector gesture={drag}>
        <View testID={`${testID}-handle`} accessible={false} importantForAccessibility="no-hide-descendants" style={styles.handle}>
          {grip}
        </View>
      </GestureDetector>
    </Animated.View>
  );
}

export function LiftedRow({ reorder, children }: { reorder: Reorder; children: ReactNode }) {
  const { frame, y } = reorder;
  const float = useAnimatedStyle(() => {
    const { x, y: top, width } = frame.get();
    return { left: x, top, width, transform: [{ translateY: y.get() }] };
  });
  return (
    <Animated.View
      testID="lifted-row"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.row, styles.lifted, float]}>
      <View style={styles.content}>{children}</View>
      <View style={styles.handle}>{grip}</View>
    </Animated.View>
  );
}

const grip = (
  <Svg
    width={20}
    height={20}
    viewBox="0 0 24 24"
    fill="none"
    stroke={Palette.textMuted}
    strokeWidth={2}
    strokeLinecap="round"
    aria-hidden
    focusable={false}>
    <Path d="M5 9h14M5 15h14" />
  </Svg>
);

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, backgroundColor: Palette.background },
  hidden: { opacity: 0 },
  content: { flex: 1, minWidth: 0 },
  lifted: {
    position: 'absolute',
    backgroundColor: Palette.surface,
    borderRadius: Radius.md,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  handle: {
    width: MinTouchTarget,
    height: MinTouchTarget,
    marginRight: -Space.sm,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
