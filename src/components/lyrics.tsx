import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';

import { Touchable } from '@/components/touchable';
import { Palette, Space, Type } from '@/constants/design';
import { currentLine, type LyricsState } from '@/controllers/lyrics';

type Props = {
  state: Exclude<LyricsState, { status: 'off' }>;
  position: number;
  onSeek: (seconds: number) => void;
};

export function Lyrics({ state, position, onSeek }: Props) {
  const scroll = useRef<ScrollViewInstance>(null);
  const lineTops = useRef<number[]>([]);
  const [boxHeight, setBoxHeight] = useState(0);
  const lines = state.status === 'ready' ? state.lyrics.lines : [];
  const synced = state.status === 'ready' && state.lyrics.synced;
  const current = synced ? currentLine(lines, position) : -1;

  useEffect(() => {
    if (current < 0) return;
    scroll.current?.scrollTo({ y: Math.max(0, (lineTops.current[current] ?? 0) - boxHeight / 3), animated: true });
  }, [current, boxHeight]);

  if (state.status !== 'ready') {
    return (
      <View style={styles.message}>
        <Text style={styles.messageText}>{state.status === 'loading' ? 'Loading lyrics…' : 'No lyrics in this file'}</Text>
      </View>
    );
  }

  return (
    <ScrollView
      ref={scroll}
      style={styles.box}
      contentContainerStyle={styles.lines}
      showsVerticalScrollIndicator={false}
      onLayout={(event) => setBoxHeight(event.nativeEvent.layout.height)}>
      {lines.map((line, index) => {
        const onLayout = (event: { nativeEvent: { layout: { y: number } } }) => {
          lineTops.current[index] = event.nativeEvent.layout.y;
        };
        if (!line.text) return <View key={index} onLayout={onLayout} style={styles.gap} />;
        const color = !synced || index === current ? Palette.text : Palette.textMuted;
        if (!synced || line.at === null) {
          return (
            <Text key={index} onLayout={onLayout} style={[styles.line, { color }]}>
              {line.text}
            </Text>
          );
        }
        const at = line.at;
        return (
          <Touchable
            key={index}
            onLayout={onLayout}
            accessibilityRole="button"
            accessibilityHint="Plays from this line"
            accessibilityState={{ selected: index === current }}
            onPress={() => onSeek(at)}
            style={styles.button}>
            <Text style={[styles.line, { color }]}>{line.text}</Text>
          </Touchable>
        );
      })}
    </ScrollView>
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
