import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { DownloadButton } from '@/components/download-button';
import { LibraryRow } from '@/components/library-row';
import { SCREEN_GUTTER } from '@/components/screen';
import { formatTime } from '@/components/seek-bar';
import { Touchable } from '@/components/touchable';
import { useResultDownloads } from '@/controllers/search';
import { MinTouchTarget, Palette, Radius, Space, Type } from '@/constants/design';
import type { RemoteSong } from '@/models/musika-api';

type Props = {
  testID: string;
  songs: RemoteSong[];
  heading: string;
  leading?: ReactElement | null;
  empty: ReactElement;
  bottom: number;
};

const songSubtitle = (song: RemoteSong) =>
  [song.artist, song.durationMs === null ? null : formatTime(song.durationMs / 1000)].filter(Boolean).join(' · ');

export function RemoteSongList({ testID, songs, heading, leading = null, empty, bottom }: Props) {
  const downloads = useResultDownloads(songs);
  return (
    <FlashList
      testID={testID}
      data={songs}
      keyExtractor={(song) => song.videoId}
      extraData={downloads.stateOf}
      renderItem={({ item }) => {
        const { state: download, progress } = downloads.stateOf(item);
        return (
          <View style={styles.result}>
            <View style={styles.resultText}>
              <LibraryRow title={item.title} subtitle={songSubtitle(item)} artworkPath={item.artworkUrl} />
            </View>
            <DownloadButton title={item.title} state={download} progress={progress} onPress={() => downloads.press(item)} />
          </View>
        );
      }}
      ListHeaderComponent={
        songs.length > 0 ? (
          <View style={styles.headingRow}>
            <Text accessibilityRole="header" style={styles.heading}>
              {heading}
            </Text>
            {downloads.downloadAll && (
              <Touchable
                tone="surface"
                accessibilityRole="button"
                onPress={() => downloads.downloadAll?.().catch(() => {})}
                style={styles.downloadAll}>
                <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={Palette.text} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable={false}>
                  <Path d="M12 4v11" />
                  <Path d="M7 10l5 5 5-5" />
                  <Path d="M5 20h14" />
                </Svg>
                <Text style={styles.downloadAllText}>Download all</Text>
              </Touchable>
            )}
          </View>
        ) : (
          leading
        )
      }
      ListFooterComponent={
        songs.length > 0 ? (
          <View style={styles.footer}>
            <Text accessibilityLiveRegion="polite" style={styles.footerText}>
              {downloads.downloading > 0
                ? `Downloading ${downloads.downloading === 1 ? '1 song' : `${downloads.downloading} songs`} for offline play`
                : `${downloads.saved} of ${songs.length} saved for offline play`}
            </Text>
            <Touchable accessibilityRole="link" accessibilityLabel="Manage downloads" onPress={() => router.navigate('/downloads')} style={styles.manage}>
              <Text style={styles.manageText}>Manage</Text>
            </Touchable>
          </View>
        ) : null
      }
      ListEmptyComponent={empty}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      style={styles.list}
      contentContainerStyle={[styles.listContent, { paddingBottom: Space.xl + bottom }]}
    />
  );
}

const styles = StyleSheet.create({
  list: { marginHorizontal: -SCREEN_GUTTER },
  listContent: { paddingHorizontal: SCREEN_GUTTER, paddingTop: Space.xl },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.md, marginBottom: Space.sm },
  heading: { ...Type.heading, color: Palette.text },
  downloadAll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    minHeight: MinTouchTarget,
    justifyContent: 'center',
    paddingHorizontal: Space.md,
    borderRadius: Radius.md,
    backgroundColor: Palette.surface,
  },
  downloadAllText: { ...Type.label, color: Palette.text },
  result: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  resultText: { flex: 1, minWidth: 0 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: Space.md, marginTop: Space.md },
  footerText: { ...Type.body, color: Palette.textMuted, flex: 1 },
  manage: { minHeight: MinTouchTarget, justifyContent: 'center', paddingHorizontal: Space.sm, borderRadius: Radius.md },
  manageText: { ...Type.label, color: Palette.text },
});
