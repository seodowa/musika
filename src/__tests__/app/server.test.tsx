import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { userEvent } from '@testing-library/react-native';
import { renderRouter, screen } from 'expo-router/testing-library';

import { openMemoryDb } from '../../../jest/node-sqlite';
import SettingsScreen from '@/app/settings';
import ServerScreen from '@/app/server';
import AppTabs from '@/components/app-tabs';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';

let mockDb: Db;
const mockStored = new Map<string, string>();

jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  getItemAsync: async (key: string) => mockStored.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => {
    mockStored.set(key, value);
  },
}));

const SERVER_URL = 'https://music.example.com';
const KEY = 'k'.repeat(32);

beforeEach(async () => {
  ({ db: mockDb } = openMemoryDb());
  await migrate(mockDb);
  mockStored.clear();
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function openServer() {
  const user = userEvent.setup();
  const router = await renderRouter({
    _layout: AppTabs,
    index: () => null,
    search: () => null,
    settings: SettingsScreen,
    server: ServerScreen,
  });
  await user.press(screen.getByRole('tab', { name: 'Settings' }));
  await user.press(screen.getByText('Server'));
  await screen.findByLabelText('Server address');
  return { user, router };
}

function serve(status: number, body: unknown) {
  return jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

test('saves a valid address and key, cleaned up', async () => {
  const { user } = await openServer();

  await user.type(screen.getByLabelText('Server address'), `${SERVER_URL}/`);
  await user.type(screen.getByLabelText('Access key'), ` ${KEY}`);
  await user.press(screen.getByRole('button', { name: 'Save' }));

  expect(await screen.findByText('Saved.')).toBeTruthy();
  expect(JSON.parse(mockStored.get('musika.server') ?? '{}')).toEqual({ url: SERVER_URL, key: KEY });
  expect(screen.getByLabelText('Server address').props.value).toBe(SERVER_URL);
});

test('explains a bad address and saves nothing', async () => {
  const { user } = await openServer();

  await user.type(screen.getByLabelText('Server address'), 'https://music.example.com/api');
  await user.type(screen.getByLabelText('Access key'), KEY);
  await user.press(screen.getByRole('button', { name: 'Save' }));

  expect(await screen.findByText(/nothing after the name/)).toBeTruthy();
  expect(mockStored.size).toBe(0);
});

test('shows the saved server when opened', async () => {
  mockStored.set('musika.server', JSON.stringify({ url: SERVER_URL, key: KEY }));
  await openServer();

  expect(await screen.findByDisplayValue(SERVER_URL)).toBeTruthy();
});

test('tests the connection with the key', async () => {
  mockStored.set('musika.server', JSON.stringify({ url: SERVER_URL, key: KEY }));
  const fetchMock = serve(200, { results: [] });
  const { user } = await openServer();
  await screen.findByDisplayValue(SERVER_URL);

  await user.press(screen.getByRole('button', { name: 'Test connection' }));

  expect(await screen.findByText('Connected. Search works.')).toBeTruthy();
  expect(fetchMock.mock.calls[0][1]?.headers).toEqual({ Authorization: `Bearer ${KEY}` });
});

test('says when the server refuses the key', async () => {
  mockStored.set('musika.server', JSON.stringify({ url: SERVER_URL, key: KEY }));
  serve(401, { error: 'unauthorized' });
  const { user } = await openServer();
  await screen.findByDisplayValue(SERVER_URL);

  await user.press(screen.getByRole('button', { name: 'Test connection' }));

  expect(await screen.findByText(/didn’t accept the access key/)).toBeTruthy();
});

test('says when the server can’t be reached', async () => {
  mockStored.set('musika.server', JSON.stringify({ url: SERVER_URL, key: KEY }));
  jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Network request failed'));
  const { user } = await openServer();
  await screen.findByDisplayValue(SERVER_URL);

  await user.press(screen.getByRole('button', { name: 'Test connection' }));

  expect(await screen.findByText(/Couldn’t reach the server/)).toBeTruthy();
});

test('an old status is gone when the screen is opened again', async () => {
  const { user } = await openServer();
  await user.type(screen.getByLabelText('Server address'), SERVER_URL);
  await user.type(screen.getByLabelText('Access key'), KEY);
  await user.press(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('Saved.');

  await user.press(screen.getByRole('button', { name: 'Back to Settings' }));
  await user.press(screen.getByText('Server'));

  expect(await screen.findByLabelText('Server address')).toBeTruthy();
  expect(screen.queryByText('Saved.')).toBeNull();
});

test('Back to Settings returns to Settings', async () => {
  const { user, router } = await openServer();

  await user.press(screen.getByRole('button', { name: 'Back to Settings' }));

  expect(router.getPathname()).toBe('/settings');
});
