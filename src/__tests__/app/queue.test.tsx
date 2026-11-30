import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, userEvent } from '@testing-library/react-native';
import { Slot } from 'expo-router';
import { useEffect } from 'react';
import { AccessibilityInfo, Alert, StyleSheet, type AlertButton } from 'react-native';
import { act, renderRouter, screen, within } from 'expo-router/testing-library';

import { fakeAudio } from '../../../jest/fake-audio';
import { openMemoryDb } from '../../../jest/node-sqlite';
import QueueScreen from '@/app/queue';
import { Palette } from '@/constants/design';
import { PlayerProvider, usePlayer } from '@/controllers/player';
import type { Db } from '@/models/db';
import { migrate } from '@/models/migrations';
import type { SongRow } from '@/models/songs';

let mockDb: Db;

jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));

const mockRowRenders: string[] = [];
const mockReorder = {};

jest.mock('@/components/reorder-row', () => {
  const { Pressable, View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    useReorder: () => mockReorder,
    useEdgeScroll: () => {},
    LiftedRow: ({ children }: { children: React.ReactNode }) => <View testID="lifted-row">{children}</View>,
    ReorderRow: ({
      testID,
      place,
      above,
      below,
      onLift,
      onHover,
      onDrop,
      children,
    }: {
      testID: string;
      place: number;
      above: number;
      below: number;
      onLift: () => void;
      onHover: (to: number) => void;
      onDrop: (to: number) => void;
      children: React.ReactNode;
    }) => {
      mockRowRenders.push(testID);
      return (
        <View>
          {children}
          <View testID={`${testID}-at-${place}`} />
          <Pressable testID={`${testID}-lift`} onPress={onLift} />
          <Pressable testID={`${testID}-hover-up`} onPress={() => onHover(place - 1)} />
          <Pressable testID={`${testID}-drop-here`} onPress={() => onDrop(place)} />
          {above > 0 && <Pressable testID={`${testID}-up`} onPress={() => onDrop(place - 1)} />}
          {below > 0 && <Pressable testID={`${testID}-down`} onPress={() => onDrop(place + 1)} />}
        </View>
      );
    },
  };
});
jest.mock('@/components/swipe-away', () => {
  const { Pressable, View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    SwipeAway: ({ testID, onAway, children }: { testID: string; onAway: () => void; children: React.ReactNode }) => (
      <View>
        {children}
        <Pressable testID={testID} onPress={onAway} />
      </View>
    ),
  };
});

const songs: SongRow[] = ['Afterglow', 'Bloom', 'Coast'].map((title, i) => ({
  id: i + 1,
  title,
  artistName: i === 1 ? null : 'Northbound Static',
  albumTitle: null,
  durationMs: null,
  artworkPath: null,
  fileUri: `content://music/${title}.mp3`,
}));

let pendingFrames: FrameRequestCallback[] = [];

beforeEach(async () => {
  ({ db: mockDb } = openMemoryDb());
  await migrate(mockDb);
  const scan = Number((await mockDb.runAsync("INSERT INTO scan_paths (uri, added_at) VALUES ('content://music', 1)", [])).lastInsertRowId);
  for (const s of songs) {
    await mockDb.runAsync(
      "INSERT INTO songs (id, title, title_key, source, file_uri, scan_path_id, added_at) VALUES (?, ?, ?, 'local', ?, ?, 1)",
      [s.id, s.title, s.title.toLowerCase(), s.fileUri, scan],
    );
  }
  pendingFrames = [];
  jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((callback: FrameRequestCallback) => {
    pendingFrames.push(callback);
    return pendingFrames.length;
  });
});

let player: ReturnType<typeof usePlayer>;

function Capture() {
  const current = usePlayer();
  useEffect(() => {
    player = current;
  }, [current]);
  return null;
}

function WithPlayer() {
  return (
    <PlayerProvider>
      <Capture />
      <Slot />
    </PlayerProvider>
  );
}

async function openQueue() {
  await renderRouter({ _layout: WithPlayer, index: QueueScreen });
  return userEvent.setup();
}

async function playFrom(start: number) {
  await act(async () => player.play(songs, start));
  await act(async () => {
    for (let i = 0; i < 5; i++) {
      pendingFrames.splice(0).forEach((callback) => callback(0));
      await Promise.resolve();
    }
  });
}

test('with nothing queued, says how songs get there', async () => {
  await openQueue();

  expect(screen.getByRole('header', { name: 'Queue' })).toBeTruthy();
  expect(screen.getByText('Nothing in the queue')).toBeTruthy();
  expect(screen.getByText('Songs you play, or add with Play next and Add to queue, will appear here.')).toBeTruthy();
});

test('lists earlier songs, the current song and what comes next, marking only the current one', async () => {
  await openQueue();

  await playFrom(1);

  expect(screen.getByRole('button', { name: 'Afterglow, Northbound Static' })).toBeTruthy();
  expect(StyleSheet.flatten(screen.getByText('Afterglow').props.style).color).toBe(Palette.text);
  expect(screen.getByRole('button', { name: 'Bloom, Unknown artist, now playing' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Coast, Northbound Static' })).toBeTruthy();
  expect(screen.queryByText('Nothing in the queue')).toBeNull();
});

test('tapping a song plays it from the queue', async () => {
  const user = await openQueue();
  await playFrom(0);

  await user.press(screen.getByRole('button', { name: 'Coast, Northbound Static' }));

  expect(fakeAudio.latest!.skipTo).toHaveBeenCalledWith(2);
  expect(screen.getByRole('button', { name: 'Coast, Northbound Static, now playing' })).toBeTruthy();
});

test('swiping an upcoming song away removes it from the queue', async () => {
  await openQueue();
  await playFrom(0);

  expect(screen.getByTestId('queue-swipe-1')).toBeTruthy();
  expect(screen.queryByTestId('queue-swipe-0')).toBeNull();

  await fireEvent.press(screen.getByTestId('queue-swipe-2'));

  expect(screen.queryByRole('button', { name: /^Coast,/ })).toBeNull();
  expect(player.queue.map((song) => song.title)).toEqual(['Afterglow', 'Bloom']);
});

test('upcoming songs have a Remove from queue action; earlier and current songs do not', async () => {
  await openQueue();
  await playFrom(1);

  expect(screen.getByRole('button', { name: /^Afterglow,/ }).props.accessibilityActions).toBeUndefined();
  expect(screen.getByRole('button', { name: /^Bloom,/ }).props.accessibilityActions).toBeUndefined();
  const coast = screen.getByRole('button', { name: 'Coast, Northbound Static' });
  expect(coast.props.accessibilityActions).toEqual([{ name: 'remove', label: 'Remove from queue' }]);

  await fireEvent(coast, 'accessibilityAction', { nativeEvent: { actionName: 'remove' } });

  expect(player.queue.map((song) => song.title)).toEqual(['Afterglow', 'Bloom']);
});

test('Clear queue asks first, then stops playback and empties the queue', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const user = await openQueue();
  expect(screen.queryByRole('button', { name: 'Clear queue' })).toBeNull();
  await playFrom(0);

  await user.press(screen.getByRole('button', { name: 'Clear queue' }));
  expect(player.queue).toHaveLength(3);
  const [title, message, buttons] = alert.mock.calls[0] as [string, string, AlertButton[]];
  expect(title).toBe('Clear the queue?');
  expect(message).toBe('Playback stops and every song leaves the queue. Your library doesn’t change.');
  expect(buttons.map((b) => [b.text, b.style])).toEqual([
    ['Cancel', 'cancel'],
    ['Clear queue', 'destructive'],
  ]);

  await act(async () => buttons[1].onPress?.());

  expect(screen.getByText('Nothing in the queue')).toBeTruthy();
  alert.mockRestore();
});

const queuedLetters = () => player.queue.map((song) => song.title[0]).join('');

test('dragging an upcoming song moves it; earlier and current songs have no handle', async () => {
  await openQueue();
  await playFrom(0);

  expect(screen.queryByTestId('queue-drag-0-down')).toBeNull();
  await fireEvent.press(screen.getByTestId('queue-drag-1-down'));

  expect(queuedLetters()).toBe('ACB');
});

test('holding a row floats a copy above the list and opens a gap; the queue changes only on release', async () => {
  await openQueue();
  await playFrom(0);

  expect(screen.queryByTestId('lifted-row')).toBeNull();
  await fireEvent.press(screen.getByTestId('queue-drag-2-lift'));
  expect(within(screen.getByTestId('lifted-row')).getByText('Coast')).toBeTruthy();

  await fireEvent.press(screen.getByTestId('queue-drag-2-hover-up'));
  expect(screen.getByTestId('queue-drag-2-at-1')).toBeTruthy();
  expect(screen.getByTestId('queue-drag-1-at-2')).toBeTruthy();
  expect(queuedLetters()).toBe('ABC');

  await fireEvent.press(screen.getByTestId('queue-drag-2-drop-here'));
  expect(queuedLetters()).toBe('ACB');
  expect(screen.queryByTestId('lifted-row')).toBeNull();
});

test('holding a row redraws only that row', async () => {
  await openQueue();
  await playFrom(0);

  mockRowRenders.length = 0;
  await fireEvent.press(screen.getByTestId('queue-drag-2-lift'));

  expect(mockRowRenders).not.toContain('queue-drag-1');
});

test('Move up and Move down move upcoming songs for screen readers, within the upcoming songs', async () => {
  await openQueue();
  await playFrom(0);
  const row = (name: RegExp) => screen.getByRole('button', { name });
  const actionNames = (name: RegExp) => row(name).props.accessibilityActions.map((a: { name: string }) => a.name);

  expect(actionNames(/^Bloom,/)).toEqual(['moveDown', 'remove']);
  expect(actionNames(/^Coast,/)).toEqual(['moveUp', 'remove']);

  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  await fireEvent(row(/^Coast,/), 'accessibilityAction', { nativeEvent: { actionName: 'moveUp' } });

  expect(queuedLetters()).toBe('ACB');
  expect(announce).toHaveBeenCalledWith('Moved Coast up');
  announce.mockRestore();
});

test('each row may only be dragged within the upcoming songs', async () => {
  await openQueue();
  await playFrom(0);

  expect(screen.queryByTestId('queue-drag-1-up')).toBeNull();
  expect(screen.getByTestId('queue-drag-1-down')).toBeTruthy();
  expect(screen.getByTestId('queue-drag-2-up')).toBeTruthy();
  expect(screen.queryByTestId('queue-drag-2-down')).toBeNull();
});
