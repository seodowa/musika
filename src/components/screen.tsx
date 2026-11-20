import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TAB_BAR_CLEARANCE } from '@/components/pill-tab-bar';
import { Palette, Space, Type } from '@/constants/design';

export const SCREEN_GUTTER = Space.xl;

type Props = {
  title: string;
  eyebrow?: string;
  children?: ReactNode;
};

export function Screen({ title, eyebrow, children }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.screen,
        { paddingTop: insets.top, paddingBottom: insets.bottom + TAB_BAR_CLEARANCE },
      ]}>
      {eyebrow && <Text style={styles.eyebrow}>{eyebrow}</Text>}
      <Text accessibilityRole="header" style={[styles.title, eyebrow && styles.titleUnderEyebrow]}>
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Palette.background, paddingHorizontal: SCREEN_GUTTER },
  eyebrow: { ...Type.meta, color: Palette.textMuted, marginTop: Space.xxl },
  title: { ...Type.display, color: Palette.text, marginTop: Space.xxl },
  titleUnderEyebrow: { marginTop: Space.xs },
});
