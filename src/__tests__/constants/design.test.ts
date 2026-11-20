import { describe, expect, test } from '@jest/globals';

import { FontFiles, Palette, Type } from '@/constants/design';

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(foreground: string, background: string): number {
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

describe('text contrast meets WCAG AA (4.5:1)', () => {
  const pairs: [keyof typeof Palette, keyof typeof Palette][] = [
    ['text', 'background'],
    ['text', 'surface'],
    ['text', 'surfaceStrong'],
    ['textMuted', 'background'],
    ['textMuted', 'surface'],
    ['onAccent', 'accent'],
  ];

  test.each(pairs)('%s on %s', (foreground, background) => {
    expect(contrast(Palette[foreground], Palette[background])).toBeGreaterThanOrEqual(4.5);
  });
});

test('every text style uses a font that is loaded', () => {
  for (const style of Object.values(Type)) {
    expect(Object.keys(FontFiles)).toContain(style.fontFamily);
  }
});
