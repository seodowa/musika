import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlashList, type FlashListRef, type ListRenderItemInfo } from '@shopify/flash-list';
import { StyleSheet, Text, View } from 'react-native';

import { FilterChips } from '@/components/filter-chips';
import { LibraryRow } from '@/components/library-row';
import { useOpenNowPlaying } from '@/components/now-playing';
import { NEW_PLAYLIST_BUTTON_SIZE, NewPlaylistButton } from '@/components/new-playlist-button';
import { LibrarySkeleton } from '@/components/library-skeleton';
import { RecentlyPlayed } from '@/components/recently-played';
import { SCREEN_GUTTER, Screen, useBottomBarSpace, useStopScrollOnBlur } from '@/components/screen';
import { SongActions, useDeleteSong, useQueueActions } from '@/components/song-actions';
import { SortButton } from '@/components/sort-button';
import { Touchable } from '@/components/touchable';
import { greeting } from '@/controllers/greeting';
import { useLibrary, type LibraryFilter, type LibraryItem } from '@/controllers/library';
import { usePlayer } from '@/controllers/player';
import { MinTouchTarget, Palette, Radius, Space, Type } from '@/constants/design';
import type { SongRow } from '@/models/songs';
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
  const openNowPlaying = useOpenNowPlaying();
  const list = useRef<FlashListRef<LibraryItem>>(null);
  useStopScrollOnBlur(list);
  const [menuSong, setMenuSong] = useState<SongRow | null>(null);
  const runQueueAction = useQueueActions();
  const deleteSong = useDeleteSong();
  const showNewPlaylist = filterLabel === 'Playlists';

  useEffect(() => {
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [filterLabel, sortLabel]);

  const choose = useCallback(
    async (songId: number, start: () => boolean | Promise<boolean>) => {
      if (current?.id === songId) return openNowPlaying();
      const firstSong = !current;
      if ((await start()) && firstSong) openNowPlaying();
    },
    [current, openNowPlaying],
  );

  const pressRow = useCallback(
    (item: LibraryItem, index: number) => {
      if (item.kind !== 'song' || !data) return;
      choose(item.id, () => {
        play(data.songs, index);
        return true;
      });
    },
    [data, choose, play],
  );

  const renderItem = useCallback(
    ({ item, index }: ListRenderItemInfo<LibraryItem>) => {
      const song = item.kind === 'song' ? data?.songs[index] : undefined;
      return (
        <LibraryRow
          title={item.title}
          subtitle={item.subtitle}
          artworkPath={item.artworkPath}
          round={item.kind === 'artist'}
          onPress={song ? () => pressRow(item, index) : undefined}
          onMore={song ? () => setMenuSong(song) : undefined}
          actions={
            song
              ? [
                  { name: 'playNext', label: 'Play next', run: () => runQueueAction('playNext', song) },
                  { name: 'addToQueue', label: 'Add to queue', run: () => runQueueAction('addToQueue', song) },
                  { name: 'delete', label: 'Delete', run: () => deleteSong(song) },
                ]
              : undefined
          }
        />
      );
    },
    [data, pressRow, runQueueAction, deleteSong],
  );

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
    <Screen title="Library" eyebrow={greeting()} action={<SortButton options={SORT_LABELS} selected={sortLabel} onSelect={setSortLabel} />}>
      <FlashList
        ref={list}
        testID="library-list"
        maintainVisibleContentPosition={NO_ANCHOR}
        data={error ? [] : (data?.items ?? [])}
        keyExtractor={(item) => item.key}
        renderItem={renderItem}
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
        ItemSeparatorComponent={Separator}
        showsVerticalScrollIndicator={false}
        style={styles.list}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: Space.xl + bottomBars + (showNewPlaylist ? NEW_PLAYLIST_BUTTON_SIZE : 0) },
        ]}
      />
      {showNewPlaylist && <NewPlaylistButton />}
      <SongActions song={menuSong} onClose={() => setMenuSong(null)} />
    </Screen>
  );
}

const Separator = () => <View style={styles.separator} />;
const NO_ANCHOR = { disabled: true };

const styles = StyleSheet.create({
  list: { marginHorizontal: -SCREEN_GUTTER },
  listContent: { paddingHorizontal: SCREEN_GUTTER },
  separator: { height: Space.xs },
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
