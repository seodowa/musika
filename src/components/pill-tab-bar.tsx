import { useEffect, useRef, useState, type ReactNode } from 'react';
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
import { TABS, type TabName } from '@/constants/tabs';

const ICON_SHAPES: Record<TabName, ReactNode> = {
  library: <Path d="M4 4v16M9 4v16M14 4l5 16" />,
  queue: (
    <>
      <Path d="M3 6h13M3 12h13M3 18h8" />
      <Path d="M16 15l5 3-5 3z" fill="currentColor" />
    </>
  ),
  search: (
    <>
      <Circle cx={11} cy={11} r={7} />
      <Path d="M21 21l-4.3-4.3" />
    </>
  ),
  settings: (
    <>
      <Circle cx={12} cy={12} r={3} />
      <Path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </>
  ),
};

function TabIcon({ name, color, size }: { name: TabName; color: string; size: number }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      color={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable={false}>
      {ICON_SHAPES[name]}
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
