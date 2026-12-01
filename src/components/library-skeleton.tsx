import { StyleSheet, View } from 'react-native';

import { Palette, Radius, Space } from '@/constants/design';

type Props = { rows?: number; label?: string };

export function LibrarySkeleton({ rows = 6, label = 'Loading your library' }: Props) {
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} style={styles.list}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} testID="skeleton-row" style={styles.row}>
          <View style={styles.art} />
          <View style={styles.text}>
            <View style={[styles.bar, styles.title]} />
            <View style={[styles.bar, styles.subtitle]} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: Space.xs, paddingTop: Space.sm },
  row: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 14 },
  art: { width: 56, height: 56, borderRadius: Radius.md, backgroundColor: Palette.surface },
  text: { flex: 1, gap: Space.sm },
  bar: { height: 12, borderRadius: 6, backgroundColor: Palette.surface },
  title: { width: '60%', height: 14 },
  subtitle: { width: '35%' },
});
