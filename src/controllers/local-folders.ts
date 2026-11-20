import { Directory } from 'expo-file-system';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';

import { songCount } from '@/controllers/library';
import { syncScanPath, type SyncResult } from '@/controllers/folder-sync';
import { findAudioFiles } from '@/models/audio-files';
import { readTags } from '@/models/audio-tags';
import { addScanPath, folderName, listScanPaths, removeScanPath, type ScanPathRow } from '@/models/scan-paths';

export function scanSummary(name: string, { added, removed, failed }: SyncResult): string {
  const parts: string[] = [];
  if (added > 0) parts.push(`Added ${songCount(added)} from ${name}.`);
  if (removed > 0) parts.push(`Removed ${songCount(removed)} no longer in ${name}.`);
  if (failed > 0) parts.push(failed === 1 ? '1 file couldn’t be read.' : `${failed} files couldn’t be read.`);
  return parts.length > 0 ? parts.join(' ') : `${name} is up to date.`;
}

function isPickerCancel(error: unknown) {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  return code === 'ERR_PICKER_CANCELLED' || /cancel/i.test(message ?? '');
}

export function useLocalFolders() {
  const db = useSQLiteContext();
  const [folders, setFolders] = useState<ScanPathRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let current = true;
    listScanPaths(db).then(
      (rows) => {
        if (current) setFolders(rows);
      },
      () => {
        if (current) setStatus('Couldn’t load your folders. Try again in a moment.');
      },
    );
    return () => {
      current = false;
    };
  }, [db, version]);

  const scan = useCallback(
    async (id: number, uri: string) => {
      const name = folderName(uri);
      setBusy(true);
      setStatus(`Scanning ${name}…`);
      try {
        const files = findAudioFiles(new Directory(uri));
        setStatus(scanSummary(name, await syncScanPath(db, id, files, readTags)));
      } catch {
        setStatus(`Couldn’t read ${name}. If it was moved or deleted, remove it and add it again.`);
      } finally {
        setBusy(false);
        reload();
      }
    },
    [db, reload],
  );

  const addFolder = useCallback(async () => {
    let picked: Directory;
    try {
      picked = await Directory.pickDirectoryAsync();
    } catch (error) {
      if (!isPickerCancel(error)) setStatus('Couldn’t open the folder picker. Try again.');
      return;
    }
    let id: number;
    try {
      id = await addScanPath(db, picked.uri);
    } catch {
      setStatus(`Couldn’t add ${folderName(picked.uri)}. Try again.`);
      return;
    }
    await scan(id, picked.uri);
  }, [db, scan]);

  const remove = useCallback(
    async (folder: ScanPathRow) => {
      const name = folderName(folder.uri);
      try {
        await removeScanPath(db, folder.id);
      } catch {
        setStatus(`Couldn’t remove ${name}. Try again.`);
        return;
      }
      setStatus(`Removed ${name} and its songs from your library.`);
      reload();
    },
    [db, reload],
  );

  return { folders, busy, status, addFolder, rescan: (f: ScanPathRow) => scan(f.id, f.uri), remove };
}
