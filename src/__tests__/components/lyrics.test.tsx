import { expect, jest, test } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { Lyrics } from '@/components/lyrics';
import { Palette } from '@/constants/design';

const timed = {
  synced: true,
  lines: [
    { text: 'Streetlights counting down', at: 2 },
    { text: '', at: 4 },
    { text: 'Glass hours, thin as paper', at: 6 },
  ],
};
const plain = {
  synced: false,
  lines: [
    { text: 'Streetlights counting down', at: null },
    { text: 'Glass hours', at: null },
  ],
};
const colorOf = (text: string) => StyleSheet.flatten(screen.getByText(text).props.style).color;

test('says when lyrics are loading or missing', async () => {
  await render(<Lyrics state={{ status: 'loading' }} position={0} onSeek={jest.fn()} />);
  expect(screen.getByText('Loading lyrics…')).toBeTruthy();

  await render(<Lyrics state={{ status: 'none' }} position={0} onSeek={jest.fn()} />);
  expect(screen.getByText('No lyrics for this song')).toBeTruthy();
});

test('timed lyrics light up the current line, and a tapped line plays from there', async () => {
  const onSeek = jest.fn();
  const user = userEvent.setup();
  await render(<Lyrics state={{ status: 'ready', lyrics: timed }} position={3} onSeek={onSeek} />);

  expect(screen.getByRole('button', { name: 'Streetlights counting down', selected: true })).toBeTruthy();
  expect(colorOf('Streetlights counting down')).toBe(Palette.text);
  expect(colorOf('Glass hours, thin as paper')).toBe(Palette.textMuted);

  await user.press(screen.getByRole('button', { name: 'Glass hours, thin as paper' }));
  expect(onSeek).toHaveBeenCalledWith(6);
});

test('plain lyrics are one readable block, not buttons', async () => {
  await render(<Lyrics state={{ status: 'ready', lyrics: plain }} position={30} onSeek={jest.fn()} />);

  expect(screen.queryAllByRole('button')).toHaveLength(0);
  expect(colorOf('Streetlights counting down')).toBe(Palette.text);
  expect(colorOf('Glass hours')).toBe(Palette.text);
});

test('says when lyrics cannot be fetched', async () => {
  await render(<Lyrics state={{ status: 'unavailable' }} position={0} onSeek={jest.fn()} />);

  expect(screen.getByText('Can’t fetch lyrics')).toBeTruthy();
});

test('online lyrics show where they come from', async () => {
  await render(<Lyrics state={{ status: 'ready', lyrics: plain, source: 'Source: Musixmatch' }} position={0} onSeek={jest.fn()} />);

  expect(screen.getByText('Source: Musixmatch')).toBeTruthy();
});

test('lyrics from the file show no source', async () => {
  await render(<Lyrics state={{ status: 'ready', lyrics: plain }} position={0} onSeek={jest.fn()} />);

  expect(screen.queryByText(/^Source:/)).toBeNull();
});
