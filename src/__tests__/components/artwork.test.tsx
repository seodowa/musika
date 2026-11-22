import { expect, test } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { Artwork } from '@/components/artwork';

const hidden = { includeHiddenElements: true };

test('shows the image when there is one, hidden from screen readers', async () => {
  await render(<Artwork uri="file:///art/low-tide.jpg" size={56} radius={14} />);

  expect(screen.getByTestId('artwork-image', hidden).props.accessible).toBe(false);
  expect(screen.queryByTestId('artwork-placeholder', hidden)).toBeNull();
});

test('shows the placeholder when there is no image, hidden from screen readers', async () => {
  await render(<Artwork uri={null} size={56} radius={14} />);

  expect(screen.queryByTestId('artwork-placeholder')).toBeNull();
  const placeholder = screen.getByTestId('artwork-placeholder', hidden);
  expect(StyleSheet.flatten(placeholder.props.style)).toMatchObject({ width: 56, height: 56, borderRadius: 14 });
});

test('can be round, for artists', async () => {
  await render(<Artwork uri={null} size={56} radius={14} round />);

  expect(StyleSheet.flatten(screen.getByTestId('artwork-placeholder', hidden).props.style).borderRadius).toBe(28);
});
