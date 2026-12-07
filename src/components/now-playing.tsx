import { router } from 'expo-router';
import { createContext, Fragment, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { BackHandler, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Path } from 'react-native-svg';

import { Artwork } from '@/components/artwork';
import { Lyrics } from '@/components/lyrics';
import { PlayerControls } from '@/components/player-controls';
import { PLAYER_VIEWS_HEIGHT, PlayerViews } from '@/components/player-views';
import { SeekBar } from '@/components/seek-bar';
import { Touchable } from '@/components/touchable';
import { MinTouchTarget, Palette, Radius, Space, Type } from '@/constants/design';
import { useLyrics } from '@/controllers/lyrics';
import { usePlayer, usePlayerProgress } from '@/controllers/player';
import type { SongRow } from '@/models/songs';

const GUTTER = Space.xl;
const SLIDE_UP = { duration: 280, easing: Easing.out(Easing.cubic) };
const SLIDE_DOWN = { duration: 190, easing: Easing.in(Easing.cubic) };
const VIEWS_GAP = Space.xxl;

const OpenNowPlayingContext = createContext<() => void>(() => {});

export function useOpenNowPlaying() {
  return useContext(OpenNowPlayingContext);
}

export function NowPlayingHost({ children }: { children: ReactNode }) {
  const { current } = usePlayer();
  const [open, setOpen] = useState(false);
  if (open && !current) setOpen(false);
  const show = useCallback(() => setOpen(true), []);
  const hide = useCallback(() => setOpen(false), []);

  return (
    <OpenNowPlayingContext value={show}>
      <View style={styles.page} importantForAccessibility={open ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={open}>
        {children}
      </View>
      {open && current && <NowPlaying song={current} onClosed={hide} />}
    </OpenNowPlayingContext>
  );
}

function NowPlaying({ song, onClosed }: { song: SongRow; onClosed: () => void }) {
  const player = usePlayer();
  const { position, duration } = usePlayerProgress();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [showLyrics, setShowLyrics] = useState(false);
  const lyrics = useLyrics(showLyrics ? song : null);
  const [artBox, setArtBox] = useState(0);
  const offset = useSharedValue(height);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateY: offset.get() }] }));

  const close = useCallback(() => {
    offset.set(
      withTiming(height, SLIDE_DOWN, (finished) => {
        if (finished) scheduleOnRN(onClosed);
      }),
    );
  }, [offset, height, onClosed]);

  useEffect(() => {
    offset.set(withTiming(0, SLIDE_UP));
  }, [offset]);

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showLyrics) setShowLyrics(false);
      else close();
      return true;
    });
    return () => back.remove();
  }, [close, showLyrics]);

  const openQueue = () => {
    router.navigate('/queue');
    close();
  };

  const artSize = Math.min(width - GUTTER * 2, artBox);
  const artistName = song.artistName ?? 'Unknown artist';

  return (
    <Animated.View
      accessibilityViewIsModal
      style={[
        styles.screen,
        { paddingTop: insets.top + Space.md, paddingBottom: insets.bottom + VIEWS_GAP + PLAYER_VIEWS_HEIGHT + Space.sm },
        slide,
      ]}>
      <View style={styles.header}>
        <Touchable tone="surface" accessibilityRole="button" accessibilityLabel="Close Now playing" onPress={close} style={styles.close}>
          <Svg
            width={22}
            height={22}
            viewBox="0 0 24 24"
            fill="none"
            stroke={Palette.text}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round">
            <Path d="M6 9l6 6 6-6" />
          </Svg>
        </Touchable>
        <Text accessibilityRole="header" style={styles.heading}>
          {showLyrics ? 'Lyrics' : 'Now playing'}
        </Text>
        <View style={styles.spacer} />
      </View>
      {lyrics.status === 'off' ? (
        <Fragment key="art">
          <View style={styles.art} onLayout={(event) => setArtBox(event.nativeEvent.layout.height)}>
            {artSize > 0 && <Artwork uri={song.artworkPath} size={artSize} radius={24} />}
          </View>
          <View accessible style={styles.song}>
            <Text numberOfLines={2} style={styles.title}>
              {song.title}
            </Text>
            <Text numberOfLines={1} style={styles.artist}>
              {artistName}
            </Text>
          </View>
        </Fragment>
      ) : (
        <Fragment key="lyrics">
          <View style={styles.songRow}>
            <Artwork uri={song.artworkPath} size={48} radius={Radius.sm} />
            <View accessible style={styles.songRowText}>
              <Text numberOfLines={1} style={styles.songRowTitle}>
                {song.title}
              </Text>
              <Text numberOfLines={1} style={styles.songRowArtist}>
                {artistName}
              </Text>
            </View>
            {lyrics.status === 'ready' && lyrics.lyrics.synced && <Text style={styles.badge}>Synced</Text>}
          </View>
          <Lyrics state={lyrics} position={position} onSeek={player.seekTo} />
        </Fragment>
      )}
      <View style={styles.controls}>
        <SeekBar position={position} duration={duration} onSeek={player.seekTo} />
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
      <View pointerEvents="box-none" style={[styles.views, { bottom: insets.bottom + VIEWS_GAP }]}>
        <PlayerViews lyrics={showLyrics} onLyrics={() => setShowLyrics((on) => !on)} onQueue={openQueue} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  screen: { position: 'absolute', inset: 0, backgroundColor: Palette.background, paddingHorizontal: GUTTER, gap: 26 },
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
  art: { flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center' },
  songRow: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  songRowText: { flex: 1, gap: 2, minWidth: 0 },
  songRowTitle: { ...Type.bodyStrong, color: Palette.text },
  songRowArtist: { ...Type.meta, fontFamily: 'Inter_400Regular', color: Palette.textMuted },
  badge: {
    ...Type.caption,
    color: Palette.text,
    backgroundColor: Palette.surface,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    overflow: 'hidden',
  },
  views: { position: 'absolute', left: 0, right: 0 },
  song: { gap: Space.xs },
  title: { ...Type.title, fontSize: 26, lineHeight: 32, color: Palette.text },
  artist: { ...Type.body, color: Palette.textMuted },
  controls: { marginTop: 'auto', marginBottom: 16, gap: 26 },
});
