import { useCallback } from 'react';

import { BottomSheet, SheetOption } from '@/components/bottom-sheet';
import { BUSY, tell } from '@/controllers/announce';
import { usePlayer, type QueueResult } from '@/controllers/player';
import type { SongRow } from '@/models/songs';

const MESSAGES = {
  playNext: (title: string): Record<QueueResult, string> => ({
    queued: `${title} will play next`,
    alreadyQueued: `${title} will play next`,
    busy: BUSY,
  }),
  addToQueue: (title: string): Record<QueueResult, string> => ({
    queued: `Added ${title} to the queue`,
    alreadyQueued: 'Song already in queue',
    busy: BUSY,
  }),
};

export type QueueAction = keyof typeof MESSAGES;

export function useQueueActions() {
  const player = usePlayer();
  return useCallback(
    (action: QueueAction, song: SongRow) => tell(MESSAGES[action](song.title)[player[action](song)]),
    [player],
  );
}

type Props = { song: SongRow | null; onClose: () => void };

export function SongActions({ song, onClose }: Props) {
  const run = useQueueActions();
  const choose = (action: QueueAction) => {
    if (song) run(action, song);
    onClose();
  };

  return (
    <BottomSheet visible={song !== null} title={song?.title ?? ''} closeLabel="Close song menu" onClose={onClose}>
      <SheetOption label="Play next" role="button" onPress={() => choose('playNext')} />
      <SheetOption label="Add to queue" role="button" onPress={() => choose('addToQueue')} />
    </BottomSheet>
  );
}
