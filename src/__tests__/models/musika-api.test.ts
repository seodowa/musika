import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { collectionTracks, downloadRequest, searchCollections, searchSongs, songLyrics } from '@/models/musika-api';

const SETTINGS = { url: 'https://music.example.com', key: 'k'.repeat(32) };

const song = {
  video_id: 'BSTsnWoslP4',
  title: 'Bohemian Rhapsody',
  artist: 'Queen',
  album: 'A Night At The Opera',
  duration_seconds: 355,
  artwork_url: 'https://lh3.googleusercontent.com/art=w120',
};

afterEach(() => {
  jest.restoreAllMocks();
});

function serve(response: Response | Error) {
  return jest.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
}

const json = (body: unknown, init?: ResponseInit) => new Response(JSON.stringify(body), init);

describe('searchSongs', () => {
  it('sends the query and key, and parses songs', async () => {
    const fetchMock = serve(json({ results: [song] }));
    const result = await searchSongs(SETTINGS, ' queen & co ');

    expect(fetchMock.mock.calls[0][0]).toBe('https://music.example.com/search?q=queen%20%26%20co&kind=songs');
    expect(fetchMock.mock.calls[0][1]?.headers).toEqual({ Authorization: `Bearer ${SETTINGS.key}` });
    expect(result).toEqual({
      ok: true,
      value: [
        {
          videoId: 'BSTsnWoslP4',
          title: 'Bohemian Rhapsody',
          artist: 'Queen',
          album: 'A Night At The Opera',
          durationMs: 355_000,
          artworkUrl: 'https://lh3.googleusercontent.com/art=w120',
        },
      ],
    });
  });

  it('drops malformed songs and untrusted fields', async () => {
    serve(
      json({
        results: [
          { ...song, video_id: '../../etc' },
          { ...song, title: ' ' },
          null,
          { ...song, artist: null, album: 5, duration_seconds: -1, artwork_url: 'http://insecure.example/a.jpg' },
        ],
      }),
    );
    expect(await searchSongs(SETTINGS, 'q')).toEqual({
      ok: true,
      value: [{ videoId: 'BSTsnWoslP4', title: 'Bohemian Rhapsody', artist: null, album: null, durationMs: null, artworkUrl: null }],
    });
  });

  it.each([
    [401, 'unauthorized'],
    [429, 'rate_limited'],
    [502, 'bad_gateway'],
    [503, 'busy'],
    [500, 'server'],
    [422, 'server'],
  ] as const)('maps status %d to %s', async (status, error) => {
    serve(json({ error: 'x' }, { status }));
    expect(await searchSongs(SETTINGS, 'q')).toEqual({ ok: false, error, retryAfterMs: undefined });
  });

  it('passes on Retry-After in milliseconds', async () => {
    serve(json({ error: 'too_many_requests' }, { status: 429, headers: { 'Retry-After': '3' } }));
    expect(await searchSongs(SETTINGS, 'q')).toEqual({ ok: false, error: 'rate_limited', retryAfterMs: 3000 });
  });

  it('caps Retry-After at an hour', async () => {
    serve(json({ error: 'busy' }, { status: 503, headers: { 'Retry-After': '999999' } }));
    expect(await searchSongs(SETTINGS, 'q')).toEqual({ ok: false, error: 'busy', retryAfterMs: 3_600_000 });
  });

  it('sends nothing for a blank query and cuts a long one to 200 characters', async () => {
    const fetchMock = serve(json({ results: [] }));
    expect(await searchSongs(SETTINGS, '   ')).toEqual({ ok: true, value: [] });
    expect(fetchMock).not.toHaveBeenCalled();
    await searchSongs(SETTINGS, 'a'.repeat(300));
    expect(fetchMock.mock.calls[0][0]).toBe(`https://music.example.com/search?q=${'a'.repeat(200)}&kind=songs`);
    await searchSongs(SETTINGS, `${'a'.repeat(199)}😀😀`);
    expect(fetchMock.mock.calls[1][0]).toBe(`https://music.example.com/search?q=${'a'.repeat(199)}%F0%9F%98%80&kind=songs`);
  });

  it('reports a network failure as offline', async () => {
    serve(new TypeError('Network request failed'));
    expect(await searchSongs(SETTINGS, 'q')).toEqual({ ok: false, error: 'offline' });
  });

  it('rethrows when the caller aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    serve(new DOMException('Aborted', 'AbortError'));
    await expect(searchSongs(SETTINGS, 'q', controller.signal)).rejects.toThrow('Aborted');
  });

  it('rethrows when the caller aborted while the body was read', async () => {
    const controller = new AbortController();
    const response = json({ results: [] });
    jest.spyOn(response, 'json').mockImplementation(async () => {
      controller.abort();
      throw new DOMException('Aborted', 'AbortError');
    });
    serve(response);
    await expect(searchSongs(SETTINGS, 'q', controller.signal)).rejects.toThrow('Aborted');
  });

  it.each([new Response('<html>'), json({ songs: [] }), json(null)])('rejects a body of the wrong shape', async (response) => {
    serve(response);
    expect(await searchSongs(SETTINGS, 'q')).toEqual({ ok: false, error: 'bad_response' });
  });
});

describe('downloadRequest', () => {
  it('builds the URL and auth header', () => {
    expect(downloadRequest(SETTINGS, 'BSTsnWoslP4', 'high')).toEqual({
      url: 'https://music.example.com/download/BSTsnWoslP4?quality=high',
      headers: { Authorization: `Bearer ${SETTINGS.key}` },
    });
  });

  it('refuses an id that could change the path', () => {
    expect(() => downloadRequest(SETTINGS, '../search?q', 'normal')).toThrow();
  });
});

describe('searchCollections', () => {
  it('parses albums with artist and year', async () => {
    const fetchMock = serve(
      json({
        results: [
          { browse_id: 'MPREb_abc123', title: 'A Night At The Opera', artist: 'Queen', year: '1975', artwork_url: 'https://art/a' },
          { browse_id: '../etc', title: 'Bad id', artist: null, year: null, artwork_url: null },
        ],
      }),
    );

    expect(await searchCollections(SETTINGS, 'opera', 'album')).toEqual({
      ok: true,
      value: [{ kind: 'album', id: 'MPREb_abc123', title: 'A Night At The Opera', subtitle: 'Queen · 1975', artworkUrl: 'https://art/a' }],
    });
    expect(fetchMock.mock.calls[0][0]).toBe('https://music.example.com/search?q=opera&kind=albums');
  });

  it('parses playlists with their author', async () => {
    serve(json({ results: [{ playlist_id: 'PL123', title: 'Chill', author: null, artwork_url: 'http://insecure/a' }] }));

    expect(await searchCollections(SETTINGS, 'chill', 'playlist')).toEqual({
      ok: true,
      value: [{ kind: 'playlist', id: 'PL123', title: 'Chill', subtitle: null, artworkUrl: null }],
    });
  });
});

describe('collectionTracks', () => {
  it('gets an album’s tracks as songs', async () => {
    const fetchMock = serve(json({ tracks: [song] }));

    const result = await collectionTracks(SETTINGS, { kind: 'album', id: 'MPREb_abc123' });

    expect(fetchMock.mock.calls[0][0]).toBe('https://music.example.com/albums/MPREb_abc123');
    expect(result).toMatchObject({ ok: true, value: [{ videoId: 'BSTsnWoslP4' }] });
  });

  it('gets a playlist’s tracks', async () => {
    const fetchMock = serve(json({ tracks: [] }));

    await collectionTracks(SETTINGS, { kind: 'playlist', id: 'PL123' });

    expect(fetchMock.mock.calls[0][0]).toBe('https://music.example.com/playlists/PL123');
  });

  it('refuses an id that could change the path, without a request', async () => {
    const fetchMock = serve(json({ tracks: [] }));

    expect(await collectionTracks(SETTINGS, { kind: 'playlist', id: '../download/x' })).toEqual({ ok: false, error: 'bad_response' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('songLyrics', () => {
  it('asks for a song by video id with the key, and keeps the source', async () => {
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(json({ text: 'Line one\nLine two', source: 'Source: Musixmatch' }));

    expect(await songLyrics(SETTINGS, 'BSTsnWoslP4')).toEqual({
      ok: true,
      value: { text: 'Line one\nLine two', source: 'Source: Musixmatch' },
    });
    expect(fetchMock.mock.calls[0][0]).toBe('https://music.example.com/lyrics/BSTsnWoslP4');
    expect(fetchMock.mock.calls[0][1]?.headers).toEqual({ Authorization: `Bearer ${SETTINGS.key}` });
  });

  it('gives null when the song has no lyrics', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(json({ error: 'not_found' }, { status: 404 }));

    expect(await songLyrics(SETTINGS, 'BSTsnWoslP4')).toEqual({ ok: true, value: null });
  });

  it('reports offline and server errors', async () => {
    jest.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Network request failed'));
    expect(await songLyrics(SETTINGS, 'BSTsnWoslP4')).toEqual({ ok: false, error: 'offline' });

    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json({ error: 'bad_gateway' }, { status: 502 }));
    expect(await songLyrics(SETTINGS, 'BSTsnWoslP4')).toEqual({ ok: false, error: 'bad_gateway', retryAfterMs: undefined });
  });

  it('refuses a bad body or a bad video id without trusting it', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(json({ text: '  ', source: 7 }));
    expect(await songLyrics(SETTINGS, 'BSTsnWoslP4')).toEqual({ ok: false, error: 'bad_response' });

    fetchMock.mockClear();
    expect(await songLyrics(SETTINGS, '../download/x')).toEqual({ ok: false, error: 'bad_response' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('drops a source that is not text', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(json({ text: 'Words', source: 7 }));

    expect(await songLyrics(SETTINGS, 'BSTsnWoslP4')).toEqual({ ok: true, value: { text: 'Words', source: null } });
  });
});
