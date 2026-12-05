import type { ServerSettings } from '@/models/server-settings';

export type Quality = 'normal' | 'high';

export type RemoteSong = {
  videoId: string;
  title: string;
  artist: string | null;
  album: string | null;
  durationMs: number | null;
  artworkUrl: string | null;
};

export type ApiError = 'unauthorized' | 'rate_limited' | 'busy' | 'bad_gateway' | 'server' | 'offline' | 'bad_response';

export type ApiResult<T> = { ok: true; value: T } | { ok: false; error: ApiError; retryAfterMs?: number };

export type DownloadRequest = { url: string; headers: Record<string, string> };

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const MAX_QUERY = 200;
const MAX_RETRY_SECONDS = 3600;

const STATUS_ERRORS: Record<number, ApiError> = {
  401: 'unauthorized',
  429: 'rate_limited',
  502: 'bad_gateway',
  503: 'busy',
};

const authHeaders = (settings: ServerSettings) => ({ Authorization: `Bearer ${settings.key}` });

export const errorForStatus = (status: number): ApiError => STATUS_ERRORS[status] ?? 'server';

function errorFor(response: Response): ApiResult<never> {
  const seconds = Number(response.headers.get('Retry-After'));
  const retryAfterMs = Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, MAX_RETRY_SECONDS) * 1000 : undefined;
  return { ok: false, error: errorForStatus(response.status), retryAfterMs };
}

export type CollectionKind = 'album' | 'playlist';

export type RemoteCollection = {
  kind: CollectionKind;
  id: string;
  title: string;
  subtitle: string | null;
  artworkUrl: string | null;
};

const COLLECTION_ID: Record<CollectionKind, RegExp> = {
  album: /^MPREb_[A-Za-z0-9_-]{1,64}$/,
  playlist: /^[A-Za-z0-9_-]{2,64}$/,
};

async function getJson(
  settings: ServerSettings,
  path: string,
  signal?: AbortSignal,
  missingIsNull = false,
): Promise<ApiResult<unknown>> {
  let response: Response;
  try {
    response = await fetch(`${settings.url}${path}`, { headers: authHeaders(settings), signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    return { ok: false, error: 'offline' };
  }
  if (missingIsNull && response.status === 404) return { ok: true, value: null };
  if (!response.ok) return errorFor(response);
  try {
    return { ok: true, value: await response.json() };
  } catch (error) {
    if (signal?.aborted) throw error;
    return { ok: false, error: 'bad_response' };
  }
}

async function getList<T>(
  settings: ServerSettings,
  path: string,
  key: string,
  parse: (item: unknown) => T | null,
  signal?: AbortSignal,
): Promise<ApiResult<T[]>> {
  const result = await getJson(settings, path, signal);
  if (!result.ok) return result;
  const items = (result.value as Record<string, unknown> | null)?.[key];
  if (!Array.isArray(items)) return { ok: false, error: 'bad_response' };
  return { ok: true, value: items.map(parse).filter((item) => item !== null) };
}

const searchPath = (query: string, kind: string) => {
  const q = Array.from(query.trim()).slice(0, MAX_QUERY).join('');
  return q ? `/search?q=${encodeURIComponent(q)}&kind=${kind}` : null;
};

export async function searchSongs(
  settings: ServerSettings,
  query: string,
  signal?: AbortSignal,
): Promise<ApiResult<RemoteSong[]>> {
  const path = searchPath(query, 'songs');
  return path ? getList(settings, path, 'results', parseSong, signal) : { ok: true, value: [] };
}

export async function searchCollections(
  settings: ServerSettings,
  query: string,
  kind: CollectionKind,
  signal?: AbortSignal,
): Promise<ApiResult<RemoteCollection[]>> {
  const path = searchPath(query, `${kind}s`);
  return path ? getList(settings, path, 'results', (item) => parseCollection(kind, item), signal) : { ok: true, value: [] };
}

export async function collectionTracks(
  settings: ServerSettings,
  collection: Pick<RemoteCollection, 'kind' | 'id'>,
  signal?: AbortSignal,
): Promise<ApiResult<RemoteSong[]>> {
  if (!COLLECTION_ID[collection.kind].test(collection.id)) return { ok: false, error: 'bad_response' };
  return getList(settings, `/${collection.kind}s/${collection.id}`, 'tracks', parseSong, signal);
}

export function downloadRequest(settings: ServerSettings, videoId: string, quality: Quality): DownloadRequest {
  if (!VIDEO_ID.test(videoId)) throw new Error(`Invalid video id: ${videoId}`);
  return { url: `${settings.url}/download/${videoId}?quality=${quality}`, headers: authHeaders(settings) };
}

export type RemoteLyrics = { text: string; source: string | null };

export async function songLyrics(
  settings: ServerSettings,
  videoId: string,
  signal?: AbortSignal,
): Promise<ApiResult<RemoteLyrics | null>> {
  if (!VIDEO_ID.test(videoId)) return { ok: false, error: 'bad_response' };
  const result = await getJson(settings, `/lyrics/${videoId}`, signal, true);
  if (!result.ok) return result;
  if (result.value === null) return { ok: true, value: null };
  const { text, source } = result.value as Record<string, unknown>;
  if (typeof text !== 'string' || !text.trim()) return { ok: false, error: 'bad_response' };
  return { ok: true, value: { text, source: textOrNull(source) } };
}

function parseSong(item: unknown): RemoteSong | null {
  if (typeof item !== 'object' || item === null) return null;
  const { video_id, title, artist, album, duration_seconds, artwork_url } = item as Record<string, unknown>;
  if (typeof video_id !== 'string' || !VIDEO_ID.test(video_id)) return null;
  if (typeof title !== 'string' || !title.trim()) return null;
  const seconds =
    typeof duration_seconds === 'number' && Number.isInteger(duration_seconds) && duration_seconds >= 0
      ? duration_seconds
      : null;
  return {
    videoId: video_id,
    title,
    artist: textOrNull(artist),
    album: textOrNull(album),
    durationMs: seconds === null ? null : seconds * 1000,
    artworkUrl: httpsOrNull(artwork_url),
  };
}

const textOrNull = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null);
const httpsOrNull = (value: unknown) => (typeof value === 'string' && value.startsWith('https://') ? value : null);

function parseCollection(kind: CollectionKind, item: unknown): RemoteCollection | null {
  if (typeof item !== 'object' || item === null) return null;
  const fields = item as Record<string, unknown>;
  const id = kind === 'album' ? fields.browse_id : fields.playlist_id;
  if (typeof id !== 'string' || !COLLECTION_ID[kind].test(id)) return null;
  if (typeof fields.title !== 'string' || !fields.title.trim()) return null;
  const by = textOrNull(kind === 'album' ? fields.artist : fields.author);
  const year = kind === 'album' ? textOrNull(fields.year) : null;
  return {
    kind,
    id,
    title: fields.title,
    subtitle: [by, year].filter(Boolean).join(' · ') || null,
    artworkUrl: httpsOrNull(fields.artwork_url),
  };
}
