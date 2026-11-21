import { Tabs, type BottomTabBarProps } from 'expo-router/tabs';
import { startTransition, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { MINI_PLAYER_GAP, MiniPlayer } from '@/components/mini-player';
import { PillTabBar, TAB_BAR_CLEARANCE, TAB_BAR_GAP, type TabName } from '@/components/pill-tab-bar';
import { Palette, Space } from '@/constants/design';
import { PlayerProvider, usePlayer } from '@/controllers/player';

const ROUTE_FOR_TAB: Record<TabName, string> = {
  library: 'index',
  search: 'search',
  profile: 'profile',
};

const TAB_FOR_ROUTE: Partial<Record<string, TabName>> = {
  index: 'library',
  search: 'search',
  profile: 'profile',
};

function NowPlayingBar({ bottom }: { bottom: number }) {
  const { current, playing, position, duration, toggle, previous, next } = usePlayer();
  if (!current) return null;
  return (
    <View style={[styles.miniPlayer, { bottom }]}>
      <MiniPlayer
        title={current.title}
        artist={current.artistName}
        artworkPath={current.artworkPath}
        playing={playing}
        progress={duration > 0 ? position / duration : 0}
        onToggle={toggle}
        onPrevious={previous}
        onNext={next}
      />
    </View>
  );
}

function AppTabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const focused = state.routes[state.index];
  const active = TAB_FOR_ROUTE[focused.name];
  const [pressed, setPressed] = useState<TabName | null>(null);
  const [settled, setSettled] = useState(active);
  if (active !== settled) {
    setSettled(active);
    setPressed(null);
  }
  if (!active) return null;

  const select = (tab: TabName) => {
    const route = state.routes.find((r) => r.name === ROUTE_FOR_TAB[tab]);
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
    <PlayerProvider>
      <Tabs
        tabBar={(props) => <AppTabBar {...props} />}
        screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: Palette.background } }}>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="search" />
        <Tabs.Screen name="profile" />
        <Tabs.Screen name="local-folders" />
        <Tabs.Screen name="debug-tags" />
      </Tabs>
    </PlayerProvider>
  );
}

const styles = StyleSheet.create({
  miniPlayer: { position: 'absolute', left: Space.xl, right: Space.xl },
  dock: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
});
