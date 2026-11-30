import { expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { RecentlyPlayed } from '@/components/recently-played';
import type { RecentItem } from '@/models/plays';

const ITEMS: RecentItem[] = [
  { kind: 'playlist', id: 1, title: 'Late Drive', artistName: null, artworkPath: null, playedAt: 30 },
  { kind: 'album', id: 1, title: 'Low Tide', artistName: 'Northbound Static', artworkPath: null, playedAt: 20 },
  { kind: 'song', id: 4, title: 'Glass Hours', artistName: 'Northbound Static', artworkPath: null, playedAt: 10 },
];

test('shows nothing until something has been played', async () => {
  await render(<RecentlyPlayed items={[]} />);

  expect(screen.queryByRole('header', { name: 'Recently played' })).toBeNull();
});

test('shows a heading and each item in order with what kind it is', async () => {
  await render(<RecentlyPlayed items={ITEMS} />);

  expect(screen.getByRole('header', { name: 'Recently played' })).toBeTruthy();
  expect(screen.getByLabelText('Late Drive, Playlist')).toBeTruthy();
  expect(screen.getByLabelText('Low Tide, Album')).toBeTruthy();
  expect(screen.getByLabelText('Glass Hours, Song')).toBeTruthy();
  const titles = screen.getAllByText(/^(Late Drive|Low Tide|Glass Hours)$/).map((t) => t.props.children);
  expect(titles).toEqual(['Late Drive', 'Low Tide', 'Glass Hours']);
});

test('opens the pressed item', async () => {
  const onPress = jest.fn();
  const user = userEvent.setup();
  await render(<RecentlyPlayed items={ITEMS} onPress={onPress} />);

  await user.press(screen.getByRole('button', { name: 'Low Tide, Album' }));

  expect(onPress).toHaveBeenCalledWith(ITEMS[1]);
});

test('a tile shrinks while it is held, instead of changing colour', async () => {
  await render(<RecentlyPlayed items={ITEMS} onPress={() => {}} />);
  const tile = screen.getByRole('button', { name: 'Glass Hours, Song' });
  const style = () => StyleSheet.flatten(tile.props.style);

  await fireEvent(tile, 'pressIn');
  const scale = (style().transform as { scale: number }[])[0].scale;
  expect(scale).toBeLessThan(1);
  expect(scale).toBeGreaterThan(0.9);
  expect(style().backgroundColor).toBeUndefined();

  await fireEvent(tile, 'pressOut');
  expect(style().transform).toBeUndefined();
});
