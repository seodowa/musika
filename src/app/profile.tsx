import { Link } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MinTouchTarget, Palette, Space, Type } from '@/constants/design';

export default function ProfileScreen() {
  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <Text accessibilityRole="header" style={styles.title}>
        Profile
      </Text>
      {__DEV__ && (
        <Link href="/debug-tags" style={styles.devLink}>
          Tags (debug)
        </Link>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Palette.background, paddingHorizontal: Space.xl },
  title: { ...Type.display, color: Palette.text, marginTop: Space.xxl },
  devLink: {
    ...Type.bodyStrong,
    color: Palette.text,
    minHeight: MinTouchTarget,
    paddingVertical: Space.md,
    marginTop: Space.lg,
  },
});
