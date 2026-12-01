import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { BackHandler, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { Artwork } from '@/components/artwork';
import { FilterChips } from '@/components/filter-chips';
import { Screen } from '@/components/screen';
import { Touchable } from '@/components/touchable';
import { useDownloadPrefs } from '@/controllers/download-prefs';
import { useDownloadsInProgress } from '@/controllers/downloads-in-progress';
import { MinTouchTarget, Palette, Radius, Space, Type } from '@/constants/design';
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

export default function DownloadsScreen() {
  const { prefs, error, change } = useDownloadPrefs();

  useFocusEffect(
    useCallback(() => {
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        router.navigate('/search');
        return true;
      });
      return () => back.remove();
    }, []),
  );

  return (
    <Screen title="Downloads" withTabBar={false}>
      <ScrollView contentContainerStyle={styles.body}>
        <Touchable accessibilityRole="button" onPress={() => router.navigate('/search')} style={styles.back}>
          <Text style={styles.backText}>Back to Search</Text>
        </Touchable>
        {prefs && (
          <View style={styles.card}>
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
        <Text accessibilityLiveRegion="polite" style={styles.status}>
          {error ?? ''}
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
  itemText: { flex: 1, minWidth: 0, gap: Space.xs },
  itemTitle: { ...Type.bodyStrong, color: Palette.text },
  itemStatus: { ...Type.meta, color: Palette.textMuted },
  track: { height: 4, borderRadius: 2, backgroundColor: Palette.surface },
  bar: { height: 4, borderRadius: 2, backgroundColor: Palette.accent },
});
