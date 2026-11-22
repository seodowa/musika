import { expect, jest, test } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

import { PlayerViews } from '@/components/player-views';

async function renderViews(lyrics: boolean) {
  const handlers = { onLyrics: jest.fn(), onQueue: jest.fn() };
  await render(<PlayerViews lyrics={lyrics} {...handlers} />);
  return handlers;
}

const lyrics = () => screen.getByRole('togglebutton', { name: 'Lyrics' });

test('Lyrics is a toggle that shows its label only when on', async () => {
  await renderViews(false);
  expect(lyrics().props.accessibilityState).toMatchObject({ checked: false });
  expect(screen.queryByText('Lyrics')).toBeNull();

  await renderViews(true);
  expect(lyrics().props.accessibilityState).toMatchObject({ checked: true });
  expect(screen.getByText('Lyrics')).toBeTruthy();
});

test('the buttons call through', async () => {
  const { onLyrics, onQueue } = await renderViews(false);
  const user = userEvent.setup();

  await user.press(lyrics());
  await user.press(screen.getByRole('button', { name: 'Queue' }));

  expect(onLyrics).toHaveBeenCalledTimes(1);
  expect(onQueue).toHaveBeenCalledTimes(1);
});
