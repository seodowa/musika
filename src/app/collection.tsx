import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';

import { LibrarySkeleton } from '@/components/library-skeleton';
import { RemoteSongList } from '@/components/remote-song-list';
import { Screen, useBottomBarSpace } from '@/components/screen';
import { Touchable } from '@/components/touchable';
import { useCollectionTracks, type TrackList } from '@/controllers/search';
import { MinTouchTarget, Palette, Radius, Space, Type } from '@/constants/design';
import type { CollectionKind, RemoteSong } from '@/models/musika-api';

const NO_SONGS: RemoteSong[] = [];

function TracksMessage({ state, onRetry }: { state: TrackList; onRetry: () => void }) {
  switch (state.status) {
    case 'loading':
      return <LibrarySkeleton label="Loading tracks" />;
    case 'noServer':
      return (
        <View style={styles.message}>
          <Text style={styles.messageTitle}>No server set up</Text>
          <Touchable tone="accent" accessibilityRole="button" onPress={() => router.navigate('/server')} style={styles.action}>
            <Text style={styles.actionText}>Set up server</Text>
          </Touchable>
        </View>
      );
    case 'failed':
      return (
        <View style={styles.message}>
          <Text style={styles.messageTitle}>Couldn’t load the tracks</Text>
          <Text style={styles.hint}>{state.message}</Text>
          <Touchable tone="accent" accessibilityRole="button" onPress={onRetry} style={styles.action}>
            <Text style={styles.actionText}>Try again</Text>
          </Touchable>
        </View>
      );
    case 'done':
      return <Text style={styles.hint}>No tracks can be downloaded from this one.</Text>;
  }
}

export default function CollectionScreen() {
  const params = useLocalSearchParams<{ kind?: string; id?: string; title?: string }>();
  const kind: CollectionKind = params.kind === 'album' ? 'album' : 'playlist';
  const { state, retry } = useCollectionTracks(kind, params.id ?? '');
  const bottomBars = useBottomBarSpace();

  const back = useCallback(() => router.navigate('/search'), []);
  useFocusEffect(
    useCallback(() => {
      const handler = BackHandler.addEventListener('hardwareBackPress', () => {
        back();
        return true;
      });
      return () => handler.remove();
    }, [back]),
  );

  return (
    <Screen
      title={params.title?.slice(0, 80) || (kind === 'album' ? 'Album' : 'Playlist')}
      eyebrow={kind === 'album' ? 'Album' : 'Playlist'}>
      <Touchable accessibilityRole="button" onPress={back} style={styles.back}>
        <Text style={styles.backText}>Back to Search</Text>
      </Touchable>
      <RemoteSongList
        testID="collection-tracks"
        songs={state.status === 'done' ? state.songs : NO_SONGS}
        heading="Tracks"
        empty={<TracksMessage state={state} onRetry={retry} />}
        bottom={bottomBars}
        playlist={kind === 'playlist' ? { id: params.id ?? '', name: params.title ?? '' } : undefined}
      />
    </Screen>
  );
}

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
  message: { gap: Space.sm },
  messageTitle: { ...Type.bodyStrong, color: Palette.text },
  hint: { ...Type.body, color: Palette.textMuted },
  action: {
    alignSelf: 'flex-start',
    minHeight: MinTouchTarget,
    justifyContent: 'center',
    paddingHorizontal: Space.lg,
    borderRadius: Radius.md,
    backgroundColor: Palette.accent,
    marginTop: Space.sm,
  },
  actionText: { ...Type.label, color: Palette.onAccent },
});
