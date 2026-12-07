import { useSQLiteContext } from 'expo-sqlite';
import { useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { BottomSheet } from '@/components/bottom-sheet';
import { SCREEN_GUTTER, useBottomBarSpace } from '@/components/screen';
import { Touchable } from '@/components/touchable';
import { tell } from '@/controllers/announce';
import { libraryChanged } from '@/controllers/library';
import { MinTouchTarget, Palette, Radius, Space, Type } from '@/constants/design';
import { createPlaylist } from '@/models/playlists';

export const NEW_PLAYLIST_BUTTON_SIZE = 56;

export function NewPlaylistButton() {
  const db = useSQLiteContext();
  const bottomBars = useBottomBarSpace();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const busy = useRef(false);
  const blank = name.trim() === '';

  const close = () => {
    setOpen(false);
    setName('');
  };

  const create = async () => {
    if (blank || busy.current) return;
    busy.current = true;
    try {
      await createPlaylist(db, name);
    } catch {
      tell('Couldn’t create the playlist');
      return;
    } finally {
      busy.current = false;
    }
    libraryChanged();
    close();
    tell('Playlist created');
  };

  return (
    <>
      <Touchable
        tone="accent"
        accessibilityRole="button"
        accessibilityLabel="New playlist"
        onPress={() => setOpen(true)}
        style={[styles.button, { bottom: bottomBars + Space.md }]}>
        <Svg
          width={24}
          height={24}
          viewBox="0 0 24 24"
          fill="none"
          stroke={Palette.onAccent}
          strokeWidth={2}
          strokeLinecap="round"
          aria-hidden
          focusable={false}>
          <Path d="M12 5v14M5 12h14" />
        </Svg>
      </Touchable>
      <BottomSheet visible={open} title="New playlist" closeLabel="Close new playlist" onClose={close}>
        <View style={styles.form}>
          <View style={styles.field}>
            <Text style={styles.label}>Name</Text>
            <TextInput
              accessibilityLabel="Playlist name"
              value={name}
              onChangeText={setName}
              onSubmitEditing={create}
              autoFocus
              maxLength={100}
              returnKeyType="done"
              style={styles.input}
            />
          </View>
          <Touchable
            tone="accent"
            accessibilityRole="button"
            accessibilityState={{ disabled: blank }}
            disabled={blank}
            onPress={create}
            style={[styles.create, blank && styles.disabled]}>
            <Text style={styles.createText}>Create</Text>
          </Touchable>
        </View>
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    position: 'absolute',
    right: SCREEN_GUTTER,
    width: NEW_PLAYLIST_BUTTON_SIZE,
    height: NEW_PLAYLIST_BUTTON_SIZE,
    borderRadius: NEW_PLAYLIST_BUTTON_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.accent,
  },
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
  create: {
    minHeight: MinTouchTarget,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.accent,
  },
  createText: { ...Type.label, color: Palette.onAccent },
  disabled: { opacity: 0.5 },
});
