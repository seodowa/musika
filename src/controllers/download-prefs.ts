import { useSQLiteContext } from 'expo-sqlite';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { useDownloadQueue } from '@/controllers/download-queue';
import { loadDownloadPrefs, saveDownloadPrefs, type DownloadPrefs } from '@/models/downloads';

export function useDownloadPrefs() {
  const db = useSQLiteContext();
  const { wake } = useDownloadQueue();
  const [prefs, setPrefs] = useState<DownloadPrefs | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let current = true;
      loadDownloadPrefs(db).then(
        (loaded) => {
          if (!current) return;
          setPrefs(loaded);
          setError(null);
        },
        () => current && setError('Couldn’t load your download settings. Go back and open Downloads again.'),
      );
      return () => {
        current = false;
      };
    }, [db]),
  );

  const change = useCallback(
    async (next: DownloadPrefs) => {
      setPrefs(next);
      try {
        await saveDownloadPrefs(db, next);
        setError(null);
      } catch {
        setError('Couldn’t save that setting. Try again.');
        setPrefs(await loadDownloadPrefs(db).catch(() => null));
        return;
      }
      wake().catch(() => {});
    },
    [db, wake],
  );

  return { prefs, error, change };
}
