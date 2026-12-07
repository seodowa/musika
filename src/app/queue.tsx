import { FlashList, type FlashListRef, type ListRenderItemInfo } from '@shopify/flash-list';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { Alert, LayoutAnimation, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedRef } from 'react-native-reanimated';

import { LibraryRow, type RowAction } from '@/components/library-row';
import { LiftedRow, ReorderRow, useEdgeScroll, useReorder, type Reorder } from '@/components/reorder-row';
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

  const lifted = useCallback((at: number) => setLift({ from: at, to: at }), []);
  const drop = useCallback(
    (at: number, to: number) => {
      move(at, to);
      setLift(null);
    },
    [move],
  );

  const renderItem = useCallback(
    ({ item: at, index: place }: ListRenderItemInfo<number>) => (
      <QueueRow
        song={queue[at]}
        at={at}
        place={place}
        current={index}
        count={queue.length}
        hidden={lift?.from === at}
        reorder={reorder}
        onJump={jumpTo}
        onRemove={remove}
        onMove={moveAnnounced}
        onLift={lifted}
        onHover={hover}
        onDrop={drop}
      />
    ),
    [queue, index, lift, reorder, hover, jumpTo, remove, moveAnnounced, lifted, drop],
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

type QueueRowProps = {
  song: SongRow;
  at: number;
  place: number;
  current: number;
  count: number;
  hidden: boolean;
  reorder: Reorder;
  onJump: (at: number) => void;
  onRemove: (at: number) => void;
  onMove: (from: number, to: number, title: string) => void;
  onLift: (at: number) => void;
  onHover: (to: number) => void;
  onDrop: (at: number, to: number) => void;
};

const QueueRow = memo(function QueueRow({
  song,
  at,
  place,
  current,
  count,
  hidden,
  reorder,
  onJump,
  onRemove,
  onMove,
  onLift,
  onHover,
  onDrop,
}: QueueRowProps) {
  const upcoming = at > current;
  const actions: RowAction[] = [];
  if (upcoming && at - 1 > current) actions.push({ name: 'moveUp', label: 'Move up', run: () => onMove(at, at - 1, song.title) });
  if (upcoming && at + 1 < count) actions.push({ name: 'moveDown', label: 'Move down', run: () => onMove(at, at + 1, song.title) });
  if (upcoming) actions.push({ name: 'remove', label: 'Remove from queue', run: () => onRemove(at) });
  const row = (
    <LibraryRow
      title={song.title}
      subtitle={song.artistName ?? 'Unknown artist'}
      artworkPath={song.artworkPath}
      current={at === current}
      onPress={() => onJump(at)}
      actions={upcoming ? actions : undefined}
    />
  );
  if (!upcoming) return row;
  return (
    <SwipeAway id={keyOf(song)} testID={`queue-swipe-${at}`} onAway={() => onRemove(at)}>
      <ReorderRow
        testID={`queue-drag-${at}`}
        reorder={reorder}
        place={place}
        above={at - current - 1}
        below={count - 1 - at}
        gap={Space.xs}
        hidden={hidden}
        onLift={() => onLift(at)}
        onHover={onHover}
        onDrop={(to) => onDrop(at, to)}>
        {row}
      </ReorderRow>
    </SwipeAway>
  );
});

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
