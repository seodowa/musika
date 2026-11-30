export type LibrarySort = 'name' | 'artist' | 'recentlyPlayed' | 'recentlyAdded';

export function tidyName(text: string | null | undefined): string {
  return (text ?? '').trim().replace(/\s+/g, ' ');
}

export function sortKey(text: string): string {
  return tidyName(text).toLocaleLowerCase();
}
