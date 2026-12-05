import { File } from 'expo-file-system';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Touchable } from '@/components/touchable';
import { MinTouchTarget, Palette, Radius, Space, Type } from '@/constants/design';
import { readTagsOrThrow, type AudioTags } from '@/models/audio-tags';

type Result = { name: string; tags: AudioTags } | { error: string };

const FIELDS: { key: 'title' | 'artist' | 'album'; label: string }[] = [
  { key: 'title', label: 'Title' },
  { key: 'artist', label: 'Artist' },
  { key: 'album', label: 'Album' },
];

export default function DebugTagsScreen() {
  const [result, setResult] = useState<Result | null>(null);

  if (!__DEV__) return <Redirect href="/" />;

  async function pickAndRead() {
    try {
      const picked = await File.pickFileAsync({ mimeTypes: ['audio/*'] });
      if (picked.canceled) return;
      setResult({ name: picked.result.name, tags: await readTagsOrThrow(picked.result.uri) });
    } catch (error) {
      setResult({ error: error instanceof Error ? error.message : String(error) });
    }
  }

  return (
    <Screen title="Tag reader" withTabBar={false}>
      <View style={styles.body}>
        <Touchable accessibilityRole="button" onPress={() => router.navigate('/settings')} style={styles.back}>
          <Text style={styles.backText}>Back to Settings</Text>
        </Touchable>
        <Touchable tone="accent" accessibilityRole="button" onPress={pickAndRead} style={styles.button}>
          <Text style={styles.buttonText}>Pick an audio file</Text>
        </Touchable>
        {result && 'error' in result && <Text style={styles.text}>Error: {result.error}</Text>}
        {result && 'tags' in result && (
          <View style={styles.rows}>
            <Text style={styles.meta}>File: {result.name}</Text>
            {FIELDS.map(({ key, label }) => (
              <Text key={key} style={styles.text}>
                {label}: {result.tags[key] ?? '(none)'}
              </Text>
            ))}
          </View>
        )}
      </View>
    </Screen>
  );
}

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
  button: {
    minHeight: MinTouchTarget,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: Space.lg,
    borderRadius: Radius.md,
    backgroundColor: Palette.accent,
  },
  buttonText: { ...Type.label, color: Palette.onAccent },
  rows: { gap: Space.sm },
  meta: { ...Type.meta, color: Palette.textMuted },
  text: { ...Type.body, color: Palette.text },
});
