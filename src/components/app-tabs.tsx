import { Tabs, type BottomTabBarProps } from 'expo-router/tabs';
import { StyleSheet, View } from 'react-native';

import { PillTabBar, TAB_BAR_GAP, type TabName } from '@/components/pill-tab-bar';
import { Palette } from '@/constants/design';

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

function AppTabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const focused = state.routes[state.index];
  const active = TAB_FOR_ROUTE[focused.name];
  if (!active) return null;

  const select = (tab: TabName) => {
    const route = state.routes.find((r) => r.name === ROUTE_FOR_TAB[tab]);
    if (!route) return;
    const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (route.key !== focused.key && !event.defaultPrevented) navigateToTab(route.key);
  };

  return (
    <View pointerEvents="box-none" style={[styles.dock, { bottom: insets.bottom + TAB_BAR_GAP }]}>
      <PillTabBar active={active} onSelect={select} />
    </View>
  );
}

export default function AppTabs() {
  return (
    <Tabs
      tabBar={(props) => <AppTabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: Palette.background } }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="search" />
      <Tabs.Screen name="profile" />
      <Tabs.Screen name="local-folders" />
      <Tabs.Screen name="debug-tags" />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  dock: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
});
