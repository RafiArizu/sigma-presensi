-- Add configurable check-in late tolerance (default 5 minutes), check-out outside office radius policy,
-- attendance late metadata/reason enforcement, and verification location policy tracking.
SET search_path TO sigma_presensi;

ALTER TABLE shifts
  ADD COLUMN IF NOT EXISTS late_tolerance_minutes INTEGER NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS allow_checkout_outside_radius BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE attendance_records
  ADD COLUMN IF NOT EXISTS is_late BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS late_minutes INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS late_reason TEXT NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS checkout_outside_radius BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE verification
  ADD COLUMN IF NOT EXISTS within_radius BOOLEAN NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS location_policy VARCHAR(32) NOT NULL DEFAULT 'strict_radius';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'shifts_late_tolerance_check') THEN
    ALTER TABLE shifts
      ADD CONSTRAINT shifts_late_tolerance_check
      CHECK (late_tolerance_minutes >= 0 AND late_tolerance_minutes <= 180);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'attendance_records_late_minutes_check') THEN
    ALTER TABLE attendance_records
      ADD CONSTRAINT attendance_records_late_minutes_check
      CHECK (late_minutes >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'attendance_records_late_reason_required_check') THEN
    ALTER TABLE attendance_records
      ADD CONSTRAINT attendance_records_late_reason_required_check
      CHECK (NOT is_late OR length(btrim(COALESCE(late_reason, ''))) > 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'verification_location_policy_check') THEN
    ALTER TABLE verification
      ADD CONSTRAINT verification_location_policy_check
      CHECK (location_policy IN ('strict_radius', 'outside_allowed'));
  END IF;
END $$;
