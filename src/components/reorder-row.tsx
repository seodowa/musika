import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  measure,
  useAnimatedRef,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type AnimatedRef,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Path } from 'react-native-svg';

import { MinTouchTarget, Palette, Radius, Space } from '@/constants/design';

export type Reorder = {
  y: SharedValue<number>;
  frame: SharedValue<{ x: number; y: number; width: number }>;
  area: AnimatedRef<Animated.View>;
};

export function useReorder(area: AnimatedRef<Animated.View>): Reorder {
  const y = useSharedValue(0);
  const frame = useSharedValue({ x: 0, y: 0, width: 0 });
  return useMemo(() => ({ y, frame, area }), [y, frame, area]);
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
  const { y, frame, area } = reorder;
  const [height, setHeight] = useState(0);
  const self = useAnimatedRef<Animated.View>();
  const origin = useSharedValue(place);
  const target = useSharedValue(place);
  const roomUp = useSharedValue(0);
  const roomDown = useSharedValue(0);
  const dragging = useSharedValue(false);
  const latest = useRef({ onLift, onHover, onDrop });
  useLayoutEffect(() => {
    latest.current = { onLift, onHover, onDrop };
  });
  const stride = height + gap;

  useEffect(
    () => () => {
      if (dragging.get()) latest.current.onDrop(origin.get());
    },
    [dragging, origin],
  );

  const lift = () => latest.current.onLift();
  const hover = (to: number) => latest.current.onHover(to);
  const drop = (to: number) => {
    dragging.set(false);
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
      if (row && list) frame.set({ x: row.pageX - list.pageX, y: row.pageY - list.pageY, width: row.width });
      dragging.set(true);
      y.set(0);
      origin.set(place);
      target.set(place);
      roomUp.set(above);
      roomDown.set(below);
      scheduleOnRN(lift);
    },
    onUpdate: (event) => {
      'worklet';
      y.set(event.translationY);
      const step = stride > gap ? Math.round(event.translationY / stride) : 0;
      const next = origin.get() + Math.min(roomDown.get(), Math.max(-roomUp.get(), step));
      if (next === target.get()) return;
      target.set(next);
      scheduleOnRN(hover, next);
    },
    onDeactivate: () => {
      'worklet';
      const to = target.get();
      y.set(withTiming((to - origin.get()) * stride, undefined, (finished) => finished && scheduleOnRN(drop, to)));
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
  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={Palette.textMuted} strokeWidth={2} strokeLinecap="round" aria-hidden focusable={false}>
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
