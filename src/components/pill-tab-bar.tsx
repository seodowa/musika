import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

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

export function PillTabBar({ active, onSelect }: Props) {
  return (
    <View accessibilityRole="tablist" style={styles.bar}>
      {TABS.map(({ name, label }) => {
        const selected = name === active;
        return (
          <Pressable
            key={name}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected }}
            onPress={() => onSelect(name)}
            style={[styles.tab, selected && styles.tabSelected]}>
            <TabIcon
              name={name}
              color={selected ? Palette.onAccent : Palette.text}
              size={selected ? 20 : 22}
            />
            {selected && <Text style={styles.label}>{label}</Text>}
          </Pressable>
        );
      })}
    </View>
  );
}

const TAB_SIZE = 48;

const styles = StyleSheet.create({
  bar: {
    width: 300,
    height: 64,
    borderRadius: Radius.full,
    backgroundColor: Palette.surface,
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
    backgroundColor: Palette.accent,
    paddingHorizontal: 18,
  },
  label: {
    ...Type.label,
    color: Palette.onAccent,
  },
});
