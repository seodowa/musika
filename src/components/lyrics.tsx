import { useEffect, useRef } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { Touchable } from '@/components/touchable';
import { Palette, Space, Type } from '@/constants/design';
import { currentLine, type LyricsState } from '@/controllers/lyrics';
import type { LyricLine } from '@/models/audio-tags';

type Props = {
  state: Exclude<LyricsState, { status: 'off' }>;
  position: number;
  onSeek: (seconds: number) => void;
};

export function Lyrics({ state, position, onSeek }: Props) {
  const list = useRef<FlatList<LyricLine>>(null);
  const lines = state.status === 'ready' ? state.lyrics.lines : [];
  const synced = state.status === 'ready' && state.lyrics.synced;
  const current = synced ? currentLine(lines, position) : -1;

  useEffect(() => {
    if (current >= 0) list.current?.scrollToIndex({ index: current, viewPosition: 1 / 3 });
  }, [current]);

  if (state.status !== 'ready') {
    return (
      <View style={styles.message}>
        <Text style={styles.messageText}>{state.status === 'loading' ? 'Loading lyrics…' : 'No lyrics in this file'}</Text>
      </View>
    );
  }

  return (
    <FlatList
      ref={list}
      data={lines}
      extraData={current}
      keyExtractor={(_, index) => String(index)}
      style={styles.box}
      contentContainerStyle={styles.lines}
      showsVerticalScrollIndicator={false}
      onScrollToIndexFailed={({ index, averageItemLength }) => {
        list.current?.scrollToOffset({ offset: index * averageItemLength, animated: false });
        requestAnimationFrame(() => list.current?.scrollToIndex({ index, viewPosition: 1 / 3 }));
      }}
      renderItem={({ item: line, index }) => {
        if (!line.text) return <View style={styles.gap} />;
        const color = !synced || index === current ? Palette.text : Palette.textMuted;
        if (!synced || line.at === null) return <Text style={[styles.line, { color }]}>{line.text}</Text>;
        const at = line.at;
        return (
          <Touchable
            accessibilityRole="button"
            accessibilityHint="Plays from this line"
            accessibilityState={{ selected: index === current }}
            onPress={() => onSeek(at)}
            style={styles.button}>
            <Text style={[styles.line, { color }]}>{line.text}</Text>
          </Touchable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  box: { flex: 1 },
  lines: { gap: Space.xs, paddingBottom: Space.xxl },
  line: { fontFamily: 'Montserrat_700Bold', fontSize: 22, lineHeight: 29 },
  button: { paddingVertical: 6, borderRadius: Space.sm },
  gap: { height: Space.md },
  message: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  messageText: { ...Type.body, color: Palette.textMuted },
});
