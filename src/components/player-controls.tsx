import type { ComponentProps, ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { Touchable } from '@/components/touchable';
import { MinTouchTarget, Palette } from '@/constants/design';
import type { Repeat } from '@/controllers/player';

type Props = {
  playing: boolean;
  shuffle: boolean;
  repeat: Repeat;
  canSkip?: boolean;
  onToggle: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onShuffle: (on: boolean) => void;
  onRepeat: () => void;
};

const REPEAT_VALUE: Record<Repeat, string> = { off: 'Off', all: 'All songs', one: 'One song' };

function Icon({ size, color, children }: { size: number; color: string; children: ReactNode }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round">
      {children}
    </Svg>
  );
}

function ModeButton({ on, children, ...props }: { on: boolean; children: ReactNode } & ComponentProps<typeof Touchable>) {
  return (
    <Touchable {...props} style={styles.mode}>
      {children}
      <View testID="mode-dot" style={[styles.dot, !on && styles.dotOff]} />
    </Touchable>
  );
}

export function PlayerControls({ playing, shuffle, repeat, canSkip = true, onToggle, onPrevious, onNext, onShuffle, onRepeat }: Props) {
  const skipColor = canSkip ? Palette.text : Palette.textMuted;
  const shuffleColor = shuffle ? Palette.accent : Palette.textMuted;
  const repeatColor = repeat === 'off' ? Palette.textMuted : Palette.accent;

  return (
    <View style={styles.row}>
      <ModeButton
        on={shuffle}
        accessibilityRole="switch"
        accessibilityLabel="Shuffle"
        accessibilityState={{ checked: shuffle }}
        onPress={() => onShuffle(!shuffle)}>
        <Icon size={22} color={shuffleColor}>
          <Path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
        </Icon>
      </ModeButton>
      <Touchable
        accessibilityRole="button"
        accessibilityLabel="Previous song"
        accessibilityState={{ disabled: !canSkip }}
        disabled={!canSkip}
        onPress={onPrevious}
        style={styles.skip}>
        <Icon size={30} color={skipColor}>
          <Path d="M18 6l-8 6 8 6z" fill={skipColor} />
          <Path d="M6 6v12" />
        </Icon>
      </Touchable>
      <Touchable
        tone="accent"
        accessibilityRole="button"
        accessibilityLabel={playing ? 'Pause' : 'Play'}
        onPress={onToggle}
        style={styles.play}>
        <Svg width={30} height={30} viewBox="0 0 24 24" fill={Palette.onAccent}>
          {playing ? (
            <>
              <Rect x={6} y={5} width={4} height={14} rx={1} />
              <Rect x={14} y={5} width={4} height={14} rx={1} />
            </>
          ) : (
            <Path d="M8 5l11 7-11 7z" />
          )}
        </Svg>
      </Touchable>
      <Touchable
        accessibilityRole="button"
        accessibilityLabel="Next song"
        accessibilityState={{ disabled: !canSkip }}
        disabled={!canSkip}
        onPress={onNext}
        style={styles.skip}>
        <Icon size={30} color={skipColor}>
          <Path d="M6 6l8 6-8 6z" fill={skipColor} />
          <Path d="M18 6v12" />
        </Icon>
      </Touchable>
      <ModeButton
        on={repeat !== 'off'}
        accessibilityRole="button"
        accessibilityLabel="Repeat"
        accessibilityValue={{ text: REPEAT_VALUE[repeat] }}
        onPress={onRepeat}>
        <Icon size={22} color={repeatColor}>
          <Path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3" />
          {repeat === 'one' && <Path testID="repeat-one" d="M11 10.5l1.5-1v5" strokeWidth={1.6} />}
        </Icon>
      </ModeButton>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  mode: { width: MinTouchTarget, height: MinTouchTarget, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', bottom: 2, width: 4, height: 4, borderRadius: 2, backgroundColor: Palette.accent },
  dotOff: { opacity: 0 },
  skip: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  play: { width: 80, height: 80, borderRadius: 26, backgroundColor: Palette.accent, alignItems: 'center', justifyContent: 'center' },
});
