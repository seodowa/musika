import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { BottomSheet, SheetOption } from '@/components/bottom-sheet';
import { Touchable } from '@/components/touchable';
import { MinTouchTarget, Palette, Radius } from '@/constants/design';

type Props<T extends string> = {
  options: readonly T[];
  selected: T;
  onSelect: (option: T) => void;
};

export function SortButton<T extends string>({ options, selected, onSelect }: Props<T>) {
  const [open, setOpen] = useState(false);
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

      <BottomSheet visible={open} title="Sort by" closeLabel="Close sort menu" onClose={close}>
        <View accessibilityRole="radiogroup" accessibilityLabel="Sort by">
          {options.map((option) => {
            const on = option === selected;
            return (
              <SheetOption
                key={option}
                label={option}
                role="radio"
                state={{ checked: on }}
                strong={on}
                onPress={() => {
                  onSelect(option);
                  close();
                }}
                trailing={
                  on && (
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
                  )
                }
              />
            );
          })}
        </View>
      </BottomSheet>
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
});
