import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';

import { BottomSheet, SheetOption } from '@/components/bottom-sheet';
import { Touchable } from '@/components/touchable';
import { BUSY, tell } from '@/controllers/announce';
import { deleteFromLibrary, renameInLibrary } from '@/controllers/library';
import { usePlayer, type QueueResult } from '@/controllers/player';
import { MinTouchTarget, Palette, Radius, Space, Type } from '@/constants/design';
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
  return useCallback((action: QueueAction, song: SongRow) => tell(MESSAGES[action](song.title)[player[action](song)]), [player]);
}

export function useDeleteSong() {
  const db = useSQLiteContext();
  const { current } = usePlayer();
  return useCallback(
    (song: SongRow) => {
      if (current?.id === song.id) return tell(`${song.title} is playing. Play another song, then delete it.`);
      Alert.alert(
        `Delete ${song.title}?`,
        'It leaves your library, playlists and Recently played, and its file is deleted from this phone.',
        [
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
        ],
      );
    },
    [db, current],
  );
}

type Props = { song: SongRow | null; onClose: () => void };

export function SongActions({ song, onClose }: Props) {
  const run = useQueueActions();
  const deleteSong = useDeleteSong();
  const [renaming, setRenaming] = useState(false);
  const close = () => {
    setRenaming(false);
    onClose();
  };
  const choose = (action: QueueAction) => {
    if (song) run(action, song);
    close();
  };

  return (
    <BottomSheet visible={song !== null} title={renaming ? 'Rename' : (song?.title ?? '')} closeLabel="Close song menu" onClose={close}>
      {renaming && song ? (
        <RenameForm song={song} onDone={close} />
      ) : (
        <>
          <SheetOption label="Play next" role="button" onPress={() => choose('playNext')} />
          <SheetOption label="Add to queue" role="button" onPress={() => choose('addToQueue')} />
          <SheetOption label="Rename" role="button" onPress={() => setRenaming(true)} />
          <SheetOption
            label="Delete"
            role="button"
            onPress={() => {
              if (song) deleteSong(song);
              close();
            }}
          />
        </>
      )}
    </BottomSheet>
  );
}

function RenameForm({ song, onDone }: { song: SongRow; onDone: () => void }) {
  const db = useSQLiteContext();
  const [title, setTitle] = useState(song.title);
  const [artist, setArtist] = useState(song.artistName ?? '');
  const blank = title.trim() === '';

  const save = async () => {
    try {
      await renameInLibrary(db, song.id, title, artist);
      tell(`Renamed ${title.trim()}`);
    } catch {
      tell(`Couldn’t rename ${song.title}. Try again.`);
    }
    onDone();
  };

  return (
    <View style={styles.form}>
      <View style={styles.field}>
        <Text style={styles.label}>Title</Text>
        <TextInput accessibilityLabel="Title" value={title} onChangeText={setTitle} autoFocus style={styles.input} />
      </View>
      <View style={styles.field}>
        <Text style={styles.label}>Artist</Text>
        <TextInput
          accessibilityLabel="Artist"
          value={artist}
          onChangeText={setArtist}
          placeholder="Unknown artist"
          placeholderTextColor={Palette.textMuted}
          style={styles.input}
        />
      </View>
      <Touchable
        tone="accent"
        accessibilityRole="button"
        accessibilityState={{ disabled: blank }}
        disabled={blank}
        onPress={save}
        style={[styles.save, blank && styles.disabled]}>
        <Text style={styles.saveText}>Save</Text>
      </Touchable>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: Space.lg, paddingTop: Space.sm },
  field: { gap: Space.sm },
  label: { ...Type.label, color: Palette.text },
  input: {
    ...Type.body,
    minHeight: 52,
    borderRadius: Radius.lg,
    paddingHorizontal: Space.lg,
    backgroundColor: Palette.surfaceStrong,
    color: Palette.text,
  },
  save: {
    minHeight: MinTouchTarget,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.accent,
  },
  saveText: { ...Type.label, color: Palette.onAccent },
  disabled: { opacity: 0.5 },
});
