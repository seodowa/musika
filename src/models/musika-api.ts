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

export async function searchSongs(
  settings: ServerSettings,
  query: string,
  signal?: AbortSignal,
): Promise<ApiResult<RemoteSong[]>> {
  const q = Array.from(query.trim()).slice(0, MAX_QUERY).join('');
  if (!q) return { ok: true, value: [] };
  const url = `${settings.url}/search?q=${encodeURIComponent(q)}&kind=songs`;
  let response: Response;
  try {
    response = await fetch(url, { headers: authHeaders(settings), signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    return { ok: false, error: 'offline' };
  }
  if (!response.ok) return errorFor(response);
  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    if (signal?.aborted) throw error;
    return { ok: false, error: 'bad_response' };
  }
  const results = (body as { results?: unknown } | null)?.results;
  if (!Array.isArray(results)) return { ok: false, error: 'bad_response' };
  return { ok: true, value: results.map(parseSong).filter((song) => song !== null) };
}

export function downloadRequest(settings: ServerSettings, videoId: string, quality: Quality): DownloadRequest {
  if (!VIDEO_ID.test(videoId)) throw new Error(`Invalid video id: ${videoId}`);
  return { url: `${settings.url}/download/${videoId}?quality=${quality}`, headers: authHeaders(settings) };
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
    artworkUrl: typeof artwork_url === 'string' && artwork_url.startsWith('https://') ? artwork_url : null,
  };
}

const textOrNull = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null);
