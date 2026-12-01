import { useDownloadQueue } from '@/controllers/download-queue';
import { apiErrorMessage } from '@/controllers/server-settings';
import type { Download } from '@/models/downloads';

export type InProgressRow = { id: number; title: string; artworkUrl: string | null; status: string; fraction: number };

function statusOf(download: Download, progress: number | undefined) {
  if (download.state === 'paused') return 'Paused';
  if (download.state === 'failed') {
    return download.error === 'storage' ? 'Couldn’t save on this phone.' : apiErrorMessage(download.error ?? 'server');
  }
  if (download.state === 'running' || progress !== undefined) return `${Math.round((progress ?? 0) * 100)}%`;
  return 'Waiting';
}

export function useDownloadsInProgress() {
  const { downloads, progress, pause, resume } = useDownloadQueue();
  const rows: InProgressRow[] = downloads.map((download) => ({
    id: download.id,
    title: download.song.title,
    artworkUrl: download.song.artworkUrl,
    status: statusOf(download, progress[download.id]),
    fraction: download.state === 'paused' || download.state === 'failed' ? 0 : (progress[download.id] ?? 0),
  }));
  const active = downloads.filter((download) => download.state === 'queued' || download.state === 'running');
  const stopped = downloads.filter((download) => download.state === 'paused' || download.state === 'failed');
  const pauseAll = active.length > 0;
  const toggleAll = () => {
    for (const download of pauseAll ? active : stopped) {
      (pauseAll ? pause(download.id) : resume(download.id)).catch(() => {});
    }
  };
  return { rows, allLabel: pauseAll ? 'Pause all' : 'Resume all', toggleAll };
}
