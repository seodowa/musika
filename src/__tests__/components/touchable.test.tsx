import { expect, jest, test } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';
import { Text } from 'react-native';

import { pressedColor, Touchable } from '@/components/touchable';
import { Palette } from '@/constants/design';

test('is a named button that reports presses', async () => {
  const onPress = jest.fn();
  const user = userEvent.setup();
  await render(
    <Touchable accessibilityRole="button" onPress={onPress}>
      <Text>Add folder</Text>
    </Touchable>,
  );

  await user.press(screen.getByRole('button', { name: 'Add folder' }));

  expect(onPress).toHaveBeenCalledTimes(1);
});

test('turns a shade lighter than what it sits on, or darker on cream', () => {
  expect(pressedColor('background')).toBe(Palette.surface);
  expect(pressedColor('surface')).toBe(Palette.surfaceStrong);
  expect(pressedColor('accent')).toBe(Palette.accentPressed);
});
