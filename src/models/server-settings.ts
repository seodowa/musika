import * as SecureStore from 'expo-secure-store';

export type ServerSettings = { url: string; key: string };

export type SettingsProblem = 'url' | 'key';

export type ParsedSettings = { ok: true; settings: ServerSettings } | { ok: false; problem: SettingsProblem };

const STORE_KEY = 'musika.server';
// Background downloads read the key while the phone is locked.
const STORE_OPTIONS = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
const KEY_PATTERN = /^[\x21-\x7e]{32,512}$/;

export function parseServerSettings(url: string, key: string, allowHttp = __DEV__): ParsedSettings {
  const origin = parseOrigin(url.trim(), allowHttp);
  if (!origin) return { ok: false, problem: 'url' };
  const trimmedKey = key.trim();
  if (!KEY_PATTERN.test(trimmedKey)) return { ok: false, problem: 'key' };
  return { ok: true, settings: { url: origin, key: trimmedKey } };
}

function parseOrigin(text: string, allowHttp: boolean): string | null {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  const secure = url.protocol === 'https:' || (allowHttp && url.protocol === 'http:');
  const bare = !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash;
  return secure && bare && url.hostname ? url.origin : null;
}

export async function loadServerSettings(): Promise<ServerSettings | null> {
  const stored = await SecureStore.getItemAsync(STORE_KEY, STORE_OPTIONS);
  if (!stored) return null;
  try {
    const { url, key } = JSON.parse(stored) as Partial<ServerSettings>;
    if (typeof url !== 'string' || typeof key !== 'string') return null;
    const parsed = parseServerSettings(url, key);
    return parsed.ok ? parsed.settings : null;
  } catch {
    return null;
  }
}

export async function saveServerSettings(url: string, key: string): Promise<ParsedSettings> {
  const parsed = parseServerSettings(url, key);
  if (parsed.ok) await SecureStore.setItemAsync(STORE_KEY, JSON.stringify(parsed.settings), STORE_OPTIONS);
  return parsed;
}
