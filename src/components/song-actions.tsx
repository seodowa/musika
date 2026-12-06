import { useSQLiteContext } from 'expo-sqlite';
import { useCallback } from 'react';
import { Alert } from 'react-native';

import { BottomSheet, SheetOption } from '@/components/bottom-sheet';
import { BUSY, tell } from '@/controllers/announce';
import { deleteFromLibrary } from '@/controllers/library';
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

export function useDeleteSong() {
  const db = useSQLiteContext();
  const { current } = usePlayer();
  return useCallback(
    (song: SongRow) => {
      if (current?.id === song.id) return tell(`${song.title} is playing. Play another song, then delete it.`);
      Alert.alert(`Delete ${song.title}?`, 'It leaves your library, playlists and Recently played, and its file is deleted from this phone.', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () =>
            deleteFromLibrary(db, song.id).then(
              () => tell(`Deleted ${song.title}`),
              () => tell(`Couldn’t delete ${song.title}. Try again.`),
            ),
        },
      ]);
    },
    [db, current],
  );
}

type Props = { song: SongRow | null; onClose: () => void };

export function SongActions({ song, onClose }: Props) {
  const run = useQueueActions();
  const deleteSong = useDeleteSong();
  const choose = (action: QueueAction) => {
    if (song) run(action, song);
    onClose();
  };

  return (
    <BottomSheet visible={song !== null} title={song?.title ?? ''} closeLabel="Close song menu" onClose={onClose}>
      <SheetOption label="Play next" role="button" onPress={() => choose('playNext')} />
      <SheetOption label="Add to queue" role="button" onPress={() => choose('addToQueue')} />
      <SheetOption
        label="Delete"
        role="button"
        onPress={() => {
          if (song) deleteSong(song);
          onClose();
        }}
      />
    </BottomSheet>
  );
}
