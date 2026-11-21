import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import { pressedColor } from '@/components/touchable';
import { Palette, Radius, Space, Type } from '@/constants/design';

export type TabName = 'library' | 'search' | 'profile';

const TABS: { name: TabName; label: string }[] = [
  { name: 'library', label: 'Library' },
  { name: 'search', label: 'Search' },
  { name: 'profile', label: 'Profile' },
];

function TabIcon({ name, color, size }: { name: TabName; color: string; size: number }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable={false}>
      {name === 'library' && <Path d="M4 4v16M9 4v16M14 4l5 16" />}
      {name === 'search' && (
        <>
          <Circle cx={11} cy={11} r={7} />
          <Path d="M21 21l-4.3-4.3" />
        </>
      )}
      {name === 'profile' && (
        <>
          <Circle cx={12} cy={8} r={4} />
          <Path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
        </>
      )}
    </Svg>
  );
}

type Props = {
  active: TabName;
  onSelect: (name: TabName) => void;
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const SLIDE = { duration: 240, easing: Easing.out(Easing.cubic) };

const TAB_TRANSITION = LinearTransition.duration(SLIDE.duration).easing(SLIDE.easing);

type TabProps = {
  name: TabName;
  label: string;
  selected: boolean;
  onPress: () => void;
  onLayout: (event: LayoutChangeEvent) => void;
};

function Tab({ name, label, selected, onPress, onLayout }: TabProps) {
  const on = useSharedValue(selected ? 1 : 0);
  const [pressed, setPressed] = useState(false);
  const [wasSelected, setWasSelected] = useState(selected);
  if (selected !== wasSelected) {
    setWasSelected(selected);
    setPressed(false);
  }

  useEffect(() => {
    on.set(withTiming(selected ? 1 : 0, SLIDE));
  }, [on, selected]);

  const lightIcon = useAnimatedStyle(() => ({ opacity: 1 - on.get() }));
  const darkIcon = useAnimatedStyle(() => ({ opacity: on.get() }));
  const iconSize = selected ? 20 : 22;

  return (
    <AnimatedPressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      onLayout={onLayout}
      layout={TAB_TRANSITION}
      style={[styles.tab, selected && styles.tabSelected, pressed && { backgroundColor: pressedColor(selected ? 'accent' : 'surface') }]}>
      <View>
        <Animated.View style={lightIcon}>
          <TabIcon name={name} color={Palette.text} size={iconSize} />
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, darkIcon]}>
          <TabIcon name={name} color={Palette.onAccent} size={iconSize} />
        </Animated.View>
      </View>
      {selected && (
        <Animated.Text entering={FadeIn.duration(SLIDE.duration)} style={styles.label}>
          {label}
        </Animated.Text>
      )}
    </AnimatedPressable>
  );
}

export function PillTabBar({ active, onSelect }: Props) {
  const pillX = useSharedValue(0);
  const pillWidth = useSharedValue(0);
  const placed = useRef(false);

  const pillStyle = useAnimatedStyle(() => ({
    width: pillWidth.get(),
    transform: [{ translateX: pillX.get() }],
  }));

  const movePill = (event: LayoutChangeEvent) => {
    const { x, width } = event.nativeEvent.layout;
    if (placed.current) {
      pillX.set(withTiming(x, SLIDE));
      pillWidth.set(withTiming(width, SLIDE));
    } else {
      pillX.set(x);
      pillWidth.set(width);
      placed.current = true;
    }
  };

  return (
    <View accessibilityRole="tablist" style={styles.bar}>
      <Animated.View pointerEvents="none" style={[styles.pill, pillStyle]} />
      {TABS.map(({ name, label }) => (
        <Tab
          key={name}
          name={name}
          label={label}
          selected={name === active}
          onPress={() => onSelect(name)}
          onLayout={(event) => {
            if (name === active) movePill(event);
          }}
        />
      ))}
    </View>
  );
}

const TAB_SIZE = 48;
const BAR_HEIGHT = 64;
const BAR_BORDER = 1;
export const TAB_BAR_GAP = 24;
export const TAB_BAR_CLEARANCE = BAR_HEIGHT + TAB_BAR_GAP;

const styles = StyleSheet.create({
  bar: {
    minWidth: 225,
    height: BAR_HEIGHT,
    borderRadius: Radius.full,
    backgroundColor: Palette.surface,
    borderWidth: BAR_BORDER,
    borderColor: Palette.outline,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Space.sm,
  },
  tab: {
    minWidth: TAB_SIZE,
    height: TAB_SIZE,
    borderRadius: Radius.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Space.sm,
  },
  tabSelected: {
    paddingHorizontal: 18,
  },
  pill: {
    position: 'absolute',
    top: (BAR_HEIGHT - TAB_SIZE) / 2 - BAR_BORDER,
    left: -BAR_BORDER,
    height: TAB_SIZE,
    borderRadius: Radius.full,
    backgroundColor: Palette.accent,
  },
  label: {
    ...Type.label,
    color: Palette.onAccent,
  },
});
