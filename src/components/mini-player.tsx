import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Path, Rect } from 'react-native-svg';

import { Artwork } from '@/components/artwork';
import { Touchable } from '@/components/touchable';
import { MinTouchTarget, Palette, Radius, Space, Type } from '@/constants/design';

type Props = {
  title: string;
  artist: string | null;
  artworkPath: string | null;
  playing: boolean;
  progress: number;
  canSkip?: boolean;
  onToggle: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onOpen: () => void;
  onStop: () => void;
};

const SWIPE_DISTANCE = 120;
const SWIPE_SPEED = 800;

export const MINI_PLAYER_HEIGHT = 60;
export const MINI_PLAYER_GAP = 12;
export const MINI_PLAYER_CLEARANCE = MINI_PLAYER_HEIGHT + MINI_PLAYER_GAP;

export function MiniPlayer({ title, artist, artworkPath, playing, progress, canSkip = true, onToggle, onPrevious, onNext, onOpen, onStop }: Props) {
  const { width } = useWindowDimensions();
  const offset = useSharedValue(0);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() }] }));
  const swipe = usePanGesture({
    testID: 'mini-player-swipe',
    activeOffsetX: [-12, 12],
    failOffsetY: [-12, 12],
    onUpdate: (event) => {
      'worklet';
      offset.set(event.translationX);
    },
    onDeactivate: (event) => {
      'worklet';
      const away = Math.abs(event.translationX) > SWIPE_DISTANCE || Math.abs(event.velocityX) > SWIPE_SPEED;
      if (!away) {
        offset.set(withTiming(0));
        return;
      }
      offset.set(
        withTiming(Math.sign(event.translationX || event.velocityX) * width, undefined, (finished) => {
          if (finished) scheduleOnRN(onStop);
        }),
      );
    },
  });

  const artistName = artist ?? 'Unknown artist';
  const skipColor = canSkip ? Palette.text : Palette.textMuted;
  const filled = Number.isFinite(progress) ? Math.min(Math.max(progress, 0), 1) : 0;

  return (
    <GestureDetector gesture={swipe}>
      <Animated.View style={[styles.card, slide]}>
        <Touchable
          tone="background"
          accessibilityRole="button"
          accessibilityLabel={`${title}, ${artistName}`}
          accessibilityHint="Opens Now playing"
          accessibilityActions={[{ name: 'stop', label: 'Stop playback' }]}
          onAccessibilityAction={(event) => {
            if (event.nativeEvent.actionName === 'stop') onStop();
          }}
          onPress={onOpen}
          style={styles.song}>
          <Artwork uri={artworkPath} size={44} radius={Radius.sm} />
          <View style={styles.text}>
            <Text numberOfLines={1} style={styles.title}>
              {title}
            </Text>
            <Text numberOfLines={1} style={styles.artist}>
              {artistName}
            </Text>
          </View>
        </Touchable>
        <View style={styles.controls}>
          <Touchable
            tone="surface"
            accessibilityRole="button"
            accessibilityLabel="Previous song"
            accessibilityState={{ disabled: !canSkip }}
            disabled={!canSkip}
            onPress={onPrevious}
            style={styles.skip}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill={skipColor} stroke={skipColor} strokeWidth={2} strokeLinecap="round">
              <Path d="M18 6l-8 6 8 6z" />
              <Path d="M6 6v12" />
            </Svg>
          </Touchable>
          <Touchable tone="accent" accessibilityRole="button" accessibilityLabel={playing ? 'Pause' : 'Play'} onPress={onToggle} style={styles.button}>
            <Svg width={18} height={18} viewBox="0 0 24 24" fill={Palette.onAccent}>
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
            tone="surface"
            accessibilityRole="button"
            accessibilityLabel="Next song"
            accessibilityState={{ disabled: !canSkip }}
            disabled={!canSkip}
            onPress={onNext}
            style={styles.skip}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill={skipColor} stroke={skipColor} strokeWidth={2} strokeLinecap="round">
              <Path d="M6 6l8 6-8 6z" />
              <Path d="M18 6v12" />
            </Svg>
          </Touchable>
        </View>
        <View style={styles.track} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <View testID="mini-player-progress" style={[styles.fill, { width: `${Math.round(filled * 100)}%` }]} />
        </View>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  card: {
    height: MINI_PLAYER_HEIGHT,
    borderRadius: 20,
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.outline,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingHorizontal: Space.sm,
    overflow: 'hidden',
  },
  song: { flex: 1, minWidth: 0, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: Space.md, borderRadius: Radius.md },
  text: { flex: 1, minWidth: 0, gap: 2 },
  title: { ...Type.label, fontSize: 14, color: Palette.text },
  artist: { ...Type.meta, fontSize: 12, lineHeight: 16, color: Palette.text },
  controls: { flexDirection: 'row', alignItems: 'center' },
  skip: { width: MinTouchTarget, height: MinTouchTarget, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  button: {
    width: MinTouchTarget,
    height: MinTouchTarget,
    borderRadius: Radius.md,
    backgroundColor: Palette.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  track: { position: 'absolute', left: Space.xl, right: Space.xl, bottom: 0, height: 2, backgroundColor: Palette.surfaceStrong },
  fill: { height: 2, backgroundColor: Palette.accent },
});
