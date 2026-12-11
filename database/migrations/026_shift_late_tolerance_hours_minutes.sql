-- Add hours and minute columns for shift late tolerance while keeping late_tolerance_minutes in sync.
SET search_path TO sigma_presensi;

ALTER TABLE shifts
  ADD COLUMN IF NOT EXISTS late_tolerance_hours INTEGER,
  ADD COLUMN IF NOT EXISTS late_tolerance_minute INTEGER;

UPDATE shifts
SET
  late_tolerance_hours = GREATEST(0, LEAST(3, COALESCE(late_tolerance_minutes, 5) / 60)),
  late_tolerance_minute = CASE
    WHEN COALESCE(late_tolerance_minutes, 5) >= 180 THEN 0
    ELSE GREATEST(0, COALESCE(late_tolerance_minutes, 5) % 60)
  END
WHERE late_tolerance_hours IS NULL
   OR late_tolerance_minute IS NULL;

ALTER TABLE shifts
  ALTER COLUMN late_tolerance_hours SET DEFAULT 0,
  ALTER COLUMN late_tolerance_hours SET NOT NULL,
  ALTER COLUMN late_tolerance_minute SET DEFAULT 5,
  ALTER COLUMN late_tolerance_minute SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'shifts_late_tolerance_hours_check') THEN
    ALTER TABLE shifts
      ADD CONSTRAINT shifts_late_tolerance_hours_check
      CHECK (late_tolerance_hours >= 0 AND late_tolerance_hours <= 3);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'shifts_late_tolerance_minute_check') THEN
    ALTER TABLE shifts
      ADD CONSTRAINT shifts_late_tolerance_minute_check
      CHECK (late_tolerance_minute >= 0 AND late_tolerance_minute <= 59);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'shifts_late_tolerance_sync_check') THEN
    ALTER TABLE shifts
      ADD CONSTRAINT shifts_late_tolerance_sync_check
      CHECK (late_tolerance_minutes = (late_tolerance_hours * 60) + late_tolerance_minute);
  END IF;
END $$;
