-- Add operating days (Senin-Sabtu), enforce 08:00-17:00 window, and enforce a single active shift source of truth.
SET search_path TO sigma_presensi;

ALTER TABLE shifts
  ADD COLUMN IF NOT EXISTS hari TEXT[] NOT NULL DEFAULT ARRAY['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat']::text[];

-- Ensure at most one non-deleted shift is active before adding the partial unique index.
WITH ranked_active AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY updated_at DESC, id DESC) AS rn
  FROM shifts
  WHERE deleted_at IS NULL AND status = 'Aktif'
)
UPDATE shifts
SET status = 'Non Aktif', updated_at = CURRENT_TIMESTAMP(6)
WHERE id IN (SELECT id FROM ranked_active WHERE rn > 1);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'shifts_hari_check') THEN
    ALTER TABLE shifts
      ADD CONSTRAINT shifts_hari_check
      CHECK (
        cardinality(hari) >= 1
        AND hari <@ ARRAY['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']::text[]
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'shifts_time_window_check') THEN
    ALTER TABLE shifts
      ADD CONSTRAINT shifts_time_window_check
      CHECK (
        start_shift >= TIME '08:00:00'
        AND end_shift <= TIME '17:00:00'
        AND end_shift > start_shift
      );
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_shifts_single_active
  ON shifts ((1))
  WHERE deleted_at IS NULL AND status = 'Aktif';
