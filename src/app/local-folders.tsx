import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Alert, BackHandler, FlatList, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { Touchable } from '@/components/touchable';
import { songCount } from '@/controllers/library';
import { useLocalFolders } from '@/controllers/local-folders';
import { MinTouchTarget, Palette, Radius, Space, Type } from '@/constants/design';
import { folderName, type ScanPathRow } from '@/models/scan-paths';

export default function LocalFoldersScreen() {
  const { folders, busy, status, clearStatus, addFolder, rescan, remove } = useLocalFolders();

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

  const confirmRemove = (folder: ScanPathRow) => {
    const name = folderName(folder.uri);
    Alert.alert(
      `Remove ${name}?`,
      'Its songs leave your library, playlists and Recently played. The files stay on your phone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => remove(folder) },
      ],
    );
  };

  return (
    <Screen title="Local folders" withTabBar={false}>
      <FlatList
        data={folders ?? []}
        keyExtractor={(folder) => String(folder.id)}
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={styles.header}>
            <Touchable accessibilityRole="button" onPress={() => router.navigate('/settings')} style={styles.back}>
              <Text style={styles.backText}>Back to Settings</Text>
            </Touchable>
            <Text style={styles.intro}>
              Pick folders on this phone. Musika adds the audio files in them to your library and checks them again when
              you scan.
            </Text>
            <Touchable
              tone="accent"
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={addFolder}
              style={[styles.primary, busy && styles.disabled]}>
              <Text style={styles.primaryText}>Add folder</Text>
            </Touchable>
            <Text accessibilityLiveRegion="polite" style={styles.status}>
              {status ?? ''}
            </Text>
          </View>
        }
        ListEmptyComponent={folders ? <Text style={styles.empty}>No folders yet.</Text> : undefined}
        renderItem={({ item: folder }) => {
          const name = folderName(folder.uri);
          return (
            <View style={styles.folder}>
              <View style={styles.folderText} accessible accessibilityLabel={`${name}, ${songCount(folder.songCount)}`}>
                <Text numberOfLines={1} style={styles.folderName}>
                  {name}
                </Text>
                <Text style={styles.folderCount}>{songCount(folder.songCount)}</Text>
              </View>
              <Touchable
                tone="surface"
                accessibilityRole="button"
                accessibilityLabel={`Scan ${name} again`}
                accessibilityState={{ disabled: busy }}
                disabled={busy}
                onPress={() => rescan(folder)}
                style={[styles.secondary, busy && styles.disabled]}>
                <Text style={styles.secondaryText}>Scan</Text>
              </Touchable>
              <Touchable
                tone="surface"
                accessibilityRole="button"
                accessibilityLabel={`Remove ${name}`}
                accessibilityState={{ disabled: busy }}
                disabled={busy}
                onPress={() => confirmRemove(folder)}
                style={[styles.secondary, busy && styles.disabled]}>
                <Text style={styles.secondaryText}>Remove</Text>
              </Touchable>
            </View>
          );
        }}
      />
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
  header: { gap: Space.lg },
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
  primary: { ...button, alignSelf: 'flex-start', backgroundColor: Palette.accent },
  primaryText: { ...Type.label, color: Palette.onAccent },
  disabled: { opacity: 0.5 },
  status: { ...Type.meta, color: Palette.text, minHeight: 18 },
  empty: { ...Type.body, color: Palette.textMuted },
  folder: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, minHeight: 68 },
  folderText: { flex: 1, minWidth: 0, gap: 3 },
  folderName: { ...Type.bodyStrong, color: Palette.text },
  folderCount: { ...Type.meta, color: Palette.textMuted },
  secondary: { ...button, backgroundColor: Palette.surface },
  secondaryText: { ...Type.label, color: Palette.text },
});
