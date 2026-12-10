-- Add configurable check-in open time (jam presensi dibuka) per shift so participants
-- have an explicit pre-shift check-in window while preventing overly early check-ins.
SET search_path TO sigma_presensi;

ALTER TABLE shifts
  ADD COLUMN IF NOT EXISTS check_in_open_time TIME NULL;

UPDATE shifts
SET check_in_open_time = CASE
  WHEN start_shift >= TIME '01:00:00' THEN (start_shift - INTERVAL '60 minutes')::time
  ELSE TIME '00:00:00'
END
WHERE check_in_open_time IS NULL;

ALTER TABLE shifts
  ALTER COLUMN check_in_open_time SET DEFAULT TIME '07:00:00',
  ALTER COLUMN check_in_open_time SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'shifts_check_in_open_time_check') THEN
    ALTER TABLE shifts
      ADD CONSTRAINT shifts_check_in_open_time_check
      CHECK (check_in_open_time <= start_shift);
  END IF;
END $$;
