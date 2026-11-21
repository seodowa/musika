import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { BackHandler, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Path } from 'react-native-svg';

import { Artwork } from '@/components/artwork';
import { PlayerControls } from '@/components/player-controls';
import { SeekBar } from '@/components/seek-bar';
import { Touchable } from '@/components/touchable';
import { MinTouchTarget, Palette, Radius, Space, Type } from '@/constants/design';
import { TABS, tabForRoute, tabHref } from '@/constants/tabs';
import { usePlayer } from '@/controllers/player';

const GUTTER = Space.xl;
const SLIDE_UP = { duration: 280, easing: Easing.out(Easing.cubic) };
const SLIDE_DOWN = { duration: 190, easing: Easing.in(Easing.cubic) };

export default function NowPlayingScreen() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  const player = usePlayer();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const offset = useSharedValue(height);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateY: offset.get() }] }));

  const close = useCallback(() => {
    const goBack = () => router.navigate(tabHref(tabForRoute(from ?? '') ?? TABS[0]));
    offset.set(
      withTiming(height, SLIDE_DOWN, (finished) => {
        if (finished) scheduleOnRN(goBack);
      }),
    );
  }, [from, offset, height]);

  useFocusEffect(
    useCallback(() => {
      offset.set(withTiming(0, SLIDE_UP));
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        close();
        return true;
      });
      return () => {
        back.remove();
        offset.set(height);
      };
    }, [offset, height, close]),
  );

  const song = player.current;
  if (!song) return <Redirect href="/" />;

  const artSize = Math.min(width - GUTTER * 2, height * 0.42);

  return (
    <Animated.View style={[styles.screen, { paddingTop: insets.top + Space.md, paddingBottom: insets.bottom + Space.xxl }, slide]}>
      <View style={styles.header}>
        <Touchable tone="surface" accessibilityRole="button" accessibilityLabel="Close Now playing" onPress={close} style={styles.close}>
          <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={Palette.text} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M6 9l6 6 6-6" />
          </Svg>
        </Touchable>
        <Text accessibilityRole="header" style={styles.heading}>
          Now playing
        </Text>
        <View style={styles.spacer} />
      </View>
      <View style={styles.art}>
        <Artwork uri={song.artworkPath} size={artSize} radius={24} />
      </View>
      <View accessible style={styles.song}>
        <Text numberOfLines={2} style={styles.title}>
          {song.title}
        </Text>
        <Text numberOfLines={1} style={styles.artist}>
          {song.artistName ?? 'Unknown artist'}
        </Text>
      </View>
      <View style={styles.controls}>
        <SeekBar position={player.position} duration={player.duration} onSeek={player.seekTo} />
        <PlayerControls
          playing={player.playing}
          shuffle={player.shuffle}
          repeat={player.repeat}
          canSkip={player.canSkip}
          onToggle={player.toggle}
          onPrevious={player.previous}
          onNext={player.next}
          onShuffle={player.setShuffle}
          onRepeat={player.cycleRepeat}
        />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Palette.background, paddingHorizontal: GUTTER, gap: 26 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  close: {
    width: MinTouchTarget,
    height: MinTouchTarget,
    borderRadius: Radius.md,
    backgroundColor: Palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spacer: { width: MinTouchTarget },
  heading: { ...Type.heading, fontSize: 14, lineHeight: 18, color: Palette.text },
  art: { alignItems: 'center' },
  song: { gap: Space.xs },
  title: { ...Type.title, fontSize: 26, lineHeight: 32, color: Palette.text },
  artist: { ...Type.body, color: Palette.textMuted },
  controls: { marginTop: 'auto', marginBottom: 16, gap: 26 },
});
