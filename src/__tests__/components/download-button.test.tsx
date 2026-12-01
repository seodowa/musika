import { expect, jest, test } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

import { DownloadButton } from '@/components/download-button';

const hidden = { includeHiddenElements: true };

test.each([
  ['idle', 'Download Undertow'],
  ['paused', 'Resume download of Undertow'],
  ['failed', 'Download of Undertow failed. Try again'],
] as const)('a %s song offers a button to download it', async (state, label) => {
  const onPress = jest.fn();
  await render(<DownloadButton title="Undertow" state={state} onPress={onPress} />);

  await userEvent.setup().press(screen.getByRole('button', { name: label }));

  expect(onPress).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId('download-progress', hidden)).toBeNull();
});

test('a download in progress shows its progress and can be cancelled', async () => {
  const onPress = jest.fn();
  await render(<DownloadButton title="Undertow" state="waiting" progress={0.62} onPress={onPress} />);

  await userEvent.setup().press(screen.getByRole('button', { name: 'Cancel download of Undertow, 62%' }));

  expect(onPress).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('download-progress', hidden)).toBeTruthy();
});

test('progress outside 0 to 100% is clamped', async () => {
  await render(<DownloadButton title="Undertow" state="waiting" progress={1.7} onPress={() => {}} />);

  expect(screen.getByRole('button', { name: 'Cancel download of Undertow, 100%' })).toBeTruthy();
});

test('a downloaded song shows a check and is not a button', async () => {
  await render(<DownloadButton title="Undertow" state="done" onPress={() => {}} />);

  expect(screen.getByLabelText('Undertow is downloaded')).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.getByTestId('download-done', hidden)).toBeTruthy();
});
