import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TAB_BAR_CLEARANCE } from '@/components/pill-tab-bar';
import { Palette, Space, Type } from '@/constants/design';

type Props = {
  title: string;
  children?: ReactNode;
};

export function Screen({ title, children }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.screen,
        { paddingTop: insets.top, paddingBottom: insets.bottom + TAB_BAR_CLEARANCE },
      ]}>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Palette.background, paddingHorizontal: Space.xl },
  title: { ...Type.display, color: Palette.text, marginTop: Space.xxl },
});
