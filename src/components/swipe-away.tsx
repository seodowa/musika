import { useEffect, useRef, type ReactNode } from 'react';
import { useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

const SWIPE_DISTANCE = 120;
const SWIPE_SPEED = 800;

type Props = {
  testID: string;
  id?: string;
  onAway: () => boolean | void;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

export function SwipeAway({ testID, id, onAway, style, children }: Props) {
  const { width } = useWindowDimensions();
  const offset = useSharedValue(0);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() }] }));
  useEffect(() => {
    offset.set(0);
  }, [offset, id]);
  const latestOnAway = useRef(onAway);
  useEffect(() => {
    latestOnAway.current = onAway;
  });
  const settle = () => {
    if (latestOnAway.current() === false) offset.set(withTiming(0));
  };
  const swipe = usePanGesture({
    testID,
    activeOffsetX: [-12, 12],
    failOffsetY: [-12, 12],
    onUpdate: (event) => {
      'worklet';
      offset.set(event.translationX);
    },
    onDeactivate: (event) => {
      'worklet';
      const away = Math.abs(event.translationX) > SWIPE_DISTANCE || Math.abs(event.velocityX) > SWIPE_SPEED;
      if (!away) {
        offset.set(withTiming(0));
        return;
      }
      offset.set(
        withTiming(Math.sign(event.translationX || event.velocityX) * width, undefined, (finished) => {
          if (finished) scheduleOnRN(settle);
        }),
      );
    },
  });

  return (
    <GestureDetector gesture={swipe}>
      <Animated.View style={[style, slide]}>{children}</Animated.View>
    </GestureDetector>
  );
}
