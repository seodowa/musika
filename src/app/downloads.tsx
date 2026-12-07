import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Alert, BackHandler, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Artwork } from '@/components/artwork';
import { FilterChips } from '@/components/filter-chips';
import { Screen } from '@/components/screen';
import { Touchable } from '@/components/touchable';
import { useDownloadPrefs } from '@/controllers/download-prefs';
import { formatBytes, useDownloadedSongs } from '@/controllers/downloaded-songs';
import { useDownloadsInProgress } from '@/controllers/downloads-in-progress';
import { MinTouchTarget, Palette, Radius, Space, Type } from '@/constants/design';
import type { DownloadedSong } from '@/models/download-files';
import type { Quality } from '@/models/musika-api';

const QUALITIES = { Normal: 'normal', High: 'high' } as const satisfies Record<string, Quality>;
type QualityLabel = keyof typeof QUALITIES;
const QUALITY_LABELS = Object.keys(QUALITIES) as QualityLabel[];
const labelFor = (quality: Quality) => QUALITY_LABELS.find((label) => QUALITIES[label] === quality) ?? 'Normal';

function InProgress() {
  const { rows, allLabel, toggleAll } = useDownloadsInProgress();
  if (rows.length === 0) return null;

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text accessibilityRole="header" style={styles.heading}>
          In progress
        </Text>
        <Touchable accessibilityRole="button" onPress={toggleAll} style={styles.textButton}>
          <Text style={styles.textButtonText}>{allLabel}</Text>
        </Touchable>
      </View>
      {rows.map((row) => (
        <View key={row.id} accessible accessibilityLabel={`${row.title}, ${row.status}`} style={styles.item}>
          <Artwork uri={row.artworkUrl} size={44} radius={Radius.sm} />
          <View style={styles.itemText}>
            <Text numberOfLines={1} style={styles.itemTitle}>
              {row.title}
            </Text>
            <Text numberOfLines={2} style={styles.itemStatus}>
              {row.status}
            </Text>
            <View style={styles.track}>
              <View style={[styles.bar, { width: `${Math.round(row.fraction * 100)}%` }]} />
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

function Downloaded({ songs, onRemove }: { songs: DownloadedSong[]; onRemove: (song: DownloadedSong) => void }) {
  if (songs.length === 0) return null;
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>
        Downloaded
      </Text>
      {songs.map((song) => {
        const meta = [song.artist, formatBytes(song.bytes)].filter(Boolean).join(' · ');
        return (
          <View key={song.id} style={styles.item}>
            <View accessible accessibilityLabel={`${song.title}, ${meta}`} style={styles.itemMain}>
              <Artwork uri={song.artworkPath} size={44} radius={Radius.sm} />
              <View style={styles.itemText}>
                <Text numberOfLines={1} style={styles.itemTitle}>
                  {song.title}
                </Text>
                <Text numberOfLines={1} style={styles.itemStatus}>
                  {meta}
                </Text>
              </View>
            </View>
            <Touchable
              accessibilityRole="button"
              accessibilityLabel={`Remove download of ${song.title}`}
              onPress={() => onRemove(song)}
              style={styles.remove}>
              <Svg
                width={18}
                height={18}
                viewBox="0 0 24 24"
                fill="none"
                stroke={Palette.textMuted}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
                focusable={false}>
                <Path d="M4 7h16" />
                <Path d="M10 11v6" />
                <Path d="M14 11v6" />
                <Path d="M6 7l1 13h10l1-13" />
                <Path d="M9 7V4h6v3" />
              </Svg>
            </Touchable>
          </View>
        );
      })}
    </View>
  );
}

export default function DownloadsScreen() {
  const { prefs, error, change } = useDownloadPrefs();
  const downloaded = useDownloadedSongs();
  const songs = downloaded.songs ?? [];
  const used = downloaded.free === null ? 0 : downloaded.bytes / (downloaded.bytes + downloaded.free || 1);

  const confirmRemove = (song: DownloadedSong) =>
    Alert.alert(`Remove ${song.title}?`, 'It leaves your library, playlists and Recently played, and its file is deleted.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => void downloaded.remove(song.id) },
    ]);

  useFocusEffect(
    useCallback(() => {
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        router.navigate('/settings');
        return true;
      });
      return () => back.remove();
    }, []),
  );

  return (
    <Screen title="Downloads" withTabBar={false}>
      <ScrollView contentContainerStyle={styles.body}>
        <Touchable accessibilityRole="button" onPress={() => router.navigate('/settings')} style={styles.back}>
          <Text style={styles.backText}>Back to Settings</Text>
        </Touchable>
        {prefs && (
          <View style={styles.card}>
            <View style={styles.storageLine}>
              <Text style={styles.settingText}>
                {songs.length === 1 ? '1 song' : `${songs.length} songs`} · {formatBytes(downloaded.bytes)}
              </Text>
              {downloaded.free !== null && <Text style={styles.hint}>{formatBytes(downloaded.free)} free</Text>}
            </View>
            <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.storageTrack}>
              <View style={[styles.storageBar, { width: `${Math.round(used * 100)}%` }]} />
            </View>
            <View style={styles.divider} />
            <View style={styles.setting}>
              <Text importantForAccessibility="no" accessibilityElementsHidden style={styles.settingText}>
                Download on Wi-Fi only
              </Text>
              <Switch
                accessibilityLabel="Download on Wi-Fi only"
                value={prefs.wifiOnly}
                onValueChange={(wifiOnly) => change({ ...prefs, wifiOnly })}
                trackColor={{ false: Palette.surfaceStrong, true: Palette.accent }}
                thumbColor={prefs.wifiOnly ? Palette.background : Palette.text}
              />
            </View>
            <View style={styles.divider} />
            <Text importantForAccessibility="no" accessibilityElementsHidden style={styles.settingText}>
              Audio quality
            </Text>
            <FilterChips
              label="Audio quality"
              options={QUALITY_LABELS}
              selected={labelFor(prefs.quality)}
              onSelect={(label) => change({ ...prefs, quality: QUALITIES[label] })}
            />
            <Text style={styles.hint}>Normal is about 128 kbps AAC. High is about 134 kbps Opus. Applies to new downloads.</Text>
          </View>
        )}
        <InProgress />
        <Downloaded songs={songs} onRemove={confirmRemove} />
        <Text accessibilityLiveRegion="polite" style={styles.status}>
          {error ?? downloaded.error ?? ''}
        </Text>
      </ScrollView>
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
  card: { backgroundColor: Palette.surface, borderRadius: Radius.xl, padding: Space.lg, gap: Space.md },
  setting: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: MinTouchTarget },
  settingText: { ...Type.bodyStrong, color: Palette.text },
  divider: { height: 1, backgroundColor: Palette.surfaceStrong },
  hint: { ...Type.meta, color: Palette.textMuted },
  status: { ...Type.meta, color: Palette.text, minHeight: 18 },
  section: { gap: Space.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heading: { ...Type.heading, color: Palette.text },
  textButton: { minHeight: MinTouchTarget, justifyContent: 'center', paddingHorizontal: Space.sm, borderRadius: Radius.md },
  textButtonText: { ...Type.label, color: Palette.text },
  item: { flexDirection: 'row', alignItems: 'center', gap: Space.md, minHeight: 60 },
  itemMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: Space.md },
  remove: { width: MinTouchTarget, height: MinTouchTarget, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.md },
  storageLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: Space.sm },
  storageTrack: { height: 8, borderRadius: 4, backgroundColor: Palette.background, overflow: 'hidden' },
  storageBar: { height: 8, backgroundColor: Palette.accent },
  itemText: { flex: 1, minWidth: 0, gap: Space.xs },
  itemTitle: { ...Type.bodyStrong, color: Palette.text },
  itemStatus: { ...Type.meta, color: Palette.textMuted },
  track: { height: 4, borderRadius: 2, backgroundColor: Palette.surface },
  bar: { height: 4, borderRadius: 2, backgroundColor: Palette.accent },
});
