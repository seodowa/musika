import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Path } from 'react-native-svg';

import { MinTouchTarget, Palette, Radius, Space } from '@/constants/design';

type Props = {
  testID: string;
  place: number;
  gap: number;
  onMove: (steps: number) => boolean | void;
  onDrag?: (dragging: boolean) => void;
  children: ReactNode;
};

export function ReorderRow({ testID, place, gap, onMove, onDrag, children }: Props) {
  const [height, setHeight] = useState(0);
  const offset = useSharedValue(0);
  const follow = useAnimatedStyle(() => ({ transform: [{ translateY: offset.get() }] }));
  const latest = useRef({ onMove, onDrag });
  useEffect(() => {
    latest.current = { onMove, onDrag };
  });
  useEffect(() => {
    offset.set(0);
  }, [offset, place]);

  const dragging = (on: boolean) => latest.current.onDrag?.(on);
  const move = (steps: number) => {
    if (latest.current.onMove(steps) === false) offset.set(withTiming(0));
  };
  const stride = height + gap;

  const drag = usePanGesture({
    testID,
    activeOffsetY: [-4, 4],
    failOffsetX: [-12, 12],
    onActivate: () => {
      'worklet';
      scheduleOnRN(dragging, true);
    },
    onUpdate: (event) => {
      'worklet';
      offset.set(event.translationY);
    },
    onDeactivate: (event) => {
      'worklet';
      scheduleOnRN(dragging, false);
      const steps = stride > gap ? Math.round(event.translationY / stride) : 0;
      if (steps === 0) offset.set(withTiming(0));
      else scheduleOnRN(move, steps);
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
