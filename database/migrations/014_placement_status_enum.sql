-- Give placements their own lifecycle status without changing shared record_status.
SET search_path TO sigma_presensi;

DO $$
BEGIN
  CREATE TYPE placement_status AS ENUM ('Aktif', 'Selesai');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE placements ALTER COLUMN status DROP DEFAULT;
DROP INDEX IF EXISTS uq_active_placement_participant_staff;

ALTER TABLE placements
  ALTER COLUMN status TYPE placement_status
  USING CASE
    WHEN status::text = 'Aktif' THEN 'Aktif'::placement_status
    ELSE 'Selesai'::placement_status
  END;

ALTER TABLE placements
  ALTER COLUMN status SET DEFAULT 'Aktif'::placement_status;

CREATE UNIQUE INDEX uq_active_placement_participant_staff
  ON placements (participant_user_id, staff_user_id)
  WHERE deleted_at IS NULL AND status = 'Aktif'::placement_status;
