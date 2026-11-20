import type { Db } from '@/models/db';
import { sortKey, tidyName } from '@/models/sort-key';

export async function findOrCreateArtist(
  db: Db,
  name: string | null | undefined,
  ytChannelId: string | null = null,
): Promise<number | null> {
  const clean = tidyName(name);
  if (!clean) return null;

  if (ytChannelId) {
    const byChannel = await db.getFirstAsync<{ id: number }>('SELECT id FROM artists WHERE yt_channel_id = ?', [ytChannelId]);
    if (byChannel) return byChannel.id;
  }

  const key = sortKey(clean);
  await db.runAsync(
    'INSERT INTO artists (name, name_key, yt_channel_id) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
    [clean, key, ytChannelId],
  );
  const row = await db.getFirstAsync<{ id: number }>('SELECT id FROM artists WHERE name_key = ?', [key]);
  if (!row) throw new Error(`Could not save artist "${clean}"`);

  if (ytChannelId) {
    await db.runAsync('UPDATE artists SET yt_channel_id = COALESCE(yt_channel_id, ?) WHERE id = ?', [ytChannelId, row.id]);
  }
  return row.id;
}
