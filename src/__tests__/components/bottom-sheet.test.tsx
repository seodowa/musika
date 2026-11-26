import { expect, jest, test } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { BottomSheet, SheetOption } from '@/components/bottom-sheet';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, bottom: 34, left: 0, right: 0 },
};

async function renderSheet(visible: boolean) {
  const onClose = jest.fn();
  const onPress = jest.fn();
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <BottomSheet visible={visible} title="Glass Hours" closeLabel="Close song menu" onClose={onClose}>
        <SheetOption label="Play next" role="button" onPress={onPress} />
      </BottomSheet>
    </SafeAreaProvider>,
  );
  return { onClose, onPress, user: userEvent.setup() };
}

test('shows a heading and its options when visible', async () => {
  const { user, onPress } = await renderSheet(true);

  expect(screen.getByRole('header', { name: 'Glass Hours' })).toBeTruthy();
  await user.press(screen.getByRole('button', { name: 'Play next' }));
  expect(onPress).toHaveBeenCalledTimes(1);
});

test('tapping outside asks to close', async () => {
  const { user, onClose } = await renderSheet(true);

  await user.press(screen.getByRole('button', { name: 'Close song menu' }));

  expect(onClose).toHaveBeenCalledTimes(1);
});

test('shows nothing when hidden', async () => {
  await renderSheet(false);

  expect(screen.queryByText('Glass Hours')).toBeNull();
});
