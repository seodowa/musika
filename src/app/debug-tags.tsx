import { File } from 'expo-file-system';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Touchable } from '@/components/touchable';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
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
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.content}>
        <Touchable
          accessibilityRole="button"
          onPress={() => router.navigate('/profile')}
          style={styles.back}>
          <ThemedText type="smallBold">Back to Profile</ThemedText>
        </Touchable>
        <ThemedText type="subtitle" accessibilityRole="header">
          Tag reader
        </ThemedText>
        <Touchable accessibilityRole="button" onPress={pickAndRead} style={styles.button}>
          <ThemedText type="smallBold">Pick an audio file</ThemedText>
        </Touchable>
        {result && 'error' in result && <ThemedText>Error: {result.error}</ThemedText>}
        {result && 'tags' in result && (
          <ThemedView style={styles.rows}>
            <ThemedText type="small">File: {result.name}</ThemedText>
            {FIELDS.map(({ key, label }) => (
              <ThemedText key={key}>
                {label}: {result.tags[key] ?? '(none)'}
              </ThemedText>
            ))}
          </ThemedView>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1, padding: Spacing.three, gap: Spacing.three },
  back: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  button: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: Spacing.three,
    borderRadius: 14,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  rows: { gap: Spacing.two },
});
