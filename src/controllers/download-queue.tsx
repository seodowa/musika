import * as Network from 'expo-network';
import { useSQLiteContext } from 'expo-sqlite';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { startDownload, type RunningDownload } from '@/controllers/download-worker';
import { libraryChanged } from '@/controllers/library';
import type { Db } from '@/models/db';
import { partialFile } from '@/models/download-files';
import {
  enqueueDownload,
  listDownloads,
  loadDownloadPrefs,
  pauseQueued,
  removeIdleDownload,
  requeueInterrupted,
  requeueTransientFailures,
  setDownloadState,
  type Download,
} from '@/models/downloads';
import type { RemoteSong } from '@/models/musika-api';
import { loadServerSettings } from '@/models/server-settings';

type DownloadQueue = {
  downloads: Download[];
  progress: Readonly<Record<number, number>>;
  enqueue: (song: RemoteSong) => Promise<void>;
  pause: (id: number) => Promise<void>;
  resume: (id: number) => Promise<void>;
  cancel: (id: number) => Promise<void>;
  wake: () => Promise<void>;
};

const QueueContext = createContext<DownloadQueue | null>(null);

export function useDownloadQueue() {
  const queue = useContext(QueueContext);
  if (!queue) throw new Error('useDownloadQueue needs a DownloadQueueProvider');
  return queue;
}

async function mayDownloadNow(db: Db) {
  if (!(await loadDownloadPrefs(db)).wifiOnly) return true;
  return (await Network.getNetworkStateAsync()).type === Network.NetworkStateType.WIFI;
}

export function DownloadQueueProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const [downloads, setDownloads] = useState<Download[]>([]);
  const [progress, setProgress] = useState<Record<number, number>>({});
  const current = useRef<{ id: number; run: RunningDownload; userPaused: boolean } | null>(null);
  const pumping = useRef(false);
  const pumpAgain = useRef(false);
  const alive = useRef(true);
  const pausedByUnmount = useRef(false);

  const reload = useCallback(async () => {
    const rows = await listDownloads(db).catch(() => null);
    if (rows) setDownloads(rows);
  }, [db]);

  const pump = useCallback(async () => {
    if (pumping.current) {
      pumpAgain.current = true;
      return;
    }
    pumping.current = true;
    try {
      do {
        pumpAgain.current = false;
        while (alive.current) {
          const settings = await loadServerSettings().catch(() => null);
          if (!settings || !(await mayDownloadNow(db).catch(() => false))) break;
          const next = (await listDownloads(db).catch(() => [])).find((download) => download.state === 'queued');
          if (!next || !alive.current) break;
          const run = startDownload(db, next, settings, (fraction) => setProgress((all) => ({ ...all, [next.id]: fraction })));
          current.current = { id: next.id, run, userPaused: false };
          await reload();
          const outcome = await run.done.catch(() => 'failed' as const);
          current.current = null;
          if (!alive.current) {
            if (outcome === 'paused' && pausedByUnmount.current) await setDownloadState(db, next.id, 'queued');
            break;
          }
          setProgress(({ [next.id]: _done, ...rest }) => rest);
          if (outcome === 'saved' || outcome === 'cancelled') libraryChanged();
          await reload();
        }
      } while (pumpAgain.current);
    } finally {
      pumping.current = false;
    }
  }, [db, reload]);

  const startPump = useCallback(() => {
    pump().catch(() => {});
  }, [pump]);

  const wake = useCallback(async () => {
    await requeueTransientFailures(db);
    await reload();
    startPump();
  }, [db, reload, startPump]);

  useEffect(() => {
    alive.current = true;
    pausedByUnmount.current = false;
    requeueInterrupted(db)
      .then(wake)
      .catch(() => {});
    const network = Network.addNetworkStateListener(({ isConnected }) => {
      if (isConnected) wake().catch(() => {});
    });
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') wake().catch(() => {});
    });
    return () => {
      network.remove();
      appState.remove();
      alive.current = false;
      if (current.current && !current.current.userPaused) {
        pausedByUnmount.current = true;
        current.current.run.pause();
      }
    };
  }, [db, wake]);

  const enqueue = useCallback(
    async (song: RemoteSong) => {
      await enqueueDownload(db, song, (await loadDownloadPrefs(db)).quality);
      await reload();
      startPump();
    },
    [db, reload, startPump],
  );

  const pause = useCallback(
    async (id: number) => {
      const pauseRunning = () => {
        if (current.current?.id !== id) return false;
        current.current.userPaused = true;
        current.current.run.pause();
        return true;
      };
      if (pauseRunning()) return;
      await pauseQueued(db, id);
      pauseRunning();
      await reload();
    },
    [db, reload],
  );

  const resume = useCallback(
    async (id: number) => {
      if (current.current?.id === id) await current.current.run.done.catch(() => {});
      await setDownloadState(db, id, 'queued');
      await reload();
      startPump();
    },
    [db, reload, startPump],
  );

  const cancel = useCallback(
    async (id: number) => {
      if (current.current?.id === id) return current.current.run.cancel();
      const videoId = await removeIdleDownload(db, id);
      if (videoId) {
        const partial = partialFile(videoId);
        if (partial.exists) partial.delete();
        libraryChanged();
      } else if (current.current?.id === id) {
        current.current.run.cancel();
      }
      await reload();
    },
    [db, reload],
  );

  const value = useMemo(
    () => ({ downloads, progress, enqueue, pause, resume, cancel, wake }),
    [downloads, progress, enqueue, pause, resume, cancel, wake],
  );
  return <QueueContext.Provider value={value}>{children}</QueueContext.Provider>;
}
