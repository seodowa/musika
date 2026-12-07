import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { Touchable } from '@/components/touchable';
import { MinTouchTarget, Palette, Radius } from '@/constants/design';
import type { DownloadButtonState } from '@/controllers/search';

type Props = {
  title: string;
  state: DownloadButtonState;
  progress?: number;
  onPress: () => void;
};

const RING_RADIUS = 11;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

const LABELS: Record<DownloadButtonState, (title: string, percent: number) => string> = {
  idle: (title) => `Download ${title}`,
  waiting: (title, percent) => `Cancel download of ${title}, ${percent}%`,
  paused: (title) => `Resume download of ${title}`,
  failed: (title) => `Download of ${title} failed. Try again`,
  done: (title) => `${title} is downloaded`,
};

function DownloadArrow() {
  return (
    <Svg
      width={22}
      height={22}
      viewBox="0 0 24 24"
      fill="none"
      stroke={Palette.text}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable={false}>
      <Path d="M12 4v11" />
      <Path d="M7 10l5 5 5-5" />
      <Path d="M5 20h14" />
    </Svg>
  );
}

export function DownloadButton({ title, state, progress = 0, onPress }: Props) {
  const percent = Math.round(Math.min(Math.max(progress, 0), 1) * 100);
  const label = LABELS[state](title, percent);

  if (state === 'done') {
    return (
      <View accessible accessibilityLabel={label} style={styles.target}>
        <View testID="download-done" style={styles.done}>
          <Svg
            width={16}
            height={16}
            viewBox="0 0 24 24"
            fill="none"
            stroke={Palette.onAccent}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
            focusable={false}>
            <Path d="M5 12l5 5 9-10" />
          </Svg>
        </View>
      </View>
    );
  }

  return (
    <Touchable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.target}>
      {state === 'waiting' ? (
        <Svg testID="download-progress" width={28} height={28} viewBox="0 0 28 28" aria-hidden focusable={false}>
          <Circle cx={14} cy={14} r={RING_RADIUS} fill="none" stroke={Palette.surface} strokeWidth={3} />
          <Circle
            cx={14}
            cy={14}
            r={RING_RADIUS}
            fill="none"
            stroke={Palette.accent}
            strokeWidth={3}
            strokeLinecap="round"
            strokeDasharray={RING_LENGTH}
            strokeDashoffset={RING_LENGTH * (1 - percent / 100)}
            transform="rotate(-90 14 14)"
          />
          <Rect x={11} y={11} width={6} height={6} rx={1} fill={Palette.accent} />
        </Svg>
      ) : (
        <DownloadArrow />
      )}
    </Touchable>
  );
}

const styles = StyleSheet.create({
  target: {
    width: MinTouchTarget,
    height: MinTouchTarget,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  done: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: Palette.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
