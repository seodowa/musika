import { FlashList, type FlashListRef, type ListRenderItemInfo } from '@shopify/flash-list';
import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useEffectEvent, useRef } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { LibraryRow } from '@/components/library-row';
import { SCREEN_GUTTER, Screen, useBottomBarSpace } from '@/components/screen';
import { BUSY, tell } from '@/components/song-actions';
import { SwipeAway } from '@/components/swipe-away';
import { Touchable } from '@/components/touchable';
import { usePlayer } from '@/controllers/player';
import { MinTouchTarget, Palette, Radius, Space, Type } from '@/constants/design';
import type { SongRow } from '@/models/songs';

const keys = new WeakMap<SongRow, string>();
let nextKey = 0;
const keyOf = (song: SongRow) => {
  let key = keys.get(song);
  if (!key) keys.set(song, (key = String(nextKey++)));
  return key;
};

export default function QueueScreen() {
  const { queue, index, jumpTo, removeFromQueue, stop } = usePlayer();
  const bottomBars = useBottomBarSpace();
  const list = useRef<FlashListRef<SongRow>>(null);

  const scrollToCurrent = useEffectEvent(() => {
    if (queue[index]) list.current?.scrollToIndex({ index, animated: false });
  });
  const focused = useIsFocused();
  useEffect(() => {
    if (focused) scrollToCurrent();
  }, [focused]);

  const remove = useCallback(
    (at: number) => {
      const removed = removeFromQueue(at);
      if (!removed) tell(BUSY);
      return removed;
    },
    [removeFromQueue],
  );

  const renderItem = useCallback(
    ({ item, index: at }: ListRenderItemInfo<SongRow>) => {
      const upcoming = at > index;
      const row = (
        <LibraryRow
          title={item.title}
          subtitle={item.artistName ?? 'Unknown artist'}
          artworkPath={item.artworkPath}
          state={at < index ? 'played' : at === index ? 'current' : undefined}
          onPress={() => jumpTo(at)}
          actions={upcoming ? [{ name: 'remove', label: 'Remove from queue', run: () => remove(at) }] : undefined}
        />
      );
      if (!upcoming) return row;
      return (
        <SwipeAway key={keyOf(item)} testID={`queue-swipe-${at}`} onAway={() => remove(at)}>
          {row}
        </SwipeAway>
      );
    },
    [index, jumpTo, remove],
  );

  const confirmClear = () =>
    Alert.alert('Clear the queue?', 'Playback stops and every song leaves the queue. Your library doesn’t change.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear queue', style: 'destructive', onPress: stop },
    ]);

  return (
    <Screen
      title="Queue"
      action={
        queue.length > 0 && (
          <Touchable tone="surface" accessibilityRole="button" onPress={confirmClear} style={styles.clear}>
            <Text style={styles.clearText}>Clear queue</Text>
          </Touchable>
        )
      }>
      <FlashList
        ref={list}
        testID="queue-list"
        data={queue}
        extraData={index}
        keyExtractor={keyOf}
        renderItem={renderItem}
        initialScrollIndex={queue.length > 0 ? index : undefined}
        ListEmptyComponent={
          <View style={styles.message}>
            <Text style={styles.messageTitle}>Nothing in the queue</Text>
            <Text style={styles.messageHint}>Songs you play, or add with Play next and Add to queue, will appear here.</Text>
          </View>
        }
        ItemSeparatorComponent={Separator}
        showsVerticalScrollIndicator={false}
        style={styles.list}
        contentContainerStyle={[styles.listContent, { paddingBottom: Space.xl + bottomBars }]}
      />
    </Screen>
  );
}

const Separator = () => <View style={styles.separator} />;

const styles = StyleSheet.create({
  list: { marginHorizontal: -SCREEN_GUTTER },
  listContent: { paddingHorizontal: SCREEN_GUTTER, paddingTop: Space.md },
  separator: { height: Space.xs },
  message: { gap: Space.sm, paddingVertical: Space.xl },
  messageTitle: { ...Type.bodyStrong, color: Palette.text },
  messageHint: { ...Type.body, color: Palette.textMuted },
  clear: {
    minHeight: MinTouchTarget,
    justifyContent: 'center',
    paddingHorizontal: Space.lg,
    borderRadius: Radius.md,
    backgroundColor: Palette.surface,
  },
  clearText: { ...Type.label, color: Palette.text },
});
