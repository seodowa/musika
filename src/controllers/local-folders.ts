import { Directory } from 'expo-file-system';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';

import { libraryChanged, songCount } from '@/controllers/library';
import { syncScanPath, type SyncResult } from '@/controllers/folder-sync';
import { removeUnusedArtwork } from '@/models/artwork-files';
import { findAudioFiles } from '@/models/audio-files';
import { readTags } from '@/models/audio-tags';
import { addScanPath, folderName, isInside, listScanPaths, removeScanPath, type ScanPathRow } from '@/models/scan-paths';

export function scanSummary(name: string, { added, updated, removed, failed, unsized }: SyncResult): string {
  const parts: string[] = [];
  if (added > 0) parts.push(`Added ${songCount(added)} from ${name}.`);
  if (updated > 0) parts.push(`Updated ${songCount(updated)}.`);
  if (removed > 0) parts.push(`Removed ${songCount(removed)} no longer in ${name}.`);
  if (failed > 0) {
    parts.push(
      failed === 1
        ? '1 file’s details couldn’t be read. If it’s new, it’s named after the file.'
        : `${failed} files’ details couldn’t be read. New ones are named after the file.`,
    );
  }
  if (unsized > 0) {
    parts.push(
      unsized === 1
        ? '1 file couldn’t be scanned for tags because the phone didn’t report its size.'
        : `${unsized} files couldn’t be scanned for tags because the phone didn’t report their size.`,
    );
  }
  return parts.length > 0 ? parts.join(' ') : `${name} is up to date.`;
}

function isPickerCancel(error: unknown) {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  return code === 'ERR_PICKER_CANCELLED' || /cancel/i.test(message ?? '');
}

export function useLocalFolders() {
  const db = useSQLiteContext();
  const [folders, setFolders] = useState<ScanPathRow[] | null>(null);
  const [scanning, setScanning] = useState<string | null>(null);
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
      setScanning(name);
      setStatus(null);
      try {
        const folder = new Directory(uri);
        if (!folder.exists) {
          setStatus(`Couldn’t reach ${name}. If it’s on an SD card or USB drive, connect it and scan again.`);
          return;
        }
        const files = await findAudioFiles(folder);
        setStatus(scanSummary(name, await syncScanPath(db, id, files, readTags)));
        await removeUnusedArtwork(db).catch(() => {});
      } catch {
        setStatus(`Couldn’t read ${name}. If it was moved or deleted, remove it and add it again.`);
      } finally {
        setScanning(null);
        reload();
        libraryChanged();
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
    const name = folderName(picked.uri);
    let id: number;
    try {
      const existing = await listScanPaths(db);
      const outer = existing.find((f) => isInside(picked.uri, f.uri));
      if (outer) return setStatus(`${name} is already scanned as part of ${folderName(outer.uri)}.`);
      const inner = existing.find((f) => isInside(f.uri, picked.uri));
      if (inner) {
        const innerName = folderName(inner.uri);
        return setStatus(`${name} holds ${innerName}, which is already added. Remove ${innerName} first, then add ${name}.`);
      }
      id = await addScanPath(db, picked.uri);
    } catch {
      setStatus(`Couldn’t add ${name}. Try again.`);
      return;
    }
    await scan(id, picked.uri);
  }, [db, scan]);

  const remove = useCallback(
    async (folder: ScanPathRow) => {
      const name = folderName(folder.uri);
      try {
        await removeScanPath(db, folder.id);
        await removeUnusedArtwork(db).catch(() => {});
      } catch {
        setStatus(`Couldn’t remove ${name}. Try again.`);
        return;
      }
      setStatus(`Removed ${name} and its songs from your library.`);
      reload();
      libraryChanged();
    },
    [db, reload],
  );

  const clearStatus = useCallback(() => setStatus(null), []);

  return {
    folders,
    busy: scanning !== null,
    status: scanning ? `Scanning ${scanning}…` : status,
    clearStatus,
    addFolder,
    rescan: (f: ScanPathRow) => scan(f.id, f.uri),
    remove,
  };
}
