import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useDownloadQueue } from '@/controllers/download-queue';
import { tell } from '@/controllers/announce';
import { libraryChanged } from '@/controllers/library';
import { apiErrorMessage } from '@/controllers/server-settings';
import {
  collectionTracks,
  searchCollections,
  searchSongs,
  type CollectionKind,
  type RemoteCollection,
  type RemoteSong,
} from '@/models/musika-api';
import { addRecentSearch, clearRecentSearches, listRecentSearches, removeRecentSearch } from '@/models/recent-searches';
import { loadServerSettings } from '@/models/server-settings';
import { hasYoutubePlaylist, saveYoutubePlaylist } from '@/models/playlists';
import { searchLibrarySongs, songsInLibrary, type SongRow } from '@/models/songs';

export type OnlineSearch =
  | { status: 'idle' }
  | { status: 'noServer' }
  | { status: 'loading'; query: string }
  | { status: 'done'; query: string; songs: RemoteSong[]; collections: RemoteCollection[] }
  | { status: 'failed'; query: string; message: string };

export type OnlineKind = 'songs' | CollectionKind;

export function useOnlineSearch() {
  const [state, setState] = useState<OnlineSearch>({ status: 'idle' });
  const inFlight = useRef<AbortController | null>(null);

  const cancel = useCallback(() => {
    inFlight.current?.abort();
    inFlight.current = null;
  }, []);

  useEffect(() => cancel, [cancel]);

  const search = useCallback(
    async (text: string, kind: OnlineKind = 'songs') => {
      cancel();
      const query = text.trim();
      if (!query) return setState({ status: 'idle' });
      const controller = new AbortController();
      inFlight.current = controller;
      setState({ status: 'loading', query });
      try {
        const settings = await loadServerSettings();
        if (controller.signal.aborted) return;
        if (!settings) return setState({ status: 'noServer' });
        const result =
          kind === 'songs'
            ? await searchSongs(settings, query, controller.signal).then((r) =>
                r.ok ? { ...r, value: { songs: r.value, collections: [] } } : r,
              )
            : await searchCollections(settings, query, kind, controller.signal).then((r) =>
                r.ok ? { ...r, value: { songs: [], collections: r.value } } : r,
              );
        if (controller.signal.aborted) return;
        setState(
          result.ok ? { status: 'done', query, ...result.value } : { status: 'failed', query, message: apiErrorMessage(result.error) },
        );
      } catch {
        if (!controller.signal.aborted) setState({ status: 'noServer' });
      }
    },
    [cancel],
  );

  const clear = useCallback(() => {
    cancel();
    setState({ status: 'idle' });
  }, [cancel]);

  const stop = useCallback(() => {
    cancel();
    setState((current) => (current.status === 'loading' ? { status: 'idle' } : current));
  }, [cancel]);

  return { state, search, clear, stop };
}

export type DownloadButtonState = 'idle' | 'waiting' | 'paused' | 'failed' | 'done';

export function useResultDownloads(songs: readonly RemoteSong[], playlist?: { id: string; name: string }) {
  const db = useSQLiteContext();
  const { downloads, progress, enqueue, cancel, resume } = useDownloadQueue();
  const [inLibrary, setInLibrary] = useState<ReadonlySet<string>>(new Set());
  const [hasCopy, setHasCopy] = useState<boolean | null>(null);
  const busy = useRef(false);
  const playlistId = playlist?.id;
  const key = JSON.stringify(songs.map(({ videoId, title, artist }) => ({ videoId, title, artist })));

  useEffect(() => {
    if (!playlistId) return;
    let current = true;
    hasYoutubePlaylist(db, playlistId).then(
      (has) => current && setHasCopy(has),
      () => {},
    );
    return () => {
      current = false;
    };
  }, [db, playlistId]);

  useEffect(() => {
    let current = true;
    songsInLibrary(db, JSON.parse(key)).then(
      (ids) => current && setInLibrary(ids),
      () => {},
    );
    return () => {
      current = false;
    };
  }, [db, key, downloads]);

  const queued = useMemo(() => new Map(downloads.map((download) => [download.song.videoId, download])), [downloads]);

  const stateOf = useCallback(
    (song: RemoteSong): { state: DownloadButtonState; progress: number } => {
      if (inLibrary.has(song.videoId)) return { state: 'done', progress: 1 };
      const download = queued.get(song.videoId);
      if (!download) return { state: 'idle', progress: 0 };
      if (download.state === 'paused' || download.state === 'failed') return { state: download.state, progress: 0 };
      return { state: 'waiting', progress: progress[download.id] ?? 0 };
    },
    [inLibrary, queued, progress],
  );

  const press = useCallback(
    (song: RemoteSong) => {
      const download = queued.get(song.videoId);
      const action = !download
        ? enqueue(song)
        : download.state === 'paused' || download.state === 'failed'
          ? resume(download.id)
          : cancel(download.id);
      action.catch(() => {});
    },
    [queued, enqueue, resume, cancel],
  );

  const states = songs.map((song) => stateOf(song).state);
  const idle = songs.filter((_, index) => states[index] === 'idle');
  const downloadAll = async () => {
    if (!playlist) {
      for (const song of idle) await enqueue(song);
      return;
    }
    if (busy.current) return;
    busy.current = true;
    try {
      let missing: RemoteSong[];
      try {
        ({ missing } = await saveYoutubePlaylist(db, playlist, songs));
      } catch {
        tell('Couldn’t save the playlist');
        return;
      }
      libraryChanged();
      setHasCopy(true);
      tell('Saved to your playlists');
      try {
        for (const song of missing) await enqueue(song);
      } catch {
        tell('Couldn’t queue some downloads');
      }
    } finally {
      busy.current = false;
    }
  };
  const saveOnly = idle.length === 0 && hasCopy === false && songs.length > 0;

  return {
    stateOf,
    press,
    downloadAll: idle.length > 0 || saveOnly ? downloadAll : null,
    downloadAllLabel: saveOnly ? 'Save playlist' : 'Download all',
    downloading: states.filter((state) => state === 'waiting').length,
    saved: states.filter((state) => state === 'done').length,
  };
}

export function useLibrarySearch() {
  const db = useSQLiteContext();
  const [result, setResult] = useState<{ query: string; songs: SongRow[] } | null>(null);
  const latest = useRef(0);
  const lastQuery = useRef('');

  const search = useCallback(
    async (text: string) => {
      const query = text.trim();
      lastQuery.current = query;
      const run = ++latest.current;
      if (!query) return setResult(null);
      const songs = await searchLibrarySongs(db, query).catch(() => []);
      if (run === latest.current) setResult({ query, songs });
    },
    [db],
  );

  const clear = useCallback(() => {
    latest.current += 1;
    lastQuery.current = '';
    setResult(null);
  }, []);

  const refresh = useCallback(async () => {
    if (lastQuery.current) await search(lastQuery.current);
  }, [search]);

  return { result, search, clear, refresh };
}

export function useRecentSearches() {
  const db = useSQLiteContext();
  const [recent, setRecent] = useState<string[]>([]);

  const reload = useCallback(async () => setRecent(await listRecentSearches(db).catch(() => [])), [db]);

  useEffect(() => {
    let current = true;
    listRecentSearches(db).then(
      (rows) => current && setRecent(rows),
      () => {},
    );
    return () => {
      current = false;
    };
  }, [db]);

  const run = useCallback(
    (change: Promise<void>) => {
      change.then(reload, reload);
    },
    [reload],
  );

  return {
    recent,
    add: useCallback((query: string) => run(addRecentSearch(db, query)), [db, run]),
    remove: useCallback((query: string) => run(removeRecentSearch(db, query)), [db, run]),
    clearAll: useCallback(() => run(clearRecentSearches(db)), [db, run]),
  };
}

export type TrackList =
  { status: 'loading' } | { status: 'noServer' } | { status: 'done'; songs: RemoteSong[] } | { status: 'failed'; message: string };

export function useCollectionTracks(kind: CollectionKind, id: string) {
  const [state, setState] = useState<TrackList>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      setState({ status: 'loading' });
      const settings = await loadServerSettings().catch(() => null);
      if (controller.signal.aborted) return;
      if (!settings) return setState({ status: 'noServer' });
      const result = await collectionTracks(settings, { kind, id }, controller.signal);
      if (controller.signal.aborted) return;
      setState(result.ok ? { status: 'done', songs: result.value } : { status: 'failed', message: apiErrorMessage(result.error) });
    };
    load().catch(() => {});
    return () => controller.abort();
  }, [kind, id, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { state, retry };
}
