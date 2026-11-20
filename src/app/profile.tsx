import { Link } from 'expo-router';
import { StyleSheet } from 'react-native';

import { Screen } from '@/components/screen';
import { MinTouchTarget, Palette, Space, Type } from '@/constants/design';

export default function ProfileScreen() {
  return (
    <Screen title="Profile">
      {__DEV__ && (
        <Link href="/debug-tags" style={styles.devLink}>
          Tags (debug)
        </Link>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  devLink: {
    ...Type.bodyStrong,
    color: Palette.text,
    minHeight: MinTouchTarget,
    paddingVertical: Space.md,
    marginTop: Space.lg,
  },
});
