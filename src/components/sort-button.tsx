import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { Touchable } from '@/components/touchable';
import { MinTouchTarget, Palette, Radius, Space, Type } from '@/constants/design';

type Props<T extends string> = {
  options: readonly T[];
  selected: T;
  onSelect: (option: T) => void;
};

export function SortButton<T extends string>({ options, selected, onSelect }: Props<T>) {
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const close = () => setOpen(false);

  return (
    <>
      <Touchable
        tone="surface"
        accessibilityRole="button"
        accessibilityLabel="Sort"
        accessibilityValue={{ text: selected }}
        onPress={() => setOpen(true)}
        style={styles.button}>
        <Svg
          width={20}
          height={20}
          viewBox="0 0 24 24"
          fill="none"
          stroke={Palette.text}
          strokeWidth={2}
          strokeLinecap="round"
          aria-hidden
          focusable={false}>
          <Path d="M4 7h16M7 12h10M10 17h4" />
        </Svg>
      </Touchable>

      <Modal visible={open} transparent animationType="fade" statusBarTranslucent onRequestClose={close}>
        <View style={styles.overlay}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close sort menu"
            onPress={close}
            style={StyleSheet.absoluteFill}
          />
          <View style={[styles.sheet, { paddingBottom: insets.bottom + Space.xl }]}>
            <Text accessibilityRole="header" style={styles.title}>
              Sort by
            </Text>
            <View accessibilityRole="radiogroup" accessibilityLabel="Sort by">
              {options.map((option) => {
                const on = option === selected;
                return (
                  <Touchable
                    key={option}
                    tone="surface"
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    onPress={() => {
                      onSelect(option);
                      close();
                    }}
                    style={styles.option}>
                    <Text style={[styles.optionText, on && styles.optionTextOn]}>{option}</Text>
                    {on && (
                      <Svg
                        width={20}
                        height={20}
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke={Palette.accent}
                        strokeWidth={2.5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden
                        focusable={false}>
                        <Path d="M5 12l5 5L20 7" />
                      </Svg>
                    )}
                  </Touchable>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    width: MinTouchTarget,
    height: MinTouchTarget,
    borderRadius: Radius.md,
    backgroundColor: Palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(13, 19, 33, 0.7)' },
  sheet: {
    backgroundColor: Palette.surface,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    paddingTop: Space.xl,
    paddingHorizontal: Space.xl,
    gap: Space.sm,
  },
  title: { ...Type.heading, color: Palette.text },
  option: {
    minHeight: 52,
    marginHorizontal: -Space.sm,
    paddingHorizontal: Space.sm,
    borderRadius: Radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  optionText: { ...Type.body, color: Palette.text },
  optionTextOn: { ...Type.bodyStrong },
});
