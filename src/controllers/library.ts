import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';

import { listAlbums } from '@/models/albums';
import { listArtists } from '@/models/artists';
import { removeUnusedArtwork } from '@/models/artwork-files';
import type { Db } from '@/models/db';
import { deleteSong } from '@/models/download-files';
import { getPlaylist, listPlaylists, listPlaylistSongs } from '@/models/playlists';
import { listRecentlyPlayed, type PlayKind, type RecentItem } from '@/models/plays';
import { listSongs, renameSong, type SongRow } from '@/models/songs';
import type { LibrarySort } from '@/models/sort-key';

export type LibraryFilter = 'songs' | 'playlists' | 'albums' | 'artists';

export type LibraryItem = {
  key: string;
  kind: PlayKind | 'artist';
  id: number;
  title: string;
  subtitle: string;
  artworkPath: string | null;
};

export type LibraryData = {
  filter: LibraryFilter;
  recent: RecentItem[];
  items: LibraryItem[];
  songs: SongRow[];
};

export function songCount(n: number) {
  return n === 1 ? '1 song' : `${n} songs`;
}

export function albumArtists(firstArtist: string | null, count: number): string | null {
  if (!firstArtist) return null;
  if (count <= 1) return firstArtist;
  return `${firstArtist} and ${count - 1} ${count === 2 ? 'other' : 'others'}`;
}

async function loadItems(db: Db, filter: LibraryFilter, sort: LibrarySort, songs: SongRow[]): Promise<LibraryItem[]> {
  switch (filter) {
    case 'songs':
      return songs.map((s) => ({
        key: `song-${s.id}`,
        kind: 'song',
        id: s.id,
        title: s.title,
        subtitle: s.artistName ?? 'Unknown artist',
        artworkPath: s.artworkPath,
      }));
    case 'playlists':
      return (await listPlaylists(db, sort)).map((p) => ({
        key: `playlist-${p.id}`,
        kind: 'playlist',
        id: p.id,
        title: p.name,
        subtitle: p.pendingCount > 0 ? `${songCount(p.songCount)} · ${p.pendingCount} not downloaded yet` : songCount(p.songCount),
        artworkPath: null,
      }));
    case 'albums':
      return (await listAlbums(db, sort)).map((a) => ({
        key: `album-${a.id}`,
        kind: 'album',
        id: a.id,
        title: a.title,
        subtitle: albumArtists(a.artistName, a.artistCount) ?? songCount(a.songCount),
        artworkPath: a.artworkPath,
      }));
    case 'artists':
      return (await listArtists(db, sort)).map((a) => ({
        key: `artist-${a.id}`,
        kind: 'artist',
        id: a.id,
        title: a.name,
        subtitle: songCount(a.songCount),
        artworkPath: null,
      }));
  }
}

export async function loadLibrary(db: Db, filter: LibraryFilter, sort: LibrarySort): Promise<LibraryData> {
  const [recent, songs] = await Promise.all([listRecentlyPlayed(db), filter === 'songs' ? listSongs(db, sort) : []]);
  return { filter, recent, items: await loadItems(db, filter, sort, songs), songs };
}

const changeListeners = new Set<() => void>();
const playListeners = new Set<() => void>();

export function libraryChanged() {
  changeListeners.forEach((listener) => listener());
}

export async function deleteFromLibrary(db: Db, id: number) {
  await deleteSong(db, id);
  await removeUnusedArtwork(db).catch(() => {});
  libraryChanged();
}

export async function renameInLibrary(db: Db, id: number, title: string, artist: string) {
  await renameSong(db, id, title, artist);
  libraryChanged();
}

export function songPlayed() {
  playListeners.forEach((listener) => listener());
}

export function useLibrary(filter: LibraryFilter, sort: LibrarySort) {
  const db = useSQLiteContext();
  const key = `${filter}:${sort}`;
  const [loaded, setLoaded] = useState<{ key: string; data: LibraryData } | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [version, setVersion] = useState(0);
  const [recent, setRecent] = useState<RecentItem[]>([]);

  useEffect(() => {
    let current = true;
    const loadedKey = `${filter}:${sort}`;
    loadLibrary(db, filter, sort).then(
      (next) => {
        if (!current) return;
        setLoaded({ key: loadedKey, data: next });
        setRecent(next.recent);
        setError(null);
      },
      (failure: unknown) => {
        if (current) setError(failure instanceof Error ? failure : new Error(String(failure)));
      },
    );
    return () => {
      current = false;
    };
  }, [db, filter, sort, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    changeListeners.add(reload);
    return () => {
      changeListeners.delete(reload);
    };
  }, [reload]);
  const onPlayed = useCallback(() => {
    if (sort === 'recentlyPlayed') return reload();
    listRecentlyPlayed(db).then(setRecent, () => {});
  }, [db, sort, reload]);

  useEffect(() => {
    playListeners.add(onPlayed);
    return () => {
      playListeners.delete(onPlayed);
    };
  }, [onPlayed]);

  const data = loaded?.key === key ? loaded.data : null;

  return { data, recent, error, reload };
}

export type PlaylistState =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'failed' }
  | { status: 'done'; playlist: { id: number; name: string; pendingCount: number }; songs: SongRow[] };

export function usePlaylist(id: number | null) {
  const db = useSQLiteContext();
  const [state, setState] = useState<{ id: number | null; value: PlaylistState } | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (id === null) return;
    let current = true;
    const load = async (): Promise<PlaylistState> => {
      const playlist = await getPlaylist(db, id);
      if (!playlist) return { status: 'missing' };
      return { status: 'done', playlist, songs: await listPlaylistSongs(db, id) };
    };
    load()
      .catch((): PlaylistState => ({ status: 'failed' }))
      .then((value) => {
        if (current) setState({ id, value });
      });
    return () => {
      current = false;
    };
  }, [db, id, version]);

  useEffect(() => {
    changeListeners.add(reload);
    return () => {
      changeListeners.delete(reload);
    };
  }, [reload]);

  const loaded: PlaylistState = id === null ? { status: 'missing' } : state?.id === id ? state.value : { status: 'loading' };
  return { state: loaded, retry: reload };
}
