import { useCallback, useEffect, useRef, useState } from 'react';

import { apiErrorMessage } from '@/controllers/server-settings';
import { searchSongs, type RemoteSong } from '@/models/musika-api';
import { loadServerSettings } from '@/models/server-settings';

export type OnlineSearch =
  | { status: 'idle' }
  | { status: 'noServer' }
  | { status: 'loading'; query: string }
  | { status: 'done'; query: string; songs: RemoteSong[] }
  | { status: 'failed'; query: string; message: string };

export function useOnlineSearch() {
  const [state, setState] = useState<OnlineSearch>({ status: 'idle' });
  const inFlight = useRef<AbortController | null>(null);

  const cancel = useCallback(() => {
    inFlight.current?.abort();
    inFlight.current = null;
  }, []);

  useEffect(() => cancel, [cancel]);

  const search = useCallback(
    async (text: string) => {
      cancel();
      const query = text.trim();
      if (!query) return setState({ status: 'idle' });
      const controller = new AbortController();
      inFlight.current = controller;
      setState({ status: 'loading', query });
      try {
        const settings = await loadServerSettings();
        if (controller.signal.aborted) return;
        if (!settings) return setState({ status: 'noServer' });
        const result = await searchSongs(settings, query, controller.signal);
        if (controller.signal.aborted) return;
        setState(
          result.ok
            ? { status: 'done', query, songs: result.value }
            : { status: 'failed', query, message: apiErrorMessage(result.error) },
        );
      } catch {
        if (!controller.signal.aborted) setState({ status: 'noServer' });
      }
    },
    [cancel],
  );

  const clear = useCallback(() => {
    cancel();
    setState({ status: 'idle' });
  }, [cancel]);

  const stop = useCallback(() => {
    cancel();
    setState((current) => (current.status === 'loading' ? { status: 'idle' } : current));
  }, [cancel]);

  return { state, search, clear, stop };
}
