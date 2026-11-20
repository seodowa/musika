import { Link } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Screen } from '@/components/screen';
import { MinTouchTarget, Palette, Space, Type } from '@/constants/design';

export default function ProfileScreen() {
  return (
    <Screen title="Profile">
      <View style={styles.links}>
        <Link href="/local-folders" style={styles.link}>
          Local folders
        </Link>
        {__DEV__ && (
          <Link href="/debug-tags" style={styles.link}>
            Tags (debug)
          </Link>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  links: { marginTop: Space.lg },
  link: {
    ...Type.bodyStrong,
    color: Palette.text,
    minHeight: MinTouchTarget,
    paddingVertical: Space.md,
  },
});
