import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Path } from 'react-native-svg';

import { MinTouchTarget, Palette, Radius, Space } from '@/constants/design';

type Step = 1 | -1;

type Props = {
  testID: string;
  place: number;
  above: number;
  below: number;
  gap: number;
  onMove: (step: Step) => boolean | void;
  onDrag?: (dragging: boolean) => void;
  children: ReactNode;
};

export function ReorderRow({ testID, place, above, below, gap, onMove, onDrag, children }: Props) {
  const [height, setHeight] = useState(0);
  const offset = useSharedValue(0);
  const moved = useSharedValue(0);
  const applied = useSharedValue(0);
  const pending = useSharedValue(false);
  const stopped = useSharedValue(false);
  const roomUp = useSharedValue(0);
  const roomDown = useSharedValue(0);
  const dragging = useSharedValue(false);
  const follow = useAnimatedStyle(() => ({ transform: [{ translateY: offset.get() }] }));
  const latest = useRef({ onMove, onDrag });
  useLayoutEffect(() => {
    latest.current = { onMove, onDrag };
  });
  const stride = height + gap;
  const shownPlace = useRef(place);
  useLayoutEffect(() => {
    const shifted = place - shownPlace.current;
    shownPlace.current = place;
    if (shifted === 0) return;
    if (dragging.get()) {
      applied.set(applied.get() + shifted);
      offset.set(offset.get() - shifted * stride);
    } else if (pending.get()) {
      offset.set(offset.get() - shifted * stride);
      offset.set(withTiming(0));
    } else {
      offset.set(0);
    }
    pending.set(false);
  }, [offset, applied, pending, dragging, place, stride]);
  useEffect(
    () => () => {
      if (dragging.get()) latest.current.onDrag?.(false);
    },
    [dragging],
  );

  const reportDrag = (on: boolean) => latest.current.onDrag?.(on);
  const step = (direction: Step) => {
    if (latest.current.onMove(direction) !== false) return;
    moved.set(moved.get() - direction);
    pending.set(false);
    stopped.set(true);
  };

  const drag = usePanGesture({
    testID,
    activeOffsetY: [-4, 4],
    failOffsetX: [-12, 12],
    onActivate: () => {
      'worklet';
      dragging.set(true);
      moved.set(0);
      applied.set(0);
      pending.set(false);
      stopped.set(false);
      roomUp.set(above);
      roomDown.set(below);
      scheduleOnRN(reportDrag, true);
    },
    onUpdate: (event) => {
      'worklet';
      const beyond = event.translationY - moved.get() * stride;
      const direction = beyond > 0 ? 1 : -1;
      const target = moved.get() + direction;
      const ready = !pending.get() && !stopped.get() && stride > gap;
      if (ready && Math.abs(beyond) > stride / 2 && target >= -roomUp.get() && target <= roomDown.get()) {
        moved.set(target);
        pending.set(true);
        scheduleOnRN(step, direction);
      }
      offset.set(event.translationY - applied.get() * stride);
    },
    onDeactivate: () => {
      'worklet';
      dragging.set(false);
      offset.set(withTiming(0));
      scheduleOnRN(reportDrag, false);
    },
  });

  return (
    <Animated.View testID={`${testID}-row`} onLayout={(event) => setHeight(event.nativeEvent.layout.height)} style={[styles.row, follow]}>
      <View style={styles.content}>{children}</View>
      <GestureDetector gesture={drag}>
        <View testID={`${testID}-handle`} accessible={false} importantForAccessibility="no-hide-descendants" style={styles.handle}>
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={Palette.textMuted} strokeWidth={2} strokeLinecap="round" aria-hidden focusable={false}>
            <Path d="M5 9h14M5 15h14" />
          </Svg>
        </View>
      </GestureDetector>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, backgroundColor: Palette.background },
  content: { flex: 1, minWidth: 0 },
  handle: {
    width: MinTouchTarget,
    height: MinTouchTarget,
    marginRight: -Space.sm,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
