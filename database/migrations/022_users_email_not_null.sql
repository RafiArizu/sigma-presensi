-- Enforce mandatory non-empty email on sigma_presensi.users after safe backfill for legacy null/blank rows.
SET search_path TO sigma_presensi;

UPDATE users
SET email = CONCAT('user-', id, '@sigma.local'),
    updated_at = CURRENT_TIMESTAMP(6)
WHERE email IS NULL OR btrim(email) = '';

ALTER TABLE users
  ALTER COLUMN email DROP DEFAULT,
  ALTER COLUMN email SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_email_non_empty_check') THEN
    ALTER TABLE users
      ADD CONSTRAINT users_email_non_empty_check
      CHECK (length(btrim(email)) > 0);
  END IF;
END $$;

DROP INDEX IF EXISTS uq_users_email_lower;
CREATE UNIQUE INDEX uq_users_email_lower ON users (LOWER(email));
