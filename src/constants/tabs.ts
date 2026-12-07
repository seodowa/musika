export const TABS = [
  { name: 'library', route: 'index', label: 'Library' },
  { name: 'queue', route: 'queue', label: 'Queue' },
  { name: 'search', route: 'search', label: 'Search' },
  { name: 'settings', route: 'settings', label: 'Settings' },
] as const;

export type Tab = (typeof TABS)[number];
export type TabName = Tab['name'];

export function tabForRoute(route: string): Tab | undefined {
  return TABS.find((tab) => tab.route === (route === 'playlist' ? 'index' : route));
}
