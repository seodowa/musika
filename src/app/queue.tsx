import { FlashList, type FlashListRef, type ListRenderItemInfo } from '@shopify/flash-list';
import { useIsFocused } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useEffectEvent, useRef, useState, type ComponentProps } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { LibraryRow, type RowAction } from '@/components/library-row';
import { ReorderRow } from '@/components/reorder-row';
import { SCREEN_GUTTER, Screen, useBottomBarSpace } from '@/components/screen';
import { SwipeAway } from '@/components/swipe-away';
import { Touchable } from '@/components/touchable';
import { BUSY, tell } from '@/controllers/announce';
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

const Dragging = createContext<number | null>(null);

function Cell({ index, style, ...props }: ComponentProps<typeof View> & { index: number }) {
  const raised = useContext(Dragging) === index;
  return <View {...props} style={[style, raised && styles.raised]} />;
}

export default function QueueScreen() {
  const { queue, index, jumpTo, removeFromQueue, moveInQueue, stop } = usePlayer();
  const bottomBars = useBottomBarSpace();
  const list = useRef<FlashListRef<SongRow>>(null);
  const [dragging, setDragging] = useState<string | null>(null);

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

  const move = useCallback(
    (from: number, to: number) => {
      if (from === to) return false;
      const moved = moveInQueue(from, to);
      if (!moved) tell(BUSY);
      return moved;
    },
    [moveInQueue],
  );

  const moveAnnounced = useCallback(
    (from: number, to: number, title: string) => {
      if (move(from, to)) tell(`Moved ${title} ${to < from ? 'up' : 'down'}`);
    },
    [move],
  );

  const renderItem = useCallback(
    ({ item, index: at }: ListRenderItemInfo<SongRow>) => {
      const upcoming = at > index;
      const actions: RowAction[] = [];
      if (upcoming && at - 1 > index) actions.push({ name: 'moveUp', label: 'Move up', run: () => moveAnnounced(at, at - 1, item.title) });
      if (upcoming && at + 1 < queue.length) actions.push({ name: 'moveDown', label: 'Move down', run: () => moveAnnounced(at, at + 1, item.title) });
      if (upcoming) actions.push({ name: 'remove', label: 'Remove from queue', run: () => remove(at) });
      const row = (
        <LibraryRow
          title={item.title}
          subtitle={item.artistName ?? 'Unknown artist'}
          artworkPath={item.artworkPath}
          current={at === index}
          onPress={() => jumpTo(at)}
          actions={upcoming ? actions : undefined}
        />
      );
      if (!upcoming) return row;
      return (
        <SwipeAway id={keyOf(item)} testID={`queue-swipe-${at}`} onAway={() => remove(at)}>
          <ReorderRow
            testID={`queue-drag-${at}`}
            place={at}
            above={at - index - 1}
            below={queue.length - 1 - at}
            gap={Space.xs}
            onDrag={(on) => setDragging(on ? keyOf(item) : null)}
            onMove={(step) => move(at, at + step)}>
            {row}
          </ReorderRow>
        </SwipeAway>
      );
    },
    [queue.length, index, jumpTo, remove, move, moveAnnounced],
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
      <Dragging.Provider value={dragging === null ? null : queue.findIndex((song) => keyOf(song) === dragging)}>
        <FlashList
          ref={list}
          CellRendererComponent={Cell}
          testID="queue-list"
          data={queue}
          extraData={index}
          keyExtractor={keyOf}
          getItemType={(_, at) => (at > index ? 'upcoming' : 'other')}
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
      </Dragging.Provider>
    </Screen>
  );
}

const Separator = () => <View style={styles.separator} />;

const styles = StyleSheet.create({
  list: { marginHorizontal: -SCREEN_GUTTER },
  listContent: { paddingHorizontal: SCREEN_GUTTER, paddingTop: Space.md },
  separator: { height: Space.xs },
  raised: { zIndex: 1, elevation: 4 },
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
