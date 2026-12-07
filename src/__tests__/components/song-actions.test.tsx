import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, render, screen, userEvent } from '@testing-library/react-native';
import { Alert, Platform, ToastAndroid, type AlertButton } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { openMemoryDb } from '../../../jest/node-sqlite';
import { SongActions } from '@/components/song-actions';
import type { QueueResult } from '@/controllers/player';
import { migrate } from '@/models/migrations';
import { addSongsToPlaylist, createPlaylist, listPlaylistSongs } from '@/models/playlists';
import { addSong, type SongRow } from '@/models/songs';

const mockPlayer = {
  current: null as SongRow | null,
  playNext: jest.fn<(song: SongRow) => QueueResult>(),
  addToQueue: jest.fn<(song: SongRow) => QueueResult>(),
};

jest.mock('@/controllers/player', () => ({ usePlayer: () => mockPlayer }));
const mockDelete = jest.fn(async (_db: unknown, _id: number) => {});
const mockRename = jest.fn(async (_db: unknown, _id: number, _title: string, _artist: string) => {});
const mockChanged = jest.fn();
jest.mock('@/controllers/library', () => ({
  deleteFromLibrary: (db: unknown, id: number) => mockDelete(db, id),
  renameInLibrary: (db: unknown, id: number, title: string, artist: string) => mockRename(db, id, title, artist),
  libraryChanged: () => mockChanged(),
}));
let mockDb: unknown = 'db';
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => mockDb }));

const song: SongRow = {
  id: 7,
  title: 'Glass Hours',
  artistName: 'Northbound Static',
  albumTitle: null,
  durationMs: null,
  artworkPath: null,
  fileUri: 'content://music/glass-hours.mp3',
};
const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, bottom: 34, left: 0, right: 0 },
};

const toast = jest.spyOn(ToastAndroid, 'show').mockImplementation(() => {});

beforeEach(() => {
  jest.replaceProperty(Platform, 'OS', 'android');
  toast.mockClear();
  mockPlayer.playNext.mockReset().mockReturnValue('queued');
  mockPlayer.addToQueue.mockReset().mockReturnValue('queued');
});

async function renderSheet(shown: SongRow | null = song) {
  const onClose = jest.fn();
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SongActions song={shown} onClose={onClose} />
    </SafeAreaProvider>,
  );
  return { onClose, user: userEvent.setup() };
}

test('is headed by the song and closes from outside', async () => {
  const { user, onClose } = await renderSheet();

  expect(screen.getByRole('header', { name: 'Glass Hours' })).toBeTruthy();
  await user.press(screen.getByRole('button', { name: 'Close song menu' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('shows nothing without a song', async () => {
  await renderSheet(null);

  expect(screen.queryByRole('button', { name: 'Play next' })).toBeNull();
});

test('play next queues the song, says so and closes', async () => {
  const { user, onClose } = await renderSheet();

  await user.press(screen.getByRole('button', { name: 'Play next' }));

  expect(mockPlayer.playNext).toHaveBeenCalledWith(song);
  expect(toast).toHaveBeenCalledWith('Glass Hours will play next', ToastAndroid.SHORT);
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('add to queue says when the song is added, already queued, or the queue is busy', async () => {
  const { user } = await renderSheet();
  const messages: [QueueResult, string][] = [
    ['queued', 'Added Glass Hours to the queue'],
    ['alreadyQueued', 'Song already in queue'],
    ['busy', 'Your queue is still loading. Try again in a moment.'],
  ];

  for (const [result, message] of messages) {
    mockPlayer.addToQueue.mockReturnValueOnce(result);
    await user.press(screen.getByRole('button', { name: 'Add to queue' }));
    expect(toast).toHaveBeenLastCalledWith(message, ToastAndroid.SHORT);
  }
});

describe('delete', () => {
  beforeEach(() => {
    mockDelete.mockClear();
  });
  const alert = () =>
    jest
      .spyOn(Alert, 'alert')
      .mockClear()
      .mockImplementation(() => {});
  const confirm = async (spy: ReturnType<typeof alert>) => {
    const buttons = spy.mock.calls[0][2] as AlertButton[];
    await act(async () => buttons.find((button) => button.text === 'Delete')?.onPress?.());
  };

  test('asks first, then deletes the song and its file and says so', async () => {
    const spy = alert();
    const { user, onClose } = await renderSheet();

    await user.press(screen.getByRole('button', { name: 'Delete' }));
    expect(onClose).toHaveBeenCalled();
    expect(spy.mock.calls[0][0]).toBe('Delete Glass Hours?');
    expect(mockDelete).not.toHaveBeenCalled();

    await confirm(spy);
    expect(mockDelete).toHaveBeenCalledWith('db', 7);
    expect(toast).toHaveBeenLastCalledWith('Deleted Glass Hours', ToastAndroid.SHORT);
  });

  test('says when the file can’t be deleted', async () => {
    const spy = alert();
    mockDelete.mockRejectedValueOnce(new Error('no permission'));
    const { user } = await renderSheet();

    await user.press(screen.getByRole('button', { name: 'Delete' }));
    await confirm(spy);

    expect(toast).toHaveBeenLastCalledWith('Couldn’t delete Glass Hours. Try again.', ToastAndroid.SHORT);
  });

  test('won’t delete the song that’s playing', async () => {
    const spy = alert();
    mockPlayer.current = song;
    const { user } = await renderSheet();

    await user.press(screen.getByRole('button', { name: 'Delete' }));

    expect(spy).not.toHaveBeenCalled();
    expect(mockDelete).not.toHaveBeenCalled();
    expect(toast).toHaveBeenLastCalledWith('Glass Hours is playing. Play another song, then delete it.', ToastAndroid.SHORT);
    mockPlayer.current = null;
  });
});

describe('add to playlist', () => {
  let db: ReturnType<typeof openMemoryDb>['db'];
  let songId: number;

  beforeEach(async () => {
    let raw;
    ({ db, raw } = openMemoryDb());
    await migrate(db);
    const scanPathId = Number(raw.prepare("INSERT INTO scan_paths (uri, added_at) VALUES ('content://music', 1)").run().lastInsertRowid);
    songId = await addSong(db, { source: 'local', title: 'Glass Hours', fileUri: 'content://music/gh.mp3', scanPathId, addedAt: 1 });
    mockDb = db;
    mockChanged.mockClear();
  });
  afterEach(() => {
    mockDb = 'db';
  });

  const open = async () => {
    const view = await renderSheet({ ...song, id: songId });
    await view.user.press(screen.getByRole('button', { name: 'Add to playlist' }));
    return view;
  };

  test('lists the playlists by name', async () => {
    await createPlaylist(db, 'sunday slow', 1);
    await createPlaylist(db, 'Late Drive', 2);
    await open();

    expect(screen.getByRole('header', { name: 'Add to playlist' })).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Late Drive' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'sunday slow' })).toBeTruthy();
  });

  test('adds the song at the end, says so and closes', async () => {
    const other = await song2('Other');
    const id = await createPlaylist(db, 'Late Drive', 1);
    await addSongsToPlaylist(db, id, [other]);
    const { user, onClose } = await open();

    await user.press(await screen.findByRole('button', { name: 'Late Drive' }));

    expect((await listPlaylistSongs(db, id)).map((s) => s.id)).toEqual([other, songId]);
    expect(mockChanged).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenLastCalledWith('Added to Late Drive', ToastAndroid.SHORT);
    expect(onClose).toHaveBeenCalled();
  });

  test('does not add a duplicate', async () => {
    const id = await createPlaylist(db, 'Late Drive', 1);
    await addSongsToPlaylist(db, id, [songId]);
    const { user, onClose } = await open();

    await user.press(await screen.findByRole('button', { name: 'Late Drive' }));

    expect(await listPlaylistSongs(db, id)).toHaveLength(1);
    expect(mockChanged).not.toHaveBeenCalled();
    expect(toast).toHaveBeenLastCalledWith('Already in Late Drive', ToastAndroid.SHORT);
    expect(onClose).toHaveBeenCalled();
  });

  test('says so when there are no playlists', async () => {
    await open();

    expect(await screen.findByText('No playlists yet. Make one with New playlist under Library, Playlists.')).toBeTruthy();
  });

  test('says so when the playlists fail to load', async () => {
    mockDb = { getAllAsync: async () => Promise.reject(new Error('locked')) };
    await open();

    expect(await screen.findByText('Couldn’t load your playlists')).toBeTruthy();
    expect(toast).toHaveBeenLastCalledWith('Couldn’t load your playlists', ToastAndroid.SHORT);
  });

  test('says so and closes when adding fails', async () => {
    mockDb = {
      getAllAsync: async () => [{ id: 1, name: 'X', updatedAt: 1, songCount: 0 }],
      getFirstAsync: async () => Promise.reject(new Error('locked')),
    };
    const { user, onClose } = await open();

    await user.press(await screen.findByRole('button', { name: 'X' }));

    expect(toast).toHaveBeenLastCalledWith('Couldn’t add to X', ToastAndroid.SHORT);
    expect(mockChanged).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  const song2 = (title: string) =>
    addSong(db, { source: 'local', title, fileUri: `content://music/${title}.mp3`, scanPathId: 1, addedAt: 1 });
});

describe('rename', () => {
  beforeEach(() => {
    mockRename.mockClear();
  });

  const field = (name: string) => screen.getByLabelText(name);

  test('edits the title and artist, saves them, says so and closes', async () => {
    const { user, onClose } = await renderSheet();

    await user.press(screen.getByRole('button', { name: 'Rename' }));
    expect(screen.getByRole('header', { name: 'Rename' })).toBeTruthy();
    expect(field('Title').props.value).toBe('Glass Hours');
    expect(field('Artist').props.value).toBe('Northbound Static');

    await user.clear(field('Title'));
    await user.type(field('Title'), 'Glass Hours (Live)');
    await user.clear(field('Artist'));
    await user.type(field('Artist'), 'Nova');
    await user.press(screen.getByRole('button', { name: 'Save' }));

    expect(mockRename).toHaveBeenCalledWith('db', 7, 'Glass Hours (Live)', 'Nova');
    expect(toast).toHaveBeenLastCalledWith('Renamed Glass Hours (Live)', ToastAndroid.SHORT);
    expect(onClose).toHaveBeenCalled();
  });

  test('can’t save without a title, and says when saving fails', async () => {
    mockRename.mockRejectedValueOnce(new Error('disk full'));
    const { user } = await renderSheet();
    await user.press(screen.getByRole('button', { name: 'Rename' }));

    await user.clear(field('Title'));
    expect(screen.getByRole('button', { name: 'Save' }).props.accessibilityState).toMatchObject({ disabled: true });

    await user.type(field('Title'), 'New');
    await user.press(screen.getByRole('button', { name: 'Save' }));
    expect(toast).toHaveBeenLastCalledWith('Couldn’t rename Glass Hours. Try again.', ToastAndroid.SHORT);
  });

  test('closing the form goes back to the menu for next time', async () => {
    const { user, onClose } = await renderSheet();
    await user.press(screen.getByRole('button', { name: 'Rename' }));
    await user.press(screen.getByRole('button', { name: 'Close song menu' }));

    expect(onClose).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Rename' })).toBeTruthy();
    expect(mockRename).not.toHaveBeenCalled();
  });
});
