import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { Artwork } from '@/components/artwork';
import { SCREEN_GUTTER } from '@/components/screen';
import { Palette, Radius, Space, Type } from '@/constants/design';
import type { PlayKind, RecentItem } from '@/models/plays';

const KIND_LABEL: Record<PlayKind, string> = { song: 'Song', playlist: 'Playlist', album: 'Album' };
const GAP = 13;
const VISIBLE = 3;
const PRESS_INSET = 2;

type Props = {
  items: RecentItem[];
  onPress?: (item: RecentItem) => void;
};

type TileProps = { label: string; width: number; onPress: () => void; children: ReactNode };

function PressableTile({ label, width, onPress, children }: TileProps) {
  const [pressed, setPressed] = useState(false);
  const scale = (width - PRESS_INSET * 2) / width;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={[styles.tile, { width }, pressed && { transform: [{ scale }] }]}>
      {children}
    </Pressable>
  );
}

export function RecentlyPlayed({ items, onPress }: Props) {
  const { width } = useWindowDimensions();
  if (items.length === 0) return null;

  const tile = Math.floor((width - SCREEN_GUTTER * 2 - GAP * (VISIBLE - 1)) / VISIBLE);

  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>
        Recently played
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.scroller}
        contentContainerStyle={styles.row}>
        {items.map((item) => {
          const kind = KIND_LABEL[item.kind];
          const body = (
            <>
              <Artwork uri={item.artworkPath} size={tile} radius={18} />
              <View style={styles.text}>
                <Text numberOfLines={1} style={styles.title}>
                  {item.title}
                </Text>
                <Text numberOfLines={1} style={styles.kind}>
                  {kind}
                </Text>
              </View>
            </>
          );
          const label = `${item.title}, ${kind}`;
          return onPress ? (
            <PressableTile key={`${item.kind}-${item.id}`} label={label} width={tile} onPress={() => onPress(item)}>
              {body}
            </PressableTile>
          ) : (
            <View key={`${item.kind}-${item.id}`} accessible accessibilityLabel={label} style={[styles.tile, { width: tile }]}>
              {body}
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: Space.md },
  heading: { ...Type.heading, color: Palette.text },
  scroller: { marginHorizontal: -SCREEN_GUTTER },
  row: { paddingHorizontal: SCREEN_GUTTER, gap: GAP },
  tile: { gap: Space.sm, borderRadius: Radius.md },
  text: { gap: 2 },
  title: { ...Type.label, fontSize: 14, color: Palette.text },
  kind: { ...Type.meta, fontSize: 12, color: Palette.textMuted },
});
