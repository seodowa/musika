import { useCallback } from 'react';

import type { RowAction } from '@/components/library-row';
import { useOpenNowPlaying } from '@/components/now-playing';
import { useDeleteSong, useQueueActions } from '@/components/song-actions';
import { usePlayer } from '@/controllers/player';
import type { SongRow } from '@/models/songs';

export function useChooseSong() {
  const { current } = usePlayer();
  const openNowPlaying = useOpenNowPlaying();
  return useCallback(
    async (songId: number, start: () => boolean | Promise<boolean>) => {
      if (current?.id === songId) return openNowPlaying();
      const firstSong = !current;
      if ((await start()) && firstSong) openNowPlaying();
    },
    [current, openNowPlaying],
  );
}

export function useSongRowActions() {
  const runQueueAction = useQueueActions();
  const deleteSong = useDeleteSong();
  return useCallback(
    (song: SongRow): RowAction[] => [
      { name: 'playNext', label: 'Play next', run: () => runQueueAction('playNext', song) },
      { name: 'addToQueue', label: 'Add to queue', run: () => runQueueAction('addToQueue', song) },
      { name: 'delete', label: 'Delete', run: () => deleteSong(song) },
    ],
    [runQueueAction, deleteSong],
  );
}
