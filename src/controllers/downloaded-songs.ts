import { Paths } from 'expo-file-system';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';

import { useDownloadQueue } from '@/controllers/download-queue';
import { libraryChanged } from '@/controllers/library';
import { removeUnusedArtwork } from '@/models/artwork-files';
import { listDownloadedSongs, removeDownloadedSong, type DownloadedSong } from '@/models/download-files';

const GB = 1_000_000_000;
const MB = 1_000_000;

export function formatBytes(bytes: number) {
  return bytes >= GB ? `${(bytes / GB).toFixed(1)} GB` : `${(bytes / MB).toFixed(1)} MB`;
}

function freeSpace() {
  try {
    return Paths.availableDiskSpace;
  } catch {
    return null;
  }
}

export function useDownloadedSongs() {
  const db = useSQLiteContext();
  const { downloads } = useDownloadQueue();
  const [songs, setSongs] = useState<DownloadedSong[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let current = true;
    listDownloadedSongs(db).then(
      (rows) => current && setSongs(rows),
      () => current && setError('Couldn’t list your downloads. Go back and open Downloads again.'),
    );
    return () => {
      current = false;
    };
  }, [db, downloads, version]);

  const remove = useCallback(
    async (id: number) => {
      try {
        await removeDownloadedSong(db, id);
        await removeUnusedArtwork(db).catch(() => {});
        libraryChanged();
        setError(null);
      } catch {
        setError('Couldn’t remove that download. Try again.');
      }
      setVersion((v) => v + 1);
    },
    [db],
  );

  const bytes = (songs ?? []).reduce((sum, song) => sum + song.bytes, 0);
  return { songs, error, remove, bytes, free: freeSpace() };
}
