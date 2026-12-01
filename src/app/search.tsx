import { FlashList } from '@shopify/flash-list';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, BackHandler, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { DownloadButton } from '@/components/download-button';
import { FilterChips } from '@/components/filter-chips';
import { LibraryRow } from '@/components/library-row';
import { LibrarySkeleton } from '@/components/library-skeleton';
import { SCREEN_GUTTER, Screen, useBottomBarSpace } from '@/components/screen';
import { formatTime } from '@/components/seek-bar';
import { Touchable } from '@/components/touchable';
import { usePlayer } from '@/controllers/player';
import { useLibrarySearch, useOnlineSearch, useResultDownloads, type OnlineSearch } from '@/controllers/search';
import { MinTouchTarget, Palette, Radius, Space, Type } from '@/constants/design';
import type { RemoteSong } from '@/models/musika-api';
import type { SongRow } from '@/models/songs';

const NO_SONGS: RemoteSong[] = [];
const SCOPES = ['In my library', 'Online'] as const;
type Scope = (typeof SCOPES)[number];

const librarySubtitle = (song: SongRow) =>
  [song.artistName, song.durationMs === null ? null : formatTime(song.durationMs / 1000)].filter(Boolean).join(' · ');

function LibraryResults({ result, bottom }: { result: { query: string; songs: SongRow[] } | null; bottom: number }) {
  const { play } = usePlayer();
  const songs = result?.songs ?? [];
  return (
    <FlashList
      testID="library-results"
      data={songs}
      keyExtractor={(song) => String(song.id)}
      renderItem={({ item, index }) => (
        <LibraryRow
          title={item.title}
          subtitle={librarySubtitle(item)}
          artworkPath={item.artworkPath}
          onPress={() => play(songs, index)}
        />
      )}
      ListHeaderComponent={
        songs.length > 0 ? (
          <Text accessibilityRole="header" style={[styles.heading, styles.header]}>
            Songs
          </Text>
        ) : null
      }
      ListEmptyComponent={
        <Text style={styles.hint}>
          {result ? `No songs in your library match “${result.query}”.` : 'Search the songs on this phone, even offline.'}
        </Text>
      }
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      style={styles.list}
      contentContainerStyle={[styles.listContent, { paddingBottom: Space.xl + bottom }]}
    />
  );
}

const songSubtitle = (song: RemoteSong) =>
  [song.artist, song.durationMs === null ? null : formatTime(song.durationMs / 1000)].filter(Boolean).join(' · ');

function announcement(state: OnlineSearch) {
  if (state.status === 'loading') return 'Searching…';
  if (state.status === 'done') return state.songs.length === 1 ? '1 song found.' : `${state.songs.length} songs found.`;
  if (state.status === 'failed') return `Search didn’t work. ${state.message}`;
  if (state.status === 'noServer') return 'No server set up.';
  return '';
}

export default function SearchScreen() {
  const [text, setText] = useState('');
  const [scope, setScope] = useState<Scope>('Online');
  const { state, search, clear, stop } = useOnlineSearch();
  const { result: libraryResult, search: searchLibrary, clear: clearLibrary, refresh: refreshLibrary } = useLibrarySearch();
  const bottomBars = useBottomBarSpace();
  const showingResults = scope === 'Online' ? state.status !== 'idle' : libraryResult !== null;
  const submit = (query: string, inScope: Scope = scope) =>
    inScope === 'Online' ? search(query) : searchLibrary(query).catch(() => {});
  const chooseScope = (next: Scope) => {
    setScope(next);
    if (next === 'In my library') clearLibrary();
    submit(text, next);
  };

  useFocusEffect(
    useCallback(() => {
      if (scope === 'In my library') refreshLibrary().catch(() => {});
    }, [scope, refreshLibrary]),
  );
  const songs = state.status === 'done' ? state.songs : NO_SONGS;
  const downloads = useResultDownloads(songs);

  const back = useCallback(() => {
    setText('');
    clear();
    clearLibrary();
  }, [clear, clearLibrary]);

  const spoken =
    scope === 'Online'
      ? announcement(state)
      : libraryResult
        ? `${libraryResult.songs.length === 1 ? '1 song' : `${libraryResult.songs.length} songs`} found in your library for “${libraryResult.query}”.`
        : '';
  useEffect(() => {
    if (spoken) AccessibilityInfo.announceForAccessibility(spoken);
  }, [spoken]);

  useFocusEffect(useCallback(() => stop, [stop]));

  useFocusEffect(
    useCallback(() => {
      if (!showingResults) return;
      const handler = BackHandler.addEventListener('hardwareBackPress', () => {
        back();
        return true;
      });
      return () => handler.remove();
    }, [showingResults, back]),
  );

  return (
    <Screen title="Search">
      <View style={styles.bar}>
        {showingResults && (
          <Touchable tone="surface" accessibilityRole="button" accessibilityLabel="Back to search" onPress={back} style={styles.back}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={Palette.text} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable={false}>
              <Path d="M15 6l-6 6 6 6" />
            </Svg>
          </Touchable>
        )}
        <View style={styles.field}>
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={Palette.textMuted} strokeWidth={2} strokeLinecap="round" aria-hidden focusable={false}>
            <Circle cx={11} cy={11} r={7} />
            <Path d="M21 21l-4.3-4.3" />
          </Svg>
          <TextInput
            accessibilityLabel="Search songs"
            value={text}
            onChangeText={setText}
            onSubmitEditing={() => submit(text)}
            placeholder="Songs, artists or albums"
            placeholderTextColor={Palette.textMuted}
            returnKeyType="search"
            autoCorrect={false}
            style={styles.input}
          />
        </View>
      </View>
      <View style={styles.scopes}>
        <FilterChips label="Search in" options={SCOPES} selected={scope} onSelect={chooseScope} />
      </View>
      {scope === 'In my library' ? (
        <LibraryResults result={libraryResult} bottom={bottomBars} />
      ) : (
      <FlashList
        testID="search-results"
        data={songs}
        keyExtractor={(song) => song.videoId}
        extraData={downloads.stateOf}
        renderItem={({ item }) => {
          const { state: download, progress } = downloads.stateOf(item);
          return (
            <View style={styles.result}>
              <View style={styles.resultText}>
                <LibraryRow title={item.title} subtitle={songSubtitle(item)} artworkPath={item.artworkUrl} />
              </View>
              <DownloadButton title={item.title} state={download} progress={progress} onPress={() => downloads.press(item)} />
            </View>
          );
        }}
        ListHeaderComponent={
          songs.length > 0 ? (
            <View style={styles.header}>
              <View style={styles.headingRow}>
                <Text accessibilityRole="header" style={styles.heading}>
                  Songs
                </Text>
                {downloads.downloadAll && (
                  <Touchable
                    tone="surface"
                    accessibilityRole="button"
                    onPress={() => downloads.downloadAll?.().catch(() => {})}
                    style={styles.downloadAll}>
                    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={Palette.text} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable={false}>
                      <Path d="M12 4v11" />
                      <Path d="M7 10l5 5 5-5" />
                      <Path d="M5 20h14" />
                    </Svg>
                    <Text style={styles.downloadAllText}>Download all</Text>
                  </Touchable>
                )}
              </View>
            </View>
          ) : null
        }
        ListFooterComponent={
          songs.length > 0 ? (
            <View style={styles.footer}>
              <Text accessibilityLiveRegion="polite" style={[styles.hint, styles.footerText]}>
                {downloads.downloading > 0
                  ? `Downloading ${downloads.downloading === 1 ? '1 song' : `${downloads.downloading} songs`} for offline play`
                  : `${downloads.saved} of ${songs.length} saved for offline play`}
              </Text>
              <Touchable accessibilityRole="link" accessibilityLabel="Manage downloads" onPress={() => router.navigate('/downloads')} style={styles.manage}>
                <Text style={styles.manageText}>Manage</Text>
              </Touchable>
            </View>
          ) : null
        }
        ListEmptyComponent={<SearchMessage state={state} onRetry={search} />}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        style={styles.list}
        contentContainerStyle={[styles.listContent, { paddingBottom: Space.xl + bottomBars }]}
      />
      )}
    </Screen>
  );
}

function SearchMessage({ state, onRetry }: { state: OnlineSearch; onRetry: (query: string) => void }) {
  switch (state.status) {
    case 'idle':
      return <Text style={styles.hint}>Search YouTube Music for songs to download.</Text>;
    case 'loading':
      return <LibrarySkeleton label="Searching" />;
    case 'noServer':
      return (
        <View style={styles.message}>
          <Text style={styles.messageTitle}>No server set up</Text>
          <Text style={styles.hint}>Online search goes through your own server. Add its address and access key first.</Text>
          <Touchable tone="accent" accessibilityRole="button" onPress={() => router.navigate('/server')} style={styles.action}>
            <Text style={styles.actionText}>Set up server</Text>
          </Touchable>
        </View>
      );
    case 'failed':
      return (
        <View style={styles.message}>
          <Text style={styles.messageTitle}>Search didn’t work</Text>
          <Text style={styles.hint}>{state.message}</Text>
          <Touchable tone="accent" accessibilityRole="button" onPress={() => onRetry(state.query)} style={styles.action}>
            <Text style={styles.actionText}>Try again</Text>
          </Touchable>
        </View>
      );
    case 'done':
      return <Text style={styles.hint}>No songs found for “{state.query}”.</Text>;
  }
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', gap: Space.sm, marginTop: Space.md },
  back: {
    width: MinTouchTarget + 8,
    height: 52,
    borderRadius: Radius.md,
    backgroundColor: Palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  field: {
    flex: 1,
    height: 52,
    borderRadius: Radius.lg,
    backgroundColor: Palette.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    paddingHorizontal: Space.lg,
  },
  input: { ...Type.body, flex: 1, minWidth: 0, minHeight: MinTouchTarget, color: Palette.text },
  scopes: { marginTop: Space.md },
  list: { marginHorizontal: -SCREEN_GUTTER },
  listContent: { paddingHorizontal: SCREEN_GUTTER, paddingTop: Space.xl },
  header: { marginBottom: Space.sm },
  footer: { flexDirection: 'row', alignItems: 'center', gap: Space.md, marginTop: Space.md },
  footerText: { flex: 1 },
  manage: { minHeight: MinTouchTarget, justifyContent: 'center', paddingHorizontal: Space.sm, borderRadius: Radius.md },
  manageText: { ...Type.label, color: Palette.text },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Space.md },
  heading: { ...Type.heading, color: Palette.text },
  downloadAll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    minHeight: MinTouchTarget,
    justifyContent: 'center',
    paddingHorizontal: Space.md,
    borderRadius: Radius.md,
    backgroundColor: Palette.surface,
  },
  downloadAllText: { ...Type.label, color: Palette.text },
  result: { flexDirection: 'row', alignItems: 'center', gap: Space.sm },
  resultText: { flex: 1, minWidth: 0 },
  message: { gap: Space.sm },
  messageTitle: { ...Type.bodyStrong, color: Palette.text },
  hint: { ...Type.body, color: Palette.textMuted },
  action: {
    alignSelf: 'flex-start',
    minHeight: MinTouchTarget,
    justifyContent: 'center',
    paddingHorizontal: Space.lg,
    borderRadius: Radius.md,
    backgroundColor: Palette.accent,
    marginTop: Space.sm,
  },
  actionText: { ...Type.label, color: Palette.onAccent },
});
