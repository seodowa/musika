import { expect, test } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { TAB_BAR_CLEARANCE } from '@/components/pill-tab-bar';
import { Screen } from '@/components/screen';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, bottom: 34, left: 0, right: 0 },
};

async function renderScreen() {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <Screen title="Library">
        <Text>Body</Text>
      </Screen>
    </SafeAreaProvider>,
  );
}

test('shows the title as a header above its content', async () => {
  await renderScreen();

  expect(screen.getByRole('header', { name: 'Library' })).toBeTruthy();
  expect(screen.getByText('Body')).toBeTruthy();
});

test('keeps content clear of the status bar and the floating tab bar', async () => {
  await renderScreen();

  const style = StyleSheet.flatten(screen.getByRole('header').parent?.props.style);
  expect(style.paddingTop).toBe(47);
  expect(style.paddingBottom).toBe(34 + TAB_BAR_CLEARANCE);
});
