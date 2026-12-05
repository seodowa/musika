import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { BackHandler, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Touchable } from '@/components/touchable';
import { useDownloadQueue } from '@/controllers/download-queue';
import { useServerSettings } from '@/controllers/server-settings';
import { MinTouchTarget, Palette, Radius, Space, Type } from '@/constants/design';

export default function ServerScreen() {
  const { wake } = useDownloadQueue();
  const wakeQueue = useCallback(() => void wake().catch(() => {}), [wake]);
  const { url, key, setUrl, setKey, busy, status, clearStatus, save, test } = useServerSettings(wakeQueue);

  useFocusEffect(
    useCallback(() => {
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        router.navigate('/settings');
        return true;
      });
      return () => {
        back.remove();
        clearStatus();
      };
    }, [clearStatus]),
  );

  return (
    <Screen title="Server" withTabBar={false}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Touchable accessibilityRole="button" onPress={() => router.navigate('/settings')} style={styles.back}>
          <Text style={styles.backText}>Back to Settings</Text>
        </Touchable>
        <Text style={styles.intro}>
          Musika searches and downloads through your own server. Ask its owner for the address and access key.
        </Text>
        <View style={styles.field}>
          <Text style={styles.label}>
            Server address
          </Text>
          <TextInput
            accessibilityLabel="Server address"
            value={url}
            onChangeText={setUrl}
            placeholder="https://music.example.com"
            placeholderTextColor={Palette.textMuted}
            keyboardType="url"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="url"
            style={styles.input}
          />
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>
            Access key
          </Text>
          <TextInput
            accessibilityLabel="Access key"
            value={key}
            onChangeText={setKey}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            textContentType="password"
            style={styles.input}
          />
        </View>
        <View style={styles.actions}>
          <Touchable
            tone="accent"
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={save}
            style={[styles.primary, busy && styles.disabled]}>
            <Text style={styles.primaryText}>Save</Text>
          </Touchable>
          <Touchable
            tone="surface"
            accessibilityRole="button"
            accessibilityLabel="Test connection"
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={test}
            style={[styles.secondary, busy && styles.disabled]}>
            <Text style={styles.secondaryText}>Test</Text>
          </Touchable>
        </View>
        <Text accessibilityLiveRegion="polite" style={styles.status}>
          {status ?? ''}
        </Text>
      </ScrollView>
    </Screen>
  );
}

const button = {
  minHeight: MinTouchTarget,
  justifyContent: 'center' as const,
  paddingHorizontal: Space.lg,
  borderRadius: Radius.md,
};

const styles = StyleSheet.create({
  body: { gap: Space.lg, paddingTop: Space.xl },
  back: {
    minHeight: MinTouchTarget,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    marginHorizontal: -Space.sm,
    paddingHorizontal: Space.sm,
    borderRadius: Radius.md,
  },
  backText: { ...Type.label, color: Palette.textMuted },
  intro: { ...Type.body, color: Palette.textMuted },
  field: { gap: Space.sm },
  label: { ...Type.label, color: Palette.text },
  input: {
    ...Type.body,
    minHeight: 52,
    borderRadius: Radius.lg,
    paddingHorizontal: Space.lg,
    backgroundColor: Palette.surface,
    color: Palette.text,
  },
  actions: { flexDirection: 'row', gap: Space.sm },
  primary: { ...button, backgroundColor: Palette.accent },
  primaryText: { ...Type.label, color: Palette.onAccent },
  secondary: { ...button, backgroundColor: Palette.surface },
  secondaryText: { ...Type.label, color: Palette.text },
  disabled: { opacity: 0.5 },
  status: { ...Type.meta, color: Palette.text, minHeight: 18 },
});
