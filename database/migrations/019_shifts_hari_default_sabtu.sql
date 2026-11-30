-- Set default operating days to Senin-Sabtu and update existing active default shifts.
SET search_path TO sigma_presensi;

ALTER TABLE shifts
  ALTER COLUMN hari SET DEFAULT ARRAY['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']::text[];

UPDATE shifts
SET hari = ARRAY['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']::text[],
    updated_at = CURRENT_TIMESTAMP(6)
WHERE deleted_at IS NULL
  AND hari = ARRAY['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat']::text[];
