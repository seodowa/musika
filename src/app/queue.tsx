import { FlashList, type FlashListRef, type ListRenderItemInfo } from '@shopify/flash-list';
import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useEffectEvent, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { LibraryRow } from '@/components/library-row';
import { SCREEN_GUTTER, Screen, useBottomBarSpace } from '@/components/screen';
import { usePlayer } from '@/controllers/player';
import { Palette, Space, Type } from '@/constants/design';
import type { SongRow } from '@/models/songs';

const keys = new WeakMap<SongRow, string>();
let nextKey = 0;
const keyOf = (song: SongRow) => {
  let key = keys.get(song);
  if (!key) keys.set(song, (key = String(nextKey++)));
  return key;
};

export default function QueueScreen() {
  const { queue, index, jumpTo } = usePlayer();
  const bottomBars = useBottomBarSpace();
  const list = useRef<FlashListRef<SongRow>>(null);

  const scrollToCurrent = useEffectEvent(() => {
    if (queue[index]) list.current?.scrollToIndex({ index, animated: false });
  });
  const focused = useIsFocused();
  useEffect(() => {
    if (focused) scrollToCurrent();
  }, [focused]);

  const renderItem = useCallback(
    ({ item, index: at }: ListRenderItemInfo<SongRow>) => (
      <LibraryRow
        title={item.title}
        subtitle={item.artistName ?? 'Unknown artist'}
        artworkPath={item.artworkPath}
        state={at < index ? 'played' : at === index ? 'current' : undefined}
        onPress={() => jumpTo(at)}
      />
    ),
    [index, jumpTo],
  );

  return (
    <Screen title="Queue">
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
});
