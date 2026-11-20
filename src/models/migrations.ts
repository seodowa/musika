export type Db = {
  execAsync(sql: string): Promise<void>;
  getFirstAsync<T>(sql: string): Promise<T | null>;
};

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

export const MIGRATIONS: readonly string[] = [V1_LIBRARY];

export async function migrate(db: Db, migrations: readonly string[] = MIGRATIONS) {
  await db.execAsync('PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version;');
  const current = row?.user_version ?? 0;

  for (let version = current + 1; version <= migrations.length; version++) {
    await db.execAsync('BEGIN;');
    try {
      await db.execAsync(migrations[version - 1]);
      await db.execAsync(`PRAGMA user_version = ${version};`);
      await db.execAsync('COMMIT;');
    } catch (error) {
      await db.execAsync('ROLLBACK;');
      throw error;
    }
  }
}
