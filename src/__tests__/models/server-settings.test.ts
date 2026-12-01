import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { loadServerSettings, parseServerSettings, saveServerSettings } from '@/models/server-settings';

const mockStored = new Map<string, string>();

jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  getItemAsync: async (key: string) => mockStored.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => {
    mockStored.set(key, value);
  },
}));

const KEY = 'k'.repeat(32);

beforeEach(() => mockStored.clear());

describe('parseServerSettings', () => {
  it('keeps the origin and trims the key', () => {
    expect(parseServerSettings(' https://music.example.com/ ', ` ${KEY}\n`, false)).toEqual({
      ok: true,
      settings: { url: 'https://music.example.com', key: KEY },
    });
  });

  it.each([
    'http://music.example.com',
    'https://music.example.com/api',
    'https://user:pass@music.example.com',
    'https://music.example.com/?a=1',
    'https://music.example.com/#top',
    'ftp://music.example.com',
    'music.example.com',
    '',
  ])('rejects the URL %p', (url: string) => {
    expect(parseServerSettings(url, KEY, false)).toEqual({ ok: false, problem: 'url' });
  });

  it('allows http only when asked', () => {
    expect(parseServerSettings('http://192.168.1.5:8000', KEY, true)).toEqual({
      ok: true,
      settings: { url: 'http://192.168.1.5:8000', key: KEY },
    });
  });

  it.each(['k'.repeat(31), `${'k'.repeat(20)} ${'k'.repeat(20)}`, `${'k'.repeat(32)}é`, 'k'.repeat(513)])(
    'rejects the key %p',
    (key: string) => {
      expect(parseServerSettings('https://music.example.com', key, false)).toEqual({ ok: false, problem: 'key' });
    },
  );
});

describe('stored settings', () => {
  it('are empty until saved', async () => {
    expect(await loadServerSettings()).toBeNull();
  });

  it('load back what was saved, cleaned up', async () => {
    expect(await saveServerSettings('https://music.example.com/', ` ${KEY}`)).toMatchObject({ ok: true });
    expect(await loadServerSettings()).toEqual({ url: 'https://music.example.com', key: KEY });
  });

  it('are not saved when invalid', async () => {
    expect(await saveServerSettings('https://music.example.com', 'short')).toEqual({ ok: false, problem: 'key' });
    expect(await loadServerSettings()).toBeNull();
  });

  it.each(['not json', '{"url":"https://music.example.com"}', JSON.stringify({ url: 'https://x.example', key: 'short' })])(
    'are ignored when broken: %p',
    async (value: string) => {
      mockStored.set('musika.server', value);
      expect(await loadServerSettings()).toBeNull();
    },
  );
});
