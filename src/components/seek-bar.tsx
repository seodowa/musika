import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';

import { MinTouchTarget, Palette, Space, Type } from '@/constants/design';

type Props = {
  position: number;
  duration: number;
  onSeek: (seconds: number) => Promise<boolean>;
};

const STEP_SECONDS = 10;
const THUMB = 14;
const CAUGHT_UP_SECONDS = 1;

export function formatTime(seconds: number) {
  const whole = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const minutes = Math.floor(whole / 60);
  return `${minutes}:${String(whole % 60).padStart(2, '0')}`;
}

export function SeekBar({ position, duration, onSeek }: Props) {
  const [width, setWidth] = useState(0);
  const [dragging, setDragging] = useState<number | null>(null);
  const [held, setHeld] = useState<{ target: number; settledAt?: number } | null>(null);
  const trackLeft = useRef(0);
  const latestPosition = useRef(position);
  useEffect(() => {
    latestPosition.current = position;
  });
  const known = Number.isFinite(duration) && duration > 0;

  if (
    held &&
    (Math.abs(position - held.target) < CAUGHT_UP_SECONDS || (held.settledAt !== undefined && position !== held.settledAt))
  ) {
    setHeld(null);
  }

  const shown = Math.min(Math.max(dragging ?? held?.target ?? position, 0), known ? duration : 0);
  const fraction = known ? shown / duration : 0;

  const secondsAt = (event: GestureResponderEvent) =>
    width > 0 && known ? Math.min(Math.max((event.nativeEvent.pageX - trackLeft.current) / width, 0), 1) * duration : 0;

  const seek = (target: number) => {
    setHeld({ target });
    onSeek(target).then((done) => {
      setHeld((now) => (now?.target !== target ? now : done ? { target, settledAt: latestPosition.current } : null));
      if (!done) AccessibilityInfo.announceForAccessibility('Couldn’t move to that point in the song');
    });
  };

  const seekBy = (step: number) => {
    if (known) seek(Math.min(Math.max(position + step, 0), duration));
  };

  return (
    <View style={styles.bar}>
      <View
        testID="seek-track"
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Song position"
        accessibilityValue={{ text: `${formatTime(shown)} of ${formatTime(duration)}` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event) => seekBy(event.nativeEvent.actionName === 'increment' ? STEP_SECONDS : -STEP_SECONDS)}
        onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => known}
        onMoveShouldSetResponder={() => known}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(event) => {
          trackLeft.current = event.nativeEvent.pageX - event.nativeEvent.locationX;
          setDragging(secondsAt(event));
        }}
        onResponderMove={(event) => setDragging(secondsAt(event))}
        onResponderRelease={(event) => {
          seek(secondsAt(event));
          setDragging(null);
        }}
        onResponderTerminate={() => setDragging(null)}
        style={styles.touchArea}>
        <View pointerEvents="none" style={styles.track}>
          <View testID="seek-fill" style={[styles.fill, { width: `${fraction * 100}%` }]} />
          <View style={[styles.thumb, { left: `${fraction * 100}%` }]} />
        </View>
      </View>
      <View style={styles.times} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Text style={styles.time}>{formatTime(shown)}</Text>
        <Text style={styles.time}>{formatTime(duration)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { gap: Space.xs },
  touchArea: { height: MinTouchTarget, justifyContent: 'center' },
  track: { height: 4, borderRadius: 2, backgroundColor: Palette.surface },
  fill: { height: 4, borderRadius: 2, backgroundColor: Palette.accent },
  thumb: {
    position: 'absolute',
    top: (4 - THUMB) / 2,
    width: THUMB,
    height: THUMB,
    marginLeft: -THUMB / 2,
    borderRadius: THUMB / 2,
    backgroundColor: Palette.accent,
  },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
  time: { ...Type.meta, fontSize: 12, lineHeight: 16, color: Palette.textMuted, fontVariant: ['tabular-nums'] },
});
