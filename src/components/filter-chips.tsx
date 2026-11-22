import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Touchable } from '@/components/touchable';
import { MinTouchTarget, Palette, Radius, Space, Type } from '@/constants/design';

type Props<T extends string> = {
  label: string;
  options: readonly T[];
  selected: T;
  onSelect: (option: T) => void;
  bleed?: number;
};

export function FilterChips<T extends string>({
  label,
  options,
  selected,
  onSelect,
  bleed = 0,
}: Props<T>) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -bleed }}
      contentContainerStyle={{ paddingHorizontal: bleed }}>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.row}>
        {options.map((option) => {
          const on = option === selected;
          return (
            <Touchable
              key={option}
              tone={on ? 'accent' : 'surface'}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => onSelect(option)}
              style={[styles.chip, on && styles.chipOn]}>
              <Text style={[styles.text, on && styles.textOn]}>{option}</Text>
            </Touchable>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: Space.sm },
  chip: {
    minHeight: MinTouchTarget,
    paddingHorizontal: Space.lg,
    borderRadius: Radius.md,
    backgroundColor: Palette.surface,
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: Palette.accent },
  text: { ...Type.label, color: Palette.text },
  textOn: { color: Palette.onAccent },
});
