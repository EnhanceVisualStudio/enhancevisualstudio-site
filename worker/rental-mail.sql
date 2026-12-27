-- Apply after studio-schema.sql. No historical notifications.
CREATE TABLE IF NOT EXISTS rental_mail (
  reservation_id TEXT NOT NULL REFERENCES studio_reservations(id) ON DELETE CASCADE,
  phase TEXT NOT NULL CHECK(phase IN ('pending','confirmed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  due INTEGER DEFAULT (unixepoch()),
  sent_at INTEGER,
  PRIMARY KEY(reservation_id, phase)
);
CREATE INDEX IF NOT EXISTS rental_due ON rental_mail(due) WHERE due IS NOT NULL;
CREATE TRIGGER IF NOT EXISTS rental_instructions
AFTER UPDATE OF notified_at ON studio_reservations
WHEN OLD.notified_at IS NULL AND NEW.notified_at IS NOT NULL AND NEW.status='pending'
BEGIN
  INSERT INTO rental_mail(reservation_id,phase) VALUES(NEW.id,'pending');
END;
CREATE TRIGGER IF NOT EXISTS rental_verified
AFTER UPDATE OF status ON studio_reservations
WHEN OLD.status='pending' AND NEW.status<>'pending'
BEGIN
  UPDATE rental_mail SET due=NULL WHERE reservation_id=NEW.id;
  INSERT INTO rental_mail(reservation_id,phase) SELECT NEW.id,'confirmed' WHERE NEW.status='confirmed';
END;
