-- Widen idempotency_records.result_reference from VARCHAR(255) to TEXT so serialized attendance responses never overflow.
SET search_path TO sigma_presensi;

ALTER TABLE idempotency_records
  ALTER COLUMN result_reference TYPE TEXT;
