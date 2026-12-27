CREATE TABLE IF NOT EXISTS photo_sessions(
 id TEXT PRIMARY KEY, details TEXT NOT NULL, created INTEGER NOT NULL DEFAULT(unixepoch()),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','confirmed','cancelled')),
 day TEXT, start INTEGER, minutes INTEGER, revision INTEGER NOT NULL DEFAULT 0,
 action TEXT, synced INTEGER NOT NULL DEFAULT 0, sent INTEGER, due INTEGER, attempts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS photo_due ON photo_sessions(due) WHERE due IS NOT NULL;
CREATE INDEX IF NOT EXISTS photo_list ON photo_sessions(status,created);
CREATE INDEX IF NOT EXISTS photo_blocks ON studio_slots(block_label);
-- Hold both windows until the Calendar write succeeds. Other holds cause a PK conflict.
CREATE TRIGGER IF NOT EXISTS photo_hold AFTER UPDATE OF revision ON photo_sessions
WHEN NEW.status='confirmed'
BEGIN
 INSERT INTO studio_slots(slot,day,minute,block_label)
 SELECT NEW.day||'/'||minute,NEW.day,minute,'photo:'||NEW.id FROM
 (WITH RECURSIVE times(minute) AS (SELECT NEW.start UNION ALL SELECT minute+30 FROM times
 WHERE minute+30<min(1200,NEW.start+NEW.minutes+30)) SELECT minute FROM times) t
 WHERE NOT EXISTS(SELECT 1 FROM studio_slots s WHERE s.slot=NEW.day||'/'||t.minute AND s.block_label='photo:'||NEW.id);
END;
CREATE TRIGGER IF NOT EXISTS photo_release AFTER UPDATE OF synced ON photo_sessions
WHEN NEW.synced>0
BEGIN
 DELETE FROM studio_slots WHERE block_label='photo:'||NEW.id AND
 (NEW.status='cancelled' OR day<>NEW.day OR minute<NEW.start OR minute>=NEW.start+NEW.minutes+30);
END;
