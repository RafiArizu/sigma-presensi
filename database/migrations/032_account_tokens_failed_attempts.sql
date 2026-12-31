-- Persist failed OTP verification attempts on account_tokens so lockout survives restarts and multi-instance deployments.
SET search_path TO sigma_presensi;

ALTER TABLE account_tokens
  ADD COLUMN IF NOT EXISTS failed_attempts SMALLINT NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'account_tokens_failed_attempts_check'
  ) THEN
    ALTER TABLE account_tokens
      ADD CONSTRAINT account_tokens_failed_attempts_check CHECK (failed_attempts >= 0);
  END IF;
END $$;
