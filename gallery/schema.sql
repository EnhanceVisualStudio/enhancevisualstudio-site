CREATE TABLE IF NOT EXISTS albums(
 id TEXT PRIMARY KEY, share TEXT UNIQUE NOT NULL, version TEXT NOT NULL,
 title TEXT NOT NULL, event TEXT DEFAULT '', description TEXT DEFAULT '', cover TEXT DEFAULT '',
 visibility TEXT DEFAULT 'private', live INTEGER DEFAULT 0, password TEXT DEFAULT '',
 expires INTEGER DEFAULT 0, downloads INTEGER DEFAULT 1, watermark INTEGER DEFAULT 0,
 visits INTEGER DEFAULT 0, delivered INTEGER DEFAULT 0, created INTEGER DEFAULT (unixepoch()));
CREATE TABLE IF NOT EXISTS photos(
 id TEXT PRIMARY KEY, album TEXT REFERENCES albums(id) ON DELETE RESTRICT, fingerprint TEXT,
 name TEXT, sizes TEXT, bytes INTEGER, position INTEGER, ready INTEGER DEFAULT 0,
 created INTEGER DEFAULT (unixepoch()), UNIQUE(album,fingerprint));
CREATE INDEX IF NOT EXISTS album_order ON photos(album,ready,position);
CREATE TABLE IF NOT EXISTS usage(period TEXT PRIMARY KEY, writes INTEGER DEFAULT 0, reads INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS attempts(key TEXT PRIMARY KEY, count INTEGER, until INTEGER);
CREATE INDEX IF NOT EXISTS expiry ON attempts(until);
CREATE TABLE IF NOT EXISTS drive_objects(object_key TEXT PRIMARY KEY,file_id TEXT NOT NULL UNIQUE);

CREATE TABLE IF NOT EXISTS admin_sessions(id TEXT PRIMARY KEY, expires INTEGER NOT NULL);
