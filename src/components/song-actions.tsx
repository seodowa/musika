import { useCallback } from 'react';
import { AccessibilityInfo, Platform, ToastAndroid } from 'react-native';

import { BottomSheet, SheetOption } from '@/components/bottom-sheet';
import { usePlayer, type QueueResult } from '@/controllers/player';
import type { SongRow } from '@/models/songs';

export const BUSY = 'Your queue is still loading. Try again in a moment.';

export function tell(message: string) {
  if (Platform.OS === 'android') ToastAndroid.show(message, ToastAndroid.SHORT);
  else AccessibilityInfo.announceForAccessibility(message);
}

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
