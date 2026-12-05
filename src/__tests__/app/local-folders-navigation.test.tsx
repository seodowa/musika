import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, userEvent } from '@testing-library/react-native';
import { Directory } from 'expo-file-system';
import { renderRouter, screen } from 'expo-router/testing-library';
import { BackHandler, StyleSheet } from 'react-native';

import { openMemoryDb } from '../../../jest/node-sqlite';
import LocalFoldersScreen from '@/app/local-folders';
import SettingsScreen from '@/app/settings';
import AppTabs from '@/components/app-tabs';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';

let mockDb: Db;

jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('@/models/audio-tags', () => ({ readTags: async () => ({}) }));
jest.mock('expo-file-system', () => {
  class MockDirectory {
    static pickDirectoryAsync = jest.fn();
    uri: string;
    constructor(mockUri: string) {
      this.uri = mockUri;
    }
    get exists() {
      return true;
    }
    list() {
      return [];
    }
  }
  return { Directory: MockDirectory };
});

type BackPress = () => boolean | null | undefined;
let backHandlers: BackPress[] = [];

beforeEach(async () => {
  ({ db: mockDb } = openMemoryDb());
  await migrate(mockDb);
  backHandlers = [];
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
    backHandlers.push(handler as BackPress);
    return { remove: () => (backHandlers = backHandlers.filter((h) => h !== handler)) };
  });
});

const pressBack = () => act(() => void [...backHandlers].reverse().some((handler) => handler()));

async function openLocalFolders() {
  const user = userEvent.setup();
  const router = await renderRouter({
    _layout: AppTabs,
    index: () => null,
    search: () => null,
    settings: SettingsScreen,
    'local-folders': LocalFoldersScreen,
  });
  await user.press(screen.getByRole('tab', { name: 'Settings' }));
  await user.press(screen.getByText('Local folders'));
  await screen.findByText('No folders yet.');
  return { user, router };
}

test('the back button returns to Settings', async () => {
  const { router } = await openLocalFolders();

  await pressBack();

  expect(router.getPathname()).toBe('/settings');
});

test('an old status line is gone when the screen is opened again', async () => {
  (Directory.pickDirectoryAsync as unknown as jest.Mock<() => Promise<{ uri: string }>>).mockResolvedValue({
    uri: 'content://com.android.externalstorage.documents/tree/primary%3AMusic',
  });
  const { user } = await openLocalFolders();
  await user.press(screen.getByRole('button', { name: 'Add folder' }));
  await screen.findByText('Music is up to date.');

  await user.press(screen.getByRole('button', { name: 'Back to Settings' }));
  await user.press(screen.getByText('Local folders'));

  expect(await screen.findByLabelText('Music, 0 songs')).toBeTruthy();
  expect(screen.queryByText('Music is up to date.')).toBeNull();
});

test('leaves no room for a tab bar it doesn’t show', async () => {
  await openLocalFolders();

  const style = StyleSheet.flatten(screen.getByRole('header', { name: 'Local folders' }).parent?.parent?.parent?.props.style);
  expect(style.paddingBottom).toBe(0);
});
