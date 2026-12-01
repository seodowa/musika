import { DownloadTask } from 'expo-file-system';

import type { Db } from '@/models/db';
import { addOnlineArtwork, partialFile, saveDownloadedSong } from '@/models/download-files';
import { claimDownload, removeDownload, setDownloadState, type Download, type DownloadError } from '@/models/downloads';
import { downloadRequest, errorForStatus } from '@/models/musika-api';
import type { ServerSettings } from '@/models/server-settings';

export type DownloadOutcome = 'saved' | 'paused' | 'cancelled' | 'restart' | 'failed' | 'skipped';

export type RunningDownload = {
  done: Promise<DownloadOutcome>;
  pause: () => void;
  cancel: () => void;
};

const HTTP_STATUS = /HTTP (\d{3})/;
const RANGE_NOT_SATISFIABLE = 416;

export function startDownload(
  db: Db,
  download: Download,
  settings: ServerSettings,
  onProgress: (fraction: number) => void,
): RunningDownload {
  let task: DownloadTask | null = null;
  let stop: 'pause' | 'cancel' | null = null;
  let cancelNow = () => {};
  // Android can leave a cancelled transfer's promise unsettled, so cancelling doesn't wait for it.
  const cancelled = new Promise<null>((resolve) => (cancelNow = () => resolve(null)));
  const partial = partialFile(download.song.videoId);

  const fail = async (error: DownloadError): Promise<DownloadOutcome> => {
    await setDownloadState(db, download.id, 'failed', error);
    return 'failed';
  };

  const run = async (): Promise<DownloadOutcome> => {
    if (!(await claimDownload(db, download.id))) return 'skipped';
    const { url, headers } = downloadRequest(settings, download.song.videoId, download.quality);
    const progress = ({ bytesWritten, totalBytes }: { bytesWritten: number; totalBytes: number }) => {
      if (totalBytes > 0) onProgress(bytesWritten / totalBytes);
    };
    const have = partial.exists && partial.size > 0 ? await partial.digest('SHA-256').catch(() => null) : null;
    if (!have && partial.exists) partial.delete();
    let file;
    try {
      task = have
        ? DownloadTask.fromSavable(
            { url, fileUri: partial.uri, isDirectory: false, headers, resumeData: String(partial.size) },
            { headers: { 'X-Partial-SHA256': have }, onProgress: progress },
          )
        : new DownloadTask(url, partial, { headers, onProgress: progress });
      if (stop) return finishStop();
      const transfer = have ? task.resumeAsync() : task.downloadAsync();
      transfer.catch(() => {});
      file = await Promise.race([transfer, cancelled]);
    } catch (error) {
      if (stop) return finishStop();
      const status = Number(HTTP_STATUS.exec(String((error as Error)?.message))?.[1]);
      if (status === RANGE_NOT_SATISFIABLE) {
        partial.delete();
        await setDownloadState(db, download.id, 'queued');
        return 'restart';
      }
      return fail(status ? errorForStatus(status) : 'offline');
    } finally {
      task?.release();
      task = null;
    }
    if (!file) return finishStop();
    try {
      const songId = await saveDownloadedSong(db, download, partial);
      const { artworkUrl } = download.song;
      if (artworkUrl) addOnlineArtwork(db, songId, artworkUrl).catch(() => {});
      return 'saved';
    } catch {
      return fail('storage');
    }
  };

  const finishStop = async (): Promise<DownloadOutcome> => {
    if (stop === 'cancel') {
      if (partial.exists) partial.delete();
      await removeDownload(db, download.id);
      return 'cancelled';
    }
    await setDownloadState(db, download.id, 'paused');
    return 'paused';
  };

  return {
    done: run(),
    pause: () => {
      stop ??= 'pause';
      if (task?.state === 'active') task.pause();
    },
    cancel: () => {
      stop = 'cancel';
      cancelNow();
      if (task?.state === 'active' || task?.state === 'paused') task.cancel();
    },
  };
}
