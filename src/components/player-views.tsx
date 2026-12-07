import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Touchable } from '@/components/touchable';
import { Palette, Space, Type } from '@/constants/design';

type Props = {
  lyrics: boolean;
  onLyrics: () => void;
  onQueue: () => void;
};

export const PLAYER_VIEWS_HEIGHT = 64;

function Icon({ color, children }: { color: string; children: ReactNode }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      {children}
    </Svg>
  );
}

export function PlayerViews({ lyrics, onLyrics, onQueue }: Props) {
  const lyricsColor = lyrics ? Palette.onAccent : Palette.text;

  return (
    <View style={styles.pill}>
      <Touchable
        tone={lyrics ? 'accent' : 'surface'}
        accessibilityRole="togglebutton"
        accessibilityLabel="Lyrics"
        accessibilityState={{ checked: lyrics }}
        onPress={onLyrics}
        style={[styles.button, lyrics && styles.selected]}>
        <Icon color={lyricsColor}>
          <Path d="M4 6h16M4 11h16M4 16h10" />
        </Icon>
        {lyrics && <Text style={styles.label}>Lyrics</Text>}
      </Touchable>
      <Touchable
        tone="surface"
        accessibilityRole="button"
        accessibilityLabel="Queue"
        accessibilityHint="Opens the Queue tab"
        onPress={onQueue}
        style={styles.button}>
        <Icon color={Palette.text}>
          <Path d="M3 6h13M3 12h13M3 18h8" />
          <Path d="M16 15l5 3-5 3z" fill={Palette.text} />
        </Icon>
      </Touchable>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    height: PLAYER_VIEWS_HEIGHT,
    borderRadius: PLAYER_VIEWS_HEIGHT / 2,
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.outline,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    paddingHorizontal: Space.sm,
    alignSelf: 'center',
  },
  button: {
    minWidth: 48,
    height: 48,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Space.sm,
  },
  selected: { paddingHorizontal: 18, backgroundColor: Palette.accent },
  label: { ...Type.label, color: Palette.onAccent },
});
