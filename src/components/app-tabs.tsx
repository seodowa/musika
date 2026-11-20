import { Tabs, type BottomTabBarProps } from 'expo-router/tabs';
import { StyleSheet, View } from 'react-native';

import { PillTabBar, type TabName } from '@/components/pill-tab-bar';
import { Palette } from '@/constants/design';

const ROUTE_FOR_TAB: Record<TabName, string> = {
  library: 'index',
  search: 'search',
  profile: 'profile',
};

const TAB_FOR_ROUTE = Object.fromEntries(
  Object.entries(ROUTE_FOR_TAB).map(([tab, route]) => [route, tab as TabName]),
);

const BAR_BOTTOM_GAP = 24;

function AppTabBar({ state, navigateToTab, insets }: BottomTabBarProps) {
  const active = TAB_FOR_ROUTE[state.routes[state.index].name];
  if (!active) return null;

  const select = (tab: TabName) => {
    const route = state.routes.find((r) => r.name === ROUTE_FOR_TAB[tab]);
    if (route) navigateToTab(route.key);
  };

  return (
    <View pointerEvents="box-none" style={[styles.dock, { bottom: insets.bottom + BAR_BOTTOM_GAP }]}>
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
