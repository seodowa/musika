import { FlashList, type ListRenderItemInfo } from '@shopify/flash-list';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';

import { LibraryRow } from '@/components/library-row';
import { LibrarySkeleton } from '@/components/library-skeleton';
import { SCREEN_GUTTER, Screen, useBottomBarSpace } from '@/components/screen';
import { SongActions } from '@/components/song-actions';
import { useChooseSong, useSongRowActions } from '@/components/song-row-behavior';
import { Touchable } from '@/components/touchable';
import { songCount, usePlaylist } from '@/controllers/library';
import { usePlayer } from '@/controllers/player';
import { MinTouchTarget, Palette, Radius, Space, Type } from '@/constants/design';
import type { SongRow } from '@/models/songs';

const NO_ANCHOR = { disabled: true };
const NO_SONGS: SongRow[] = [];

function parseId(value: string | string[] | undefined): number | null {
  if (typeof value !== 'string' || !/^[1-9]\d{0,14}$/.test(value)) return null;
  return Number(value);
}

export default function PlaylistScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const { state, retry } = usePlaylist(parseId(params.id));
  const { play } = usePlayer();
  const choose = useChooseSong();
  const songActions = useSongRowActions();
  const bottomBars = useBottomBarSpace();
  const [menuSong, setMenuSong] = useState<SongRow | null>(null);

  const back = useCallback(() => router.navigate('/'), []);
  useFocusEffect(
    useCallback(() => {
      const handler = BackHandler.addEventListener('hardwareBackPress', () => {
        back();
        return true;
      });
      return () => handler.remove();
    }, [back]),
  );

  const songs = state.status === 'done' ? state.songs : NO_SONGS;
  const pending = state.status === 'done' ? state.playlist.pendingCount : 0;

  const renderItem = useCallback(
    ({ item, index }: ListRenderItemInfo<SongRow>) => (
      <LibraryRow
        title={item.title}
        subtitle={item.artistName ?? 'Unknown artist'}
        artworkPath={item.artworkPath}
        onPress={() =>
          choose(item.id, () => {
            play(songs, index);
            return true;
          })
        }
        onMore={() => setMenuSong(item)}
        actions={songActions(item)}
      />
    ),
    [choose, play, songs, songActions],
  );

  return (
    <Screen title={state.status === 'done' ? state.playlist.name.slice(0, 80) : 'Playlist'} eyebrow="Playlist">
      <Touchable accessibilityRole="button" onPress={back} style={styles.back}>
        <Text style={styles.backText}>Back to Library</Text>
      </Touchable>
      {pending > 0 && <Text style={styles.pending}>{songCount(pending)} not downloaded yet</Text>}
      <FlashList
        testID="playlist-songs"
        maintainVisibleContentPosition={NO_ANCHOR}
        data={songs}
        keyExtractor={(item, index) => `${index}:${item.id}`}
        renderItem={renderItem}
        ListEmptyComponent={<Message state={state.status} pending={pending > 0} onRetry={retry} />}
        ItemSeparatorComponent={Separator}
        showsVerticalScrollIndicator={false}
        style={styles.list}
        contentContainerStyle={[styles.listContent, { paddingBottom: Space.xl + bottomBars }]}
      />
      <SongActions song={menuSong} onClose={() => setMenuSong(null)} />
    </Screen>
  );
}

function Message({ state, pending, onRetry }: { state: 'loading' | 'missing' | 'failed' | 'done'; pending: boolean; onRetry: () => void }) {
  switch (state) {
    case 'loading':
      return <LibrarySkeleton label="Loading playlist" />;
    case 'missing':
      return (
        <View style={styles.message}>
          <Text style={styles.messageTitle}>Playlist not found</Text>
        </View>
      );
    case 'failed':
      return (
        <View style={styles.message}>
          <Text style={styles.messageTitle}>Couldn’t load this playlist</Text>
          <Touchable tone="accent" accessibilityRole="button" onPress={onRetry} style={styles.retry}>
            <Text style={styles.retryText}>Try again</Text>
          </Touchable>
        </View>
      );
    case 'done':
      if (pending) {
        return (
          <View style={styles.message}>
            <Text style={styles.messageHint}>Songs appear here as they finish downloading.</Text>
          </View>
        );
      }
      return (
        <View style={styles.message}>
          <Text style={styles.messageTitle}>No songs yet</Text>
          <Text style={styles.messageHint}>Add songs with Add to playlist in a song’s menu.</Text>
        </View>
      );
  }
}

const Separator = () => <View style={styles.separator} />;

const styles = StyleSheet.create({
  back: {
    minHeight: MinTouchTarget,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    marginHorizontal: -Space.sm,
    paddingHorizontal: Space.sm,
    borderRadius: Radius.md,
  },
  backText: { ...Type.label, color: Palette.textMuted },
  pending: { ...Type.body, color: Palette.textMuted },
  list: { marginHorizontal: -SCREEN_GUTTER },
  listContent: { paddingHorizontal: SCREEN_GUTTER },
  separator: { height: Space.xs },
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
