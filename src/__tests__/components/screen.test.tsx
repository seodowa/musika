import { expect, jest, test } from '@jest/globals';
import type { FlashListRef } from '@shopify/flash-list';
import { act, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Tabs } from 'expo-router/tabs';
import { renderRouter } from 'expo-router/testing-library';
import { StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { TAB_BAR_CLEARANCE } from '@/components/pill-tab-bar';
import { Screen, useBottomBarSpace, useStopScrollOnBlur } from '@/components/screen';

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

test('shows an optional greeting line just above the title', async () => {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <Screen title="Library" eyebrow="Good evening" />
    </SafeAreaProvider>,
  );

  const eyebrow = screen.getByText('Good evening');
  const title = screen.getByRole('header', { name: 'Library' });
  expect(eyebrow.parent).toBe(title.parent);
  const order = title.parent?.children ?? [];
  expect(order.indexOf(eyebrow)).toBe(order.indexOf(title) - 1);
});

test('shows an optional action beside the title', async () => {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <Screen title="Library" action={<Text>Action</Text>} />
    </SafeAreaProvider>,
  );

  const headings = screen.getByRole('header', { name: 'Library' }).parent;
  const action = screen.getByText('Action');
  expect(action.parent).toBe(headings?.parent);
});

test('keeps content clear of the status bar and runs to the bottom, under the floating tab bar', async () => {
  await renderScreen();

  const style = StyleSheet.flatten(screen.getByText('Body').parent?.props.style);
  expect(style.paddingTop).toBe(47);
  expect(style.paddingBottom).toBe(0);
});

test('tells scrolling content how much room the floating bars take', async () => {
  function Space() {
    return <Text>{`room ${useBottomBarSpace()}`}</Text>;
  }
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <Space />
    </SafeAreaProvider>,
  );

  expect(screen.getByText(`room ${34 + TAB_BAR_CLEARANCE}`)).toBeTruthy();
});

test('leaving a screen stops its list where it is, and coming back leaves it there', async () => {
  const scrollToOffset = jest.fn();
  const list = { current: { getAbsoluteLastScrollOffset: () => 420, scrollToOffset } as unknown as FlashListRef<unknown> };
  function Listed() {
    useStopScrollOnBlur(list);
    return <Text>Listed</Text>;
  }
  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="settings" />
      </Tabs>
    ),
    index: Listed,
    settings: () => <Text>Settings</Text>,
  });

  await act(async () => router.push('/settings'));
  expect(scrollToOffset).toHaveBeenCalledTimes(1);
  expect(scrollToOffset).toHaveBeenCalledWith({ offset: 420, animated: false });

  await act(async () => router.back());
  expect(scrollToOffset).toHaveBeenCalledTimes(1);
});
