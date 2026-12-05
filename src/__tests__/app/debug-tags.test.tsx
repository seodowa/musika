import { beforeEach, expect, jest, test } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';
import { File } from 'expo-file-system';
import { Redirect, router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { readTagsOrThrow } from '@/models/audio-tags';

import DebugTagsScreen from '@/app/debug-tags';

jest.mock('expo-file-system', () => ({ File: { pickFileAsync: jest.fn() } }));
jest.mock('expo-router', () => ({ router: { navigate: jest.fn() }, Redirect: jest.fn(() => null) }));
jest.mock('@/models/audio-tags', () => ({ readTagsOrThrow: jest.fn() }));

const pickFileAsync = File.pickFileAsync as unknown as jest.Mock<(...args: unknown[]) => Promise<unknown>>;
const mockedReadTags = readTagsOrThrow as jest.MockedFunction<typeof readTagsOrThrow>;
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, bottom: 0, left: 0, right: 0 } };
const renderScreen = () =>
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <DebugTagsScreen />
    </SafeAreaProvider>,
  );

beforeEach(() => {
  pickFileAsync.mockReset();
  mockedReadTags.mockReset();
});

async function pickFile() {
  const user = userEvent.setup();
  await renderScreen();
  await user.press(screen.getByRole('button', { name: 'Pick an audio file' }));
}

test('shows the tags of the picked file, with (none) for missing ones', async () => {
  pickFileAsync.mockResolvedValue({
    canceled: false,
    result: { name: 'song.mp3', uri: 'file:///music/song.mp3' },
  });
  mockedReadTags.mockResolvedValue({ title: 'Glass Hours', artist: 'Northbound Static' });

  await pickFile();

  expect(pickFileAsync).toHaveBeenCalledWith({ mimeTypes: ['audio/*'] });
  expect(mockedReadTags).toHaveBeenCalledWith('file:///music/song.mp3');
  expect(await screen.findByText('Title: Glass Hours')).toBeTruthy();
  expect(screen.getByText('Artist: Northbound Static')).toBeTruthy();
  expect(screen.getByText('Album: (none)')).toBeTruthy();
});

test('shows nothing when the picker is canceled', async () => {
  pickFileAsync.mockResolvedValue({ canceled: true, result: null });

  await pickFile();

  expect(mockedReadTags).not.toHaveBeenCalled();
  expect(screen.queryByText(/^Title:/)).toBeNull();
});

test('shows the error when reading fails', async () => {
  pickFileAsync.mockRejectedValue(new Error('permission denied'));

  await pickFile();

  expect(await screen.findByText('Error: permission denied')).toBeTruthy();
});

test('goes back to Settings', async () => {
  const user = userEvent.setup();
  await renderScreen();

  await user.press(screen.getByRole('button', { name: 'Back to Settings' }));

  expect(router.navigate).toHaveBeenCalledWith('/settings');
});

test('sends release builds to Library', async () => {
  const g = globalThis as unknown as { __DEV__: boolean };
  const dev = g.__DEV__;
  g.__DEV__ = false;
  try {
    await renderScreen();
  } finally {
    g.__DEV__ = dev;
  }

  expect(jest.mocked(Redirect).mock.calls[0][0]).toEqual({ href: '/' });
  expect(screen.queryByRole('button', { name: 'Pick an audio file' })).toBeNull();
});
