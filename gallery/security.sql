CREATE TABLE IF NOT EXISTS studio_passkey(slot INTEGER PRIMARY KEY CHECK(slot=1), credential TEXT NOT NULL, pub TEXT NOT NULL, counter INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS studio_challenges(id TEXT PRIMARY KEY, purpose TEXT NOT NULL, challenge TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS studio_challenge_expiry ON studio_challenges(expires);
CREATE TABLE IF NOT EXISTS studio_activity(seq INTEGER PRIMARY KEY, time INTEGER NOT NULL, action TEXT NOT NULL);
