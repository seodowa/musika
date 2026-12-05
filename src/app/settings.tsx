import { Link } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Touchable } from '@/components/touchable';
import { MinTouchTarget, Palette, Radius, Space, Type } from '@/constants/design';

export default function SettingsScreen() {
  return (
    <Screen title="Settings">
      <View style={styles.links}>
        <Link href="/server" asChild>
          <Touchable accessibilityRole="link" style={styles.link}>
            <Text style={styles.linkText}>Server</Text>
          </Touchable>
        </Link>
        <Link href="/downloads" asChild>
          <Touchable accessibilityRole="link" style={styles.link}>
            <Text style={styles.linkText}>Downloads</Text>
          </Touchable>
        </Link>
        <Link href="/local-folders" asChild>
          <Touchable accessibilityRole="link" style={styles.link}>
            <Text style={styles.linkText}>Local folders</Text>
          </Touchable>
        </Link>
        {__DEV__ && (
          <Link href="/debug-tags" asChild>
            <Touchable accessibilityRole="link" style={styles.link}>
              <Text style={styles.linkText}>Tags (debug)</Text>
            </Touchable>
          </Link>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  links: { marginTop: Space.lg },
  link: {
    minHeight: MinTouchTarget,
    justifyContent: 'center',
    paddingVertical: Space.md,
    marginHorizontal: -Space.sm,
    paddingHorizontal: Space.sm,
    borderRadius: Radius.md,
  },
  linkText: { ...Type.bodyStrong, color: Palette.text },
});
