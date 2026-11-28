import { FlashList, type FlashListRef, type ListRenderItemInfo } from '@shopify/flash-list';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, LayoutAnimation, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedRef } from 'react-native-reanimated';

import { LibraryRow, type RowAction } from '@/components/library-row';
import { LiftedRow, ReorderRow, useEdgeScroll, useReorder } from '@/components/reorder-row';
import { SCREEN_GUTTER, Screen, useBottomBarSpace, useStopScrollOnBlur } from '@/components/screen';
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

export default function QueueScreen() {
  const { queue, index, jumpTo, removeFromQueue, moveInQueue, stop } = usePlayer();
  const bottomBars = useBottomBarSpace();
  const list = useRef<FlashListRef<number>>(null);
  const [lift, setLift] = useState<{ from: number; to: number } | null>(null);
  const area = useAnimatedRef<Animated.View>();
  const reorder = useReorder(area);

  useStopScrollOnBlur(list);

  const order = useMemo(() => {
    const at = queue.map((_, i) => i);
    if (lift) at.splice(lift.to, 0, ...at.splice(lift.from, 1));
    return at;
  }, [queue, lift]);

  const hover = useCallback((to: number) => {
    list.current?.prepareForLayoutAnimationRender();
    LayoutAnimation.configureNext(LayoutAnimation.create(150, 'easeInEaseOut', 'opacity'));
    setLift((held) => held && { ...held, to });
  }, []);

  const { scroll } = reorder;
  const scrollBy = useCallback(
    (delta: number) => list.current?.scrollToOffset({ offset: Math.max(0, scroll.get() + delta), animated: false }),
    [scroll],
  );
  useEdgeScroll(reorder, lift !== null, bottomBars, scrollBy, hover);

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
    ({ item: at, index: place }: ListRenderItemInfo<number>) => {
      const item = queue[at];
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
            reorder={reorder}
            place={place}
            above={at - index - 1}
            below={queue.length - 1 - at}
            gap={Space.xs}
            hidden={lift?.from === at}
            onLift={() => setLift({ from: at, to: at })}
            onHover={hover}
            onDrop={(to) => {
              move(at, to);
              setLift(null);
            }}>
            {row}
          </ReorderRow>
        </SwipeAway>
      );
    },
    [queue, index, lift, reorder, hover, jumpTo, remove, move, moveAnnounced],
  );

  const held = lift && queue[lift.from];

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
      <Animated.View ref={area} style={styles.area}>
        <FlashList
          ref={list}
          testID="queue-list"
          data={order}
          extraData={index}
          keyExtractor={(at) => keyOf(queue[at])}
          getItemType={(_, at) => (at > index ? 'upcoming' : 'other')}
          renderItem={renderItem}
          onScroll={(event) => scroll.set(event.nativeEvent.contentOffset.y)}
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
        {held && (
          <LiftedRow reorder={reorder}>
            <LibraryRow title={held.title} subtitle={held.artistName ?? 'Unknown artist'} artworkPath={held.artworkPath} />
          </LiftedRow>
        )}
      </Animated.View>
    </Screen>
  );
}

const Separator = () => <View style={styles.separator} />;

const styles = StyleSheet.create({
  list: { marginHorizontal: -SCREEN_GUTTER },
  listContent: { paddingHorizontal: SCREEN_GUTTER, paddingTop: Space.md },
  separator: { height: Space.xs },
  area: { flex: 1 },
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
