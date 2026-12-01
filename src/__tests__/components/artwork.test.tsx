import { expect, test } from '@jest/globals';
import { act, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { Artwork } from '@/components/artwork';

const hidden = { includeHiddenElements: true };

test('shows the image when there is one, hidden from screen readers', async () => {
  await render(<Artwork uri="file:///art/low-tide.jpg" size={56} radius={14} />);

  expect(screen.getByTestId('artwork-image', hidden).props.accessible).toBe(false);
  expect(screen.getByTestId('artwork-image', hidden).props.cachePolicy).toBe('memory');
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

test('small artwork uses the thumbnail and falls back to the full cover if it is missing', async () => {
  await render(<Artwork uri="file:///art/low-tide.jpg" size={56} radius={14} />);
  const image = () => screen.getByTestId('artwork-image', hidden);
  expect(image().props.source).toEqual([{ uri: 'file:///art/low-tide.thumb.jpg' }]);

  await act(async () => image().props.onError({ nativeEvent: { error: 'missing' } }));

  expect(image().props.source).toEqual([{ uri: 'file:///art/low-tide.jpg' }]);
});

test('online artwork is shown as is, with no thumbnail', async () => {
  await render(<Artwork uri="https://lh3.googleusercontent.com/art=w120" size={56} radius={14} />);

  expect(screen.getByTestId('artwork-image', hidden).props.source).toEqual([
    { uri: 'https://lh3.googleusercontent.com/art=w120' },
  ]);
});

test('large artwork uses the full cover', async () => {
  await render(<Artwork uri="file:///art/low-tide.jpg" size={300} radius={24} />);

  expect(screen.getByTestId('artwork-image', hidden).props.source).toEqual([{ uri: 'file:///art/low-tide.jpg' }]);
});
