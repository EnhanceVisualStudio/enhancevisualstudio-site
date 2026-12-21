-- A studio-only D1 database. Never use a gallery or another brand's database.
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS studio_reservations (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  request_json TEXT NOT NULL,
  day TEXT NOT NULL,
  start_minute INTEGER NOT NULL CHECK (start_minute >= 480 AND start_minute % 30 = 0 AND start_minute + duration <= 1200),
  duration INTEGER NOT NULL CHECK (duration >= 120 AND duration % 30 = 0),
  amount_cents INTEGER NOT NULL CHECK (amount_cents = duration * 5000 / 60),
  payment_method TEXT NOT NULL CHECK (payment_method = 'majority'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'cancelled')),
  created_at INTEGER NOT NULL,
  notified_at INTEGER
);
CREATE TABLE IF NOT EXISTS studio_slots (
  slot TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  minute INTEGER NOT NULL CHECK (minute >= 480 AND minute < 1200 AND minute % 30 = 0),
  reservation_id TEXT REFERENCES studio_reservations(id),
  block_label TEXT,
  CHECK ((reservation_id IS NOT NULL AND block_label IS NULL) OR
         (reservation_id IS NULL AND block_label IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS studio_slots_day ON studio_slots(day);
CREATE INDEX IF NOT EXISTS studio_slots_reservation ON studio_slots(reservation_id);
CREATE TRIGGER IF NOT EXISTS studio_terminal_status
BEFORE UPDATE OF status ON studio_reservations
WHEN OLD.status <> 'pending' AND NEW.status <> OLD.status
BEGIN
  SELECT RAISE(ABORT, 'Only pending reservations may change status');
END;
CREATE TRIGGER IF NOT EXISTS studio_release_unpaid
AFTER UPDATE OF status ON studio_reservations
WHEN OLD.status = 'pending' AND NEW.status = 'cancelled'
BEGIN
  DELETE FROM studio_slots WHERE reservation_id = NEW.id;
END;
