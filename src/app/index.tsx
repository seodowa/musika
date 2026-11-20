import { StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Palette, Space, Type } from '@/constants/design';

export default function LibraryScreen() {
  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <Text accessibilityRole="header" style={styles.title}>
        Library
      </Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Palette.background, paddingHorizontal: Space.xl },
  title: { ...Type.display, color: Palette.text, marginTop: Space.xxl },
});
