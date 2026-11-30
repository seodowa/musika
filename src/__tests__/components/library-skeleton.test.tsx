import { expect, test } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';

import { LibrarySkeleton } from '@/components/library-skeleton';

test('is announced once as loading, not as empty rows', async () => {
  await render(<LibrarySkeleton />);

  const skeleton = screen.getByLabelText('Loading your library');
  expect(skeleton.props.accessibilityRole).toBe('progressbar');
  expect(skeleton.props.accessible).toBe(true);
});

test('draws six placeholder rows by default, or the number asked for', async () => {
  const { rerender } = await render(<LibrarySkeleton />);
  expect(screen.getAllByTestId('skeleton-row', { includeHiddenElements: true })).toHaveLength(6);

  await rerender(<LibrarySkeleton rows={3} />);
  expect(screen.getAllByTestId('skeleton-row', { includeHiddenElements: true })).toHaveLength(3);
});
