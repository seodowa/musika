import { useCallback, useEffect, useState } from 'react';

import { searchSongs, type ApiError } from '@/models/musika-api';
import {
  loadServerSettings,
  parseServerSettings,
  saveServerSettings,
  type SettingsProblem,
} from '@/models/server-settings';

const PROBLEMS: Record<SettingsProblem, string> = {
  url: 'Enter the server’s https:// address with nothing after the name, like https://music.example.com.',
  key: 'The access key must be at least 32 characters, with no spaces.',
};

const API_ERRORS: Record<ApiError, string> = {
  unauthorized: 'The server didn’t accept the access key. Check it with the server’s owner.',
  rate_limited: 'Too many requests. Wait a minute and try again.',
  busy: 'The server is busy. Try again in a moment.',
  bad_gateway: 'The server is up, but couldn’t reach YouTube Music. Try again later.',
  server: 'The server had a problem. Try again later.',
  offline: 'Couldn’t reach the server. Check the address and your connection.',
  bad_response: 'The server sent something Musika doesn’t understand. Check the address.',
};

export const apiErrorMessage = (error: ApiError) => API_ERRORS[error];

export function useServerSettings(onSaved: () => void) {
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    loadServerSettings().then(
      (saved) => {
        if (!current || !saved) return;
        setUrl(saved.url);
        setKey(saved.key);
      },
      () => {
        if (current) setStatus('Couldn’t read the saved server. Enter it again.');
      },
    );
    return () => {
      current = false;
    };
  }, []);

  const save = useCallback(async () => {
    setBusy(true);
    try {
      const saved = await saveServerSettings(url, key);
      setStatus(saved.ok ? 'Saved.' : PROBLEMS[saved.problem]);
      if (saved.ok) {
        setUrl(saved.settings.url);
        setKey(saved.settings.key);
        onSaved();
      }
    } catch {
      setStatus('Couldn’t save on this phone. Try again.');
    } finally {
      setBusy(false);
    }
  }, [url, key, onSaved]);

  const test = useCallback(async () => {
    const parsed = parseServerSettings(url, key);
    if (!parsed.ok) {
      setStatus(PROBLEMS[parsed.problem]);
      return;
    }
    setBusy(true);
    setStatus('Connecting…');
    try {
      const result = await searchSongs(parsed.settings, 'test');
      setStatus(result.ok ? 'Connected. Search works.' : apiErrorMessage(result.error));
    } finally {
      setBusy(false);
    }
  }, [url, key]);

  const clearStatus = useCallback(() => setStatus(null), []);

  return { url, key, setUrl, setKey, busy, status, clearStatus, save, test };
}
