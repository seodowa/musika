export function sortKey(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}
