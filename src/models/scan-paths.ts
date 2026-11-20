import { removeEmptyAlbumsAndArtists } from '@/models/albums';
import type { Db } from '@/models/db';

export type ScanPathRow = {
  id: number;
  uri: string;
  addedAt: number;
  songCount: number;
};

export async function addScanPath(db: Db, uri: string, now = Date.now()): Promise<number> {
  await db.runAsync('INSERT INTO scan_paths (uri, added_at) VALUES (?, ?) ON CONFLICT DO NOTHING', [uri, now]);
  const row = await db.getFirstAsync<{ id: number }>('SELECT id FROM scan_paths WHERE uri = ?', [uri]);
  if (!row) throw new Error('Could not save the folder.');
  return row.id;
}

export async function listScanPaths(db: Db): Promise<ScanPathRow[]> {
  return db.getAllAsync<ScanPathRow>(
    `SELECT sp.id, sp.uri, sp.added_at AS addedAt,
       (SELECT count(*) FROM songs s WHERE s.scan_path_id = sp.id) AS songCount
     FROM scan_paths sp
     ORDER BY sp.added_at, sp.id`,
    [],
  );
}

export async function removeScanPath(db: Db, id: number) {
  await db.runAsync('DELETE FROM scan_paths WHERE id = ?', [id]);
  await removeEmptyAlbumsAndArtists(db);
}

function decode(text: string) {
  return text.replace(/(%[0-9a-f]{2})+/gi, (escaped) => {
    try {
      return decodeURIComponent(escaped);
    } catch {
      return escaped;
    }
  });
}

export function folderName(uri: string): string {
  const tail = decode(uri.replace(/\/+$/, '').split('/').pop() ?? '');
  const name = tail.split(':').pop()?.split('/').pop();
  return name || 'Folder';
}

export function isInside(inner: string, outer: string): boolean {
  const parent = decode(outer);
  const prefix = /[/:]$/.test(parent) ? parent : `${parent}/`;
  return decode(inner).startsWith(prefix);
}
