import { expect, jest, test } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { FilterChips } from '@/components/filter-chips';

const OPTIONS = ['Playlists', 'Albums', 'Artists', 'Saved'] as const;

test('shows every option in order as a named radio group', async () => {
  await render(<FilterChips label="Show" options={OPTIONS} selected="Playlists" onSelect={() => {}} />);

  expect(screen.getByLabelText('Show').props.accessibilityRole).toBe('radiogroup');
  expect(screen.getAllByRole('radio')).toHaveLength(OPTIONS.length);
  const labels = screen.getAllByText(/^(Playlists|Albums|Artists|Saved)$/).map((text) => text.props.children);
  expect(labels).toEqual([...OPTIONS]);
});

test('marks only the selected option as checked', async () => {
  await render(<FilterChips label="Show" options={OPTIONS} selected="Albums" onSelect={() => {}} />);

  expect(screen.getByRole('radio', { name: 'Albums', checked: true })).toBeTruthy();
  for (const option of ['Playlists', 'Artists', 'Saved']) {
    expect(screen.getByRole('radio', { name: option, checked: false })).toBeTruthy();
  }
});

test('reports the pressed option', async () => {
  const onSelect = jest.fn();
  const user = userEvent.setup();
  await render(<FilterChips label="Show" options={OPTIONS} selected="Playlists" onSelect={onSelect} />);

  await user.press(screen.getByRole('radio', { name: 'Artists' }));

  expect(onSelect).toHaveBeenCalledWith('Artists');
});

test('can bleed to the screen edge while lining up with the content at rest', async () => {
  await render(
    <FilterChips label="Show" options={OPTIONS} selected="Playlists" onSelect={() => {}} bleed={20} />,
  );

  const scroller = screen.getByLabelText('Show').parent?.parent;
  const { style, contentContainerStyle } = scroller?.props ?? {};
  expect(StyleSheet.flatten(style)).toMatchObject({ marginHorizontal: -20 });
  expect(StyleSheet.flatten(contentContainerStyle)).toMatchObject({ paddingHorizontal: 20 });
});
