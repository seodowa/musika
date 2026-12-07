import { inTransaction, type Db } from '@/models/db';

const V1_LIBRARY = `
CREATE TABLE artists (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,
  yt_channel_id TEXT UNIQUE
);

CREATE TABLE albums (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  title_key TEXT NOT NULL,
  artist_id INTEGER REFERENCES artists(id) ON DELETE SET NULL,
  artwork_path TEXT,
  yt_browse_id TEXT UNIQUE
);
CREATE UNIQUE INDEX albums_title_artist ON albums(title_key, IFNULL(artist_id, 0));
CREATE INDEX albums_artist ON albums(artist_id);

CREATE TABLE scan_paths (
  id INTEGER PRIMARY KEY,
  uri TEXT NOT NULL UNIQUE,
  added_at INTEGER NOT NULL
);

CREATE TABLE songs (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  title_key TEXT NOT NULL,
  artist_id INTEGER REFERENCES artists(id) ON DELETE SET NULL,
  album_id INTEGER REFERENCES albums(id) ON DELETE SET NULL,
  source TEXT NOT NULL CHECK (source IN ('youtube', 'local')),
  yt_video_id TEXT UNIQUE,
  file_uri TEXT NOT NULL UNIQUE,
  quality TEXT CHECK (quality IN ('normal', 'high')),
  duration_ms INTEGER,
  artwork_path TEXT,
  scan_path_id INTEGER REFERENCES scan_paths(id) ON DELETE CASCADE,
  added_at INTEGER NOT NULL,
  CHECK (
    (source = 'youtube' AND yt_video_id IS NOT NULL AND quality IS NOT NULL AND scan_path_id IS NULL)
    OR (source = 'local' AND yt_video_id IS NULL AND quality IS NULL AND scan_path_id IS NOT NULL)
  )
);
CREATE INDEX songs_title ON songs(title_key);
CREATE INDEX songs_artist_title ON songs(artist_id, title_key);
CREATE INDEX songs_album ON songs(album_id);
CREATE INDEX songs_added ON songs(added_at);
CREATE INDEX songs_scan_path ON songs(scan_path_id);

CREATE TABLE playlists (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE playlist_songs (
  playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  PRIMARY KEY (playlist_id, position)
) WITHOUT ROWID;
CREATE INDEX playlist_songs_song ON playlist_songs(song_id);

CREATE TABLE plays (
  id INTEGER PRIMARY KEY,
  played_at INTEGER NOT NULL,
  song_id INTEGER REFERENCES songs(id) ON DELETE CASCADE,
  playlist_id INTEGER REFERENCES playlists(id) ON DELETE CASCADE,
  album_id INTEGER REFERENCES albums(id) ON DELETE CASCADE,
  CHECK ((song_id IS NOT NULL) + (playlist_id IS NOT NULL) + (album_id IS NOT NULL) = 1)
);
CREATE INDEX plays_played ON plays(played_at);
CREATE INDEX plays_song ON plays(song_id, played_at);
CREATE INDEX plays_playlist ON plays(playlist_id);
CREATE INDEX plays_album ON plays(album_id);
`;

const V2_ALBUMS_BY_TITLE = `
CREATE TABLE albums_v2 (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  title_key TEXT NOT NULL UNIQUE,
  artwork_path TEXT,
  yt_browse_id TEXT UNIQUE
);
INSERT INTO albums_v2 (id, title, title_key, artwork_path, yt_browse_id)
  SELECT id, title, title_key,
    COALESCE(artwork_path, (SELECT o.artwork_path FROM albums o WHERE o.title_key = a.title_key AND o.artwork_path IS NOT NULL ORDER BY o.id LIMIT 1)),
    COALESCE(yt_browse_id, (SELECT o.yt_browse_id FROM albums o WHERE o.title_key = a.title_key AND o.yt_browse_id IS NOT NULL ORDER BY o.id LIMIT 1))
  FROM albums a
  WHERE id = (SELECT MIN(id) FROM albums o WHERE o.title_key = a.title_key);
UPDATE songs SET album_id = (SELECT MIN(k.id) FROM albums k JOIN albums o ON o.title_key = k.title_key WHERE o.id = songs.album_id)
  WHERE album_id IS NOT NULL;
UPDATE plays SET album_id = (SELECT MIN(k.id) FROM albums k JOIN albums o ON o.title_key = k.title_key WHERE o.id = plays.album_id)
  WHERE album_id IS NOT NULL;
DROP TABLE albums;
ALTER TABLE albums_v2 RENAME TO albums;
`;

const V3_QUEUE = `
CREATE TABLE queue_items (
  id INTEGER PRIMARY KEY,
  song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  list_position INTEGER NOT NULL
);
CREATE INDEX queue_items_position ON queue_items(position);
CREATE INDEX queue_items_song ON queue_items(song_id);

CREATE TABLE queue_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  current_item_id INTEGER REFERENCES queue_items(id) ON DELETE SET NULL,
  position_ms INTEGER NOT NULL,
  shuffle INTEGER NOT NULL CHECK (shuffle IN (0, 1)),
  repeat TEXT NOT NULL CHECK (repeat IN ('off', 'all', 'one'))
);
`;

const V4_FILE_STAMPS = `
ALTER TABLE songs ADD COLUMN file_size INTEGER;
ALTER TABLE songs ADD COLUMN file_modified_at INTEGER;
`;

const V5_DOWNLOADS = `
CREATE TABLE downloads (
  id INTEGER PRIMARY KEY,
  yt_video_id TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  artist TEXT,
  album TEXT,
  duration_ms INTEGER,
  artwork_url TEXT,
  quality TEXT NOT NULL CHECK (quality IN ('normal', 'high')),
  state TEXT NOT NULL CHECK (state IN ('queued', 'running', 'paused', 'failed')),
  error TEXT,
  etag TEXT,
  added_at INTEGER NOT NULL
);
CREATE INDEX downloads_added ON downloads(added_at, id);

CREATE TABLE download_prefs (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  quality TEXT NOT NULL CHECK (quality IN ('normal', 'high')),
  wifi_only INTEGER NOT NULL CHECK (wifi_only IN (0, 1))
);
INSERT INTO download_prefs (id, quality, wifi_only) VALUES (1, 'normal', 0);

CREATE TABLE recent_searches (
  query TEXT NOT NULL PRIMARY KEY COLLATE NOCASE,
  searched_at INTEGER NOT NULL
);
`;

const V6_SONG_LYRICS = `
CREATE TABLE song_lyrics (
  song_id INTEGER PRIMARY KEY REFERENCES songs(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  source TEXT
);
`;

const V7_PLAYLIST_DOWNLOADS = `
ALTER TABLE playlists ADD COLUMN yt_playlist_id TEXT;
CREATE UNIQUE INDEX playlists_yt ON playlists(yt_playlist_id);

CREATE TABLE playlist_pending (
  playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  yt_video_id TEXT NOT NULL,
  PRIMARY KEY (playlist_id, position)
) WITHOUT ROWID;
CREATE INDEX playlist_pending_video ON playlist_pending(yt_video_id);
`;

export const MIGRATIONS: readonly string[] = [
  V1_LIBRARY,
  V2_ALBUMS_BY_TITLE,
  V3_QUEUE,
  V4_FILE_STAMPS,
  V5_DOWNLOADS,
  V6_SONG_LYRICS,
  V7_PLAYLIST_DOWNLOADS,
];

export async function migrate(db: Db, migrations: readonly string[] = MIGRATIONS) {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version;', []);
  const current = row?.user_version ?? 0;

  await db.execAsync('PRAGMA foreign_keys = OFF;');
  try {
    for (let version = current + 1; version <= migrations.length; version++) {
      await inTransaction(db, async () => {
        await db.execAsync(migrations[version - 1]);
        const broken = await db.getAllAsync('PRAGMA foreign_key_check;', []);
        if (broken.length > 0) throw new Error(`Migration ${version} broke ${broken.length} links`);
        await db.execAsync(`PRAGMA user_version = ${version};`);
      });
    }
  } finally {
    await db.execAsync('PRAGMA foreign_keys = ON;');
  }
}
