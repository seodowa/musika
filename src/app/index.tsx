import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { FlatList, Platform, StyleSheet, Text, View } from 'react-native';

import { FilterChips } from '@/components/filter-chips';
import { LibraryRow } from '@/components/library-row';
import { LibrarySkeleton } from '@/components/library-skeleton';
import { RecentlyPlayed } from '@/components/recently-played';
import { SCREEN_GUTTER, Screen, useBottomBarSpace } from '@/components/screen';
import { SortButton } from '@/components/sort-button';
import { Touchable } from '@/components/touchable';
import { greeting } from '@/controllers/greeting';
import { useLibrary, type LibraryFilter } from '@/controllers/library';
import { usePlayer } from '@/controllers/player';
import { MinTouchTarget, Palette, Radius, Space, Type } from '@/constants/design';
import type { LibrarySort } from '@/models/sort-key';

const FILTERS = { Songs: 'songs', Playlists: 'playlists', Albums: 'albums', Artists: 'artists' } as const;
const SORTS = {
  Name: 'name',
  Artist: 'artist',
  'Recently played': 'recentlyPlayed',
  'Recently added': 'recentlyAdded',
} as const satisfies Record<string, LibrarySort>;

type FilterLabel = keyof typeof FILTERS;
type SortLabel = keyof typeof SORTS;

const openNowPlaying = () => router.navigate({ pathname: '/now-playing', params: { from: 'index' } });

const LIST_WINDOW = { initial: 12, batch: 12, screens: 7 } as const;

const FILTER_LABELS = Object.keys(FILTERS) as FilterLabel[];
const SORT_LABELS = Object.keys(SORTS) as SortLabel[];

const EMPTY: Record<LibraryFilter, { title: string; hint: string }> = {
  songs: { title: 'No songs yet', hint: 'Songs you download from Search will appear here.' },
  playlists: { title: 'No playlists yet', hint: 'Playlists you make, or download from YouTube Music, will appear here.' },
  albums: { title: 'No albums yet', hint: 'Albums appear here once your songs have album details.' },
  artists: { title: 'No artists yet', hint: 'Artists appear here once your songs have artist details.' },
};

export default function LibraryScreen() {
  const [filterLabel, setFilterLabel] = useState<FilterLabel>('Songs');
  const [sortLabel, setSortLabel] = useState<SortLabel>('Name');
  const { data, recent, error, reload } = useLibrary(FILTERS[filterLabel], SORTS[sortLabel]);
  const { current, play, playSong } = usePlayer();
  const bottomBars = useBottomBarSpace();

  const choose = async (songId: number, start: () => boolean | Promise<boolean>) => {
    if (current?.id === songId) return openNowPlaying();
    const firstSong = !current;
    if ((await start()) && firstSong) openNowPlaying();
  };

  const focusedBefore = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focusedBefore.current) reload();
      focusedBefore.current = true;
    }, [reload]),
  );

  const header = (
    <View style={styles.header}>
      <FilterChips label="Show" options={FILTER_LABELS} selected={filterLabel} onSelect={setFilterLabel} bleed={SCREEN_GUTTER} />
      <RecentlyPlayed
        items={recent}
        onPress={(item) => {
          if (item.kind === 'song') choose(item.id, () => playSong(item.id, SORTS[sortLabel]));
        }}
      />
      {data && data.items.length > 0 && (
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          Your {data.filter}
        </Text>
      )}
    </View>
  );

  return (
    <Screen
      title="Library"
      eyebrow={greeting()}
      action={<SortButton options={SORT_LABELS} selected={sortLabel} onSelect={setSortLabel} />}>
      <FlatList
        testID="library-list"
        data={error ? [] : (data?.items ?? [])}
        keyExtractor={(item) => item.key}
        renderItem={({ item, index }) => (
          <LibraryRow
            title={item.title}
            subtitle={item.subtitle}
            artworkPath={item.artworkPath}
            round={item.kind === 'artist'}
            onPress={
              item.kind === 'song' && data
                ? () =>
                    choose(item.id, () => {
                      play(data.songs, index);
                      return true;
                    })
                : undefined
            }
          />
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={
          error ? (
            <View style={styles.message}>
              <Text style={styles.messageTitle}>Couldn’t load your library</Text>
              <Text style={styles.messageHint}>Your music is safe on this phone. Try again in a moment.</Text>
              <Touchable tone="accent" accessibilityRole="button" onPress={reload} style={styles.retry}>
                <Text style={styles.retryText}>Try again</Text>
              </Touchable>
            </View>
          ) : data ? (
            <View style={styles.message}>
              <Text style={styles.messageTitle}>{EMPTY[data.filter].title}</Text>
              <Text style={styles.messageHint}>{EMPTY[data.filter].hint}</Text>
            </View>
          ) : (
            <LibrarySkeleton />
          )
        }
        initialNumToRender={LIST_WINDOW.initial}
        maxToRenderPerBatch={LIST_WINDOW.batch}
        windowSize={LIST_WINDOW.screens}
        removeClippedSubviews={Platform.OS === 'android'}
        showsVerticalScrollIndicator={false}
        style={styles.list}
        contentContainerStyle={[styles.listContent, { paddingBottom: Space.xl + bottomBars }]}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { marginHorizontal: -SCREEN_GUTTER },
  listContent: { paddingHorizontal: SCREEN_GUTTER, gap: Space.xs },
  header: { gap: Space.xxl, paddingTop: Space.xxl, paddingBottom: Space.md },
  sectionTitle: { ...Type.heading, color: Palette.text },
  message: { gap: Space.sm, paddingVertical: Space.xl },
  messageTitle: { ...Type.bodyStrong, color: Palette.text },
  messageHint: { ...Type.body, color: Palette.textMuted },
  retry: {
    alignSelf: 'flex-start',
    minHeight: MinTouchTarget,
    justifyContent: 'center',
    paddingHorizontal: Space.lg,
    borderRadius: Radius.md,
    backgroundColor: Palette.accent,
    marginTop: Space.sm,
  },
  retryText: { ...Type.label, color: Palette.onAccent },
});
