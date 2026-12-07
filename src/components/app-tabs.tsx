import { Tabs, type BottomTabBarProps } from 'expo-router/tabs';
import { startTransition, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { MINI_PLAYER_GAP, MiniPlayer } from '@/components/mini-player';
import { NowPlayingHost, useOpenNowPlaying } from '@/components/now-playing';
import { PillTabBar, TAB_BAR_CLEARANCE, TAB_BAR_GAP } from '@/components/pill-tab-bar';
import { Palette, Space } from '@/constants/design';
import { TABS, tabForRoute, type TabName } from '@/constants/tabs';
import { DownloadQueueProvider } from '@/controllers/download-queue';
import { PlayerProvider, usePlayer, usePlayerProgress } from '@/controllers/player';

function NowPlayingBar({ bottom }: { bottom: number }) {
  const { current, playing, canSkip, toggle, previous, next, stop } = usePlayer();
  const { position, duration } = usePlayerProgress();
  const openNowPlaying = useOpenNowPlaying();
  if (!current) return null;
  return (
    <View style={[styles.miniPlayer, { bottom }]}>
      <MiniPlayer
        title={current.title}
        artist={current.artistName}
        artworkPath={current.artworkPath}
        playing={playing}
        progress={duration > 0 ? position / duration : 0}
        canSkip={canSkip}
        onToggle={toggle}
        onPrevious={previous}
        onNext={next}
        onOpen={openNowPlaying}
        onStop={stop}
      />
    </View>
  );
}

function AppTabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const focused = state.routes[state.index];
  const active = tabForRoute(focused.name)?.name;
  const [pressed, setPressed] = useState<TabName | null>(null);
  const [settled, setSettled] = useState(active);
  if (active !== settled) {
    setSettled(active);
    setPressed(null);
  }
  if (!active) return null;

  const select = (tab: TabName) => {
    const route = state.routes.find((r) => tabForRoute(r.name)?.name === tab);
    if (!route) return;
    const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (route.key === focused.key || event.defaultPrevented) return;
    setPressed(tab);
    startTransition(() => navigateToTab(route.key));
  };

  return (
    <>
      <NowPlayingBar bottom={insets.bottom + TAB_BAR_CLEARANCE + MINI_PLAYER_GAP} />
      <View pointerEvents="box-none" style={[styles.dock, { bottom: insets.bottom + TAB_BAR_GAP }]}>
        <PillTabBar active={pressed ?? active} onSelect={select} />
      </View>
    </>
  );
}

export default function AppTabs() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <PlayerProvider>
        <DownloadQueueProvider>
          <NowPlayingHost>
            <Tabs
              tabBar={(props) => <AppTabBar {...props} />}
              screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: Palette.background } }}>
              {TABS.map((tab) => (
                <Tabs.Screen key={tab.route} name={tab.route} />
              ))}
              <Tabs.Screen name="local-folders" />
              <Tabs.Screen name="server" />
              <Tabs.Screen name="downloads" />
              <Tabs.Screen name="collection" />
              <Tabs.Screen name="playlist" />
              <Tabs.Screen name="debug-tags" />
            </Tabs>
          </NowPlayingHost>
        </DownloadQueueProvider>
      </PlayerProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  miniPlayer: { position: 'absolute', left: Space.xl, right: Space.xl },
  dock: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
});
