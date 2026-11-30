import type { FlashListRef } from '@shopify/flash-list';
import { useNavigation } from 'expo-router';
import { useEffect, type ReactNode, type RefObject } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MINI_PLAYER_CLEARANCE } from '@/components/mini-player';
import { TAB_BAR_CLEARANCE } from '@/components/pill-tab-bar';
import { Palette, Space, Type } from '@/constants/design';
import { useMiniPlayerShown } from '@/controllers/player';

export const SCREEN_GUTTER = Space.xl;

type Props = {
  title: string;
  eyebrow?: string;
  withTabBar?: boolean;
  action?: ReactNode;
  children?: ReactNode;
};

export function useBottomBarSpace() {
  const insets = useSafeAreaInsets();
  const miniPlayer = useMiniPlayerShown();
  return insets.bottom + TAB_BAR_CLEARANCE + (miniPlayer ? MINI_PLAYER_CLEARANCE : 0);
}

export function useStopScrollOnBlur<T>(list: RefObject<FlashListRef<T> | null>) {
  const navigation = useNavigation();
  useEffect(
    () =>
      navigation.addListener('blur', () => {
        const offset = list.current?.getAbsoluteLastScrollOffset();
        // A scroll to where the list already is cancels a fling that would otherwise carry on off screen.
        if (offset !== undefined) list.current?.scrollToOffset({ offset, animated: false });
      }),
    [navigation, list],
  );
}

export function Screen({ title, eyebrow, withTabBar = true, action, children }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.screen,
        { paddingTop: insets.top, paddingBottom: withTabBar ? 0 : insets.bottom },
      ]}>
      <View style={styles.header}>
        <View style={styles.headings}>
          {eyebrow && <Text style={styles.eyebrow}>{eyebrow}</Text>}
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
        </View>
        {action}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Palette.background, paddingHorizontal: SCREEN_GUTTER },
  header: {
    marginTop: Space.xxl,
    marginBottom: Space.md,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: Space.md,
  },
  headings: { flex: 1, gap: Space.xs },
  eyebrow: { ...Type.meta, color: Palette.textMuted },
  title: { ...Type.display, color: Palette.text },
});
