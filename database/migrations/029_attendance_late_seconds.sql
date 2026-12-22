-- Add second-level check-in lateness tracking for HH:MM:SS display while keeping late_minutes backward-compatible.
SET search_path TO sigma_presensi;

ALTER TABLE attendance_records
  ADD COLUMN IF NOT EXISTS late_seconds INTEGER NOT NULL DEFAULT 0;

UPDATE attendance_records
SET late_seconds = late_minutes * 60
WHERE late_seconds = 0
  AND late_minutes > 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'attendance_records_late_seconds_check') THEN
    ALTER TABLE attendance_records
      ADD CONSTRAINT attendance_records_late_seconds_check
      CHECK (late_seconds >= 0);
  END IF;
END $$;
