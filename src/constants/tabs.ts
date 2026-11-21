export const TABS = [
  { name: 'library', route: 'index', label: 'Library' },
  { name: 'queue', route: 'queue', label: 'Queue' },
  { name: 'search', route: 'search', label: 'Search' },
  { name: 'profile', route: 'profile', label: 'Profile' },
] as const;

export type Tab = (typeof TABS)[number];
export type TabName = Tab['name'];

export function tabForRoute(route: string): Tab | undefined {
  return TABS.find((tab) => tab.route === route);
}

export function tabHref(tab: Tab) {
  return tab.route === 'index' ? '/' : (`/${tab.route}` as const);
}
